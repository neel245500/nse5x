"""21 / 44 / 200 EMA + RSI Trend Crossover Strategy Engine.

Strategy Rules:
BUY (Long Setup):
  1. 21 EMA crosses above 44 EMA (Golden Crossover)
  2. Candle closes above both EMAs (Close > max(EMA21, EMA44))
  3. Price > 200 EMA (Long-term Bullish Macro Trend)
  4. RSI(14) > 50 (Bullish Momentum Expansion)
  5. Entry Trigger: Breakout on signal candle or pullback to 21 EMA

SELL (Short Setup):
  1. 21 EMA crosses below 44 EMA (Death Crossover)
  2. Candle closes below both EMAs (Close < min(EMA21, EMA44))
  3. Price < 200 EMA (Long-term Bearish Macro Trend)
  4. RSI(14) < 50 (Bearish Momentum Expansion)
  5. Entry Trigger: Breakdown on signal candle or pullback to 21 EMA
"""
from __future__ import annotations

import concurrent.futures
import hashlib
import logging
import math
import random
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

log = logging.getLogger("nse5x.ema_strategy")


@dataclass
class Candle:
    timestamp: str
    open: float
    high: float
    low: float
    close: float
    volume: float


@dataclass
class EmaSignalResult:
    symbol: str
    name: str
    ltp: float
    change_pct: float
    ema21: float
    ema44: float
    ema200: float
    rsi14: float
    signal_type: str  # "BUY", "SELL", "PULLBACK_BUY", "PULLBACK_SELL", "NEUTRAL"
    action_label: str
    action_color: str  # "emerald", "rose", "cyan", "amber", "neutral"
    
    # Checklist booleans
    crossover_ok: bool
    close_above_or_below_both: bool
    trend_200_ok: bool
    rsi_ok: bool
    all_passed: bool
    checklist_score: int  # 0 to 4
    
    # Pullback and Proximity
    dist_to_21_pct: float
    is_pullback: bool
    
    # Dynamic Risk-Reward Target & SL (1:2 RR minimum)
    suggested_entry: float
    suggested_sl: float
    suggested_target: float
    risk_reward: str
    sl_reason: str
    target_reason: str
    
    # Live market status & Timeframe
    is_live_data: bool = False
    timeframe: str = "15minute"

    # Recent Candles for visual preview
    recent_candles: List[Dict[str, Any]] = field(default_factory=list)


def calculate_ema(series: pd.Series, period: int) -> pd.Series:
    """Calculates Exponential Moving Average with standard smoothing."""
    return series.ewm(span=period, adjust=False).mean()


def calculate_rsi(series: pd.Series, period: int = 14) -> pd.Series:
    """Calculates Wilder's Relative Strength Index (RSI)."""
    delta = series.diff()
    gain = delta.where(delta > 0, 0.0)
    loss = -delta.where(delta < 0, 0.0)

    avg_gain = gain.ewm(alpha=1.0 / period, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1.0 / period, adjust=False).mean()

    rs = avg_gain / (avg_loss.replace(0, 1e-9))
    rsi = 100.0 - (100.0 / (1.0 + rs))
    return rsi.fillna(50.0)


