# Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| Yellow "DEMO MODE" banner | `DATA_MODE=DEMO`. Set `LIVE` + broker credentials. |
| Backend won't start in LIVE: `KITE_API_KEY / KITE_ACCESS_TOKEN not set` | Fill `.env`. |
| `auth failed (401/403)` in logs / red "Scanner error" | Kite access token expired (daily). Regenerate and restart. |
| `rate limited (429)` | Reduce load; the provider retries with backoff. Don't run two backends on one key. |
| Scanner status PAUSED | Outside 09:16-15:30 IST, weekend, or a date in `holidays.json`. Expected. |
| Market status UNKNOWN | Holiday calendar file missing/not loaded. Fill `holidays.json`. |
| First LIVE scan is slow / table empty at 09:16 | Reference (previous-day volume) is still loading (~12-15 min). The 08:30 warm-up normally handles this; don't start the stack at 09:10. |
| Many rows STALE | Quote timestamps older than `STALE_QUOTE_SECONDS` (illiquid stocks, or feed lag). Check the feed; raise the limit only deliberately. |
| "Live push disconnected" | WebSocket blocked by a proxy. The UI falls back to polling every 15 s. Ensure your reverse proxy upgrades `/ws` (see `frontend/nginx.conf`). |
| Duplicate scanning | Run exactly one backend worker (`--workers 1`); the scheduler is in-process. |
| No alerts although a stock "looks" 5X | All three conditions must pass on completed-minute volume; see the stock's scan history for the exact numbers per scan. Stale or missing volume never alerts. |
| Docker: `POSTGRES_PASSWORD` error | Set it in `.env`. |
| CSV shows `'=...` | Intentional: formula-injection guard on text fields. |
