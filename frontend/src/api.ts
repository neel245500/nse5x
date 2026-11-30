export interface Stats {
  eligible: number; above_price: number; change_ok: number; spike_5x: number; stale: number; alerts_today: number;
}
export interface Status {
  mode: "LIVE" | "DEMO"; provider: string; simulated_clock: boolean; market_status: string;
  calendar_loaded: boolean; now_ist: string; effective_as_of: string | null;
  scanner_status: "RUNNING" | "PAUSED" | "ERROR"; last_error: string;
  last_scan_at: string | null; last_scan_ok: boolean | null; next_scan_at: string | null;
  scan_interval_seconds: number; stats: Stats;
  timezone?: string; timezone_name?: string; timezone_offset?: string;
}
export interface KiteProfile {
  user_id?: string;
  user_name?: string;
  user_shortname?: string;
  email?: string;
  broker?: string;
  user_type?: string;
}
export interface KiteStatus {
  configured: boolean;
  connected: boolean;
  api_key: string;
  has_access_token: boolean;
  has_api_secret?: boolean;
  login_url?: string;
  profile: KiteProfile | null;
  error: string | null;
  provider: string;
  mode: string;
  timezone: string;
  timezone_offset: string;
}
export interface Row {
  symbol: string; name: string; ltp: number | null; prev_close: number | null; price_change: number | null;
  change_pct: number | null; prev_day_volume: number | null; expected_per_min: number | null;
  expected_cum: number | null; actual_volume: number | null; spike_ratio: number | null;
  spike_pct: number | null; volume_diff: number | null; elapsed_minutes: number;
  price_ok: boolean; change_ok: boolean; volume_ok: boolean; all_passed: boolean; data_ok: boolean;
  stale: boolean; quote_time: string | null; scan_time: string; signal: string;
  // 90-Second interval comparison fields
  vol_90s?: number | null;
  expected_90s?: number | null;
  spike_90s?: number | null;
  price_change_90s?: number | null;
  price_change_90s_pct?: number | null;
  vol_trend?: string;
  // Dynamic Targets & Stop Loss (SL) & Exit Strategy ("Nikal Jao")
  entry_price?: number | null;
  stop_loss?: number | null;
  sl_type?: string;
  target_1?: number | null;
  target_2?: number | null;
  target_3?: number | null;
  target_status?: string;
  pnl_pct?: number | null;
  action_signal?: string;
  action_type?: string;
  action_color?: string;
  should_exit?: boolean;
  // Order Flow & Liquidity Walls ("Kis price par jyada hai")
  order_flow_imbalance?: number | null;
  vwap?: number | null;
  max_bid_price?: number | null;
  max_bid_qty?: number | null;
  max_ask_price?: number | null;
  max_ask_qty?: number | null;
  target_reason?: string | null;
  sl_reason?: string | null;
  // Dual Confluence Strategy (EMA + 5X Volume)
  is_confluence?: boolean;
  confluence_signal?: string;
  confluence_score?: number;
  defense_sl?: number;
}
export interface HistoryPoint {
  scan_time: string; quote_time: string | null; ltp: number | null; change_pct: number | null;
  expected_cum: number | null; actual_volume: number | null; spike_ratio: number | null;
  elapsed_minutes: number; price_ok: boolean; change_ok: boolean; volume_ok: boolean; all_passed: boolean; stale: boolean;
}
export interface AlertRec {
  id: number; symbol: string; name: string; alert_time: string; mode: string; ltp: number; change_pct: number;
  prev_close: number; prev_day_volume: number; expected_per_min: number; expected_cum: number;
  actual_volume: number; volume_diff: number; spike_ratio: number; telegram_sent: boolean; message: string;
}
export interface Detail {
  row: Row; history: HistoryPoint[]; alerts: AlertRec[];
  five_min: { current_5m: number | null; previous_5m: number | null; change_vs_previous: number | null } | null;
}

export interface PaperAccount {
  initial_capital: number;
  cash_balance: number;
  margin_multiplier: number;
  total_margin: number;
  used_margin: number;
  available_margin: number;
  buying_power_remaining: number;
  portfolio_value: number;
  realized_pnl: number;
  unrealized_pnl: number;
  total_net_pnl: number;
  total_return_pct: number;
}

