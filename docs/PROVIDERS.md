# Market-data provider guide

The scanner needs, per NSE equity: **LTP, cumulative traded volume today, quote timestamp**, plus (once per day) the **previous session's close and total volume**. NSE's public website endpoints are not an authorised real-time feed, so LIVE mode uses a broker API.

## Option A — Zerodha Kite Connect (implemented: `app/providers/kite.py`)
1. Create a Kite Connect app at https://developers.kite.trade (paid subscription; market data requires the data add-on on your plan).
2. Put `KITE_API_KEY` in `.env`.
3. Each trading morning generate an access token (it expires daily): complete the Kite login flow to get a `request_token`, exchange it with your API secret (see Kite docs), and put the result in `KITE_ACCESS_TOKEN`. Restart the backend (or automate this with a small script/cron).
4. Set `DATA_MODE=LIVE`.

What it calls: `/instruments/NSE` (universe, filtered to `EQ`, excluding `-BE/-SM` style series and ETF/index-fund name heuristics), `/quote` in batches of 500 (throttled to ~1 req/s), and `/instruments/historical/{token}/day` (throttled to ~3 req/s) for previous-session close/volume. The reference fetch for ~2,000 stocks takes roughly 12-15 minutes, so a **08:30 IST warm-up job** runs it before the open; results are cached in the DB, so restarts reuse them.

Verify against Kite's current docs before going live — limits, field names and entitlements can change.

## Option B — another broker / vendor
Implement `MarketDataProvider` (`app/providers/base.py`): `fetch_universe()`, `fetch_reference()`, `fetch_quotes()`, then register it in `build_provider()` in `app/main.py`. Contract: return `volume=None` (not 0) when the feed has no volume, return tz-aware quote timestamps, omit symbols the feed did not answer for.

## DEMO mode
`DATA_MODE=DEMO` uses `DemoProvider`: deterministic **synthetic** data, symbols `DEMO0001…`, a yellow banner in the UI, `[DEMO]` tags on alerts/CSV, and (outside market hours) a clearly flagged 10x simulated clock. It exists to exercise the UI, never as market data.

## Known data caveats
- "Previous-day volume" from a broker's daily candle may differ slightly from NSE's official total (e.g. block/auction treatment). Cross-check a few symbols against NSE bhavcopy.
- Stocks that haven't traded recently can have old quote timestamps and will be marked STALE (no alerts) once older than `STALE_QUOTE_SECONDS`.
