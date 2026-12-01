"""FastAPI app: REST + WebSocket + CSV export, with APScheduler running the 90-second scan."""
from __future__ import annotations

import asyncio
import csv
import hashlib
import io
import logging
import os
import time as _pytime
import urllib.parse
from contextlib import asynccontextmanager
from datetime import datetime, time, timedelta
from typing import Optional

# Ensure strict Indian Standard Time (IST) on Linux / Cloud environments
os.environ["TZ"] = "Asia/Kolkata"
if hasattr(_pytime, "tzset"):
    _pytime.tzset()

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger
from fastapi import Depends, FastAPI, Header, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import select

from .config import Settings, get_settings
from .ema_strategy import EmaStrategyScanner
from .engine import IST, now_ist, to_ist
from .moneyflow_orderblock import SmartMoneyFlowManager
from .models import Alert, PaperAccount, PaperTrade, Snapshot, make_session_factory
from .providers.base import MarketDataProvider
from .providers.demo import DemoProvider
from .scanner import Scanner
from .trading_calendar import TradingCalendar

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)
log = logging.getLogger("nse5x")


def build_provider(cfg: Settings) -> MarketDataProvider:
    if cfg.data_mode.upper() == "LIVE":
        if cfg.provider == "kite":
            if cfg.kite_api_key and cfg.kite_access_token:
                try:
                    from .providers.kite import KiteProvider
                    return KiteProvider(cfg.kite_api_key, cfg.kite_access_token)
                except Exception as e:
                    log.warning("Kite provider initialization failed (%s); falling back to NSE Live", e)
                    from .providers.nse_live import NseLiveProvider
                    return NseLiveProvider()
            log.info("Kite API credentials not configured; using NseLiveProvider for live NSE exchange data")
            from .providers.nse_live import NseLiveProvider
            return NseLiveProvider()
        if cfg.provider in ("nse", "nse-live", "live"):
            from .providers.nse_live import NseLiveProvider
            return NseLiveProvider()
        raise RuntimeError(f"Unknown provider {cfg.provider!r}")
    return DemoProvider()


class Hub:
    """WebSocket fan-out. Scanner runs in a worker thread, so broadcasts hop onto the event loop."""
    def __init__(self):
        self.clients: set[WebSocket] = set()
        self.loop: Optional[asyncio.AbstractEventLoop] = None

    def publish(self, msg: dict):
        if not self.loop or self.loop.is_closed():
            return
        try:
            asyncio.run_coroutine_threadsafe(self._send(msg), self.loop)
        except RuntimeError:
            pass

    async def _send(self, msg: dict):
        dead = []
        for c in list(self.clients):
            try:
                await c.send_json(msg)
            except Exception:
                dead.append(c)
        for c in dead:
            self.clients.discard(c)


hub = Hub()
state: dict = {}


@asynccontextmanager
async def lifespan(app: FastAPI):
    cfg = get_settings()
    hub.loop = asyncio.get_running_loop()
    engine, sf = make_session_factory(cfg.database_url)
    provider = build_provider(cfg)
    cal = TradingCalendar.from_file(cfg.holidays_file)
    scanner = Scanner(provider, sf, cfg, cal, on_update=hub.publish)
    ema_scanner = scanner.ema_scanner
    moneyflow_mgr = SmartMoneyFlowManager(ema_scanner=ema_scanner)
    state.update(cfg=cfg, sf=sf, scanner=scanner, ema_scanner=ema_scanner, moneyflow_mgr=moneyflow_mgr)

    sched = BackgroundScheduler(timezone=IST)
    start = datetime.combine(now_ist().date(), time.fromisoformat(cfg.scan_start), tzinfo=IST)

    def tick():
        if scanner.should_scan():
            scanner.run_scan()
        else:
            scanner.status = "PAUSED"
        scanner.next_scan_at = job.next_run_time

    # Interval grid anchored at 09:16:00 IST; 86400 % 90 == 0 so the grid stays aligned every day.
    job = sched.add_job(tick, IntervalTrigger(seconds=cfg.scan_interval_seconds, start_date=start, timezone=IST),
                        max_instances=1, coalesce=True, misfire_grace_time=30, id="scan")
    sched.add_job(scanner.warm_reference, CronTrigger(day_of_week="mon-fri", hour=8, minute=30, timezone=IST),
                  id="warm", max_instances=1, coalesce=True)

    def morning_session_reset():
        log.info("Executing 09:00:00 IST Morning Pre-Market Clean-Up (Naya Din Naya Trade)...")
        if scanner:
            scanner.on_new_trading_day(now_ist().strftime("%Y-%m-%d"))

    def market_eod_squareoff():
        log.info("Executing 15:15:00 IST End-of-Day Intraday Square-Off...")
        if scanner and hasattr(scanner, "papertrader"):
            scanner.papertrader.close_all_positions(as_of=now_ist())

    sched.add_job(morning_session_reset, CronTrigger(day_of_week="mon-fri", hour=9, minute=0, timezone=IST),
                  id="morning_reset", max_instances=1, coalesce=True)
    sched.add_job(market_eod_squareoff, CronTrigger(day_of_week="mon-fri", hour=15, minute=15, timezone=IST),
                  id="eod_squareoff", max_instances=1, coalesce=True)

    keep_alive_target = (cfg.keep_alive_url or os.environ.get("RENDER_EXTERNAL_URL", "")).strip().rstrip("/")
    if cfg.keep_alive_enabled and keep_alive_target:
        def keep_alive_ping():
            import httpx
            try:
                r = httpx.get(f"{keep_alive_target}/api/health", timeout=10.0, follow_redirects=True)
                log.debug("Keep-alive ping %s/api/health -> %s", keep_alive_target, r.status_code)
            except Exception as e:
                log.debug("Keep-alive ping failed: %s", e)

        sched.add_job(
            keep_alive_ping,
            IntervalTrigger(seconds=max(60, cfg.keep_alive_interval_seconds), timezone=IST),
            id="keep_alive",
            max_instances=1,
            coalesce=True,
        )
        log.info("Render keep-alive active: pinging %s/api/health every %ds", keep_alive_target, cfg.keep_alive_interval_seconds)

    sched.start()
    def boot():
        try:
            scanner.run_scan()
        except Exception:
            log.exception("boot scan failed")
        if not scanner.should_scan():
            scanner.status = "PAUSED"
        scanner.next_scan_at = job.next_run_time

    # kick an immediate scan on boot so the UI has initial data
    sched.add_job(boot, id="boot", next_run_time=now_ist() + timedelta(seconds=1))
    log.info("Started in %s mode (provider=%s)", provider.mode, provider.name)

    async def paper_ticker():
        log.info("Paper trading 1-second live ticker worker active")
        while True:
            try:
                await asyncio.sleep(1.0)
                res = await asyncio.to_thread(scanner.tick_open_paper_positions)
                if res:
                    hub.publish({
                        "type": "paper_tick",
                        "summary": res.get("summary"),
                        "positions": res.get("positions", []),
                        "closed": res.get("closed", []),
                        "quotes": res.get("quotes", {}),
                        "nifty_oi": res.get("nifty_oi"),
                    })
            except asyncio.CancelledError:
                break
            except Exception as e:
                log.warning("Paper ticker loop exception: %s", e)
                await asyncio.sleep(1.0)

    paper_ticker_task = asyncio.create_task(paper_ticker())

    async def pinpoint_ticker():
        log.info("PinPoint Auto-Telegram Bot 3-second live evaluator active")
        while True:
            try:
                await asyncio.sleep(3.0)
                from .pinpoint_bot import pinpoint_bot
                from .volume_pullback_bot import pullback_bot
                if scanner:
                    rows = list(scanner.rows.values()) if hasattr(scanner, "rows") and scanner.rows else []
                    if rows:
                        if pinpoint_bot.enabled:
                            await asyncio.to_thread(pinpoint_bot.evaluate_market_ticks, rows)
                        if pullback_bot.enabled:
                            await asyncio.to_thread(pullback_bot.evaluate_market_ticks, rows, sf)
            except asyncio.CancelledError:
                break
            except Exception as e:
                log.warning("Pinpoint ticker exception: %s", e)
                await asyncio.sleep(3.0)

    pinpoint_ticker_task = asyncio.create_task(pinpoint_ticker())

    try:
        yield
    finally:
        paper_ticker_task.cancel()
        pinpoint_ticker_task.cancel()
        sched.shutdown(wait=False)


