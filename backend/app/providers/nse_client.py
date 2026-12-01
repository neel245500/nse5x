"""Shared NSE India HTTP session manager with automatic ProxyScrape API fallback.

Always tries direct NSE India requests first (with browser-like headers and
session cookies). When NSE blocks a request (401/403/429/503, HTML challenge
page, or connection/timeout failure), automatically fetches fresh proxies from
the ProxyScrape API and retries until a working proxy delivers real-time data.
"""
from __future__ import annotations

import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Callable, Optional
from urllib.parse import urlparse

import httpx

try:
    from curl_cffi import requests as _cffi_requests
except ImportError:  # pragma: no cover
    _cffi_requests = None

log = logging.getLogger(__name__)

DEFAULT_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/124.0.0.0 Safari/537.36"
)

NSE_HEADERS = {
    "User-Agent": DEFAULT_UA,
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": "https://www.nseindia.com/",
    "Origin": "https://www.nseindia.com",
}

NSE_HOME_HEADERS = {
    "User-Agent": DEFAULT_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}

DEFAULT_PROXYSCRAPE_URL = (
    "https://api.proxyscrape.com/v2/"
    "?request=displayproxies&protocol=http&timeout=5000&country=all&ssl=yes&anonymity=all"
)

BLOCKED_STATUS_CODES = {401, 403, 429, 503}


def is_blocked_response(resp: httpx.Response, expect_json: bool = False) -> bool:
    """Return True if NSE returned an access-denied, rate-limit, or HTML challenge."""
    if resp.status_code == 404:
        return False
    if resp.status_code in BLOCKED_STATUS_CODES or resp.status_code >= 500:
        return True
    if resp.status_code != 200:
        return True
    text_head = (resp.text or "")[:512].lstrip().lower()
    if text_head.startswith("<!doctype html") or text_head.startswith("<html"):
        return True
    if "access denied" in text_head or "just a moment" in text_head:
        return True
    if expect_json:
        try:
            resp.json()
        except Exception:
            return True
    return False


def _normalize_proxy_url(raw: str) -> Optional[str]:
    line = raw.strip()
    if not line or line.startswith("#"):
        return None
    if "://" in line:
        return line
    if ":" in line:
        return f"http://{line}"
    return None


class ProxyScrapePool:
    """Thread-safe cache and rotator for proxies fetched from ProxyScrape API."""

    def __init__(
        self,
        api_url: str = DEFAULT_PROXYSCRAPE_URL,
        cache_seconds: int = 300,
        timeout: float = 10.0,
        fetcher: Optional[Callable[[str], str]] = None,
    ):
        self.api_url = api_url
        self.cache_seconds = cache_seconds
        self.timeout = timeout
        self._fetcher = fetcher
        self._lock = threading.Lock()
        self._proxies: list[str] = []
        self._bad: set[str] = set()
        self._fetched_at: float = 0.0
        self._cursor: int = 0

    def _fetch_raw(self) -> str:
        if self._fetcher is not None:
            return self._fetcher(self.api_url)
        with httpx.Client(timeout=self.timeout, follow_redirects=True) as client:
            r = client.get(self.api_url)
            r.raise_for_status()
            return r.text

    def refresh(self, force: bool = False) -> list[str]:
        now = time.monotonic()
        with self._lock:
            if not force and self._proxies and (now - self._fetched_at) < self.cache_seconds:
                return [p for p in self._proxies if p not in self._bad]

        try:
            raw_text = self._fetch_raw()
        except Exception as e:
            log.warning("ProxyScrape API fetch failed: %s", e)
            with self._lock:
                return [p for p in self._proxies if p not in self._bad]

        parsed: list[str] = []
        seen: set[str] = set()
        for line in raw_text.splitlines():
            p = _normalize_proxy_url(line)
            if p and p not in seen:
                seen.add(p)
                parsed.append(p)

        with self._lock:
            self._proxies = parsed
            self._bad.clear()
            self._fetched_at = time.monotonic()
            self._cursor = 0
            log.info("ProxyScrape API loaded %d proxies", len(self._proxies))
            return list(self._proxies)

    def next_proxy(self) -> Optional[str]:
        """Return the next available proxy URL, refreshing from ProxyScrape if needed."""
        with self._lock:
            available = [p for p in self._proxies if p not in self._bad]
            if available and (time.monotonic() - self._fetched_at) < self.cache_seconds:
                proxy = available[self._cursor % len(available)]
                self._cursor += 1
                return proxy

        refreshed = self.refresh(force=True)
        with self._lock:
            available = [p for p in refreshed if p not in self._bad]
            if not available:
                return None
            proxy = available[self._cursor % len(available)]
            self._cursor += 1
            return proxy

    def mark_bad(self, proxy_url: str) -> None:
        with self._lock:
            self._bad.add(proxy_url)