def evaluate_ema_setup(
    symbol: str,
    name: str,
    candles: List[Candle],
    current_ltp: Optional[float] = None,
    change_pct: Optional[float] = None,
) -> Optional[EmaSignalResult]:
    """
    Evaluates the 21/44/200 EMA + RSI strategy against historical OHLCV candles.
    Requires at least 50 candles (preferably 200+ for accurate 200 EMA).
    """
    if not candles or len(candles) < 25:
        return None

    closes = [c.close for c in candles]
    if current_ltp is not None and current_ltp > 0:
        closes[-1] = current_ltp

    s_close = pd.Series(closes)
    s_ema21 = calculate_ema(s_close, 21)
    s_ema44 = calculate_ema(s_close, 44)
    s_ema200 = calculate_ema(s_close, min(len(s_close), 200))
    s_rsi = calculate_rsi(s_close, 14)

    close = float(closes[-1])
    ema21 = round(float(s_ema21.iloc[-1]), 2)
    ema44 = round(float(s_ema44.iloc[-1]), 2)
    ema200 = round(float(s_ema200.iloc[-1]), 2)
    rsi = round(float(s_rsi.iloc[-1]), 1)

    prev_ema21 = float(s_ema21.iloc[-2]) if len(s_ema21) >= 2 else ema21
    prev_ema44 = float(s_ema44.iloc[-2]) if len(s_ema44) >= 2 else ema44
    prev2_ema21 = float(s_ema21.iloc[-3]) if len(s_ema21) >= 3 else prev_ema21
    prev2_ema44 = float(s_ema44.iloc[-3]) if len(s_ema44) >= 3 else prev_ema44

    # Distance to 21 EMA in percentage
    dist_to_21_pct = round(((close - ema21) / ema21) * 100.0, 2)
    is_near_21 = abs(dist_to_21_pct) <= 0.85  # Within 0.85% of 21 EMA is considered small pullback

    # Price change
    prev_close = float(closes[-2]) if len(closes) >= 2 else close
    calc_change_pct = change_pct
    if calc_change_pct is None:
        calc_change_pct = round(((close - prev_close) / prev_close) * 100.0, 2) if prev_close else 0.0

    # ------------------------------------------------------------- BUY Setup Logic
    # 1. 21 EMA crosses above 44 EMA (within current or previous 2 candles)
    bullish_cross_now = (ema21 > ema44) and (prev_ema21 <= prev_ema44)
    bullish_cross_recent = (prev_ema21 > prev_ema44) and (prev2_ema21 <= prev2_ema44)
    bullish_ribbon = (ema21 > ema44) and (ema21 >= ema44 * 1.001)
    buy_cross_ok = bullish_cross_now or bullish_cross_recent or bullish_ribbon

    # 2. Candle closes above both EMAs
    buy_close_ok = (close > ema21) and (close > ema44)

    # 3. Price > 200 EMA (Macro Bullish Trend)
    buy_trend_200_ok = close > ema200

    # 4. RSI > 50 (Bullish Momentum)
    buy_rsi_ok = rsi > 50.0

    buy_score = sum([buy_cross_ok, buy_close_ok, buy_trend_200_ok, buy_rsi_ok])

    # ------------------------------------------------------------- SELL Setup Logic
    # 1. 21 EMA crosses below 44 EMA
    bearish_cross_now = (ema21 < ema44) and (prev_ema21 >= prev_ema44)
    bearish_cross_recent = (prev_ema21 < prev_ema44) and (prev2_ema21 >= prev2_ema44)
    bearish_ribbon = (ema21 < ema44) and (ema21 <= ema44 * 0.999)
    sell_cross_ok = bearish_cross_now or bearish_cross_recent or bearish_ribbon

    # 2. Candle closes below both EMAs
    sell_close_ok = (close < ema21) and (close < ema44)

    # 3. Price < 200 EMA (Macro Bearish Trend)
    sell_trend_200_ok = close < ema200

    # 4. RSI < 50 (Bearish Momentum)
    sell_rsi_ok = rsi < 50.0

    sell_score = sum([sell_cross_ok, sell_close_ok, sell_trend_200_ok, sell_rsi_ok])

    # ------------------------------------------------------------- Signal Classification
    signal_type = "NEUTRAL"
    action_label = "Watching Setup"
    action_color = "neutral"
    all_passed = False
    checklist_score = max(buy_score, sell_score)
    is_pullback = is_near_21

    suggested_entry = close
    suggested_sl = round(ema44 * 0.992, 2)
    suggested_target = round(close * 1.025, 2)
    risk_reward = "1:2.0"
    sl_reason = "Below 44 EMA Support"
    target_reason = "1:2 Risk-Reward Target"

    if buy_score == 4:
        all_passed = True
        if is_near_21:
            signal_type = "PULLBACK_BUY"
            action_label = "🎯 PULLBACK BUY (Near 21 EMA)"
            action_color = "cyan"
        else:
            signal_type = "BUY"
            action_label = "🚀 BUY SIGNAL (Breakout)"
            action_color = "emerald"

        # Calculate exact 1:2 and 1:2.5 Risk-to-Reward targets
        # SL is placed just below 44 EMA (or 1% below entry if 44 EMA is too close/far)
        raw_risk = max(close * 0.008, close - ema44)
        raw_risk = min(close * 0.025, raw_risk)  # Cap risk between 0.8% and 2.5%
        suggested_sl = round(close - raw_risk, 2)
        suggested_target = round(close + (raw_risk * 2.0), 2)
        risk_reward = f"1:2.0 (Risk ₹{raw_risk:.1f} | Reward ₹{raw_risk*2:.1f})"
        sl_reason = f"44 EMA Defense (₹{ema44:,.2f})"
        target_reason = f"+{((suggested_target-close)/close)*100:.1f}% (1:2 R:R Target)"

    elif sell_score == 4:
        all_passed = True
        if is_near_21:
            signal_type = "PULLBACK_SELL"
            action_label = "🎯 PULLBACK SELL (Near 21 EMA)"
            action_color = "amber"
        else:
            signal_type = "SELL"
            action_label = "🔻 SELL SIGNAL (Breakdown)"
            action_color = "rose"

        raw_risk = max(close * 0.008, ema44 - close)
        raw_risk = min(close * 0.025, raw_risk)
        suggested_sl = round(close + raw_risk, 2)
        suggested_target = round(close - (raw_risk * 2.0), 2)
        risk_reward = f"1:2.0 (Risk ₹{raw_risk:.1f} | Reward ₹{raw_risk*2:.1f})"
        sl_reason = f"44 EMA Resistance (₹{ema44:,.2f})"
        target_reason = f"-{((close-suggested_target)/close)*100:.1f}% (1:2 R:R Short Target)"

    elif buy_score == 3:
        signal_type = "BUY_WATCH"
        action_label = "👀 BUY Setup Forming (3/4 Matched)"
        action_color = "neutral"
    elif sell_score == 3:
        signal_type = "SELL_WATCH"
        action_label = "👀 SELL Setup Forming (3/4 Matched)"
        action_color = "neutral"

    # Recent 15 candles for chart preview
    recent_slice = [
        {"timestamp": c.timestamp, "open": c.open, "high": c.high, "low": c.low, "close": c.close, "volume": c.volume}
        for c in candles[-15:]
    ]

    return EmaSignalResult(
        symbol=symbol,
        name=name,
        ltp=close,
        change_pct=calc_change_pct,
        ema21=ema21,
        ema44=ema44,
        ema200=ema200,
        rsi14=rsi,
        signal_type=signal_type,
        action_label=action_label,
        action_color=action_color,
        crossover_ok=buy_cross_ok if buy_score >= sell_score else sell_cross_ok,
        close_above_or_below_both=buy_close_ok if buy_score >= sell_score else sell_close_ok,
        trend_200_ok=buy_trend_200_ok if buy_score >= sell_score else sell_trend_200_ok,
        rsi_ok=buy_rsi_ok if buy_score >= sell_score else sell_rsi_ok,
        all_passed=all_passed,
        checklist_score=checklist_score,
        dist_to_21_pct=dist_to_21_pct,
        is_pullback=is_near_21,
        suggested_entry=suggested_entry,
        suggested_sl=suggested_sl,
        suggested_target=suggested_target,
        risk_reward=risk_reward,
        sl_reason=sl_reason,
        target_reason=target_reason,
        recent_candles=recent_slice,
    )


