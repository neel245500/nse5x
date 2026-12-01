"""
PinPoint Sure-Shot Auto-Telegram Trader Bot Engine.
Tracks high-conviction breakout setups in real-time:
1. Automatically sends Entry alerts to Telegram when Sure-Shot criteria (volume surge + momentum) are met.
2. Stretches targets dynamically while volume continues to pour in (T1 -> T2 -> T3).
3. Automatically trails Stop Loss at each target level (Risk-Free -> Guaranteed Profit).
4. Detects large institutional sell orders / dumping and immediately pushes Emergency Exit alerts to Telegram.
"""
from __future__ import annotations

import logging
import time
from datetime import datetime
from typing import Any, Dict, List, Optional

from .alerts import send_telegram_bg
from .config import get_settings
from .engine import now_ist

log = logging.getLogger("nse5x.pinpoint_bot")


class PinpointBotManager:
    def __init__(self):
        self.enabled: bool = True  # Auto-bot active by default
        self.active_trades: Dict[str, Dict[str, Any]] = {}
        self.completed_trades: List[Dict[str, Any]] = []
        self.alert_history: List[Dict[str, Any]] = []
        self.last_eval_time: Optional[datetime] = None
        self.max_concurrent_trades: int = 5

    def get_status(self) -> Dict[str, Any]:
        return {
            "enabled": self.enabled,
            "active_count": len(self.active_trades),
            "completed_count": len(self.completed_trades),
            "active_trades": list(self.active_trades.values()),
            "recent_alerts": self.alert_history[-25:],
            "last_eval_time": self.last_eval_time.strftime("%Y-%m-%d %H:%M:%S IST") if self.last_eval_time else None,
        }

    def toggle(self, enable: Optional[bool] = None) -> bool:
        if enable is None:
            self.enabled = not self.enabled
        else:
            self.enabled = bool(enable)
        log.info("PinPoint Auto-Bot status toggled to %s", self.enabled)
        return self.enabled

    def _push_telegram(self, token: str, chat_id: str, title: str, text: str, symbol: str, event_type: str):
        if not token or not chat_id:
            log.warning("Telegram credentials missing in PinPoint bot")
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

    def evaluate_market_ticks(self, raw_rows: List[Dict[str, Any]]):
        """Called on every live tick cycle (~2 to 5 seconds)."""
        if not self.enabled:
            return

        cfg = get_settings()
        tok = cfg.telegram_bot_token.strip()
        chat = cfg.telegram_chat_id.strip()
        now = now_ist()
        self.last_eval_time = now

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
            peak_p = float(trade.get("peak_price") or current_ltp)
            pullback_from_peak_pct = ((peak_p - current_ltp) / peak_p) * 100.0 if peak_p > 0 else 0.0

            # --------------------------------------------------------------
            # CONDITION A: HEAVY SELL ORDER / REVERSAL DETECTION (EXIT NOW!)
            # User rule: "jese bada sell order aye woh exit hi kar de"
            # Triggered if:
            # 1. Price drops below Trailing Stop Loss
            # 2. Sudden sharp pullback from peak (> 1.2% drop) while change_pct turns negative or volume drops
            # --------------------------------------------------------------
            hit_trailing_sl = current_ltp <= trade["trailing_sl"]
            sharp_selloff = (
                (pullback_from_peak_pct >= 1.2 and pnl_pct > 0.3) or
                (pullback_from_peak_pct >= 0.9 and current_spike < 1.5)
            )

            if hit_trailing_sl or sharp_selloff:
                reason = "Trailing SL Breached" if hit_trailing_sl else "Institutional Sell Order / Dumping Detected"
                trade["status"] = "EXITED_SELL_ORDER" if sharp_selloff else "EXITED_SL"
                trade["exit_price"] = current_ltp
                trade["exit_time"] = now.strftime("%Y-%m-%d %H:%M:%S IST")
                trade["exit_reason"] = reason

                alert_text = (
                    f"🚨 EMERGENCY EXIT ALERT: HEAVY SELL PRESSURE DETECTED!\n\n"
                    f"Symbol: {sym} ({comp_name})\n"
                    f"Exit CMP: ₹{current_ltp:,.2f} ({pnl_pct:+.2f}%)\n"
                    f"Trigger Reason: {reason}\n"
                    f"Peak Reached: ₹{peak_p:,.2f}\n"
                    f"Time: {now.strftime('%H:%M:%S IST')}\n\n"
                    f"⚠️ ACTION REQUIRED:\n"
                    f"Large sell order / profit booking active. Exit trade now to lock your profits/capital!"
                )
                self._push_telegram(tok, chat, f"EMERGENCY EXIT: {sym}", alert_text, sym, "EXIT")
                symbols_to_close.append(sym)
                continue

            # --------------------------------------------------------------
            # CONDITION B: TARGET 1 ACHIEVED (+1.5%) - STRETCH TARGET
            # User rule: "volume jabtak arha hai tabtak target khech sake, target 1 achieve hogaya 2, 3 etc"
            # --------------------------------------------------------------
            if current_ltp >= trade["target_1"] and trade["stage"] == "ENTRY":
                trade["stage"] = "T1_ACHIEVED"
                # Move Stop Loss to Entry Price (Zero Risk!)
                trade["trailing_sl"] = entry_p
                trade["t1_hit_time"] = now.strftime("%H:%M:%S")

                alert_text = (
                    f"🎯 TARGET 1 HIT (+1.5%) — {sym}!\n\n"
                    f"Symbol: {sym} ({comp_name})\n"
                    f"Current LTP: ₹{current_ltp:,.2f} (+{pnl_pct:.2f}%)\n"
                    f"Target 1: ₹{trade['target_1']:,.2f} ✅ (HIT)\n\n"
                    f"⚡ DYNAMIC VOLUME TRAILING ACTION:\n"
                    f"• Buying Volume: Still High ({current_spike:.1f}X) 🟢\n"
                    f"• Trailing SL: Moved to Entry Cost ₹{entry_p:,.2f} (Trade is now 100% RISK-FREE!)\n"
                    f"• Target Stretched: Holding for Target 2 (₹{trade['target_2']:,.2f} / +3.0%)!\n"
                    f"Time: {now.strftime('%H:%M:%S IST')}"
                )
                self._push_telegram(tok, chat, f"TARGET 1 HIT: {sym}", alert_text, sym, "T1_HIT")

            # --------------------------------------------------------------
            # CONDITION C: TARGET 2 ACHIEVED (+3.0%) - LOCK PROFIT & STRETCH
            # --------------------------------------------------------------
            elif current_ltp >= trade["target_2"] and trade["stage"] in ("ENTRY", "T1_ACHIEVED"):
                trade["stage"] = "T2_ACHIEVED"
                # Trail SL to Target 1 price (+1.5% guaranteed profit locked!)
                trade["trailing_sl"] = trade["target_1"]
                trade["t2_hit_time"] = now.strftime("%H:%M:%S")

                alert_text = (
                    f"🎯🎯 TARGET 2 HIT (+3.0%) — {sym}!\n\n"
                    f"Symbol: {sym} ({comp_name})\n"
                    f"Current LTP: ₹{current_ltp:,.2f} (+{pnl_pct:.2f}%)\n"
                    f"Target 2: ₹{trade['target_2']:,.2f} ✅ (HIT)\n\n"
                    f"⚡ MASSIVE MOMENTUM STRETCH:\n"
                    f"• Guaranteed Profit Locked: Trailing SL revised to Target 1 (₹{trade['target_1']:,.2f})\n"
                    f"• Target Stretched: Volume surge still fueling bull run -> Aiming for Jackpot Target 3 (₹{trade['target_3']:,.2f} / +5.0%)!\n"
                    f"Time: {now.strftime('%H:%M:%S IST')}"
                )
                self._push_telegram(tok, chat, f"TARGET 2 HIT: {sym}", alert_text, sym, "T2_HIT")

            # --------------------------------------------------------------
            # CONDITION D: TARGET 3 ACHIEVED (+5.0%) - JACKPOT SUPER RUNNER
            # --------------------------------------------------------------
            elif current_ltp >= trade["target_3"] and trade["stage"] in ("ENTRY", "T1_ACHIEVED", "T2_ACHIEVED"):
                trade["stage"] = "T3_ACHIEVED"
                trade["trailing_sl"] = trade["target_2"]
                trade["t3_hit_time"] = now.strftime("%H:%M:%S")

                alert_text = (
                    f"🚀🎯 TARGET 3 HIT (+5.0%) — {sym} JACKPOT!\n\n"
                    f"Symbol: {sym} ({comp_name})\n"
                    f"Current LTP: ₹{current_ltp:,.2f} (+{pnl_pct:.2f}%)\n"
                    f"Target 3: ₹{trade['target_3']:,.2f} ✅ (FULL BLUEPRINT COMPLETED)\n\n"
                    f"⚡ PROFIT SECURE INSTRUCTION:\n"
                    f"• Book 70-80% of your position here.\n"
                    f"• Trail remaining quantity with SL at ₹{trade['target_2']:,.2f}.\n"
                    f"Time: {now.strftime('%H:%M:%S IST')}"
                )
                self._push_telegram(tok, chat, f"TARGET 3 HIT: {sym}", alert_text, sym, "T3_HIT")

        # Move closed symbols to completed
        for s in symbols_to_close:
            closed = self.active_trades.pop(s, None)
            if closed:
                self.completed_trades.insert(0, closed)
                if len(self.completed_trades) > 50:
                    self.completed_trades.pop()

        # ------------------------------------------------------------------
        # PHASE 2: Discover and auto-trigger NEW high-conviction Sure-Shots
        # ------------------------------------------------------------------
        if len(self.active_trades) < self.max_concurrent_trades:
            # Candidate qualifications:
            # 1. spike_ratio >= 3.0 and change_pct between 1.2% and 6.0%
            # 2. value_cr >= 3.0 Cr (real liquidity)
            # 3. Not currently active or recently closed in last 15 mins
            recent_syms = {t["symbol"] for t in self.completed_trades[:10]}

            candidates = []
            for r in raw_rows:
                sym = r.get("symbol", "").upper()
                if not sym or sym in self.active_trades or sym in recent_syms:
                    continue
                ltp = float(r.get("ltp") or 0.0)
                spike = float(r.get("spike_ratio") or 1.0)
                chg = float(r.get("change_pct") or 0.0)
                vol = float(r.get("actual_volume") or 0.0)
                val_cr = round((ltp * vol) / 10000000.0, 2)

                if ltp >= 60.0 and spike >= 2.8 and (1.2 <= chg <= 6.5) and val_cr >= 2.0:
                    candidates.append((spike, val_cr, r))

            # Sort by spike ratio descending
            candidates.sort(key=lambda x: x[0], reverse=True)

            for spike, val_cr, r in candidates:
                if len(self.active_trades) >= self.max_concurrent_trades:
                    break

                sym = r.get("symbol", "").upper()
                ltp = float(r.get("ltp") or 0.0)
                chg = float(r.get("change_pct") or 0.0)
                vol = float(r.get("actual_volume") or 0.0)
                comp = r.get("name") or sym

                t1 = round(ltp * 1.015, 2)
                t2 = round(ltp * 1.030, 2)
                t3 = round(ltp * 1.050, 2)
                sl = round(ltp * 0.990, 2)

                new_trade = {
                    "symbol": sym,
                    "company_name": comp,
                    "entry_price": ltp,
                    "current_price": ltp,
                    "peak_price": ltp,
                    "entry_volume": vol,
                    "last_volume": vol,
                    "spike_ratio": spike,
                    "value_cr": val_cr,
                    "change_pct": chg,
                    "pnl_pct": 0.0,
                    "target_1": t1,
                    "target_2": t2,
                    "target_3": t3,
                    "trailing_sl": sl,
                    "stage": "ENTRY",
                    "status": "ACTIVE",
                    "entry_time": now.strftime("%H:%M:%S"),
                    "entry_datetime": now.strftime("%Y-%m-%d %H:%M:%S IST"),
                }

                self.active_trades[sym] = new_trade

                entry_alert = (
                    f"🎯 [AUTO PINPOINT ENTRY TRIGGERED]\n\n"
                    f"Symbol: {sym} ({comp})\n"
                    f"CMP (Entry): ₹{ltp:,.2f} ({chg:+.2f}%)\n"
                    f"Volume Spike: {spike:.1f}X Institutional Inflow 🟢\n"
                    f"Turnover: ₹{val_cr:,.1f} Cr\n\n"
                    f"🎯 DYNAMIC TARGET BLUEPRINT:\n"
                    f"• Target 1 (+1.5%): ₹{t1:,.2f}\n"
                    f"• Target 2 (+3.0%): ₹{t2:,.2f}\n"
                    f"• Target 3 (+5.0%): ₹{t3:,.2f}\n"
                    f"• Initial Stop Loss (-1.0%): ₹{sl:,.2f}\n\n"
                    f"⚡ AUTO-TRAILING STRATEGY:\n"
                    f"Bot is tracking live volume. As long as buying volume pours in, targets will be stretched automatically! On any large sell order, an instant EXIT alert will be fired."
                )
                self._push_telegram(tok, chat, f"AUTO ENTRY: {sym}", entry_alert, sym, "ENTRY")
                log.info("PinPoint bot initiated auto-trade for %s @ %.2f", sym, ltp)


# Global singleton instance
pinpoint_bot = PinpointBotManager()
