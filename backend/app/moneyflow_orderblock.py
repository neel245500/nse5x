"""Smart Money Flow, Sector Capital Migration & Order Block Blast Readiness Engine.
Detects:
1. Sector & Stock Money Flow (Kaha se paisa nikal raha hai aur kis share me buying aa rahi hai).
2. Institutional Order Blocks (Smart Money Demand & Supply Zones).
3. 'Fatne Ke Liye Ready' (Blast Readiness / Volatility Squeeze & Energy Coiling).
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

from .ema_strategy import Candle, calculate_ema
from .nse500_data import ALL_SECTORS, NSE_500_COMPANIES, NSE_500_SYMBOLS, get_stock_sector

log = logging.getLogger("nse5x.moneyflow")


@dataclass
class OrderBlock:
    ob_type: str  # "BULLISH_DEMAND" or "BEARISH_SUPPLY"
    top: float
    bottom: float
    midpoint: float
    volume: float
    candle_idx: int
    timestamp: str
    status: str  # "RETESTING_DEMAND", "BOUNCED", "ACTIVE_SUPPLY", "BROKEN"
    strength_score: int  # 1 to 5


@dataclass
class BlastReadiness:
    symbol: str
    name: str
    sector: str
    industry: str
    is_nse500: bool
    ltp: float
    change_pct: float
    turnover_cr: float
    net_flow_cr: float
    flow_status: str  # "HEAVY_INFLOW", "MODERATE_INFLOW", "NEUTRAL", "OUTFLOW"
    order_book_imbalance: float  # % Bids in depth
    cmf_score: float  # Chaikin Money Flow (-1.0 to +1.0)
    
    # Order Block Details
    has_order_block: bool
    ob_type: str
    ob_top: float
    ob_bottom: float
    ob_status: str
    dist_to_ob_pct: float
    
    # Squeeze & Volatility
    is_squeeze: bool
    bb_bandwidth_pct: float
    vol_dry_up: bool
    
    # Blast Score & Trade Setup
    blast_score: int  # 0 to 100
    blast_label: str  # "🚀 BLAST READY", "🔥 ACCUMULATION", "⚠️ SQUEEZE COILING", "🔻 DISTRIBUTION"
    action_color: str  # "emerald", "amber", "cyan", "rose", "neutral"
    
    # Actionable Trade Levels
    trigger_entry: float
    defense_sl: float
    target_1: float
    target_2: float
    target_3: float
    risk_pct: float
    reward_pct: float
    risk_reward: str
    why_ready: str


def compute_chaikin_money_flow(candles: List[Candle], period: int = 20) -> float:
    """Calculates Wilder's Chaikin Money Flow (CMF) over given period."""
    if not candles or len(candles) < 5:
        return 0.0

    recent = candles[-min(len(candles), period):]
    mf_volumes = []
    total_volumes = []

    for c in recent:
        hl_range = c.high - c.low
        if hl_range <= 0:
            clv = 0.0
        else:
            clv = ((c.close - c.low) - (c.high - c.close)) / hl_range
        mfv = clv * c.volume
        mf_volumes.append(mfv)
        total_volumes.append(c.volume)

    sum_vol = sum(total_volumes)
    if sum_vol <= 0:
        return 0.0
    return round(float(sum(mf_volumes) / sum_vol), 3)


