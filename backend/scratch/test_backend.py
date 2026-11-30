import urllib.request
import json
import time

time.sleep(2)
try:
    with urllib.request.urlopen("http://localhost:8000/api/health") as resp:
        print("Health status:", resp.status, resp.read().decode())
    
    with urllib.request.urlopen("http://localhost:8000/api/paper/summary") as resp:
        data = json.loads(resp.read().decode())
        print("Paper account summary:")
        print("Target pct:", data.get("account", {}).get("target_pct"))
        print("SL pct:", data.get("account", {}).get("sl_pct"))
        print("Max open:", data.get("account", {}).get("max_open_positions"))
        print("Strategy mode:", data.get("account", {}).get("strategy_mode"))
        print("Exit on vol dry:", data.get("account", {}).get("exit_on_vol_dry"))
except Exception as e:
    print("Error:", e)
