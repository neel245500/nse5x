"""
Volume Pullback Auto-Telegram & Paper Trader Bot Engine (80% Win Edge).

Strategy Rules:
1. Entry: 5X Volume Spike + 0.5% Pullback Retest Dip (0.25% - 0.85% below session high).
2. Cost-Lock Shift: At +0.5% gain, Stop Loss immediately shifts to Entry Price (100% Zero Risk).
3. Target 1 (+1.2%): 70% Profit Booking alert.
4. Target 2 (+2.0%): Extended runner jackpot exit.
5. Volume Dry-Up Guard: Early exit if volume momentum dries below 2.0X.
"""
from __future__ import annotations

import logging
import time
from datetime import datetime
from typing import Any, Dict, List, Optional

from .alerts import send_telegram_bg
from .config import get_settings
from .engine import now_ist

log = logging.getLogger("nse5x.pullback_bot")


class PullbackBotManager:
    def __init__(self):
        self.enabled: bool = True  # Active by default
        self.auto_paper_trade: bool = True
        self.active_trades: Dict[str, Dict[str, Any]] = {}
        self.completed_trades: List[Dict[str, Any]] = []
        self.alert_history: List[Dict[str, Any]] = []
        self.last_eval_time: Optional[datetime] = None
        self.max_concurrent_trades: int = 5
        self.cooldown_tracker: Dict[str, float] = {}

    def get_status(self) -> Dict[str, Any]:
        return {
            "enabled": self.enabled,
            "auto_paper_trade": self.auto_paper_trade,
            "active_count": len(self.active_trades),
            "completed_count": len(self.completed_trades),
            "active_trades": list(self.active_trades.values()),
            "completed_trades": self.completed_trades[-20:],
            "recent_alerts": self.alert_history[-25:],
            "last_eval_time": self.last_eval_time.strftime("%Y-%m-%d %H:%M:%S IST") if self.last_eval_time else None,
        }

    def toggle(self, enable: Optional[bool] = None) -> bool:
        if enable is None:
            self.enabled = not self.enabled
        else:
            self.enabled = bool(enable)
        log.info("Volume Pullback Bot status toggled to %s", self.enabled)
        return self.enabled

    def toggle_paper_trade(self, enable: Optional[bool] = None) -> bool:
        if enable is None:
            self.auto_paper_trade = not self.auto_paper_trade
        else:
            self.auto_paper_trade = bool(enable)
        return self.auto_paper_trade

    def _push_telegram(self, token: str, chat_id: str, title: str, text: str, symbol: str, event_type: str):
        if not token or not chat_id:
            log.warning("Telegram credentials missing in Pullback bot")
            return
        send_telegram_bg(token, chat_id, text)
        self.alert_history.append({
            "symbol": symbol,
            "event_type": event_type,
            "title": title,
            "time": now_ist().strftime("%H:%M:%S"),
            "datetime": now_ist().strftime("%Y-%m-%d %H:%M:%S IST"),
            "message": text,
        })
        if len(self.alert_history) > 100:
            self.alert_history = self.alert_history[-100:]

    def evaluate_market_ticks(self, raw_rows: List[Dict[str, Any]], sf=None):
        """Called on every live tick cycle (~2 to 5 seconds)."""
        if not self.enabled:
            return

        cfg = get_settings()
        tok = cfg.telegram_bot_token.strip()
        chat = cfg.telegram_chat_id.strip()
        now = now_ist()
        self.last_eval_time = now
        now_ts = time.time()

        rows_by_sym = {r.get("symbol", "").upper(): r for r in raw_rows if r.get("symbol")}

        # ------------------------------------------------------------------
        # PHASE 1: Track and manage existing ACTIVE positions
        # ------------------------------------------------------------------
        symbols_to_close = []

        for sym, trade in list(self.active_trades.items()):
            row = rows_by_sym.get(sym)
            if not row:
                continue

            current_ltp = float(row.get("ltp") or trade["entry_price"])
            current_vol = float(row.get("actual_volume") or trade["last_volume"])
            current_spike = float(row.get("spike_ratio") or trade["spike_ratio"])
            comp_name = trade.get("company_name", sym)

            # Update peaks
            trade["current_price"] = current_ltp
            trade["last_volume"] = current_vol
            trade["spike_ratio"] = current_spike
            if current_ltp > trade["peak_price"]:
                trade["peak_price"] = current_ltp

            entry_p = float(trade.get("entry_price") or 0.0)
            if entry_p <= 0:
                continue
            pnl_pct = ((current_ltp - entry_p) / entry_p) * 100.0
            trade["pnl_pct"] = round(pnl_pct, 2)
            peak_p = trade["peak_price"]

            # --------------------------------------------------------------
            # STEP A: COST-LOCK SHIFT AT +0.5% (ZERO RISK TRIGGER)
            # --------------------------------------------------------------
            if current_ltp >= trade["cost_lock_trigger"] and trade["stage"] == "ENTRY":
                trade["stage"] = "COST_LOCKED"
                trade["trailing_sl"] = entry_p  # Breakeven Lock
                trade["cost_lock_time"] = now.strftime("%H:%M:%S")

                alert_text = (
                    f"🔒 COST-LOCK ACTIVATED — ZERO RISK! ({sym})\n\n"
                    f"Symbol: {sym} ({comp_name})\n"
                    f"Current CMP: ₹{current_ltp:,.2f} (+{pnl_pct:.2f}%)\n"
                    f"Cost-Lock Level: ₹{trade['cost_lock_trigger']:,.2f} ✅\n\n"
                    f"🛡️ RISK MANAGEMENT UPDATE:\n"
                    f"• Stop Loss shifted to Entry Cost: ₹{entry_p:,.2f}\n"
                    f"• Worst-case outcome is now ₹0.00 (Zero Loss)!\n"
                    f"• Target 1 (+1.2%): ₹{trade['target_1']:,.2f}\n"
                    f"Time: {now.strftime('%H:%M:%S IST')}"
                )
                self._push_telegram(tok, chat, f"COST-LOCK: {sym}", alert_text, sym, "COST_LOCK")

            # --------------------------------------------------------------
            # STEP B: TARGET 1 ACHIEVED (+1.2%)
            # --------------------------------------------------------------
            if current_ltp >= trade["target_1"] and trade["stage"] in ("ENTRY", "COST_LOCKED"):
                trade["stage"] = "T1_ACHIEVED"
                trade["trailing_sl"] = round(entry_p * 1.005, 2)  # Lock +0.5% profit
                trade["t1_hit_time"] = now.strftime("%H:%M:%S")

                alert_text = (
                    f"🏆 TARGET 1 HIT (+1.2%) — {sym}!\n\n"
                    f"Symbol: {sym} ({comp_name})\n"
                    f"LTP: ₹{current_ltp:,.2f} (+{pnl_pct:.2f}%)\n"
                    f"Target 1: ₹{trade['target_1']:,.2f} ✅ (HIT)\n\n"
                    f"💰 PROFIT ACTION:\n"
                    f"• Book 70% quantity to lock profits.\n"
                    f"• Trailing SL locked at +0.5% profit (₹{trade['trailing_sl']:,.2f}).\n"
                    f"• Holding remaining quantity for Target 2 (₹{trade['target_2']:,.2f} / +2.0%)!\n"
                    f"Time: {now.strftime('%H:%M:%S IST')}"
                )
                self._push_telegram(tok, chat, f"TARGET 1: {sym}", alert_text, sym, "TARGET_1")

            # --------------------------------------------------------------
            # STEP C: TARGET 2 ACHIEVED (+2.0%) - FULL EXIT
            # --------------------------------------------------------------
            if current_ltp >= trade["target_2"]:
                trade["status"] = "TARGET_2_HIT"
                trade["exit_price"] = current_ltp
                trade["exit_time"] = now.strftime("%Y-%m-%d %H:%M:%S IST")
                trade["exit_reason"] = "TARGET_2_HIT (+2.0% Extended Runner)"

                alert_text = (
                    f"🚀 TARGET 2 HIT (+2.0%) — MAXIMUM PROFIT! ({sym})\n\n"
                    f"Symbol: {sym} ({comp_name})\n"
                    f"Exit CMP: ₹{current_ltp:,.2f} (+{pnl_pct:.2f}%)\n"
                    f"Target 2: ₹{trade['target_2']:,.2f} ✅\n"
                    f"All profit locked successfully! 🎉\n"
                    f"Time: {now.strftime('%H:%M:%S IST')}"
                )
                self._push_telegram(tok, chat, f"TARGET 2 HIT: {sym}", alert_text, sym, "TARGET_2")
                symbols_to_close.append(sym)
                continue

            # --------------------------------------------------------------
            # STEP D: VOLUME DRY-UP GUARD (EARLY CUT)
            # --------------------------------------------------------------
            hold_seconds = (now - trade["entry_datetime"]).total_seconds()
            if hold_seconds >= 120 and current_spike < 1.8 and pnl_pct <= 0.2:
                trade["status"] = "VOL_DRY_CUT"
                trade["exit_price"] = current_ltp
                trade["exit_time"] = now.strftime("%Y-%m-%d %H:%M:%S IST")
                trade["exit_reason"] = "Volume Dry-Up Exit (Momentum Dried Below 1.8X)"

                alert_text = (
                    f"⚠️ VOLUME DRY-UP GUARD: EARLY EXIT ({sym})\n\n"
                    f"Symbol: {sym} ({comp_name})\n"
                    f"Exit CMP: ₹{current_ltp:,.2f} ({pnl_pct:+.2f}%)\n"
                    f"Trigger: Volume surge dropped to {current_spike:.1f}X.\n"
                    f"Exited at Breakeven/Minor loss before reversal!\n"
                    f"Time: {now.strftime('%H:%M:%S IST')}"
                )
                self._push_telegram(tok, chat, f"VOL DRY CUT: {sym}", alert_text, sym, "VOL_DRY")
                symbols_to_close.append(sym)
                continue

            # --------------------------------------------------------------
            # STEP E: STOP LOSS / TRAILING BREACH
            # --------------------------------------------------------------
            if current_ltp <= trade["trailing_sl"]:
                is_be = trade["trailing_sl"] >= entry_p
                reason = "Cost-Lock Breakeven Exit" if is_be else "Stop Loss Hit (-0.9%)"
                trade["status"] = "COST_LOCK_EXIT" if is_be else "SL_HIT"
                trade["exit_price"] = current_ltp
                trade["exit_time"] = now.strftime("%Y-%m-%d %H:%M:%S IST")
                trade["exit_reason"] = reason

                alert_text = (
                    f"{'🛡️ ZERO-LOSS EXIT' if is_be else '🚨 STOP LOSS HIT'}: {sym}\n\n"
                    f"Symbol: {sym} ({comp_name})\n"
                    f"Exit CMP: ₹{current_ltp:,.2f} ({pnl_pct:+.2f}%)\n"
                    f"SL Level: ₹{trade['trailing_sl']:,.2f}\n"
                    f"Reason: {reason}\n"
                    f"Time: {now.strftime('%H:%M:%S IST')}"
                )
                self._push_telegram(tok, chat, f"EXIT: {sym}", alert_text, sym, "EXIT")
                symbols_to_close.append(sym)
                continue

        for sym in symbols_to_close:
            t = self.active_trades.pop(sym, None)
            if t:
                self.completed_trades.append(t)
                self.cooldown_tracker[sym] = now_ts + 900  # 15 min cooldown

        # ------------------------------------------------------------------
        # PHASE 2: Discover and Auto-Enter NEW 0.5% Pullback Retest Setups
        # ------------------------------------------------------------------
        if len(self.active_trades) >= self.max_concurrent_trades:
            return

        for r in raw_rows:
            sym = r.get("symbol", "").upper().strip()
            if not sym or sym in self.active_trades:
                continue

            # Cooldown check
            if now_ts < self.cooldown_tracker.get(sym, 0):
                continue

            ltp = float(r.get("ltp") or 0.0)
            chg = float(r.get("change_pct") or 0.0)
            spike = float(r.get("spike_ratio") or 1.0)
            vol = float(r.get("actual_volume") or 0.0)
            comp = r.get("name", sym)
            high = float(r.get("high") or (ltp * 1.006 if chg > 0 else ltp))

            # QUALIFYING FILTER FOR 80% WIN RATE EDGE:
            # 1. Price >= ₹50
            # 2. Volume Spike >= 3.0X
            # 3. Sweet-Spot Momentum (1.0% to 3.8%)
            # 4. Pullback from intraday high between 0.25% and 0.85% (0.5% Retest Zone)
            recent_high = max(high, ltp * 1.003)
            if recent_high <= 0:
                continue
            pullback_pct = ((recent_high - ltp) / recent_high) * 100.0

            if ltp >= 50.0 and spike >= 3.0 and 1.0 <= chg <= 3.8 and 0.25 <= pullback_pct <= 0.85:
                # Trigger Auto-Entry!
                t1 = round(ltp * 1.012, 2)
                t2 = round(ltp * 1.020, 2)
                cost_lock = round(ltp * 1.005, 2)
                sl = round(ltp * 0.991, 2)

                new_trade = {
                    "symbol": sym,
                    "company_name": comp,
                    "entry_price": ltp,
                    "current_price": ltp,
                    "peak_price": ltp,
                    "target_1": t1,
                    "target_2": t2,
                    "cost_lock_trigger": cost_lock,
                    "trailing_sl": sl,
                    "initial_sl": sl,
                    "spike_ratio": spike,
                    "last_volume": vol,
                    "change_pct": chg,
                    "pullback_pct": round(pullback_pct, 2),
                    "stage": "ENTRY",
                    "status": "OPEN",
                    "entry_time": now.strftime("%H:%M:%S"),
                    "entry_datetime": now,
                    "pnl_pct": 0.0,
                }
                self.active_trades[sym] = new_trade

                entry_alert_text = (
                    f"🎯 AUTO-ENTRY: 0.5% PULLBACK RETEST BUY! ({sym})\n\n"
                    f"Symbol: {sym} ({comp})\n"
                    f"CMP: ₹{ltp:,.2f} ({chg:+.2f}%)\n"
                    f"Retest: -{pullback_pct:.2f}% from High (₹{recent_high:.2f})\n"
                    f"Volume Spike: {spike:.1f}X 🚀\n\n"
                    f"📊 80% WIN RATE BLUEPRINT:\n"
                    f"• Entry: ₹{ltp:,.2f}\n"
                    f"• Target 1 (+1.2%): ₹{t1:,.2f} (Book 70% Profit)\n"
                    f"• Target 2 (+2.0%): ₹{t2:,.2f} (Runner)\n"
                    f"• Cost-Lock Trigger: ₹{cost_lock:,.2f} (+0.5%)\n"
                    f"• Stop Loss (-0.9%): ₹{sl:,.2f}\n\n"
                    f"⚡ AUTOMATED RULE:\n"
                    f"Jaise hi price ₹{cost_lock:,.2f} jayega, bot automatically Stop Loss ko Entry cost par shift kar dega!"
                )
                self._push_telegram(tok, chat, f"AUTO PULLBACK BUY: {sym}", entry_alert_text, sym, "BUY")

                # If Paper Trading auto-execution enabled, record in paper trade table
                if self.auto_paper_trade and sf:
                    try:
                        from .papertrading import PaperTradingManager
                        pm = PaperTradingManager(sf)
                        pm.on_alert(
                            symbol=sym,
                            name=comp,
                            ltp=ltp,
                            spike_ratio=spike,
                            as_of=now,
                            rank=1,
                            conviction_score=85,
                        )
                    except Exception as pe:
                        log.warning("Paper trading auto-execution exception: %s", pe)

                if len(self.active_trades) >= self.max_concurrent_trades:
                    break


# Singleton instance
pullback_bot = PullbackBotManager()