app = FastAPI(title="NSE 5X Volume Spike Scanner", lifespan=lifespan)
_cfg = get_settings()
app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in _cfg.cors_origins.split(",") if o.strip()],
                   allow_methods=["GET", "POST", "DELETE", "PUT", "OPTIONS"], allow_headers=["*"])

from .stockapp_routes import router as stockapp_router
app.include_router(stockapp_router)


def require_key(x_api_key: str = Header(default="")):
    cfg: Settings = state["cfg"]
    if cfg.api_key and x_api_key != cfg.api_key:
        raise HTTPException(401, "invalid API key")


SORTABLE = {
    "ltp", "change_pct", "actual_volume", "expected_cum", "spike_ratio", "symbol",
    "prev_day_volume", "pnl_pct", "target_1", "target_2", "target_3", "stop_loss",
    "vol_90s", "spike_90s"
}


def _filter_rows(q: str, price_gt: bool, change_gte: bool, spike_gte: float):
    rows = list(state["scanner"].rows.values())
    ql = q.strip().lower()
    out = []
    for r in rows:
        if ql and ql not in r["symbol"].lower() and ql not in r["name"].lower():
            continue
        if price_gt and not r["price_ok"]:
            continue
        if change_gte and not r["change_ok"]:
            continue
        if spike_gte and (r["spike_ratio"] is None or r["spike_ratio"] < spike_gte):
            continue
        out.append(r)
    return out


@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/status")
def status():
    return state["scanner"].status_dict()


@app.get("/api/stocks")
def stocks(q: str = "", price_gt: bool = False, change_gte: bool = False,
           spike_gte: float = Query(0, ge=0, le=1000), sort: str = "spike_ratio",
           order: str = Query("desc", pattern="^(asc|desc)$"),
           limit: int = Query(5000, ge=1, le=10000)):
    if sort not in SORTABLE:
        raise HTTPException(400, f"sort must be one of {sorted(SORTABLE)}")
    rows = _filter_rows(q, price_gt, change_gte, spike_gte)
    rows.sort(key=lambda r: (r[sort] is None, -(r[sort] or 0) if order == "desc" and sort != "symbol" else (r[sort] or 0))
              if sort != "symbol" else (r[sort],), reverse=(sort == "symbol" and order == "desc"))
    return {"status": state["scanner"].status_dict(), "count": len(rows), "rows": rows[:limit]}


@app.get("/api/export.csv")
def export_csv(q: str = "", price_gt: bool = False, change_gte: bool = False,
               spike_gte: float = Query(0, ge=0, le=1000)):
    rows = _filter_rows(q, price_gt, change_gte, spike_gte)
    cols = ["symbol", "name", "ltp", "prev_close", "price_change", "change_pct", "prev_day_volume", "expected_per_min",
            "expected_cum", "actual_volume", "spike_ratio", "spike_pct", "volume_diff", "vol_90s", "spike_90s", "vol_trend",
            "entry_price", "stop_loss", "sl_type", "target_1", "target_2", "target_3", "target_status", "pnl_pct", "action_signal", "signal", "quote_time"]
    buf = io.StringIO()
    w = csv.writer(buf)
    mode = state["scanner"].provider.mode
    w.writerow([f"# mode={mode} exported_at={now_ist().isoformat()}"])
    w.writerow(cols)
    for r in rows:
        w.writerow([_csv_safe(r.get(c)) for c in cols])
    buf.seek(0)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=nse5x_export.csv"})


