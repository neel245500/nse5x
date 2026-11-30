"""Alert generation, formatting, deduplication (30 min per symbol) and Telegram delivery."""
from __future__ import annotations

import logging
import time
from datetime import datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import select

from .engine import Metrics, to_ist
from .models import Alert

log = logging.getLogger(__name__)


def _n(x: float) -> str:
    return f"{x:,.0f}"


def format_alert(symbol: str, name: str, ts: datetime, m: Metrics, mode: str, side: str = "BUY") -> str:
    tag = "" if mode == "LIVE" else "[DEMO - SYNTHETIC DATA]\n"
    ltp = m.ltp or 0.0
    if side == "SELL":
        t1 = round(ltp * 0.9875, 2)
        t2 = round(ltp * 0.9700, 2)
        t3 = round(ltp * 0.9500, 2)
        sl = round(ltp * 1.0090, 2)
        return (
            f"{tag}🔻 NSE 5X SHORT / SELL BREAKDOWN ALERT\n\n"
            f"Symbol: {symbol}\n"
            f"Company: {name}\n"
            f"Direction: 🔴 SHORT SELL (Intraday Breakdown)\n"
            f"Time: {to_ist(ts).strftime('%Y-%m-%d %H:%M:%S IST')}\n"
            f"LTP: ₹{m.ltp:,.2f}\n"
            f"Price Drop: {m.change_pct:+.2f}%\n"
            f"Volume Spike: {m.spike_ratio:.2f}X\n"
            f"Previous Close: ₹{m.prev_close:,.2f}\n"
            f"Actual Volume Today: {_n(m.actual_volume)}\n\n"
            f"🎯 SHORT PROFIT TARGETS:\n"
            f"• Target 1 (-1.25%): ₹{t1:,.2f}\n"
            f"• Target 2 (-3.00%): ₹{t2:,.2f}\n"
            f"• Target 3 (-5.00%): ₹{t3:,.2f}\n"
            f"• Short SL (+0.90%): ₹{sl:,.2f}\n\n"
            f"⚡ SHORT RULE:\n"
            f"Ride institutional breakdown down; trail SL downwards as price drops."
        )

    t1 = round(ltp * 1.015, 2)
    t2 = round(ltp * 1.030, 2)
    t3 = round(ltp * 1.050, 2)
    sl = round(ltp * 0.990, 2)
    return (
        f"{tag}🚨 NSE 5X VOLUME SPIKE ALERT\n\n"
        f"Symbol: {symbol}\n"
        f"Company: {name}\n"
        f"Direction: 🟢 BUY\n"
        f"Time: {to_ist(ts).strftime('%Y-%m-%d %H:%M:%S IST')}\n"
        f"LTP: ₹{m.ltp:,.2f}\n"
        f"Price Change: {m.change_pct:+.2f}%\n"
        f"Volume Spike: {m.spike_ratio:.2f}X\n"
        f"Previous Close: ₹{m.prev_close:,.2f}\n"
        f"Previous Day Volume: {_n(m.prev_day_volume)}\n"
        f"Expected Volume Till Now: {_n(m.expected_cum)}\n"
        f"Actual Volume Today: {_n(m.actual_volume)}\n\n"
        f"🎯 DYNAMIC PROFIT TARGETS:\n"
        f"• Target 1 (+1.5%): ₹{t1:,.2f}\n"
        f"• Target 2 (+3.0%): ₹{t2:,.2f}\n"
        f"• Target 3 (+5.0%): ₹{t3:,.2f}\n"
        f"• Trailing SL (-1.0%): ₹{sl:,.2f}\n\n"
        f"⚡ EXIT & PROFIT BOOKING RULE:\n"
        f"Hold while volume continues expanding. When volume momentum slows down or T2/T3 is reached, exit immediately and book profit."
    )


def recently_alerted(session, symbol: str, now: datetime, minutes: int) -> bool:
    cutoff = now - timedelta(minutes=minutes)
    q = select(Alert.id).where(Alert.symbol == symbol, Alert.alert_time > cutoff).limit(1)
    return session.execute(q).first() is not None


