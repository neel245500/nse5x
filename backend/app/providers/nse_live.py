"""LIVE provider for National Stock Exchange of India (NSE).

Fetches all market data exclusively from official NSE India endpoints:
- Equity universe from NSE official archives
- Previous-session reference data from NSE official Bhavcopy
- Real-time equity quotes from NSE India APIs (equity-stockIndices & quote-equity)

When NSE blocks direct requests (401/403/429/503 or HTML challenge),
automatically falls back to the ProxyScrape API via NseSessionManager.
"""
from __future__ import annotations

import csv
import io
import logging
import urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta
from typing import Optional

from ..engine import IST
from .base import InstrumentInfo, MarketDataProvider, ProviderError, Quote, RefData
from .nse_client import NseSessionManager, get_nse_session

log = logging.getLogger(__name__)

ETF_HINTS = ("ETF", "BEES", "LIQUID", "GOLDBEES", "NIFTY", "SENSEX", "FUND", "INDEX", "INVIT", "REIT")

NSE_BULK_QUOTE_INDICES = (
    "NIFTY%20500",
    "NIFTY%20TOTAL%20MARKET",
    "SECURITIES%20IN%20F%26O",
)

_NSE_TIME_FORMATS = (
    "%d-%b-%Y %H:%M:%S",
    "%d-%b-%Y %H:%M",
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%dT%H:%M:%S",
)


def _parse_nse_timestamp(raw: Optional[str], fallback: datetime) -> datetime:
    if not raw or not isinstance(raw, str):
        return fallback
    cleaned = raw.strip()
    for fmt in _NSE_TIME_FORMATS:
        try:
            dt = datetime.strptime(cleaned, fmt)
            return dt.replace(tzinfo=IST)
        except ValueError:
            continue
    return fallback


def _to_float(val) -> Optional[float]:
    if val is None or val == "" or val == "-":
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