def _csv_safe(v):
    """Neutralise spreadsheet formula injection from vendor-supplied text."""
    if isinstance(v, str) and v[:1] in ("=", "+", "-", "@"):
        return "'" + v
    return v


@app.get("/api/stocks/{symbol}")
def stock_detail(symbol: str):
    sym = symbol.upper()
    sc: Scanner = state["scanner"]
    row = sc.rows.get(sym)
    if not row:
        raise HTTPException(404, "symbol not in current universe")
    today = (sc.effective_as_of or now_ist()).date().isoformat()
    with state["sf"]() as s:
        snaps = s.execute(select(Snapshot).where(Snapshot.symbol == sym, Snapshot.trade_date == today)
                          .order_by(Snapshot.scan_time)).scalars().all()
        alerts = s.execute(select(Alert).where(Alert.symbol == sym).order_by(Alert.alert_time.desc()).limit(50)).scalars().all()
    hist = [{
        "scan_time": to_ist(x.scan_time).isoformat(), "quote_time": to_ist(x.quote_time).isoformat() if x.quote_time else None,
        "ltp": x.ltp, "change_pct": x.change_pct, "expected_cum": x.expected_cum, "actual_volume": x.actual_volume,
        "spike_ratio": x.spike_ratio, "elapsed_minutes": x.elapsed_minutes, "price_ok": x.price_ok,
        "change_ok": x.change_ok, "volume_ok": x.volume_ok, "all_passed": x.all_passed, "stale": x.stale,
    } for x in snaps]
    return {"row": row, "history": hist, "five_min": _five_min(snaps),
            "alerts": [_alert_dict(a) for a in alerts]}


def _five_min(snaps):
    """5-min volumes derived from cumulative snapshots (resolution = scan interval; approximate)."""
    pts = [(to_ist(x.scan_time), x.actual_volume) for x in snaps if x.actual_volume is not None]
    if len(pts) < 2:
        return None

    def at(t):
        cands = [v for ts, v in pts if ts <= t]
        return cands[-1] if cands else None
    t_now = pts[-1][0]
    v_now, v_5, v_10 = pts[-1][1], at(t_now - timedelta(minutes=5)), at(t_now - timedelta(minutes=10))
    cur = v_now - v_5 if v_5 is not None else None
    prev = v_5 - v_10 if (v_5 is not None and v_10 is not None) else None
    return {"current_5m": cur, "previous_5m": prev,
            "change_vs_previous": (cur / prev) if (cur is not None and prev) else None}


def _alert_dict(a: Alert) -> dict:
    return {"id": a.id, "symbol": a.symbol, "name": a.name, "alert_time": to_ist(a.alert_time).isoformat(),
            "mode": a.mode, "ltp": a.ltp, "change_pct": a.change_pct, "prev_close": a.prev_close,
            "prev_day_volume": a.prev_day_volume, "expected_per_min": a.expected_per_min,
            "expected_cum": a.expected_cum, "actual_volume": a.actual_volume, "volume_diff": a.volume_diff,
            "spike_ratio": a.spike_ratio, "telegram_sent": a.telegram_sent, "message": a.message}


@app.get("/api/alerts")
def alerts(today_only: bool = False, limit: int = Query(200, ge=1, le=2000)):
    with state["sf"]() as s:
        q = select(Alert).order_by(Alert.alert_time.desc()).limit(limit)
        if today_only:
            q = q.where(Alert.trade_date == now_ist().date().isoformat())
        return [_alert_dict(a) for a in s.execute(q).scalars().all()]


@app.post("/api/scan/trigger", dependencies=[Depends(require_key)])
def trigger_scan():
    """Manual scan (skips the clock gate; respects the no-overlap lock)."""
    ok = state["scanner"].run_scan()
    return {"ok": ok}


# ---------------------------------------------------------------- Paper Trading API
class PaperSettingsUpdate(BaseModel):
    auto_execute: Optional[bool] = None
    allocation_per_trade: Optional[float] = None
    trade_sizing_mode: Optional[str] = None
    max_open_positions: Optional[int] = None
    target_pct: Optional[float] = None
    sl_pct: Optional[float] = None
    trailing_sl_enabled: Optional[bool] = None
    exit_on_vol_dry: Optional[bool] = None
    vol_dry_threshold: Optional[float] = None
    target_sl_mode: Optional[str] = None
    strategy_mode: Optional[str] = None
    max_risk_per_trade_pct: Optional[float] = None
    margin_multiplier: Optional[float] = None
    auto_squareoff_time: Optional[str] = None
    nifty_option_capital: Optional[float] = None


class PaperManualOrder(BaseModel):
    symbol: str
    quantity: Optional[int] = None


class PaperResetRequest(BaseModel):
    capital: Optional[float] = 1000000.0


@app.get("/api/paper/summary")
def paper_summary():
    sc: Scanner = state["scanner"]
    return sc.papertrader.get_summary(market_data=sc.rows)


@app.get("/api/paper/positions")
def paper_positions():
    sc: Scanner = state["scanner"]
    return sc.papertrader.get_positions(market_data=sc.rows)


@app.get("/api/paper/trades")
def paper_trades(limit: int = Query(200, ge=1, le=1000), filter_type: str = Query("ALL", pattern="^(ALL|WINNERS|LOSERS)$")):
    sc: Scanner = state["scanner"]
    return sc.papertrader.get_trades(limit=limit, filter_type=filter_type)


@app.post("/api/paper/settings")
def paper_update_settings(payload: PaperSettingsUpdate):
    sc: Scanner = state["scanner"]
    res = sc.papertrader.update_settings(payload.model_dump(exclude_unset=True))
    hub.publish(sc.status_dict() | {"type": "paper_settings_updated", "paper": res})
    return res


