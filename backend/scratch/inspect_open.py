import sqlite3

conn = sqlite3.connect('c:/Users/Neel/Downloads/nse5x/nse5x/backend/nse5x.db')
cur = conn.cursor()
cur.execute("SELECT id, symbol, entry_price, quantity, target_price, sl_price, entry_time FROM paper_trades WHERE status='OPEN'")
rows = cur.fetchall()
print(f"Total open: {len(rows)}")
for r in rows[:10]:
    print(r)
conn.close()
