import urllib.request
import json

with urllib.request.urlopen("http://localhost:8000/api/paper/summary") as resp:
    data = json.loads(resp.read().decode())
    print("Keys in summary:", list(data.keys()))
    print("Settings in summary:", data.get("settings"))
    print("Stats in summary:", data.get("stats"))