@app.post("/api/paper/trade/{trade_id}/close")
def paper_close_trade(trade_id: int):
    sc: Scanner = state["scanner"]
    t_dict = next((p for p in sc.papertrader.get_positions() if p["id"] == trade_id), None)
    current_ltp = None
    if t_dict:
        sym = t_dict["symbol"]
        row = sc.rows.get(sym)
        if row and row.get("ltp"):
            current_ltp = row["ltp"]
    res = sc.papertrader.close_position(trade_id, current_ltp=current_ltp)
    hub.publish(sc.status_dict() | {"type": "paper_trade_closed", "trade": res})
    return res


@app.post("/api/paper/close-all")
def paper_close_all():
    sc: Scanner = state["scanner"]
    res = sc.papertrader.close_all_positions()
    hub.publish(sc.status_dict() | {"type": "paper_all_closed", "closed": res})
    return {"ok": True, "count": len(res), "closed": res}


@app.post("/api/paper/reset")
def paper_reset(payload: PaperResetRequest = PaperResetRequest()):
    sc: Scanner = state["scanner"]
    res = sc.papertrader.reset_account(capital=payload.capital or 100000.0)
    hub.publish(sc.status_dict() | {"type": "paper_reset", "paper": res})
    return res


@app.post("/api/paper/order")
def paper_manual_order(payload: PaperManualOrder):
    sc: Scanner = state["scanner"]
    sym = payload.symbol.upper().strip()
    row = sc.rows.get(sym)
    ins = sc.instruments.get(sym)
    name = ins.name if ins else (row.get("name", sym) if row else sym)
    ltp = row.get("ltp") if row else None
    if not ltp:
        raise HTTPException(400, detail=f"No live price available for symbol {sym}")
    try:
        res = sc.papertrader.manual_buy(sym, name, ltp=ltp, qty=payload.quantity)
        hub.publish(sc.status_dict() | {"type": "paper_order_placed", "trade": res})
        return res
    except ValueError as e:
        raise HTTPException(400, detail=str(e))


# ---------------------------------------------------------------- NIFTY 50 OI & Options Trading API
@app.get("/api/nifty/oi-chain")
def nifty_oi_chain():
    """Returns real-time NIFTY 50 Option Chain, PCR, Support/Resistance & Trade Signal."""
    sc = state.get("scanner")
    if not sc or not hasattr(sc, "nifty_oi"):
        return {"error": "Scanner or NiftyOIEngine not initialized"}
    analysis = sc.nifty_oi.last_analysis
    if not analysis:
        analysis = sc.nifty_oi.analyze_nifty_oi()
    return sc.nifty_oi.to_dict()


@app.post("/api/nifty/trigger-oi-trade")
def trigger_nifty_oi_trade():
    """Manually triggers NIFTY Option Trade from latest live OI signal."""
    sc = state.get("scanner")
    if not sc or not hasattr(sc, "nifty_oi"):
        raise HTTPException(500, "Nifty OI Engine not available")
    analysis = sc.nifty_oi.analyze_nifty_oi()
    if not analysis or analysis.signal_type not in ("BUY_CE", "BUY_PE"):
        return {"ok": False, "message": f"No directional setup right now (Signal: {analysis.signal_type if analysis else 'None'}, PCR: {analysis.pcr if analysis else 'N/A'})"}
    trade = sc.papertrader.execute_nifty_option_trade(analysis)
    return {"ok": bool(trade), "trade": trade}


# ---------------------------------------------------------------- Telegram Notifications API
class TelegramConfigPayload(BaseModel):
    bot_token: Optional[str] = ""
    chat_id: Optional[str] = ""


@app.get("/api/telegram/status")
def telegram_status():
    cfg: Settings = state.get("cfg", get_settings())
    tok = cfg.telegram_bot_token.strip()
    chat = cfg.telegram_chat_id.strip()
    masked = (tok[:6] + "..." + tok[-4:]) if len(tok) > 10 else ("*" * len(tok) if tok else "")
    return {
        "configured": bool(tok and chat),
        "bot_token": masked,
        "chat_id": chat,
    }


@app.post("/api/telegram/configure")
def telegram_configure(payload: TelegramConfigPayload):
    from .env_utils import update_env_files
    cfg: Settings = state["cfg"]
    tok = payload.bot_token.strip()
    chat = payload.chat_id.strip()

    update_env_files({
        "TELEGRAM_BOT_TOKEN": tok,
        "TELEGRAM_CHAT_ID": chat,
    })
    cfg.telegram_bot_token = tok
    cfg.telegram_chat_id = chat

    return {
        "ok": True,
        "configured": bool(tok and chat),
        "message": "Telegram credentials saved successfully",
    }


@app.post("/api/telegram/test")
def telegram_test(payload: Optional[TelegramConfigPayload] = None):
    from .alerts import test_telegram_connection
    cfg: Settings = state["cfg"]
    tok = (payload.bot_token.strip() if payload and payload.bot_token else cfg.telegram_bot_token).strip()
    chat = (payload.chat_id.strip() if payload and payload.chat_id else cfg.telegram_chat_id).strip()

    ok, msg = test_telegram_connection(tok, chat)
    if not ok:
        raise HTTPException(400, detail=msg)
    return {"ok": True, "message": msg}


# ---------------------------------------------------------------- 21 / 44 / 200 EMA + RSI Strategy API
class EmaOrderExecuteRequest(BaseModel):
    symbol: str
    signal_type: str = "BUY"  # BUY, SELL, PULLBACK_BUY, PULLBACK_SELL
    side: Optional[str] = None
    entry_price: Optional[float] = None
    target_price: Optional[float] = None
    sl_price: Optional[float] = None
    quantity: Optional[int] = None
    target_reason: Optional[str] = None
    sl_reason: Optional[str] = None


