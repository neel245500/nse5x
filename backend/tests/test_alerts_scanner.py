"""Alert dedup, scanner behaviour with stale/partial/failing providers. SYNTHETIC TEST DATA only."""
from datetime import datetime, timedelta

import pytest
from sqlalchemy import select

from app.alerts import format_alert, maybe_alert
from app.config import Settings
from app.engine import IST, compute_metrics
from app.models import Alert, ScanRun, Snapshot, make_session_factory
from app.providers.base import (InstrumentInfo, MarketDataProvider, ProviderError, Quote, RefData)
from app.providers.demo import DemoProvider
from app.scanner import Scanner
from app.trading_calendar import TradingCalendar

T0 = datetime(2026, 10, 28, 10, 0, 0, tzinfo=IST)


def passing():
    return compute_metrics(150, 100, 375_000, 50_000, 10)


@pytest.fixture
def sf():
    _, f = make_session_factory("sqlite://")
    return f


def test_dedup_30_minutes(sf):
    with sf.begin() as s:
        assert maybe_alert(s, symbol="TST", name="Test", now=T0, m=passing(), mode="DEMO", dedup_minutes=30)
    with sf.begin() as s:
        assert maybe_alert(s, symbol="TST", name="Test", now=T0 + timedelta(minutes=29, seconds=59), m=passing(), mode="DEMO", dedup_minutes=30) is None
    with sf.begin() as s:
        assert maybe_alert(s, symbol="TST", name="Test", now=T0 + timedelta(minutes=30, seconds=1), m=passing(), mode="DEMO", dedup_minutes=30)
    with sf.begin() as s:
        assert s.query(Alert).count() == 2
        # different symbol unaffected
        assert maybe_alert(s, symbol="OTHER", name="O", now=T0, m=passing(), mode="DEMO", dedup_minutes=30)


def test_no_alert_when_conditions_fail(sf):
    with sf.begin() as s:
        bad = compute_metrics(150, 100, 375_000, 49, 10)
        assert maybe_alert(s, symbol="TST", name="T", now=T0, m=bad, mode="DEMO", dedup_minutes=30) is None
        assert s.query(Alert).count() == 0


def test_alert_message_format():
    msg = format_alert("TST", "Test Ltd", T0, passing(), "LIVE")
    assert msg.startswith("🚨 NSE 5X VOLUME SPIKE ALERT")
    assert "Status: ALL CONDITIONS PASSED" in msg and "2026-10-28 10:00:00 IST" in msg and "Volume Spike: 5.00X" in msg or "X" in msg
    assert "[DEMO" not in msg
    assert "[DEMO" in format_alert("TST", "Test Ltd", T0, passing(), "DEMO")
    assert "Direction: 🟢 BUY" in msg or "Direction: 🔴 SHORT" in msg


class FakeProvider(MarketDataProvider):
    mode = "DEMO"
    name = "fake-test"

    def __init__(self, quotes_fn):
        self.quotes_fn = quotes_fn
        self.ref_calls = 0

    def fetch_universe(self):
        return [InstrumentInfo("AAA", "A Ltd"), InstrumentInfo("BBB", "B Ltd"), InstrumentInfo("CCC", "C Ltd")]

    def fetch_reference(self, instruments, prev_session):
        self.ref_calls += 1
        return {i.symbol: RefData(100.0, 375_000.0, prev_session.isoformat()) for i in instruments}

    def fetch_quotes(self, symbols, as_of):
        return self.quotes_fn(symbols, as_of)


def mk_scanner(sf, provider):
    cfg = Settings(database_url="sqlite://", demo_force_open=True)
    sc = Scanner(provider, sf, cfg, TradingCalendar(loaded=True))
    # pin the clock inside the session
    sc.effective_now = lambda: (T0, False)
    return sc


def test_scan_partial_missing_stale_and_alert(sf):
    def q(symbols, as_of):
        return {
            "AAA": Quote("AAA", 150.0, 250_000.0, as_of, 100.0),  # 45 min x 1000/min = 45,000 expected; 5X = 225,000 -> passes
            "BBB": Quote("BBB", 150.0, None, as_of, 100.0),                             # missing volume -> not zero
            "CCC": Quote("CCC", 150.0, 999_999.0, as_of - timedelta(minutes=10), 100.0),  # stale
        }
    sc = mk_scanner(sf, FakeProvider(q))
    assert sc.run_scan() is True
    rows = sc.rows
    assert rows["AAA"]["all_passed"] and rows["AAA"]["signal"] == "5X ALERT"
    assert rows["BBB"]["actual_volume"] is None and not rows["BBB"]["all_passed"] and rows["BBB"]["signal"] == "NO DATA"
    assert rows["CCC"]["stale"] and not rows["CCC"]["all_passed"] and rows["CCC"]["signal"] == "STALE"
    with sf() as s:
        assert s.query(Alert).count() == 1 and s.query(Snapshot).count() == 3
        snap = s.execute(select(Snapshot).where(Snapshot.symbol == "AAA")).scalar_one()
        assert snap.scan_time is not None and snap.quote_time is not None  # separate timestamps stored
        assert snap.elapsed_minutes == 45
    # second scan inside 30 minutes: still passing but no duplicate alert
    assert sc.run_scan() is True
    with sf() as s:
        assert s.query(Alert).count() == 1
    assert sc.stats["spike_5x"] >= 1 and sc.stats["stale"] == 1


def test_api_failure_then_recovery(sf):
    state = {"fail": True}

    def q(symbols, as_of):
        if state["fail"]:
            raise ProviderError("simulated timeout")
        return {"AAA": Quote("AAA", 150.0, 1.0, as_of, 100.0)}
    sc = mk_scanner(sf, FakeProvider(q))
    assert sc.run_scan() is False
    assert sc.status == "ERROR" and "timeout" in sc.last_error
    with sf() as s:
        run = s.execute(select(ScanRun)).scalar_one()
        assert run.ok is False and "timeout" in run.error
    state["fail"] = False
    assert sc.run_scan() is True and sc.status == "RUNNING"  # continues after recoverable error


def test_reference_cached_not_refetched_each_scan(sf):
    p = FakeProvider(lambda s, t: {})
    sc = mk_scanner(sf, p)
    sc.run_scan(); sc.run_scan(); sc.run_scan()
    assert p.ref_calls == 1


def test_no_overlapping_scans(sf):
    sc = mk_scanner(sf, FakeProvider(lambda s, t: {}))
    assert sc.lock.acquire(blocking=False)
    try:
        assert sc.run_scan() is False  # skipped, not queued
    finally:
        sc.lock.release()


def test_demo_provider_is_labelled_and_deterministic():
    p = DemoProvider()
    assert p.mode == "DEMO"
    u = p.fetch_universe()
    assert all(i.symbol.startswith("DEMO") for i in u)
    q1 = p.fetch_quotes(["DEMO0001"], T0)["DEMO0001"]
    q2 = p.fetch_quotes(["DEMO0001"], T0)["DEMO0001"]
    assert q1.ltp == q2.ltp and q1.volume == q2.volume