class NseSessionManager:
    """Manages direct NSE India HTTP sessions with ProxyScrape fallback on block."""

    def __init__(
        self,
        timeout: float = 8.0,
        proxy_timeout: float = 3.0,
        direct_block_cooldown: float = 180.0,
        proxy_backoff_seconds: float = 20.0,
        proxyscrape_enabled: bool = True,
        proxyscrape_api_url: str = DEFAULT_PROXYSCRAPE_URL,
        proxyscrape_max_attempts: int = 8,
        proxyscrape_cache_seconds: int = 300,
        client_factory: Optional[Callable[[Optional[str]], httpx.Client]] = None,
        proxy_pool: Optional[ProxyScrapePool] = None,
    ):
        self.timeout = timeout
        self.proxy_timeout = proxy_timeout
        self.direct_block_cooldown = direct_block_cooldown
        self.proxy_backoff_seconds = proxy_backoff_seconds
        self.proxyscrape_enabled = proxyscrape_enabled
        self.proxyscrape_max_attempts = max(1, proxyscrape_max_attempts)
        self._client_factory = client_factory
        self.proxy_pool = proxy_pool or ProxyScrapePool(
            api_url=proxyscrape_api_url,
            cache_seconds=proxyscrape_cache_seconds,
            timeout=timeout,
        )
        self._lock = threading.Lock()
        self._direct_client: Optional[httpx.Client] = None
        self._direct_warmed: bool = False
        self._host_blocked_until: dict[str, float] = {}
        self._proxy_backoff_until: float = 0.0
        self._proxy_client: Optional[httpx.Client] = None
        self._active_proxy: Optional[str] = None
        self._proxy_warmed: bool = False

    def _make_client(self, proxy_url: Optional[str] = None):
        if self._client_factory is not None:
            return self._client_factory(proxy_url)
        req_timeout = self.proxy_timeout if proxy_url else self.timeout
        if _cffi_requests is not None:
            sess = _cffi_requests.Session(impersonate="chrome", timeout=req_timeout)
            sess.headers.update(NSE_HEADERS)
            if proxy_url:
                sess.proxies = {"http": proxy_url, "https": proxy_url}
            return sess
        kwargs: dict = {
            "headers": NSE_HEADERS,
            "timeout": req_timeout,
            "follow_redirects": True,
        }
        if proxy_url:
            kwargs["proxy"] = proxy_url
        return httpx.Client(**kwargs)

    def _warm_nse_cookies(self, client: httpx.Client) -> None:
        """Visit NSE homepage so session cookies are populated for /api/* calls."""
        try:
            client.get("https://www.nseindia.com", headers=NSE_HOME_HEADERS)
        except Exception as e:
            log.debug("NSE cookie warm-up failed: %s", e)

    @staticmethod
    def _needs_nse_cookies(url: str) -> bool:
        host = urlparse(url).netloc.lower()
        return "www.nseindia.com" in host and "/api/" in url

    def _get_direct_client(self, force_warm: bool = False) -> httpx.Client:
        with self._lock:
            if self._direct_client is None:
                self._direct_client = self._make_client(None)
                self._direct_warmed = False
            client = self._direct_client
            needs_warm = force_warm or not self._direct_warmed
        if needs_warm:
            self._warm_nse_cookies(client)
            with self._lock:
                self._direct_warmed = True
        return client

    def _try_request(
        self,
        client,
        url: str,
        expect_json: bool,
        warm_before: bool = False,
    ) -> tuple[Optional[object], bool]:
        """Return (response_or_None, was_not_found_404)."""
        if warm_before:
            self._warm_nse_cookies(client)
        try:
            resp = client.get(url, headers=NSE_HEADERS)
        except Exception as e:
            log.debug("NSE HTTP error for %s: %s", url, e)
            return None, False
        if resp.status_code == 404:
            return None, True
        if is_blocked_response(resp, expect_json=expect_json):
            log.debug("NSE blocked/invalid response (%s) for %s", resp.status_code, url)
            return None, False
        return resp, False

    def get(self, url: str, expect_json: bool = False) -> Optional[httpx.Response]:
        """Fetch URL directly from NSE; if blocked, retry via ProxyScrape proxies."""
        need_cookies = self._needs_nse_cookies(url)
        host = urlparse(url).netloc.lower()
        now = time.monotonic()

        with self._lock:
            direct_in_cooldown = now < self._host_blocked_until.get(host, 0.0)

        # 1. Try direct NSE connection first (unless host is in block cooldown)
        if not direct_in_cooldown:
            direct_client = self._get_direct_client(force_warm=False)
            if need_cookies and not direct_client.cookies:
                self._warm_nse_cookies(direct_client)
            resp, is_404 = self._try_request(direct_client, url, expect_json=expect_json)
            if is_404:
                return None
            if resp is not None:
                return resp
            with self._lock:
                self._host_blocked_until[host] = time.monotonic() + self.direct_block_cooldown

        if not self.proxyscrape_enabled:
            return None

        if not direct_in_cooldown:
            log.info("Direct NSE request blocked/failed for %s; switching to ProxyScrape API fallback", url)

        # 2. Reuse active working proxy if we already have one
        with self._lock:
            active_client = self._proxy_client
            active_proxy = self._active_proxy
            proxy_warmed = self._proxy_warmed

        if active_client is not None and active_proxy is not None:
            resp, is_404 = self._try_request(
                active_client,
                url,
                expect_json=expect_json,
                warm_before=(need_cookies and not proxy_warmed),
            )
            if is_404:
                return None
            if resp is not None:
                with self._lock:
                    self._proxy_warmed = True
                return resp
            # Active proxy stopped working; retire it
            self.proxy_pool.mark_bad(active_proxy)
            with self._lock:
                self._proxy_client = None
                self._active_proxy = None
                self._proxy_warmed = False

        # 3. Rotate through ProxyScrape proxies (parallel race in prod, sequential when mocked)
        with self._lock:
            if time.monotonic() < self._proxy_backoff_until:
                return None

        candidates: list[str] = []
        for _ in range(self.proxyscrape_max_attempts):
            p = self.proxy_pool.next_proxy()
            if not p or p in candidates:
                break
            candidates.append(p)

        if not candidates:
            log.warning("ProxyScrape pool returned no available proxies")
            with self._lock:
                self._proxy_backoff_until = time.monotonic() + self.proxy_backoff_seconds
            return None

        if self._client_factory is not None:
            for attempt, proxy_url in enumerate(candidates):
                client = self._make_client(proxy_url)
                resp, is_404 = self._try_request(client, url, expect_json=expect_json, warm_before=need_cookies)
                if is_404:
                    client.close()
                    return None
                if resp is not None:
                    log.info("ProxyScrape fallback succeeded via %s (attempt %d)", proxy_url, attempt + 1)
                    with self._lock:
                        self._proxy_client = client
                        self._active_proxy = proxy_url
                        self._proxy_warmed = True
                    return resp
                self.proxy_pool.mark_bad(proxy_url)
                client.close()
            with self._lock:
                self._proxy_backoff_until = time.monotonic() + self.proxy_backoff_seconds
            return None

        def _probe(proxy_url: str):
            c = self._make_client(proxy_url)
            r, was_404 = self._try_request(c, url, expect_json=expect_json, warm_before=need_cookies)
            return proxy_url, c, r, was_404

        winner_resp: Optional[httpx.Response] = None
        with ThreadPoolExecutor(max_workers=min(8, len(candidates))) as pool:
            futs = [pool.submit(_probe, p) for p in candidates]
            for fut in as_completed(futs):
                proxy_url, client, resp, is_404 = fut.result()
                if is_404:
                    try:
                        client.close()
                    except Exception:
                        pass
                    return None
                if resp is not None and winner_resp is None:
                    winner_resp = resp
                    log.info("ProxyScrape fallback succeeded via %s", proxy_url)
                    with self._lock:
                        self._proxy_client = client
                        self._active_proxy = proxy_url
                        self._proxy_warmed = True
                    break
                else:
                    if resp is None:
                        self.proxy_pool.mark_bad(proxy_url)
                    try:
                        client.close()
                    except Exception:
                        pass

        if winner_resp is None:
            with self._lock:
                self._proxy_backoff_until = time.monotonic() + self.proxy_backoff_seconds
        return winner_resp


_DEFAULT_SESSION: Optional[NseSessionManager] = None
_DEFAULT_SESSION_LOCK = threading.Lock()


def get_nse_session() -> NseSessionManager:
    """Return a shared NseSessionManager configured from application settings."""
    global _DEFAULT_SESSION
    with _DEFAULT_SESSION_LOCK:
        if _DEFAULT_SESSION is None:
            from ..config import get_settings

            cfg = get_settings()
            _DEFAULT_SESSION = NseSessionManager(
                proxyscrape_enabled=cfg.proxyscrape_enabled,
                proxyscrape_api_url=cfg.proxyscrape_api_url,
                proxyscrape_max_attempts=cfg.proxyscrape_max_attempts,
                proxyscrape_cache_seconds=cfg.proxyscrape_cache_seconds,
            )
        return _DEFAULT_SESSION