def send_telegram(token: str, chat_id: str, text: str, timeout: float = 10.0) -> bool:
    if not token or not chat_id:
        return False
    try:
        for attempt in range(2):
            r = httpx.post(f"https://api.telegram.org/bot{token}/sendMessage",
                           json={"chat_id": chat_id, "text": text}, timeout=timeout)
            if r.status_code == 429:
                retry_after = 1.0
                try:
                    retry_after = float(r.json().get("parameters", {}).get("retry_after", 1.0))
                except Exception:
                    pass
                time.sleep(retry_after)
                continue
            if r.status_code != 200:
                log.warning("Telegram send failed: %s", r.status_code)  # never log the token/URL
                return False
            return True
        return False
    except httpx.HTTPError as e:
        log.warning("Telegram error: %s", type(e).__name__)
        return False


def send_telegram_bg(token: str, chat_id: str, text: str) -> bool:
    if not token or not chat_id:
        return False
    import threading
    threading.Thread(target=send_telegram, args=(token, chat_id, text), daemon=True).start()
    return True


def maybe_alert(session, *, symbol: str, name: str, now: datetime, m: Metrics, mode: str,
                dedup_minutes: int, telegram_token: str = "", telegram_chat: str = "", side: str = "BUY") -> Alert | None:
    """Returns the stored Alert, or None if conditions fail or the symbol alerted <30 min ago."""
    is_triggered = m.all_passed if side == "BUY" else m.sell_all_passed
    if not is_triggered:
        return None
    if recently_alerted(session, symbol, now, dedup_minutes):
        return None
    text = format_alert(symbol, name, now, m, mode, side=side)
    sent = send_telegram_bg(telegram_token, telegram_chat, text)
    a = Alert(symbol=symbol, name=name, alert_time=now, mode=mode, ltp=m.ltp, change_pct=m.change_pct,
              prev_close=m.prev_close, prev_day_volume=m.prev_day_volume,
              expected_per_min=m.expected_per_min, expected_cum=m.expected_cum,
              actual_volume=m.actual_volume, volume_diff=m.volume_diff, spike_ratio=m.spike_ratio,
              message=text, telegram_sent=sent, trade_date=to_ist(now).date().isoformat())
    session.add(a)
    session.flush()
    return a


def format_ema_alert(symbol: str, name: str, ts: datetime, res: Any, mode: str) -> str:
    """Formats a structured Telegram alert for the 21/44/200 EMA + RSI Strategy."""
    tag = "" if mode == "LIVE" else "[DEMO - SYNTHETIC DATA]\n"
    ts_str = to_ist(ts).strftime("%Y-%m-%d %H:%M:%S IST")
    sig_type = getattr(res, "signal_type", "")
    is_buy = "BUY" in sig_type.upper()
    is_pullback = getattr(res, "is_pullback", False)

    if is_buy:
        icon = "🎯" if is_pullback else "🚀"
        header = f"{icon} 21/44/200 EMA BULLISH GOLDEN CROSSOVER"
        if is_pullback:
            header = "🎯 21 EMA PULLBACK BUY OPPORTUNITY"
        action_text = "BUY / LONG ENTRY"
    else:
        icon = "🎯" if is_pullback else "🔻"
        header = f"{icon} 21/44/200 EMA BEARISH DEATH CROSSOVER"
        if is_pullback:
            header = "🎯 21 EMA PULLBACK SHORT OPPORTUNITY"
        action_text = "SELL / SHORT ENTRY"

    rsi_status = "Bullish Momentum (>50) ✅" if res.rsi_ok and is_buy else ("Bearish Momentum (<50) ✅" if res.rsi_ok else "Neutral")
    macro_status = "Price > 200 EMA (Institutional Bullish) ✅" if res.trend_200_ok and is_buy else ("Price < 200 EMA (Macro Bearish) ✅" if res.trend_200_ok else "Against 200 EMA ⚠️")

    return (
        f"{tag}{header} ALERT\n\n"
        f"Symbol: {symbol}\n"
        f"Company: {name}\n"
        f"Time: {ts_str}\n"
        f"Current LTP: ₹{res.ltp:,.2f} ({res.change_pct:+.2f}%)\n\n"
        f"📊 TECHNICAL CHECKLIST:\n"
        f"• 21 EMA: ₹{res.ema21:,.2f}\n"
        f"• 44 EMA: ₹{res.ema44:,.2f}\n"
        f"• 200 EMA (Macro): ₹{res.ema200:,.2f} ({macro_status})\n"
        f"• RSI(14): {res.rsi14:.1f} ({rsi_status})\n"
        f"• Proximity to 21 EMA: {res.dist_to_21_pct:+.2f}% ({'🎯 Pullback Zone' if is_pullback else 'Breakout'})\n"
        f"• Strategy Score: {res.checklist_score}/4 Rules Confirmed\n\n"
        f"🎯 SUGGESTED RISK-REWARD (1:2 R:R):\n"
        f"• Entry Level: ₹{res.suggested_entry:,.2f}\n"
        f"• Target Price: ₹{res.suggested_target:,.2f} ({res.target_reason})\n"
        f"• Stop Loss: ₹{res.suggested_sl:,.2f} ({res.sl_reason})\n"
        f"• R:R Ratio: {res.risk_reward}\n\n"
        f"⚡ RECOMMENDED ACTION: {action_text}\n"
        f"Maintain discipline with 44 EMA defense stop loss and target minimum 1:2 reward."
    )