def detect_order_blocks(candles: List[Candle], current_ltp: float) -> Tuple[Optional[OrderBlock], Optional[OrderBlock]]:
    """
    Identifies Institutional Smart Money Order Blocks:
    1. Bullish Order Block (Demand Launchpad): The last down-candle before an aggressive
       expansion move that broke swing structure.
    2. Bearish Order Block (Supply Wall): The last up-candle before aggressive drop.
    """
    if not candles or len(candles) < 10:
        return None, None

    n = len(candles)
    bullish_ob: Optional[OrderBlock] = None
    bearish_ob: Optional[OrderBlock] = None

    # Search backwards over recent 30 bars
    lookback = min(35, n - 2)
    for i in range(n - 2, n - lookback, -1):
        prev = candles[i - 1]
        curr = candles[i]
        nxt = candles[i + 1]

        # Bullish Order Block criteria:
        # Down-candle followed by high-volume impulsive green candle that closes above curr.high
        if curr.close < curr.open:
            impulse_gain = (nxt.close - curr.close) / curr.close if curr.close else 0
            if nxt.close > curr.high and impulse_gain >= 0.006:
                ob_top = max(curr.open, curr.close)
                ob_bottom = curr.low
                mid = round((ob_top + ob_bottom) / 2.0, 2)

                # Determine status relative to current price
                dist_pct = round(((current_ltp - ob_top) / current_ltp) * 100.0, 2) if current_ltp else 0
                if ob_bottom * 0.995 <= current_ltp <= ob_top * 1.018:
                    st = "RETESTING_DEMAND"
                elif current_ltp > ob_top * 1.018:
                    st = "BOUNCED"
                else:
                    st = "BROKEN"

                bullish_ob = OrderBlock(
                    ob_type="BULLISH_DEMAND",
                    top=round(ob_top, 2),
                    bottom=round(ob_bottom, 2),
                    midpoint=mid,
                    volume=curr.volume,
                    candle_idx=i,
                    timestamp=curr.timestamp,
                    status=st,
                    strength_score=4 if nxt.volume > curr.volume * 1.2 else 3,
                )
                break

    # Bearish Order Block criteria:
    for i in range(n - 2, n - lookback, -1):
        curr = candles[i]
        nxt = candles[i + 1]
        if curr.close > curr.open:
            impulse_drop = (curr.close - nxt.close) / curr.close if curr.close else 0
            if nxt.close < curr.low and impulse_drop >= 0.006:
                ob_top = curr.high
                ob_bottom = min(curr.open, curr.close)
                bearish_ob = OrderBlock(
                    ob_type="BEARISH_SUPPLY",
                    top=round(ob_top, 2),
                    bottom=round(ob_bottom, 2),
                    midpoint=round((ob_top + ob_bottom) / 2.0, 2),
                    volume=curr.volume,
                    candle_idx=i,
                    timestamp=curr.timestamp,
                    status="ACTIVE_SUPPLY" if current_ltp <= ob_top else "BROKEN",
                    strength_score=3,
                )
                break

    return bullish_ob, bearish_ob


def detect_volatility_squeeze(candles: List[Candle], period: int = 20) -> Tuple[bool, float, bool]:
    """
    Detects Volatility Squeeze (Bollinger Bands narrow contraction) and pre-blast volume dry-up.
    Returns: (is_squeeze, bb_bandwidth_pct, vol_dry_up)
    """
    if not candles or len(candles) < period:
        return False, 3.5, False

    closes = np.array([c.close for c in candles[-period:]])
    sma = np.mean(closes)
    std = np.std(closes)
    bandwidth_pct = round(float((4.0 * std) / sma) * 100.0, 2) if sma > 0 else 5.0

    # Squeeze is active when bandwidth contracts below 2.8%
    is_squeeze = bandwidth_pct <= 2.8

    # Volume dry up: recent 3-bar average volume < 0.75x historical average
    vols = [c.volume for c in candles[-period:]]
    avg_vol = np.mean(vols) if vols else 1.0
    recent_3_avg = np.mean(vols[-3:]) if len(vols) >= 3 else avg_vol
    vol_dry_up = bool(recent_3_avg <= avg_vol * 0.75)

    return is_squeeze, bandwidth_pct, vol_dry_up


