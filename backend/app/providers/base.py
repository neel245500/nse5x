"""Market-data provider interface. Implementations: DemoProvider (synthetic, DEMO only), KiteProvider (LIVE)."""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import date, datetime
from typing import Optional


@dataclass
class InstrumentInfo:
    symbol: str
    name: str
    token: str = ""
    isin: str = ""


@dataclass
class RefData:
    prev_close: Optional[float]
    prev_day_volume: Optional[float]
    prev_session_date: str = ""


@dataclass
class Quote:
    symbol: str
    ltp: Optional[float]
    volume: Optional[float]          # cumulative traded quantity today; None = missing (NOT zero)
    quote_time: Optional[datetime]   # feed/exchange timestamp, tz-aware
    prev_close: Optional[float] = None  # feed's own previous close, used only as fallback
    buy_quantity: Optional[float] = None     # Total buy/bid order quantity in depth
    sell_quantity: Optional[float] = None    # Total sell/ask order quantity in depth
    vwap: Optional[float] = None             # Volume-weighted average price
    depth: Optional[dict] = None             # 5-level market depth (buy & sell ladders)
    oi: Optional[float] = None                # Open Interest (F&O / Options)
    open: Optional[float] = None
    high: Optional[float] = None
    low: Optional[float] = None
    change: Optional[float] = None
    change_pct: Optional[float] = None
    market_cap: Optional[float] = None


class ProviderError(Exception):
    """Recoverable provider failure (timeout, 5xx, rate limit...)."""


class MarketDataProvider(ABC):
    mode: str = "LIVE"  # "LIVE" or "DEMO"
    name: str = "base"

    @abstractmethod
    def fetch_universe(self) -> list[InstrumentInfo]:
        """Active, regular NSE equity shares (no ETFs/debt/suspended)."""

    @abstractmethod
    def fetch_reference(self, instruments: list[InstrumentInfo], prev_session: date) -> dict[str, RefData]:
        """Previous trading session's close and total volume. Called once per day and cached."""

    @abstractmethod
    def fetch_quotes(self, symbols: list[str], as_of: datetime) -> dict[str, Quote]:
        """Latest quotes. Symbols the feed did not return are simply absent (partial responses OK)."""