class NseLiveProvider(MarketDataProvider):
    mode = "LIVE"
    name = "nse-live"

    def __init__(
        self,
        timeout: float = 10.0,
        session: Optional[NseSessionManager] = None,
        max_single_quote_fallbacks: int = 25,
    ):
        self.timeout = timeout
        self.session = session or get_nse_session()
        self.max_single_quote_fallbacks = max_single_quote_fallbacks

    # --- Universe -------------------------------------------------------------------------------
    def fetch_universe(self) -> list[InstrumentInfo]:
        """Fetch active regular NSE EQ instruments from NSE India."""
        urls = [
            "https://archives.nseindia.com/content/indices/ind_nifty500list.csv",
            "https://archives.nseindia.com/content/equities/EQUITY_L.csv",
        ]
        text = ""
        for url in urls:
            r = self.session.get(url, expect_json=False)
            if r is not None and len(r.text) > 1000:
                text = r.text
                break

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
        for offset in range(8):
            cand_date = prev_session - timedelta(days=offset)
            d_str = cand_date.strftime("%d%m%Y")
            url = f"https://archives.nseindia.com/products/content/sec_bhavdata_full_{d_str}.csv"
            r = self.session.get(url, expect_json=False)
            if r is not None and len(r.text) > 5000:
                bhav_text = r.text
                actual_date = cand_date
                log.info("Loaded official NSE Bhavcopy for %s (%s bytes)", cand_date, len(r.text))
                break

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
                close_val = clean.get("CLOSE_PRICE") or clean.get("LAST_PRICE") or clean.get("PREV_CLOSE")
                vol_val = clean.get("TTL_TRD_QNTY")
                pc = _to_float(close_val)
                pv = _to_float(vol_val)
                if pc is not None and pv is not None:
                    out[sym] = RefData(pc, pv, actual_date.isoformat())

        log.info("Loaded reference for %d stocks from Bhavcopy", len(out))
        return out

    # --- Live quotes (NSE India only, ProxyScrape fallback on block) ----------------------------
    @staticmethod
    def _quote_from_index_item(item: dict, as_of: datetime) -> Optional[Quote]:
        sym = (item.get("symbol") or "").strip().upper()
        if not sym:
            return None
        ltp = _to_float(item.get("lastPrice"))
        if ltp is None:
            return None
        prev_c = _to_float(item.get("previousClose"))
        vol = _to_float(item.get("totalTradedVolume"))
        open_p = _to_float(item.get("open"))
        high_p = _to_float(item.get("dayHigh"))
        low_p = _to_float(item.get("dayLow"))
        chg = _to_float(item.get("change"))
        if chg is None and prev_c is not None:
            chg = ltp - prev_c
        chg_pct = _to_float(item.get("pChange"))
        qt = _parse_nse_timestamp(item.get("lastUpdateTime"), as_of)

        return Quote(
            symbol=sym,
            ltp=ltp,
            volume=vol,
            quote_time=qt,
            prev_close=prev_c,
            open=open_p,
            high=high_p,
            low=low_p,
            change=chg,
            change_pct=chg_pct,
        )

    def _fetch_single_quote(self, sym: str, as_of: datetime) -> Optional[Quote]:
        encoded = urllib.parse.quote(sym)
        url = f"https://www.nseindia.com/api/quote-equity?symbol={encoded}"
        r = self.session.get(url, expect_json=True)
        if r is None:
            return None
        try:
            payload = r.json()
        except Exception:
            return None

        price_info = payload.get("priceInfo") or {}
        meta = payload.get("metadata") or {}
        intraday = price_info.get("intraDayHighLow") or {}
        pre_open = payload.get("preOpenMarket") or {}

        ltp = _to_float(price_info.get("lastPrice"))
        if ltp is None:
            return None
        prev_c = _to_float(price_info.get("previousClose"))
        open_p = _to_float(price_info.get("open"))
        high_p = _to_float(intraday.get("max"))
        low_p = _to_float(intraday.get("min"))
        vwap = _to_float(price_info.get("vwap"))
        chg = _to_float(price_info.get("change"))
        if chg is None and prev_c is not None:
            chg = ltp - prev_c
        chg_pct = _to_float(price_info.get("pChange"))
        vol = _to_float(pre_open.get("totalTradedVolume"))
        qt = _parse_nse_timestamp(meta.get("lastUpdateTime"), as_of)

        return Quote(
            symbol=sym,
            ltp=ltp,
            volume=vol,
            quote_time=qt,
            prev_close=prev_c,
            vwap=vwap,
            open=open_p,
            high=high_p,
            low=low_p,
            change=chg,
            change_pct=chg_pct,
        )

    def fetch_quotes(self, symbols: list[str], as_of: datetime) -> dict[str, Quote]:
        """Fetch live quotes exclusively from NSE India (with ProxyScrape fallback on block)."""
        unique_syms = list(dict.fromkeys(s.strip().upper() for s in symbols if s and s.strip()))
        requested = set(unique_syms)
        out: dict[str, Quote] = {}
        if not requested:
            return out

        for idx_name in NSE_BULK_QUOTE_INDICES:
            if len(out) >= len(requested):
                break
            url = f"https://www.nseindia.com/api/equity-stockIndices?index={idx_name}"
            r = self.session.get(url, expect_json=True)
            if r is None:
                # If NSE could not be reached even with ProxyScrape fallback, stop for this tick
                if not out:
                    break
                continue
            try:
                data = r.json()
            except Exception:
                continue
            for item in data.get("data") or []:
                q = self._quote_from_index_item(item, as_of)
                if q and q.symbol in requested and q.symbol not in out:
                    out[q.symbol] = q

        missing = [s for s in unique_syms if s not in out]
        if missing and self.max_single_quote_fallbacks > 0 and (out or len(unique_syms) <= 10):
            to_fetch = missing[: self.max_single_quote_fallbacks]
            with ThreadPoolExecutor(max_workers=5) as pool:
                futures = {pool.submit(self._fetch_single_quote, sym, as_of): sym for sym in to_fetch}
                for fut in as_completed(futures):
                    q = fut.result()
                    if q and q.ltp is not None:
                        out[q.symbol] = q

        log.info("NSE Live: fetched %d live quotes out of %d requested symbols", len(out), len(unique_syms))
        return out
