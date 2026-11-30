import os
os.environ["DATA_MODE"] = "LIVE"
os.environ["PROVIDER"] = "kite"
os.environ["DATABASE_URL"] = "sqlite://"
os.environ["HOLIDAYS_FILE"] = "/nonexistent.json"
os.environ["TELEGRAM_BOT_TOKEN"] = ""
os.environ["TELEGRAM_CHAT_ID"] = ""

from fastapi.testclient import TestClient
from app.main import app


def test_kite_endpoints():
    with TestClient(app) as c:
        # 1. status
        st = c.get("/api/kite/status").json()
        assert "configured" in st
        assert "connected" in st
        assert st["timezone"] == "Asia/Kolkata"

        # 2. verify with dummy tokens should return connected=False and error
        v = c.post("/api/kite/verify", json={"api_key": "dummy_key", "access_token": "dummy_tok"}).json()
        assert v["connected"] is False
        assert v["error"]

        # 3. restart
        res = c.post("/api/server/restart").json()
        assert res["ok"] is True
