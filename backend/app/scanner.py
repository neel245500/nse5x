"""Scanner: orchestrates universe/reference caching, quote fetch, metrics, persistence, alerts."""
from __future__ import annotations

import logging
import threading
from datetime import date, datetime, time, timedelta, timezone
from typing import Callable, Optional

from sqlalchemy import select

from .alerts import maybe_alert, maybe_confluence_alert, maybe_ema_alert, notify_trade_event
from .config import Settings
from .conviction_ranking import calculate_blast_conviction_score, rank_and_filter_candidates
from .ema_strategy import EmaStrategyScanner, evaluate_confluence
from .engine import IST, compute_metrics, elapsed_market_minutes, now_ist, to_ist
from .models import Instrument, PaperTrade, Reference, ScanRun, Snapshot
from .moneyflow_orderblock import analyze_stock_blast_and_moneyflow
from .papertrading import PaperTradingManager, compute_order_flow_target_sl
from .providers.base import InstrumentInfo, MarketDataProvider, ProviderError, Quote
from .trading_calendar import TradingCalendar, in_scan_window, market_status

log = logging.getLogger(__name__)


def _t(s: str) -> time:
    return time.fromisoformat(s)


class Scanner:
    def __init__(self, provider: MarketDataProvider, session_factory, cfg: Settings,
                 calendar: TradingCalendar, on_update: Optional[Callable[[dict], None]] = None):
        self.provider, self.sf, self.cfg, self.cal = provider, session_factory, cfg, calendar
        self.on_update = on_update
        self.lock = threading.Lock()  # prevents overlapping scans (in addition to APScheduler max_instances=1)
        self.instruments: dict[str, InstrumentInfo] = {}
        self.ref: dict[str, tuple[Optional[float], Optional[float]]] = {}
        self.ref_date: Optional[str] = None
        self.rows: dict[str, dict] = {}
        self.positions: dict[str, dict] = {}
        self.status = "PAUSED"            # RUNNING / PAUSED / ERROR
        self.last_error = ""
        self.last_scan_at: Optional[datetime] = None
        self.last_scan_ok: Optional[bool] = None
        self.next_scan_at: Optional[datetime] = None
        self.stats = {"eligible": 0, "above_price": 0, "change_ok": 0, "spike_5x": 0, "stale": 0, "alerts_today": 0}
        self.effective_as_of: Optional[datetime] = None
        self.simulated_clock = False
        self._boot = now_ist()
        self.papertrader = PaperTradingManager(session_factory, on_trade_event=self._on_paper_event)
        self.ema_scanner = EmaStrategyScanner(session_factory, provider=provider, instruments=self.instruments)
        from .nifty_oi_engine import NiftyOIEngine
        self.nifty_oi = NiftyOIEngine(self.provider)

    def _on_paper_event(self, evt: dict):
        if self.on_update:
            try:
                self.on_update(self.status_dict() | {"type": "paper_event", "paper": evt})
            except Exception:
                log.exception("Paper event broadcast failed")

    # ---------------------------------------------------------------- clock
    def effective_now(self) -> tuple[datetime, bool]:
        """Real IST now. In DEMO mode outside the session (and demo_force_open) a simulated clock at
        10x speed starting 10:00 is used so the UI can be exercised at any hour. Flagged to the UI."""
        real = now_ist()
        start, end = _t(self.cfg.scan_start), _t(self.cfg.scan_end)
        if self.provider.mode == "DEMO" and self.cfg.demo_force_open and not in_scan_window(real, self.cal, start, end):
            base = datetime.combine(real.date(), time(10, 0), tzinfo=IST)
            sim = base + (real - self._boot) * 10
            close = datetime.combine(real.date(), time(15, 29, 59), tzinfo=IST)
            return min(sim, close), True
        return real, False

    def should_scan(self) -> bool:
        if self.provider.mode == "DEMO" and self.cfg.demo_force_open:
            return True
        return in_scan_window(now_ist(), self.cal, _t(self.cfg.scan_start), _t(self.cfg.scan_end))

    # ---------------------------------------------------------------- reference data
    def ensure_universe_and_reference(self, as_of: datetime) -> None:
        today = as_of.date()
        key = today.isoformat()
        if self.ref_date == key and self.instruments:
            return
        if self.ref_date is not None and self.ref_date != key:
            log.info("New trading day detected (%s -> %s). Executing automated session rollover...", self.ref_date, key)
            self.on_new_trading_day(key)
        with self.sf() as s:
            # Prioritize active instruments (NIFTY 500 / Curated Universe)
            rows = s.execute(select(Instrument).where(Instrument.active == True)).scalars().all()  # noqa: E712
            if rows and len(rows) <= 600:
                self.instruments = {r.symbol: InstrumentInfo(r.symbol, r.name, r.token, r.isin) for r in rows}
            else:
                uni = self.provider.fetch_universe()
                if not uni:
                    raise ProviderError("empty instrument universe")
                self.instruments = {i.symbol: i for i in uni}
                uni_syms = {i.symbol for i in uni}
                with self.sf.begin() as s_up:
                    all_inst = s_up.execute(select(Instrument)).scalars().all()
                    for inst in all_inst:
                        inst.active = (inst.symbol in uni_syms)
                    existing = {inst.symbol for inst in all_inst}
                    s_up.add_all([Instrument(symbol=i.symbol, name=i.name, token=i.token, isin=i.isin,
                                             active=True, updated_at=datetime.now(timezone.utc))
                                 for i in uni if i.symbol not in existing])

        with self.sf() as s:
            inst_syms = list(self.instruments.keys())
            cached = s.execute(select(Reference).where(Reference.trade_date == key, Reference.symbol.in_(inst_syms))).scalars().all()
        if len(cached) < 0.5 * len(self.instruments):
            prev = self.cal.previous_trading_day(today)
            log.info("Fetching previous-session reference for %s (prev session %s)", key, prev)
            data = self.provider.fetch_reference(list(self.instruments.values()), prev)
            cached_syms = {r.symbol for r in cached}
            with self.sf.begin() as s:
                s.add_all([Reference(symbol=sym, trade_date=key, prev_close=r.prev_close,
                                     prev_day_volume=r.prev_day_volume, prev_session_date=r.prev_session_date)
                           for sym, r in data.items() if sym not in cached_syms])
            cached = [Reference(symbol=k, trade_date=key, prev_close=v.prev_close,
                                prev_day_volume=v.prev_day_volume) for k, v in data.items()]
        self.ref = {r.symbol: (r.prev_close, r.prev_day_volume) for r in cached}
        self.ref_date = key
        log.info("Active universe ready: %d NIFTY instruments with reference", len(self.instruments))
        if hasattr(self, "ema_scanner") and self.ema_scanner:
            self.ema_scanner.instruments = self.instruments
            self.ema_scanner.provider = self.provider

    def on_new_trading_day(self, new_date: str) -> None:
        """Automated daily rollover (Naya Din, Naya Trade):
        1. Clears in-memory stock rows & previous day's metrics.
        2. Closes and squares off any lingering previous day positions.
        3. Cleans previous paper trades so the new day starts fresh at ₹0.00 P&L.
        4. Broadcasts WebSocket event to frontend to refresh UI.
        """
        log.info("Automated daily reset executing for date %s (IST)", new_date)
        try:
            self.rows.clear()
        except Exception as e:
            log.warning("Notice clearing scanner rows: %s", e)

        try:
            self.papertrader.close_all_positions(as_of=now_ist())
        except Exception as e:
            log.warning("Notice during daily square-off: %s", e)

        try:
            self.papertrader.reset_account()
        except Exception as e:
            log.warning("Notice during paper account reset: %s", e)

        if self.on_update:
            try:
                self.on_update(self.status_dict() | {"type": "daily_reset", "date": new_date})
            except Exception:
                pass

    def warm_reference(self) -> None:
        """Pre-market job: load universe + previous-session reference so the 09:16 scan is not delayed
        (Kite historical API is rate-limited to 3 req/s, i.e. several minutes for ~2,000 stocks)."""
        if not self.cal.is_trading_day(now_ist().date()):
            return
        with self.lock:
            try:
                self.ensure_universe_and_reference(now_ist())
            except Exception:
                log.exception("reference warm-up failed; the first scan will retry")

    # ---------------------------------------------------------------- one scan
    def run_scan(self) -> bool:
        if not self.lock.acquire(blocking=False):
            log.warning("Previous scan still running; skipping this tick")
            return False
        started = datetime.now(timezone.utc)
        run_id = None
        try:
            as_of, simulated = self.effective_now()
            self.simulated_clock = simulated
            self.effective_as_of = as_of
            with self.sf.begin() as s:
                run = ScanRun(started_at=started, mode=self.provider.mode)
                s.add(run)
                s.flush()
                run_id = run.id
            self.status = "RUNNING"
            self.ensure_universe_and_reference(as_of)
            symbols = list(self.instruments)
            open_syms = self.papertrader.get_open_trade_symbols()
            all_syms = list(symbols) + [s for s in open_syms if s not in self.instruments]
            quotes = self.provider.fetch_quotes(all_syms, as_of)
            n_stale = self._process(run_id, as_of, quotes)
            with self.sf.begin() as s:
                run = s.get(ScanRun, run_id)
                run.finished_at = datetime.now(timezone.utc)
                run.ok, run.n_symbols, run.n_quotes, run.n_stale = True, len(symbols), len(quotes), n_stale
            self.last_scan_at, self.last_scan_ok, self.last_error = datetime.now(IST), True, ""
            self.status = "RUNNING"
            self._notify()
            return True
        except Exception as e:  # recoverable: next tick tries again
            log.exception("scan failed")
            self.last_error = f"{type(e).__name__}: {e}"
            self.last_scan_ok = False
            self.status = "ERROR"
            if run_id is not None:
                with self.sf.begin() as s:
                    run = s.get(ScanRun, run_id)
                    if run:
                        run.finished_at, run.ok, run.error = datetime.now(timezone.utc), False, self.last_error[:500]
            self._notify()
            return False
        finally:
            self.lock.release()

    def _process(self, run_id: int, as_of: datetime, quotes: dict[str, Quote]) -> int:
        cfg = self.cfg
        elapsed = elapsed_market_minutes(as_of, cfg.session_minutes)
        trade_date = as_of.date().isoformat()
        snaps, rows, n_stale = [], {}, 0
        new_alerts = []
        paper_order_queue = []
        with self.sf.begin() as s:
            for sym, ins in self.instruments.items():
                q = quotes.get(sym)
                pc, pv = self.ref.get(sym, (None, None))
                if q and pc is None:
                    pc = q.prev_close  # fallback only for price change; volume reference stays missing
                ltp = q.ltp if q else None
                vol = q.volume if q else None
                qt = q.quote_time if q else None
                stale = (q is None or qt is None or (as_of - to_ist(qt)).total_seconds() > cfg.stale_quote_seconds)
                if stale:
                    n_stale += 1
                m = compute_metrics(ltp, pc, pv, vol, elapsed, stale=stale, min_price=cfg.min_price,
                                    min_change_pct=cfg.min_change_pct, spike_multiple=cfg.spike_multiple,
                                    session_minutes=cfg.session_minutes)

                # --- 90-Second Interval Comparison Logic ---
                prev_row = self.rows.get(sym)
                prev_vol = prev_row.get("actual_volume") if prev_row else None
                prev_ltp = prev_row.get("ltp") if prev_row else None
                prev_ratio = prev_row.get("spike_ratio") if prev_row else None

                # Volume added in this 90-second interval
                vol_90s = None
                if vol is not None and prev_vol is not None and vol >= prev_vol:
                    vol_90s = int(vol - prev_vol)

                # Expected volume for 90 seconds (1.5 minutes)
                expected_90s = round(m.expected_per_min * 1.5, 1) if m.expected_per_min else None

                # Spike multiple specifically in the last 90 seconds
                spike_90s = None
                if vol_90s is not None and expected_90s and expected_90s > 0:
                    spike_90s = round(vol_90s / expected_90s, 2)

                # Price change in the last 90 seconds
                price_change_90s = None
                price_change_90s_pct = None
                if ltp is not None and prev_ltp is not None:
                    price_change_90s = round(ltp - prev_ltp, 2)
                    if prev_ltp > 0:
                        price_change_90s_pct = round((ltp - prev_ltp) / prev_ltp * 100.0, 2)

                # Detect 90s Volume Trend
                if spike_90s is not None:
                    if spike_90s >= 5.0:
                        vol_trend = "EXPANDING 🚀"
                    elif spike_90s >= 2.0:
                        vol_trend = "STABLE ➡️"
                    elif spike_90s < 1.0:
                        vol_trend = "DRYING UP ⚠️"
                    else:
                        vol_trend = "SLOWING ⚠️"
                elif m.spike_ratio and prev_ratio:
                    if m.spike_ratio >= prev_ratio * 1.03:
                        vol_trend = "EXPANDING 🚀"
                    elif m.spike_ratio <= prev_ratio * 0.93:
                        vol_trend = "DRYING UP ⚠️"
                    else:
                        vol_trend = "STABLE ➡️"
                else:
                    vol_trend = "EXPANDING 🚀" if m.spike_ratio and m.spike_ratio >= 5.0 else ("STABLE ➡️" if m.spike_ratio else "-")

                # --- Order Flow & Market Depth Liquidity Walls ("Kis price par jyada hai") ---
                buy_qty = getattr(q, "buy_quantity", None) if q else None
                sell_qty = getattr(q, "sell_quantity", None) if q else None
                vwap_val = getattr(q, "vwap", None) if q else None
                depth_val = getattr(q, "depth", None) if q else None

                of_data = compute_order_flow_target_sl(
                    ltp=ltp or 0.0,
                    vwap=vwap_val,
                    buy_quantity=buy_qty,
                    sell_quantity=sell_qty,
                    depth=depth_val,
                    spike_ratio=m.spike_ratio,
                    base_target_pct=2.0,
                    base_sl_pct=1.0,
                )

                imbalance_pct = of_data["imbalance_pct"]
                max_bid_price = of_data["max_bid_price"]
                max_bid_qty = of_data["max_bid_qty"]
                max_ask_price = of_data["max_ask_price"]
                max_ask_qty = of_data["max_ask_qty"]

                # Target & SL: Calculated dynamically from Order Flow & Liquidity Walls
                t1 = of_data["target_price"] if ltp else None
                t2 = round(ltp * 1.030, 2) if ltp else None
                t3 = round(ltp * 1.050, 2) if ltp else None
                initial_sl = of_data["sl_price"] if ltp else None

                entry_price = ltp
                current_sl = initial_sl
                sl_type = f"OF SL (-{of_data['sl_pct']}%)"
                pnl_pct = 0.0
                target_status = f"Aiming T1 (₹{t1:,.2f})" if t1 else "Aiming T1"
                action_signal = "-"
                action_type = "NONE"
                action_color = "neutral"
                should_exit = False

                pos = self.positions.get(sym)

                # When 5X alert conditions pass, track as active position
                if m.all_passed and not pos and ltp:
                    pos = {
                        "symbol": sym,
                        "entry_price": ltp,
                        "entry_time": as_of.isoformat(),
                        "entry_spike": m.spike_ratio,
                        "initial_sl": initial_sl,
                        "trailing_sl": initial_sl,
                        "sl_type": sl_type,
                        "target_1": t1,
                        "target_2": t2,
                        "target_3": t3,
                        "peak_price": ltp,
                        "peak_spike": m.spike_ratio,
                        "status": "ACTIVE",
                        "order_flow": of_data,
                    }
                    self.positions[sym] = pos

                if pos and ltp:
                    entry_price = pos["entry_price"]
                    t1, t2, t3 = pos["target_1"], pos["target_2"], pos["target_3"]
                    if ltp > pos.get("peak_price", ltp):
                        pos["peak_price"] = ltp
                    if m.spike_ratio and m.spike_ratio > pos.get("peak_spike", 0):
                        pos["peak_spike"] = m.spike_ratio

                    # Dynamic Trailing Stop Loss
                    peak = pos.get("peak_price", ltp)
                    if peak >= t2:
                        pos["trailing_sl"] = max(pos.get("trailing_sl", t1), t1)
                        pos["sl_type"] = "TRAIL T1 (+1.5%)"
                    elif peak >= t1:
                        pos["trailing_sl"] = max(pos.get("trailing_sl", entry_price), entry_price)
                        pos["sl_type"] = "TRAIL COST (0%)"
                    else:
                        pos["trailing_sl"] = pos.get("initial_sl", initial_sl)
                        pos["sl_type"] = "INITIAL (-1%)"

                    current_sl = pos["trailing_sl"]
                    sl_type = pos["sl_type"]
                    pnl_pct = round(((ltp - entry_price) / entry_price) * 100.0, 2) if entry_price else 0.0

                    # Target progress
                    if ltp >= t3:
                        target_status = "T3 HIT (+5.0%) 🎯🎯🎯"
                    elif ltp >= t2:
                        target_status = "T2 HIT (+3.0%) 🎯🎯"
                    elif ltp >= t1:
                        target_status = "T1 HIT (+1.5%) 🎯"
                    else:
                        target_status = f"Aiming T1 (₹{t1:,.2f})"

                    # --- EVALUATE SL & EXIT SIGNALS ("NIKAL JAO") ---
                    if ltp <= current_sl:
                        should_exit = True
                        action_type = "EXIT_SL"
                        action_color = "danger"
                        if current_sl < entry_price:
                            action_signal = f"🚨 SL HIT (@ ₹{current_sl:,.2f}) — IS STOCK SE NIKAL JAO! (EXIT NOW)"
                        else:
                            action_signal = f"🎯 TRAIL SL HIT (@ ₹{current_sl:,.2f}) — NIKAL JAO / PROFIT BOOK (+{pnl_pct}%)"
                        pos["status"] = "EXITED_SL"
                    elif ltp >= t3:
                        should_exit = True
                        action_type = "EXIT_TARGET"
                        action_color = "profit"
                        action_signal = f"🎯 TARGET 3 ACHIEVED (+5%) — NIKAL JAO! FULL PROFIT BOOK (@ ₹{ltp:,.2f})"
                        pos["status"] = "EXITED_T3"
                    elif vol_trend in ("DRYING UP ⚠️", "SLOWING ⚠️") and (pnl_pct >= 0.8 or (price_change_90s and price_change_90s < 0)):
                        should_exit = True
                        action_type = "EXIT_VOLUME"
                        action_color = "warning"
                        action_signal = f"⚠️ VOLUME KHATAM / DRYING UP — IS STOCK SE NIKAL JAO (@ ₹{ltp:,.2f}, +{pnl_pct}%)"
                    elif ltp >= t2:
                        action_type = "RIDE_T3"
                        action_color = "ride"
                        action_signal = f"🎯 T2 HIT (+{pnl_pct}%) — TRAIL SL TO ₹{current_sl:,.2f} YA NIKAL JAO"
                    elif ltp >= t1:
                        action_type = "RIDE_T2"
                        action_color = "ride"
                        action_signal = f"🎯 T1 HIT (+{pnl_pct}%) — SL COST PE TRAIL (₹{entry_price:,.2f}) — RIDE TO T2"
                    else:
                        action_type = "HOLD"
                        action_color = "buy"
                        action_signal = f"🚀 5X VOLUME ACTIVE — HOLD / RIDE (Target: ₹{t1:,.2f} | SL: ₹{current_sl:,.2f})"

                    # --- Telegram Alerts on Target Hit, SL Hit & Exit ---
                    if ltp >= t3 and not pos.get("t3_notified"):
                        pos["t3_notified"] = True
                        ev = notify_trade_event(
                            s, symbol=sym, name=ins.name, now=as_of, ltp=ltp,
                            change_pct=m.change_pct or 0.0, entry_price=entry_price,
                            sl_price=current_sl, pnl_pct=pnl_pct, event_type="T3_HIT",
                            target_price=t3, mode=self.provider.mode,
                            telegram_token=cfg.telegram_bot_token, telegram_chat=cfg.telegram_chat_id
                        )
                        if ev:
                            new_alerts.append(ev.message)
                    elif ltp >= t2 and not pos.get("t2_notified"):
                        pos["t2_notified"] = True
                        ev = notify_trade_event(
                            s, symbol=sym, name=ins.name, now=as_of, ltp=ltp,
                            change_pct=m.change_pct or 0.0, entry_price=entry_price,
                            sl_price=t1, pnl_pct=pnl_pct, event_type="T2_HIT",
                            target_price=t2, mode=self.provider.mode,
                            telegram_token=cfg.telegram_bot_token, telegram_chat=cfg.telegram_chat_id
                        )
                        if ev:
                            new_alerts.append(ev.message)
                    elif ltp >= t1 and not pos.get("t1_notified"):
                        pos["t1_notified"] = True
                        ev = notify_trade_event(
                            s, symbol=sym, name=ins.name, now=as_of, ltp=ltp,
                            change_pct=m.change_pct or 0.0, entry_price=entry_price,
                            sl_price=entry_price, pnl_pct=pnl_pct, event_type="T1_HIT",
                            target_price=t1, mode=self.provider.mode,
                            telegram_token=cfg.telegram_bot_token, telegram_chat=cfg.telegram_chat_id
                        )
                        if ev:
                            new_alerts.append(ev.message)

                    if ltp <= current_sl and not pos.get("sl_notified") and pos.get("status") == "EXITED_SL":
                        pos["sl_notified"] = True
                        ev = notify_trade_event(
                            s, symbol=sym, name=ins.name, now=as_of, ltp=ltp,
                            change_pct=m.change_pct or 0.0, entry_price=entry_price,
                            sl_price=current_sl, pnl_pct=pnl_pct, event_type="SL_HIT",
                            mode=self.provider.mode,
                            telegram_token=cfg.telegram_bot_token, telegram_chat=cfg.telegram_chat_id
                        )
                        if ev:
                            new_alerts.append(ev.message)

                    if should_exit and action_type == "EXIT_VOLUME" and not pos.get("vol_exit_notified"):
                        pos["vol_exit_notified"] = True
                        pos["status"] = "EXITED_VOL"
                        ev = notify_trade_event(
                            s, symbol=sym, name=ins.name, now=as_of, ltp=ltp,
                            change_pct=m.change_pct or 0.0, entry_price=entry_price,
                            sl_price=current_sl, pnl_pct=pnl_pct, event_type="VOL_EXIT",
                            mode=self.provider.mode,
                            telegram_token=cfg.telegram_bot_token, telegram_chat=cfg.telegram_chat_id
                        )
                        if ev:
                            new_alerts.append(ev.message)

                elif m.all_passed:
                    action_type = "BUY"
                    action_color = "buy"
                    action_signal = f"🚀 5X BUY ALERT (T1: ₹{t1:,.2f} | SL: ₹{initial_sl:,.2f})"
                    current_sl = initial_sl
                    target_status = f"Target 1: ₹{t1:,.2f}"
                elif getattr(m, "sell_all_passed", False):
                    action_type = "SELL"
                    action_color = "sell"
                    t1_short = round(ltp * (1.0 - 0.0125), 2)
                    sl_short = round(ltp * (1.0 + 0.0090), 2)
                    action_signal = f"🔻 5X SHORT BREAKDOWN (T1: ₹{t1_short:,.2f} | SL: ₹{sl_short:,.2f})"
                    current_sl = sl_short
                    target_status = f"Short T1: ₹{t1_short:,.2f}"

                snaps.append(Snapshot(
                    scan_id=run_id, symbol=sym, scan_time=as_of, quote_time=qt, ltp=ltp, prev_close=pc,
                    change_pct=m.change_pct, prev_day_volume=pv, expected_cum=m.expected_cum, actual_volume=vol,
                    spike_ratio=m.spike_ratio, elapsed_minutes=elapsed, price_ok=m.price_ok, change_ok=m.change_ok,
                    volume_ok=m.volume_ok, all_passed=m.all_passed, stale=stale, trade_date=trade_date))
                alert_side = "SELL" if getattr(m, "sell_all_passed", False) else "BUY"
                alert = maybe_alert(s, symbol=sym, name=ins.name, now=as_of, m=m, mode=self.provider.mode,
                    dedup_minutes=cfg.alert_dedup_minutes,
                    telegram_token=cfg.telegram_bot_token, telegram_chat=cfg.telegram_chat_id,
                    side=alert_side)
                if alert:
                    new_alerts.append(alert.message)
                    paper_order_queue.append({
                        "symbol": sym,
                        "name": ins.name,
                        "ltp": alert.ltp,
                        "spike_ratio": alert.spike_ratio,
                        "order_flow": of_data,
                        "side": alert_side,
                    })
                d = m.to_dict()
                d.update(
                    symbol=sym, name=ins.name, stale=stale, quote_time=to_ist(qt).isoformat() if qt else None,
                    scan_time=as_of.isoformat(), alerted_now=bool(alert),
                    signal="5X ALERT" if m.all_passed else ("STALE" if stale else ("NO DATA" if not m.data_ok else "-")),
                    # 90s interval compare metrics
                    vol_90s=vol_90s,
                    expected_90s=expected_90s,
                    spike_90s=spike_90s,
                    price_change_90s=price_change_90s,
                    price_change_90s_pct=price_change_90s_pct,
                    vol_trend=vol_trend,
                    # Targets, Stop Loss & Exit advice
                    entry_price=entry_price,
                    stop_loss=current_sl,
                    sl_type=sl_type,
                    target_1=t1,
                    target_2=t2,
                    target_3=t3,
                    target_status=target_status,
                    pnl_pct=pnl_pct,
                    action_signal=action_signal,
                    action_type=action_type,
                    action_color=action_color,
                    should_exit=should_exit,
                    # Order Flow & Liquidity Walls ("Kis price par jyada hai")
                    order_flow_imbalance=imbalance_pct,
                    vwap=vwap_val,
                    max_bid_price=max_bid_price,
                    max_bid_qty=max_bid_qty,
                    max_ask_price=max_ask_price,
                    max_ask_qty=max_ask_qty,
                    target_reason=of_data.get("target_reason"),
                    sl_reason=of_data.get("sl_reason"),
                    # Real exchange metrics
                    open=getattr(q, "open", None),
                    high=getattr(q, "high", None),
                    low=getattr(q, "low", None),
                    change_val=getattr(q, "change", None),
                    market_cap=getattr(q, "market_cap", None),
                )
                rows[sym] = d
            s.bulk_save_objects(snaps)
            from .models import Alert
            n_today = s.query(Alert).filter(Alert.trade_date == trade_date).count()
        self.rows = rows

        # --- 21 / 44 / 200 EMA + RSI Live Market Scanner & Dual Confluence Engine ---
        try:
            raw_rows = list(rows.values())
            raw_rows.sort(key=lambda r: (
                r.get("all_passed", False),
                (r.get("spike_ratio") or 0.0),
                (r.get("actual_volume") or 0.0),
            ), reverse=True)
            candidate_stocks = raw_rows[:40]

            # Ensure all alerted stocks in paper_order_queue are included in candidate_stocks
            po_syms = {po["symbol"] for po in paper_order_queue}
            for sym in po_syms:
                if sym in rows and not any(c.get("symbol") == sym for c in candidate_stocks):
                    candidate_stocks.append(rows[sym])

            # Scan historical EMA & RSI setups
            self.ema_scanner.scan_universe(candidate_stocks, force_refresh=False, timeframe="15minute")

            # Evaluate Dual Confluence for all candidate stocks
            queued_syms = {po["symbol"] for po in paper_order_queue}
            with self.sf.begin() as s:
                for sym in [c["symbol"] for c in candidate_stocks if "symbol" in c]:
                    r_data = rows.get(sym)
                    if not r_data:
                        continue
                    sig_obj = self.ema_scanner.cache.get(sym)
                    conf = evaluate_confluence(
                        symbol=sym,
                        name=r_data.get("name", sym),
                        ltp=r_data.get("ltp") or 0.0,
                        spike_ratio=r_data.get("spike_ratio") or 0.0,
                        change_pct=r_data.get("change_pct") or 0.0,
                        vol_trend=r_data.get("vol_trend", ""),
                        ema_res=sig_obj,
                        order_flow=r_data,
                    )
                    r_data["is_confluence"] = conf["is_confluence"]
                    r_data["confluence_signal"] = conf["signal"]
                    r_data["confluence_score"] = conf["confluence_score"]
                    r_data["defense_sl"] = conf["defense_sl"]

                    # If dual confluence confirmed, send Confluence Telegram Alert
                    if conf["is_confluence"]:
                        conf_alert = maybe_confluence_alert(
                            s,
                            symbol=sym,
                            name=r_data.get("name", sym),
                            now=as_of,
                            conf=conf,
                            ltp=r_data.get("ltp") or 0.0,
                            change_pct=r_data.get("change_pct") or 0.0,
                            mode=self.provider.mode,
                            dedup_minutes=self.cfg.alert_dedup_minutes,
                            telegram_token=self.cfg.telegram_bot_token,
                            telegram_chat=self.cfg.telegram_chat_id,
                        )
                        if conf_alert:
                            new_alerts.append(conf_alert.message)
                            log.info("🔥 DUAL CONFLUENCE ALERT TRIGGERED: %s %s (Telegram sent: %s)",
                                     sym, conf["signal"], conf_alert.telegram_sent)
                            if sym not in queued_syms:
                                paper_order_queue.append({
                                    "symbol": sym,
                                    "name": r_data.get("name", sym),
                                    "ltp": r_data.get("ltp") or 0.0,
                                    "spike_ratio": r_data.get("spike_ratio") or 0.0,
                                    "order_flow": r_data,
                                })
                                queued_syms.add(sym)

                    # Also send EMA alert if 4/4 score
                    if sig_obj and (sig_obj.all_passed or sig_obj.checklist_score >= 4 or sig_obj.is_pullback):
                        ema_alert = maybe_ema_alert(
                            s,
                            symbol=sym,
                            name=r_data.get("name", sym),
                            now=as_of,
                            res=sig_obj,
                            mode=self.provider.mode,
                            dedup_minutes=self.cfg.alert_dedup_minutes,
                            telegram_token=self.cfg.telegram_bot_token,
                            telegram_chat=self.cfg.telegram_chat_id,
                        )
                        if ema_alert:
                            new_alerts.append(ema_alert.message)
                            log.info("EMA LIVE ALERT TRIGGERED: %s %s (Telegram sent: %s)",
                                     sym, sig_obj.action_label, ema_alert.telegram_sent)
                            if sym not in queued_syms:
                                paper_order_queue.append({
                                    "symbol": sym,
                                    "name": r_data.get("name", sym),
                                    "ltp": r_data.get("ltp") or 0.0,
                                    "spike_ratio": r_data.get("spike_ratio") or 0.0,
                                    "order_flow": r_data,
                                })
                                queued_syms.add(sym)
        except Exception as e:
            log.exception("EMA / Confluence live scanning failed: %s", e)

        # Collect candidate pool for ranking
        candidate_pool: list[dict] = []
        queued_syms = set()

        for po in paper_order_queue:
            sym = po["symbol"]
            if sym not in queued_syms:
                queued_syms.add(sym)
                candidate_pool.append(po)

        for sym, r_data in rows.items():
            is_breakdown = r_data.get("sell_all_passed", False) and (r_data.get("spike_ratio") or 0) >= 3.5
            is_breakout = (r_data.get("is_confluence") or (r_data.get("all_passed") and (r_data.get("spike_ratio") or 0) >= 3.5))
            if (is_breakout or is_breakdown) and sym not in queued_syms:
                queued_syms.add(sym)
                candidate_pool.append({
                    "symbol": sym,
                    "name": r_data.get("name", sym),
                    "ltp": r_data.get("ltp") or 0.0,
                    "spike_ratio": r_data.get("spike_ratio") or 0.0,
                    "order_flow": r_data,
                    "side": "SELL" if is_breakdown else "BUY",
                })

        # Enrich each candidate with Confluence and Moneyflow Blast analysis
        enriched_candidates = []
        for po in candidate_pool:
            sym = po["symbol"]
            r_data = rows.get(sym, {})
            sig_obj = self.ema_scanner.cache.get(sym)
            conf = evaluate_confluence(
                symbol=sym,
                name=po["name"],
                ltp=po["ltp"],
                spike_ratio=po["spike_ratio"],
                change_pct=r_data.get("change_pct", 0.0),
                vol_trend=r_data.get("vol_trend", ""),
                ema_res=sig_obj,
                order_flow=po["order_flow"],
            )

            # Retrieve candles for blast analysis
            cache_key = f"{sym}_15minute"
            cached_c = self.ema_scanner.candles_cache.get(cache_key) or self.ema_scanner.candles_cache.get(sym)
            if not cached_c:
                cached_c = self.ema_scanner.generate_synthetic_candles(sym, base_price=po["ltp"] or 200.0, n_bars=60)
            blast_res = analyze_stock_blast_and_moneyflow(sym, po["name"], r_data, cached_c)

            c_side = po.get("side", "BUY")
            enriched_candidates.append({
                "symbol": sym,
                "name": po["name"],
                "ltp": po["ltp"],
                "change_pct": r_data.get("change_pct", 0.0),
                "spike_ratio": po["spike_ratio"],
                "order_flow": po["order_flow"],
                "side": c_side,
                "confluence_res": conf,
                "blast_res": blast_res,
                "ema_res": sig_obj,
                "sig_dict": self.ema_scanner._result_to_dict(sig_obj) if sig_obj else None,
            })

        # Rank all candidates by Conviction Score (Paka Phatega & Aaj Upar Hi Rahega)
        ranked_picks = rank_and_filter_candidates(
            enriched_candidates,
            min_score=75,
            max_trades=6,
        )

        if ranked_picks:
            log.info("🏆 TOP-RANKED PICKS (Total %d): %s",
                     len(ranked_picks),
                     [f"#{c.rank} {c.symbol} ({c.side} {c.conviction_score}/100, {c.tier_label})" for c in ranked_picks])

        account_settings = self.papertrader.get_account_dict()
        strat_mode = account_settings.get("strategy_mode", "CONFLUENCE")

        if strat_mode == "RANKED_BLAST":
            # STRICT MODE: Only execute ranked qualified candidates with Score >= 75
            for pick in ranked_picks:
                try:
                    c_dict = next((ec for ec in enriched_candidates if ec["symbol"] == pick.symbol), None)
                    sig_dict = c_dict["sig_dict"] if c_dict else None
                    conf = c_dict["confluence_res"] if c_dict else None
                    self.papertrader.on_alert(
                        pick.symbol,
                        pick.name,
                        pick.ltp,
                        pick.spike_ratio,
                        as_of,
                        order_flow=pick.order_flow,
                        ema_res=sig_dict,
                        confluence_res=conf,
                        rank=pick.rank,
                        conviction_score=pick.conviction_score,
                        blast_res=pick,
                        side=pick.side,
                    )
                except Exception as e:
                    log.exception("Ranked Blast paper trading auto-execute error for %s: %s", pick.symbol, e)
        else:
            # Execute ranked picks first, then remaining candidates
            executed_syms = set()
            for pick in ranked_picks:
                try:
                    c_dict = next((ec for ec in enriched_candidates if ec["symbol"] == pick.symbol), None)
                    sig_dict = c_dict["sig_dict"] if c_dict else None
                    conf = c_dict["confluence_res"] if c_dict else None
                    res = self.papertrader.on_alert(
                        pick.symbol,
                        pick.name,
                        pick.ltp,
                        pick.spike_ratio,
                        as_of,
                        order_flow=pick.order_flow,
                        ema_res=sig_dict,
                        confluence_res=conf,
                        rank=pick.rank,
                        conviction_score=pick.conviction_score,
                        side=pick.side,
                    )
                    if res:
                        executed_syms.add(pick.symbol)
                except Exception as e:
                    log.exception("Paper trading auto-execute error for ranked alert %s: %s", pick.symbol, e)

            for cand in enriched_candidates:
                sym = cand["symbol"]
                if sym in executed_syms:
                    continue
                try:
                    self.papertrader.on_alert(
                        cand["symbol"],
                        cand["name"],
                        cand["ltp"],
                        cand["spike_ratio"],
                        as_of,
                        order_flow=cand["order_flow"],
                        ema_res=cand["sig_dict"],
                        confluence_res=cand["confluence_res"],
                        side=cand.get("side", "BUY"),
                    )
                except Exception as e:
                    log.exception("Paper trading auto-execute error for alert %s: %s", cand["symbol"], e)

        # Paper trading: update open positions, trail stop-loss, evaluate volume dry-up, and process automatic exits
        try:
            self.papertrader.on_tick(quotes, as_of, market_data=rows)
        except Exception as e:
            log.exception("Paper trading on_tick evaluation failed: %s", e)

        # --- NIFTY 50 Real-Time OI Options Analysis & Automated Execution ---
        try:
            nifty_analysis = self.nifty_oi.analyze_nifty_oi()
            if nifty_analysis and nifty_analysis.signal_type in ("BUY_CE", "BUY_PE"):
                self.papertrader.execute_nifty_option_trade(nifty_analysis, as_of=as_of)
        except Exception as e:
            log.exception("NIFTY OI Analysis & paper trade evaluation failed: %s", e)

        vals = list(rows.values())
        self.stats = {
            "eligible": len(vals),
            "above_price": sum(1 for r in vals if r["price_ok"]),
            "change_ok": sum(1 for r in vals if r["change_ok"]),
            "spike_5x": sum(1 for r in vals if r["volume_ok"] and r["data_ok"]),
            "stale": n_stale,
            "alerts_today": n_today,
        }
        self._new_alert_msgs = new_alerts
        return n_stale

    def _notify(self) -> None:
        if self.on_update:
            try:
                self.on_update(self.status_dict() | {"type": "scan", "new_alerts": getattr(self, "_new_alert_msgs", [])})
            except Exception:
                log.exception("on_update failed")
            self._new_alert_msgs = []

    # ---------------------------------------------------------------- status
    def status_dict(self) -> dict:
        real = now_ist()
        paper_summary = None
        if hasattr(self, "papertrader") and self.papertrader:
            try:
                paper_summary = self.papertrader.get_summary(market_data=self.rows)
            except Exception:
                pass

        return {
            "mode": self.provider.mode,
            "provider": self.provider.name,
            "timezone": "Asia/Kolkata",
            "timezone_name": "India Standard Time (IST)",
            "timezone_offset": "+05:30",
            "simulated_clock": self.simulated_clock,
            "market_status": market_status(real, self.cal),
            "calendar_loaded": self.cal.loaded,
            "now_ist": real.isoformat(),
            "effective_as_of": self.effective_as_of.isoformat() if self.effective_as_of else None,
            "scanner_status": self.status,
            "last_error": self.last_error,
            "last_scan_at": self.last_scan_at.isoformat() if self.last_scan_at else None,
            "last_scan_ok": self.last_scan_ok,
            "next_scan_at": self.next_scan_at.isoformat() if self.next_scan_at else None,
            "scan_interval_seconds": self.cfg.scan_interval_seconds,
            "stats": self.stats,
            "paper": paper_summary,
        }

    def tick_open_paper_positions(self) -> Optional[dict]:
        """High-frequency (1-second) ticker for active paper trading positions,
        NIFTY 50 spot index, option contracts, and candidate alert stocks.
        Fetches live market quotes every second, evaluates trailing SL / target exits,
        and returns updated real-time summary, positions, and live quotes.
        """
        if not hasattr(self, "papertrader"):
            return None

        # 1. Query symbols of all active OPEN positions
        with self.sf() as s:
            open_symbols = list(s.scalars(
                select(PaperTrade.symbol).where(PaperTrade.status == "OPEN").distinct()
            ).all())

        # Collect symbols to fetch quotes for
        symbols_to_fetch = list(open_symbols)

        # Always include NIFTY 50 spot index
        if "NIFTY 50" not in symbols_to_fetch:
            symbols_to_fetch.append("NIFTY 50")

        # Include recommended NIFTY option strike if available
        opt_sym = None
        if hasattr(self, "nifty_oi") and self.nifty_oi and self.nifty_oi.last_analysis:
            opt_sym = getattr(self.nifty_oi.last_analysis, "recommended_tradingsymbol", None)
            if opt_sym and opt_sym not in symbols_to_fetch:
                symbols_to_fetch.append(opt_sym)

        # Include top 25 high-conviction & active candidates from rows for 1-second live ticker
        if hasattr(self, "rows") and self.rows:
            sorted_syms = sorted(
                self.rows.keys(),
                key=lambda s: (
                    1 if self.rows[s].get("all_passed") else 0,
                    float(self.rows[s].get("spike_ratio") or 0.0)
                ),
                reverse=True,
            )
            for s_sym in sorted_syms[:25]:
                if s_sym not in symbols_to_fetch:
                    symbols_to_fetch.append(s_sym)

        as_of = now_ist()
        quotes: dict[str, Quote] = {}

        # 2. In LIVE Kite mode, fetch fresh quotes from Kite API
        if self.provider.mode == "LIVE" and getattr(self.provider, "auth_failed", False) is False:
            try:
                # Fast single batch quote for symbols (<= 200 symbols per req, <= 1 req/s Kite limit)
                quotes = self.provider.fetch_quotes(symbols_to_fetch, as_of)
            except Exception as e:
                log.debug("1s paper quote fetch warning: %s", e)

        # 3. For any requested symbol not in quotes (or in DEMO mode / outside session),
        # keep last known quote with realistic micro-fluctuations so numbers change dynamically every second
        for sym in symbols_to_fetch:
            q = quotes.get(sym)
            if not q or q.ltp is None:
                existing_ltp = None
                if sym in self.rows and self.rows[sym].get("ltp"):
                    existing_ltp = float(self.rows[sym]["ltp"])
                elif hasattr(self, "papertrader") and sym in self.papertrader._last_known_quotes:
                    existing_ltp = float(self.papertrader._last_known_quotes[sym])
                elif sym == "NIFTY 50" and hasattr(self, "nifty_oi") and self.nifty_oi and self.nifty_oi.last_analysis:
                    existing_ltp = float(self.nifty_oi.last_analysis.spot_price or 25600.0)
                elif opt_sym and sym == opt_sym and hasattr(self, "nifty_oi") and self.nifty_oi and self.nifty_oi.last_analysis:
                    existing_ltp = float(self.nifty_oi.last_analysis.entry_premium or 110.0)

                if existing_ltp is not None:
                    if self.provider.mode == "DEMO" or not in_scan_window(as_of, self.cal, _t(self.cfg.scan_start), _t(self.cfg.scan_end)):
                        import random
                        delta_pct = random.uniform(-0.08, 0.10) if sym != "NIFTY 50" else random.uniform(-0.02, 0.02)
                        new_ltp = round(existing_ltp * (1.0 + delta_pct / 100.0), 2)
                        quotes[sym] = Quote(symbol=sym, ltp=new_ltp, volume=None, quote_time=as_of)
                    else:
                        quotes[sym] = Quote(symbol=sym, ltp=existing_ltp, volume=None, quote_time=as_of)

        if not quotes:
            return None

        # 4. Synchronize market_data / rows and last known quotes
        for sym, q in quotes.items():
            if q.ltp is not None:
                if hasattr(self, "papertrader"):
                    self.papertrader._last_known_quotes[sym] = q.ltp
                if sym in self.rows:
                    self.rows[sym]["ltp"] = q.ltp

        # Synchronize NIFTY spot & option premium in nifty_oi
        if hasattr(self, "nifty_oi") and self.nifty_oi and self.nifty_oi.last_analysis:
            spot_q = quotes.get("NIFTY 50") or quotes.get("NSE:NIFTY 50")
            if spot_q and spot_q.ltp is not None:
                self.nifty_oi.last_analysis.spot_price = spot_q.ltp
            if opt_sym:
                opt_q = quotes.get(opt_sym) or quotes.get(f"NFO:{opt_sym}")
                if opt_q and opt_q.ltp is not None:
                    self.nifty_oi.last_analysis.entry_premium = opt_q.ltp

        # 5. Evaluate open positions trailing SL, target hits, exits
        closed_events = self.papertrader.on_tick(quotes, as_of, market_data=self.rows) if open_symbols else []

        # 6. Build updated live summary and positions
        summary = self.papertrader.get_summary(quotes=quotes, market_data=self.rows)
        positions = self.papertrader.get_positions(quotes=quotes, market_data=self.rows)

        nifty_oi_dict = None
        if hasattr(self, "nifty_oi") and self.nifty_oi:
            try:
                nifty_oi_dict = self.nifty_oi.to_dict()
            except Exception:
                pass

        return {
            "summary": summary,
            "positions": positions,
            "closed": closed_events,
            "quotes": {s: q.ltp for s, q in quotes.items() if q.ltp is not None},
            "quotes_full": {
                s: {
                    "ltp": q.ltp,
                    "volume": q.volume,
                    "change": q.change,
                    "change_pct": q.change_pct,
                    "high": q.high,
                    "low": q.low,
                }
                for s, q in quotes.items()
                if q.ltp is not None
            },
            "nifty_oi": nifty_oi_dict,
        }