@app.get("/api/ema/signals")
def ema_signals(filter_type: str = Query("ALL"), timeframe: str = Query("15minute")):
    """Returns scanned universe with 21/44/200 EMA & RSI signals, filtered by type and timeframe."""
    ema_scanner: EmaStrategyScanner = state.get("ema_scanner")
    scanner: Scanner = state.get("scanner")
    if not ema_scanner:
        raise HTTPException(500, detail="EMA Strategy Engine not initialized")

    if scanner:
        ema_scanner.provider = scanner.provider
        if scanner.instruments:
            ema_scanner.instruments = scanner.instruments

    stocks = []
    if scanner and scanner.rows:
        raw_rows = list(scanner.rows.values())
        raw_rows.sort(key=lambda r: (
            r.get("all_passed", False),
            (r.get("spike_ratio") or 0.0),
            (r.get("actual_volume") or 0.0),
        ), reverse=True)
        stocks = raw_rows[:80]
    elif scanner and scanner.instruments:
        stocks = [{"symbol": ins.symbol, "name": ins.name, "ltp": 500.0, "change_pct": 0.5} for ins in list(scanner.instruments.values())[:80]]
    else:
        default_syms = ["RELIANCE", "TCS", "HDFCBANK", "INFY", "ICICIBANK", "SBIN", "BHARTIARTL", "KOTAKBANK", "LT", "ITC", "AXISBANK", "TATAMOTORS", "BAJFINANCE", "MARUTI", "SUNPHARMA", "TITAN", "NTPC", "TATASTEEL", "POWERGRID", "HCLTECH"]
        stocks = [{"symbol": sym, "name": sym, "ltp": 1000.0, "change_pct": 0.0} for sym in default_syms]

    all_signals = ema_scanner.scan_universe(stocks, timeframe=timeframe)

    filt = filter_type.upper().strip()
    filtered = []
    for s in all_signals:
        sig = s.get("signal_type", "")
        if filt == "BUY":
            if "BUY" in sig:
                filtered.append(s)
        elif filt == "SELL":
            if "SELL" in sig:
                filtered.append(s)
        elif filt == "PULLBACK":
            if s.get("is_pullback"):
                filtered.append(s)
        elif filt == "MATCHED":
            if s.get("all_passed") or s.get("checklist_score", 0) >= 4:
                filtered.append(s)
        else:
            filtered.append(s)

    buy_count = sum(1 for s in all_signals if "BUY" in s.get("signal_type", ""))
    sell_count = sum(1 for s in all_signals if "SELL" in s.get("signal_type", ""))
    pullback_count = sum(1 for s in all_signals if s.get("is_pullback"))
    matched_count = sum(1 for s in all_signals if s.get("all_passed"))
    is_live = any(s.get("is_live_data") for s in all_signals)

    return {
        "status": "OK",
        "timeframe": timeframe,
        "is_live_data": is_live,
        "total_scanned": len(all_signals),
        "count": len(filtered),
        "summary": {
            "buy_setups": buy_count,
            "sell_setups": sell_count,
            "pullback_setups": pullback_count,
            "matched_100": matched_count,
        },
        "signals": filtered,
    }


@app.get("/api/ema/stock/{symbol}")
def ema_stock_detail(symbol: str, timeframe: str = Query("15minute")):
    ema_scanner: EmaStrategyScanner = state.get("ema_scanner")
    if not ema_scanner:
        raise HTTPException(500, detail="EMA Strategy Engine not initialized")
    sym = symbol.upper().strip()
    scanner: Scanner = state.get("scanner")
    if scanner:
        ema_scanner.provider = scanner.provider
        if scanner.instruments:
            ema_scanner.instruments = scanner.instruments

    detail = ema_scanner.get_stock_detail(sym, timeframe=timeframe)
    if not detail:
        row = scanner.rows.get(sym) if scanner else None
        ltp = (row.get("ltp") if row else None) or 500.0
        name = (row.get("name") if row else None) or sym
        candles, is_live = ema_scanner.get_or_fetch_candles(sym, base_price=ltp, timeframe=timeframe, current_ltp=ltp)
        from .ema_strategy import evaluate_ema_setup
        res = evaluate_ema_setup(sym, name, candles, current_ltp=ltp)
        if res:
            res.is_live_data = is_live
            res.timeframe = timeframe
            ema_scanner.cache[f"{sym}_{timeframe}"] = res
            ema_scanner.cache[sym] = res
            detail = ema_scanner._result_to_dict(res)
    if not detail:
        raise HTTPException(404, detail=f"Stock detail not found for {sym}")
    return detail


@app.post("/api/ema/execute")
def ema_execute(payload: EmaOrderExecuteRequest):
    sc: Scanner = state.get("scanner")
    if not sc or not sc.papertrader:
        raise HTTPException(500, detail="Paper trader not available")

    sym = payload.symbol.upper().strip()
    row = sc.rows.get(sym)
    ins = sc.instruments.get(sym)
    name = ins.name if ins else (row.get("name", sym) if row else sym)
    ltp = payload.entry_price or (row.get("ltp") if row else None)
    if not ltp:
        raise HTTPException(400, detail=f"No price available for symbol {sym}")

    side = payload.side
    if not side:
        side = "SELL" if "SELL" in payload.signal_type.upper() else "BUY"

    try:
        res = sc.papertrader.execute_order(
            symbol=sym,
            name=name,
            side=side,
            ltp=ltp,
            target_price=payload.target_price,
            sl_price=payload.sl_price,
            target_reason=payload.target_reason or "1:2 EMA Strategy Target",
            sl_reason=payload.sl_reason or "EMA Strategy Defense SL",
            quantity=payload.quantity,
        )
        hub.publish(sc.status_dict() | {"type": "paper_order_placed", "trade": res})
        return res
    except ValueError as e:
        raise HTTPException(400, detail=str(e))



class KiteCredentials(BaseModel):
    api_key: str = Field(..., min_length=1, description="Kite Connect API Key")
    access_token: str = Field(..., min_length=1, description="Daily Kite Access Token")
    api_secret: str = Field(default="", description="Optional Kite API Secret")