def maybe_ema_alert(
    session,
    *,
    symbol: str,
    name: str,
    now: datetime,
    res: Any,
    mode: str,
    dedup_minutes: int = 30,
    telegram_token: str = "",
    telegram_chat: str = "",
) -> Alert | None:
    """Returns stored Alert and sends Telegram if EMA rules match and not alerted recently."""
    # Only alert if full 4/4 score or pullback confirmed
    if not getattr(res, "all_passed", False) and getattr(res, "checklist_score", 0) < 4:
        return None

    # Check deduplication for this symbol's EMA alerts
    cutoff = now - timedelta(minutes=dedup_minutes)
    q = select(Alert.id).where(
        Alert.symbol == symbol,
        Alert.alert_time > cutoff,
        Alert.message.like("%EMA%"),
    ).limit(1)
    if session.execute(q).first() is not None:
        return None

    text = format_ema_alert(symbol, name, now, res, mode)
    sent = send_telegram_bg(telegram_token, telegram_chat, text)
    a = Alert(
        symbol=symbol,
        name=name,
        alert_time=now,
        mode=f"{mode}_EMA",
        ltp=res.ltp,
        change_pct=res.change_pct,
        prev_close=res.ema44,
        prev_day_volume=res.suggested_target,
        expected_per_min=res.ema21,
        expected_cum=res.ema200,
        actual_volume=res.dist_to_21_pct,
        volume_diff=res.suggested_sl,
        spike_ratio=float(res.checklist_score),
        message=text,
        telegram_sent=sent,
        trade_date=to_ist(now).date().isoformat(),
    )
    session.add(a)
    session.flush()
    return a


def format_confluence_alert(
    symbol: str,
    name: str,
    ts: datetime,
    conf: dict[str, Any],
    ltp: float,
    change_pct: float,
    mode: str,
) -> str:
    """Formats a structured Telegram alert for Dual Confluence (5X Volume + EMA Golden Cross)."""
    tag = "" if mode == "LIVE" else "[DEMO - SYNTHETIC DATA]\n"
    ts_str = to_ist(ts).strftime("%Y-%m-%d %H:%M:%S IST")
    side = conf.get("confluence_side", "BUY")
    icon = "🔥🚀" if side == "BUY" else "🔥🔻"
    action_title = (
        "DUAL CONFLUENCE BUY (5X Volume + 200 EMA + Golden Cross)"
        if side == "BUY"
        else "DUAL CONFLUENCE SELL (5X Volume + <200 EMA + Death Cross)"
    )
    reasons_list = "\n".join(f"  • {r}" for r in conf.get("reasons", []))
    target = conf.get("target_price", round(ltp * 1.02, 2))
    target2 = conf.get("target2_price", round(ltp * 1.03, 2))
    sl = conf.get("defense_sl", round(ltp * 0.99, 2))
    risk_pct = abs(round(((ltp - sl) / ltp) * 100.0, 2)) if ltp else 1.0
    reward_pct = abs(round(((target - ltp) / ltp) * 100.0, 2)) if ltp else 2.0
    rr_ratio = round(reward_pct / max(0.1, risk_pct), 1)

    return (
        f"{tag}{icon} {action_title}\n\n"
        f"Symbol: {symbol}\n"
        f"Company: {name}\n"
        f"Time: {ts_str}\n"
        f"LTP: ₹{ltp:,.2f} ({change_pct:+.2f}%)\n\n"
        f"🎯 DUAL CONFLUENCE CHECKLIST (100% MATCHED):\n"
        f"{reasons_list}\n\n"
        f"🛡️ DRAWDOWN DEFENSE & EXECUTION:\n"
        f"• Confluence Entry: ₹{ltp:,.2f}\n"
        f"• Target 1 (+{reward_pct:.1f}%): ₹{target:,.2f}\n"
        f"• Target 2 (+3.0%): ₹{target2:,.2f}\n"
        f"• Defense Stop Loss (-{risk_pct:.1f}%): ₹{sl:,.2f} ({conf.get('sl_reason')})\n"
        f"• Risk-Reward: 1:{rr_ratio}\n\n"
        f"⚡ AUTO-EXECUTION: Filtered by dual strategy rules to minimize drawdown and avoid false breakouts."
    )


