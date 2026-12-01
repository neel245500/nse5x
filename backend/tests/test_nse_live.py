"""Unit tests for NSE-only NseLiveProvider and ProxyScrape fallback."""
from datetime import date, datetime

import httpx

from app.engine import IST
from app.providers.base import InstrumentInfo
from app.providers.nse_client import NseSessionManager, ProxyScrapePool
from app.providers.nse_live import NseLiveProvider


class _FakeResponse:
    def __init__(self, status_code: int, text: str = "", json_data=None):
        self.status_code = status_code
        self.text = text
        self._json = json_data

    def json(self):
        if self._json is not None:
            return self._json
        raise ValueError("not json")


class _FakeClient:
    def __init__(self, handler):
        self._handler = handler
        self.cookies = {"nsit": "ok"}

    def get(self, url, headers=None):
        return self._handler(url)

    def close(self):
        pass


def test_direct_nse_succeeds_without_proxyscrape():
    proxy_calls = []
    pool = ProxyScrapePool(fetcher=lambda url: proxy_calls.append(url) or "1.2.3.4:8080")

    def direct_handler(url):
        if "equity-stockIndices" in url:
            return _FakeResponse(200, '{"data": []}', {"data": []})
        return _FakeResponse(200, "ok")

    mgr = NseSessionManager(
        proxyscrape_enabled=True,
        client_factory=lambda proxy: _FakeClient(direct_handler),
        proxy_pool=pool,
    )
    resp = mgr.get("https://www.nseindia.com/api/equity-stockIndices?index=NIFTY%20500", expect_json=True)
    assert resp is not None
    assert resp.status_code == 200
    assert proxy_calls == []


def test_blocked_nse_falls_back_to_proxyscrape_and_rotates():
    proxy_calls = []
    pool = ProxyScrapePool(
        fetcher=lambda url: proxy_calls.append(url) or "10.0.0.1:8080\n10.0.0.2:8080\n"
    )

    def make_client(proxy_url):
        if proxy_url is None:
            return _FakeClient(lambda url: _FakeResponse(403, "<html>Access Denied</html>"))
        if proxy_url == "http://10.0.0.1:8080":
            return _FakeClient(lambda url: _FakeResponse(429, "rate limited"))
        return _FakeClient(
            lambda url: _FakeResponse(200, '{"data": [{"symbol": "RELIANCE"}]}', {"data": [{"symbol": "RELIANCE"}]})
        )

    mgr = NseSessionManager(
        proxyscrape_enabled=True,
        proxyscrape_max_attempts=3,
        client_factory=make_client,
        proxy_pool=pool,
    )
    resp = mgr.get("https://www.nseindia.com/api/equity-stockIndices?index=NIFTY%20500", expect_json=True)
    assert resp is not None
    assert resp.json()["data"][0]["symbol"] == "RELIANCE"
    assert len(proxy_calls) == 1
    assert mgr._active_proxy == "http://10.0.0.2:8080"


def test_404_does_not_trigger_proxyscrape():
    proxy_calls = []
    pool = ProxyScrapePool(fetcher=lambda url: proxy_calls.append(url) or "1.2.3.4:8080")
    mgr = NseSessionManager(
        proxyscrape_enabled=True,
        client_factory=lambda proxy: _FakeClient(lambda url: _FakeResponse(404, "Not Found")),
        proxy_pool=pool,
    )
    resp = mgr.get("https://archives.nseindia.com/products/content/sec_bhavdata_full_01122026.csv")
    assert resp is None
    assert proxy_calls == []


