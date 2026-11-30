"""Unit tests for the 21/44/200 EMA + RSI Strategy Scanner and execution engine."""
from datetime import datetime, timezone
import pytest
import pandas as pd

from app.ema_strategy import (
    Candle,
    calculate_ema,
    calculate_rsi,
    evaluate_ema_setup,
    EmaStrategyScanner,
)
from app.models import make_session_factory
from app.papertrading import PaperTradingManager


@pytest.fixture
def sf():
    _, f = make_session_factory("sqlite://")
    return f


def test_calculate_ema_math():
    series = pd.Series([10.0, 11.0, 12.0, 13.0, 14.0, 15.0, 16.0, 17.0, 18.0, 19.0, 20.0])
    ema5 = calculate_ema(series, 5)
    assert len(ema5) == len(series)
    assert ema5.iloc[-1] > ema5.iloc[0]
    assert 18.0 <= ema5.iloc[-1] <= 20.0


def test_calculate_rsi_math():
    # Pure uptrend series: RSI should be high (>70)
    uptrend = pd.Series([100.0 + i * 2.0 for i in range(30)])
    rsi_up = calculate_rsi(uptrend, 14)
    assert rsi_up.iloc[-1] > 70.0

    # Pure downtrend series: RSI should be low (<30)
    downtrend = pd.Series([200.0 - i * 2.0 for i in range(30)])
    rsi_down = calculate_rsi(downtrend, 14)
    assert rsi_down.iloc[-1] < 30.0


def test_evaluate_ema_setup_buy_rules():
    # Generate 220 ascending candles to guarantee 21 > 44 and Price > 200 EMA and RSI > 50
    candles = []
    p = 100.0
    for i in range(220):
        p += 0.8
        candles.append(Candle(
            timestamp=f"2026-10-29T10:{i % 60:02d}:00Z",
            open=p - 0.2,
            high=p + 0.5,
            low=p - 0.5,
            close=p,
            volume=10000.0,
        ))

    res = evaluate_ema_setup("TEST_BUY", "Test Buy Stock", candles)
    assert res is not None
    assert res.symbol == "TEST_BUY"
    assert res.crossover_ok is True
    assert res.close_above_or_below_both is True
    assert res.trend_200_ok is True
    assert res.rsi_ok is True
    assert res.all_passed is True
    assert res.checklist_score == 4
    assert res.signal_type in ("BUY", "PULLBACK_BUY")
    assert res.suggested_target > res.ltp
    assert res.suggested_sl < res.ltp


def test_evaluate_ema_setup_sell_rules():
    # Generate 220 descending candles to guarantee 21 < 44 and Price < 200 EMA and RSI < 50
    candles = []
    p = 500.0
    for i in range(220):
        p -= 1.0
        candles.append(Candle(
            timestamp=f"2026-10-29T10:{i % 60:02d}:00Z",
            open=p + 0.2,
            high=p + 0.5,
            low=p - 0.5,
            close=p,
            volume=10000.0,
        ))

    res = evaluate_ema_setup("TEST_SELL", "Test Sell Stock", candles)
    assert res is not None
    assert res.symbol == "TEST_SELL"
    assert res.crossover_ok is True
    assert res.close_above_or_below_both is True
    assert res.trend_200_ok is True
    assert res.rsi_ok is True
    assert res.all_passed is True
    assert res.checklist_score == 4
    assert res.signal_type in ("SELL", "PULLBACK_SELL")
    assert res.suggested_target < res.ltp  # Short target is lower than entry
    assert res.suggested_sl > res.ltp      # Short stop loss is higher than entry


def test_scanner_universe_and_cache(sf):
    scanner = EmaStrategyScanner(session_factory=sf)
    stocks = [
        {"symbol": "RELIANCE", "name": "Reliance Ind", "ltp": 2500.0, "change_pct": 1.2},
        {"symbol": "TCS", "name": "Tata Consultancy", "ltp": 3800.0, "change_pct": -0.8},
        {"symbol": "INFY", "name": "Infosys Ltd", "ltp": 1600.0, "change_pct": 0.4},
    ]

    results = scanner.scan_universe(stocks)
    assert len(results) == 3
    assert all(r["symbol"] in ("RELIANCE", "TCS", "INFY") for r in results)
    assert all("ema21" in r and "ema44" in r and "ema200" in r and "rsi14" in r for r in results)

    detail = scanner.get_stock_detail("RELIANCE")
    assert detail is not None
    assert detail["symbol"] == "RELIANCE"
    assert len(detail["recent_candles"]) > 0


