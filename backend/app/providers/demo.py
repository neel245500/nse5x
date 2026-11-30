"""DEMO provider: SYNTHETIC data for trying the UI without credentials.

Nothing here is real NSE data. Symbols are prefixed DEMO so they can never be mistaken for
real tickers, and the whole UI shows a DEMO banner while this provider is active.
"""
from __future__ import annotations

import hashlib
import math
import random
from datetime import date, datetime

from ..engine import elapsed_market_minutes, expected_volume_till_now
from .base import InstrumentInfo, MarketDataProvider, Quote, RefData

N_DEMO = 400


def _rng(symbol: str, salt: str = "") -> random.Random:
    seed = int(hashlib.sha256((symbol + salt).encode()).hexdigest()[:12], 16)
    return random.Random(seed)


class DemoProvider(MarketDataProvider):
    mode = "DEMO"
    name = "demo-synthetic"

    def fetch_universe(self) -> list[InstrumentInfo]:
        return [InstrumentInfo(f"DEMO{i:04d}", f"Synthetic Demo Company {i:04d} Ltd", token=str(i))
                for i in range(1, N_DEMO + 1)]

    def _static(self, symbol: str):
        r = _rng(symbol, "static")
        prev_close = round(r.uniform(40, 3000), 2)
        prev_vol = int(math.exp(r.uniform(math.log(2e4), math.log(5e6))))
        # ~4% of symbols are "hot": volume runs well above normal and price drifts up
        hot = r.random() < 0.04
        base_ratio = r.uniform(5.5, 9.0) if hot else math.exp(r.gauss(0.0, 0.6))
        drift_pct = r.uniform(1.2, 3.5) if hot else r.gauss(0.0, 1.2)
        return prev_close, prev_vol, base_ratio, drift_pct

    def fetch_reference(self, instruments, prev_session: date):
        out = {}
        for ins in instruments:
            pc, pv, _, _ = self._static(ins.symbol)
            out[ins.symbol] = RefData(pc, float(pv), prev_session.isoformat())
        return out

    def fetch_quotes(self, symbols, as_of: datetime):
        elapsed = max(elapsed_market_minutes(as_of), 1)
        out = {}
        for s in symbols:
            pc, pv, base_ratio, drift = self._static(s)
            r = _rng(s, f"t{elapsed}")
            exp = expected_volume_till_now(pv, elapsed) or 0.0
            vol = int(exp * base_ratio * r.uniform(0.9, 1.1))
            ltp = round(pc * (1 + (drift + r.gauss(0, 0.15)) / 100.0), 2)
            vwap = round(pc * (1 + (drift * 0.4) / 100.0), 2)

            # Order Flow & Market Depth simulation
            is_hot = base_ratio >= 5.0
            buy_share = r.uniform(0.64, 0.78) if is_hot else r.uniform(0.46, 0.54)
            depth_pool = max(1000, int(pv * 0.02 * r.uniform(0.8, 1.3)))
            total_buy = int(depth_pool * buy_share)
            total_sell = max(500, depth_pool - total_buy)

            # 5-level market depth with liquidity walls (Kis price par jyada hai)
            tick = round(max(0.05, ltp * 0.0005), 2)
            buy_depth = []
            sell_depth = []

            # In buy depth: Level 2 or 3 has the highest liquidity wall (Support price)
            b_weights = [0.15, 0.45, 0.25, 0.10, 0.05] if is_hot else [0.25, 0.20, 0.20, 0.20, 0.15]
            for idx, w in enumerate(b_weights):
                p_level = round(ltp - (idx + 1) * tick * 2, 2)
                q_level = int(total_buy * w)
                buy_depth.append({"price": p_level, "quantity": q_level, "orders": max(1, int(q_level / 120))})

            # In sell depth: Level 3 or 4 has the highest liquidity wall (Resistance price)
            s_weights = [0.10, 0.15, 0.25, 0.40, 0.10] if is_hot else [0.20, 0.20, 0.20, 0.20, 0.20]
            for idx, w in enumerate(s_weights):
                p_level = round(ltp + (idx + 1) * tick * 2, 2)
                q_level = int(total_sell * w)
                sell_depth.append({"price": p_level, "quantity": q_level, "orders": max(1, int(q_level / 150))})

            depth_data = {"buy": buy_depth, "sell": sell_depth}

            out[s] = Quote(
                s,
                ltp,
                float(vol),
                as_of,
                pc,
                buy_quantity=float(total_buy),
                sell_quantity=float(total_sell),
                vwap=vwap,
                depth=depth_data,
            )
        return out