def maybe_confluence_alert(
    session,
    *,
    symbol: str,
    name: str,
    now: datetime,
    conf: dict[str, Any],
    ltp: float,
    change_pct: float,
    mode: str,
    dedup_minutes: int = 30,
    telegram_token: str = "",
    telegram_chat: str = "",
) -> Alert | None:
    """Returns stored Alert and sends Telegram if Confluence confirmed and not alerted recently."""
    if not conf.get("is_confluence"):
        return None

    cutoff = now - timedelta(minutes=dedup_minutes)
    q = select(Alert.id).where(
        Alert.symbol == symbol,
        Alert.alert_time > cutoff,
        Alert.message.like("%CONFLUENCE%"),
    ).limit(1)
    if session.execute(q).first() is not None:
        return None

    text = format_confluence_alert(symbol, name, now, conf, ltp, change_pct, mode)
    sent = send_telegram_bg(telegram_token, telegram_chat, text)
    a = Alert(
        symbol=symbol,
        name=name,
        alert_time=now,
        mode=f"{mode}_CONF",
        ltp=ltp,
        change_pct=change_pct,
        prev_close=conf.get("defense_sl") or round(ltp * 0.99, 2),
        prev_day_volume=conf.get("target_price") or round(ltp * 1.02, 2),
        expected_per_min=0.0,
        expected_cum=0.0,
        actual_volume=0.0,
        volume_diff=0.0,
        spike_ratio=float(conf.get("confluence_score", 4)),
        message=text,
        telegram_sent=sent,
        trade_date=to_ist(now).date().isoformat(),
    )
    session.add(a)
    session.flush()
    return a


def test_telegram_connection(token: str, chat_id: str) -> tuple[bool, str]:
    """Sends a verification ping to Telegram and returns (success, message/error)."""
    if not token or not chat_id:
        return False, "Bot Token and Chat ID are required"
    try:
        text = "🔔 NSE Scanner: Telegram notifications are successfully connected and verified!"
        r = httpx.post(
            f"https://api.telegram.org/bot{token}/sendMessage",
            json={"chat_id": chat_id, "text": text},
            timeout=10.0,
        )
        if r.status_code == 200:
            return True, "Telegram test message sent successfully!"
        try:
            err_json = r.json()
            return False, f"Telegram API error ({r.status_code}): {err_json.get('description', r.text)}"
        except Exception:
            return False, f"Telegram API returned status code {r.status_code}"
    except Exception as e:
        return False, f"Connection failed: {str(e)}"