class KiteTokenExchange(BaseModel):
    request_token_or_url: str = Field(..., min_length=1, description="Request token or full redirect URL")
    api_key: str = Field(default="", description="Optional Kite API Key (defaults to saved)")
    api_secret: str = Field(default="", description="Optional Kite API Secret (defaults to saved)")


def _exchange_and_connect(request_token_or_url: str, api_key: str = "", api_secret: str = "") -> dict:
    import httpx
    from .env_utils import update_env_files
    from .providers.kite import KiteProvider

    cfg: Settings = state["cfg"]
    key = (api_key or cfg.kite_api_key).strip()
    sec = (api_secret or cfg.kite_api_secret).strip()

    if not key or not sec:
        raise ValueError("Both Kite API Key and API Secret are required to exchange request token")

    token = request_token_or_url.strip()
    # Extract request_token if the user passed full redirect URL
    if "request_token=" in token:
        parsed = urllib.parse.urlparse(token)
        params = urllib.parse.parse_qs(parsed.query)
        if "request_token" in params:
            token = params["request_token"][0]

    checksum = hashlib.sha256((key + token + sec).encode("utf-8")).hexdigest()
    data = {
        "api_key": key,
        "request_token": token,
        "checksum": checksum,
    }
    r = httpx.post("https://api.kite.trade/session/token", data=data, headers={"X-Kite-Version": "3"}, timeout=12.0)
    if r.status_code != 200:
        err = r.json().get("message", f"HTTP {r.status_code}")
        raise ValueError(f"Kite token exchange failed: {err}")

    resp_data = r.json().get("data", {})
    access_token = resp_data.get("access_token", "")
    if not access_token:
        raise ValueError("Kite did not return an access token")

    # Update .env
    update_env_files({
        "DATA_MODE": "LIVE",
        "PROVIDER": "kite",
        "KITE_API_KEY": key,
        "KITE_API_SECRET": sec,
        "KITE_ACCESS_TOKEN": access_token,
    })

    # Update state
    cfg.data_mode = "LIVE"
    cfg.provider = "kite"
    cfg.kite_api_key = key
    cfg.kite_api_secret = sec
    cfg.kite_access_token = access_token

    # Activate KiteProvider
    provider = KiteProvider(key, access_token)
    scanner: Scanner = state["scanner"]
    scanner.provider = provider
    scanner.instruments.clear()
    scanner.ref.clear()
    scanner.ref_date = None
    scanner.rows.clear()
    scanner.status = "RUNNING"
    scanner.last_error = ""

    ema_scanner: EmaStrategyScanner = state.get("ema_scanner")
    if ema_scanner:
        ema_scanner.provider = provider
        ema_scanner.instruments = scanner.instruments
        ema_scanner.candles_cache.clear()
        ema_scanner.candles_timestamps.clear()
        ema_scanner.is_live_cache.clear()

    try:
        scanner.run_scan()
    except Exception as e:
        log.exception("Initial scan after Kite OAuth exchange failed: %s", e)
        scanner.last_error = str(e)

    if not scanner.should_scan():
        scanner.status = "PAUSED"

    hub.publish(scanner.status_dict() | {"type": "kite_connected", "profile": resp_data})
    return resp_data


@app.get("/api/kite/callback")
def kite_oauth_callback(request_token: str = Query(default=""), status: str = Query(default="")):
    """Handles redirect from Zerodha Kite OAuth login flow."""
    if request_token and status != "cancelled":
        try:
            profile = _exchange_and_connect(request_token)
            user_id = profile.get("user_id", "")
            return RedirectResponse(f"/?kite=connected&user={user_id}")
        except Exception as e:
            log.warning("OAuth callback exchange failed: %s", e)
            msg = urllib.parse.quote(str(e))
            return RedirectResponse(f"/?kite_error={msg}")
    return RedirectResponse("/")


@app.post("/api/kite/exchange-token")
def kite_exchange_token(payload: KiteTokenExchange):
    try:
        profile = _exchange_and_connect(payload.request_token_or_url, payload.api_key, payload.api_secret)
        return {
            "ok": True,
            "connected": True,
            "profile": profile,
            "message": f"Successfully connected to Kite as {profile.get('user_name', profile.get('user_id', 'user'))}",
        }
    except Exception as e:
        raise HTTPException(400, detail=str(e))


@app.get("/api/kite/status")
def kite_status():
    cfg: Settings = state.get("cfg", get_settings())
    api_key = cfg.kite_api_key.strip()
    access_token = cfg.kite_access_token.strip()
    configured = bool(api_key and access_token)
    connected = False
    profile = None
    error = None

    if configured:
        from .providers.kite import verify_kite_credentials
        ok, prof, err = verify_kite_credentials(api_key, access_token)
        connected = ok
        profile = prof
        error = err if not ok else None
    else:
        error = "Kite API Key / Access Token not configured"

    masked_key = (api_key[:4] + "..." + api_key[-4:]) if len(api_key) > 8 else ("*" * len(api_key))
    login_url = f"https://kite.zerodha.com/connect/login?v=3&api_key={api_key}" if api_key else ""
    return {
        "configured": configured,
        "connected": connected,
        "api_key": masked_key,
        "has_access_token": bool(access_token),
        "has_api_secret": bool(cfg.kite_api_secret),
        "login_url": login_url,
        "profile": profile,
        "error": error,
        "provider": cfg.provider,
        "mode": cfg.data_mode,
        "timezone": "Asia/Kolkata",
        "timezone_offset": "+05:30",
    }


@app.post("/api/kite/verify")
def kite_verify(creds: KiteCredentials):
    from .providers.kite import verify_kite_credentials
    ok, profile, error = verify_kite_credentials(creds.api_key, creds.access_token)
    return {
        "connected": ok,
        "profile": profile,
        "error": error,
    }


