import sqlite3

conn = sqlite3.connect('c:/Users/Neel/Downloads/nse5x/nse5x/backend/nse5x.db')
cur = conn.cursor()

# Update settings for account id=1
cur.execute("""
    UPDATE paper_account
    SET target_pct = 3.5,
        sl_pct = 1.2,
        max_open_positions = 6,
        allocation_per_trade = 150000.0,
        exit_on_vol_dry = 0,
        strategy_mode = 'CONFLUENCE',
        max_risk_per_trade_pct = 1.2,
        target_sl_mode = 'ORDER_FLOW'
    WHERE id = 1
""")
conn.commit()

cur.execute("SELECT id, target_pct, sl_pct, max_open_positions, allocation_per_trade, exit_on_vol_dry, strategy_mode, max_risk_per_trade_pct FROM paper_account WHERE id=1")
row = cur.fetchone()
print("Updated paper_account:", row)
conn.close()
