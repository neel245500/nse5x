---
title: NSE 5X Volume Scanner
emoji: 📊
colorFrom: indigo
colorTo: green
sdk: docker
app_port: 7860
---

# NSE 5X Volume Spike Scanner

Real-time scanner for NSE equities. Every 90 s (from 09:16:00 IST on trading days) it flags stocks that satisfy **all** of:

1. LTP **> ₹100**
2. Price change **≥ +1%** vs previous trading day's close
3. Cumulative volume today **≥ 5 ×** expected cumulative volume, where expected = (previous-day volume ÷ 375) × completed session minutes

It is an **informational scanner**. It places no orders and a spike is not a buy/sell recommendation.

## Quick start (DEMO mode, no credentials)

```bash
cp .env.example .env                 # DATA_MODE=DEMO by default
# backend
cd backend && python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
cp ../.env .env 2>/dev/null; HOLIDAYS_FILE=../holidays.json uvicorn app.main:app --port 8000
# frontend (new terminal)
cd frontend && npm install && npm run dev       # http://localhost:5173
```
DEMO shows a yellow banner, uses synthetic `DEMO####` symbols, and outside market hours runs a flagged 10x simulated clock so you can watch alerts appear.

## LIVE mode
See [docs/PROVIDERS.md](docs/PROVIDERS.md). Set `DATA_MODE=LIVE`, `KITE_API_KEY`, `KITE_ACCESS_TOKEN`, and fill `holidays.json` from NSE's official holiday list.

## Docker
```bash
cp .env.example .env     # set POSTGRES_PASSWORD (+ credentials for LIVE)
docker compose up --build
# UI: http://localhost:8080
```
Production notes: put it behind HTTPS (Caddy/nginx/Traefik), set `API_KEY`, restrict `CORS_ORIGINS`, keep **one** backend worker, back up the Postgres volume, and automate the daily broker token refresh.

## Tests
```bash
cd backend && . .venv/bin/activate && python -m pytest -q
cd frontend && npx tsc --noEmit
```
36 tests cover: /375, elapsed-minute convention, exactly-5X vs below, price = ₹100 vs above, change = +1% vs below, missing/zero volume, 30-min dedup, holidays and session boundaries, stale quotes, API failure + recovery, IST handling, no-overlap, reference caching, and an API integration test. All fixtures are synthetic and labelled so.

## Formulas (documented convention)
```
elapsed_minutes       = floor((as_of − 09:15:00 IST) / 60 s), clamped to 0..375   # completed minutes only
expected_per_minute   = previous_day_volume / 375
expected_cumulative   = expected_per_minute × elapsed_minutes
spike_ratio           = actual_cumulative / expected_cumulative
spike_pct             = (actual − expected) / expected × 100
volume_diff           = actual − expected
```
At 09:16:00 elapsed = 1 (not the full-day figure). Missing/zero previous volume, zero elapsed minutes, or missing/stale quotes → ratio is `null` and no alert (never ∞, never "missing = 0").

## Architecture
```
providers/ (base, demo, kite) → scanner.py → engine.py (pure calc) → alerts.py (dedup, Telegram)
                                    │                                   │
                              SQLAlchemy models ←───────────────────────┘
APScheduler (90 s grid anchored 09:16:00, max_instances=1, 08:30 reference warm-up)
FastAPI REST + /ws push  →  React/Vite/Tailwind/TanStack Table/lightweight-charts
```
`scan_time` (when we scanned) and `quote_time` (feed timestamp) are stored separately; all DB timestamps are UTC, rendered in IST.

## API
| Endpoint | Purpose |
|---|---|
| `GET /api/status` | mode, market/scanner status, last/next scan, counters |
| `GET /api/stocks?q=&price_gt=&change_gte=&spike_gte=&sort=&order=` | all stocks with metrics |
| `GET /api/stocks/{symbol}` | row, per-scan history, 5-min volumes, alerts |
| `GET /api/alerts?today_only=&limit=` | stored alerts |
| `GET /api/export.csv?...` | filtered CSV (same filters) |
| `POST /api/scan/trigger` | manual scan (needs `X-API-Key` if `API_KEY` set) |
| `WS /ws` | pushes a message after each scan (status + new alert texts) |

## Trading calendar
NSE holidays/special sessions can't be derived by rule. Maintain `holidays.json` (`holidays`, `closures`) from NSE's circulars. Weekends are always excluded. Without the file the UI shows a warning and market status is `UNKNOWN` on weekdays. Special sessions (Muhurat, Saturday sessions) are not regular 375-minute sessions and are not scanned.

## Limitations (please read)
- LIVE is implemented for Kite Connect only and was **not exercised against live credentials here**; verify field names/limits in your account. Other vendors need an adapter.
- Universe filtering excludes ETFs/non-regular series by heuristic (series suffix, name keywords); review the universe count for your data.
- Previous-day volume comes from the broker's daily candle and can differ slightly from NSE official totals.
- Volume at the open is a thin baseline: 5X at 09:16 on 1 minute of expected volume fires easily on opening-auction/early volume. That is per the specification, so treat early alerts with care.
- 5-minute volumes are derived from 90-second snapshots (approximate).
- Telegram/browser notifications and sound are best-effort; the DB alert history is authoritative.
- Database "migrations": the schema is created on startup (`create_all`) and exported to `docs/schema.sql`. For evolving schemas add Alembic.

See also: [docs/TELEGRAM.md](docs/TELEGRAM.md), [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).