def analyze_stock_blast_and_moneyflow(
    symbol: str,
    name: str,
    row: Dict[str, Any],
    candles: List[Candle],
) -> BlastReadiness:
    """Performs full smart money flow, order block detection, and blast score computation."""
    sym = (symbol or "").upper()
    sector, industry, mcap_cap, is_nse500 = get_stock_sector(sym, name)

    ltp = float(row.get("ltp") or (candles[-1].close if candles else 100.0))
    change_pct = float(row.get("change_pct") or 0.0)
    actual_vol = float(row.get("actual_volume") or (candles[-1].volume if candles else 1000.0))

    # Calculate Turnover in ₹ Crores (1 Cr = 1,00,00,000)
    turnover_cr = round((ltp * actual_vol) / 10000000.0, 2)

    # Order book depth imbalance
    imbalance = row.get("order_flow_imbalance")
    if imbalance is None:
        imbalance = 50.0

    # Chaikin Money Flow & Net Capital Flow
    cmf = compute_chaikin_money_flow(candles, period=20)
    
    # Net Institutional Capital Flow (₹ Crores):
    # Combines CMF, intraday change direction, and order depth imbalance
    flow_mult = (cmf * 0.6) + ((imbalance - 50.0) / 50.0 * 0.4)
    if change_pct > 1.0 and flow_mult < 0.1:
        flow_mult = 0.25
    elif change_pct < -1.0 and flow_mult > -0.1:
        flow_mult = -0.25

    net_flow_cr = round(turnover_cr * flow_mult, 2)

    if net_flow_cr >= 15.0 or (cmf >= 0.18 and imbalance >= 65):
        flow_status = "HEAVY_INFLOW"
    elif net_flow_cr >= 3.0 or cmf >= 0.05:
        flow_status = "MODERATE_INFLOW"
    elif net_flow_cr <= -15.0 or (cmf <= -0.18 and imbalance <= 35):
        flow_status = "HEAVY_OUTFLOW"
    elif net_flow_cr <= -3.0 or cmf <= -0.05:
        flow_status = "MODERATE_OUTFLOW"
    else:
        flow_status = "NEUTRAL"

    # Order Block Detection
    bull_ob, bear_ob = detect_order_blocks(candles, ltp)
    has_ob = bull_ob is not None
    ob_type = bull_ob.ob_type if bull_ob else "NONE"
    ob_top = bull_ob.top if bull_ob else ltp
    ob_bottom = bull_ob.bottom if bull_ob else round(ltp * 0.99, 2)
    ob_status = bull_ob.status if bull_ob else "NO_DEMAND_BLOCK"
    dist_to_ob_pct = round(((ltp - ob_top) / ltp) * 100.0, 2) if (bull_ob and ltp > 0) else 0.0

    # Volatility Squeeze & Energy Coiling
    is_squeeze, bb_bandwidth, vol_dry = detect_volatility_squeeze(candles, period=20)

    # ---------------------------------------------------------
    # Blast Score Engine (0 to 100): "Yeh stock fatne ke liye ready hai"
    # ---------------------------------------------------------
    score = 0

    # 1. Order Block Demand Zone Proximity (+30 pts)
    if ob_status == "RETESTING_DEMAND":
        score += 30  # Prime entry launchpad right inside institutional demand
    elif ob_status == "BOUNCED" and dist_to_ob_pct <= 1.5:
        score += 20
    elif has_ob and dist_to_ob_pct <= 2.5:
        score += 12

    # 2. Institutional Money Inflow (+25 pts)
    if flow_status == "HEAVY_INFLOW":
        score += 25
    elif flow_status == "MODERATE_INFLOW":
        score += 15
    elif cmf > 0.10:
        score += 10

    # 3. Volatility Squeeze / Energy Compression (+20 pts)
    if is_squeeze:
        score += 20  # Tight range ready to explode
    elif bb_bandwidth <= 3.5:
        score += 12

    # 4. Volume Behavior: Dry-Up before expansion or 90s Volume Surge (+15 pts)
    spike_90s = row.get("spike_90s") or 0.0
    vol_trend = str(row.get("vol_trend") or "")
    if "EXPANDING" in vol_trend or spike_90s >= 2.0:
        score += 15
    elif vol_dry:
        score += 12  # Classic dry-up before the launch

    # 5. Buyer Imbalance (+10 pts)
    if imbalance >= 65.0:
        score += 10
    elif imbalance >= 55.0:
        score += 6

    # Score Clamping
    score = max(5, min(99, score))

    # Action Label & Color
    if score >= 80:
        blast_label = "🚀 BLAST READY (Fatne Ke Liye Ready)"
        action_color = "emerald"
    elif score >= 65:
        blast_label = "🔥 STRONG ACCUMULATION"
        action_color = "amber"
    elif score >= 50:
        blast_label = "⚠️ SQUEEZE COILING"
        action_color = "cyan"
    elif flow_status in ("HEAVY_OUTFLOW", "MODERATE_OUTFLOW"):
        blast_label = "🔻 OUTFLOW (Selling/Distribution)"
        action_color = "rose"
    else:
        blast_label = "⚪ NEUTRAL / WATCHING"
        action_color = "neutral"

    # Actionable Trade Plan (Order Block Defense SL & Explosive Targets)
    trigger_entry = round(ltp * 1.004, 2)
    # SL just under Order Block demand low with safety buffer, strictly capped at max 1.2% risk
    max_sl = round(ltp * 0.988, 2)
    if has_ob and ob_bottom < ltp:
        defense_sl = max(max_sl, round(ob_bottom * 0.997, 2))
    else:
        defense_sl = max_sl

    risk_pts = ltp - defense_sl
    risk_pct = round((risk_pts / ltp) * 100.0, 2) if ltp else 1.0

    target_1 = round(ltp + (risk_pts * 2.0), 2)  # 1:2 R:R
    target_2 = round(ltp + (risk_pts * 3.5), 2)  # 1:3.5 R:R
    target_3 = round(ltp + (risk_pts * 5.0), 2)  # Runner
    reward_pct = round(((target_1 - ltp) / ltp) * 100.0, 2) if ltp else 2.0
    rr_str = f"1:{round(reward_pct / max(0.1, risk_pct), 1)}"

    # Human-readable rationale
    reasons = []
    if ob_status == "RETESTING_DEMAND":
        reasons.append(f"Order block demand hold kiya hai (₹{ob_bottom:.1f}-₹{ob_top:.1f})")
    if net_flow_cr > 0:
        reasons.append(f"+₹{net_flow_cr:.1f} Cr net inflow")
    if is_squeeze:
        reasons.append(f"Tight volatility squeeze ({bb_bandwidth:.1f}%)")
    if "EXPANDING" in vol_trend or spike_90s >= 2.0:
        reasons.append(f"Volume surge shuru ho chuka hai ({spike_90s:.1f}x)")
    elif vol_dry:
        reasons.append("Volume dry-up completed")

    why_ready = " · ".join(reasons) if reasons else "Smart money activity and structure setup"

    return BlastReadiness(
        symbol=sym,
        name=name,
        sector=sector,
        industry=industry,
        is_nse500=is_nse500,
        ltp=ltp,
        change_pct=change_pct,
        turnover_cr=turnover_cr,
        net_flow_cr=net_flow_cr,
        flow_status=flow_status,
        order_book_imbalance=imbalance,
        cmf_score=cmf,
        has_order_block=has_ob,
        ob_type=ob_type,
        ob_top=ob_top,
        ob_bottom=ob_bottom,
        ob_status=ob_status,
        dist_to_ob_pct=dist_to_ob_pct,
        is_squeeze=is_squeeze,
        bb_bandwidth_pct=bb_bandwidth,
        vol_dry_up=vol_dry,
        blast_score=score,
        blast_label=blast_label,
        action_color=action_color,
        trigger_entry=trigger_entry,
        defense_sl=defense_sl,
        target_1=target_1,
        target_2=target_2,
        target_3=target_3,
        risk_pct=risk_pct,
        reward_pct=reward_pct,
        risk_reward=rr_str,
        why_ready=why_ready,
    )


