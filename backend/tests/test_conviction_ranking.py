"""Unit tests for the High-Conviction Blast Trade Ranking Engine ('Paka Phatega & Aaj Upar Hi Rahega')."""
import pytest
from app.conviction_ranking import calculate_blast_conviction_score, rank_and_filter_candidates


def test_high_conviction_blast_score_qualification():
    # 1. Prime candidate: Price > VWAP (+2.5%), sweet spot momentum (+3.2%),
    # 72% buyer depth, Order block demand retest, CMF +0.22, 5X spike
    of_good = {
        "vwap": 2480.0,
        "order_flow_imbalance": 72.0,
        "spike_90s": 2.5,
        "vol_trend": "EXPANDING 🚀",
        "ob_status": "RETESTING_DEMAND",
        "has_order_block": True,
        "dist_to_ob_pct": 0.5,
        "is_squeeze": True,
        "cmf_score": 0.22,
        "net_flow_cr": 18.5,
    }
    conf_good = {
        "is_confluence": True,
        "confluence_score": 4,
    }

    score, tier, is_qual, reasons, meta = calculate_blast_conviction_score(
        symbol="RELIANCE",
        name="Reliance Industries",
        ltp=2520.0,  # Above VWAP
        change_pct=3.2,
        spike_ratio=6.5,
        order_flow=of_good,
        conf_res=conf_good,
    )

    assert score >= 80
    assert is_qual is True
    assert "TIER-1" in tier or "TIER-2" in tier
    assert meta["target_price"] > 2520.0
    assert meta["defense_sl"] < 2520.0
    assert meta["sl_pct"] <= 1.2  # Max 1.2% risk defense


def test_rejection_when_below_vwap_or_negative():
    # Candidate below VWAP: Cannot sustain intraday bullishness!
    of_bad = {
        "vwap": 2550.0,
        "order_flow_imbalance": 45.0,  # Sellers dominating
    }

    score, tier, is_qual, reasons, meta = calculate_blast_conviction_score(
        symbol="FALLING_STOCK",
        name="Falling Stock",
        ltp=2500.0,  # Below VWAP
        change_pct=-1.2,  # Negative
        spike_ratio=5.0,
        order_flow=of_bad,
    )

    assert is_qual is False
    assert any("Below VWAP" in d for d in meta["disqualifications"])


def test_ranking_and_filtering_priority():
    cands = [
        {
            "symbol": "MEDIOCRE",
            "name": "Mediocre Stock",
            "ltp": 500.0,
            "change_pct": 0.9,
            "spike_ratio": 3.8,
            "order_flow": {"vwap": 498.0, "order_flow_imbalance": 53.0},
        },
        {
            "symbol": "PERSISTENT",
            "name": "Persistent Systems Ltd",
            "ltp": 6200.0,
            "change_pct": 3.5,
            "spike_ratio": 8.0,
            "order_flow": {
                "vwap": 6150.0,
                "order_flow_imbalance": 75.0,
                "ob_status": "RETESTING_DEMAND",
                "is_squeeze": True,
                "cmf_score": 0.25,
                "net_flow_cr": 22.0,
            },
            "confluence_res": {"is_confluence": True, "confluence_score": 4},
        },
        {
            "symbol": "JUNK_NEGATIVE",
            "name": "Junk Negative Stock",
            "ltp": 150.0,
            "change_pct": -2.0,
            "spike_ratio": 7.0,
            "order_flow": {"vwap": 155.0, "order_flow_imbalance": 40.0},
        },
    ]

    picks = rank_and_filter_candidates(cands, min_score=75, max_trades=3)

    assert len(picks) >= 1
    # Persistent must be Rank #1
    assert picks[0].symbol == "PERSISTENT"
    assert picks[0].rank == 1
    assert picks[0].conviction_score >= 80

    # Junk stock must NOT be in picks
    assert not any(p.symbol == "JUNK_NEGATIVE" for p in picks)


def test_rejection_of_low_turnover_and_penny_stocks():
    # Low turnover (< 5 Cr) must be disqualified to prevent illiquid chop
    of_low_turnover = {
        "vwap": 490.0,
        "order_flow_imbalance": 65.0,
        "actual_volume": 10000.0,  # 500 * 10000 = 50 Lakhs (< 5 Cr)
    }
    score, tier, is_qual, reasons, meta = calculate_blast_conviction_score(
        symbol="TATAELXSI",
        name="Tata Elxsi Ltd",
        ltp=500.0,
        change_pct=2.5,
        spike_ratio=5.0,
        order_flow=of_low_turnover,
    )
    assert is_qual is False
    assert any("Low Turnover" in d for d in meta["disqualifications"])

    # Low share price (< 200) must be disqualified
    score2, tier2, is_qual2, reasons2, meta2 = calculate_blast_conviction_score(
        symbol="TATAMOTORS",
        name="Tata Motors Ltd",
        ltp=140.0,
        change_pct=3.0,
        spike_ratio=6.0,
    )
    assert is_qual2 is False
    assert any("Low Share Price" in d for d in meta2["disqualifications"])


def test_rejection_of_non_nifty_stock():
    # Non-Nifty stocks must be disqualified automatically
    score, tier, is_qual, reasons, meta = calculate_blast_conviction_score(
        symbol="NON_NIFTY_JUNK",
        name="Non Nifty Junk Ltd",
        ltp=650.0,
        change_pct=3.0,
        spike_ratio=5.0,
    )
    assert is_qual is False
    assert any("Non-Nifty stock" in d for d in meta["disqualifications"])


def test_sell_breakdown_conviction_scoring():
    # Prime short candidate: Price < VWAP (-2.1%), drop -2.8%,
    # 70% seller depth (30% bids), Supply rejection, CMF -0.20, 5X spike
    of_short = {
        "vwap": 1250.0,
        "order_flow_imbalance": 30.0,  # 70% sellers
        "spike_90s": 2.2,
        "price_change_90s_pct": -0.35,
        "vol_trend": "EXPANDING 🚀",
        "ob_status": "SUPPLY_ZONE",
        "has_order_block": True,
        "is_squeeze": True,
        "cmf_score": -0.18,
        "net_flow_cr": -15.0,
    }
    conf_short = {
        "is_confluence": True,
        "confluence_score": 4,
    }

    score, tier, is_qual, reasons, meta = calculate_blast_conviction_score(
        symbol="INFY",
        name="Infosys Ltd",
        ltp=1220.0,  # Below VWAP
        change_pct=-2.8,  # Negative drop
        spike_ratio=6.0,
        order_flow=of_short,
        conf_res=conf_short,
        side="SELL",
    )

    assert score >= 75
    assert is_qual is True
    assert "TIER-1" in tier or "TIER-2" in tier
    assert meta["target_price"] < 1220.0  # Downside target
    assert meta["defense_sl"] > 1220.0   # Upside SL
    assert meta["sl_pct"] <= 1.2
