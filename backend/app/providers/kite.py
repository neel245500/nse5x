"""LIVE provider: Zerodha Kite Connect (https://kite.trade). Requires a paid API subscription and a
daily access token (see docs/PROVIDERS.md). Rate limits (as documented by Kite): quote 1 req/s,
historical 3 req/s. We batch quotes (<=500 symbols/request) and throttle accordingly.

To use a different broker, implement MarketDataProvider (base.py) and register it in main.py.
"""
from __future__ import annotations

import csv
import io
import logging
import threading
import time
from datetime import date, datetime, timedelta

import httpx

from ..engine import IST
from .base import InstrumentInfo, MarketDataProvider, ProviderError, Quote, RefData

log = logging.getLogger(__name__)
BASE = "https://api.kite.trade"
ETF_HINTS = ("ETF", "BEES", "LIQUID", "GOLDBEES", "NIFTY", "SENSEX", "FUND", "INDEX")


def verify_kite_credentials(api_key: str, access_token: str, timeout: float = 8.0) -> tuple[bool, dict | None, str]:
    """Verify Kite Connect credentials against /user/profile."""
    if not api_key or not access_token:
        return False, None, "Both KITE_API_KEY and KITE_ACCESS_TOKEN are required"
    headers = {"X-Kite-Version": "3", "Authorization": f"token {api_key.strip()}:{access_token.strip()}"}
    try:
        with httpx.Client(base_url=BASE, headers=headers, timeout=timeout) as client:
            r = client.get("/user/profile")
            if r.status_code == 200:
                data = r.json()
                if data.get("status") == "success":
                    return True, data.get("data", {}), ""
                return False, None, data.get("message", "Unknown response from Kite")
            elif r.status_code in (401, 403):
                try:
                    err = r.json().get("message", f"Authentication failed ({r.status_code})")
                except Exception:
                    err = f"Authentication failed ({r.status_code}): Invalid API key or access token"
                return False, None, err
            else:
                return False, None, f"Kite API returned HTTP {r.status_code}"
    except httpx.TimeoutException:
        return False, None, "Connection timeout to https://api.kite.trade"
    except Exception as e:
        return False, None, f"Network error connecting to Kite API: {e}"


class UnconfiguredKiteProvider(MarketDataProvider):
    mode = "LIVE"
    name = "kite (disconnected)"

    def fetch_universe(self) -> list[InstrumentInfo]:
        return []

    def fetch_reference(self, instruments, prev_session):
        return {}

    def fetch_quotes(self, symbols, as_of):
        return {}

    def fetch_historical_candles(self, token: str, interval: str = "15minute", from_date: str = "", to_date: str = "") -> list[list]:
        return []


