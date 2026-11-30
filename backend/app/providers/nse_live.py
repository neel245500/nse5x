"""LIVE provider for National Stock Exchange of India (NSE).

Fetches active NSE equity universe from NSE India official archives,
previous-session reference data from NSE official Bhavcopy,
and real-time quotes via Yahoo Finance NSE feed (.NS).
No API key required. Uses real exchange market data.
"""
from __future__ import annotations

import csv
import io
import logging
import threading
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta
from typing import Optional

import httpx

from ..engine import IST
from .base import InstrumentInfo, MarketDataProvider, ProviderError, Quote, RefData

log = logging.getLogger(__name__)

ETF_HINTS = ("ETF", "BEES", "LIQUID", "GOLDBEES", "NIFTY", "SENSEX", "FUND", "INDEX", "INVIT", "REIT")
DEFAULT_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"


class NseLiveProvider(MarketDataProvider):
    mode = "LIVE"
    name = "nse-live"

    def __init__(self, timeout: float = 6.0):
        self.timeout = timeout
        self.headers = {"User-Agent": DEFAULT_UA, "Accept": "*/*"}
        self._crumb_lock = threading.Lock()
        self._client: Optional[httpx.Client] = None
        self._crumb: Optional[str] = None
        self._quote_client = httpx.Client(
            headers=self.headers,
            timeout=timeout,
            limits=httpx.Limits(max_keepalive_connections=50, max_connections=60),
            follow_redirects=True,
        )

    def _get_yfinance_client(self) -> tuple[httpx.Client, str]:
        with self._crumb_lock:
            if self._client is not None and self._crumb:
                return self._client, self._crumb
            client = httpx.Client(headers=self.headers, timeout=self.timeout, follow_redirects=True)
            try:
                client.get("https://fc.yahoo.com")
                crumb_resp = client.get("https://query2.finance.yahoo.com/v1/test/getcrumb")
                if crumb_resp.status_code == 200 and crumb_resp.text.strip():
                    self._crumb = crumb_resp.text.strip()
                    self._client = client
                    return self._client, self._crumb
            except Exception as e:
                log.warning("Failed to obtain Yahoo Finance crumb: %s", e)
            self._client = client
            self._crumb = ""
            return self._client, self._crumb

    def _reset_crumb(self):
        with self._crumb_lock:
            self._client = None
            self._crumb = None

    # --- Universe -------------------------------------------------------------------------------
    def fetch_universe(self) -> list[InstrumentInfo]:
        """Fetch active regular NSE EQ instruments from NSE India."""
        urls = [
            "https://archives.nseindia.com/content/indices/ind_nifty500list.csv",
            "https://archives.nseindia.com/content/equities/EQUITY_L.csv",
        ]
        text = ""
        for url in urls:
            try:
                with httpx.Client(headers=self.headers, follow_redirects=True, timeout=15.0) as client:
                    r = client.get(url)
                    if r.status_code == 200 and len(r.text) > 1000:
                        text = r.text
                        break
            except Exception as e:
                log.warning("Failed to fetch universe from %s: %s", url, e)

        if not text:
            raise ProviderError("Failed to fetch NSE universe from official sources")

        reader = csv.DictReader(io.StringIO(text))
        out = []
        seen = set()
        for row in reader:
            series = (row.get(" SERIES") or row.get("SERIES") or row.get("Series") or "").strip()
            sym = (row.get("SYMBOL") or row.get("Symbol") or "").strip().upper()
            name = (row.get("NAME OF COMPANY") or row.get("Company Name") or "").strip()
            isin = (row.get(" ISIN NUMBER") or row.get("ISIN NUMBER") or row.get("ISIN Code") or "").strip()

            if series and series != "EQ":
                continue
            if not sym or "-" in sym or sym in seen:
                continue
            if any(h in sym or h in name.upper() for h in ETF_HINTS):
                continue

            seen.add(sym)
            out.append(InstrumentInfo(sym, name or sym, isin=isin))

        log.info("NSE Live universe: loaded %d regular EQ instruments", len(out))
        return out

    # --- Reference (previous session close + total volume from Bhavcopy) -------------------------
    def fetch_reference(self, instruments: list[InstrumentInfo], prev_session: date) -> dict[str, RefData]:
        """Fetch official NSE daily Bhavcopy to get previous session close & volume."""
        bhav_text = ""
        actual_date = prev_session
        headers = dict(self.headers)
        with httpx.Client(headers=headers, follow_redirects=True, timeout=20.0) as client:
            for offset in range(8):
                cand_date = prev_session - timedelta(days=offset)
                d_str = cand_date.strftime("%d%m%Y")
                url = f"https://archives.nseindia.com/products/content/sec_bhavdata_full_{d_str}.csv"
                try:
                    r = client.get(url)
                    if r.status_code == 200 and len(r.text) > 5000:
                        bhav_text = r.text
                        actual_date = cand_date
                        log.info("Loaded official NSE Bhavcopy for %s (%s bytes)", cand_date, len(r.text))
                        break
                except Exception as e:
                    log.debug("Bhavcopy not available for %s: %s", cand_date, e)

        out: dict[str, RefData] = {}
        if bhav_text:
            reader = csv.DictReader(io.StringIO(bhav_text))
            for row in reader:
                clean = {k.strip(): v.strip() for k, v in row.items()}
                series = clean.get("SERIES", "")
                if series != "EQ":
                    continue
                sym = clean.get("SYMBOL", "").upper()
                if not sym:
                    continue
                try:
                    close_val = clean.get("CLOSE_PRICE") or clean.get("LAST_PRICE") or clean.get("PREV_CLOSE")
                    vol_val = clean.get("TTL_TRD_QNTY")
                    pc = float(close_val) if close_val else None
                    pv = float(vol_val) if vol_val else None
                    if pc is not None and pv is not None:
                        out[sym] = RefData(pc, pv, actual_date.isoformat())
                except (ValueError, TypeError):
                    continue

        log.info("Loaded reference for %d stocks from Bhavcopy", len(out))
        return out

    # --- Live quotes ---------------------------------------------------------------------------
    def fetch_quotes(self, symbols: list[str], as_of: datetime) -> dict[str, Quote]:
        """Fetch live quotes from Yahoo Finance v8 chart feed (ultra-fast, unblocked & pooled)."""
        out: dict[str, Quote] = {}
        unique_syms = list(dict.fromkeys(symbols))

        def fetch_single(sym: str) -> Optional[Quote]:
            encoded = urllib.parse.quote(sym)
            urls = [
                f"https://query1.finance.yahoo.com/v8/finance/chart/{encoded}.NS?range=1d&interval=1d",
                f"https://query2.finance.yahoo.com/v8/finance/chart/{encoded}.NS?range=1d&interval=1d",
            ]
            for url in urls:
                try:
                    r = self._quote_client.get(url)
                    if r.status_code == 200:
                        data = r.json()
                        res = data.get("chart", {}).get("result")
                        if res and len(res) > 0:
                            meta = res[0].get("meta", {})
                            ltp = meta.get("regularMarketPrice")
                            vol = meta.get("regularMarketVolume")
                            prev_c = meta.get("chartPreviousClose")
                            high_p = meta.get("regularMarketDayHigh")
                            low_p = meta.get("regularMarketDayLow")
                            chg_pct = meta.get("regularMarketChangePercent")
                            ts = meta.get("regularMarketTime")
                            qt = datetime.fromtimestamp(ts, tz=IST) if ts else as_of
                            chg = (float(ltp) - float(prev_c)) if (ltp is not None and prev_c is not None) else None

                            return Quote(
                                symbol=sym,
                                ltp=float(ltp) if ltp is not None else None,
                                volume=float(vol) if vol is not None else None,
                                quote_time=qt,
                                prev_close=float(prev_c) if prev_c is not None else None,
                                high=float(high_p) if high_p is not None else None,
                                low=float(low_p) if low_p is not None else None,
                                change=float(chg) if chg is not None else None,
                                change_pct=float(chg_pct) if chg_pct is not None else None,
                            )
                except Exception:
                    continue
            return None

        with ThreadPoolExecutor(max_workers=30) as pool:
            futures = {pool.submit(fetch_single, sym): sym for sym in unique_syms}
            for fut in as_completed(futures):
                q = fut.result()
                if q and q.ltp is not None:
                    out[q.symbol] = q

        log.info("NSE Live: fetched %d live quotes out of %d requested symbols", len(out), len(unique_syms))
        return out