def notify_trade_event(
    session,
    *,
    symbol: str,
    name: str,
    now: datetime,
    ltp: float,
    change_pct: float,
    entry_price: float,
    sl_price: float,
    pnl_pct: float,
    event_type: str,  # "T1_HIT", "T2_HIT", "T3_HIT", "SL_HIT", "VOL_EXIT"
    target_price: float | None = None,
    mode: str = "LIVE",
    telegram_token: str = "",
    telegram_chat: str = "",
) -> Alert:
    """Format and send Telegram notification for Target / SL / Exit events."""
    tag = "" if mode == "LIVE" else "[DEMO - SYNTHETIC DATA]\n"
    ts_str = to_ist(now).strftime("%Y-%m-%d %H:%M:%S IST")

    if event_type == "T1_HIT":
        text = (
            f"{tag}🎯 TARGET 1 HIT! (+1.5%)\n\n"
            f"Symbol: {symbol}\n"
            f"Company: {name}\n"
            f"Time: {ts_str}\n"
            f"Current LTP: ₹{ltp:,.2f} ({change_pct:+.2f}%)\n"
            f"Entry Price: ₹{entry_price:,.2f}\n"
            f"Target 1: ₹{target_price:,.2f} ✅\n"
            f"Trade Profit: +{pnl_pct}%\n\n"
            f"🛡️ TRAILING STOP LOSS UPDATE:\n"
            f"SL trailed to Cost (Entry: ₹{entry_price:,.2f}).\n"
            f"Trade ab 100% RISK-FREE hai!\n\n"
            f"👉 ADVICE: Partial profit book karein ya T2 (+3%) ke liye ride karein."
        )
    elif event_type == "T2_HIT":
        text = (
            f"{tag}🎯🎯 TARGET 2 HIT! (+3.0%)\n\n"
            f"Symbol: {symbol}\n"
            f"Company: {name}\n"
            f"Time: {ts_str}\n"
            f"Current LTP: ₹{ltp:,.2f} ({change_pct:+.2f}%)\n"
            f"Entry Price: ₹{entry_price:,.2f}\n"
            f"Target 2: ₹{target_price:,.2f} ✅\n"
            f"Trade Profit: +{pnl_pct}%\n\n"
            f"🛡️ TRAILING STOP LOSS UPDATE:\n"
            f"SL trailed to T1 level (₹{sl_price:,.2f}) — Profit locked in!\n\n"
            f"👉 ADVICE: 70% quantity book karein aur baaki T3 (+5%) ke liye trail karein."
        )
    elif event_type == "T3_HIT":
        text = (
            f"{tag}🎯🎯🎯 TARGET 3 HIT! (+5.0%) — NIKAL JAO!\n\n"
            f"Symbol: {symbol}\n"
            f"Company: {name}\n"
            f"Time: {ts_str}\n"
            f"Current LTP: ₹{ltp:,.2f} ({change_pct:+.2f}%)\n"
            f"Entry Price: ₹{entry_price:,.2f}\n"
            f"Target 3: ₹{target_price:,.2f} 🚀\n"
            f"Total Profit: +{pnl_pct}%\n\n"
            f"🚨 ACTION: IS STOCK SE NIKAL JAO (FULL PROFIT BOOKING)\n"
            f"Full target achieve ho chuka hai. Poori position close kar lein!"
        )
    elif event_type == "SL_HIT":
        action_desc = "Loss cut karke turant nikal jao." if ltp < entry_price else "Trailing profit book karke nikal jao."
        text = (
            f"{tag}🚨 STOP LOSS (SL) HIT — IS STOCK SE NIKAL JAO!\n\n"
            f"Symbol: {symbol}\n"
            f"Company: {name}\n"
            f"Time: {ts_str}\n"
            f"Current LTP: ₹{ltp:,.2f} ({change_pct:+.2f}%)\n"
            f"Entry Price: ₹{entry_price:,.2f}\n"
            f"SL Triggered: ₹{sl_price:,.2f}\n"
            f"P&L: {pnl_pct:+.2f}%\n\n"
            f"🛑 ACTION: IS STOCK SE TURANT NIKAL JAO (EXIT NOW)\n"
            f"{action_desc} Risk rule ke mutabiq position exit karein."
        )
    elif event_type == "VOL_EXIT":
        text = (
            f"{tag}⚠️ VOLUME DRYING UP — IS STOCK SE NIKAL JAO!\n\n"
            f"Symbol: {symbol}\n"
            f"Company: {name}\n"
            f"Time: {ts_str}\n"
            f"Current LTP: ₹{ltp:,.2f} ({change_pct:+.2f}%)\n"
            f"Entry Price: ₹{entry_price:,.2f}\n"
            f"Current P&L: {pnl_pct:+.2f}%\n\n"
            f"⚠️ REASON: 90-Second scan interval me volume momentum collapse ho gaya hai.\n"
            f"Buyers dry up ho rahe hain. Is stock se nikal jao / profit book kar lo!"
        )
    else:
        text = f"{tag}📢 TRADE UPDATE: {symbol} @ ₹{ltp:,.2f} ({pnl_pct:+.2f}%)"

    sent = send_telegram_bg(telegram_token, telegram_chat, text)
    a = Alert(
        symbol=symbol,
        name=name,
        alert_time=now,
        mode=mode,
        ltp=ltp,
        change_pct=change_pct,
        prev_close=entry_price,
        prev_day_volume=0.0,
        expected_per_min=0.0,
        expected_cum=0.0,
        actual_volume=0.0,
        volume_diff=0.0,
        spike_ratio=0.0,
        message=text,
        telegram_sent=sent,
        trade_date=to_ist(now).date().isoformat(),
    )
    session.add(a)
    session.flush()
    return a
