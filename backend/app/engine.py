"""Pure calculation engine. No I/O, no clock access: everything takes explicit inputs.

Elapsed-minute convention (documented, consistent):
    elapsed_minutes = floor((as_of - 09:15:00 IST) / 60s), clamped to [0, session_minutes].
i.e. only *completed* regular-session minutes count. At 09:16:00 -> 1 minute,
at 09:16:59 -> 1 minute, at 09:17:00 -> 2 minutes, at/after 15:30 -> 375.
"""
from __future__ import annotations

from dataclasses import dataclass, asdict
from datetime import datetime, time, date, timedelta
from typing import Optional
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")
SESSION_MINUTES = 375
SESSION_OPEN = time(9, 15, 0)


def now_ist() -> datetime:
    return datetime.now(IST)


def to_ist(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        raise ValueError("naive datetime not allowed; timestamps must be timezone-aware")
    return dt.astimezone(IST)


def elapsed_market_minutes(as_of: datetime, session_minutes: int = SESSION_MINUTES) -> int:
    as_of = to_ist(as_of)
    open_dt = datetime.combine(as_of.date(), SESSION_OPEN, tzinfo=IST)
    secs = (as_of - open_dt).total_seconds()
    if secs <= 0:
        return 0
    return min(int(secs // 60), session_minutes)


def expected_volume_per_minute(prev_day_volume: Optional[float],
                               session_minutes: int = SESSION_MINUTES) -> Optional[float]:
    if prev_day_volume is None or prev_day_volume <= 0:
        return None
    return prev_day_volume / session_minutes


def expected_volume_till_now(prev_day_volume: Optional[float], elapsed_minutes: int,
                             session_minutes: int = SESSION_MINUTES) -> Optional[float]:
    per_min = expected_volume_per_minute(prev_day_volume, session_minutes)
    if per_min is None or elapsed_minutes <= 0:
        return None
    return per_min * elapsed_minutes


@dataclass
class Metrics:
    ltp: Optional[float]
    prev_close: Optional[float]
    price_change: Optional[float]
    change_pct: Optional[float]
    prev_day_volume: Optional[float]
    expected_per_min: Optional[float]
    expected_cum: Optional[float]
    actual_volume: Optional[float]
    spike_ratio: Optional[float]
    spike_pct: Optional[float]
    volume_diff: Optional[float]
    elapsed_minutes: int
    price_ok: bool
    change_ok: bool
    volume_ok: bool
    all_passed: bool
    data_ok: bool  # False when any required input is missing / stale
    sell_all_passed: bool = False  # True when 5X sell breakdown criteria passed
    signal_side: str = "BUY"  # "BUY" or "SELL"

    def to_dict(self) -> dict:
        return asdict(self)


def compute_metrics(
    ltp: Optional[float],
    prev_close: Optional[float],
    prev_day_volume: Optional[float],
    actual_volume: Optional[float],
    elapsed_minutes: int,
    *,
    stale: bool = False,
    min_price: float = 100.0,
    min_change_pct: float = 1.0,
    spike_multiple: float = 5.0,
    session_minutes: int = SESSION_MINUTES,
) -> Metrics:
    """Missing data is never treated as zero volume; missing/stale => no alert."""
    price_change = change_pct = None
    if ltp is not None and prev_close is not None and prev_close > 0:
        price_change = ltp - prev_close
        change_pct = price_change / prev_close * 100.0

    per_min = expected_volume_per_minute(prev_day_volume, session_minutes)
    exp_cum = expected_volume_till_now(prev_day_volume, elapsed_minutes, session_minutes)

    ratio = pct = diff = None
    if actual_volume is not None and exp_cum is not None and exp_cum > 0:
        ratio = actual_volume / exp_cum
        pct = (actual_volume - exp_cum) / exp_cum * 100.0
        diff = actual_volume - exp_cum

    price_ok = ltp is not None and ltp > min_price
    change_ok = change_pct is not None and _round(change_pct) >= min_change_pct
    sell_change_ok = change_pct is not None and _round(change_pct) <= -min_change_pct
    # compare on volumes directly (not the float ratio) to keep exact-5X boundary exact
    volume_ok = (actual_volume is not None and exp_cum is not None and exp_cum > 0
                 and actual_volume >= spike_multiple * exp_cum - 1e-9)
    data_ok = (not stale and ltp is not None and prev_close is not None
               and actual_volume is not None and exp_cum is not None)
    all_passed = bool(data_ok and price_ok and change_ok and volume_ok)
    sell_all_passed = bool(data_ok and price_ok and sell_change_ok and volume_ok)
    sig_side = "SELL" if sell_all_passed else ("BUY" if all_passed else "")
    return Metrics(ltp, prev_close, price_change, change_pct, prev_day_volume, per_min, exp_cum,
                   actual_volume, ratio, pct, diff, elapsed_minutes,
                   bool(price_ok), bool(change_ok), bool(volume_ok), all_passed, bool(data_ok),
                   sell_all_passed=sell_all_passed, signal_side=sig_side)


def _round(x: float) -> float:
    # absorb float noise so exactly +1.00% passes (e.g. 101/100 -> 1.0000000000000009 or 0.9999..)
    return round(x, 9)