@app.post("/api/kite/connect")
def kite_connect(creds: KiteCredentials):
    from .env_utils import update_env_files
    from .providers.kite import KiteProvider, verify_kite_credentials

    api_key = creds.api_key.strip()
    access_token = creds.access_token.strip()

    ok, profile, error = verify_kite_credentials(api_key, access_token)
    if not ok:
        raise HTTPException(400, detail=f"Kite authentication failed: {error}")

    # 1. Update .env files
    update_env_files({
        "DATA_MODE": "LIVE",
        "PROVIDER": "kite",
        "KITE_API_KEY": api_key,
        "KITE_ACCESS_TOKEN": access_token,
    })

    # 2. Update runtime settings
    cfg: Settings = state["cfg"]
    cfg.data_mode = "LIVE"
    cfg.provider = "kite"
    cfg.kite_api_key = api_key
    cfg.kite_access_token = access_token

    # 3. Re-instantiate provider and re-initialize scanner
    provider = KiteProvider(api_key, access_token)
    scanner: Scanner = state["scanner"]
    scanner.provider = provider
    scanner.instruments.clear()
    scanner.ref.clear()
    scanner.ref_date = None
    scanner.rows.clear()
    scanner.status = "RUNNING"
    scanner.last_error = ""

    ema_scanner: EmaStrategyScanner = state.get("ema_scanner")
    if ema_scanner:
        ema_scanner.provider = provider
        ema_scanner.instruments = scanner.instruments
        ema_scanner.candles_cache.clear()
        ema_scanner.candles_timestamps.clear()
        ema_scanner.is_live_cache.clear()

    # 4. Trigger initial scan with new Kite provider
    try:
        scanner.run_scan()
    except Exception as e:
        log.exception("Initial Kite scan failed: %s", e)
        scanner.last_error = f"Kite scan error: {e}"

    if not scanner.should_scan():
        scanner.status = "PAUSED"

    # 5. Broadcast to websocket clients
    hub.publish(scanner.status_dict() | {"type": "kite_connected", "profile": profile})

    return {
        "ok": True,
        "connected": True,
        "profile": profile,
        "message": f"Successfully connected to Kite as {profile.get('user_name', profile.get('user_id', 'user'))}",
    }


@app.post("/api/kite/disconnect")
def kite_disconnect():
    from .env_utils import update_env_files
    from .providers.kite import UnconfiguredKiteProvider

    update_env_files({
        "KITE_API_KEY": "",
        "KITE_ACCESS_TOKEN": "",
    })

    cfg: Settings = state["cfg"]
    cfg.kite_api_key = ""
    cfg.kite_access_token = ""

    scanner: Scanner = state["scanner"]
    scanner.provider = UnconfiguredKiteProvider()
    scanner.instruments.clear()
    scanner.ref.clear()
    scanner.ref_date = None
    scanner.rows.clear()
    scanner.status = "PAUSED"
    scanner.last_error = "Kite disconnected"

    hub.publish(scanner.status_dict() | {"type": "kite_disconnected"})
    return {"ok": True, "connected": False}


@app.post("/api/server/restart")
def server_restart():
    """Re-initializes the scanner, re-fetches universe/reference and quotes, restarting the scan loop."""
    cfg: Settings = state["cfg"]
    provider = build_provider(cfg)
    scanner: Scanner = state["scanner"]
    scanner.provider = provider
    scanner.instruments.clear()
    scanner.ref.clear()
    scanner.ref_date = None
    scanner.rows.clear()
    scanner.last_error = ""

    ema_scanner: EmaStrategyScanner = state.get("ema_scanner")
    if ema_scanner:
        ema_scanner.provider = provider
        ema_scanner.instruments = scanner.instruments
        ema_scanner.candles_cache.clear()
        ema_scanner.candles_timestamps.clear()
        ema_scanner.is_live_cache.clear()

    try:
        scanner.run_scan()
    except Exception as e:
        log.exception("Restart scan error: %s", e)
        scanner.last_error = str(e)

    if not scanner.should_scan():
        scanner.status = "PAUSED"

    hub.publish(scanner.status_dict() | {"type": "restart"})
    return {"ok": True, "message": "Scanner re-initialized and scan executed", "status": scanner.status_dict()}


# ---------------------------------------------------------------- Smart Money Flow & Order Blocks API
def _get_moneyflow_mgr() -> SmartMoneyFlowManager:
    mgr = state.get("moneyflow_mgr")
    if not mgr:
        ema = state.get("ema_scanner")
        mgr = SmartMoneyFlowManager(ema_scanner=ema)
        state["moneyflow_mgr"] = mgr
    return mgr


@app.get("/api/moneyflow/summary")
def moneyflow_summary(nse500_only: bool = Query(True), force_refresh: bool = Query(False)):
    """
    Returns Sector Capital Migration Map ('Kaha se nikal ke kis share me buying aa rahi hai'),
    top sector inflows/outflows, top accumulating shares, and top blast-ready stocks.
    """
    sc: Scanner = state["scanner"]
    mgr = _get_moneyflow_mgr()
    return mgr.get_full_analysis(sc.rows, nse500_only=nse500_only, force_refresh=force_refresh)


@app.get("/api/moneyflow/stocks")
def moneyflow_stocks(
    nse500_only: bool = Query(True),
    sector: Optional[str] = Query(None),
    setup: Optional[str] = Query("ALL", pattern="^(ALL|BLAST_READY|INFLOW|OUTFLOW|DEMAND_OB|SQUEEZE)$"),
    q: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=500),
):
    """
    Returns filtered/searchable list of stocks with Money Flow, Order Block levels, and Blast Scores.
    """
    sc: Scanner = state["scanner"]
    mgr = _get_moneyflow_mgr()
    full = mgr.get_full_analysis(sc.rows, nse500_only=nse500_only, force_refresh=False)
    stocks = full.get("all_stocks", [])

    if sector and sector.upper() != "ALL":
        stocks = [s for s in stocks if s["sector"].lower() == sector.lower()]

    if q:
        query = q.strip().lower()
        stocks = [s for s in stocks if query in s["symbol"].lower() or query in s["name"].lower()]

    if setup == "BLAST_READY":
        stocks = [s for s in stocks if s["blast_score"] >= 75]
    elif setup == "INFLOW":
        stocks = [s for s in stocks if s["net_flow_cr"] > 0]
    elif setup == "OUTFLOW":
        stocks = [s for s in stocks if s["net_flow_cr"] < 0]
    elif setup == "DEMAND_OB":
        stocks = [s for s in stocks if s.get("ob_status") == "RETESTING_DEMAND"]
    elif setup == "SQUEEZE":
        stocks = [s for s in stocks if s.get("is_squeeze")]

    # Sort primarily by Blast Score and then Net Flow
    stocks.sort(key=lambda s: (s["blast_score"], s["net_flow_cr"]), reverse=True)
    return {
        "status": "OK",
        "count": len(stocks),
        "total": len(full.get("all_stocks", [])),
        "stocks": stocks[:limit],
    }


