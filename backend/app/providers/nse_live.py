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

    def __init__(self, timeout: float = 12.0):
        self.timeout = timeout
        self.headers = {"User-Agent": DEFAULT_UA}
        self._crumb_lock = threading.Lock()
        self._client: Optional[httpx.Client] = None
        self._crumb: Optional[str] = None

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
            "https://archives.nseindia.com/content/equities/EQUITY_L.csv",
            "https://archives.nseindia.com/content/indices/ind_nifty500list.csv",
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
        """Batch-fetch live quotes from Yahoo Finance NSE feed."""
        client, crumb = self._get_yfinance_client()
        out: dict[str, Quote] = {}
        batches = [symbols[i:i + 100] for i in range(0, len(symbols), 100)]

        def fetch_one_batch(b: list[str]) -> list[dict]:
            sym_list = [f"{s}.NS" for s in b]
            sym_str = urllib.parse.quote(",".join(sym_list))
            url = f"https://query1.finance.yahoo.com/v7/finance/quote?symbols={sym_str}"
            if crumb:
                url += f"&crumb={crumb}"
            try:
                resp = client.get(url)
                if resp.status_code == 401:
                    self._reset_crumb()
                    c, new_crumb = self._get_yfinance_client()
                    url_retry = f"https://query1.finance.yahoo.com/v7/finance/quote?symbols={sym_str}&crumb={new_crumb}"
                    resp = c.get(url_retry)
                if resp.status_code == 200:
                    data = resp.json()
                    return data.get("quoteResponse", {}).get("result", [])
            except Exception as e:
                log.warning("Error fetching batch of %d symbols: %s", len(b), e)
            return []

        with ThreadPoolExecutor(max_workers=6) as pool:
            futures = [pool.submit(fetch_one_batch, b) for b in batches]
            for f in as_completed(futures):
                items = f.result()
                for item in items:
                    raw_sym = item.get("symbol", "")
                    sym = raw_sym.replace(".NS", "").upper()
                    ltp = item.get("regularMarketPrice")
                    vol = item.get("regularMarketVolume")
                    prev_c = item.get("regularMarketPreviousClose")
                    open_p = item.get("regularMarketOpen")
                    high_p = item.get("regularMarketDayHigh")
                    low_p = item.get("regularMarketDayLow")
                    chg = item.get("regularMarketChange")
                    chg_pct = item.get("regularMarketChangePercent")
                    mcap = item.get("marketCap")
                    ts = item.get("regularMarketTime")
                    qt = datetime.fromtimestamp(ts, tz=IST) if ts else as_of

                    out[sym] = Quote(
                        symbol=sym,
                        ltp=float(ltp) if ltp is not None else None,
                        volume=float(vol) if vol is not None else None,
                        quote_time=qt,
                        prev_close=float(prev_c) if prev_c is not None else None,
                        open=float(open_p) if open_p is not None else None,
                        high=float(high_p) if high_p is not None else None,
                        low=float(low_p) if low_p is not None else None,
                        change=float(chg) if chg is not None else None,
                        change_pct=float(chg_pct) if chg_pct is not None else None,
                        market_cap=float(mcap) if mcap is not None else None,
                    )

        log.info("NSE Live: fetched %d live quotes out of %d requested symbols", len(out), len(symbols))
        return out