def test_paper_execution_buy_and_sell(sf):
    mgr = PaperTradingManager(sf)

    # 1. Execute BUY trade
    buy_trade = mgr.execute_order(
        symbol="RELIANCE",
        name="Reliance Industries",
        side="BUY",
        ltp=2500.0,
        target_price=2600.0,
        sl_price=2450.0,
        target_reason="+4.0% EMA Target",
        sl_reason="-2.0% EMA Defense",
    )
    assert buy_trade["symbol"] == "RELIANCE"
    assert buy_trade["side"] == "BUY"
    assert buy_trade["entry_price"] == 2500.0
    assert buy_trade["target_price"] == 2600.0
    assert buy_trade["sl_price"] == 2450.0
    assert buy_trade["quantity"] == 200  # 1 Lakh allocation * 5x / 2500 = 200 shares

    # 2. Execute SELL trade
    sell_trade = mgr.execute_order(
        symbol="INFY",
        name="Infosys Ltd",
        side="SELL",
        ltp=1600.0,
        target_price=1550.0,
        sl_price=1630.0,
        target_reason="-3.1% Short Target",
        sl_reason="+1.8% Short Defense",
    )
    assert sell_trade["symbol"] == "INFY"
    assert sell_trade["side"] == "SELL"
    assert sell_trade["entry_price"] == 1600.0
    assert sell_trade["target_price"] == 1550.0
    assert sell_trade["sl_price"] == 1630.0

    # 3. Check active positions
    positions = mgr.get_positions()
    assert len(positions) == 2
    syms = [p["symbol"] for p in positions]
    assert "RELIANCE" in syms
    assert "INFY" in syms


def test_format_and_maybe_ema_alert(sf):
    from app.alerts import format_ema_alert, maybe_ema_alert
    from app.models import Alert

    candles = []
    p = 100.0
    for i in range(220):
        p += 0.8
        candles.append(Candle(
            timestamp=f"2026-10-29T10:{i % 60:02d}:00Z",
            open=p - 0.2,
            high=p + 0.5,
            low=p - 0.5,
            close=p,
            volume=10000.0,
        ))

    res = evaluate_ema_setup("RELIANCE", "Reliance Industries", candles)
    now = datetime(2026, 10, 29, 10, 30, 0, tzinfo=timezone.utc)

    msg = format_ema_alert("RELIANCE", "Reliance Industries", now, res, mode="LIVE")
    assert "21/44/200 EMA" in msg
    assert "RELIANCE" in msg
    assert "1:2 R:R" in msg

    with sf.begin() as s:
        alert = maybe_ema_alert(
            s,
            symbol="RELIANCE",
            name="Reliance Industries",
            now=now,
            res=res,
            mode="LIVE",
            dedup_minutes=30,
        )
        assert alert is not None
        assert alert.symbol == "RELIANCE"
        assert alert.mode == "LIVE_EMA"
        assert "21/44/200 EMA" in alert.message

        # Deduplication test: same symbol within 30 min should return None
        dup_alert = maybe_ema_alert(
            s,
            symbol="RELIANCE",
            name="Reliance Industries",
            now=now,
            res=res,
            mode="LIVE",
            dedup_minutes=30,
        )
        assert dup_alert is None


def test_evaluate_confluence_rules():
    from app.ema_strategy import evaluate_confluence

    # 1. Bullish Confluence Setup (All 4 conditions confirmed)
    candles = []
    p = 100.0
    for i in range(220):
        p += 0.8
        candles.append(Candle(
            timestamp=f"2026-10-29T10:{i % 60:02d}:00Z",
            open=p - 0.2, high=p + 0.5, low=p - 0.5, close=p, volume=10000.0,
        ))
    ema_res = evaluate_ema_setup("TEST_CONF", "Test Confluence", candles)
    assert ema_res is not None

    # Stock has 5.5X volume spike, +1.8% change, volume expanding
    conf = evaluate_confluence(
        symbol="TEST_CONF",
        name="Test Confluence",
        ltp=ema_res.ltp,
        spike_ratio=5.5,
        change_pct=1.8,
        vol_trend="EXPANDING 🚀",
        ema_res=ema_res,
    )
    assert conf["is_confluence"] is True
    assert conf["confluence_side"] == "BUY"
    assert conf["confluence_score"] >= 4
    assert "CONFLUENCE BUY" in conf["signal"]
    assert conf["defense_sl"] < ema_res.ltp
    assert conf["target_price"] > ema_res.ltp