class KiteProvider(MarketDataProvider):
    mode = "LIVE"
    name = "kite"

    def __init__(self, api_key: str, access_token: str, timeout: float = 15.0, retries: int = 3):
        if not api_key or not access_token:
            raise ProviderError("KITE_API_KEY / KITE_ACCESS_TOKEN not set")
        self.api_key = api_key
        self.access_token = access_token
        self.headers = {
            "X-Kite-Version": "3",
            "Authorization": f"token {api_key}:{access_token}",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        }
        self.client = httpx.Client(base_url=BASE, headers=self.headers, timeout=timeout)
        self.retries = retries
        self._last_quote_call = 0.0
        self._last_hist_call = 0.0
        self._hist_lock = threading.Lock()
        self._tokens: dict[str, str] = {}
        self.auth_failed: bool = False

    def get_profile(self) -> dict:
        return self._get("/user/profile").get("data", {})

    # --- HTTP helper with retry/backoff/rate-limit handling -------------------------------------
    def _get(self, path: str, params=None, raw: bool = False):
        delay = 1.0
        for attempt in range(1, self.retries + 1):
            try:
                r = self.client.get(path, params=params)
                if r.status_code == 429:
                    raise ProviderError("rate limited (429)")
                if r.status_code in (401, 403):
                    if "Just a moment" in r.text or "<!DOCTYPE html>" in r.text:
                        raise ProviderError("Cloudflare WAF challenge (403): URI length or rate-limit")
                    self.auth_failed = True
                    raise ProviderError(f"auth failed ({r.status_code}): access token expired? regenerate it")
                if r.status_code >= 500:
                    raise ProviderError(f"server error {r.status_code}")
                r.raise_for_status()
                return r.text if raw else r.json()
            except ProviderError as e:
                if "auth failed" in str(e) or attempt == self.retries:
                    raise
                log.warning("Kite %s attempt %d failed: %s", path, attempt, e)
            except (httpx.TimeoutException, httpx.TransportError) as e:
                if attempt == self.retries:
                    raise ProviderError(f"network error: {e}") from e
                log.warning("Kite %s attempt %d network error: %s", path, attempt, e)
            time.sleep(delay)
            delay *= 2

    # --- Universe -------------------------------------------------------------------------------
    def fetch_universe(self) -> list[InstrumentInfo]:
        text = self._get("/instruments/NSE", raw=True)
        out = []
        for row in csv.DictReader(io.StringIO(text)):
            if row.get("segment") != "NSE" or row.get("instrument_type") != "EQ":
                continue
            sym = (row.get("tradingsymbol") or "").strip().upper()
            name = (row.get("name") or "").strip()
            # '-BE', '-SM', '-ST' etc. suffixes = non-regular series; ETFs/index funds filtered heuristically
            if not sym or "-" in sym or not name:
                continue
            if any(h in sym or h in name.upper() for h in ETF_HINTS):
                continue
            out.append(InstrumentInfo(sym, name, token=str(row["instrument_token"])))
            self._tokens[sym] = str(row["instrument_token"])
        log.info("Kite universe: %d NSE EQ instruments", len(out))
        return out

    # --- Reference (previous session close + total volume) ---------------------------------------
    def fetch_reference(self, instruments, prev_session: date) -> dict[str, RefData]:
        out: dict[str, RefData] = {}
        # Fast path: load official NSE Bhavcopy (instant ~0.3s for all instruments)
        try:
            with httpx.Client(headers={"User-Agent": "Mozilla/5.0"}, follow_redirects=True, timeout=12.0) as client:
                for offset in range(7):
                    cand_date = prev_session - timedelta(days=offset)
                    d_str = cand_date.strftime("%d%m%Y")
                    url = f"https://archives.nseindia.com/products/content/sec_bhavdata_full_{d_str}.csv"
                    resp = client.get(url)
                    if resp.status_code == 200 and len(resp.text) > 5000:
                        reader = csv.DictReader(io.StringIO(resp.text))
                        for row in reader:
                            clean = {k.strip(): v.strip() for k, v in row.items()}
                            if clean.get("SERIES") == "EQ":
                                s = clean.get("SYMBOL", "").upper()
                                if s:
                                    try:
                                        c = float(clean.get("CLOSE_PRICE") or clean.get("LAST_PRICE") or clean.get("PREV_CLOSE"))
                                        v = float(clean.get("TTL_TRD_QNTY"))
                                        out[s] = RefData(c, v, cand_date.isoformat())
                                    except (ValueError, TypeError):
                                        pass
                        log.info("Kite: loaded reference for %d stocks from official NSE Bhavcopy (%s)", len(out), cand_date)
                        if len(out) > 500:
                            return out
        except Exception as e:
            log.warning("Bhavcopy reference fetch failed: %s; falling back to Kite historical API", e)

        # Fallback to Kite historical candles
        frm = (prev_session - timedelta(days=7)).isoformat()
        to = prev_session.isoformat()
        for i, ins in enumerate(instruments):
            token = ins.token or self._tokens.get(ins.symbol)
            if not token:
                continue
            try:
                data = self._get(f"/instruments/historical/{token}/day", {"from": frm, "to": to})
                candles = data.get("data", {}).get("candles", [])
                # candle: [timestamp, open, high, low, close, volume]; pick the candle for prev_session
                match = [c for c in candles if str(c[0])[:10] == to]
                if match:
                    c = match[-1]
                    out[ins.symbol] = RefData(float(c[4]), float(c[5]), to)
            except ProviderError as e:
                log.warning("reference fetch failed for %s: %s", ins.symbol, e)
            time.sleep(0.36)  # <= 3 req/s
            if i and i % 200 == 0:
                log.info("reference progress %d/%d", i, len(instruments))
        return out

    # --- Live quotes ---------------------------------------------------------------------------
    def fetch_quotes(self, symbols, as_of: datetime) -> dict[str, Quote]:
        out: dict[str, Quote] = {}
        batch_size = 200  # <= 200 symbols per request to stay within Cloudflare URI length limits
        for i in range(0, len(symbols), batch_size):
            batch = [s for s in symbols[i:i + batch_size] if "&" not in s]
            wait = 1.05 - (time.monotonic() - self._last_quote_call)
            if wait > 0:
                time.sleep(wait)
            self._last_quote_call = time.monotonic()
            def _format_key(s: str) -> str:
                if ":" in s:
                    return s
                if s in ("NIFTY 50", "NIFTY BANK", "NIFTY IT"):
                    return f"NSE:{s}"
                is_fno = (
                    (s.startswith(("NIFTY", "BANKNIFTY", "FINNIFTY", "MIDCPNIFTY")) and len(s) > 10)
                    or (len(s) >= 8 and (s.endswith("CE") or s.endswith("PE")) and any(c.isdigit() for c in s[-6:]))
                    or (s.endswith("FUT") and any(c.isdigit() for c in s))
                )
                if is_fno:
                    return f"NFO:{s}"
                return f"NSE:{s}"

            params = [("i", _format_key(s)) for s in batch]
            data = self._get("/quote", params).get("data", {})
            for key, q in data.items():
                sym = key.split(":", 1)[1] if ":" in key else key
                ts = q.get("timestamp")
                qt = None
                if ts:
                    qt = datetime.strptime(ts, "%Y-%m-%d %H:%M:%S").replace(tzinfo=IST)
                vol = q.get("volume")  # Kite: volume traded today; absent on some responses
                buy_qty = q.get("buy_quantity")
                sell_qty = q.get("sell_quantity")
                vwap_val = q.get("average_price")
                depth_data = q.get("depth")
                oi_val = q.get("oi")

                out[sym] = Quote(
                    sym,
                    q.get("last_price") or None,
                    float(vol) if vol is not None else None,
                    qt,
                    (q.get("ohlc") or {}).get("close"),
                    buy_quantity=float(buy_qty) if buy_qty is not None else None,
                    sell_quantity=float(sell_qty) if sell_qty is not None else None,
                    vwap=float(vwap_val) if vwap_val is not None else None,
                    depth=depth_data if isinstance(depth_data, dict) else None,
                    oi=float(oi_val) if oi_val is not None else None,
                )
        return out

    def fetch_historical_candles(self, token: str, interval: str = "15minute", from_date: str = "", to_date: str = "") -> list[list]:
        """Fetches real historical OHLCV candles from Kite Connect API, throttled to <= 3 req/s."""
        if getattr(self, "auth_failed", False):
            return []
        try:
            with self._hist_lock:
                wait = 0.35 - (time.monotonic() - self._last_hist_call)
                if wait > 0:
                    time.sleep(wait)
                self._last_hist_call = time.monotonic()
            params = {}
            if from_date:
                params["from"] = from_date
            if to_date:
                params["to"] = to_date
            res = self._get(f"/instruments/historical/{token}/{interval}", params=params)
            return res.get("data", {}).get("candles", [])
        except Exception as e:
            log.warning("Historical candles fetch error for token %s (%s): %s", token, interval, e)
            return []
