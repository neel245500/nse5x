"""SYNTHETIC TEST DATA only."""
import json
from datetime import date, datetime, time

from app.engine import IST
from app.trading_calendar import TradingCalendar, in_scan_window, market_status


def dt(y, mo, d, h, mi, s=0):
    return datetime(y, mo, d, h, mi, s, tzinfo=IST)


CAL = TradingCalendar({"2026-11-10": "test holiday"}, {"2026-11-12": "test closure"}, loaded=True)


def test_weekend_and_holiday_not_trading_days():
    assert not CAL.is_trading_day(date(2026, 10, 31))  # Saturday
    assert not CAL.is_trading_day(date(2026, 11, 1))   # Sunday
    assert not CAL.is_trading_day(date(2026, 11, 10))  # holiday
    assert not CAL.is_trading_day(date(2026, 11, 12))  # exceptional closure
    assert CAL.is_trading_day(date(2026, 10, 28))


def test_previous_trading_day_skips_weekend_and_holiday():
    assert CAL.previous_trading_day(date(2026, 11, 2)) == date(2026, 10, 30)  # Mon -> Fri
    assert CAL.previous_trading_day(date(2026, 11, 11)) == date(2026, 11, 9)  # skips holiday
    assert CAL.next_trading_day(date(2026, 11, 9)) == date(2026, 11, 11)


def test_session_boundaries():
    s, e = time(9, 16), time(15, 30)
    assert not in_scan_window(dt(2026, 10, 28, 9, 15, 59), CAL, s, e)
    assert in_scan_window(dt(2026, 10, 28, 9, 16, 0), CAL, s, e)
    assert in_scan_window(dt(2026, 10, 28, 15, 30, 0), CAL, s, e)
    assert not in_scan_window(dt(2026, 10, 28, 15, 30, 1), CAL, s, e)
    assert not in_scan_window(dt(2026, 11, 10, 10, 0), CAL, s, e)  # holiday


def test_market_status():
    assert market_status(dt(2026, 10, 28, 8, 59), CAL) == "CLOSED"
    assert market_status(dt(2026, 10, 28, 9, 0), CAL) == "PRE-OPEN"
    assert market_status(dt(2026, 10, 28, 9, 15), CAL) == "OPEN"
    assert market_status(dt(2026, 10, 28, 15, 29, 59), CAL) == "OPEN"
    assert market_status(dt(2026, 10, 28, 15, 30), CAL) == "CLOSED"
    assert market_status(dt(2026, 10, 31, 10, 0), CAL) == "CLOSED"
    assert market_status(dt(2026, 11, 10, 10, 0), CAL) == "CLOSED"
    # calendar unknown on a weekday during hours -> UNKNOWN (cannot rule out a holiday)
    assert market_status(dt(2026, 10, 28, 10, 0), TradingCalendar()) == "UNKNOWN"


def test_calendar_file_roundtrip(tmp_path):
    p = tmp_path / "h.json"
    p.write_text(json.dumps({"holidays": {"2026-12-25": "x"}}))
    c = TradingCalendar.from_file(str(p))
    assert c.loaded and not c.is_trading_day(date(2026, 12, 25))
    assert not TradingCalendar.from_file(str(tmp_path / "missing.json")).loaded


def test_ist_timestamps():
    from datetime import timezone
    utc = datetime(2026, 10, 28, 3, 46, 0, tzinfo=timezone.utc)
    from app.engine import to_ist, elapsed_market_minutes
    assert to_ist(utc).hour == 9 and to_ist(utc).minute == 16
    assert elapsed_market_minutes(utc) == 1