export interface PaperPerformance {
  total_trades: number;
  open_trades_count: number;
  closed_trades_count: number;
  winning_trades: number;
  losing_trades: number;
  breakeven_trades: number;
  win_rate_pct: number;
  gross_profit: number;
  gross_loss: number;
  profit_factor: number;
  avg_trade_pnl: number;
  avg_win: number;
  avg_loss: number;
  win_loss_ratio: number;
  best_trade: { symbol: string; pnl: number; pnl_pct: number; exit_reason?: string } | null;
  worst_trade: { symbol: string; pnl: number; pnl_pct: number; exit_reason?: string } | null;
  exit_breakdown: Record<string, number>;
}

export interface PaperSettings {
  auto_execute: boolean;
  allocation_per_trade: number;
  trade_sizing_mode?: "CAPITAL" | "POSITION_VALUE";
  max_open_positions: number;
  target_pct: number;
  sl_pct: number;
  trailing_sl_enabled: boolean;
  exit_on_vol_dry?: boolean;
  vol_dry_threshold?: number;
  target_sl_mode?: "ORDER_FLOW" | "FIXED";
  strategy_mode?: "RANKED_BLAST" | "CONFLUENCE" | "VOLUME_5X_ONLY" | "EMA_ONLY";
  max_risk_per_trade_pct?: number;
  auto_squareoff_time: string;
  nifty_option_capital?: number;
}

export interface PaperSummary {
  account: PaperAccount;
  performance: PaperPerformance;
  settings: PaperSettings;
}

export interface PaperTradeRec {
  id: number;
  symbol: string;
  name: string;
  side: string;
  status: "OPEN" | "CLOSED";
  entry_time: string;
  entry_price: number;
  exit_time: string | null;
  exit_price: number | null;
  current_ltp: number | null;
  quantity: number;
  margin_used: number;
  position_value: number;
  target_price: number;
  sl_price: number;
  initial_sl: number;
  peak_price: number;
  exit_reason: string | null;
  pnl: number | null;
  pnl_pct: number | null;
  spike_ratio_at_entry: number | null;
  trade_date: string;
  vol_trend?: string | null;
  spike_90s?: number | null;
  vol_dry_warning?: boolean;
  order_flow_imbalance?: number | null;
  vwap?: number | null;
  max_bid_price?: number | null;
  max_bid_qty?: number | null;
  max_ask_price?: number | null;
  max_ask_qty?: number | null;
  target_reason?: string | null;
  sl_reason?: string | null;
  strategy_tag?: string | null;
  confluence_score?: number | null;
}

export interface EmaCandle {
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  ema21?: number;
  ema44?: number;
  ema200?: number;
  rsi14?: number;
}

export interface EmaSignalItem {
  symbol: string;
  name: string;
  ltp: number;
  change_pct: number;
  ema21: number;
  ema44: number;
  ema200: number;
  rsi14: number;
  signal_type: "BUY" | "SELL" | "PULLBACK_BUY" | "PULLBACK_SELL" | "BUY_WATCH" | "SELL_WATCH" | "NEUTRAL" | string;
  action_label: string;
  action_color: "emerald" | "rose" | "cyan" | "amber" | "neutral" | string;
  crossover_ok: boolean;
  close_above_or_below_both: boolean;
  trend_200_ok: boolean;
  rsi_ok: boolean;
  all_passed: boolean;
  checklist_score: number;
  dist_to_21_pct: number;
  is_pullback: boolean;
  suggested_entry: number;
  suggested_sl: number;
  suggested_target: number;
  risk_reward: string;
  sl_reason: string;
  target_reason: string;
  is_live_data?: boolean;
  timeframe?: string;
  recent_candles?: EmaCandle[];
}

export interface EmaSignalsResponse {
  status: string;
  timeframe?: string;
  is_live_data?: boolean;
  total_scanned: number;
  count: number;
  summary: {
    buy_setups: number;
    sell_setups: number;
    pullback_setups: number;
    matched_100: number;
  };
  signals: EmaSignalItem[];
}

export interface TelegramStatus {
  configured: boolean;
  bot_token: string;
  chat_id: string;
}

export interface StockFlowBrief {
  symbol: string;
  net_flow_cr: number;
  change_pct: number;
  ltp: number;
}

