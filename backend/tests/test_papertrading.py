"""Unit tests for the Paper Trading System: 5x margin, auto-execution, trailing stop-loss, and win rate metrics."""
from datetime import datetime, time, timedelta, timezone

import pytest
from app.engine import IST
from app.models import PaperAccount, PaperTrade, make_session_factory
from app.papertrading import PaperTradingManager
from app.providers.base import Quote

T0 = datetime(2026, 10, 29, 10, 0, 0, tzinfo=IST)


@pytest.fixture
def sf():
    _, f = make_session_factory("sqlite://")
    return f


def test_initial_account_state(sf):
    mgr = PaperTradingManager(sf)
    summary = mgr.get_summary()

    acc = summary["account"]
    assert acc["initial_capital"] == 1000000.0
    assert acc["cash_balance"] == 1000000.0
    assert acc["margin_multiplier"] == 5.0
    assert acc["total_margin"] == 5000000.0
    assert acc["available_margin"] == 1000000.0

    perf = summary["performance"]
    assert perf["total_trades"] == 0
    assert perf["win_rate_pct"] == 0.0


def test_automated_execution_with_5x_leverage(sf):
    mgr = PaperTradingManager(sf)

    # 5X alert triggered for RELIANCE at ₹2,500 with 1 Lakh capital
    trade = mgr.on_alert("RELIANCE", "Reliance Industries", ltp=2500.0, spike_ratio=6.2, as_of=T0)
    assert trade is not None
    assert trade["symbol"] == "RELIANCE"
    assert trade["entry_price"] == 2500.0
    # Allocation 100,000 capital * 5x = 500,000 buying power -> qty = 500,000 / 2500 = 200 shares
    assert trade["quantity"] == 200
    assert trade["position_value"] == 500000.0
    assert trade["margin_used"] == 100000.0
    assert trade["target_price"] == 2550.0  # +2%
    assert trade["sl_price"] == 2475.0      # -1%

    # Margin is deducted from available
    summary = mgr.get_summary()
    assert summary["account"]["used_margin"] == 100000.0
    assert summary["account"]["available_margin"] == 900000.0


def test_trailing_stop_loss_progression(sf):
    mgr = PaperTradingManager(sf)
    # Set target to 5% so intermediate trailing at 1.5% and 3.0% doesn't prematurely trigger target exit
    mgr.update_settings({"target_pct": 5.0})
    trade = mgr.on_alert("INFY", "Infosys Ltd", ltp=1000.0, spike_ratio=5.5, as_of=T0)
    assert trade is not None
    assert trade["sl_price"] == 990.0  # -1% initial SL

    # Price advances to +1.6% (1016.0) -> Trailing SL should ratchet to Breakeven (1000.0)
    quotes = {"INFY": Quote("INFY", 1016.0, 50000.0, T0 + timedelta(minutes=2), 1000.0)}
    mgr.on_tick(quotes, T0 + timedelta(minutes=2))

    positions = mgr.get_positions(quotes)
    infy_pos = next(p for p in positions if p["symbol"] == "INFY")
    assert infy_pos["sl_price"] >= 1000.0  # Trailed to at least cost/breakeven

    # Price advances to +3.2% (1032.0) -> Trailing SL ratchets to +1.5% (1015.0)
    quotes = {"INFY": Quote("INFY", 1032.0, 70000.0, T0 + timedelta(minutes=5), 1000.0)}
    mgr.on_tick(quotes, T0 + timedelta(minutes=5))

    positions = mgr.get_positions(quotes)
    infy_pos = next(p for p in positions if p["symbol"] == "INFY")
    assert infy_pos["sl_price"] >= 1015.0


def test_target_hit_and_win_rate(sf):
    mgr = PaperTradingManager(sf)
    mgr.on_alert("TCS", "Tata Consultancy Services", ltp=3000.0, spike_ratio=5.8, as_of=T0)

    # Target is +2% -> ₹3,060
    # Price rises to ₹3,065
    quotes = {"TCS": Quote("TCS", 3065.0, 100000.0, T0 + timedelta(minutes=10), 3000.0)}
    closed = mgr.on_tick(quotes, T0 + timedelta(minutes=10))

    assert len(closed) == 1
    assert closed[0]["exit_reason"] == "TARGET_HIT"
    assert closed[0]["pnl"] > 0

    summary = mgr.get_summary()
    perf = summary["performance"]
    assert perf["closed_trades_count"] == 1
    assert perf["winning_trades"] == 1
    assert perf["losing_trades"] == 0
    assert perf["win_rate_pct"] == 100.0
    assert summary["account"]["realized_pnl"] > 0