def test_confluence_rejection_of_downtrend_stocks():
    from app.ema_strategy import evaluate_confluence

    # Stock in long-term downtrend (Price < 200 EMA)
    candles = []
    p = 500.0
    for i in range(220):
        p -= 1.0
        candles.append(Candle(
            timestamp=f"2026-10-29T10:{i % 60:02d}:00Z",
            open=p + 0.2, high=p + 0.5, low=p - 0.5, close=p, volume=10000.0,
        ))
    ema_res = evaluate_ema_setup("DOWN_STOCK", "Downtrend Stock", candles)
    assert ema_res is not None

    # Even if this downtrend stock gets a 6.0X volume spike with +1.2% bounce,
    # it MUST BE REJECTED from BUY because it is below 200 EMA!
    conf = evaluate_confluence(
        symbol="DOWN_STOCK",
        name="Downtrend Stock",
        ltp=ema_res.ltp,
        spike_ratio=6.0,
        change_pct=1.2,
        vol_trend="EXPANDING 🚀",
        ema_res=ema_res,
    )
    assert conf["is_confluence"] is False  # False breakout safely eliminated!


def test_papertrading_confluence_drawdown_filters(sf):
    from app.papertrading import PaperTradingManager
    from datetime import datetime, timezone, timedelta

    mgr = PaperTradingManager(sf)
    as_of = datetime(2026, 10, 29, 4, 30, 0, tzinfo=timezone.utc)  # 10:00 AM IST

    # 1. Confluence rejected trade: Should NOT enter
    conf_bad = {
        "is_confluence": False,
        "confluence_score": 2,
        "reasons": ["Price < 200 EMA"],
    }
    trade_bad = mgr.on_alert("CHOP_STOCK", "Chop Stock", ltp=200.0, spike_ratio=5.2, as_of=as_of, confluence_res=conf_bad)
    assert trade_bad is None

    # 2. Confluence confirmed trade: Should enter with dynamic defense SL
    conf_good = {
        "is_confluence": True,
        "confluence_side": "BUY",
        "confluence_score": 4,
        "signal": "🔥 CONFLUENCE BUY",
        "defense_sl": 198.2,
        "target_price": 204.0,
        "sl_reason": "44 EMA + Max 1% Defense",
        "target_reason": "1:2 Confluence Expansion",
    }
    trade_good = mgr.on_alert("GOOD_STOCK", "Good Stock", ltp=200.0, spike_ratio=6.0, as_of=as_of, confluence_res=conf_good)
    assert trade_good is not None
    assert trade_good["symbol"] == "GOOD_STOCK"
    assert trade_good["sl_price"] >= 198.0  # Defense SL active
    assert trade_good["strategy_tag"] == "🔥 CONFLUENCE BUY"

    # 3. Anti-Chop Protection: If symbol hits SL today, it must NOT re-enter today!
    from app.providers.base import Quote
    # Trigger SL exit
    quotes = {"GOOD_STOCK": Quote("GOOD_STOCK", 197.0, 1000.0, as_of + timedelta(minutes=5), 200.0)}
    closed = mgr.on_tick(quotes, as_of + timedelta(minutes=5))
    assert len(closed) == 1
    assert closed[0]["exit_reason"] == "SL_HIT"

    # Now the same symbol gets another alert later today: MUST BE REJECTED by anti-chop guard
    trade_repeat = mgr.on_alert("GOOD_STOCK", "Good Stock", ltp=201.0, spike_ratio=7.0, as_of=as_of + timedelta(minutes=20), confluence_res=conf_good)
    assert trade_repeat is None  # Revenge trade prevented!