def test_nse_live_provider_fetch_quotes_from_nse_only():
    as_of = datetime(2026, 12, 1, 11, 15, 0, tzinfo=IST)

    def handler(url):
        if "index=NIFTY%20500" in url:
            return _FakeResponse(
                200,
                "{}",
                {
                    "data": [
                        {"symbol": "NIFTY 500", "lastPrice": 22000.0},
                        {
                            "symbol": "RELIANCE",
                            "lastPrice": 1310.5,
                            "previousClose": 1290.0,
                            "totalTradedVolume": 4500000,
                            "open": 1295.0,
                            "dayHigh": 1315.0,
                            "dayLow": 1292.0,
                            "change": 20.5,
                            "pChange": 1.59,
                            "lastUpdateTime": "01-Dec-2026 11:14:30",
                        },
                    ]
                },
            )
        if "quote-equity?symbol=SMALLCAP" in url:
            return _FakeResponse(
                200,
                "{}",
                {
                    "priceInfo": {
                        "lastPrice": 250.25,
                        "previousClose": 245.0,
                        "open": 246.0,
                        "vwap": 248.5,
                        "change": 5.25,
                        "pChange": 2.14,
                        "intraDayHighLow": {"min": 245.5, "max": 251.0},
                    },
                    "preOpenMarket": {"totalTradedVolume": 120000},
                    "metadata": {"lastUpdateTime": "01-Dec-2026 11:14:00"},
                },
            )
        return _FakeResponse(200, '{"data": []}', {"data": []})

    mgr = NseSessionManager(
        proxyscrape_enabled=False,
        client_factory=lambda proxy: _FakeClient(handler),
    )
    provider = NseLiveProvider(session=mgr)
    quotes = provider.fetch_quotes(["RELIANCE", "SMALLCAP"], as_of)

    assert set(quotes.keys()) == {"RELIANCE", "SMALLCAP"}
    rel = quotes["RELIANCE"]
    assert rel.ltp == 1310.5
    assert rel.volume == 4500000.0
    assert rel.prev_close == 1290.0
    assert rel.quote_time == datetime(2026, 12, 1, 11, 14, 30, tzinfo=IST)

    sc = quotes["SMALLCAP"]
    assert sc.ltp == 250.25
    assert sc.vwap == 248.5
    assert sc.volume == 120000.0


def test_nse_live_provider_universe_and_reference():
    universe_csv = (
        "SYMBOL,NAME OF COMPANY, SERIES, DATE OF LISTING, PAID UP VALUE, MARKET LOT, ISIN NUMBER, FACE VALUE\n"
        "RELIANCE,Reliance Industries Limited, EQ, 29-NOV-1977, 10, 1, INE002A01018, 10\n"
        "NIFTYBEES,Nippon India ETF Nifty BeES, EQ, 08-JAN-2002, 10, 1, INF204KB14I2, 10\n"
        + "\n".join(f"SYM{i:03d},Company {i}, EQ, 01-JAN-2020, 10, 1, INE000A01{i:03d}, 10" for i in range(40))
    )
    bhav_csv = (
        "SYMBOL, SERIES, DATE1, PREV_CLOSE, OPEN_PRICE, HIGH_PRICE, LOW_PRICE, LAST_PRICE, CLOSE_PRICE, AVG_PRICE, TTL_TRD_QNTY\n"
        "RELIANCE, EQ, 30-Nov-2026, 1280.0, 1285.0, 1295.0, 1280.0, 1290.0, 1290.0, 1288.0, 8000000\n"
        + "\n".join(f"SYM{i:03d}, EQ, 30-Nov-2026, 100, 100, 105, 99, 102, 102, 101, 50000" for i in range(100))
    )

    def handler(url):
        if "ind_nifty500list.csv" in url or "EQUITY_L.csv" in url:
            return _FakeResponse(200, universe_csv)
        if "sec_bhavdata_full_" in url:
            return _FakeResponse(200, bhav_csv)
        return _FakeResponse(404, "")

    mgr = NseSessionManager(
        proxyscrape_enabled=False,
        client_factory=lambda proxy: _FakeClient(handler),
    )
    provider = NseLiveProvider(session=mgr)
    instruments = provider.fetch_universe()
    syms = {i.symbol for i in instruments}
    assert "RELIANCE" in syms
    assert "NIFTYBEES" not in syms

    refs = provider.fetch_reference(instruments, date(2026, 11, 30))
    assert refs["RELIANCE"].prev_close == 1290.0
    assert refs["RELIANCE"].prev_day_volume == 8000000.0
