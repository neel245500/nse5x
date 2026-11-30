"""High-Conviction Trade Ranking & Blast Readiness Engine ('Paka Phatega & Aaj Upar Hi Rahega').

Multi-factor conviction scoring & ranking system designed to eliminate false breakouts,
junk noise, and ensure paper/live trades are strictly prioritized by institutional strength:
1. 'Aaj Upar Hi Rahega' Anchor:
   - Must trade ABOVE VWAP (Volume Weighted Average Price) - Institutional intraday baseline.
   - Day Change in Sweet Spot (+1.0% to +6.0%) - Early/mid stage expansion, avoiding exhaustion/circuits.
   - Price above 200 EMA (Institutional macro bull trend).
2. 'Paka Phatega' Explosive Readiness:
   - Institutional Order Block Demand Zone (retesting or bouncing from demand launchpad).
   - Volatility Squeeze (Bollinger Band compression coiling before energy eruption).
   - Volume Surge & Expansion (Spike Ratio >= 4.0x with expanding trend).
3. 'Sab Sahi Sure Ho' Smart Money & Depth Confirmation:
   - Order Flow Imbalance >= 60% Bids (Buyers heavily dominating sellers).
   - Chaikin Money Flow (CMF > 0.08) & Net Institutional Inflow > 0.
   - Dual Confluence (5X Volume + 200 EMA + 21/44 Golden Cross + RSI > 50).
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

log = logging.getLogger("nse5x.ranking")


@dataclass
class ConvictionCandidate:
    symbol: str
    name: str
    ltp: float
    change_pct: float
    spike_ratio: float
    conviction_score: int  # 0 to 100
    rank: int  # 1, 2, 3...
    tier_label: str  # e.g. "💎 TIER-1 ULTRA HIGH CONVICTION"
    is_qualified: bool
    reasons: List[str]
    order_flow: Dict[str, Any]
    target_price: float
    defense_sl: float
    target_pct: float
    sl_pct: float
    risk_reward: str
    side: str = "BUY"
    vwap: Optional[float] = None
    order_book_imbalance: float = 50.0
    cmf_score: float = 0.0
    net_flow_cr: float = 0.0
    ob_status: str = "NO_DEMAND"
    is_squeeze: bool = False
    confluence_score: int = 0


def calculate_blast_conviction_score(
    symbol: str,
    name: str,
    ltp: float,
    change_pct: float,
    spike_ratio: float,
    order_flow: Optional[Dict[str, Any]] = None,
    conf_res: Optional[Dict[str, Any]] = None,
    blast_res: Optional[Any] = None,
    ema_res: Optional[Any] = None,
    side: str = "BUY",
) -> Tuple[int, str, bool, List[str], Dict[str, Any]]:
    """
    Scores a stock on a 0-100 Conviction Index:
    - Pillar 1: 'Aaj Upar/Niche Hi Rahega' Intraday Trend & VWAP (Max 30 pts)
    - Pillar 2: 'Paka Phatega' Explosive Blast/Breakdown Readiness & Squeeze (Max 35 pts)
    - Pillar 3: 'Sab Sahi Sure Ho' Smart Money & Order Depth (Max 25 pts)
    - Pillar 4: Multi-Strategy Confluence Alignment (Max 10 pts)
    """
    if not ltp or ltp <= 0:
        return 0, "❌ INVALID_PRICE", False, ["Invalid price"], {}

    side = side.upper().strip() if side else "BUY"
    is_short = (side == "SELL")
    of = order_flow or {}
    score = 0
    reasons: List[str] = []
    disqualifications: List[str] = []

    # -------------------------------------------------------------
    # NIFTY UNIVERSE VERIFICATION ('SARE NIFTY KE STOCK')
    # -------------------------------------------------------------
    from .nse500_data import NSE_500_SYMBOLS
    if symbol not in NSE_500_SYMBOLS:
        score -= 50
        disqualifications.append(f"Non-Nifty stock ({symbol}) - Not in official NIFTY 500 index")
    else:
        score += 10
        reasons.append("Official NIFTY 500 Institutional Constituent")

    # -------------------------------------------------------------
    # PILLAR 1: 'AAJ UPAR / NICHE HI RAHEGA' - INTRADAY VWAP & TREND (30 PTS)
    # -------------------------------------------------------------
    vwap_val = of.get("vwap")
    if is_short:
        # SELL SIDE: Must trade BELOW VWAP (Intraday Bearish Resistance)
        if vwap_val and vwap_val > 0:
            if ltp <= vwap_val:
                vwap_dist = round(((vwap_val - ltp) / vwap_val) * 100.0, 2)
                score += 15
                reasons.append(f"Price ₹{ltp:.1f} < VWAP ₹{vwap_val:.1f} (-{vwap_dist}% below intraday ceiling)")
            else:
                score -= 30
                disqualifications.append(f"Above VWAP (₹{ltp:.1f} > ₹{vwap_val:.1f})")
        else:
            score += 8

        # Day Drop Sweet Spot: Early/mid stage breakdown (-1.0% to -5.5%)
        if -5.5 <= change_pct <= -1.2:
            score += 10
            reasons.append(f"Day Drop {change_pct:.2f}% (Sweet Spot: Active breakdown expansion)")
        elif -1.2 < change_pct <= -0.8:
            score += 6
            reasons.append(f"Day Drop {change_pct:.2f}% (Early breakdown trigger)")
        elif -7.5 <= change_pct < -5.5:
            score += 3
            reasons.append(f"Day Drop {change_pct:.2f}% (Heavy breakdown, monitor lower limits)")
        elif change_pct < -7.5:
            score -= 15
            disqualifications.append(f"Overextended drop {change_pct:.2f}% (Exhaustion & Lower Circuit Trap Risk)")
        elif change_pct >= 0:
            score -= 50
            disqualifications.append(f"Positive day change {change_pct:.2f}% (Not a short candidate)")

        # Macro 200 EMA Institutional Trend
        ema200 = getattr(ema_res, "ema200", None)
        if ema200 and ema200 > 0:
            if ltp < ema200:
                score += 5
                reasons.append(f"Price < 200 EMA (Institutional Macro Bear Trend)")
            else:
                score -= 15
                disqualifications.append(f"Price above 200 EMA (Macro Bull Trend)")
    else:
        # BUY SIDE: Must trade ABOVE VWAP (Intraday Bullish Support)
        if vwap_val and vwap_val > 0:
            if ltp >= vwap_val:
                vwap_dist = round(((ltp - vwap_val) / vwap_val) * 100.0, 2)
                score += 15
                reasons.append(f"Price ₹{ltp:.1f} > VWAP ₹{vwap_val:.1f} (+{vwap_dist}% above intraday anchor)")
            else:
                score -= 30
                disqualifications.append(f"Below VWAP (₹{ltp:.1f} < ₹{vwap_val:.1f})")
        else:
            score += 8

        # Day Gain Sweet Spot (Not too cold, not exhausted)
        if 1.2 <= change_pct <= 5.5:
            score += 10
            reasons.append(f"Day Change +{change_pct:.2f}% (Sweet Spot: Early/mid stage expansion)")
        elif 0.8 <= change_pct < 1.2:
            score += 6
            reasons.append(f"Day Change +{change_pct:.2f}% (Early breakout)")
        elif 5.5 < change_pct <= 7.5:
            score += 3
            reasons.append(f"Day Change +{change_pct:.2f}% (High momentum, monitor upper limits)")
        elif change_pct > 7.5:
            score -= 15
            disqualifications.append(f"Overextended +{change_pct:.2f}% (Exhaustion & Upper Circuit Trap Risk)")
        elif change_pct <= 0:
            score -= 50
            disqualifications.append(f"Negative day change {change_pct:.2f}% (Not an intraday gainer)")

        # Macro 200 EMA Institutional Trend
        ema200 = getattr(ema_res, "ema200", None)
        if ema200 and ema200 > 0:
            if ltp > ema200:
                score += 5
                reasons.append(f"Price > 200 EMA (Institutional Macro Bull Trend)")
            else:
                score -= 15
                disqualifications.append(f"Price below 200 EMA (Macro Bear Trend)")

    # -------------------------------------------------------------
    # PILLAR 2: 'PAKA PHATEGA' - EXPLOSIVE READINESS & SQUEEZE (35 PTS)
    # -------------------------------------------------------------
    ob_status = getattr(blast_res, "ob_status", "") if blast_res else of.get("ob_status", "")
    has_ob = getattr(blast_res, "has_order_block", False) if blast_res else bool(of.get("has_order_block"))
    dist_to_ob = getattr(blast_res, "dist_to_ob_pct", 99.0) if blast_res else float(of.get("dist_to_ob_pct", 99.0))

    if is_short:
        if ob_status in ("SUPPLY_ZONE", "REJECTED_SUPPLY"):
            score += 15
            reasons.append("Institutional Supply Block Rejection (Downside Launchpad)")
        elif has_ob and dist_to_ob <= 3.0:
            score += 8
            reasons.append("Holding near Supply Resistance")
        else:
            score += 3
    else:
        if ob_status == "RETESTING_DEMAND":
            score += 15
            reasons.append("Institutional Order Block Demand Retest (Launchpad Zone)")
        elif ob_status == "BOUNCED" and dist_to_ob <= 2.0:
            score += 12
            reasons.append(f"Bounced from Demand Block ({dist_to_ob:.1f}% from zone)")
        elif has_ob and dist_to_ob <= 3.0:
            score += 8
            reasons.append("Holding near Demand Zone")
        else:
            score += 3

    # Volatility Squeeze / Energy Compression
    is_squeeze = getattr(blast_res, "is_squeeze", False) if blast_res else bool(of.get("is_squeeze"))
    bb_band = getattr(blast_res, "bb_bandwidth_pct", 10.0) if blast_res else float(of.get("bb_bandwidth_pct", 10.0))
    if is_squeeze:
        score += 10
        reasons.append("Volatility Squeeze Coiled (Energy compressed, ready to blast)")
    elif bb_band <= 3.5:
        score += 6
        reasons.append(f"Tight Bollinger Bandwidth ({bb_band:.1f}%)")

    # Volume Spike Surge & Trend
    vol_trend = str(of.get("vol_trend") or "")
    spike_90s = float(of.get("spike_90s") or 0.0)
    if spike_ratio >= 5.0 and ("EXPANDING" in vol_trend or spike_90s >= 1.5):
        score += 10
        reasons.append(f"{spike_ratio:.1f}x Volume Spike with Expanding 90s Flow")
    elif spike_ratio >= 4.0:
        score += 6
        reasons.append(f"{spike_ratio:.1f}x Volume Spike")
    elif spike_ratio >= 3.0:
        score += 3

    # Fast Price Velocity & Institutional Turnover Filter
    turnover_cr = round((ltp * float(of.get("actual_volume") or 0.0)) / 10000000.0, 2)
    chg_90s = float(of.get("price_change_90s_pct") or 0.0)
    if is_short:
        if chg_90s <= -0.25:
            score += 10
            reasons.append(f"Fast Price Velocity: {chg_90s:.2f}% drop in last 90s (Active Downside Selling)")
        elif chg_90s > 0.20:
            score -= 20
            disqualifications.append(f"Price bouncing up in last 90s (+{chg_90s:.2f}%)")
    else:
        if chg_90s >= 0.25:
            score += 10
            reasons.append(f"Fast Price Velocity: +{chg_90s:.2f}% surge in last 90s (Active Momentum)")
        elif chg_90s < -0.20:
            score -= 20
            disqualifications.append(f"Price reversing down in last 90s ({chg_90s:.2f}%)")

    # Strict Minimum Share Price Filter (No Penny / Illiquid Stocks)
    if ltp < 200.0:
        score -= 25
        disqualifications.append(f"Low Share Price (₹{ltp:.1f} < ₹200) - Penny/Micro-cap risk")

    if turnover_cr >= 10.0:
        score += 15
        reasons.append(f"High-Turnover Liquid Mover (₹{turnover_cr:.1f} Cr) - Fast Movement & Institutional Depth")
    elif turnover_cr >= 5.0:
        score += 8
        reasons.append(f"Good Turnover (₹{turnover_cr:.1f} Cr)")
    elif turnover_cr > 0 and turnover_cr < 5.0:
        score -= 25
        disqualifications.append(f"Low Turnover (< ₹5 Cr: ₹{turnover_cr:.1f} Cr) - Illiquid & High Chop Risk")

    # -------------------------------------------------------------
    # PILLAR 3: 'SAB SAHI SURE HO' - SMART MONEY & ORDER DEPTH (25 PTS)
    # -------------------------------------------------------------
    imbalance = float(of.get("order_flow_imbalance") or of.get("imbalance_pct") or 50.0)
    cmf = getattr(blast_res, "cmf_score", 0.0) if blast_res else float(of.get("cmf_score", 0.0))
    net_flow = getattr(blast_res, "net_flow_cr", 0.0) if blast_res else float(of.get("net_flow_cr", 0.0))

    if is_short:
        # Short breakdown needs Sellers dominating order depth (Bids <= 45%, Asks >= 55%)
        if imbalance <= 35.0:
            score += 15
            reasons.append(f"Dominant Seller Depth: {100-imbalance:.1f}% Asks (Heavy Institutional Supply)")
        elif imbalance <= 45.0:
            score += 10
            reasons.append(f"Positive Seller Depth: {100-imbalance:.1f}% Asks")
        elif imbalance > 52.0:
            score -= 20
            disqualifications.append(f"Buyers dominate depth ({imbalance:.1f}% Bids)")

        if cmf <= -0.10 or net_flow <= -5.0:
            score += 10
            reasons.append(f"Institutional Outflow: -₹{abs(net_flow):.1f} Cr / CMF {cmf:.2f}")
        elif cmf < 0.0 or net_flow < 0:
            score += 5
            reasons.append(f"Negative Money Flow (-₹{abs(net_flow):.1f} Cr)")
    else:
        # Long breakout needs Buyers dominating depth (Bids >= 55%)
        if imbalance >= 65.0:
            score += 15
            reasons.append(f"Dominant Buyer Depth: {imbalance:.1f}% Bids (Overwhelming Demand)")
        elif imbalance >= 55.0:
            score += 10
            reasons.append(f"Positive Buyer Depth: {imbalance:.1f}% Bids")
        elif imbalance < 48.0:
            score -= 20
            disqualifications.append(f"Sellers dominate depth ({imbalance:.1f}% Bids)")

        if cmf >= 0.12 or net_flow >= 5.0:
            score += 10
            reasons.append(f"Institutional Inflow: +₹{net_flow:.1f} Cr / CMF {cmf:.2f}")
        elif cmf > 0.0 or net_flow > 0:
            score += 5
            reasons.append(f"Positive Money Flow (+₹{net_flow:.1f} Cr)")

    # -------------------------------------------------------------
    # PILLAR 4: MULTI-STRATEGY CONFLUENCE ALIGNMENT (10 PTS)
    # -------------------------------------------------------------
    c_score = conf_res.get("confluence_score", 0) if conf_res else 0
    is_conf = conf_res.get("is_confluence", False) if conf_res else False
    if is_conf and c_score >= 4:
        score += 10
        reasons.append("Full 4/4 Dual Confluence (5X Vol + 200 EMA + 21/44 Cross + RSI)")
    elif c_score >= 3:
        score += 5
        reasons.append(f"Partial Confluence ({c_score}/4 Rules)")

    # Clamp final score between 0 and 99
    score = max(0, min(99, score))

    # Qualification check for High-Conviction 80% Win-Rate Trading
    if is_short:
        is_qualified = bool(
            score >= 75
            and len(disqualifications) == 0
            and ltp >= 200.0
            and (vwap_val is None or ltp <= vwap_val)
            and (-6.0 <= change_pct <= -0.8)
            and (turnover_cr >= 5.0 or of.get("actual_volume") is None)
            and imbalance <= 48.0
        )
    else:
        is_qualified = bool(
            score >= 80
            and len(disqualifications) == 0
            and ltp >= 200.0
            and (vwap_val is None or ltp >= vwap_val)
            and (1.0 <= change_pct <= 6.0)
            and (turnover_cr >= 5.0 or of.get("actual_volume") is None)
            and imbalance >= 55.0
        )

    if is_short:
        if score >= 85 and is_qualified:
            tier_label = "💎 TIER-1 ULTRA HIGH CONVICTION (Paka Phatega + Aaj Niche)"
        elif score >= 75 and is_qualified:
            tier_label = "🔻 TIER-2 STRONG BREAKDOWN (High Probability)"
        elif score >= 60:
            tier_label = "⚠️ TIER-3 MODERATE BREAKDOWN"
        else:
            tier_label = "❌ LOW CONVICTION / AVOID"
    else:
        if score >= 85 and is_qualified:
            tier_label = "💎 TIER-1 ULTRA HIGH CONVICTION (Paka Phatega + Aaj Upar)"
        elif score >= 75 and is_qualified:
            tier_label = "🚀 TIER-2 STRONG BREAKOUT (High Probability)"
        elif score >= 60:
            tier_label = "⚠️ TIER-3 MODERATE BREAKOUT"
        else:
            tier_label = "❌ LOW CONVICTION / AVOID"

    # Targets & Stop Loss calculation
    if is_short:
        max_sl_pct = 0.90
        sl_price = round(ltp * (1.0 + max_sl_pct / 100.0), 2)
        sl_reason = f"Tight Short SL (+{max_sl_pct}%)"
        if vwap_val and vwap_val > ltp:
            vwap_sl = round(vwap_val * 1.002, 2)
            if vwap_sl <= sl_price:
                sl_price = vwap_sl
                sl_reason = f"VWAP Short Defense @ ₹{vwap_val:.1f}"

        actual_sl_pct = round(((sl_price - ltp) / ltp) * 100.0, 2)
        target_pct = round(max(1.25, min(2.5, actual_sl_pct * 1.8)), 2)
        target_price = round(ltp * (1.0 - target_pct / 100.0), 2)
        rr_str = f"1:{round(target_pct / max(0.1, actual_sl_pct), 1)}"
    else:
        max_sl_pct = 1.2
        sl_price = round(ltp * (1.0 - max_sl_pct / 100.0), 2)
        sl_reason = f"Max Risk Defense (-{max_sl_pct}%)"

        if vwap_val and 0 < vwap_val < ltp:
            vwap_sl = round(vwap_val * 0.998, 2)
            if vwap_sl >= sl_price:
                sl_price = vwap_sl
                sl_reason = f"VWAP Defense @ ₹{vwap_val:.1f}"

        ob_bottom = getattr(blast_res, "ob_bottom", None) if blast_res else None
        if ob_bottom and 0 < ob_bottom < ltp:
            ob_sl = round(ob_bottom * 0.997, 2)
            if ob_sl >= sl_price:
                sl_price = ob_sl
                sl_reason = f"Order Block Demand Defense @ ₹{ob_bottom:.1f}"

        actual_sl_pct = round(((ltp - sl_price) / ltp) * 100.0, 2)
        target_pct = round(max(1.5, min(2.5, actual_sl_pct * 1.8)), 2)
        target_price = round(ltp * (1.0 + target_pct / 100.0), 2)
        rr_str = f"1:{round(target_pct / max(0.1, actual_sl_pct), 1)}"

    meta = {
        "score": score,
        "tier_label": tier_label,
        "is_qualified": is_qualified,
        "side": side,
        "target_price": target_price,
        "defense_sl": sl_price,
        "target_pct": target_pct,
        "sl_pct": actual_sl_pct,
        "risk_reward": rr_str,
        "sl_reason": sl_reason,
        "disqualifications": disqualifications,
        "vwap": vwap_val,
        "order_book_imbalance": imbalance,
        "cmf_score": cmf,
        "net_flow_cr": net_flow,
        "ob_status": ob_status,
        "is_squeeze": is_squeeze,
        "confluence_score": c_score,
    }

    return score, tier_label, is_qualified, reasons, meta


def rank_and_filter_candidates(
    candidates: List[Dict[str, Any]],
    min_score: int = 80,
    max_trades: int = 3,
) -> List[ConvictionCandidate]:
    """
    Ranks candidate stocks and returns only top-conviction picks sorted in descending rank order.
    """
    evaluated: List[ConvictionCandidate] = []

    for item in candidates:
        sym = item.get("symbol", "")
        name = item.get("name", sym)
        ltp = float(item.get("ltp") or 0.0)
        chg = float(item.get("change_pct") or 0.0)
        spike = float(item.get("spike_ratio") or 0.0)
        of = item.get("order_flow") or {}
        conf = item.get("confluence_res")
        blast = item.get("blast_res")
        ema = item.get("ema_res")

        side = item.get("side", "BUY")
        score, tier, is_qual, reasons, meta = calculate_blast_conviction_score(
            symbol=sym,
            name=name,
            ltp=ltp,
            change_pct=chg,
            spike_ratio=spike,
            order_flow=of,
            conf_res=conf,
            blast_res=blast,
            ema_res=ema,
            side=side,
        )

        cand = ConvictionCandidate(
            symbol=sym,
            name=name,
            ltp=ltp,
            change_pct=chg,
            spike_ratio=spike,
            conviction_score=score,
            rank=0,
            tier_label=tier,
            is_qualified=is_qual,
            reasons=reasons,
            order_flow=of,
            target_price=meta["target_price"],
            defense_sl=meta["defense_sl"],
            target_pct=meta["target_pct"],
            sl_pct=meta["sl_pct"],
            risk_reward=meta["risk_reward"],
            side=side,
            vwap=meta.get("vwap"),
            order_book_imbalance=meta.get("order_book_imbalance", 50.0),
            cmf_score=meta.get("cmf_score", 0.0),
            net_flow_cr=meta.get("net_flow_cr", 0.0),
            ob_status=meta.get("ob_status", "NO_DEMAND"),
            is_squeeze=meta.get("is_squeeze", False),
            confluence_score=meta.get("confluence_score", 0),
        )
        evaluated.append(cand)

    # Sort primarily by conviction score (highest first), then by turnover (fast movers), net inflow, and spike ratio
    evaluated.sort(
        key=lambda c: (
            c.is_qualified,
            c.conviction_score,
            (c.ltp * float(c.order_flow.get("actual_volume") or 0.0)),
            c.net_flow_cr,
            c.spike_ratio,
        ),
        reverse=True,
    )

    # Assign ranks
    for idx, c in enumerate(evaluated, start=1):
        c.rank = idx

    # Filter to qualified candidates meeting minimum score threshold
    qualified = [c for c in evaluated if c.is_qualified and c.conviction_score >= min_score]
    return qualified[:max_trades]