def test_stop_loss_hit(sf):
    mgr = PaperTradingManager(sf)
    mgr.on_alert("WIPRO", "Wipro Ltd", ltp=500.0, spike_ratio=5.1, as_of=T0)

    # Initial SL is ₹495.0 (-1%)
    # Price drops to ₹490.0
    quotes = {"WIPRO": Quote("WIPRO", 490.0, 20000.0, T0 + timedelta(minutes=3), 500.0)}
    closed = mgr.on_tick(quotes, T0 + timedelta(minutes=3))

    assert len(closed) == 1
    assert closed[0]["exit_reason"] == "SL_HIT"
    assert closed[0]["pnl"] < 0

    summary = mgr.get_summary()
    perf = summary["performance"]
    assert perf["closed_trades_count"] == 1
    assert perf["winning_trades"] == 0
    assert perf["losing_trades"] == 1
    assert perf["win_rate_pct"] == 0.0


def test_volume_dry_up_exit(sf):
    mgr = PaperTradingManager(sf)
    mgr.on_alert("TATAMOTORS", "Tata Motors Ltd", ltp=700.0, spike_ratio=6.0, as_of=T0)

    # 1. Right at entry (within 30s), even if market data is drying up, guard ensures it doesn't immediately exit
    quotes = {"TATAMOTORS": Quote("TATAMOTORS", 702.0, 50000.0, T0 + timedelta(seconds=20), 700.0)}
    market_data = {"TATAMOTORS": {"vol_trend": "DRYING UP ⚠️", "spike_90s": 0.5, "action_type": "EXIT_VOLUME"}}
    closed_early = mgr.on_tick(quotes, T0 + timedelta(seconds=20), market_data=market_data)
    assert len(closed_early) == 0  # Still open due to 60s settle guard

    # 2. After 90s, volume has dried up (spike_90s = 0.5 < 1.0) -> Auto exit triggers with VOL_DRY_EXIT
    t_after = T0 + timedelta(seconds=90)
    quotes = {"TATAMOTORS": Quote("TATAMOTORS", 703.0, 50500.0, t_after, 700.0)}
    closed = mgr.on_tick(quotes, t_after, market_data=market_data)

    assert len(closed) == 1
    assert closed[0]["exit_reason"] == "VOL_DRY_EXIT"
    assert closed[0]["symbol"] == "TATAMOTORS"
    assert closed[0]["exit_price"] == 703.0
    assert closed[0]["pnl"] > 0  # Exited in profit before momentum reversed

    summary = mgr.get_summary()
    assert summary["performance"]["exit_breakdown"].get("VOL_DRY_EXIT") == 1


def test_order_flow_target_and_sl_based_on_liquidity_walls(sf):
    from app.papertrading import compute_order_flow_target_sl

    ltp = 100.0
    # Simulate market depth ladder: 'kis price par jyada hai'
    depth = {
        "buy": [
            {"price": 99.8, "quantity": 1200},
            {"price": 99.5, "quantity": 15000},  # <--- Highest Buy Liquidity Wall (Support)
            {"price": 99.2, "quantity": 3000},
        ],
        "sell": [
            {"price": 100.2, "quantity": 800},
            {"price": 102.4, "quantity": 28000},  # <--- Highest Sell Liquidity Wall (Resistance)
            {"price": 102.8, "quantity": 2500},
        ],
    }

    of = compute_order_flow_target_sl(
        ltp=ltp,
        vwap=99.6,
        buy_quantity=35000.0,
        sell_quantity=15000.0,  # 70% Bids
        depth=depth,
        spike_ratio=8.5,
        base_target_pct=2.0,
        base_sl_pct=1.0,
    )

    # 1. Target should anchor directly to the Max Seller Wall at ₹102.40 (+2.4%)
    assert of["target_price"] == 102.40
    assert "Sell Wall" in of["target_reason"]
    assert of["max_ask_price"] == 102.40
    assert of["max_ask_qty"] == 28000

    # 2. SL should anchor just below the Max Buyer Defense Wall at ₹99.50 (-0.5% + buffer = -0.65%)
    assert of["sl_price"] < 100.0
    assert of["sl_price"] <= 99.50
    assert of["max_bid_price"] == 99.50
    assert of["max_bid_qty"] == 15000

    # 3. Test execution inside PaperTradingManager
    mgr = PaperTradingManager(sf)
    trade = mgr.on_alert("HDFCBANK", "HDFC Bank Ltd", ltp=100.0, spike_ratio=8.5, as_of=T0, order_flow=of)

    assert trade is not None
    assert trade["target_price"] == 102.40
    assert trade["sl_price"] <= 99.50
    assert trade["order_flow_imbalance"] == 70.0
    assert trade["max_ask_price"] == 102.40
    assert trade["max_bid_price"] == 99.50


def test_account_reset(sf):
    mgr = PaperTradingManager(sf)
    mgr.on_alert("SBIN", "State Bank of India", ltp=800.0, spike_ratio=5.5, as_of=T0)
    mgr.reset_account(capital=100000.0)

    summary = mgr.get_summary()
    assert summary["account"]["cash_balance"] == 100000.0
    assert summary["performance"]["total_trades"] == 0
