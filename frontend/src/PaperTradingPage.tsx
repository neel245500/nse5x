import { useEffect, useRef, useState } from "react";
import {
  AlertRec,
  PaperAccount,
  PaperPerformance,
  PaperSettings,
  PaperSummary,
  PaperTradeRec,
  Row,
  api,
  fmtNum,
  fmtPct,
  fmtTime,
  fmtX,
} from "./api";

interface NiftyOIAnalysisData {
  spot_price: number;
  atm_strike: number;
  nearest_expiry: string;
  pcr: number;
  total_call_oi: number;
  total_put_oi: number;
  max_call_oi_strike: number;
  max_put_oi_strike: number;
  sentiment: string;
  signal_type: string;
  recommended_strike?: string;
  recommended_tradingsymbol?: string;
  entry_premium?: number;
  target_premium?: number;
  sl_premium?: number;
  lot_size: number;
  reason: string;
  analyzed_at: string;
}

export default function PaperTradingPage(props: {
  rows: Row[];
  alerts?: AlertRec[];
  onRefreshAll: () => void;
  onSelect?: (s: string) => void;
}) {
  const [summary, setSummary] = useState<PaperSummary | null>(null);
  const [positions, setPositions] = useState<PaperTradeRec[]>([]);
  const [trades, setTrades] = useState<PaperTradeRec[]>([]);
  const [niftyOI, setNiftyOI] = useState<NiftyOIAnalysisData | null>(null);
  const [activeTab, setActiveTab] = useState<"alerts" | "positions" | "history">("alerts");
  const [tradeFilter, setTradeFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(false);
  const [actionNotice, setActionNotice] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  // Settings edit modal / form state
  const [showSettings, setShowSettings] = useState(false);
  const [settingsForm, setSettingsForm] = useState<PaperSettings>({
    auto_execute: true,
    allocation_per_trade: 150000,
    trade_sizing_mode: "CAPITAL",
    max_open_positions: 6,
    target_pct: 3.5,
    sl_pct: 1.2,
    trailing_sl_enabled: true,
    exit_on_vol_dry: false,
    vol_dry_threshold: 1.0,
    target_sl_mode: "ORDER_FLOW",
    strategy_mode: "CONFLUENCE",
    max_risk_per_trade_pct: 1.2,
    auto_squareoff_time: "15:15:00",
    nifty_option_capital: 100000,
  });

  // Manual trade modal state
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualSymbol, setManualSymbol] = useState("");
  const [manualQty, setManualQty] = useState<number | "">("");
  const [priceDirection, setPriceDirection] = useState<Record<string, "up" | "down">>({});
  const [lastTickTs, setLastTickTs] = useState<string>("");
  const prevPricesRef = useRef<Record<string, number>>({});

  const updatePositionsWithPriceDirection = (newPositions: PaperTradeRec[]) => {
    const nextDir: Record<string, "up" | "down"> = { ...priceDirection };
    newPositions.forEach((p) => {
      const prev = prevPricesRef.current[p.symbol];
      if (p.current_ltp != null && prev != null) {
        if (p.current_ltp > prev) nextDir[p.symbol] = "up";
        else if (p.current_ltp < prev) nextDir[p.symbol] = "down";
      }
      if (p.current_ltp != null) {
        prevPricesRef.current[p.symbol] = p.current_ltp;
      }
    });
    setPriceDirection(nextDir);
    setPositions(newPositions);
  };

  const loadData = async () => {
    try {
      const [sum, pos, trs] = await Promise.all([
        api.paperSummary(),
        api.paperPositions(),
        api.paperTrades(tradeFilter, 200),
      ]);
      setSummary(sum);
      updatePositionsWithPriceDirection(pos);
      setTrades(trs);
      if (sum.settings) {
        setSettingsForm(sum.settings);
      }
      try {
        const oiRes = await fetch("/api/nifty/oi-chain");
        if (oiRes.ok) {
          const oiData = await oiRes.json();
          if (oiData && oiData.spot_price) setNiftyOI(oiData);
        }
      } catch (err) {}
    } catch (e: any) {
      console.error("Failed to load paper trading data:", e);
    }
  };

  const handleTriggerNiftyTrade = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/nifty/trigger-oi-trade", { method: "POST" });
      const data = await res.json();
      if (data.ok) {
        setActionNotice({
          type: "success",
          text: `🎯 NIFTY Option Trade Executed: ${data.trade.symbol} @ ₹${data.trade.entry_price} (Target: ₹${data.trade.target_price} | SL: ₹${data.trade.sl_price})`
        });
        await loadData();
      } else {
        setActionNotice({ type: "error", text: data.message || "Failed to execute option trade" });
      }
    } catch (e: any) {
      setActionNotice({ type: "error", text: e.message || String(e) });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 8000); // 8-second background poll fallback (WebSocket delivers 1s real-time ticks)
    return () => clearInterval(interval);
  }, [tradeFilter]);

  // WebSocket 1-second real-time paper tick subscription
  useEffect(() => {
    const handleWs = (evt: Event) => {
      const detail = (evt as CustomEvent).detail;
      if (!detail) return;
      if (detail.type === "paper_tick") {
        if (detail.summary) setSummary(detail.summary);
        if (detail.positions) updatePositionsWithPriceDirection(detail.positions);
        if (detail.nifty_oi && detail.nifty_oi.spot_price) setNiftyOI(detail.nifty_oi);
        setLastTickTs(new Date().toLocaleTimeString());
      } else if (
        detail.type === "paper_event" ||
        detail.type === "paper_trade_closed" ||
        detail.type === "paper_all_closed"
      ) {
        loadData();
      }
    };
    window.addEventListener("nse5x_ws", handleWs);
    return () => window.removeEventListener("nse5x_ws", handleWs);
  }, []);

  const handleQuickExecuteAlert = async (sym: string) => {
    try {
      setLoading(true);
      await api.paperOrder(sym);
      setActionNotice({ type: "success", text: `Executed 5X paper trade for alert ${sym}!` });
      await loadData();
      props.onRefreshAll();
      setActiveTab("positions");
    } catch (err: any) {
      setActionNotice({ type: "error", text: `Order failed: ${err.message || err}` });
    } finally {
      setLoading(false);
    }
  };

  const handleToggleAutoExecute = async () => {
    if (!summary) return;
    const nextVal = !summary.settings.auto_execute;
    try {
      setLoading(true);
      const res = await api.paperUpdateSettings({ auto_execute: nextVal });
      setSummary(res);
      setActionNotice({
        type: nextVal ? "success" : "info",
        text: nextVal
          ? "Automated Execution ACTIVE: 5X Volume Spike alerts will auto-trade with 5x leverage."
          : "Automated Execution PAUSED: New alerts will not be auto-traded.",
      });
    } catch (err: any) {
      setActionNotice({ type: "error", text: `Failed to update setting: ${err.message || err}` });
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      const res = await api.paperUpdateSettings(settingsForm);
      setSummary(res);
      setShowSettings(false);
      setActionNotice({ type: "success", text: "Paper trading parameters updated successfully." });
    } catch (err: any) {
      setActionNotice({ type: "error", text: `Failed to save parameters: ${err.message || err}` });
    } finally {
      setLoading(false);
    }
  };

  const handleClosePosition = async (id: number, sym: string) => {
    if (!confirm(`Are you sure you want to square off position for ${sym}?`)) return;
    try {
      setLoading(true);
      await api.paperCloseTrade(id);
      setActionNotice({ type: "info", text: `Squared off position ${sym} at market price.` });
      await loadData();
    } catch (err: any) {
      setActionNotice({ type: "error", text: `Failed to square off: ${err.message || err}` });
    } finally {
      setLoading(false);
    }
  };

  const handleCloseAll = async () => {
    if (!positions.length) return;
    if (!confirm(`Square off ALL ${positions.length} open positions immediately?`)) return;
    try {
      setLoading(true);
      const res = await api.paperCloseAll();
      setActionNotice({ type: "info", text: `Squared off all ${res.count} open positions.` });
      await loadData();
    } catch (err: any) {
      setActionNotice({ type: "error", text: `Failed to square off all: ${err.message || err}` });
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (capital = 1000000) => {
    if (!confirm(`Reset paper trading account back to ₹${fmtNum(capital)} capital? (All trade history will be cleared)`)) return;
    try {
      setLoading(true);
      const res = await api.paperReset(capital);
      setSummary(res);
      setActionNotice({ type: "success", text: `Account reset to ₹${fmtNum(capital)}. Each stock will trade with ₹1,00,000 capital.` });
      await loadData();
      props.onRefreshAll();
    } catch (err: any) {
      setActionNotice({ type: "error", text: `Reset failed: ${err.message || err}` });
    } finally {
      setLoading(false);
    }
  };

  const handleManualOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualSymbol.trim()) {
      setActionNotice({ type: "error", text: "Please enter or select a valid stock symbol." });
      return;
    }
    try {
      setLoading(true);
      const q = typeof manualQty === "number" && manualQty > 0 ? manualQty : undefined;
      await api.paperOrder(manualSymbol.trim().toUpperCase(), q);
      setShowManualModal(false);
      setManualSymbol("");
      setManualQty("");
      setActionNotice({ type: "success", text: `Manual paper BUY executed for ${manualSymbol.toUpperCase()} with 5x leverage.` });
      await loadData();
    } catch (err: any) {
      setActionNotice({ type: "error", text: `Order failed: ${err.message || err}` });
    } finally {
      setLoading(false);
    }
  };

  const acc: PaperAccount = summary?.account ?? {
    initial_capital: 100000,
    cash_balance: 100000,
    margin_multiplier: 5,
    total_margin: 500000,
    used_margin: 0,
    available_margin: 100000,
    buying_power_remaining: 500000,
    portfolio_value: 100000,
    realized_pnl: 0,
    unrealized_pnl: 0,
    total_net_pnl: 0,
    total_return_pct: 0,
  };

  const perf: PaperPerformance = summary?.performance ?? {
    total_trades: 0,
    open_trades_count: 0,
    closed_trades_count: 0,
    winning_trades: 0,
    losing_trades: 0,
    breakeven_trades: 0,
    win_rate_pct: 0,
    gross_profit: 0,
    gross_loss: 0,
    profit_factor: 1,
    avg_trade_pnl: 0,
    avg_win: 0,
    avg_loss: 0,
    win_loss_ratio: 0,
    best_trade: null,
    worst_trade: null,
    exit_breakdown: {},
  };

  const settings: PaperSettings = summary?.settings ?? settingsForm;

  // Selected symbol row for manual order preview
  const manualRow = props.rows.find((r) => r.symbol === manualSymbol.toUpperCase());
  const marginUsagePct = Math.min(100, Math.round((acc.used_margin / (acc.initial_capital || 1)) * 100));

  return (
    <div className="space-y-6">
      {/* Action Notice Alert */}
      {actionNotice && (
        <div
          className={`p-3.5 rounded-lg border flex items-center justify-between text-sm transition-all ${actionNotice.type === "success"
            ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-200"
            : actionNotice.type === "error"
              ? "bg-rose-950/40 border-rose-500/40 text-rose-200"
              : "bg-blue-950/40 border-blue-500/40 text-blue-200"
            }`}
        >
          <div className="flex items-center gap-2">
            <span className="text-base">
              {actionNotice.type === "success" ? "✅" : actionNotice.type === "error" ? "❌" : "ℹ️"}
            </span>
            <span>{actionNotice.text}</span>
          </div>
          <button
            onClick={() => setActionNotice(null)}
            className="text-xs opacity-60 hover:opacity-100 ml-4 px-2 py-0.5 rounded hover:bg-slate-800"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Banner: Automation & Execution Controls */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-lg shadow-black/20">
        <div className="flex items-center gap-4">
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl border ${settings.auto_execute
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
              : "bg-slate-800 border-slate-700 text-slate-400"
              }`}
          >
            {settings.auto_execute ? "🤖" : "⏸️"}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-100">5X Strategy Paper Trading Engine</h2>
              {settings.auto_execute ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 animate-pulse">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                  AUTO-EXECUTE ON
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-800 text-slate-400 border border-slate-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-500"></span>
                  MANUAL ONLY
                </span>
              )}
              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                settings.strategy_mode === "RANKED_BLAST"
                  ? "bg-purple-500/20 text-purple-300 border-purple-500/50"
                  : (settings.strategy_mode || "CONFLUENCE") === "CONFLUENCE"
                  ? "bg-amber-500/20 text-amber-300 border-amber-500/50"
                  : "bg-slate-800 text-slate-300 border-slate-700"
              }`}>
                {settings.strategy_mode === "RANKED_BLAST"
                  ? "🏆 TOP-RANKED BLAST (PAKA PHATEGA)"
                  : (settings.strategy_mode || "CONFLUENCE") === "CONFLUENCE"
                  ? "🔥 DUAL CONFLUENCE (EMA + 5X)"
                  : settings.strategy_mode === "EMA_ONLY"
                  ? "📈 EMA ONLY"
                  : "🚀 5X VOLUME ONLY"}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
                1s LIVE TICKER ACTIVE {lastTickTs && `(${lastTickTs})`}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Universe: <strong className="text-amber-400 font-bold">🏛️ NIFTY 500 (501 Stocks Active)</strong> · Capital Pool: <strong className="text-slate-200">₹{fmtNum(acc.cash_balance)}</strong> · Per Stock Capital:{" "}
              <strong className="text-emerald-400 font-bold">
                ₹{fmtNum(settings.allocation_per_trade)} {settings.trade_sizing_mode === "POSITION_VALUE" ? "Position" : "Margin"}
              </strong> ·{" "}
              Margin: <strong className="text-accent">{acc.margin_multiplier}X Leverage</strong> (Trade Size:{" "}
              <strong className="text-slate-100 font-bold">
                ₹{fmtNum(
                  settings.trade_sizing_mode === "POSITION_VALUE"
                    ? settings.allocation_per_trade
                    : settings.allocation_per_trade * acc.margin_multiplier
                )}
              </strong>/stock) · Target: <strong className="text-emerald-400">+{settings.target_pct}%</strong> · SL:{" "}
              <strong className="text-rose-400">-{settings.sl_pct}%</strong> · Vol Dry Exit:{" "}
              <strong className={settings.exit_on_vol_dry ? "text-amber-400 font-bold" : "text-slate-500"}>
                {settings.exit_on_vol_dry ? "ACTIVE (⚡)" : "OFF"}
              </strong> · Target/SL:{" "}
              <strong className="text-cyan-400 font-bold">
                {settings.target_sl_mode === "FIXED" ? "Fixed (2%/1%)" : "Order Flow (🌊 Dynamic)"}
              </strong> · NIFTY Option Capital:{" "}
              <strong className="text-amber-300 font-bold">
                ₹{fmtNum(settings.nifty_option_capital || 100000)}
              </strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <button
            onClick={handleToggleAutoExecute}
            disabled={loading}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all shadow flex items-center gap-1.5 ${settings.auto_execute
              ? "bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
              : "bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-900/30"
              }`}
          >
            {settings.auto_execute ? "Pause Auto-Execute" : "▶️ Enable Auto-Execute"}
          </button>

          <button
            onClick={() => setShowSettings(!showSettings)}
            className="px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5"
          >
            ⚙️ Strategy Rules
          </button>

          <button
            onClick={() => setShowManualModal(true)}
            className="px-3.5 py-2 rounded-lg text-xs font-medium bg-accent hover:bg-accent/90 text-slate-950 font-bold flex items-center gap-1.5 shadow"
          >
            + Place Trade
          </button>

          {positions.length > 0 && (
            <button
              onClick={handleCloseAll}
              disabled={loading}
              className="px-3 py-2 rounded-lg text-xs font-medium bg-rose-950/60 hover:bg-rose-900 text-rose-200 border border-rose-800/60"
            >
              Square Off All ({positions.length})
            </button>
          )}

          <button
            onClick={() => handleReset(1000000)}
            disabled={loading}
            title="Reset account to fresh capital"
            className="px-2.5 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-transparent hover:border-slate-700"
          >
            🔄 Reset
          </button>
        </div>
      </div>

      {/* Settings Panel Dropdown */}
      {showSettings && (
        <form onSubmit={handleSaveSettings} className="bg-slate-900/90 border border-slate-700 rounded-xl p-5 space-y-4 shadow-xl">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              ⚙️ Customize Paper Trading Strategy Rules
            </h3>
            <button
              type="button"
              onClick={() => setShowSettings(false)}
              className="text-xs text-slate-400 hover:text-slate-200"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
            {/* Strategy Execution Mode (Confluence vs 5X Volume vs EMA) */}
            <div className="sm:col-span-2 md:col-span-4 bg-slate-950 p-3 rounded-lg border border-slate-800">
              <label className="block text-slate-300 font-bold mb-2">
                Strategy Confluence &amp; Ranking Mode ("Sab Sahi Sure Ho - Paka Phatega &amp; Aaj Upar Hi Rahega")
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className={`p-2.5 rounded border cursor-pointer flex items-start gap-2.5 transition-all ${
                  settingsForm.strategy_mode === "RANKED_BLAST"
                    ? "bg-purple-950/40 border-purple-500/50 text-purple-200"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700"
                }`}>
                  <input
                    type="radio"
                    name="strategy_mode"
                    checked={settingsForm.strategy_mode === "RANKED_BLAST"}
                    onChange={() => setSettingsForm({ ...settingsForm, strategy_mode: "RANKED_BLAST" })}
                    className="mt-0.5 text-purple-400"
                  />
                  <div>
                    <div className="font-bold text-slate-100 flex items-center gap-1.5">
                      <span>🏆 Ranked Blast (Paka Phatega)</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300 border border-purple-500/40 font-bold">Top Conviction</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      <strong>Score &ge; 75/100, Price &gt; VWAP, Order Block Demand Retest, Buyer Dominance (&gt;55%)</strong>. Top 1st, 2nd, 3rd ranked shares ko hi execute karega!
                    </div>
                  </div>
                </label>

                <label className={`p-2.5 rounded border cursor-pointer flex items-start gap-2.5 transition-all ${
                  (settingsForm.strategy_mode || "CONFLUENCE") === "CONFLUENCE"
                    ? "bg-amber-950/40 border-amber-500/50 text-amber-200"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700"
                }`}>
                  <input
                    type="radio"
                    name="strategy_mode"
                    checked={(settingsForm.strategy_mode || "CONFLUENCE") === "CONFLUENCE"}
                    onChange={() => setSettingsForm({ ...settingsForm, strategy_mode: "CONFLUENCE" })}
                    className="mt-0.5 text-amber-400"
                  />
                  <div>
                    <div className="font-bold text-slate-100 flex items-center gap-1.5">
                      <span>🔥 Dual Confluence</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">Min Loss</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      <strong>5X Volume + 200 EMA Bull Trend + 21/44 EMA Golden Cross + RSI &gt; 50</strong> dono strategies ek sath confirm hone par hi trade karega.
                    </div>
                  </div>
                </label>

                <label className={`p-2.5 rounded border cursor-pointer flex items-start gap-2.5 transition-all ${
                  settingsForm.strategy_mode === "VOLUME_5X_ONLY"
                    ? "bg-emerald-950/40 border-emerald-500/50 text-emerald-200"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700"
                }`}>
                  <input
                    type="radio"
                    name="strategy_mode"
                    checked={settingsForm.strategy_mode === "VOLUME_5X_ONLY"}
                    onChange={() => setSettingsForm({ ...settingsForm, strategy_mode: "VOLUME_5X_ONLY" })}
                    className="mt-0.5 text-emerald-400"
                  />
                  <div>
                    <div className="font-bold text-slate-100">🚀 Volume 5X Only</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Sirf cumulative volume spike &ge; 5X hone par trade karega (EMA aur macro trend ignore karega).
                    </div>
                  </div>
                </label>

                <label className={`p-2.5 rounded border cursor-pointer flex items-start gap-2.5 transition-all ${
                  settingsForm.strategy_mode === "EMA_ONLY"
                    ? "bg-cyan-950/40 border-cyan-500/50 text-cyan-200"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700"
                }`}>
                  <input
                    type="radio"
                    name="strategy_mode"
                    checked={settingsForm.strategy_mode === "EMA_ONLY"}
                    onChange={() => setSettingsForm({ ...settingsForm, strategy_mode: "EMA_ONLY" })}
                    className="mt-0.5 text-cyan-400"
                  />
                  <div>
                    <div className="font-bold text-slate-100">📈 EMA 21/44/200 + RSI Only</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Sirf EMA Golden Crossover aur RSI momentum setup par trade karega.
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {/* Mode selection for 1 Lakh per stock */}
            <div className="sm:col-span-2 md:col-span-4 bg-slate-950 p-3 rounded-lg border border-slate-800">
              <label className="block text-slate-300 font-bold mb-2">Trade Sizing Mode ("Har stock 1 Lakh se trade kare")</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className={`p-2.5 rounded border cursor-pointer flex items-start gap-2.5 transition-all ${settingsForm.trade_sizing_mode !== "POSITION_VALUE"
                    ? "bg-emerald-950/40 border-emerald-500/50 text-emerald-200"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700"
                  }`}>
                  <input
                    type="radio"
                    name="sizing_mode"
                    checked={settingsForm.trade_sizing_mode !== "POSITION_VALUE"}
                    onChange={() => setSettingsForm({ ...settingsForm, trade_sizing_mode: "CAPITAL", allocation_per_trade: 100000 })}
                    className="mt-0.5 text-accent"
                  />
                  <div>
                    <div className="font-bold text-slate-100">₹1,00,000 Capital Margin per Stock (Recommended)</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Har stock me <strong>₹1 Lakh capital margin</strong> lagega. 5X leverage se total position value = <strong>₹5,00,000</strong> hogi.
                    </div>
                  </div>
                </label>

                <label className={`p-2.5 rounded border cursor-pointer flex items-start gap-2.5 transition-all ${settingsForm.trade_sizing_mode === "POSITION_VALUE"
                    ? "bg-emerald-950/40 border-emerald-500/50 text-emerald-200"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700"
                  }`}>
                  <input
                    type="radio"
                    name="sizing_mode"
                    checked={settingsForm.trade_sizing_mode === "POSITION_VALUE"}
                    onChange={() => setSettingsForm({ ...settingsForm, trade_sizing_mode: "POSITION_VALUE", allocation_per_trade: 100000 })}
                    className="mt-0.5 text-accent"
                  />
                  <div>
                    <div className="font-bold text-slate-100">₹1,00,000 Total Position Value per Stock</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Har stock ki total position size <strong>₹1 Lakh</strong> hogi. 5X leverage se margin sirf <strong>₹20,000</strong> use hoga.
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {/* Target & SL Mode Selection (Order Flow & Depth Walls) */}
            <div className="sm:col-span-2 md:col-span-4 bg-slate-950 p-3 rounded-lg border border-slate-800">
              <label className="block text-slate-300 font-bold mb-2">Target &amp; Stop Loss Calculation Mode</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className={`p-2.5 rounded border cursor-pointer flex items-start gap-2.5 transition-all ${
                  settingsForm.target_sl_mode !== "FIXED"
                    ? "bg-cyan-950/40 border-cyan-500/50 text-cyan-200"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700"
                }`}>
                  <input
                    type="radio"
                    name="target_sl_mode"
                    checked={settingsForm.target_sl_mode !== "FIXED"}
                    onChange={() => setSettingsForm({ ...settingsForm, target_sl_mode: "ORDER_FLOW" })}
                    className="mt-0.5 text-cyan-400"
                  />
                  <div>
                    <div className="font-bold text-slate-100 flex items-center gap-1.5">
                      <span>🌊 Dynamic Order Flow &amp; Liquidity Walls (Recommended)</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">Active</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      <strong>Kis price par orders jyada hain:</strong> Target ko highest seller wall ke pass set karega aur Stop-Loss ko highest buyer wall / VWAP support ke theek neeche anchor karega taaki risk minimal rahe.
                    </div>
                  </div>
                </label>

                <label className={`p-2.5 rounded border cursor-pointer flex items-start gap-2.5 transition-all ${
                  settingsForm.target_sl_mode === "FIXED"
                    ? "bg-cyan-950/40 border-cyan-500/50 text-cyan-200"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700"
                }`}>
                  <input
                    type="radio"
                    name="target_sl_mode"
                    checked={settingsForm.target_sl_mode === "FIXED"}
                    onChange={() => setSettingsForm({ ...settingsForm, target_sl_mode: "FIXED" })}
                    className="mt-0.5 text-cyan-400"
                  />
                  <div>
                    <div className="font-bold text-slate-100">📐 Fixed Static Target &amp; SL</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Har stock me fixed <strong>+{settingsForm.target_pct}%</strong> Target aur <strong>-{settingsForm.sl_pct}%</strong> Stop Loss lagega (Order book depth ignore karega).
                    </div>
                  </div>
                </label>
              </div>
            </div>

            <div>
              <label className="block text-slate-400 font-medium mb-1">Target Profit (%)</label>
              <input
                type="number"
                step="0.1"
                min="0.5"
                max="20"
                value={settingsForm.target_pct}
                onChange={(e) => setSettingsForm({ ...settingsForm, target_pct: parseFloat(e.target.value) || 2.0 })}
                className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-slate-100"
              />
              <span className="text-[11px] text-slate-500">Auto-exit on target hit (e.g. 2.0%)</span>
            </div>

            <div>
              <label className="block text-slate-400 font-medium mb-1">Stop Loss SL (%)</label>
              <input
                type="number"
                step="0.1"
                min="0.2"
                max="10"
                value={settingsForm.sl_pct}
                onChange={(e) => setSettingsForm({ ...settingsForm, sl_pct: parseFloat(e.target.value) || 1.0 })}
                className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-slate-100"
              />
              <span className="text-[11px] text-slate-500">Initial max risk limit (e.g. 1.0%)</span>
            </div>

            <div>
              <label className="block text-slate-400 font-medium mb-1">Capital / Trade Allocation (₹)</label>
              <input
                type="number"
                step="5000"
                min="1000"
                max="5000000"
                value={settingsForm.allocation_per_trade}
                onChange={(e) => setSettingsForm({ ...settingsForm, allocation_per_trade: parseFloat(e.target.value) || 100000 })}
                className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-slate-100 font-bold text-accent"
              />
              <span className="text-[11px] text-slate-500">
                {settingsForm.trade_sizing_mode === "POSITION_VALUE"
                  ? `₹${fmtNum(settingsForm.allocation_per_trade)} total position size (₹${fmtNum(settingsForm.allocation_per_trade / 5)} margin)`
                  : `₹${fmtNum(settingsForm.allocation_per_trade)} margin × 5 = ₹${fmtNum(settingsForm.allocation_per_trade * 5)} buying power`}
              </span>
            </div>

            <div>
              <label className="block text-slate-400 font-medium mb-1">NIFTY Option Capital (₹)</label>
              <input
                type="number"
                step="10000"
                min="10000"
                max="5000000"
                value={settingsForm.nifty_option_capital || 100000}
                onChange={(e) => setSettingsForm({ ...settingsForm, nifty_option_capital: parseFloat(e.target.value) || 100000 })}
                className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-slate-100 font-bold text-amber-300"
              />
              <span className="text-[11px] text-slate-500">
                Options trade capital: ₹{fmtNum(settingsForm.nifty_option_capital || 100000)} per trade
              </span>
            </div>

            <div>
              <label className="block text-slate-400 font-medium mb-1">Max Concurrent Positions</label>
              <input
                type="number"
                min="1"
                max="50"
                value={settingsForm.max_open_positions}
                onChange={(e) => setSettingsForm({ ...settingsForm, max_open_positions: parseInt(e.target.value, 10) || 10 })}
                className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-slate-100"
              />
              <span className="text-[11px] text-slate-500">Max simultaneous 5X alert trades</span>
            </div>
          </div>

          <div className="space-y-3 pt-2 text-xs text-slate-300">
            {/* Volume Dry-Up Auto-Exit Card */}
            <div className="bg-slate-950 p-3.5 rounded-lg border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <label className="flex items-start gap-2.5 cursor-pointer flex-1">
                <input
                  type="checkbox"
                  checked={settingsForm.exit_on_vol_dry ?? true}
                  onChange={(e) => setSettingsForm({ ...settingsForm, exit_on_vol_dry: e.target.checked })}
                  className="mt-0.5 rounded bg-slate-900 border-slate-700 text-accent focus:ring-0"
                />
                <div>
                  <div className="font-bold text-slate-100 flex items-center gap-2">
                    <span>⚡ Auto-Exit on Volume Dry-Up (જો Volume Dry થઈ જાય તો Exit)</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      Recommended
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    5X alert breakout ke baad agar volume dry ho jaye ya momentum khatam ho jaye, toh loss se bachne ke liye position automatically exit ho jayegi.
                  </div>
                </div>
              </label>

              <div className="flex items-center gap-2 bg-slate-900 px-3 py-1.5 rounded border border-slate-800 self-end sm:self-auto">
                <span className="text-slate-400 text-[11px]">Dry Threshold:</span>
                <span className="text-slate-500 font-mono text-[11px]">&lt;</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.2"
                  max="5.0"
                  value={settingsForm.vol_dry_threshold ?? 1.0}
                  onChange={(e) => setSettingsForm({ ...settingsForm, vol_dry_threshold: parseFloat(e.target.value) || 1.0 })}
                  className="w-14 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-slate-100 font-mono text-center text-xs"
                />
                <span className="text-slate-400 font-mono text-[11px]">X spike</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsForm.trailing_sl_enabled}
                  onChange={(e) => setSettingsForm({ ...settingsForm, trailing_sl_enabled: e.target.checked })}
                  className="rounded bg-slate-950 border-slate-700 text-accent focus:ring-0"
                />
                <span>Enable Dynamic Trailing Stop Loss (Trails to Cost at +1.5%, trails to +1.5% at +3.0%)</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsForm.auto_squareoff_time === "15:15:00"}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, auto_squareoff_time: e.target.checked ? "15:15:00" : "" })
                  }
                  className="rounded bg-slate-950 border-slate-700 text-accent focus:ring-0"
                />
                <span>Intraday Auto Square-Off at 15:15 IST</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowSettings(false)}
              className="px-4 py-1.5 rounded text-xs text-slate-400 hover:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-1.5 rounded text-xs font-bold bg-accent hover:bg-accent/90 text-slate-950 shadow"
            >
              Save Strategy Settings
            </button>
          </div>
        </form>
      )}

      {/* KPI & Metric Scorecards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {/* Total Portfolio Value */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-4 shadow">
          <div className="text-[11px] text-slate-400 font-medium uppercase tracking-wider">Portfolio Value</div>
          <div className="text-lg sm:text-xl font-extrabold text-slate-100 mt-1">
            ₹{fmtNum(acc.portfolio_value, 2)}
          </div>
          <div className={`text-xs font-semibold mt-0.5 flex items-center gap-1 ${acc.total_net_pnl >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
            <span>{acc.total_net_pnl >= 0 ? "▲" : "▼"}</span>
            <span>{fmtPct(acc.total_return_pct)} (₹{fmtNum(acc.total_net_pnl, 2)})</span>
          </div>
        </div>

        {/* 5X Margin Available */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-4 shadow">
          <div className="text-[11px] text-slate-400 font-medium uppercase tracking-wider flex items-center justify-between">
            <span>5X Margin</span>
            <span className="text-[10px] text-accent font-bold">5X BUYING POWER</span>
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-slate-100 mt-1">
            ₹{fmtNum(acc.available_margin, 2)}
          </div>
          <div className="text-xs text-slate-400 mt-0.5 flex items-center justify-between">
            <span>Used: ₹{fmtNum(acc.used_margin, 0)}</span>
            <span className="text-slate-500">({marginUsagePct}%)</span>
          </div>
        </div>

        {/* Realized P&L */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-4 shadow">
          <div className="text-[11px] text-slate-400 font-medium uppercase tracking-wider">Realized P&L</div>
          <div
            className={`text-lg sm:text-xl font-extrabold mt-1 ${acc.realized_pnl > 0 ? "text-emerald-400" : acc.realized_pnl < 0 ? "text-rose-400" : "text-slate-300"
              }`}
          >
            {acc.realized_pnl >= 0 ? "+" : ""}₹{fmtNum(acc.realized_pnl, 2)}
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            {perf.closed_trades_count} closed trade{perf.closed_trades_count === 1 ? "" : "s"}
          </div>
        </div>

        {/* Unrealized P&L */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-4 shadow">
          <div className="text-[11px] text-slate-400 font-medium uppercase tracking-wider">Unrealized P&L</div>
          <div
            className={`text-lg sm:text-xl font-extrabold mt-1 ${acc.unrealized_pnl > 0 ? "text-emerald-400" : acc.unrealized_pnl < 0 ? "text-rose-400" : "text-slate-300"
              }`}
          >
            {acc.unrealized_pnl >= 0 ? "+" : ""}₹{fmtNum(acc.unrealized_pnl, 2)}
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            {positions.length} active position{positions.length === 1 ? "" : "s"}
          </div>
        </div>

        {/* STRATEGY WIN RATE (User's Core Requirement) */}
        <div className="bg-gradient-to-br from-indigo-950/60 to-slate-900 border border-indigo-500/30 rounded-xl p-3.5 sm:p-4 shadow col-span-2 sm:col-span-1 lg:col-span-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-indigo-300 font-bold uppercase tracking-wider flex items-center gap-1.5">
              <span>🎯</span> Strategy Win Rate
            </span>
            <span className="text-[11px] text-slate-400">
              PF: <strong className="text-slate-200">{perf.profit_factor}</strong>
            </span>
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <div
              className={`text-2xl sm:text-3xl font-black ${perf.win_rate_pct >= 60 ? "text-emerald-400" : perf.win_rate_pct >= 45 ? "text-amber-400" : "text-slate-200"
                }`}
            >
              {perf.closed_trades_count > 0 ? `${perf.win_rate_pct.toFixed(1)}%` : "0.0%"}
            </div>
            <div className="text-xs text-slate-300 font-medium">
              ({perf.winning_trades}W / {perf.losing_trades}L)
            </div>
          </div>
          <div className="w-full bg-slate-800 rounded-full h-1.5 mt-2 overflow-hidden flex">
            <div
              className="bg-emerald-500 h-1.5 transition-all"
              style={{ width: `${perf.closed_trades_count > 0 ? perf.win_rate_pct : 0}%` }}
            ></div>
            <div
              className="bg-rose-500 h-1.5 transition-all"
              style={{ width: `${perf.closed_trades_count > 0 ? 100 - perf.win_rate_pct : 0}%` }}
            ></div>
          </div>
        </div>
      </div>

      {/* 🎯 NIFTY 50 REAL-TIME OI & OPTION TRADING ENGINE */}
      {niftyOI && (
        <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-indigo-950/40 border border-indigo-500/30 rounded-xl p-4 sm:p-5 shadow-xl">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-3 border-b border-slate-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center text-xl shadow-inner">
                🎯
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-100 uppercase tracking-wide">
                    NIFTY 50 Real-Time OI Intelligence &amp; Strike Selector
                  </h3>
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-mono">
                    Expiry: {niftyOI.nearest_expiry}
                  </span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                    niftyOI.pcr <= 0.85
                      ? "bg-rose-500/20 text-rose-300 border-rose-500/40"
                      : niftyOI.pcr >= 1.15
                      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                      : "bg-slate-800 text-slate-300 border-slate-700"
                  }`}>
                    PCR: {niftyOI.pcr?.toFixed(2)} ({niftyOI.sentiment})
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Spot: <strong className="text-slate-100 font-mono">₹{fmtNum(niftyOI.spot_price, 1)}</strong> · ATM Strike:{" "}
                  <strong className="text-amber-300 font-mono">{niftyOI.atm_strike}</strong> · Call OI:{" "}
                  <strong className="text-rose-400 font-mono">{fmtNum(niftyOI.total_call_oi)}</strong> · Put OI:{" "}
                  <strong className="text-emerald-400 font-mono">{fmtNum(niftyOI.total_put_oi)}</strong>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 w-full md:w-auto justify-between md:justify-end">
              {niftyOI.signal_type !== "NO_TRADE" ? (
                <div className="flex items-center gap-3 bg-slate-950 px-3.5 py-2 rounded-lg border border-slate-800 shadow">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                      Recommended Strike
                    </div>
                    <div className="text-sm font-black text-amber-300 font-mono">
                      {niftyOI.recommended_strike} @ ₹{fmtNum(niftyOI.entry_premium, 1)}
                    </div>
                  </div>
                  {(() => {
                    const optCap = (settings as any).nifty_option_capital || 100000;
                    const lotSz = niftyOI.lot_size || 65;
                    const prem = niftyOI.entry_premium || 100;
                    const costPerLot = lotSz * prem;
                    const lots = Math.max(1, Math.floor(optCap / (costPerLot > 0 ? costPerLot : 1)));
                    const totQty = lots * lotSz;
                    return (
                      <button
                        onClick={handleTriggerNiftyTrade}
                        disabled={loading}
                        className="px-3.5 py-1.5 rounded-lg text-xs font-black bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 shadow flex items-center gap-1.5 transition-all"
                      >
                        ⚡ Trade Option (₹{fmtNum(optCap)} · {lots} Lots / {totQty} Qty)
                      </button>
                    );
                  })()}
                </div>
              ) : (
                <div className="text-xs text-slate-400 bg-slate-950 px-3 py-2 rounded-lg border border-slate-800">
                  ⚖️ Neutral PCR — Waiting for Institutional Imbalance
                </div>
              )}
            </div>
          </div>

          {/* Setup Details */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3 text-xs">
            <div className="bg-slate-950/70 p-2.5 rounded-lg border border-slate-800/80">
              <div className="text-slate-400 text-[11px] font-medium">Institutional Bias &amp; Reason:</div>
              <div className="text-slate-200 font-semibold mt-0.5">{niftyOI.reason}</div>
            </div>
            <div className="bg-slate-950/70 p-2.5 rounded-lg border border-slate-800/80 flex items-center justify-around">
              <div>
                <span className="text-slate-500 text-[10px] uppercase font-mono">Entry Prem</span>
                <div className="text-slate-200 font-bold text-sm">₹{fmtNum(niftyOI.entry_premium, 1)}</div>
              </div>
              <div className="text-emerald-400">
                <span className="text-[10px] uppercase font-mono text-emerald-500/80">Target (+18%)</span>
                <div className="font-bold text-sm">₹{fmtNum(niftyOI.target_premium, 1)}</div>
              </div>
              <div className="text-rose-400">
                <span className="text-[10px] uppercase font-mono text-rose-500/80">Defense SL (-10%)</span>
                <div className="font-bold text-sm">₹{fmtNum(niftyOI.sl_premium, 1)}</div>
              </div>
            </div>
            <div className="bg-slate-950/70 p-2.5 rounded-lg border border-slate-800/80 flex items-center justify-between">
              <div>
                <span className="text-slate-400 text-[11px]">Call Resistance Ceiling:</span>
                <div className="text-rose-400 font-mono font-bold text-sm">{niftyOI.max_call_oi_strike} CE</div>
              </div>
              <div className="text-right">
                <span className="text-slate-400 text-[11px]">Put Support Floor:</span>
                <div className="text-emerald-400 font-mono font-bold text-sm">{niftyOI.max_put_oi_strike} PE</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sub Tabs: 5X Alerts Stream vs Open Positions vs Closed Trades */}
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab("alerts")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 ${activeTab === "alerts"
                  ? "bg-slate-800 text-slate-100 border border-slate-700 shadow"
                  : "text-slate-400 hover:text-slate-200"
                }`}
            >
              <span>⚡ Live 5X Alerts Stream</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-500/20 text-amber-300 font-extrabold border border-amber-500/30">
                {props.rows.filter((r) => r.all_passed).length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab("positions")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 ${activeTab === "positions"
                  ? "bg-slate-800 text-slate-100 border border-slate-700 shadow"
                  : "text-slate-400 hover:text-slate-200"
                }`}
            >
              <span>Active Positions (5X Margin)</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                positions.length > 0
                  ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40 animate-pulse"
                  : "bg-slate-800 text-slate-400 border-slate-700"
              }`}>
                {positions.length} ACTIVE
              </span>
            </button>

            <button
              onClick={() => setActiveTab("history")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 ${activeTab === "history"
                  ? "bg-slate-800 text-slate-100 border border-slate-700 shadow"
                  : "text-slate-400 hover:text-slate-200"
                }`}
            >
              <span>Closed Trades History</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-700 text-slate-300">
                {perf.closed_trades_count}
              </span>
            </button>
          </div>

          {activeTab === "history" && (
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-500 text-[11px]">Filter:</span>
              {(["ALL", "WINNERS", "LOSERS"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setTradeFilter(f)}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-all ${tradeFilter === f
                      ? "bg-slate-700 text-slate-100"
                      : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
                    }`}
                >
                  {f === "ALL" ? "All" : f === "WINNERS" ? "Winners 🟢" : "Losers 🔴"}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Tab 0: Live 5X Alerts Stream (Direct Trade Execution) */}
        {activeTab === "alerts" && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow">
            <div className="p-4 bg-slate-950/60 border-b border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <span>⚡ 5X Volume Spike Alerts — Auto & 1-Click Execution</span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] bg-accent/20 text-accent font-bold">
                    {props.rows.filter((r) => r.all_passed).length} Qualifying Alerts
                  </span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Saare 5X volume spike alerts yahan live track hote hain. Auto-execute ON hone par ye automatically
                  5X margin se trade ho jaate hain. Aap kisi bhi alert ko manually bhi execute kar sakte hain.
                </p>
              </div>
              <div className="text-xs text-slate-300 font-medium bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-800 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                <span>Margin: <strong className="text-accent">{acc.margin_multiplier}X Leverage</strong></span>
              </div>
            </div>

            {props.rows.filter((r) => r.all_passed).length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <div className="text-4xl mb-3">📡</div>
                <div className="text-sm font-semibold text-slate-300">Scanning for 5X Volume Spikes...</div>
                <div className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  Jaise hi koi stock ₹100 se upar, +1% gain aur 5X volume spike satisfy karega, wo yahan live aayega
                  aur auto-execute trade ho jayega.
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left text-slate-300">
                  <thead className="bg-slate-950/80 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-3 px-4 font-bold">Symbol</th>
                      <th className="py-3 px-3 text-right">LTP (₹)</th>
                      <th className="py-3 px-3 text-right">Chg %</th>
                      <th className="py-3 px-3 text-right font-bold text-accent">Spike Ratio</th>
                      <th className="py-3 px-3 text-center">Order Flow / Depth</th>
                      <th className="py-3 px-3">Target (Order Flow)</th>
                      <th className="py-3 px-3">Stop Loss (Depth)</th>
                      <th className="py-3 px-3">Signal</th>
                      <th className="py-3 px-4 text-center font-bold">5X Paper Execution</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono">
                    {props.rows
                      .filter((r) => r.all_passed)
                      .sort((a, b) => (b.spike_ratio ?? 0) - (a.spike_ratio ?? 0))
                      .map((r) => {
                        const openPos = positions.find((p) => p.symbol === r.symbol);
                        const closedPos = trades.find((t) => t.symbol === r.symbol);

                        return (
                          <tr key={r.symbol} className="hover:bg-slate-800/40 transition-colors">
                            <td
                              onClick={() => props.onSelect && props.onSelect(r.symbol)}
                              className="py-3 px-4 font-sans font-bold text-slate-100 cursor-pointer hover:underline"
                            >
                              <div>{r.symbol}</div>
                              <div className="text-[10px] font-normal text-slate-500 truncate max-w-[150px]">
                                {r.name}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right font-bold text-slate-100">
                              ₹{fmtNum(r.ltp, 2)}
                            </td>
                            <td className="py-3 px-3 text-right text-emerald-400 font-semibold font-sans">
                              {fmtPct(r.change_pct)}
                            </td>
                            <td className="py-3 px-3 text-right font-black text-accent text-sm">
                              {fmtX(r.spike_ratio)}
                            </td>
                            <td className="py-3 px-3 text-center font-sans">
                              <div className="flex flex-col items-center">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                  (r.order_flow_imbalance ?? 65) >= 65
                                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                    : "bg-cyan-500/15 text-cyan-300 border-cyan-500/30"
                                }`}>
                                  {r.order_flow_imbalance ? `${r.order_flow_imbalance}% Bids` : "Strong Flow 🟢"}
                                </span>
                                {r.max_ask_price ? (
                                  <span className="text-[9px] text-slate-500 mt-0.5">
                                    Ask Wall: ₹{fmtNum(r.max_ask_price, 2)}
                                  </span>
                                ) : (
                                  <span className="text-[9px] text-slate-500 mt-0.5">
                                    {r.vol_90s ? `+${fmtNum(r.vol_90s)} vol` : "90s Active"}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3 font-sans text-[11px]">
                              <div className="text-emerald-400 font-bold">
                                {r.target_1 ? `₹${fmtNum(r.target_1, 2)}` : "—"}
                              </div>
                              <div className="text-[9px] text-slate-500 truncate max-w-[130px]">
                                {r.target_reason || "Flow Expansion"}
                              </div>
                            </td>
                            <td className="py-3 px-3 font-sans text-[11px]">
                              <div className="text-rose-400 font-semibold">
                                {r.stop_loss ? `₹${fmtNum(r.stop_loss, 2)}` : "—"}
                              </div>
                              <div className="text-[9px] text-slate-500 truncate max-w-[130px]">
                                {r.sl_reason || "Depth Defense"}
                              </div>
                            </td>
                            <td className="py-3 px-3 font-sans">
                              {r.is_confluence ? (
                                <span className="px-2 py-0.5 rounded text-[10px] font-black bg-amber-950 text-amber-300 border border-amber-500/50 animate-pulse">
                                  🔥 CONFLUENCE BUY
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-950 text-emerald-300 border border-emerald-500/40">
                                  5X BUY ALERT
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-center font-sans">
                              {openPos ? (
                                <div className="inline-flex items-center gap-2">
                                  <span className="px-2.5 py-1 rounded text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1.5">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                                    In Portfolio ({(openPos.pnl ?? 0) >= 0 ? "+" : ""}₹{fmtNum(openPos.pnl, 1)})
                                  </span>
                                  <button
                                    onClick={() => handleClosePosition(openPos.id, openPos.symbol)}
                                    disabled={loading}
                                    className="px-2 py-0.5 rounded text-[10px] font-medium bg-rose-950 hover:bg-rose-900 text-rose-200 border border-rose-800"
                                  >
                                    Exit
                                  </button>
                                </div>
                              ) : closedPos ? (
                                <div className="inline-flex items-center gap-2">
                                  <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                                    Closed ({(closedPos.pnl ?? 0) >= 0 ? "+" : ""}₹{fmtNum(closedPos.pnl, 1)})
                                  </span>
                                  <button
                                    onClick={() => handleQuickExecuteAlert(r.symbol)}
                                    disabled={loading}
                                    className="px-2.5 py-1 rounded text-[11px] font-bold bg-accent hover:bg-accent/90 text-slate-950 shadow"
                                  >
                                    Re-Trade (5X)
                                  </button>
                                </div>
                              ) : (
                                <button
                                  onClick={() => handleQuickExecuteAlert(r.symbol)}
                                  disabled={loading}
                                  className="px-3.5 py-1.5 rounded-lg text-xs font-black bg-accent hover:bg-accent/90 text-slate-950 shadow flex items-center gap-1 mx-auto"
                                >
                                  ⚡ Execute Trade (5X)
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tab 1: Active Open Positions */}
        {activeTab === "positions" && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow">
            {positions.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <div className="text-4xl mb-3">📭</div>
                <div className="text-sm font-semibold text-slate-300">No Open Paper Positions Currently</div>
                <div className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  When a 5X volume spike alert occurs with price &gt; ₹100 and gain &ge; +1%, it will automatically
                  execute a 5X margin trade here. Or click <strong>+ Place Trade</strong> to test manually.
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left text-slate-300">
                  <thead className="bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-3 px-4 font-bold">Symbol</th>
                      <th className="py-3 px-3">Side</th>
                      <th className="py-3 px-3">Entry Time</th>
                      <th className="py-3 px-3 text-right">Entry Price</th>
                      <th className="py-3 px-3 text-right">Current LTP</th>
                      <th className="py-3 px-3 text-center">Order Flow / Depth</th>
                      <th className="py-3 px-3 text-center">Volume Flow</th>
                      <th className="py-3 px-3 text-right">Qty</th>
                      <th className="py-3 px-3 text-right">Margin (5X)</th>
                      <th className="py-3 px-3 text-right">Target</th>
                      <th className="py-3 px-3 text-right">Trailing SL</th>
                      <th className="py-3 px-4 text-right font-bold">Unrealized P&L</th>
                      <th className="py-3 px-3 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono">
                    {positions.map((p) => {
                      const pnl = p.pnl ?? 0;
                      const pnlPct = p.pnl_pct ?? 0;
                      const isProfit = pnl >= 0;

                      return (
                        <tr key={p.id} className="hover:bg-slate-800/40 transition-colors">
                          <td className="py-3 px-4 font-sans font-bold text-slate-100 flex flex-col">
                            <span>{p.symbol}</span>
                            <span className="text-[10px] font-normal text-slate-500 truncate max-w-[140px]">
                              {p.name}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-sans">
                            <div className="flex flex-col gap-0.5">
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                p.side === "SELL"
                                  ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
                                  : "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                              }`}>
                                {p.side} {p.symbol.includes("NIFTY") ? "OPTION" : "5X"}
                              </span>
                              {p.strategy_tag && (
                                <span className="text-[9px] font-bold text-amber-400/90 font-mono">
                                  {p.strategy_tag.includes("CONFLUENCE") ? "🔥 CONFLUENCE" : p.strategy_tag}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-slate-400 font-sans">{fmtTime(p.entry_time)}</td>
                          <td className="py-3 px-3 text-right text-slate-200">₹{fmtNum(p.entry_price, 2)}</td>
                          <td className="py-3 px-3 text-right font-bold">
                            <div className={`flex items-center justify-end gap-1 ${
                              priceDirection[p.symbol] === "up"
                                ? "text-emerald-400 font-extrabold"
                                : priceDirection[p.symbol] === "down"
                                ? "text-rose-400 font-extrabold"
                                : "text-slate-100"
                            }`}>
                              {priceDirection[p.symbol] === "up" && <span className="text-[10px] text-emerald-400 animate-pulse font-bold">▲</span>}
                              {priceDirection[p.symbol] === "down" && <span className="text-[10px] text-rose-400 animate-pulse font-bold">▼</span>}
                              <span>₹{fmtNum(p.current_ltp, 2)}</span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center font-sans">
                            <div className="flex flex-col items-center">
                              {p.order_flow_imbalance != null ? (
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                  p.order_flow_imbalance >= 65
                                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                    : p.order_flow_imbalance >= 55
                                    ? "bg-cyan-500/15 text-cyan-300 border-cyan-500/30"
                                    : "bg-slate-800 text-slate-400 border-slate-700"
                                }`}>
                                  {p.order_flow_imbalance}% Bids
                                </span>
                              ) : (
                                <span className="text-slate-500 text-[10px]">-</span>
                              )}
                              {p.max_ask_price && (
                                <span className="text-[9px] text-slate-500 mt-0.5" title="Kis price par sellers sabse jyada hain">
                                  Ask Wall: ₹{fmtNum(p.max_ask_price, 2)}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center font-sans">
                            {p.vol_dry_warning ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse">
                                ⚠️ DRYING UP
                              </span>
                            ) : p.vol_trend ? (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300">
                                {p.vol_trend}
                              </span>
                            ) : (
                              <span className="text-slate-500 text-[10px]">-</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right text-slate-300">{p.quantity}</td>
                          <td className="py-3 px-3 text-right text-slate-400">
                            <div>₹{fmtNum(p.margin_used, 0)}</div>
                            <div className="text-[10px] text-slate-500 font-sans">
                              (Val: ₹{fmtNum(p.position_value, 0)})
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <div className="text-emerald-400 font-bold">₹{fmtNum(p.target_price, 2)}</div>
                            <div className="text-[10px] text-slate-500 font-sans truncate max-w-[130px]" title={p.target_reason || ""}>
                              {p.target_reason || `+${settings.target_pct}%`}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <div className="text-amber-400 font-bold">₹{fmtNum(p.sl_price, 2)}</div>
                            <div className="text-[10px] text-slate-500 font-sans truncate max-w-[130px]" title={p.sl_reason || ""}>
                              {p.sl_reason || (p.sl_price >= p.entry_price ? "Trail Cost 🛡️" : `-${settings.sl_pct}%`)}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className={`font-bold ${isProfit ? "text-emerald-400" : "text-rose-400"}`}>
                              {isProfit ? "+" : ""}₹{fmtNum(pnl, 2)}
                            </div>
                            <div className={`text-[11px] font-sans ${isProfit ? "text-emerald-500" : "text-rose-500"}`}>
                              {fmtPct(pnlPct)}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <button
                              onClick={() => handleClosePosition(p.id, p.symbol)}
                              disabled={loading}
                              className="px-2.5 py-1 rounded text-[11px] font-medium bg-rose-950 hover:bg-rose-900 text-rose-200 border border-rose-800 transition-all"
                            >
                              Square Off
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Closed Trades History */}
        {activeTab === "history" && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow">
            {trades.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <div className="text-4xl mb-3">📜</div>
                <div className="text-sm font-semibold text-slate-300">No Closed Trades Found</div>
                <div className="text-xs text-slate-500 mt-1">
                  Closed trades with their profit/loss and win rate impact will appear here.
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left text-slate-300">
                  <thead className="bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-3 px-4 font-bold">Symbol</th>
                      <th className="py-3 px-3">Entry Time</th>
                      <th className="py-3 px-3">Exit Time</th>
                      <th className="py-3 px-3 text-right">Entry Price</th>
                      <th className="py-3 px-3 text-right">Exit Price</th>
                      <th className="py-3 px-3 text-right">Qty</th>
                      <th className="py-3 px-3 text-right">Margin (5x)</th>
                      <th className="py-3 px-3 text-center">Exit Trigger</th>
                      <th className="py-3 px-4 text-right font-bold">Realized P&L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono">
                    {trades.map((t) => {
                      const pnl = t.pnl ?? 0;
                      const pnlPct = t.pnl_pct ?? 0;
                      const isProfit = pnl >= 0;

                      let reasonBadge = (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                          {t.exit_reason || "CLOSED"}
                        </span>
                      );
                      if (t.exit_reason === "TARGET_HIT") {
                        reasonBadge = (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                            🎯 TARGET HIT
                          </span>
                        );
                      } else if (t.exit_reason === "TRAIL_SL_HIT") {
                        reasonBadge = (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-teal-500/15 text-teal-400 border border-teal-500/30">
                            🛡️ TRAIL SL (LOCKED)
                          </span>
                        );
                      } else if (t.exit_reason === "SL_HIT") {
                        reasonBadge = (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-400 border border-rose-500/30">
                            🚨 SL HIT
                          </span>
                        );
                      } else if (t.exit_reason === "INTRADAY_SQUAREOFF") {
                        reasonBadge = (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                            ⏰ 15:15 SQUAREOFF
                          </span>
                        );
                      } else if (t.exit_reason === "VOL_DRY_EXIT") {
                        reasonBadge = (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                            ⚠️ VOL DRY EXIT
                          </span>
                        );
                      }

                      return (
                        <tr key={t.id} className="hover:bg-slate-800/40 transition-colors">
                          <td className="py-3 px-4 font-sans font-bold text-slate-100 flex flex-col">
                            <div className="flex items-center gap-1.5">
                              <span>{t.symbol}</span>
                              {t.strategy_tag && (
                                <span className="text-[9px] px-1 py-0.2 rounded font-black bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                  {t.strategy_tag.includes("CONFLUENCE") ? "🔥 CONFLUENCE" : t.strategy_tag}
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] font-normal text-slate-500 truncate max-w-[140px]">
                              {t.name}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-400 font-sans">{fmtTime(t.entry_time)}</td>
                          <td className="py-3 px-3 text-slate-400 font-sans">{fmtTime(t.exit_time)}</td>
                          <td className="py-3 px-3 text-right text-slate-300">₹{fmtNum(t.entry_price, 2)}</td>
                          <td className="py-3 px-3 text-right font-bold text-slate-100">
                            ₹{fmtNum(t.exit_price, 2)}
                          </td>
                          <td className="py-3 px-3 text-right text-slate-300">{t.quantity}</td>
                          <td className="py-3 px-3 text-right text-slate-400">₹{fmtNum(t.margin_used, 0)}</td>
                          <td className="py-3 px-3 text-center font-sans">
                            {reasonBadge}
                            {(t.target_reason || t.sl_reason) && (
                              <div className="text-[9px] text-slate-500 mt-0.5 truncate max-w-[130px]" title={t.target_reason || t.sl_reason || ""}>
                                {t.exit_reason === "TARGET_HIT" ? t.target_reason : t.sl_reason}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className={`font-bold ${isProfit ? "text-emerald-400" : "text-rose-400"}`}>
                              {isProfit ? "+" : ""}₹{fmtNum(pnl, 2)}
                            </div>
                            <div className={`text-[11px] font-sans ${isProfit ? "text-emerald-500" : "text-rose-500"}`}>
                              {fmtPct(pnlPct)}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Manual Order Modal */}
      {showManualModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleManualOrder}
            className="bg-slate-900 border border-slate-700 rounded-xl max-w-md w-full p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                ⚡ Place Manual Paper Trade (5x Margin)
              </h3>
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 font-medium mb-1">Stock Symbol</label>
                <input
                  type="text"
                  placeholder="e.g. RELIANCE, INFY, TATAMOTORS..."
                  value={manualSymbol}
                  onChange={(e) => setManualSymbol(e.target.value.toUpperCase())}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-slate-100 font-mono"
                  required
                />
                {manualRow && (
                  <div className="mt-1 text-slate-400 flex items-center justify-between font-sans">
                    <span>{manualRow.name}</span>
                    <span className="font-bold text-slate-200">LTP: ₹{fmtNum(manualRow.ltp, 2)}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">
                  Quantity (Optional — leave empty to auto-allocate ₹{fmtNum(settings.allocation_per_trade)})
                </label>
                <input
                  type="number"
                  placeholder="Auto-calculated from capital allocation"
                  value={manualQty}
                  onChange={(e) => setManualQty(e.target.value ? parseInt(e.target.value, 10) : "")}
                  className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 text-slate-100 font-mono"
                />
              </div>

              <div className="bg-slate-950/80 p-3 rounded-lg border border-slate-800 space-y-1.5 text-slate-400 font-sans">
                <div className="flex justify-between">
                  <span>Capital Margin Required:</span>
                  <span className="text-slate-200 font-bold">
                    ~₹{fmtNum(
                      settings.trade_sizing_mode === "POSITION_VALUE"
                        ? settings.allocation_per_trade / acc.margin_multiplier
                        : settings.allocation_per_trade,
                      0
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Buying Power / Position Value (5x):</span>
                  <span className="text-accent font-bold">
                    ~₹{fmtNum(
                      settings.trade_sizing_mode === "POSITION_VALUE"
                        ? settings.allocation_per_trade
                        : settings.allocation_per_trade * acc.margin_multiplier,
                      0
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Target (+{settings.target_pct}%):</span>
                  <span className="text-emerald-400">Auto-calculated</span>
                </div>
                <div className="flex justify-between">
                  <span>Stop Loss (-{settings.sl_pct}%):</span>
                  <span className="text-rose-400">Auto-calculated</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="px-4 py-2 rounded text-xs text-slate-400 hover:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2 rounded text-xs font-bold bg-accent hover:bg-accent/90 text-slate-950 shadow"
              >
                Execute Paper Buy (5X)
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

