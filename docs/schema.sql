-- PostgreSQL schema (generated from app/models.py). The app also runs create_all() on startup.
CREATE TABLE alerts (
	id SERIAL NOT NULL, 
	symbol VARCHAR(32) NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	alert_time TIMESTAMP WITH TIME ZONE NOT NULL, 
	mode VARCHAR(8) NOT NULL, 
	ltp FLOAT NOT NULL, 
	change_pct FLOAT NOT NULL, 
	prev_close FLOAT NOT NULL, 
	prev_day_volume FLOAT NOT NULL, 
	expected_per_min FLOAT NOT NULL, 
	expected_cum FLOAT NOT NULL, 
	actual_volume FLOAT NOT NULL, 
	volume_diff FLOAT NOT NULL, 
	spike_ratio FLOAT NOT NULL, 
	message TEXT NOT NULL, 
	telegram_sent BOOLEAN NOT NULL, 
	trade_date VARCHAR(10) NOT NULL, 
	PRIMARY KEY (id)
);
CREATE INDEX ix_alerts_alert_time ON alerts (alert_time);
CREATE INDEX ix_alerts_trade_date ON alerts (trade_date);
CREATE INDEX ix_alerts_symbol ON alerts (symbol);
CREATE TABLE instruments (
	symbol VARCHAR(32) NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	token VARCHAR(32) NOT NULL, 
	isin VARCHAR(16) NOT NULL, 
	active BOOLEAN NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (symbol)
);
CREATE TABLE reference (
	symbol VARCHAR(32) NOT NULL, 
	trade_date VARCHAR(10) NOT NULL, 
	prev_close FLOAT, 
	prev_day_volume FLOAT, 
	prev_session_date VARCHAR(10) NOT NULL, 
	PRIMARY KEY (symbol, trade_date)
);
CREATE TABLE scan_runs (
	id SERIAL NOT NULL, 
	started_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	finished_at TIMESTAMP WITH TIME ZONE, 
	mode VARCHAR(8) NOT NULL, 
	ok BOOLEAN NOT NULL, 
	n_symbols INTEGER NOT NULL, 
	n_quotes INTEGER NOT NULL, 
	n_stale INTEGER NOT NULL, 
	error TEXT NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE snapshots (
	id SERIAL NOT NULL, 
	scan_id INTEGER NOT NULL, 
	symbol VARCHAR(32) NOT NULL, 
	scan_time TIMESTAMP WITH TIME ZONE NOT NULL, 
	quote_time TIMESTAMP WITH TIME ZONE, 
	ltp FLOAT, 
	prev_close FLOAT, 
	change_pct FLOAT, 
	prev_day_volume FLOAT, 
	expected_cum FLOAT, 
	actual_volume FLOAT, 
	spike_ratio FLOAT, 
	elapsed_minutes INTEGER NOT NULL, 
	price_ok BOOLEAN NOT NULL, 
	change_ok BOOLEAN NOT NULL, 
	volume_ok BOOLEAN NOT NULL, 
	all_passed BOOLEAN NOT NULL, 
	stale BOOLEAN NOT NULL, 
	trade_date VARCHAR(10) NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(scan_id) REFERENCES scan_runs (id)
);
CREATE INDEX ix_snap_symbol_date ON snapshots (symbol, trade_date, scan_time);
