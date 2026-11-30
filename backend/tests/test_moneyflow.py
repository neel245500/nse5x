"""Unit tests for Smart Money Flow, Sector Capital Migration & Order Block Blast Engine."""
import pytest
from datetime import datetime, timezone
from app.ema_strategy import Candle
from app.nse500_data import get_stock_sector, NSE_500_SYMBOLS
from app.moneyflow_orderblock import (
    compute_chaikin_money_flow,
    detect_order_blocks,
    detect_volatility_squeeze,
    analyze_stock_blast_and_moneyflow,
    SmartMoneyFlowManager,
)


def test_get_stock_sector_mapping():
    # 1. Curated NSE 500 stocks
    sec, ind, cap, is_500 = get_stock_sector("HDFCBANK", "HDFC Bank Ltd")
    assert sec == "Banking & Financials"
    assert is_500 is True

    sec, ind, cap, is_500 = get_stock_sector("INFY", "Infosys Ltd")
    assert sec == "Information Technology"
    assert is_500 is True

    sec, ind, cap, is_500 = get_stock_sector("TATAMOTORS", "Tata Motors Ltd")
    assert sec == "Automobile & Auto Parts"
    assert is_500 is True

    sec, ind, cap, is_500 = get_stock_sector("TATASTEEL", "Tata Steel Ltd")
    assert sec == "Metals & Mining"
    assert is_500 is True

    sec, ind, cap, is_500 = get_stock_sector("SUNPHARMA", "Sun Pharmaceutical")
    assert sec == "Pharma & Healthcare"
    assert is_500 is True

    # 2. Fallback heuristic for unmapped stock
    sec_fall, _, _, is_500_fall = get_stock_sector("RANDOMBANK", "Random Regional Bank Limited")
    assert sec_fall == "Banking & Financials"
    assert is_500_fall is False


def test_chaikin_money_flow_math():
    # Bullish accumulation candles (closing near highs with large volume)
    candles_bull = []
    for i in range(20):
        p = 100.0 + i
        candles_bull.append(Candle(
            timestamp=f"2026-11-18T10:{i:02d}:00Z",
            open=p,
            high=p + 2.0,
            low=p - 0.2,
            close=p + 1.9,  # Close at the very top of the range
            volume=50000.0,
        ))

    cmf = compute_chaikin_money_flow(candles_bull, 20)
    assert cmf > 0.5  # Strong positive CMF accumulation


def test_detect_order_blocks():
    # Create candle sequence: down candle followed by explosive breakout green candle
    candles = []
    p = 200.0
    for i in range(15):
        candles.append(Candle(
            timestamp=f"2026-11-18T10:{i:02d}:00Z",
            open=p, high=p + 1.0, low=p - 1.0, close=p + 0.2, volume=10000.0
        ))

    # Down candle (institutional absorption)
    candles.append(Candle(
        timestamp="2026-11-18T10:16:00Z",
        open=201.0, high=201.5, low=198.0, close=198.5, volume=25000.0
    ))
    # Massive impulse candle breaking previous high
    candles.append(Candle(
        timestamp="2026-11-18T10:17:00Z",
        open=198.5, high=206.0, low=198.0, close=205.5, volume=80000.0
    ))
    # Current bar retesting near 200.0
    candles.append(Candle(
        timestamp="2026-11-18T10:18:00Z",
        open=205.0, high=205.2, low=199.5, close=200.2, volume=15000.0
    ))

    bull_ob, _ = detect_order_blocks(candles, current_ltp=200.2)
    assert bull_ob is not None
    assert bull_ob.ob_type == "BULLISH_DEMAND"
    assert bull_ob.bottom <= 199.0
    assert bull_ob.top >= 200.0
    assert bull_ob.status in ("RETESTING_DEMAND", "BOUNCED")


def test_detect_volatility_squeeze():
    # Flat price action: Bollinger Bands will contract heavily
    candles = [
        Candle(timestamp=f"2026-11-18T10:{i:02d}:00Z", open=100.0, high=100.3, low=99.7, close=100.05, volume=5000.0)
        for i in range(25)
    ]
    is_sqz, bw, vol_dry = detect_volatility_squeeze(candles, 20)
    assert is_sqz is True
    assert bw < 2.8


def test_analyze_stock_blast_readiness():
    # Build setup with Order Block + Inflow + Squeeze
    candles = []
    p = 300.0
    for i in range(20):
        candles.append(Candle(
            timestamp=f"2026-11-18T10:{i:02d}:00Z",
            open=p, high=p + 0.5, low=p - 0.5, close=p + 0.1, volume=8000.0
        ))
    # Down bar
    candles.append(Candle(
        timestamp="2026-11-18T10:21:00Z",
        open=301.0, high=301.5, low=297.0, close=297.5, volume=30000.0
    ))
    # Impulse green
    candles.append(Candle(
        timestamp="2026-11-18T10:22:00Z",
        open=297.5, high=306.0, low=297.0, close=305.0, volume=90000.0
    ))
    # Retest bar
    candles.append(Candle(
        timestamp="2026-11-18T10:23:00Z",
        open=304.0, high=304.5, low=299.5, close=300.5, volume=12000.0
    ))

    row = {
        "ltp": 300.5,
        "change_pct": 2.4,
        "actual_volume": 150000.0,
        "order_flow_imbalance": 68.0,
        "spike_90s": 2.2,
        "vol_trend": "EXPANDING 🚀",
    }

    res = analyze_stock_blast_and_moneyflow("HDFCBANK", "HDFC Bank Ltd", row, candles)
    assert res.symbol == "HDFCBANK"
    assert res.is_nse500 is True
    assert res.sector == "Banking & Financials"
    assert res.blast_score >= 70
    assert "BLAST" in res.blast_label or "ACCUMULATION" in res.blast_label
    assert res.defense_sl < res.ltp
    assert res.target_1 > res.ltp
    assert res.net_flow_cr > 0


def test_smart_money_flow_manager_aggregation():
    mgr = SmartMoneyFlowManager()
    rows = {
        "HDFCBANK": {"ltp": 1600.0, "change_pct": 1.5, "actual_volume": 200000.0, "order_flow_imbalance": 72.0},
        "ICICIBANK": {"ltp": 1200.0, "change_pct": 2.0, "actual_volume": 180000.0, "order_flow_imbalance": 65.0},
        "INFY": {"ltp": 1850.0, "change_pct": -2.5, "actual_volume": 250000.0, "order_flow_imbalance": 30.0},
    }

    full = mgr.get_full_analysis(rows, nse500_only=False, force_refresh=True)
    assert full["status"] == "OK"
    assert len(full["sectors"]) > 0
    # Banking should show positive inflow
    bank_sec = next((s for s in full["sectors"] if s["sector"] == "Banking & Financials"), None)
    assert bank_sec is not None
    assert bank_sec["net_flow_cr"] > 0
    # IT should show outflow
    it_sec = next((s for s in full["sectors"] if s["sector"] == "Information Technology"), None)
    assert it_sec is not None
    assert it_sec["net_flow_cr"] < 0
