# Telegram alerts (optional)

1. In Telegram, message **@BotFather** → `/newbot` → copy the bot token.
2. Open a chat with your new bot (or add it to a group) and send any message.
3. Find your chat id: open `https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser and read `message.chat.id` (group ids are negative).
4. Set in `.env`:
   ```
   TELEGRAM_BOT_TOKEN=123456:ABC...
   TELEGRAM_CHAT_ID=123456789
   ```
5. Restart the backend. Alerts use the exact format from the spec; DEMO alerts are prefixed `[DEMO - SYNTHETIC DATA]`.

Delivery failures are logged (never the token) and recorded as `telegram_sent=false`; they never block scanning. Deduplication (30 min per symbol) applies to Telegram too, since it is applied before sending.
