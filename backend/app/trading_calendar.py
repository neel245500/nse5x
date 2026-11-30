"""NSE trading calendar and session status (all IST).

NSE publishes its holiday list each year; it cannot be derived by rule, and special
sessions (Muhurat trading, Saturday special sessions) and ad-hoc closures are announced
at short notice. This module therefore reads `holidays.json` (see README) and supports:

    {
      "holidays": {"2026-11-10": "Diwali Laxmi Pujan"},
      "special_sessions": {"2026-11-08": {"open": "18:00", "close": "19:00", "note": "Muhurat"}},
      "closures": {"2026-12-01": "Exceptional closure"}
    }
Special sessions are NOT regular sessions, so the 375-minute scanner does not run on them.
If the file is missing, weekends are still excluded and holidays are unknown (a warning is
logged and the status endpoint reports calendar_loaded=false).
"""
from __future__ import annotations

import json
import logging
from datetime import date, datetime, time, timedelta
from pathlib import Path

from .engine import IST, to_ist

log = logging.getLogger(__name__)


class TradingCalendar:
    def __init__(self, holidays: dict[str, str] | None = None,
                 closures: dict[str, str] | None = None, loaded: bool = False):
        self.holidays = holidays or {}
        self.closures = closures or {}
        self.loaded = loaded

    @classmethod
    def from_file(cls, path: str) -> "TradingCalendar":
        p = Path(path)
        if not p.exists():
            log.warning("Holiday file %s not found; only weekends are excluded.", path)
            return cls()
        data = json.loads(p.read_text())
        return cls(data.get("holidays", {}), data.get("closures", {}), loaded=True)

    def is_trading_day(self, d: date) -> bool:
        if d.weekday() >= 5:
            return False
        k = d.isoformat()
        return k not in self.holidays and k not in self.closures

    def previous_trading_day(self, d: date) -> date:
        d = d - timedelta(days=1)
        while not self.is_trading_day(d):
            d -= timedelta(days=1)
        return d

    def next_trading_day(self, d: date) -> date:
        d = d + timedelta(days=1)
        while not self.is_trading_day(d):
            d += timedelta(days=1)
        return d


PRE_OPEN_START = time(9, 0)
OPEN = time(9, 15)
CLOSE = time(15, 30)


def market_status(now: datetime, cal: TradingCalendar) -> str:
    """PRE-OPEN / OPEN / CLOSED / UNKNOWN. UNKNOWN when the calendar file was not loaded
    on a weekday (we cannot rule out a holiday)."""
    now = to_ist(now)
    if now.weekday() >= 5:
        return "CLOSED"
    if cal.loaded and not cal.is_trading_day(now.date()):
        return "CLOSED"
    t = now.time()
    if t < PRE_OPEN_START or t >= CLOSE:
        return "CLOSED"
    if not cal.loaded:
        return "UNKNOWN"
    return "PRE-OPEN" if t < OPEN else "OPEN"


def in_scan_window(now: datetime, cal: TradingCalendar, start: time, end: time) -> bool:
    now = to_ist(now)
    if not cal.is_trading_day(now.date()):
        return False
    return start <= now.time() <= end