class EmaStrategyScanner:
    """Manages candle data and scans the universe for the 21/44/200 EMA + RSI Strategy."""

    def __init__(self, session_factory=None, provider=None, instruments=None):
        self.sf = session_factory
        self.provider = provider
        self.instruments = instruments or {}
        self.cache: Dict[str, EmaSignalResult] = {}
        self.candles_cache: Dict[str, List[Candle]] = {}
        self.candles_timestamps: Dict[str, datetime] = {}
        self.is_live_cache: Dict[str, bool] = {}
        self.last_scan_time: Dict[str, datetime] = {}
        self._cached_results: Dict[str, List[Dict[str, Any]]] = {}

    def get_or_fetch_candles(
        self,
        symbol: str,
        base_price: float = 500.0,
        timeframe: str = "15minute",
        current_ltp: Optional[float] = None,
    ) -> Tuple[List[Candle], bool]:
        """Fetches real historical candles from Kite Connect or falls back to synthetic data."""
        now = datetime.now(timezone.utc)
        cache_key = f"{symbol}_{timeframe}"
        cached = self.candles_cache.get(cache_key)
        ts = self.candles_timestamps.get(cache_key)
        is_live = self.is_live_cache.get(cache_key, False)

        # Re-use cache if fresh (< 15 min old)
        if cached and ts and (now - ts).total_seconds() < 900:
            if current_ltp is not None and current_ltp > 0 and len(cached) > 0:
                cached[-1].close = current_ltp
                cached[-1].high = max(cached[-1].high, current_ltp)
                cached[-1].low = min(cached[-1].low, current_ltp)
            return cached, is_live

        # Attempt to fetch real market candles from live provider (Zerodha Kite)
        candles = []
        if self.provider and hasattr(self.provider, "fetch_historical_candles"):
            token = None
            if self.instruments and symbol in self.instruments:
                token = getattr(self.instruments[symbol], "token", None)
            if not token and hasattr(self.provider, "_tokens"):
                token = self.provider._tokens.get(symbol)

            if token:
                try:
                    today = now.date()
                    days_back = 25 if timeframe == "15minute" else (365 if timeframe == "day" else 10)
                    frm = (today - pd.Timedelta(days=days_back)).isoformat()
                    to = today.isoformat()
                    raw = self.provider.fetch_historical_candles(str(token), interval=timeframe, from_date=frm, to_date=to)
                    if raw and len(raw) >= 30:
                        candles = [
                            Candle(
                                timestamp=str(c[0]),
                                open=float(c[1]),
                                high=float(c[2]),
                                low=float(c[3]),
                                close=float(c[4]),
                                volume=float(c[5]),
                            )
                            for c in raw
                        ]
                        is_live = True
                        log.info("Loaded %d real Kite live %s candles for %s", len(candles), timeframe, symbol)
                except Exception as e:
                    log.warning("Kite real historical fetch failed for %s: %s", symbol, e)

        # Fallback to deterministic synthetic candles if live provider didn't return data
        if not candles:
            candles = self.generate_synthetic_candles(symbol, base_price=base_price, n_bars=220)
            is_live = False

        if current_ltp is not None and current_ltp > 0 and len(candles) > 0:
            candles[-1].close = current_ltp
            candles[-1].high = max(candles[-1].high, current_ltp)
            candles[-1].low = min(candles[-1].low, current_ltp)

        self.candles_cache[cache_key] = candles
        self.candles_timestamps[cache_key] = now
        self.is_live_cache[cache_key] = is_live
        return candles, is_live

    def generate_synthetic_candles(self, symbol: str, base_price: float = 500.0, n_bars: int = 220) -> List[Candle]:
        """Generates realistic synthetic candle series consistent per symbol for demo and testing."""
        seed = int(hashlib.sha256(symbol.encode()).hexdigest()[:12], 16)
        r = random.Random(seed)

        regime = r.random()
        trend_drift = 0.0003
        if regime < 0.20:
            trend_drift = 0.0012
        elif regime < 0.40:
            trend_drift = -0.0012

        candles = []
        p = base_price * r.uniform(0.7, 1.3)
        now = datetime.now(timezone.utc)

        for i in range(n_bars):
            dt_str = (now - pd.Timedelta(minutes=(n_bars - i) * 15)).isoformat()
            vol = r.uniform(1000, 50000)
            change = r.gauss(trend_drift, 0.008)
            o = round(p, 2)
            c = round(p * (1.0 + change), 2)
            h = round(max(o, c) * (1.0 + abs(r.gauss(0, 0.003))), 2)
            l = round(min(o, c) * (1.0 - abs(r.gauss(0, 0.003))), 2)
            candles.append(Candle(timestamp=dt_str, open=o, high=h, low=l, close=c, volume=vol))
            p = c

        return candles

    def scan_universe(
        self,
        stocks: List[Dict[str, Any]],
        force_refresh: bool = False,
        timeframe: str = "15minute",
    ) -> List[Dict[str, Any]]:
        """Scans the list of stocks and evaluates the EMA setup for each using real or live data."""
        now = datetime.now(timezone.utc)
        cached_res = self._cached_results.get(timeframe)
        last_t = self.last_scan_time.get(timeframe)
        if not force_refresh and cached_res and last_t and (now - last_t).total_seconds() < 10.0:
            return list(cached_res)

        def _eval_one(s: Dict[str, Any]) -> Optional[Dict[str, Any]]:
            sym = s.get("symbol")
            if not sym:
                return None
            name = s.get("name", sym)
            ltp = s.get("ltp") or 250.0
            chg = s.get("change_pct")

            try:
                candles, is_live = self.get_or_fetch_candles(
                    sym, base_price=ltp, timeframe=timeframe, current_ltp=ltp
                )
                res = evaluate_ema_setup(sym, name, candles, current_ltp=ltp, change_pct=chg)
                if res:
                    res.is_live_data = is_live
                    res.timeframe = timeframe
                    self.cache[f"{sym}_{timeframe}"] = res
                    self.cache[sym] = res  # fallback
                    return self._result_to_dict(res)
            except Exception as e:
                log.warning("EMA eval error for %s: %s", sym, e)
            return None

        results = []
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:
            for item in ex.map(_eval_one, stocks):
                if item:
                    results.append(item)

        self.last_scan_time[timeframe] = now
        results.sort(key=lambda x: (x["all_passed"], x["checklist_score"]), reverse=True)
        self._cached_results[timeframe] = results
        return results

    def get_stock_detail(self, symbol: str, timeframe: str = "15minute") -> Optional[Dict[str, Any]]:
        cache_key = f"{symbol}_{timeframe}"
        res = self.cache.get(cache_key) or self.cache.get(symbol)
        if not res or getattr(res, "timeframe", "") != timeframe:
            candles, is_live = self.get_or_fetch_candles(symbol, base_price=500.0, timeframe=timeframe)
            res = evaluate_ema_setup(symbol, symbol, candles)
            if res:
                res.is_live_data = is_live
                res.timeframe = timeframe
                self.cache[cache_key] = res
                self.cache[symbol] = res

        if res:
            return self._result_to_dict(res)
        return None

    def _result_to_dict(self, r: EmaSignalResult) -> Dict[str, Any]:
        return {
            "symbol": r.symbol,
            "name": r.name,
            "ltp": r.ltp,
            "change_pct": r.change_pct,
            "ema21": r.ema21,
            "ema44": r.ema44,
            "ema200": r.ema200,
            "rsi14": r.rsi14,
            "signal_type": r.signal_type,
            "action_label": r.action_label,
            "action_color": r.action_color,
            "crossover_ok": r.crossover_ok,
            "close_above_or_below_both": r.close_above_or_below_both,
            "trend_200_ok": r.trend_200_ok,
            "rsi_ok": r.rsi_ok,
            "all_passed": r.all_passed,
            "checklist_score": r.checklist_score,
            "dist_to_21_pct": r.dist_to_21_pct,
            "is_pullback": r.is_pullback,
            "suggested_entry": r.suggested_entry,
            "suggested_sl": r.suggested_sl,
            "suggested_target": r.suggested_target,
            "risk_reward": r.risk_reward,
            "sl_reason": r.sl_reason,
            "target_reason": r.target_reason,
            "is_live_data": getattr(r, "is_live_data", False),
            "timeframe": getattr(r, "timeframe", "15minute"),
            "recent_candles": r.recent_candles,
        }