export interface SectorFlowItem {
  sector: string;
  stock_count: number;
  total_turnover_cr: number;
  net_flow_cr: number;
  inflow_cr: number;
  outflow_cr: number;
  gainer_count: number;
  loser_count: number;
  avg_change_pct: number;
  flow_direction: string;
  top_inflow_stocks: StockFlowBrief[];
  top_outflow_stocks: StockFlowBrief[];
}

export interface MoneyFlowStockItem {
  symbol: string;
  name: string;
  sector: string;
  industry: string;
  is_nse500: boolean;
  ltp: number;
  change_pct: number;
  turnover_cr: number;
  net_flow_cr: number;
  flow_status: "HEAVY_INFLOW" | "MODERATE_INFLOW" | "NEUTRAL" | "MODERATE_OUTFLOW" | "HEAVY_OUTFLOW" | string;
  order_book_imbalance: number;
  cmf_score: number;
  has_order_block: boolean;
  ob_type: string;
  ob_top: number;
  ob_bottom: number;
  ob_status: string;
  dist_to_ob_pct: number;
  is_squeeze: boolean;
  bb_bandwidth_pct: number;
  vol_dry_up: boolean;
  blast_score: number;
  blast_label: string;
  action_color: string;
  trigger_entry: number;
  defense_sl: number;
  target_1: number;
  target_2: number;
  target_3: number;
  risk_pct: number;
  reward_pct: number;
  risk_reward: string;
  why_ready: string;
  recent_candles?: EmaCandle[];
}

export interface MoneyFlowSummaryResponse {
  status: string;
  as_of: string;
  is_nse500_filter: boolean;
  total_analyzed: number;
  market_summary: {
    total_turnover_cr: number;
    total_inflow_cr: number;
    total_outflow_cr: number;
    net_market_flow_cr: number;
    blast_ready_count: number;
    sectors_count: number;
  };
  sectors: SectorFlowItem[];
  top_outflow_sectors: SectorFlowItem[];
  top_inflow_sectors: SectorFlowItem[];
  blast_ready_stocks: MoneyFlowStockItem[];
  top_inflow_stocks: MoneyFlowStockItem[];
  top_outflow_stocks: MoneyFlowStockItem[];
  all_stocks: MoneyFlowStockItem[];
}

export interface MoneyFlowStocksResponse {
  status: string;
  count: number;
  total: number;
  stocks: MoneyFlowStockItem[];
}

export interface EmaExecutePayload {
  symbol: string;
  signal_type: string;
  side?: "BUY" | "SELL" | string;
  entry_price?: number;
  target_price?: number;
  sl_price?: number;
  quantity?: number;
  target_reason?: string;
  sl_reason?: string;
}

const KEY = (import.meta.env.VITE_API_KEY as string | undefined) ?? "";

async function get<T>(path: string): Promise<T> {
  const r = await fetch(path, { headers: KEY ? { "X-API-Key": KEY } : {} });
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
  return r.json();
}

async function post<T>(path: string, body: any): Promise<T> {
  const r = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(KEY ? { "X-API-Key": KEY } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    let msg = `${r.status} ${r.statusText}`;
    try {
      const err = await r.json();
      if (err.detail) msg = err.detail;
    } catch (_) { }
    throw new Error(msg);
  }
  return r.json();
}

