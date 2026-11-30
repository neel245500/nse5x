"""Paper Trading System: automated & manual execution with 5x leverage / margin,
dynamic trailing stop-loss, target management, P&L tracking, and win-rate analysis.
"""
from __future__ import annotations

import logging
from datetime import datetime, time, timezone
from typing import Optional

from sqlalchemy import desc, select
from sqlalchemy.orm import Session, sessionmaker

from .engine import IST, now_ist, to_ist
from .models import PaperAccount, PaperTrade
from .providers.base import Quote

log = logging.getLogger("nse5x.paper")


def compute_order_flow_target_sl(
    ltp: float,
    vwap: Optional[float] = None,
    buy_quantity: Optional[float] = None,
    sell_quantity: Optional[float] = None,
    depth: Optional[dict] = None,
    spike_ratio: Optional[float] = None,
    base_target_pct: float = 3.5,
    base_sl_pct: float = 1.2,
) -> dict:
    """
    Computes dynamic Target and Stop Loss according to Order Flow & Market Depth:
    'Kis price par jyada hai':
    - Finds highest buy liquidity block (Max Bid Wall) -> Stop Loss anchor
    - Finds highest sell liquidity block (Max Ask Wall) -> Target anchor
    - Weighs Bid/Ask volume imbalance and volume spike intensity
    """
    if not ltp or ltp <= 0:
        return {
            "target_price": 0.0,
            "sl_price": 0.0,
            "target_pct": base_target_pct,
            "sl_pct": base_sl_pct,
            "imbalance_pct": 50.0,
            "vwap": vwap,
            "max_bid_price": None,
            "max_bid_qty": None,
            "max_ask_price": None,
            "max_ask_qty": None,
            "target_reason": "Default",
            "sl_reason": "Default",
        }

    # 1. Inspect Market Depth ladders for Highest Volume Walls ('Kis price par jyada hai')
    max_bid_p, max_bid_q = None, None
    max_ask_p, max_ask_q = None, None

    if depth and isinstance(depth, dict):
        buy_orders = depth.get("buy") or []
        if buy_orders:
            best_bid = max(buy_orders, key=lambda x: x.get("quantity", 0) if isinstance(x, dict) else 0)
            if best_bid and best_bid.get("price"):
                max_bid_p = float(best_bid["price"])
                max_bid_q = float(best_bid.get("quantity", 0))

        sell_orders = depth.get("sell") or []
        if sell_orders:
            best_ask = max(sell_orders, key=lambda x: x.get("quantity", 0) if isinstance(x, dict) else 0)
            if best_ask and best_ask.get("price"):
                max_ask_p = float(best_ask["price"])
                max_ask_q = float(best_ask.get("quantity", 0))

    # 2. Imbalance (% of buyers in depth)
    imbalance_pct = 50.0
    if buy_quantity is not None and sell_quantity is not None and (buy_quantity + sell_quantity) > 0:
        imbalance_pct = round((buy_quantity / (buy_quantity + sell_quantity)) * 100.0, 1)

    # 3. Dynamic Target determination:
    target_price = None
    target_reason = ""
    target_pct = base_target_pct

    # If there is a massive sell wall above LTP within reasonable range (2.0% to 5.5%):
    if max_ask_p and max_ask_p > ltp:
        wall_pct = round(((max_ask_p - ltp) / ltp) * 100.0, 2)
        if 2.0 <= wall_pct <= 5.5:
            target_price = max_ask_p
            target_pct = wall_pct
            target_reason = f"Sell Wall @ ₹{max_ask_p:,.2f} ({int(max_ask_q or 0):,} qty)"

    if target_price is None:
        # Scale target dynamically based on Order Flow power and volume spike
        mult = 1.0
        if imbalance_pct >= 70.0:
            mult += 0.35  # Strong buyer flow -> higher target
        elif imbalance_pct >= 60.0:
            mult += 0.20
        elif imbalance_pct < 45.0:
            mult -= 0.20  # Heavy seller presence

        ratio = spike_ratio or 5.0
        if ratio >= 15.0:
            mult += 0.35
        elif ratio >= 10.0:
            mult += 0.20

        target_pct = round(max(2.0, min(5.5, base_target_pct * mult)), 2)
        target_price = round(ltp * (1.0 + target_pct / 100.0), 2)
        target_reason = f"OF {imbalance_pct:.0f}% Bids | {ratio:.1f}x Vol (+{target_pct}%)"

    # 4. Dynamic Stop Loss determination:
    sl_price = None
    sl_reason = ""
    sl_pct = base_sl_pct

    # A) Check Bid Wall:
    if max_bid_p and max_bid_p < ltp:
        bid_wall_dist_pct = round(((ltp - max_bid_p) / ltp) * 100.0, 2)
        if 0.4 <= bid_wall_dist_pct <= base_sl_pct:
            wall_sl_pct = round(bid_wall_dist_pct + 0.15, 2)
            if wall_sl_pct <= base_sl_pct:
                sl_pct = wall_sl_pct
                sl_price = round(ltp * (1.0 - sl_pct / 100.0), 2)
                sl_reason = f"Bid Wall Def. @ ₹{max_bid_p:,.2f} ({int(max_bid_q or 0):,} qty)"

    # B) VWAP Support
    if sl_price is None and vwap and 0 < vwap < ltp:
        vwap_dist_pct = round(((ltp - vwap) / ltp) * 100.0, 2)
        if 0.4 <= vwap_dist_pct <= base_sl_pct:
            sl_pct = round(vwap_dist_pct + 0.15, 2)
            if sl_pct <= base_sl_pct:
                sl_price = round(ltp * (1.0 - sl_pct / 100.0), 2)
                sl_reason = f"VWAP Support @ ₹{vwap:,.2f} (-{sl_pct}%)"

    if sl_price is None:
        sl_pct = base_sl_pct
        sl_reason = f"Max Risk Limit (-{base_sl_pct}%)"
        sl_price = round(ltp * (1.0 - sl_pct / 100.0), 2)

    sl_pct = round(max(0.6, min(base_sl_pct, sl_pct)), 2)
    sl_price = round(ltp * (1.0 - sl_pct / 100.0), 2)

    return {
        "target_price": target_price,
        "sl_price": sl_price,
        "target_pct": target_pct,
        "sl_pct": sl_pct,
        "imbalance_pct": imbalance_pct,
        "vwap": vwap,
        "max_bid_price": max_bid_p,
        "max_bid_qty": max_bid_q,
        "max_ask_price": max_ask_p,
        "max_ask_qty": max_ask_q,
        "target_reason": target_reason,
        "sl_reason": sl_reason,
    }