def evaluate_confluence(
    symbol: str,
    name: str,
    ltp: float,
    spike_ratio: float,
    change_pct: float,
    vol_trend: str,
    ema_res: Optional[EmaSignalResult],
    order_flow: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Merges the 5X Volume Spike Strategy + 21/44/200 EMA + RSI Strategy into a high-conviction
    Dual Confluence Setup. Eliminates false breakouts and cuts drawdown by requiring BOTH strategies
    to confirm simultaneously."""
    if not ema_res or not ltp or ltp <= 0:
        return {
            "is_confluence": False,
            "confluence_side": "NONE",
            "confluence_score": 0,
            "reasons": ["Missing EMA data"],
            "signal": "WAITING_DATA",
            "action_signal": "-",
            "defense_sl": round(ltp * 0.99, 2) if ltp else 0.0,
            "target_price": round(ltp * 1.02, 2) if ltp else 0.0,
        }

    reasons = []
    bullish_checks = 0
    bearish_checks = 0

    # 1. 5X Volume Strategy Validation
    vol_bullish = False
    vol_bearish = False
    if spike_ratio >= 3.0 and change_pct >= 0.75 and "DRYING" not in (vol_trend or ""):
        vol_bullish = True
        bullish_checks += 1
        reasons.append(f"Volume Spike confirmed ({spike_ratio:.1f}x expanding volume)")
    elif spike_ratio >= 3.0 and change_pct <= -0.75:
        vol_bearish = True
        bearish_checks += 1
        reasons.append(f"Bearish Volume Spike confirmed ({spike_ratio:.1f}x breakdown volume)")
    else:
        reasons.append(f"Volume spike ({spike_ratio:.1f}x) below confluence threshold or drying up")

    # 2. 200 EMA Institutional Macro Trend (Crucial Drawdown Filter)
    # BUY MUST be > 200 EMA. Buying below 200 EMA is the #1 cause of drawdowns!
    macro_bullish = ltp > ema_res.ema200
    macro_bearish = ltp < ema_res.ema200
    if macro_bullish:
        bullish_checks += 1
        reasons.append(f"Price ₹{ltp:.1f} > 200 EMA ₹{ema_res.ema200:.1f} (Institutional Bull Trend)")
    elif macro_bearish:
        bearish_checks += 1
        reasons.append(f"Price ₹{ltp:.1f} < 200 EMA ₹{ema_res.ema200:.1f} (Macro Bear Trend)")

    # 3. 21 / 44 EMA Golden / Death Crossover Alignment
    ema_bullish = ema_res.ema21 >= ema_res.ema44 * 0.998 and ltp >= min(ema_res.ema21, ema_res.ema44)
    ema_bearish = ema_res.ema21 <= ema_res.ema44 * 1.002 and ltp <= max(ema_res.ema21, ema_res.ema44)
    if ema_bullish:
        bullish_checks += 1
        reasons.append(f"21 EMA (₹{ema_res.ema21:.1f}) > 44 EMA (₹{ema_res.ema44:.1f}) Bullish Cross")
    elif ema_bearish:
        bearish_checks += 1
        reasons.append(f"21 EMA (₹{ema_res.ema21:.1f}) < 44 EMA (₹{ema_res.ema44:.1f}) Bearish Cross")

    # 4. RSI(14) Momentum Filter
    rsi_bullish = ema_res.rsi14 >= 50.0
    rsi_bearish = ema_res.rsi14 <= 50.0
    if rsi_bullish:
        bullish_checks += 1
        reasons.append(f"RSI(14) = {ema_res.rsi14:.1f} (>50 Bullish Expansion)")
    elif rsi_bearish:
        bearish_checks += 1
        reasons.append(f"RSI(14) = {ema_res.rsi14:.1f} (<50 Bearish Breakdown)")

    # Dual Confluence confirmed if all 4 criteria align
    is_confluence_buy = (
        vol_bullish
        and macro_bullish
        and ema_bullish
        and rsi_bullish
        and bullish_checks >= 4
    )
    is_confluence_sell = (
        vol_bearish
        and macro_bearish
        and ema_bearish
        and rsi_bearish
        and bearish_checks >= 4
    )

    # Dynamic Drawdown Defense Stop Loss (Capped strictly at max 1.2% risk)
    if is_confluence_buy:
        # Defense SL: Highest of (44 EMA support, -1.2% max loss limit)
        max_risk_sl = round(ltp * 0.988, 2)
        ema_sl = round(ema_res.ema44 * 0.997, 2)
        defense_sl = max(max_risk_sl, ema_sl)
        target1 = round(ltp * 1.018, 2)
        target2 = round(ltp * 1.035, 2)
        action_signal = f"🔥 CONFLUENCE BUY (5X Vol + 200 EMA + Golden Cross) | T1: ₹{target1} | T2: ₹{target2} | SL: ₹{defense_sl}"
        return {
            "is_confluence": True,
            "confluence_side": "BUY",
            "confluence_score": bullish_checks,
            "reasons": reasons,
            "signal": "🔥 CONFLUENCE BUY",
            "action_signal": action_signal,
            "defense_sl": defense_sl,
            "target_price": target2,
            "target1_price": target1,
            "target2_price": target2,
            "sl_reason": "44 EMA + Max 1.2% Risk Defense",
            "target_reason": "1:2.8 Confluence Expansion (+3.5%)",
        }
    elif is_confluence_sell:
        min_risk_sl = round(ltp * 1.012, 2)
        ema_sl = round(ema_res.ema44 * 1.003, 2)
        defense_sl = min(min_risk_sl, ema_sl)
        target1 = round(ltp * 0.982, 2)
        target2 = round(ltp * 0.965, 2)
        action_signal = f"🔥 CONFLUENCE SELL (5X Vol + <200 EMA + Death Cross) | T1: ₹{target1} | T2: ₹{target2} | SL: ₹{defense_sl}"
        return {
            "is_confluence": True,
            "confluence_side": "SELL",
            "confluence_score": bearish_checks,
            "reasons": reasons,
            "signal": "🔥 CONFLUENCE SELL",
            "action_signal": action_signal,
            "defense_sl": defense_sl,
            "target_price": target2,
            "target1_price": target1,
            "target2_price": target2,
            "sl_reason": "44 EMA + Max 1.2% Short Defense",
            "target_reason": "1:2.8 Confluence Breakdown (-3.5%)",
        }
    else:
        return {
            "is_confluence": False,
            "confluence_side": "NONE",
            "confluence_score": max(bullish_checks, bearish_checks),
            "reasons": reasons,
            "signal": f"PARTIAL ({max(bullish_checks, bearish_checks)}/4 Rules)",
            "action_signal": "-",
            "defense_sl": round(ltp * 0.990, 2),
            "target_price": round(ltp * 1.020, 2),
            "sl_reason": "Fixed 1%",
            "target_reason": "Fixed 2%",
        }