export const api = {
  stocks: () => get<{ status: Status; count: number; rows: Row[] }>("/api/stocks?sort=spike_ratio&order=desc"),
  detail: (s: string) => get<Detail>(`/api/stocks/${encodeURIComponent(s)}`),
  alerts: () => get<AlertRec[]>("/api/alerts?limit=500"),
  kiteStatus: () => get<KiteStatus>("/api/kite/status"),
  kiteVerify: (apiKey: string, accessToken: string) =>
    post<{ connected: boolean; profile: KiteProfile | null; error: string | null }>("/api/kite/verify", {
      api_key: apiKey,
      access_token: accessToken,
    }),
  kiteConnect: (apiKey: string, accessToken: string) =>
    post<{ ok: boolean; connected: boolean; profile: KiteProfile; message: string }>("/api/kite/connect", {
      api_key: apiKey,
      access_token: accessToken,
    }),
  kiteExchangeToken: (requestTokenOrUrl: string, apiKey = "", apiSecret = "") =>
    post<{ ok: boolean; connected: boolean; profile: KiteProfile; message: string }>("/api/kite/exchange-token", {
      request_token_or_url: requestTokenOrUrl,
      api_key: apiKey,
      api_secret: apiSecret,
    }),
  kiteDisconnect: () =>
    post<{ ok: boolean; connected: boolean }>("/api/kite/disconnect", {}),
  restartServer: () =>
    post<{ ok: boolean; message: string; status: Status }>("/api/server/restart", {}),
  paperSummary: () => get<PaperSummary>("/api/paper/summary"),
  paperPositions: () => get<PaperTradeRec[]>("/api/paper/positions"),
  paperTrades: (filter = "ALL", limit = 200) =>
    get<PaperTradeRec[]>(`/api/paper/trades?filter_type=${filter}&limit=${limit}`),
  paperUpdateSettings: (settings: Partial<PaperSettings> & { margin_multiplier?: number }) =>
    post<PaperSummary>("/api/paper/settings", settings),
  paperCloseTrade: (tradeId: number) => post<PaperTradeRec>(`/api/paper/trade/${tradeId}/close`, {}),
  paperCloseAll: () => post<{ ok: boolean; count: number; closed: PaperTradeRec[] }>("/api/paper/close-all", {}),
  paperReset: (capital = 100000) => post<PaperSummary>("/api/paper/reset", { capital }),
  paperOrder: (symbol: string, quantity?: number) => post<PaperTradeRec>("/api/paper/order", { symbol, quantity }),
  emaSignals: (filterType = "ALL", timeframe = "15minute") =>
    get<EmaSignalsResponse>(`/api/ema/signals?filter_type=${encodeURIComponent(filterType)}&timeframe=${encodeURIComponent(timeframe)}`),
  emaStockDetail: (symbol: string, timeframe = "15minute") =>
    get<EmaSignalItem>(`/api/ema/stock/${encodeURIComponent(symbol)}?timeframe=${encodeURIComponent(timeframe)}`),
  emaExecute: (payload: EmaExecutePayload) =>
    post<PaperTradeRec>("/api/ema/execute", payload),
  telegramStatus: () => get<TelegramStatus>("/api/telegram/status"),
  telegramConfigure: (botToken: string, chatId: string) =>
    post<{ ok: boolean; configured: boolean; message: string }>("/api/telegram/configure", {
      bot_token: botToken,
      chat_id: chatId,
    }),
  telegramTest: (botToken = "", chatId = "") =>
    post<{ ok: boolean; message: string }>("/api/telegram/test", {
      bot_token: botToken,
      chat_id: chatId,
    }),
  moneyFlowSummary: (nse500Only = true, forceRefresh = false) =>
    get<MoneyFlowSummaryResponse>(`/api/moneyflow/summary?nse500_only=${nse500Only}&force_refresh=${forceRefresh}`),
  moneyFlowStocks: (nse500Only = true, sector = "ALL", setup = "ALL", q = "", limit = 150) =>
    get<MoneyFlowStocksResponse>(
      `/api/moneyflow/stocks?nse500_only=${nse500Only}&sector=${encodeURIComponent(sector)}&setup=${encodeURIComponent(setup)}&q=${encodeURIComponent(q)}&limit=${limit}`
    ),
  moneyFlowBlastReady: (nse500Only = true, limit = 50) =>
    get<{ status: string; count: number; stocks: MoneyFlowStockItem[] }>(
      `/api/moneyflow/blast-ready?nse500_only=${nse500Only}&limit=${limit}`
    ),
  moneyFlowStockDetail: (symbol: string) =>
    get<{ status: string; detail: MoneyFlowStockItem }>(`/api/moneyflow/stock/${encodeURIComponent(symbol)}`),
};

// ---- formatting (all times in IST) ----
const dash = "—";
export const fmtNum = (v: number | null | undefined, d = 0) =>
  v == null ? dash : v.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmtPct = (v: number | null | undefined) => (v == null ? dash : `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`);
export const fmtX = (v: number | null | undefined) => (v == null ? dash : `${v.toFixed(2)}x`);
export const fmtTime = (iso: string | null | undefined, withDate = false) =>
  !iso ? dash : new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata", hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit",
    ...(withDate ? { day: "2-digit", month: "short" } : {}),
  });