@app.get("/api/moneyflow/blast-ready")
def moneyflow_blast_ready(nse500_only: bool = Query(True), limit: int = Query(30, ge=1, le=100)):
    """
    Returns high-conviction breakout setups: 'Yeh stock fatne ke liye ready hai'.
    Score >= 70 with Order Block retest & Smart Money inflow.
    """
    sc: Scanner = state["scanner"]
    mgr = _get_moneyflow_mgr()
    full = mgr.get_full_analysis(sc.rows, nse500_only=nse500_only, force_refresh=False)
    blast = full.get("blast_ready_stocks", [])
    return {
        "status": "OK",
        "count": len(blast),
        "stocks": blast[:limit],
    }


@app.get("/api/moneyflow/stock/{symbol}")
def moneyflow_stock_detail(symbol: str):
    """
    Returns granular Order Block levels, recent 15m candles, CMF, and blast trade plan for a single stock.
    """
    sym = symbol.upper().strip()
    sc: Scanner = state["scanner"]
    row = sc.rows.get(sym)
    if not row:
        raise HTTPException(404, f"Symbol {sym} not found in current universe")

    mgr = _get_moneyflow_mgr()
    candles = []
    if mgr.ema_scanner:
        candles, _ = mgr.ema_scanner.get_or_fetch_candles(
            sym, base_price=row.get("ltp") or 250.0, timeframe="15minute", current_ltp=row.get("ltp")
        )

    from .moneyflow_orderblock import analyze_stock_blast_and_moneyflow
    item = analyze_stock_blast_and_moneyflow(sym, row.get("name") or sym, row, candles)

    recent_candles = [
        {"timestamp": c.timestamp, "open": c.open, "high": c.high, "low": c.low, "close": c.close, "volume": c.volume}
        for c in candles[-20:]
    ]

    return {
        "status": "OK",
        "detail": {
            "symbol": item.symbol,
            "name": item.name,
            "sector": item.sector,
            "industry": item.industry,
            "is_nse500": item.is_nse500,
            "ltp": item.ltp,
            "change_pct": item.change_pct,
            "turnover_cr": item.turnover_cr,
            "net_flow_cr": item.net_flow_cr,
            "flow_status": item.flow_status,
            "order_book_imbalance": item.order_book_imbalance,
            "cmf_score": item.cmf_score,
            "has_order_block": item.has_order_block,
            "ob_type": item.ob_type,
            "ob_top": item.ob_top,
            "ob_bottom": item.ob_bottom,
            "ob_status": item.ob_status,
            "dist_to_ob_pct": item.dist_to_ob_pct,
            "is_squeeze": item.is_squeeze,
            "bb_bandwidth_pct": item.bb_bandwidth_pct,
            "vol_dry_up": item.vol_dry_up,
            "blast_score": item.blast_score,
            "blast_label": item.blast_label,
            "action_color": item.action_color,
            "trigger_entry": item.trigger_entry,
            "defense_sl": item.defense_sl,
            "target_1": item.target_1,
            "target_2": item.target_2,
            "target_3": item.target_3,
            "risk_pct": item.risk_pct,
            "reward_pct": item.reward_pct,
            "risk_reward": item.risk_reward,
            "why_ready": item.why_ready,
            "recent_candles": recent_candles,
        }
    }


@app.websocket("/ws")
async def ws(websocket: WebSocket):
    await websocket.accept()
    hub.clients.add(websocket)
    try:
        await websocket.send_json(state["scanner"].status_dict() | {"type": "hello"})
        while True:
            await websocket.receive_text()  # keepalive pings from the client
    except WebSocketDisconnect:
        pass
    finally:
        hub.clients.discard(websocket)


# ---------------------------------------------------------------- static / SPA frontend
_dist_candidates = [
    os.getenv("FRONTEND_DIST"),
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "dist")),
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "frontend_dist")),
    os.path.abspath(os.path.join(os.getcwd(), "frontend_dist")),
    os.path.abspath(os.path.join(os.getcwd(), "frontend", "dist")),
]
_dist_dir = next((c for c in _dist_candidates if c and os.path.isdir(c)), None)

if _dist_dir:
    log.info("Serving frontend static assets from %s", _dist_dir)
    _assets_dir = os.path.join(_dist_dir, "assets")
    if os.path.isdir(_assets_dir):
        app.mount("/assets", StaticFiles(directory=_assets_dir), name="assets")

    @app.get("/")
    async def serve_index():
        index_file = os.path.join(_dist_dir, "index.html")
        if os.path.isfile(index_file):
            return FileResponse(index_file)
        raise HTTPException(status_code=404, detail="Frontend index not found")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path == "ws":
            raise HTTPException(status_code=404, detail="Not Found")
        target_file = os.path.join(_dist_dir, full_path)
        if full_path and os.path.isfile(target_file):
            return FileResponse(target_file)
        index_file = os.path.join(_dist_dir, "index.html")
        if os.path.isfile(index_file):
            return FileResponse(index_file)
        raise HTTPException(status_code=404, detail="Frontend index not found")

