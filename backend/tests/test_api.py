"""API smoke/integration test against the DEMO provider (synthetic data)."""
import os

os.environ["DATA_MODE"] = "DEMO"
os.environ["DATABASE_URL"] = "sqlite://"
os.environ["HOLIDAYS_FILE"] = "/nonexistent.json"
os.environ["TELEGRAM_BOT_TOKEN"] = ""
os.environ["TELEGRAM_CHAT_ID"] = ""

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


def test_api_end_to_end():
    with TestClient(app) as c:
        import time
        for _ in range(40):  # boot scan runs ~1s after startup
            r = c.get("/api/stocks").json()
            if r["count"]:
                break
            time.sleep(0.25)
        assert r["status"]["mode"] == "DEMO"
        assert r["count"] > 100
        assert all(x["symbol"].startswith("DEMO") for x in r["rows"])
        # sorting
        asc = c.get("/api/stocks?sort=ltp&order=asc").json()["rows"]
        ltps = [x["ltp"] for x in asc if x["ltp"] is not None]
        assert ltps == sorted(ltps)
        desc = c.get("/api/stocks?sort=spike_ratio&order=desc").json()["rows"]
        sr = [x["spike_ratio"] for x in desc if x["spike_ratio"] is not None]
        assert sr == sorted(sr, reverse=True)
        # filters
        f = c.get("/api/stocks?spike_gte=5&price_gt=true&change_gte=true").json()
        assert all(x["spike_ratio"] >= 5 and x["price_ok"] and x["change_ok"] for x in f["rows"])
        assert c.get("/api/stocks?sort=bogus").status_code == 400
        # search
        assert c.get("/api/stocks?q=DEMO0001").json()["count"] >= 1
        # csv
        csv = c.get("/api/export.csv?spike_gte=5")
        assert csv.status_code == 200 and "mode=DEMO" in csv.text
        # detail + alerts
        sym = desc[0]["symbol"]
        d = c.get(f"/api/stocks/{sym}").json()
        assert d["row"]["symbol"] == sym and len(d["history"]) >= 1
        assert c.get("/api/stocks/NOPE").status_code == 404
        assert isinstance(c.get("/api/alerts").json(), list)
        assert c.get("/api/status").json()["scan_interval_seconds"] in (15, 90)
