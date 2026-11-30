"""All fixtures here are SYNTHETIC TEST DATA, not market data."""
from datetime import datetime, date, time
import pytest

from app.engine import (IST, compute_metrics, elapsed_market_minutes, expected_volume_per_minute,
                        expected_volume_till_now, to_ist)


def at(h, m, s=0):
    return datetime(2026, 10, 28, h, m, s, tzinfo=IST)


def test_per_minute_is_prev_volume_over_375():
    assert expected_volume_per_minute(375_000) == 1000
    assert expected_volume_per_minute(0) is None
    assert expected_volume_per_minute(None) is None
    assert expected_volume_per_minute(-5) is None


@pytest.mark.parametrize("h,m,s,exp", [
    (9, 14, 59, 0), (9, 15, 0, 0), (9, 15, 59, 0), (9, 16, 0, 1), (9, 16, 59, 1),
    (9, 17, 0, 2), (10, 15, 0, 60), (15, 29, 59, 374), (15, 30, 0, 375), (16, 30, 0, 375),
])
def test_elapsed_minutes_convention(h, m, s, exp):
    assert elapsed_market_minutes(at(h, m, s)) == exp


def test_expected_cum_at_different_times():
    pv = 375_000  # 1000/min
    assert expected_volume_till_now(pv, 0) is None  # nothing completed yet -> no comparison
    assert expected_volume_till_now(pv, 1) == 1000   # at 09:16 only ONE minute, not the full-day figure
    assert expected_volume_till_now(pv, 60) == 60_000
    assert expected_volume_till_now(pv, 375) == 375_000


def test_naive_datetime_rejected():
    with pytest.raises(ValueError):
        to_ist(datetime(2026, 10, 28, 9, 16))


def m(**kw):
    base = dict(ltp=150.0, prev_close=100.0, prev_day_volume=375_000.0, actual_volume=5000.0, elapsed_minutes=1)
    base.update(kw)
    return compute_metrics(**base)


def test_exactly_5x_passes_below_fails():
    assert m(actual_volume=5000).volume_ok and m(actual_volume=5000).all_passed
    assert not m(actual_volume=4999).volume_ok
    assert not m(actual_volume=4999).all_passed


def test_5x_boundary_with_awkward_floats():
    pv = 1_000_003.0  # not divisible by 375
    exp = expected_volume_till_now(pv, 7)
    assert compute_metrics(150, 100, pv, 5 * exp, 7).volume_ok
    assert not compute_metrics(150, 100, pv, 5 * exp - 1, 7).volume_ok


def test_price_exactly_100_fails_above_passes():
    assert not m(ltp=100.0, prev_close=90.0).price_ok
    assert not m(ltp=100.0, prev_close=90.0).all_passed
    assert m(ltp=100.01, prev_close=90.0).price_ok


def test_change_exactly_1pct_passes_below_fails():
    assert m(ltp=101.0, prev_close=100.0).change_ok
    assert m(ltp=202.0, prev_close=200.0).change_ok
    assert not m(ltp=100.99, prev_close=100.0).change_ok
    assert not m(ltp=150.0, prev_close=151.0).change_ok  # negative


def test_missing_and_zero_volume_never_alert():
    assert not m(actual_volume=None).all_passed
    assert not m(actual_volume=None).data_ok
    r = m(actual_volume=0.0)
    assert not r.volume_ok and r.spike_ratio == 0.0
    # zero/missing previous-day volume: no ratio, no inf, no alert
    for pv in (None, 0.0):
        r = m(prev_day_volume=pv)
        assert r.spike_ratio is None and r.spike_pct is None and not r.all_passed
    # zero elapsed minutes: no comparison possible
    assert m(elapsed_minutes=0).spike_ratio is None and not m(elapsed_minutes=0).all_passed


def test_missing_prev_close_or_ltp():
    assert m(prev_close=None).change_pct is None and not m(prev_close=None).all_passed
    assert m(prev_close=0).change_pct is None
    assert not m(ltp=None).all_passed


def test_stale_blocks_alert_even_if_numbers_pass():
    assert m().all_passed
    assert not m(stale=True).all_passed


def test_ratio_pct_diff_values():
    r = m(actual_volume=6000)
    assert r.expected_cum == 1000 and r.spike_ratio == 6.0
    assert r.spike_pct == pytest.approx(500.0) and r.volume_diff == 5000