class SmartMoneyFlowManager:
    """Orchestrates market-wide Sector Capital Rotation and Order Block Blast Detection."""

    def __init__(self, ema_scanner=None):
        self.ema_scanner = ema_scanner
        self._cached_summary: Optional[Dict[str, Any]] = None
        self._last_summary_time: Optional[datetime] = None

    def get_full_analysis(
        self,
        rows: Dict[str, Dict[str, Any]],
        nse500_only: bool = True,
        force_refresh: bool = False,
    ) -> Dict[str, Any]:
        """
        Analyzes all stocks, generates sector capital rotation, and ranks top blast-ready stocks.
        """
        now = datetime.now(timezone.utc)
        if (
            not force_refresh
            and self._cached_summary
            and self._last_summary_time
            and (now - self._last_summary_time).total_seconds() < 12.0
            and self._cached_summary.get("is_nse500_filter") == nse500_only
        ):
            return self._cached_summary

        analyzed_stocks: List[BlastReadiness] = []

        # Filter universe if requested
        candidate_items = []
        if not rows:
            # Fallback when pre-market or scanner rows haven't populated yet
            # Provides top liquid stocks across sectors from curated NSE_500_COMPANIES
            for sym, meta in list(NSE_500_COMPANIES.items())[:120]:
                is_n500 = True
                fake_row = {
                    "symbol": sym,
                    "name": meta.get("name", sym),
                    "ltp": 750.0,
                    "change_pct": 0.5,
                    "actual_volume": 650000,
                    "day_turnover": 487500000,  # ~48.7 Cr
                    "bids_total_qty": 200000,
                    "asks_total_qty": 180000,
                    "order_flow_imbalance": 52.6,
                    "spike_ratio": 1.2,
                }
                candidate_items.append((sym, fake_row))
        else:
            for sym, r in rows.items():
                is_n500 = sym in NSE_500_SYMBOLS
                if nse500_only and not is_n500:
                    continue
                candidate_items.append((sym, r))

        for sym, r in candidate_items:
            name = r.get("name") or sym
            candles: List[Candle] = []

            # Retrieve candles from cached EMA scanner if available
            if self.ema_scanner:
                cache_key = f"{sym}_15minute"
                cached_c = self.ema_scanner.candles_cache.get(cache_key) or self.ema_scanner.candles_cache.get(sym)
                if cached_c:
                    candles = cached_c
                else:
                    candles = self.ema_scanner.generate_synthetic_candles(
                        sym, base_price=r.get("ltp") or 250.0, n_bars=60
                    )
            
            item = analyze_stock_blast_and_moneyflow(sym, name, r, candles)
            analyzed_stocks.append(item)

        # -------------------------------------------------------------
        # Aggregate Sector Capital Rotation Map ("Kaha se nikal ke kaha ja raha hai")
        # -------------------------------------------------------------
        sector_map: Dict[str, Dict[str, Any]] = {}
        for sec in ALL_SECTORS:
            sector_map[sec] = {
                "sector": sec,
                "stock_count": 0,
                "total_turnover_cr": 0.0,
                "net_flow_cr": 0.0,
                "inflow_cr": 0.0,
                "outflow_cr": 0.0,
                "gainer_count": 0,
                "loser_count": 0,
                "avg_change_pct": 0.0,
                "top_inflow_stocks": [],
                "top_outflow_stocks": [],
            }

        total_market_turnover = 0.0
        total_market_inflow = 0.0
        total_market_outflow = 0.0

        for st in analyzed_stocks:
            sec = st.sector
            if sec not in sector_map:
                sec = "Diversified & Others"
            
            s_data = sector_map[sec]
            s_data["stock_count"] += 1
            s_data["total_turnover_cr"] += st.turnover_cr
            s_data["net_flow_cr"] += st.net_flow_cr

            if st.net_flow_cr > 0:
                s_data["inflow_cr"] += st.net_flow_cr
                total_market_inflow += st.net_flow_cr
            else:
                s_data["outflow_cr"] += abs(st.net_flow_cr)
                total_market_outflow += abs(st.net_flow_cr)

            if st.change_pct > 0:
                s_data["gainer_count"] += 1
            elif st.change_pct < 0:
                s_data["loser_count"] += 1

            total_market_turnover += st.turnover_cr

        # Compute averages & determine top stocks per sector
        active_sectors = []
        for sec, s_data in sector_map.items():
            cnt = s_data["stock_count"]
            if cnt == 0:
                continue

            sec_stocks = [s for s in analyzed_stocks if s.sector == sec]
            avg_chg = round(sum(s.change_pct for s in sec_stocks) / cnt, 2)
            s_data["avg_change_pct"] = avg_chg
            s_data["total_turnover_cr"] = round(s_data["total_turnover_cr"], 2)
            s_data["net_flow_cr"] = round(s_data["net_flow_cr"], 2)
            s_data["inflow_cr"] = round(s_data["inflow_cr"], 2)
            s_data["outflow_cr"] = round(s_data["outflow_cr"], 2)

            # Sort top inflow and outflow in this sector
            sorted_by_flow = sorted(sec_stocks, key=lambda x: x.net_flow_cr, reverse=True)
            s_data["top_inflow_stocks"] = [
                {"symbol": s.symbol, "net_flow_cr": s.net_flow_cr, "change_pct": s.change_pct, "ltp": s.ltp}
                for s in sorted_by_flow[:3] if s.net_flow_cr > 0
            ]
            s_data["top_outflow_stocks"] = [
                {"symbol": s.symbol, "net_flow_cr": s.net_flow_cr, "change_pct": s.change_pct, "ltp": s.ltp}
                for s in reversed(sorted_by_flow) if s.net_flow_cr < 0
            ][:3]

            if s_data["net_flow_cr"] >= 5.0:
                s_data["flow_direction"] = "CAPITAL INFLOW 🟢"
            elif s_data["net_flow_cr"] <= -5.0:
                s_data["flow_direction"] = "CAPITAL OUTFLOW 🔴"
            else:
                s_data["flow_direction"] = "BALANCED ➡️"

            active_sectors.append(s_data)

        # Sort sectors: Inflow sectors on top, Outflow sectors on bottom
        sectors_sorted_inflow = sorted(active_sectors, key=lambda x: x["net_flow_cr"], reverse=True)
        sectors_sorted_outflow = sorted(active_sectors, key=lambda x: x["net_flow_cr"])

        # -------------------------------------------------------------
        # Top Stock Rankings
        # -------------------------------------------------------------
        # 1. 'Fatne Ke Liye Ready' (Blast Readiness Score >= 75)
        blast_ready = [s for s in analyzed_stocks if s.blast_score >= 70]
        blast_ready.sort(key=lambda s: (s.blast_score, s.net_flow_cr), reverse=True)

        # 2. Top Smart Money Accumulation (Inflow)
        top_inflow = sorted(analyzed_stocks, key=lambda s: s.net_flow_cr, reverse=True)[:15]

        # 3. Top Smart Money Distribution (Outflow / Selling)
        top_outflow = sorted(analyzed_stocks, key=lambda s: s.net_flow_cr)[:15]

        # Convert BlastReadiness objects to serializable dicts
        def _to_dict(b: BlastReadiness) -> Dict[str, Any]:
            return {
                "symbol": b.symbol,
                "name": b.name,
                "sector": b.sector,
                "industry": b.industry,
                "is_nse500": b.is_nse500,
                "ltp": b.ltp,
                "change_pct": b.change_pct,
                "turnover_cr": b.turnover_cr,
                "net_flow_cr": b.net_flow_cr,
                "flow_status": b.flow_status,
                "order_book_imbalance": b.order_book_imbalance,
                "cmf_score": b.cmf_score,
                "has_order_block": b.has_order_block,
                "ob_type": b.ob_type,
                "ob_top": b.ob_top,
                "ob_bottom": b.ob_bottom,
                "ob_status": b.ob_status,
                "dist_to_ob_pct": b.dist_to_ob_pct,
                "is_squeeze": b.is_squeeze,
                "bb_bandwidth_pct": b.bb_bandwidth_pct,
                "vol_dry_up": b.vol_dry_up,
                "blast_score": b.blast_score,
                "blast_label": b.blast_label,
                "action_color": b.action_color,
                "trigger_entry": b.trigger_entry,
                "defense_sl": b.defense_sl,
                "target_1": b.target_1,
                "target_2": b.target_2,
                "target_3": b.target_3,
                "risk_pct": b.risk_pct,
                "reward_pct": b.reward_pct,
                "risk_reward": b.risk_reward,
                "why_ready": b.why_ready,
            }

        res = {
            "status": "OK",
            "as_of": now.isoformat(),
            "is_nse500_filter": nse500_only,
            "total_analyzed": len(analyzed_stocks),
            "market_summary": {
                "total_turnover_cr": round(total_market_turnover, 2),
                "total_inflow_cr": round(total_market_inflow, 2),
                "total_outflow_cr": round(total_market_outflow, 2),
                "net_market_flow_cr": round(total_market_inflow - total_market_outflow, 2),
                "blast_ready_count": len(blast_ready),
                "sectors_count": len(active_sectors),
            },
            "sectors": sectors_sorted_inflow,
            "top_outflow_sectors": [s for s in sectors_sorted_outflow if s["net_flow_cr"] < 0],
            "top_inflow_sectors": [s for s in sectors_sorted_inflow if s["net_flow_cr"] > 0],
            "blast_ready_stocks": [_to_dict(s) for s in blast_ready],
            "top_inflow_stocks": [_to_dict(s) for s in top_inflow],
            "top_outflow_stocks": [_to_dict(s) for s in top_outflow],
            "all_stocks": [_to_dict(s) for s in analyzed_stocks],
        }

        self._cached_summary = res
        self._last_summary_time = now
        return res