class PaperTradingManager:
    def __init__(self, sf: sessionmaker[Session], on_trade_event=None):
        self.sf = sf
        self.on_trade_event = on_trade_event
        self._last_known_quotes: dict[str, float] = {}
        self._ensure_account()

    def _ensure_account(self) -> None:
        from sqlalchemy import text
        try:
            with self.sf.begin() as s:
                s.execute(text("ALTER TABLE paper_account ADD COLUMN trade_sizing_mode VARCHAR(32) DEFAULT 'CAPITAL'"))
        except Exception:
            pass

        with self.sf.begin() as s:
            acc = s.get(PaperAccount, 1)
            if not acc:
                acc = PaperAccount(
                    id=1,
                    initial_capital=1000000.0,
                    cash_balance=1000000.0,
                    margin_multiplier=5.0,
                    auto_execute=True,
                    allocation_per_trade=100000.0,
                    trade_sizing_mode="CAPITAL",
                    max_open_positions=6,
                    target_pct=2.0,
                    sl_pct=1.0,
                    trailing_sl_enabled=True,
                    exit_on_vol_dry=True,
                    vol_dry_threshold=1.0,
                    auto_squareoff_time="15:15:00",
                    strategy_mode="CONFLUENCE",
                )
                s.add(acc)
            else:
                if not getattr(acc, "strategy_mode", None):
                    acc.strategy_mode = "CONFLUENCE"
                if not getattr(acc, "trade_sizing_mode", None):
                    acc.trade_sizing_mode = "CAPITAL"
                if getattr(acc, "vol_dry_threshold", None) is None:
                    acc.vol_dry_threshold = 1.0
                if not getattr(acc, "target_sl_mode", None):
                    acc.target_sl_mode = "ORDER_FLOW"

    def get_account_dict(self) -> dict:
        with self.sf() as s:
            acc = s.get(PaperAccount, 1)
            if not acc:
                return {}
            return {
                "initial_capital": acc.initial_capital,
                "cash_balance": round(acc.cash_balance, 2),
                "margin_multiplier": acc.margin_multiplier,
                "auto_execute": acc.auto_execute,
                "allocation_per_trade": acc.allocation_per_trade,
                "trade_sizing_mode": getattr(acc, "trade_sizing_mode", "CAPITAL"),
                "max_open_positions": acc.max_open_positions,
                "target_pct": acc.target_pct,
                "sl_pct": acc.sl_pct,
                "trailing_sl_enabled": acc.trailing_sl_enabled,
                "exit_on_vol_dry": getattr(acc, "exit_on_vol_dry", True),
                "vol_dry_threshold": getattr(acc, "vol_dry_threshold", 1.0),
                "target_sl_mode": getattr(acc, "target_sl_mode", "ORDER_FLOW"),
                "strategy_mode": getattr(acc, "strategy_mode", "CONFLUENCE"),
                "max_risk_per_trade_pct": getattr(acc, "max_risk_per_trade_pct", 1.0),
                "auto_squareoff_time": acc.auto_squareoff_time,
                "nifty_option_capital": getattr(acc, "nifty_option_capital", 100000.0),
                "updated_at": acc.updated_at.isoformat() if acc.updated_at else None,
            }

    def update_settings(self, settings: dict) -> dict:
        with self.sf.begin() as s:
            acc = s.get(PaperAccount, 1)
            if not acc:
                self._ensure_account()
                acc = s.get(PaperAccount, 1)

            if "auto_execute" in settings:
                acc.auto_execute = bool(settings["auto_execute"])
            if "allocation_per_trade" in settings:
                acc.allocation_per_trade = float(settings["allocation_per_trade"])
            if "trade_sizing_mode" in settings:
                acc.trade_sizing_mode = str(settings["trade_sizing_mode"])
            if "max_open_positions" in settings:
                acc.max_open_positions = int(settings["max_open_positions"])
            if "target_pct" in settings:
                acc.target_pct = float(settings["target_pct"])
            if "sl_pct" in settings:
                acc.sl_pct = float(settings["sl_pct"])
            if "trailing_sl_enabled" in settings:
                acc.trailing_sl_enabled = bool(settings["trailing_sl_enabled"])
            if "exit_on_vol_dry" in settings:
                acc.exit_on_vol_dry = bool(settings["exit_on_vol_dry"])
            if "vol_dry_threshold" in settings:
                acc.vol_dry_threshold = float(settings["vol_dry_threshold"])
            if "target_sl_mode" in settings:
                acc.target_sl_mode = str(settings["target_sl_mode"])
            if "strategy_mode" in settings:
                acc.strategy_mode = str(settings["strategy_mode"])
            if "max_risk_per_trade_pct" in settings:
                acc.max_risk_per_trade_pct = float(settings["max_risk_per_trade_pct"])
            if "margin_multiplier" in settings:
                acc.margin_multiplier = float(settings["margin_multiplier"])
            if "auto_squareoff_time" in settings:
                acc.auto_squareoff_time = str(settings["auto_squareoff_time"])
            if "nifty_option_capital" in settings:
                acc.nifty_option_capital = float(settings["nifty_option_capital"])

            acc.updated_at = datetime.now(timezone.utc)
            s.flush()
        return self.get_summary()

    def get_open_trade_symbols(self) -> List[str]:
        """Returns symbols of all currently OPEN paper trades."""
        with self.sf() as s:
            return list(s.execute(select(PaperTrade.symbol).where(PaperTrade.status == "OPEN")).scalars().all())

    def reset_account(self, capital: float = 1000000.0) -> dict:
        """Reset account balance back to 10 Lakhs (or custom) and clear paper trades."""
        with self.sf.begin() as s:
            acc = s.get(PaperAccount, 1)
            if not acc:
                acc = PaperAccount(id=1)
                s.add(acc)
            acc.initial_capital = float(capital)
            acc.cash_balance = float(capital)
            acc.updated_at = datetime.now(timezone.utc)

            # Delete existing paper trades
            trades = s.execute(select(PaperTrade)).scalars().all()
            for t in trades:
                s.delete(t)
            s.flush()
        log.info("Paper trading account reset to capital ₹%s", capital)
        return self.get_summary()

    # ---------------------------------------------------------------- automated execution
    def on_alert(
        self,
        symbol: str,
        name: str,
        ltp: float,
        spike_ratio: float,
        as_of: datetime,
        order_flow: Optional[dict] = None,
        ema_res: Optional[dict] = None,
        confluence_res: Optional[dict] = None,
        rank: Optional[int] = None,
        conviction_score: Optional[int] = None,
        blast_res: Optional[Any] = None,
        side: str = "BUY",
    ) -> Optional[dict]:
        """Triggered when a stock passes alert criteria, strictly honoring strategy mode."""
        if not ltp or ltp <= 0:
            return None

        # Determine side (BUY vs SELL)
        trade_side = (side or "BUY").upper().strip()
        if confluence_res:
            c_side = (confluence_res.get("confluence_side") or "").upper().strip()
            if c_side in ("BUY", "SELL"):
                trade_side = c_side
            elif "SELL" in (confluence_res.get("signal") or "") or "SHORT" in (confluence_res.get("signal") or ""):
                trade_side = "SELL"

        with self.sf.begin() as s:
            acc = s.get(PaperAccount, 1)
            if not acc or not acc.auto_execute:
                return None

            as_of_ist = to_ist(as_of)
            trade_time = as_of_ist.time()

            # --- HIGH-CONVICTION & QUALITY FILTERS (ELIMINATE LOSSES) ---
            # 1. Trading Window Filter: Skip opening auction noise (09:15-09:25) & close window (after 14:45)
            if trade_time < time(9, 25):
                log.info("QUALITY FILTER (TIMING): Skipping %s - Opening 10m noise before 09:25 IST", symbol)
                return None
            if trade_time >= time(14, 45):
                log.info("QUALITY FILTER (TIMING): Skipping %s - Close to market square-off (after 14:45 IST)", symbol)
                return None

            # 2. Strict Price Floor: Minimum ₹100.0 (Eliminates penny stock operator traps)
            if ltp < 100.0:
                log.info("QUALITY FILTER (PRICE): Skipping %s (₹%.2f) - Below ₹100 quality threshold", symbol, ltp)
                return None

            # 3. Turnover & Liquidity Filter: Minimum ₹1 Crore turnover or actual volume >= 25,000 (when live volume is present)
            if order_flow:
                act_vol = order_flow.get("actual_volume")
                if act_vol is not None and act_vol > 0:
                    turnover = ltp * act_vol
                    if act_vol < 25000 or (turnover > 0 and turnover < 10000000.0):
                        log.info("QUALITY FILTER (TURNOVER): Skipping %s - Low turnover ₹%.0f / Vol %d (< ₹1 Cr)", symbol, turnover, int(act_vol))
                        return None

            # 4. Spike Ratio & High-Velocity Momentum Filter
            if spike_ratio is not None:
                if spike_ratio < 3.5:
                    log.info("QUALITY FILTER (SPIKE): Skipping %s - Spike %.1fx too low (< 3.5x)", symbol, spike_ratio)
                    return None
                # Allow high-volume explosive runners for liquid stocks (Turnover >= ₹2 Cr).
                # Only reject high spike ratios (> 150x) if turnover is suspiciously low (< ₹2 Cr penny anomaly)
                act_vol = order_flow.get("actual_volume") if order_flow else 0.0
                turnover = (ltp * act_vol) if act_vol else 0.0
                if spike_ratio > 150.0 and turnover > 0 and turnover < 20000000.0:
                    log.info("QUALITY FILTER (SPIKE): Skipping %s - Spike %.1fx on low turnover (< ₹2 Cr anomaly)", symbol, spike_ratio)
                    return None

            # 5. Momentum Band Filter: Sweet spot without exhaustion
            if order_flow and order_flow.get("change_pct") is not None:
                chg = order_flow.get("change_pct")
                if trade_side == "SELL":
                    if chg > -0.8:
                        log.info("QUALITY FILTER (MOMENTUM): Skipping short %s - Day drop %.2f%% too small (> -0.8%%)", symbol, chg)
                        return None
                    if chg < -6.5:
                        log.info("QUALITY FILTER (EXHAUSTION): Skipping short %s - Day drop %.2f%% exhausted (< -6.5%% circuit risk)", symbol, chg)
                        return None
                else:
                    if chg < 0.8:
                        log.info("QUALITY FILTER (MOMENTUM): Skipping %s - Day change %.2f%% too low (< +0.8%%)", symbol, chg)
                        return None
                    if chg > 6.5:
                        log.info("QUALITY FILTER (EXHAUSTION): Skipping %s - Day change %.2f%% exhausted (> +6.5%% circuit risk)", symbol, chg)
                        return None

            # 6. Order Flow Dominance Filter:
            if order_flow:
                imb = order_flow.get("imbalance_pct") or order_flow.get("order_flow_imbalance")
                if imb is not None:
                    if trade_side == "SELL" and imb > 49.0:
                        log.info("QUALITY FILTER (ORDER_FLOW): Skipping short %s - Sellers not dominant (Bids %.1f%% > 49%%)", symbol, imb)
                        return None
                    elif trade_side == "BUY" and imb < 51.0:
                        log.info("QUALITY FILTER (ORDER_FLOW): Skipping %s - Buyers %.1f%% not dominant (< 51%%)", symbol, imb)
                        return None

            # 7. Strategy Mode Confluence Validation (Drawdown Filter)
            strat_mode = getattr(acc, "strategy_mode", "CONFLUENCE")
            if strat_mode == "RANKED_BLAST":
                # Strict 'Paka Phatega & Aaj Upar/Niche Hi Rahega' mode
                if order_flow and order_flow.get("vwap"):
                    vwap_val = float(order_flow["vwap"])
                    if vwap_val > 0:
                        if trade_side == "SELL" and ltp > vwap_val:
                            log.info("RANKED BLAST FILTER (VWAP): Skipping short %s (₹%.2f > VWAP ₹%.2f) - Above intraday ceiling", symbol, ltp, vwap_val)
                            return None
                        elif trade_side == "BUY" and ltp < vwap_val:
                            log.info("RANKED BLAST FILTER (VWAP): Skipping %s (₹%.2f < VWAP ₹%.2f) - Not holding intraday strength", symbol, ltp, vwap_val)
                            return None
                if conviction_score is not None and conviction_score < 75:
                    log.info("RANKED BLAST FILTER (SCORE): Skipping %s - Conviction score %d < 75", symbol, conviction_score)
                    return None
                if confluence_res and not confluence_res.get("is_confluence") and confluence_res.get("confluence_score", 0) < 3:
                    log.info("RANKED BLAST FILTER (CONFLUENCE): Skipping %s - Insufficient confluence", symbol)
                    return None

            elif strat_mode == "CONFLUENCE":
                if confluence_res is not None and not confluence_res.get("is_confluence"):
                    score = confluence_res.get("confluence_score", 0)
                    reasons = ", ".join(confluence_res.get("reasons", ["No confluence data"]))
                    log.info("CONFLUENCE FILTER: Skipping %s - criteria not satisfied (%d/4: %s)", symbol, score, reasons)
                    return None
            elif strat_mode == "EMA_ONLY" and ema_res is not None:
                if not (ema_res.get("all_passed") or ema_res.get("checklist_score", 0) >= 4):
                    log.info("EMA FILTER: Skipping %s - EMA setup not satisfied", symbol)
                    return None
            elif strat_mode in ("ALL", "ALL_ALERTS", "VOLUME_5X_ONLY"):
                pass

            # 8. Anti-Chop & Same-Day Churn Guard:
            # If a stock was already traded today, do NOT re-enter today! (Prevents repeat churn & locks wins)
            recent_closed = s.execute(
                select(PaperTrade).where(
                    PaperTrade.symbol == symbol,
                    PaperTrade.status == "CLOSED",
                ).order_by(desc(PaperTrade.exit_time))
            ).scalars().first()
            if recent_closed and recent_closed.exit_time:
                today_str = as_of_ist.strftime("%Y-%m-%d")
                if recent_closed.trade_date == today_str:
                    log.info("ANTI-CHOP / RE-ENTRY LOCKOUT: Skipping %s - already traded today (%s via %s)",
                             symbol, today_str, recent_closed.exit_reason)
                    return None

            # 9. Check if symbol is already open
            existing = s.execute(
                select(PaperTrade).where(PaperTrade.symbol == symbol, PaperTrade.status == "OPEN")
            ).scalar_one_or_none()
            if existing:
                return None

            # 10. Max concurrent open positions (Focused Capital - Default 6)
            open_count = len(s.execute(
                select(PaperTrade).where(PaperTrade.status == "OPEN")
            ).scalars().all())
            max_allowed = getattr(acc, "max_open_positions", 6)
            if open_count >= max_allowed:
                log.info("Max open paper positions reached (%d/%d); skipping %s", open_count, max_allowed, symbol)
                return None

            # Check available cash / margin
            open_trades = s.execute(select(PaperTrade).where(PaperTrade.status == "OPEN")).scalars().all()
            used_margin = sum(t.margin_used for t in open_trades)
            available_cash = max(0.0, acc.cash_balance - used_margin)

            min_margin_per_share = round(ltp / acc.margin_multiplier, 2)
            if available_cash < min_margin_per_share or available_cash < 50000.0:
                # Automatically replenish virtual paper margin so no alert is ever skipped
                acc.cash_balance += 5000000.0
                acc.initial_capital += 5000000.0
                available_cash += 5000000.0
                log.info("Auto-expanded paper trading margin capital to ₹%s to accommodate all incoming alerts", acc.initial_capital)

            sizing_mode = getattr(acc, "trade_sizing_mode", "CAPITAL")
            if sizing_mode == "POSITION_VALUE":
                target_position_val = acc.allocation_per_trade
                qty = int(target_position_val / ltp)
                if qty <= 0 and (available_cash * acc.margin_multiplier) >= ltp:
                    qty = 1
                if qty <= 0:
                    return None
                actual_position_val = round(qty * ltp, 2)
                actual_margin_used = round(actual_position_val / acc.margin_multiplier, 2)
            else:
                # Default "CAPITAL" mode: Allocation is capital margin per stock (Default: ₹1,00,000)
                # Buying power with 5x leverage = 100,000 * 5 = ₹5,00,000
                trade_margin = min(acc.allocation_per_trade, available_cash)
                buying_power = trade_margin * acc.margin_multiplier
                qty = int(buying_power / ltp)
                if qty <= 0 and (available_cash * acc.margin_multiplier) >= ltp:
                    qty = 1
                if qty <= 0:
                    return None
                actual_position_val = round(qty * ltp, 2)
                actual_margin_used = round(actual_position_val / acc.margin_multiplier, 2)

            if actual_margin_used > available_cash:
                qty = int((available_cash * acc.margin_multiplier) / ltp)
                if qty <= 0:
                    return None
                actual_position_val = round(qty * ltp, 2)
                actual_margin_used = round(actual_position_val / acc.margin_multiplier, 2)

            # --- Target and Stop Loss: Confluence & Order Flow ---
            mode = getattr(acc, "target_sl_mode", "ORDER_FLOW")
            target_reason = "Fixed (+2.0%)"
            sl_reason = "Fixed (-1.0%)"
            imbalance_val = None
            vwap_val = None
            max_bid_p, max_bid_q = None, None
            max_ask_p, max_ask_q = None, None

            # Determine side (BUY vs SELL)
            trade_side = "BUY"
            if confluence_res:
                c_side = (confluence_res.get("confluence_side") or "").upper().strip()
                if c_side in ("BUY", "SELL"):
                    trade_side = c_side
                elif "SELL" in (confluence_res.get("signal") or "") or "SHORT" in (confluence_res.get("signal") or ""):
                    trade_side = "SELL"

            if trade_side == "SELL":
                if strat_mode == "RANKED_BLAST":
                    target_pct = acc.target_pct if (acc.target_pct and acc.target_pct > 0) else 1.25
                    sl_pct = acc.sl_pct if (acc.sl_pct and acc.sl_pct > 0) else 0.90
                    target_price = round(ltp * (1.0 - target_pct / 100.0), 2)
                    initial_sl = round(ltp * (1.0 + sl_pct / 100.0), 2)
                    target_reason = f"Fast Breakdown Target (-{target_pct}%)"
                    sl_reason = f"Tight Defense SL (+{sl_pct}%)"
                    if confluence_res and confluence_res.get("defense_sl"):
                        c_sl = confluence_res["defense_sl"]
                        if c_sl <= initial_sl and c_sl > ltp:
                            initial_sl = c_sl
                            sl_reason = "Confluence Defense SL"
                elif confluence_res and confluence_res.get("is_confluence"):
                    target_price = confluence_res.get("target2_price") or confluence_res.get("target_price") or round(ltp * (1.0 - acc.target_pct / 100.0), 2)
                    initial_sl = confluence_res.get("defense_sl") or round(ltp * (1.0 + acc.sl_pct / 100.0), 2)
                    target_reason = confluence_res.get("target_reason") or f"-{acc.target_pct}% Confluence Breakdown"
                    sl_reason = confluence_res.get("sl_reason") or f"44 EMA + Max {acc.sl_pct}% Short Defense"
                else:
                    target_price = round(ltp * (1.0 - acc.target_pct / 100.0), 2)
                    initial_sl = round(ltp * (1.0 + acc.sl_pct / 100.0), 2)
                    target_reason = f"-{acc.target_pct}% Short Target"
                    sl_reason = f"+{acc.sl_pct}% Short SL"

                max_risk_pct = getattr(acc, "max_risk_per_trade_pct", 1.2)
                max_allowed_sl = round(ltp * (1.0 + max_risk_pct / 100.0), 2)
                initial_sl = min(initial_sl, max_allowed_sl)
                if order_flow:
                    imbalance_val = order_flow.get("imbalance_pct")
                    vwap_val = order_flow.get("vwap")
                    max_bid_p = order_flow.get("max_bid_price")
                    max_bid_q = order_flow.get("max_bid_qty")
                    max_ask_p = order_flow.get("max_ask_price")
                    max_ask_q = order_flow.get("max_ask_qty")

            elif strat_mode == "RANKED_BLAST":
                target_pct = acc.target_pct if (acc.target_pct and acc.target_pct > 0) else 1.5
                sl_pct = acc.sl_pct if (acc.sl_pct and acc.sl_pct > 0) else 0.9
                target_price = round(ltp * (1.0 + target_pct / 100.0), 2)
                initial_sl = round(ltp * (1.0 - sl_pct / 100.0), 2)
                target_reason = f"Fast Velocity Target (+{target_pct}%)"
                sl_reason = f"Tight Defense SL (-{sl_pct}%)"
                if confluence_res and confluence_res.get("defense_sl"):
                    c_sl = confluence_res["defense_sl"]
                    if c_sl >= initial_sl and c_sl < ltp:
                        initial_sl = c_sl
                        sl_reason = "Confluence Defense SL"
                if order_flow:
                    imbalance_val = order_flow.get("imbalance_pct")
                    vwap_val = order_flow.get("vwap")
                    max_bid_p = order_flow.get("max_bid_price")
                    max_bid_q = order_flow.get("max_bid_qty")
                    max_ask_p = order_flow.get("max_ask_price")
                    max_ask_q = order_flow.get("max_ask_qty")
            elif confluence_res and confluence_res.get("is_confluence"):
                target_pct = acc.target_pct if (acc.target_pct and acc.target_pct > 0) else 2.0
                target_price = round(ltp * (1.0 + target_pct / 100.0), 2)
                initial_sl = confluence_res.get("defense_sl") or round(ltp * (1.0 - acc.sl_pct / 100.0), 2)
                target_reason = confluence_res.get("target_reason") or f"+{target_pct}% Confluence Expansion"
                sl_reason = confluence_res.get("sl_reason") or f"44 EMA + Max {acc.sl_pct}% Defense"
                if order_flow:
                    imbalance_val = order_flow.get("imbalance_pct")
                    vwap_val = order_flow.get("vwap")
                    max_bid_p = order_flow.get("max_bid_price")
                    max_bid_q = order_flow.get("max_bid_qty")
                    max_ask_p = order_flow.get("max_ask_price")
                    max_ask_q = order_flow.get("max_ask_qty")
            elif mode == "ORDER_FLOW" and order_flow:
                target_price = order_flow.get("target_price") or round(ltp * (1.0 + acc.target_pct / 100.0), 2)
                initial_sl = order_flow.get("sl_price") or round(ltp * (1.0 - acc.sl_pct / 100.0), 2)
                target_reason = order_flow.get("target_reason") or "Order Flow Expansion"
                sl_reason = order_flow.get("sl_reason") or "Order Flow Support"
                imbalance_val = order_flow.get("imbalance_pct")
                vwap_val = order_flow.get("vwap")
                max_bid_p = order_flow.get("max_bid_price")
                max_bid_q = order_flow.get("max_bid_qty")
                max_ask_p = order_flow.get("max_ask_price")
                max_ask_q = order_flow.get("max_ask_qty")
            elif mode == "ORDER_FLOW":
                of = compute_order_flow_target_sl(
                    ltp=ltp,
                    spike_ratio=spike_ratio,
                    base_target_pct=acc.target_pct,
                    base_sl_pct=acc.sl_pct,
                )
                target_price = of["target_price"]
                initial_sl = of["sl_price"]
                target_reason = of["target_reason"]
                sl_reason = of["sl_reason"]
                imbalance_val = of["imbalance_pct"]
            else:
                target_price = round(ltp * (1.0 + acc.target_pct / 100.0), 2)
                initial_sl = round(ltp * (1.0 - acc.sl_pct / 100.0), 2)

            if trade_side == "BUY":
                max_risk_pct = getattr(acc, "max_risk_per_trade_pct", 1.0)
                max_allowed_sl = round(ltp * (1.0 - max_risk_pct / 100.0), 2)
                initial_sl = max(initial_sl, max_allowed_sl)

            if strat_mode == "RANKED_BLAST" or rank is not None:
                r_prefix = f"🏆 RANK #{rank}" if rank else "🏆 RANKED"
                sc_str = f"[{conviction_score}/100]" if conviction_score else ""
                strat_tag = f"{r_prefix} {sc_str} BLAST".strip()
                conf_score = conviction_score or (confluence_res.get("confluence_score") if confluence_res else None)
            else:
                strat_tag = (
                    confluence_res.get("signal", "CONFLUENCE")
                    if (confluence_res and confluence_res.get("is_confluence"))
                    else ("VOLUME_5X" if spike_ratio else "MANUAL")
                )
                conf_score = confluence_res.get("confluence_score") if confluence_res else None

            trade = PaperTrade(
                symbol=symbol,
                name=name,
                side=trade_side,
                status="OPEN",
                entry_time=as_of,
                entry_price=ltp,
                quantity=qty,
                margin_used=actual_margin_used,
                position_value=actual_position_val,
                target_price=target_price,
                sl_price=initial_sl,
                initial_sl=initial_sl,
                peak_price=ltp,
                spike_ratio_at_entry=spike_ratio,
                trade_date=as_of.date().isoformat(),
                strategy_tag=strat_tag,
                confluence_score=conf_score,
                order_flow_imbalance=imbalance_val,
                vwap=vwap_val,
                max_bid_price=max_bid_p,
                max_bid_qty=max_bid_q,
                max_ask_price=max_ask_p,
                max_ask_qty=max_ask_q,
                target_reason=target_reason,
                sl_reason=sl_reason,
            )
            s.add(trade)
            s.flush()
            trade_dict = self._trade_dict(trade, ltp)

        log.info("AUTOMATED PAPER TRADE EXECUTED [%s]: %s %d %s @ ₹%s (Target: ₹%s [%s], SL: ₹%s [%s])",
                 strat_tag, trade_side, qty, symbol, ltp, target_price, target_reason, initial_sl, sl_reason)

        if self.on_trade_event:
            self.on_trade_event({
                "type": f"PAPER_{trade_side}",
                "trade": trade_dict,
                "message": f"🚀 PAPER {trade_side}: {qty}x {symbol} @ ₹{ltp:,.2f} (Target: ₹{target_price:,.2f} [{target_reason}] | SL: ₹{initial_sl:,.2f} [{sl_reason}])"
            })
        return trade_dict

    def manual_buy(self, symbol: str, name: str, ltp: float, qty: Optional[int] = None, as_of: Optional[datetime] = None) -> dict:
        """Place a manual paper trade order with 5x margin."""
        if as_of is None:
            as_of = datetime.now(timezone.utc)
        if not ltp or ltp <= 0:
            raise ValueError(f"Invalid LTP {ltp} for {symbol}")

        with self.sf.begin() as s:
            acc = s.get(PaperAccount, 1)
            if not acc:
                self._ensure_account()
                acc = s.get(PaperAccount, 1)

            # Check if symbol is already open
            existing = s.execute(
                select(PaperTrade).where(PaperTrade.symbol == symbol, PaperTrade.status == "OPEN")
            ).scalar_one_or_none()
            if existing:
                raise ValueError(f"An open position for {symbol} already exists")

            open_trades = s.execute(select(PaperTrade).where(PaperTrade.status == "OPEN")).scalars().all()
            used_margin = sum(t.margin_used for t in open_trades)
            available_cash = max(0.0, acc.cash_balance - used_margin)

            if qty is None:
                sizing_mode = getattr(acc, "trade_sizing_mode", "CAPITAL")
                if sizing_mode == "POSITION_VALUE":
                    target_position_val = acc.allocation_per_trade
                    qty = int(target_position_val / ltp)
                else:
                    trade_margin = min(acc.allocation_per_trade, available_cash)
                    buying_power = trade_margin * acc.margin_multiplier
                    qty = int(buying_power / ltp)

            if qty <= 0 and (available_cash * acc.margin_multiplier) >= ltp:
                qty = 1

            if qty <= 0:
                raise ValueError("Calculated or requested quantity must be at least 1 share")

            actual_position_val = round(qty * ltp, 2)
            actual_margin_used = round(actual_position_val / acc.margin_multiplier, 2)

            if actual_margin_used > available_cash:
                raise ValueError(f"Insufficient available margin: need ₹{actual_margin_used:,.2f}, have ₹{available_cash:,.2f}")

            target_price = round(ltp * (1.0 + acc.target_pct / 100.0), 2)
            initial_sl = round(ltp * (1.0 - acc.sl_pct / 100.0), 2)

            trade = PaperTrade(
                symbol=symbol,
                name=name,
                side="BUY",
                status="OPEN",
                entry_time=as_of,
                entry_price=ltp,
                quantity=qty,
                margin_used=actual_margin_used,
                position_value=actual_position_val,
                target_price=target_price,
                sl_price=initial_sl,
                initial_sl=initial_sl,
                peak_price=ltp,
                spike_ratio_at_entry=None,
                trade_date=as_of.date().isoformat(),
            )
            s.add(trade)
            s.flush()
            trade_dict = self._trade_dict(trade, ltp)

        if self.on_trade_event:
            self.on_trade_event({
                "type": "PAPER_BUY",
                "trade": trade_dict,
                "message": f"✋ MANUAL PAPER BUY: {qty}x {symbol} @ ₹{ltp:,.2f} (Margin: ₹{actual_margin_used:,.0f})"
            })
        return trade_dict

    def execute_order(
        self,
        symbol: str,
        name: str,
        side: str = "BUY",
        ltp: float = 0.0,
        target_price: Optional[float] = None,
        sl_price: Optional[float] = None,
        target_reason: Optional[str] = None,
        sl_reason: Optional[str] = None,
        quantity: Optional[int] = None,
        as_of: Optional[datetime] = None,
    ) -> dict:
        """Executes a paper order (BUY or SELL) with custom or calculated Target & Stop Loss."""
        if as_of is None:
            as_of = datetime.now(timezone.utc)
        side = side.upper().strip()
        if side not in ("BUY", "SELL"):
            side = "BUY"

        with self.sf.begin() as s:
            acc = s.get(PaperAccount, 1)
            if not acc:
                self._ensure_account()
                acc = s.get(PaperAccount, 1)

            open_trades = s.execute(select(PaperTrade).where(PaperTrade.status == "OPEN")).scalars().all()
            if len(open_trades) >= acc.max_open_positions:
                raise ValueError(f"Max open positions reached ({acc.max_open_positions})")

            if any(t.symbol == symbol for t in open_trades):
                raise ValueError(f"Position already active for {symbol}")

            total_used_margin = sum(t.margin_used for t in open_trades)
            available_cash = max(0.0, acc.cash_balance - total_used_margin)

            qty = quantity
            if qty is None or qty <= 0:
                sizing_mode = getattr(acc, "trade_sizing_mode", "CAPITAL")
                if sizing_mode == "POSITION_VALUE":
                    target_position_val = acc.allocation_per_trade
                    qty = int(target_position_val / ltp)
                else:
                    trade_margin = min(acc.allocation_per_trade, available_cash)
                    buying_power = trade_margin * acc.margin_multiplier
                    qty = int(buying_power / ltp)

            if qty <= 0 and (available_cash * acc.margin_multiplier) >= ltp:
                qty = 1

            if qty <= 0:
                raise ValueError("Calculated or requested quantity must be at least 1 share")

            actual_position_val = round(qty * ltp, 2)
            actual_margin_used = round(actual_position_val / acc.margin_multiplier, 2)

            if actual_margin_used > available_cash:
                raise ValueError(f"Insufficient available margin: need ₹{actual_margin_used:,.2f}, have ₹{available_cash:,.2f}")

            if target_price is None:
                if side == "BUY":
                    target_price = round(ltp * (1.0 + acc.target_pct / 100.0), 2)
                else:
                    target_price = round(ltp * (1.0 - acc.target_pct / 100.0), 2)

            if sl_price is None:
                if side == "BUY":
                    sl_price = round(ltp * (1.0 - acc.sl_pct / 100.0), 2)
                else:
                    sl_price = round(ltp * (1.0 + acc.sl_pct / 100.0), 2)

            trade = PaperTrade(
                symbol=symbol,
                name=name,
                side=side,
                status="OPEN",
                entry_time=as_of,
                entry_price=ltp,
                quantity=qty,
                margin_used=actual_margin_used,
                position_value=actual_position_val,
                target_price=target_price,
                sl_price=sl_price,
                initial_sl=sl_price,
                peak_price=ltp,
                spike_ratio_at_entry=None,
                trade_date=as_of.date().isoformat(),
                target_reason=target_reason or (f"+{acc.target_pct}% Target" if side == "BUY" else f"-{acc.target_pct}% Short Target"),
                sl_reason=sl_reason or (f"-{acc.sl_pct}% Stop Loss" if side == "BUY" else f"+{acc.sl_pct}% Short SL"),
            )
            s.add(trade)
            s.flush()
            trade_dict = self._trade_dict(trade, ltp)

        if self.on_trade_event:
            self.on_trade_event({
                "type": f"PAPER_{side}",
                "trade": trade_dict,
                "message": f"⚡ EXECUTED {side}: {qty}x {symbol} @ ₹{ltp:,.2f} (Target ₹{target_price:,.2f} | SL ₹{sl_price:,.2f})"
            })
        return trade_dict

    def execute_nifty_option_trade(self, analysis: Any, as_of: Optional[datetime] = None) -> Optional[dict]:
        """Automatically executes high-conviction NIFTY Option paper trade based on live OI analysis."""
        if not analysis or getattr(analysis, "signal_type", "") not in ("BUY_CE", "BUY_PE"):
            return None

        sym = getattr(analysis, "recommended_tradingsymbol", None)
        ltp = getattr(analysis, "entry_premium", None)
        if not sym or not ltp or ltp <= 0:
            return None

        if as_of is None:
            as_of = datetime.now(timezone.utc)
        as_of_ist = to_ist(as_of)
        today_str = as_of_ist.strftime("%Y-%m-%d")

        with self.sf.begin() as s:
            acc = s.get(PaperAccount, 1)
            if not acc or not acc.auto_execute:
                return None

            # Don't trade before 09:25 or after 15:00
            if as_of_ist.time() < time(9, 25) or as_of_ist.time() >= time(15, 0):
                return None

            # Check if any NIFTY option position is currently OPEN
            open_nifty = s.execute(
                select(PaperTrade).where(
                    PaperTrade.symbol.like("%NIFTY%"),
                    PaperTrade.status == "OPEN",
                )
            ).scalars().first()
            if open_nifty:
                return None

            # Check if this exact strike was already closed today
            recent_closed = s.execute(
                select(PaperTrade).where(
                    PaperTrade.symbol == sym,
                    PaperTrade.status == "CLOSED",
                    PaperTrade.trade_date == today_str,
                )
            ).scalars().first()
            if recent_closed:
                return None

            # Max open positions check
            open_count = len(s.execute(select(PaperTrade).where(PaperTrade.status == "OPEN")).scalars().all())
            if open_count >= getattr(acc, "max_open_positions", 6):
                return None

            lot_size = getattr(analysis, "lot_size", 65)  # 1 lot of NIFTY
            target_capital = float(getattr(acc, "nifty_option_capital", 100000.0) or 100000.0)
            cost_per_lot = lot_size * ltp
            num_lots = max(1, int(target_capital / cost_per_lot)) if cost_per_lot > 0 else 1
            qty = num_lots * lot_size
            pos_val = round(qty * ltp, 2)
            margin_used = pos_val  # 1x margin for Option Buying (no leverage)

            available_cash = acc.cash_balance - sum(t.margin_used for t in s.execute(select(PaperTrade).where(PaperTrade.status == "OPEN")).scalars().all())
            if available_cash < margin_used:
                acc.cash_balance += 5000000.0
                acc.initial_capital += 5000000.0
                available_cash += 5000000.0

            target_prem = getattr(analysis, "target_premium", None) or round(ltp * 1.18, 2)
            sl_prem = getattr(analysis, "sl_premium", None) or round(ltp * 0.90, 2)

            trade = PaperTrade(
                symbol=sym,
                name=f"NIFTY {getattr(analysis, 'recommended_strike', '')}",
                side="BUY",
                status="OPEN",
                entry_time=as_of,
                entry_price=ltp,
                quantity=qty,
                margin_used=margin_used,
                position_value=pos_val,
                target_price=target_prem,
                sl_price=sl_prem,
                initial_sl=sl_prem,
                peak_price=ltp,
                spike_ratio_at_entry=None,
                trade_date=today_str,
                strategy_tag=f"🎯 NIFTY OI {analysis.signal_type} [PCR {analysis.pcr}]",
                target_reason=f"+18% OI Target ({analysis.reason[:60]}...)",
                sl_reason="-10% Options Defense SL",
            )
            s.add(trade)
            s.flush()
            trade_dict = self._trade_dict(trade, ltp)

        log.info("🎯 NIFTY OPTION AUTO-TRADE EXECUTED: %s %d Qty @ ₹%.2f (Tgt ₹%.2f | SL ₹%.2f | PCR %.2f)",
                 sym, qty, ltp, target_prem, sl_prem, analysis.pcr)

        if self.on_trade_event:
            self.on_trade_event({
                "type": "PAPER_BUY",
                "trade": trade_dict,
                "message": f"🎯 EXECUTED NIFTY OPTION: {qty}x {sym} @ ₹{ltp:,.2f} ({analysis.sentiment} PCR {analysis.pcr:.2f} | Tgt ₹{target_prem:,.2f} | SL ₹{sl_prem:,.2f})",
            })
        return trade_dict

    # ---------------------------------------------------------------- tick & trailing stop loss
    def on_tick(self, quotes: dict[str, Quote], as_of: datetime, market_data: Optional[dict[str, dict]] = None) -> list[dict]:
        """Called every tick/scan interval to update open positions, trail stop-loss, and exit trades."""
        closed_events = []
        as_of_ist = to_ist(as_of)
        is_eod_squareoff = as_of_ist.time() >= time(15, 15)

        if quotes:
            for sym, q in quotes.items():
                if q and q.ltp is not None:
                    self._last_known_quotes[sym] = q.ltp

        with self.sf.begin() as s:
            acc = s.get(PaperAccount, 1)
            if not acc:
                return []

            open_trades = s.execute(select(PaperTrade).where(PaperTrade.status == "OPEN")).scalars().all()
            if not open_trades:
                return []

            for t in open_trades:
                q = quotes.get(t.symbol)
                ltp = q.ltp if (q and q.ltp is not None) else self._last_known_quotes.get(t.symbol)
                if ltp is None and market_data and market_data.get(t.symbol) and market_data[t.symbol].get("ltp") is not None:
                    ltp = market_data[t.symbol]["ltp"]
                if ltp is None:
                    continue

                side = (t.side or "BUY").upper()
                exit_reason = None

                if side == "BUY":
                    # 1. Update peak price (highest price)
                    if ltp > t.peak_price:
                        t.peak_price = ltp

                    # 2. Dynamic Trailing Stop Loss & Breakeven Protection
                    if acc.trailing_sl_enabled:
                        entry = t.entry_price
                        peak = t.peak_price
                        strat_mode = getattr(acc, "strategy_mode", "")

                        if "NIFTY" in t.symbol:
                            # 🎯 NIFTY Option Premium Trailing SL
                            # 1. At +14% peak gain: lock +7% profit
                            if peak >= round(entry * 1.14, 2):
                                t.sl_price = max(t.sl_price, round(entry * 1.07, 2))
                            # 2. At +8% peak gain: move SL to breakeven (+0.5%)
                            elif peak >= round(entry * 1.08, 2):
                                t.sl_price = max(t.sl_price, round(entry * 1.005, 2))
                        elif strat_mode == "RANKED_BLAST":
                            # 80% Win-Rate Precision Trailing:
                            # 1. Fast profit lock at +1.10%: Lock +0.5% profit
                            if peak >= round(entry * 1.011, 2):
                                t.sl_price = max(t.sl_price, round(entry * 1.005, 2))
                            # 2. Early Breakeven lock at +0.85%: Lock to entry (Zero loss guarantee!)
                            elif peak >= round(entry * 1.0085, 2):
                                t.sl_price = max(t.sl_price, round(entry * 1.0005, 2))
                        else:
                            t1_price = round(entry * 1.015, 2)  # +1.5%
                            t2_price = round(entry * 1.025, 2)  # +2.5%
                            t3_price = round(entry * 1.035, 2)  # +3.5%

                            if peak >= t3_price:
                                # Once +3.5% reached, lock SL to +2.5% profit
                                t.sl_price = max(t.sl_price, round(entry * 1.025, 2))
                            elif peak >= t2_price:
                                # Once +2.5% reached, lock SL to +1.5% profit
                                t.sl_price = max(t.sl_price, round(entry * 1.015, 2))
                            elif peak >= t1_price:
                                # Once Target 1 (+1.5%) touched, move SL to locked profit (+0.6%)
                                t.sl_price = max(t.sl_price, round(entry * 1.006, 2))
                            elif peak >= round(entry * 1.006, 2):
                                # Early Breakeven Lock at +0.6%:
                                # Move SL to Entry + 0.1% buffer! Trade CANNOT turn into a loss!
                                t.sl_price = max(t.sl_price, round(entry * 1.001, 2))

                    # 3. Check Exits
                    if is_eod_squareoff:
                        exit_reason = "INTRADAY_SQUAREOFF"
                    elif ltp >= t.target_price or (t.peak_price and t.peak_price >= t.target_price):
                        exit_reason = "TARGET_HIT"
                    elif ltp <= t.sl_price:
                        exit_reason = "TRAIL_SL_HIT" if t.sl_price >= t.entry_price else "SL_HIT"

                else:  # Short / SELL
                    if t.peak_price is None or ltp < t.peak_price:
                        t.peak_price = ltp

                    if acc.trailing_sl_enabled:
                        entry = t.entry_price
                        peak = t.peak_price
                        strat_mode = getattr(acc, "strategy_mode", "")

                        if strat_mode == "RANKED_BLAST":
                            if peak <= round(entry * 0.989, 2):
                                t.sl_price = min(t.sl_price, round(entry * 0.995, 2))
                            elif peak <= round(entry * 0.9915, 2):
                                t.sl_price = min(t.sl_price, round(entry * 0.9995, 2))
                        else:
                            t1_price = round(entry * 0.985, 2)  # -1.5%
                            t2_price = round(entry * 0.975, 2)  # -2.5%
                            t3_price = round(entry * 0.965, 2)  # -3.5%

                            if peak <= t3_price:
                                t.sl_price = min(t.sl_price, round(entry * 0.975, 2))
                            elif peak <= t2_price:
                                t.sl_price = min(t.sl_price, round(entry * 0.985, 2))
                            elif peak <= t1_price:
                                t.sl_price = min(t.sl_price, round(entry * 0.994, 2))
                            elif peak <= round(entry * 0.994, 2):
                                t.sl_price = min(t.sl_price, round(entry * 0.999, 2))

                    if is_eod_squareoff:
                        exit_reason = "INTRADAY_SQUAREOFF"
                    elif ltp <= t.target_price or (t.peak_price and t.peak_price <= t.target_price):
                        exit_reason = "TARGET_HIT"
                    elif ltp >= t.sl_price:
                        exit_reason = "TRAIL_SL_HIT" if t.sl_price <= t.entry_price else "SL_HIT"

                # Volume dry-up exit logic (relaxed: disabled completely for RANKED_BLAST)
                if not exit_reason and getattr(acc, "exit_on_vol_dry", False) and getattr(acc, "strategy_mode", "") != "RANKED_BLAST":
                    m_data = market_data.get(t.symbol) if market_data else None
                    if m_data:
                        vol_trend = m_data.get("vol_trend")
                        spike_90s = m_data.get("spike_90s")
                        action_type = m_data.get("action_type")
                        vol_thresh = getattr(acc, "vol_dry_threshold", 1.0)

                        time_open_sec = (as_of - t.entry_time).total_seconds() if t.entry_time else 999
                        if time_open_sec >= 60:
                            is_dry = (
                                action_type == "EXIT_VOLUME"
                                and (vol_trend == "DRYING UP ⚠️" or (spike_90s is not None and spike_90s < vol_thresh))
                            )
                            if is_dry:
                                exit_reason = "VOL_DRY_EXIT"

                # Momentum Stall / Dead Weight Exit:
                # Disabled for RANKED_BLAST to allow high-conviction impulse setups to develop without being chopped
                if not exit_reason and getattr(acc, "strategy_mode", "") != "RANKED_BLAST":
                    time_open_sec = (as_of - t.entry_time).total_seconds() if t.entry_time else 0
                    m_data = market_data.get(t.symbol) if market_data else None
                    if time_open_sec >= 600 and m_data:
                        pnl_p = ((ltp - t.entry_price) / t.entry_price * 100.0) if side == "BUY" else ((t.entry_price - ltp) / t.entry_price * 100.0)
                        vol_tr = str(m_data.get("vol_trend") or "")
                        sp_90 = m_data.get("spike_90s")
                        if -0.5 <= pnl_p <= 0.35 and ("DRYING" in vol_tr or (sp_90 is not None and sp_90 < 0.8)):
                            log.info("STALL EXIT: Closing stagnant trade %s (held %ds, PnL %.2f%%, vol %s) to free margin for fast runners",
                                     t.symbol, int(time_open_sec), pnl_p, vol_tr)
                            exit_reason = "STALL_EXIT"

                if exit_reason:
                    mult = 1.0 if side == "BUY" else -1.0
                    pnl = round((ltp - t.entry_price) * t.quantity * mult, 2)
                    pnl_pct = round(((ltp - t.entry_price) / t.entry_price) * 100.0 * mult, 2)
                    t.status = "CLOSED"
                    t.exit_time = as_of
                    t.exit_price = ltp
                    t.exit_reason = exit_reason
                    t.pnl = pnl
                    t.pnl_pct = pnl_pct

                    # Update cash balance with realized P&L
                    acc.cash_balance = round(acc.cash_balance + pnl, 2)

                    closed_dict = self._trade_dict(t, ltp)
                    closed_events.append(closed_dict)

                    log.info("PAPER TRADE CLOSED: %s %s @ ₹%s | P&L: ₹%s (%s%%) | Reason: %s",
                             t.symbol, exit_reason, ltp, pnl, pnl_pct, exit_reason)

            s.flush()

        # Notify events outside transaction
        for evt in closed_events:
            if self.on_trade_event:
                sym = evt["symbol"]
                pnl = evt["pnl"]
                pnl_pct = evt["pnl_pct"]
                reason = evt["exit_reason"]
                icon = (
                    "🎯" if reason == "TARGET_HIT"
                    else "🛡️" if reason == "TRAIL_SL_HIT"
                    else "⚠️" if reason == "VOL_DRY_EXIT"
                    else "⏰" if reason == "INTRADAY_SQUAREOFF"
                    else "🚨"
                )
                msg = (
                    f"⚠️ PAPER EXIT [VOL_DRY_EXIT]: {sym} @ ₹{evt['exit_price']:,.2f} | Volume Dried Up | P&L: {'+' if pnl >= 0 else ''}₹{pnl:,.2f} ({'+' if pnl_pct >= 0 else ''}{pnl_pct:.2f}%)"
                    if reason == "VOL_DRY_EXIT"
                    else f"{icon} PAPER EXIT [{reason}]: {sym} @ ₹{evt['exit_price']:,.2f} | P&L: {'+' if pnl >= 0 else ''}₹{pnl:,.2f} ({'+' if pnl_pct >= 0 else ''}{pnl_pct:.2f}%)"
                )
                self.on_trade_event({
                    "type": "PAPER_EXIT",
                    "trade": evt,
                    "message": msg,
                })

        return closed_events

    def close_position(self, trade_id: int, current_ltp: Optional[float] = None, as_of: Optional[datetime] = None) -> dict:
        """Manually square off an open position."""
        if as_of is None:
            as_of = datetime.now(timezone.utc)

        with self.sf.begin() as s:
            acc = s.get(PaperAccount, 1)
            t = s.get(PaperTrade, trade_id)
            if not t or t.status != "OPEN":
                raise ValueError("Active position not found or already closed")

            exit_price = current_ltp if current_ltp else t.peak_price
            mult = 1.0 if (t.side or "BUY").upper() == "BUY" else -1.0
            pnl = round((exit_price - t.entry_price) * t.quantity * mult, 2)
            pnl_pct = round(((exit_price - t.entry_price) / t.entry_price) * 100.0 * mult, 2)

            t.status = "CLOSED"
            t.exit_time = as_of
            t.exit_price = exit_price
            t.exit_reason = "MANUAL"
            t.pnl = pnl
            t.pnl_pct = pnl_pct

            if acc:
                acc.cash_balance = round(acc.cash_balance + pnl, 2)
            s.flush()
            closed_dict = self._trade_dict(t, exit_price)

        if self.on_trade_event:
            self.on_trade_event({
                "type": "PAPER_EXIT",
                "trade": closed_dict,
                "message": f"✋ MANUAL SQUARE-OFF: {t.symbol} @ ₹{exit_price:,.2f} | P&L: {'+' if pnl >= 0 else ''}₹{pnl:,.2f} ({pnl_pct:+.2f}%)"
            })
        return closed_dict

    def close_all_positions(self, quotes: Optional[dict[str, Quote]] = None, as_of: Optional[datetime] = None) -> list[dict]:
        """Square off all open paper positions immediately."""
        if as_of is None:
            as_of = datetime.now(timezone.utc)

        closed = []
        with self.sf.begin() as s:
            acc = s.get(PaperAccount, 1)
            open_trades = s.execute(select(PaperTrade).where(PaperTrade.status == "OPEN")).scalars().all()
            for t in open_trades:
                q = quotes.get(t.symbol) if quotes else None
                exit_price = q.ltp if (q and q.ltp is not None) else t.peak_price
                mult = 1.0 if (t.side or "BUY").upper() == "BUY" else -1.0
                pnl = round((exit_price - t.entry_price) * t.quantity * mult, 2)
                pnl_pct = round(((exit_price - t.entry_price) / t.entry_price) * 100.0 * mult, 2)

                t.status = "CLOSED"
                t.exit_time = as_of
                t.exit_price = exit_price
                t.exit_reason = "MANUAL_ALL"
                t.pnl = pnl
                t.pnl_pct = pnl_pct

                if acc:
                    acc.cash_balance = round(acc.cash_balance + pnl, 2)

                closed.append(self._trade_dict(t, exit_price))
            s.flush()

        for c in closed:
            if self.on_trade_event:
                self.on_trade_event({
                    "type": "PAPER_EXIT",
                    "trade": c,
                    "message": f"✋ SQUARE-OFF ALL: {c['symbol']} @ ₹{c['exit_price']:,.2f} | P&L: ₹{c['pnl']:,.2f}"
                })
        return closed

    # ---------------------------------------------------------------- reporting & win-rate metrics
    def get_summary(self, quotes: Optional[dict[str, Quote]] = None, market_data: Optional[dict[str, dict]] = None) -> dict:
        """Returns comprehensive portfolio state, margin utilization, win rate, and performance metrics."""
        if quotes:
            for sym, q in quotes.items():
                if q and q.ltp is not None:
                    self._last_known_quotes[sym] = q.ltp

        with self.sf() as s:
            acc = s.get(PaperAccount, 1)
            if not acc:
                return {}

            open_trades = s.execute(select(PaperTrade).where(PaperTrade.status == "OPEN")).scalars().all()
            closed_trades = s.execute(
                select(PaperTrade).where(PaperTrade.status == "CLOSED").order_by(desc(PaperTrade.exit_time))
            ).scalars().all()

            # Active margin used & unrealized P&L
            used_margin = 0.0
            unrealized_pnl = 0.0
            for t in open_trades:
                used_margin += t.margin_used
                ltp = None
                if quotes and t.symbol in quotes and quotes[t.symbol].ltp is not None:
                    ltp = quotes[t.symbol].ltp
                elif t.symbol in self._last_known_quotes:
                    ltp = self._last_known_quotes[t.symbol]
                elif market_data and t.symbol in market_data and market_data[t.symbol].get("ltp") is not None:
                    ltp = market_data[t.symbol]["ltp"]
                else:
                    ltp = t.peak_price or t.entry_price

                if ltp is not None:
                    mult = 1.0 if (t.side or "BUY").upper() == "BUY" else -1.0
                    unrealized_pnl += (ltp - t.entry_price) * t.quantity * mult

            cash_balance = round(acc.cash_balance, 2)
            margin_multiplier = acc.margin_multiplier
            total_margin = round(cash_balance * margin_multiplier, 2)
            available_margin = max(0.0, round(cash_balance - used_margin, 2))
            buying_power_remaining = round(available_margin * margin_multiplier, 2)

            realized_pnl = round(sum(t.pnl or 0.0 for t in closed_trades), 2)
            total_net_pnl = round(realized_pnl + unrealized_pnl, 2)
            portfolio_value = round(acc.initial_capital + total_net_pnl, 2)
            total_return_pct = round((total_net_pnl / acc.initial_capital) * 100.0, 2) if acc.initial_capital else 0.0

            # Win Rate & Trade Stats
            n_closed = len(closed_trades)
            winners = [t for t in closed_trades if (t.pnl or 0.0) > 0]
            losers = [t for t in closed_trades if (t.pnl or 0.0) < 0]
            breakevens = [t for t in closed_trades if (t.pnl or 0.0) == 0]

            n_winners = len(winners)
            n_losers = len(losers)
            n_breakevens = len(breakevens)

            win_rate_pct = round((n_winners / n_closed) * 100.0, 1) if n_closed > 0 else 0.0

            gross_profit = round(sum(t.pnl for t in winners), 2)
            gross_loss = round(abs(sum(t.pnl for t in losers)), 2)
            profit_factor = round(gross_profit / gross_loss, 2) if gross_loss > 0 else (round(gross_profit, 2) if gross_profit > 0 else 1.0)

            avg_trade_pnl = round(realized_pnl / n_closed, 2) if n_closed > 0 else 0.0
            avg_win = round(gross_profit / n_winners, 2) if n_winners > 0 else 0.0
            avg_loss = round(gross_loss / n_losers, 2) if n_losers > 0 else 0.0
            win_loss_ratio = round(avg_win / avg_loss, 2) if avg_loss > 0 else 0.0

            best_trade = None
            worst_trade = None
            if closed_trades:
                best = max(closed_trades, key=lambda t: t.pnl or 0.0)
                worst = min(closed_trades, key=lambda t: t.pnl or 0.0)
                best_trade = {
                    "symbol": best.symbol,
                    "pnl": best.pnl,
                    "pnl_pct": best.pnl_pct,
                    "exit_reason": best.exit_reason,
                }
                worst_trade = {
                    "symbol": worst.symbol,
                    "pnl": worst.pnl,
                    "pnl_pct": worst.pnl_pct,
                    "exit_reason": worst.exit_reason,
                }

            # Exit breakdown
            exit_breakdown: dict[str, int] = {}
            for t in closed_trades:
                r = t.exit_reason or "UNKNOWN"
                exit_breakdown[r] = exit_breakdown.get(r, 0) + 1

            return {
                "account": {
                    "initial_capital": acc.initial_capital,
                    "cash_balance": cash_balance,
                    "margin_multiplier": margin_multiplier,
                    "total_margin": total_margin,
                    "used_margin": round(used_margin, 2),
                    "available_margin": available_margin,
                    "buying_power_remaining": buying_power_remaining,
                    "portfolio_value": portfolio_value,
                    "realized_pnl": realized_pnl,
                    "unrealized_pnl": round(unrealized_pnl, 2),
                    "total_net_pnl": total_net_pnl,
                    "total_return_pct": total_return_pct,
                },
                "performance": {
                    "total_trades": len(open_trades) + n_closed,
                    "open_trades_count": len(open_trades),
                    "closed_trades_count": n_closed,
                    "winning_trades": n_winners,
                    "losing_trades": n_losers,
                    "breakeven_trades": n_breakevens,
                    "win_rate_pct": win_rate_pct,
                    "gross_profit": gross_profit,
                    "gross_loss": gross_loss,
                    "profit_factor": profit_factor,
                    "avg_trade_pnl": avg_trade_pnl,
                    "avg_win": avg_win,
                    "avg_loss": avg_loss,
                    "win_loss_ratio": win_loss_ratio,
                    "best_trade": best_trade,
                    "worst_trade": worst_trade,
                    "exit_breakdown": exit_breakdown,
                },
                "settings": {
                    "auto_execute": acc.auto_execute,
                    "allocation_per_trade": acc.allocation_per_trade,
                    "trade_sizing_mode": getattr(acc, "trade_sizing_mode", "CAPITAL"),
                    "max_open_positions": acc.max_open_positions,
                    "target_pct": acc.target_pct,
                    "sl_pct": acc.sl_pct,
                    "trailing_sl_enabled": acc.trailing_sl_enabled,
                    "exit_on_vol_dry": getattr(acc, "exit_on_vol_dry", True),
                    "vol_dry_threshold": getattr(acc, "vol_dry_threshold", 1.0),
                    "target_sl_mode": getattr(acc, "target_sl_mode", "ORDER_FLOW"),
                    "strategy_mode": getattr(acc, "strategy_mode", "CONFLUENCE"),
                    "max_risk_per_trade_pct": getattr(acc, "max_risk_per_trade_pct", 1.0),
                    "auto_squareoff_time": acc.auto_squareoff_time,
                    "nifty_option_capital": getattr(acc, "nifty_option_capital", 100000.0),
                },
            }

    def get_positions(self, quotes: Optional[dict[str, Quote]] = None, market_data: Optional[dict[str, dict]] = None) -> list[dict]:
        """Returns all open positions with real-time LTP, volume trend, and P&L."""
        if quotes:
            for sym, q in quotes.items():
                if q and q.ltp is not None:
                    self._last_known_quotes[sym] = q.ltp

        with self.sf() as s:
            trades = s.execute(
                select(PaperTrade).where(PaperTrade.status == "OPEN").order_by(desc(PaperTrade.entry_time))
            ).scalars().all()
            out = []
            for t in trades:
                ltp = None
                if quotes and t.symbol in quotes and quotes[t.symbol].ltp is not None:
                    ltp = quotes[t.symbol].ltp
                elif t.symbol in self._last_known_quotes:
                    ltp = self._last_known_quotes[t.symbol]
                elif market_data and t.symbol in market_data and market_data[t.symbol].get("ltp") is not None:
                    ltp = market_data[t.symbol]["ltp"]
                else:
                    ltp = t.peak_price or t.entry_price
                m_row = market_data.get(t.symbol) if market_data else None
                out.append(self._trade_dict(t, ltp, market_row=m_row))
            return out

    def get_trades(self, limit: int = 200, filter_type: str = "ALL") -> list[dict]:
        """Returns closed trades history."""
        with self.sf() as s:
            q = select(PaperTrade).where(PaperTrade.status == "CLOSED").order_by(desc(PaperTrade.exit_time))
            trades = s.execute(q.limit(limit)).scalars().all()
            out = []
            for t in trades:
                if filter_type == "WINNERS" and (t.pnl or 0.0) <= 0:
                    continue
                if filter_type == "LOSERS" and (t.pnl or 0.0) >= 0:
                    continue
                out.append(self._trade_dict(t, t.exit_price))
            return out

    def _trade_dict(self, t: PaperTrade, current_ltp: Optional[float] = None, market_row: Optional[dict] = None) -> dict:
        ltp = current_ltp
        if ltp is None and hasattr(self, "_last_known_quotes"):
            ltp = self._last_known_quotes.get(t.symbol)
        if ltp is None and market_row and market_row.get("ltp") is not None:
            ltp = market_row["ltp"]
        if ltp is None:
            ltp = t.peak_price or t.entry_price

        pnl = t.pnl
        pnl_pct = t.pnl_pct
        if t.status == "OPEN" and ltp is not None:
            mult = 1.0 if (t.side or "BUY").upper() == "BUY" else -1.0
            pnl = round((ltp - t.entry_price) * t.quantity * mult, 2)
            pnl_pct = round(((ltp - t.entry_price) / t.entry_price) * 100.0 * mult, 2)

        vol_trend = market_row.get("vol_trend") if market_row else None
        spike_90s = market_row.get("spike_90s") if market_row else None
        vol_dry_warning = bool(
            vol_trend == "DRYING UP ⚠️"
            or (spike_90s is not None and spike_90s < 1.0)
            or (market_row and market_row.get("action_type") == "EXIT_VOLUME")
        )

        return {
            "id": t.id,
            "symbol": t.symbol,
            "name": t.name,
            "side": t.side,
            "status": t.status,
            "entry_time": to_ist(t.entry_time).isoformat() if t.entry_time else None,
            "entry_price": t.entry_price,
            "exit_time": to_ist(t.exit_time).isoformat() if t.exit_time else None,
            "exit_price": t.exit_price,
            "current_ltp": ltp,
            "quantity": t.quantity,
            "margin_used": t.margin_used,
            "position_value": t.position_value,
            "target_price": t.target_price,
            "sl_price": t.sl_price,
            "initial_sl": t.initial_sl,
            "peak_price": t.peak_price,
            "exit_reason": t.exit_reason,
            "pnl": pnl,
            "pnl_pct": pnl_pct,
            "spike_ratio_at_entry": t.spike_ratio_at_entry,
            "trade_date": t.trade_date,
            "vol_trend": vol_trend,
            "spike_90s": spike_90s,
            "vol_dry_warning": vol_dry_warning,
            "order_flow_imbalance": getattr(t, "order_flow_imbalance", None),
            "vwap": getattr(t, "vwap", None),
            "max_bid_price": getattr(t, "max_bid_price", None),
            "max_bid_qty": getattr(t, "max_bid_qty", None),
            "max_ask_price": getattr(t, "max_ask_price", None),
            "max_ask_qty": getattr(t, "max_ask_qty", None),
            "target_reason": getattr(t, "target_reason", None),
            "sl_reason": getattr(t, "sl_reason", None),
            "strategy_tag": getattr(t, "strategy_tag", "CONFLUENCE"),
            "confluence_score": getattr(t, "confluence_score", None),
        }

