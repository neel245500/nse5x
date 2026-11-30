"""SQLAlchemy models. Timestamps are stored as timezone-aware UTC and rendered to IST at the edges.
scan_time (when WE scanned) and quote_time (exchange/feed timestamp of the quote) are separate."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import (Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text,
                        create_engine)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker
from sqlalchemy.types import TypeDecorator


class UTCDateTime(TypeDecorator):
    """Always stores UTC and always returns tz-aware UTC (SQLite drops tzinfo otherwise)."""
    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        if value.tzinfo is None:
            raise ValueError("naive datetime not allowed")
        return value.astimezone(timezone.utc)

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class Instrument(Base):
    __tablename__ = "instruments"
    symbol: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    token: Mapped[str] = mapped_column(String(32), default="")
    isin: Mapped[str] = mapped_column(String(16), default="")
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class Reference(Base):
    """Previous-trading-day reference data, cached once per trading day."""
    __tablename__ = "reference"
    symbol: Mapped[str] = mapped_column(String(32), primary_key=True)
    trade_date: Mapped[str] = mapped_column(String(10), primary_key=True)  # the *current* day it applies to
    prev_close: Mapped[float | None] = mapped_column(Float, nullable=True)
    prev_day_volume: Mapped[float | None] = mapped_column(Float, nullable=True)
    prev_session_date: Mapped[str] = mapped_column(String(10), default="")


class ScanRun(Base):
    __tablename__ = "scan_runs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    started_at: Mapped[datetime] = mapped_column(UTCDateTime)
    finished_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    mode: Mapped[str] = mapped_column(String(8))
    ok: Mapped[bool] = mapped_column(Boolean, default=False)
    n_symbols: Mapped[int] = mapped_column(Integer, default=0)
    n_quotes: Mapped[int] = mapped_column(Integer, default=0)
    n_stale: Mapped[int] = mapped_column(Integer, default=0)
    error: Mapped[str] = mapped_column(Text, default="")


class Snapshot(Base):
    __tablename__ = "snapshots"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scan_id: Mapped[int] = mapped_column(ForeignKey("scan_runs.id"))
    symbol: Mapped[str] = mapped_column(String(32))
    scan_time: Mapped[datetime] = mapped_column(UTCDateTime)
    quote_time: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    ltp: Mapped[float | None] = mapped_column(Float, nullable=True)
    prev_close: Mapped[float | None] = mapped_column(Float, nullable=True)
    change_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    prev_day_volume: Mapped[float | None] = mapped_column(Float, nullable=True)
    expected_cum: Mapped[float | None] = mapped_column(Float, nullable=True)
    actual_volume: Mapped[float | None] = mapped_column(Float, nullable=True)
    spike_ratio: Mapped[float | None] = mapped_column(Float, nullable=True)
    elapsed_minutes: Mapped[int] = mapped_column(Integer, default=0)
    price_ok: Mapped[bool] = mapped_column(Boolean, default=False)
    change_ok: Mapped[bool] = mapped_column(Boolean, default=False)
    volume_ok: Mapped[bool] = mapped_column(Boolean, default=False)
    all_passed: Mapped[bool] = mapped_column(Boolean, default=False)
    stale: Mapped[bool] = mapped_column(Boolean, default=False)
    trade_date: Mapped[str] = mapped_column(String(10))
    __table_args__ = (Index("ix_snap_symbol_date", "symbol", "trade_date", "scan_time"),)


class Alert(Base):
    __tablename__ = "alerts"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    symbol: Mapped[str] = mapped_column(String(32), index=True)
    name: Mapped[str] = mapped_column(String(200))
    alert_time: Mapped[datetime] = mapped_column(UTCDateTime, index=True)
    mode: Mapped[str] = mapped_column(String(8))
    ltp: Mapped[float] = mapped_column(Float)
    change_pct: Mapped[float] = mapped_column(Float)
    prev_close: Mapped[float] = mapped_column(Float)
    prev_day_volume: Mapped[float] = mapped_column(Float)
    expected_per_min: Mapped[float] = mapped_column(Float)
    expected_cum: Mapped[float] = mapped_column(Float)
    actual_volume: Mapped[float] = mapped_column(Float)
    volume_diff: Mapped[float] = mapped_column(Float)
    spike_ratio: Mapped[float] = mapped_column(Float)
    message: Mapped[str] = mapped_column(Text)
    telegram_sent: Mapped[bool] = mapped_column(Boolean, default=False)
    trade_date: Mapped[str] = mapped_column(String(10), index=True)


class PaperAccount(Base):
    """Paper trading account state and risk configuration."""
    __tablename__ = "paper_account"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    initial_capital: Mapped[float] = mapped_column(Float, default=1000000.0)  # 10 Lakhs default pool
    cash_balance: Mapped[float] = mapped_column(Float, default=1000000.0)
    margin_multiplier: Mapped[float] = mapped_column(Float, default=5.0)  # 5x leverage
    auto_execute: Mapped[bool] = mapped_column(Boolean, default=True)  # Auto execute 5X alerts
    allocation_per_trade: Mapped[float] = mapped_column(Float, default=150000.0)  # 1.5 Lakh capital per stock
    trade_sizing_mode: Mapped[str] = mapped_column(String(32), default="CAPITAL")  # CAPITAL (1.5L margin) or POSITION_VALUE
    max_open_positions: Mapped[int] = mapped_column(Integer, default=6)  # High-conviction max 6 trades
    target_pct: Mapped[float] = mapped_column(Float, default=3.5)  # 3.5% high-profit target
    sl_pct: Mapped[float] = mapped_column(Float, default=1.2)  # 1.2% strict stop loss (1:2.9 R:R)
    trailing_sl_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    exit_on_vol_dry: Mapped[bool] = mapped_column(Boolean, default=False)  # Allow trades breathing room
    vol_dry_threshold: Mapped[float] = mapped_column(Float, default=1.0)
    target_sl_mode: Mapped[str] = mapped_column(String(32), default="ORDER_FLOW")  # "ORDER_FLOW" or "FIXED"
    strategy_mode: Mapped[str] = mapped_column(String(32), default="CONFLUENCE")  # "CONFLUENCE" high-conviction
    max_risk_per_trade_pct: Mapped[float] = mapped_column(Float, default=1.2)
    auto_squareoff_time: Mapped[str] = mapped_column(String(8), default="15:15:00")
    nifty_option_capital: Mapped[float] = mapped_column(Float, default=100000.0)  # 1 Lakh default for NIFTY Options
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class PaperTrade(Base):
    """Paper trade order and execution record."""
    __tablename__ = "paper_trades"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    symbol: Mapped[str] = mapped_column(String(32), index=True)
    name: Mapped[str] = mapped_column(String(200), default="")
    side: Mapped[str] = mapped_column(String(8), default="BUY")
    status: Mapped[str] = mapped_column(String(16), default="OPEN", index=True)  # OPEN, CLOSED
    entry_time: Mapped[datetime] = mapped_column(UTCDateTime, index=True)
    entry_price: Mapped[float] = mapped_column(Float)
    exit_time: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    exit_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    quantity: Mapped[int] = mapped_column(Integer)
    margin_used: Mapped[float] = mapped_column(Float)
    position_value: Mapped[float] = mapped_column(Float)
    target_price: Mapped[float] = mapped_column(Float)
    sl_price: Mapped[float] = mapped_column(Float)
    initial_sl: Mapped[float] = mapped_column(Float)
    peak_price: Mapped[float] = mapped_column(Float)
    exit_reason: Mapped[str | None] = mapped_column(String(32), nullable=True)  # TARGET_HIT, SL_HIT, TRAIL_SL_HIT, VOL_DRY_EXIT, INTRADAY_SQUAREOFF, MANUAL
    pnl: Mapped[float | None] = mapped_column(Float, nullable=True)
    pnl_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    spike_ratio_at_entry: Mapped[float | None] = mapped_column(Float, nullable=True)
    trade_date: Mapped[str] = mapped_column(String(10), index=True)
    # Strategy tagging & Confluence Score
    strategy_tag: Mapped[str | None] = mapped_column(String(40), default="CONFLUENCE", nullable=True)
    confluence_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Order Flow & Liquidity Wall Metrics (Kis price par jyada hai)
    order_flow_imbalance: Mapped[float | None] = mapped_column(Float, nullable=True)  # % Bids in depth
    vwap: Mapped[float | None] = mapped_column(Float, nullable=True)
    max_bid_price: Mapped[float | None] = mapped_column(Float, nullable=True)  # Support price with max buyers
    max_bid_qty: Mapped[float | None] = mapped_column(Float, nullable=True)
    max_ask_price: Mapped[float | None] = mapped_column(Float, nullable=True)  # Resistance price with max sellers
    max_ask_qty: Mapped[float | None] = mapped_column(Float, nullable=True)
    target_reason: Mapped[str | None] = mapped_column(String(120), nullable=True)
    sl_reason: Mapped[str | None] = mapped_column(String(120), nullable=True)


def make_session_factory(url: str):
    kwargs = {}
    if url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False, "timeout": 60.0}
        if url in ("sqlite://", "sqlite:///:memory:"):
            from sqlalchemy.pool import StaticPool  # one shared connection so the in-memory DB persists
            kwargs["poolclass"] = StaticPool
    engine = create_engine(url, future=True, **kwargs)
    if url.startswith("sqlite") and not url.startswith("sqlite:///:memory:"):
        with engine.connect() as conn:
            conn.exec_driver_sql("PRAGMA journal_mode=WAL;")
            conn.exec_driver_sql("PRAGMA busy_timeout=60000;")
            try:
                conn.exec_driver_sql("ALTER TABLE paper_account ADD COLUMN strategy_mode VARCHAR(32) DEFAULT 'CONFLUENCE'")
            except Exception:
                pass
            try:
                conn.exec_driver_sql("ALTER TABLE paper_account ADD COLUMN max_risk_per_trade_pct FLOAT DEFAULT 1.0")
            except Exception:
                pass
            try:
                conn.exec_driver_sql("ALTER TABLE paper_account ADD COLUMN nifty_option_capital FLOAT DEFAULT 100000.0")
            except Exception:
                pass
            try:
                conn.exec_driver_sql("ALTER TABLE paper_trades ADD COLUMN strategy_tag VARCHAR(40) DEFAULT 'CONFLUENCE'")
            except Exception:
                pass
            try:
                conn.exec_driver_sql("ALTER TABLE paper_trades ADD COLUMN confluence_score INTEGER DEFAULT NULL")
            except Exception:
                pass
            conn.commit()
    Base.metadata.create_all(engine)
    return engine, sessionmaker(engine, expire_on_commit=False)
