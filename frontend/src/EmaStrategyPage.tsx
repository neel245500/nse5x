import { useCallback, useEffect, useState } from "react";
import {
  EmaExecutePayload,
  EmaSignalItem,
  EmaSignalsResponse,
  api,
  fmtNum,
  fmtPct,
} from "./api";

interface EmaStrategyPageProps {
  onRefreshAll?: () => void;
  onSelectStock?: (sym: string) => void;
}

export default function EmaStrategyPage({ onRefreshAll, onSelectStock }: EmaStrategyPageProps) {
  const [data, setData] = useState<EmaSignalsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [filterType, setFilterType] = useState<string>("ALL");
  const [timeframe, setTimeframe] = useState<"15minute" | "day" | "5minute">("15minute");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSignal, setSelectedSignal] = useState<EmaSignalItem | null>(null);
  const [executingSym, setExecutingSym] = useState<string | null>(null);
  const [toastNotice, setToastNotice] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  // Telegram Alert Settings State
  const [telegramStatus, setTelegramStatus] = useState<{ configured: boolean; bot_token: string; chat_id: string } | null>(null);
  const [showTelegramModal, setShowTelegramModal] = useState(false);
  const [tgBotToken, setTgBotToken] = useState("");
  const [tgChatId, setTgChatId] = useState("");
  const [tgTesting, setTgTesting] = useState(false);
  const [tgSaving, setTgSaving] = useState(false);

  const fetchSignals = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.emaSignals(filterType, timeframe);
      setData(res);
    } catch (e: any) {
      setToastNotice({ type: "error", text: `Failed to load EMA signals: ${e.message || e}` });
    } finally {
      setLoading(false);
    }
  }, [filterType, timeframe]);

  const loadTelegramStatus = useCallback(async () => {
    try {
      const st = await api.telegramStatus();
      setTelegramStatus(st);
      if (st.chat_id && !tgChatId) setTgChatId(st.chat_id);
    } catch (_) { }
  }, [tgChatId]);

  useEffect(() => {
    fetchSignals();
    loadTelegramStatus();
    const interval = setInterval(fetchSignals, 15000);
    return () => clearInterval(interval);
  }, [fetchSignals, loadTelegramStatus]);

  const handleSaveTelegram = async () => {
    try {
      setTgSaving(true);
      await api.telegramConfigure(tgBotToken, tgChatId);
      setToastNotice({ type: "success", text: "✅ Telegram bot configuration saved successfully!" });
      loadTelegramStatus();
      setShowTelegramModal(false);
    } catch (e: any) {
      setToastNotice({ type: "error", text: `Failed to save Telegram settings: ${e.message || e}` });
    } finally {
      setTgSaving(false);
    }
  };

  const handleTestTelegram = async () => {
    try {
      setTgTesting(true);
      const res = await api.telegramTest(tgBotToken, tgChatId);
      setToastNotice({ type: "success", text: `✅ ${res.message}` });
    } catch (e: any) {
      setToastNotice({ type: "error", text: `Telegram test failed: ${e.message || e}` });
    } finally {
      setTgTesting(false);
    }
  };

  const handleExecute = async (sig: EmaSignalItem) => {
    try {
      setExecutingSym(sig.symbol);
      const payload: EmaExecutePayload = {
        symbol: sig.symbol,
        signal_type: sig.signal_type,
        side: sig.signal_type.includes("SELL") ? "SELL" : "BUY",
        entry_price: sig.suggested_entry,
        target_price: sig.suggested_target,
        sl_price: sig.suggested_sl,
        target_reason: sig.target_reason,
        sl_reason: sig.sl_reason,
      };
      await api.emaExecute(payload);
      setToastNotice({
        type: "success",
        text: `⚡ Executed Paper Trade: ${sig.symbol} (${payload.side}) at ₹${sig.suggested_entry.toFixed(2)} | Target: ₹${sig.suggested_target.toFixed(2)} | SL: ₹${sig.suggested_sl.toFixed(2)}`,
      });
      if (onRefreshAll) onRefreshAll();
    } catch (e: any) {
      setToastNotice({ type: "error", text: `Execution failed: ${e.message || e}` });
    } finally {
      setExecutingSym(null);
    }
  };

  const signals = data?.signals || [];
  const filtered = signals.filter((s) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return s.symbol.toLowerCase().includes(q) || s.name.toLowerCase().includes(q);
  });

  return (
    <div className="p-3 sm:p-5 max-w-7xl mx-auto space-y-5 text-slate-100">
      {/* Toast Alert Notice */}
      {toastNotice && (
        <div
          className={`p-3.5 rounded-lg border text-xs sm:text-sm flex items-center justify-between gap-3 shadow-lg ${toastNotice.type === "success"
              ? "bg-emerald-950/80 border-emerald-500/50 text-emerald-200"
              : toastNotice.type === "error"
                ? "bg-rose-950/80 border-rose-500/50 text-rose-200"
                : "bg-cyan-950/80 border-cyan-500/50 text-cyan-200"
            }`}
        >
          <div className="flex items-center gap-2">
            <span>{toastNotice.type === "success" ? "✅" : toastNotice.type === "error" ? "❌" : "ℹ️"}</span>
            <span>{toastNotice.text}</span>
          </div>
          <button
            onClick={() => setToastNotice(null)}
            className="text-xs opacity-70 hover:opacity-100 underline px-2 py-0.5"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Header & Title Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-2xl">📈</span>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              21 / 44 / 200 EMA + RSI Trend &amp; Pullback Strategy
            </h1>
            <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
              Live Scanner &amp; Alerts
            </span>
            {data?.is_live_data ? (
              <span className="text-[11px] font-semibold tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1.5 shadow-sm">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                <span>🟢 Live Kite Market Data ({timeframe === "15minute" ? "15m Intraday" : timeframe === "day" ? "Daily Swing" : "5m Fast"})</span>
              </span>
            ) : (
              <span className="text-[11px] font-semibold tracking-wider px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                <span>Demo Synthetic Mode</span>
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Golden/Death Crossover · 200 EMA Macro Trend Filter · RSI(14) Momentum · Pullback Zones · Live Telegram Alerts
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Telegram Status Pill */}
          <button
            onClick={() => setShowTelegramModal(true)}
            className={`px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 border transition-all ${telegramStatus?.configured
                ? "bg-sky-500/15 text-sky-300 border-sky-500/40 hover:bg-sky-500/25"
                : "bg-amber-500/20 text-amber-200 border-amber-500/40 hover:bg-amber-500/30 animate-pulse"
              }`}
            title="Configure Telegram Bot Token & Chat ID for Instant Live Alerts"
          >
            <span>✈️</span>
            <span>Telegram: {telegramStatus?.configured ? "Alerts Active ✅" : "Connect Bot ⚠️"}</span>
          </button>

          <button
            onClick={fetchSignals}
            disabled={loading}
            className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 flex items-center gap-1.5 transition-colors"
          >
            <span className={loading ? "animate-spin" : ""}>🔄</span>
            {loading ? "Scanning..." : "Scan Universe"}
          </button>
        </div>
      </div>

      {/* Strategy Rules Reference Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* BUY RULES CARD */}
        <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-950/20 shadow-md">
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-2">
              <span className="text-lg">🚀</span>
              <h3 className="font-bold text-emerald-400 text-sm tracking-wide uppercase">
                BUY Strategy Rules (Long Setup)
              </h3>
            </div>
            <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded font-mono font-bold border border-emerald-500/30">
              1:2 R:R TARGET
            </span>
          </div>
          <ul className="space-y-1.5 text-xs text-slate-300">
            <li className="flex items-start gap-2">
              <span className="text-emerald-400 font-bold">1.</span>
              <span><strong>21 EMA crosses above 44 EMA:</strong> Bullish short-to-medium momentum cross</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-emerald-400 font-bold">2.</span>
              <span><strong>Candle Closes Above Both:</strong> Close &gt; max(21 EMA, 44 EMA) confirms breakout</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-emerald-400 font-bold">3.</span>
              <span><strong>Price &gt; 200 EMA:</strong> Long-term institutional macro trend is bullish</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-emerald-400 font-bold">4.</span>
              <span><strong>RSI(14) &gt; 50:</strong> Positive momentum expansion &amp; buyers in control</span>
            </li>
            <li className="flex items-start gap-2 pt-1 border-t border-emerald-500/20 text-cyan-300">
              <span className="text-cyan-400 font-bold">🎯</span>
              <span><strong>Entry Timing:</strong> Enter on breakout candle or small pullback near 21 EMA (≤0.85% distance)</span>
            </li>
          </ul>
        </div>

        {/* SELL RULES CARD */}
        <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-950/20 shadow-md">
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-2">
              <span className="text-lg">🔻</span>
              <h3 className="font-bold text-rose-400 text-sm tracking-wide uppercase">
                SELL Strategy Rules (Short Setup)
              </h3>
            </div>
            <span className="text-[10px] bg-rose-500/20 text-rose-300 px-2 py-0.5 rounded font-mono font-bold border border-rose-500/30">
              1:2 R:R TARGET
            </span>
          </div>
          <ul className="space-y-1.5 text-xs text-slate-300">
            <li className="flex items-start gap-2">
              <span className="text-rose-400 font-bold">1.</span>
              <span><strong>21 EMA crosses below 44 EMA:</strong> Bearish momentum crossover</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-rose-400 font-bold">2.</span>
              <span><strong>Candle Closes Below Both:</strong> Close &lt; min(21 EMA, 44 EMA) confirms breakdown</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-rose-400 font-bold">3.</span>
              <span><strong>Price &lt; 200 EMA:</strong> Macro trend is bearish below 200 EMA</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-rose-400 font-bold">4.</span>
              <span><strong>RSI(14) &lt; 50:</strong> Negative momentum expansion &amp; sellers in control</span>
            </li>
            <li className="flex items-start gap-2 pt-1 border-t border-rose-500/20 text-amber-300">
              <span className="text-amber-400 font-bold">🎯</span>
              <span><strong>Entry Timing:</strong> Enter on breakdown candle or small pullback near 21 EMA (≤0.85% distance)</span>
            </li>
          </ul>
        </div>
      </div>

      {/* KPI Stats Scorecards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-3">
          <div className="text-[11px] text-slate-400 font-medium">Scanned Universe</div>
          <div className="text-xl font-bold text-white mt-0.5">{data?.total_scanned ?? 0}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">NSE liquid stocks</div>
        </div>

        <div className="bg-slate-900/80 border border-emerald-500/30 rounded-lg p-3">
          <div className="text-[11px] text-emerald-400 font-medium">🚀 Active BUY Setups</div>
          <div className="text-xl font-bold text-emerald-400 mt-0.5">{data?.summary.buy_setups ?? 0}</div>
          <div className="text-[10px] text-emerald-500/80 mt-0.5">21 &gt; 44 &amp; 200 EMA</div>
        </div>

        <div className="bg-slate-900/80 border border-rose-500/30 rounded-lg p-3">
          <div className="text-[11px] text-rose-400 font-medium">🔻 Active SELL Setups</div>
          <div className="text-xl font-bold text-rose-400 mt-0.5">{data?.summary.sell_setups ?? 0}</div>
          <div className="text-[10px] text-rose-500/80 mt-0.5">21 &lt; 44 &amp; 200 EMA</div>
        </div>

        <div className="bg-slate-900/80 border border-cyan-500/30 rounded-lg p-3">
          <div className="text-[11px] text-cyan-400 font-medium">🎯 Pullbacks (Near 21)</div>
          <div className="text-xl font-bold text-cyan-400 mt-0.5">{data?.summary.pullback_setups ?? 0}</div>
          <div className="text-[10px] text-cyan-500/80 mt-0.5">Optimal entry zone</div>
        </div>

        <div className="bg-slate-900/80 border border-amber-500/30 rounded-lg p-3">
          <div className="text-[11px] text-amber-400 font-medium">⭐ 100% Rules Matched</div>
          <div className="text-xl font-bold text-amber-400 mt-0.5">{data?.summary.matched_100 ?? 0}</div>
          <div className="text-[10px] text-amber-500/80 mt-0.5">4/4 Criteria confirmed</div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 bg-slate-900/60 p-3 rounded-lg border border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          {/* Signal Filters */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            {[
              { id: "ALL", label: "All Signals", icon: "📋" },
              { id: "BUY", label: "BUY Setups", icon: "🚀" },
              { id: "SELL", label: "SELL Setups", icon: "🔻" },
              { id: "PULLBACK", label: "Pullback Entries", icon: "🎯" },
              { id: "MATCHED", label: "100% Matched", icon: "⭐" },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setFilterType(f.id)}
                className={`px-3 py-1.5 rounded text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${filterType === f.id
                    ? "bg-cyan-500 text-black shadow-sm font-bold"
                    : "bg-slate-800/80 hover:bg-slate-800 text-slate-300 border border-slate-700/60"
                  }`}
              >
                <span>{f.icon}</span>
                <span>{f.label}</span>
              </button>
            ))}
          </div>

          {/* Timeframe Selector */}
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded border border-slate-800">
            <span className="text-[10px] text-slate-400 px-1.5 font-semibold uppercase tracking-wider">Timeframe:</span>
            {[
              { id: "15minute", label: "⏱️ 15m Intraday" },
              { id: "day", label: "📅 Daily Swing" },
              { id: "5minute", label: "⚡ 5m Fast" },
            ].map((tf) => (
              <button
                key={tf.id}
                onClick={() => setTimeframe(tf.id as any)}
                className={`px-2.5 py-1 rounded text-xs font-semibold whitespace-nowrap transition-all ${timeframe === tf.id
                    ? "bg-emerald-500 text-black shadow-sm font-bold"
                    : "text-slate-400 hover:text-white hover:bg-slate-800"
                  }`}
              >
                {tf.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative min-w-[200px]">
          <input
            type="text"
            placeholder="Search symbol (e.g. RELIANCE)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-1.5 text-slate-400 hover:text-white text-xs"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Live Signals Scanner Table */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-950/80 text-slate-400 border-b border-slate-800 font-semibold tracking-wide">
                <th className="py-3 px-3">Symbol &amp; Company</th>
                <th className="py-3 px-3 text-right">LTP / Change</th>
                <th className="py-3 px-3 text-center">Setup Signal</th>
                <th className="py-3 px-3 text-right">21 EMA</th>
                <th className="py-3 px-3 text-right">44 EMA</th>
                <th className="py-3 px-3 text-right">200 EMA</th>
                <th className="py-3 px-3 text-center">RSI(14)</th>
                <th className="py-3 px-3 text-center">Strategy Checklist (4 Rules)</th>
                <th className="py-3 px-3 text-right">Pullback Dist</th>
                <th className="py-3 px-3 text-right">Suggested Target &amp; SL</th>
                <th className="py-3 px-3 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-slate-500 text-sm">
                    {loading ? "Scanning universe and calculating EMAs..." : "No stocks matching the selected filter"}
                  </td>
                </tr>
              ) : (
                filtered.map((sig) => {
                  const isBuy = sig.signal_type.includes("BUY");
                  const isSell = sig.signal_type.includes("SELL");

                  return (
                    <tr
                      key={sig.symbol}
                      onClick={() => setSelectedSignal(sig)}
                      className="hover:bg-slate-800/50 cursor-pointer transition-colors group"
                    >
                      {/* Symbol */}
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-100 flex items-center gap-1.5">
                          <span>{sig.symbol}</span>
                          {sig.all_passed && (
                            <span className="text-[10px] text-amber-400" title="100% Rules Confirmed">
                              ⭐
                            </span>
                          )}
                          {sig.is_live_data ? (
                            <span className="text-[9px] bg-emerald-500/20 text-emerald-300 font-mono font-bold px-1.5 py-0.5 rounded border border-emerald-500/30" title="Live Kite Market Candles">
                              LIVE
                            </span>
                          ) : (
                            <span className="text-[9px] bg-slate-800 text-slate-400 font-mono px-1.5 py-0.5 rounded" title="Demo Synthetic Candles">
                              DEMO
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[150px]">{sig.name}</div>
                      </td>

                      {/* LTP */}
                      <td className="py-2.5 px-3 text-right">
                        <div className="font-mono font-bold text-slate-100">₹{sig.ltp.toFixed(2)}</div>
                        <div
                          className={`font-mono text-[10px] font-semibold ${sig.change_pct >= 0 ? "text-emerald-400" : "text-rose-400"
                            }`}
                        >
                          {fmtPct(sig.change_pct)}
                        </div>
                      </td>

                      {/* Setup Signal Badge */}
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-bold border ${sig.signal_type === "BUY"
                              ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                              : sig.signal_type === "PULLBACK_BUY"
                                ? "bg-cyan-500/20 text-cyan-300 border-cyan-500/40"
                                : sig.signal_type === "SELL"
                                  ? "bg-rose-500/20 text-rose-300 border-rose-500/40"
                                  : sig.signal_type === "PULLBACK_SELL"
                                    ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                                    : sig.signal_type.includes("WATCH")
                                      ? "bg-purple-500/20 text-purple-300 border-purple-500/40"
                                      : "bg-slate-800 text-slate-400 border-slate-700"
                            }`}
                        >
                          {sig.action_label}
                        </span>
                      </td>

                      {/* 21 EMA */}
                      <td className="py-2.5 px-3 text-right font-mono">
                        <span className="text-emerald-300 font-semibold">₹{sig.ema21.toFixed(2)}</span>
                      </td>

                      {/* 44 EMA */}
                      <td className="py-2.5 px-3 text-right font-mono">
                        <span className="text-purple-300 font-semibold">₹{sig.ema44.toFixed(2)}</span>
                      </td>

                      {/* 200 EMA */}
                      <td className="py-2.5 px-3 text-right font-mono">
                        <span
                          className={`font-semibold ${sig.ltp > sig.ema200 ? "text-emerald-400" : "text-rose-400"
                            }`}
                        >
                          ₹{sig.ema200.toFixed(2)}
                        </span>
                      </td>

                      {/* RSI(14) */}
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex flex-col items-center">
                          <span
                            className={`font-mono font-bold text-xs ${sig.rsi14 >= 50 ? "text-emerald-400" : "text-rose-400"
                              }`}
                          >
                            {sig.rsi14.toFixed(1)}
                          </span>
                          <span className="text-[9px] text-slate-400">
                            {sig.rsi14 >= 50 ? "Bullish (>50)" : "Bearish (<50)"}
                          </span>
                        </div>
                      </td>

                      {/* Checklist */}
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${sig.crossover_ok
                                ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                                : "bg-slate-800 text-slate-500 border-slate-700"
                              }`}
                            title="21 EMA vs 44 EMA Cross"
                          >
                            Cross {sig.crossover_ok ? "✓" : "✗"}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${sig.close_above_or_below_both
                                ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                                : "bg-slate-800 text-slate-500 border-slate-700"
                              }`}
                            title="Close vs both EMAs"
                          >
                            Close {sig.close_above_or_below_both ? "✓" : "✗"}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${sig.trend_200_ok
                                ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                                : "bg-slate-800 text-slate-500 border-slate-700"
                              }`}
                            title="200 EMA Macro Trend"
                          >
                            200 EMA {sig.trend_200_ok ? "✓" : "✗"}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${sig.rsi_ok
                                ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                                : "bg-slate-800 text-slate-500 border-slate-700"
                              }`}
                            title="RSI Momentum"
                          >
                            RSI {sig.rsi_ok ? "✓" : "✗"}
                          </span>
                        </div>
                      </td>

                      {/* Pullback Dist */}
                      <td className="py-2.5 px-3 text-right">
                        <div
                          className={`font-mono font-semibold text-xs ${sig.is_pullback ? "text-cyan-300 font-bold" : "text-slate-400"
                            }`}
                        >
                          {sig.dist_to_21_pct > 0 ? "+" : ""}
                          {sig.dist_to_21_pct.toFixed(2)}%
                        </div>
                        {sig.is_pullback && (
                          <div className="text-[9px] text-cyan-400 font-bold uppercase">🎯 Pullback Zone</div>
                        )}
                      </td>

                      {/* Suggested Target & SL */}
                      <td className="py-2.5 px-3 text-right font-mono">
                        <div className="text-emerald-400 font-bold text-xs">
                          T: ₹{sig.suggested_target.toFixed(2)}
                        </div>
                        <div className="text-rose-400 text-[10px]">
                          SL: ₹{sig.suggested_sl.toFixed(2)}
                        </div>
                      </td>

                      {/* Action */}
                      <td className="py-2.5 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                        {sig.all_passed || sig.checklist_score >= 3 ? (
                          <button
                            onClick={() => handleExecute(sig)}
                            disabled={executingSym === sig.symbol}
                            className={`px-2.5 py-1 rounded text-[11px] font-bold shadow-md transition-all flex items-center gap-1 mx-auto ${isBuy
                                ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                                : isSell
                                  ? "bg-rose-600 hover:bg-rose-500 text-white"
                                  : "bg-cyan-600 hover:bg-cyan-500 text-white"
                              }`}
                          >
                            <span>{executingSym === sig.symbol ? "⏳" : "⚡"}</span>
                            <span>{isBuy ? "Execute BUY" : isSell ? "Execute SELL" : "Trade"}</span>
                          </button>
                        ) : (
                          <button
                            onClick={() => setSelectedSignal(sig)}
                            className="px-2 py-1 rounded text-[10px] text-slate-400 hover:text-slate-200 bg-slate-800/80 hover:bg-slate-800 border border-slate-700/60"
                          >
                            Inspect
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Stock Detail & Technical Ribbon Modal */}
      {selectedSignal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-5 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-white">{selectedSignal.symbol}</h2>
                  <span className="text-xs text-slate-400">· {selectedSignal.name}</span>
                  {selectedSignal.is_live_data ? (
                    <span className="text-[10px] bg-emerald-500/20 text-emerald-300 font-semibold px-2 py-0.5 rounded border border-emerald-500/40">
                      🟢 Kite Live ({timeframe})
                    </span>
                  ) : (
                    <span className="text-[10px] bg-amber-500/15 text-amber-300 font-semibold px-2 py-0.5 rounded border border-amber-500/30">
                      🟡 Demo Synthetic
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  LTP: <strong className="text-white">₹{selectedSignal.ltp.toFixed(2)}</strong> (
                  <span className={selectedSignal.change_pct >= 0 ? "text-emerald-400" : "text-rose-400"}>
                    {fmtPct(selectedSignal.change_pct)}
                  </span>
                  )
                </div>
              </div>
              <button
                onClick={() => setSelectedSignal(null)}
                className="text-slate-400 hover:text-white p-1 text-sm rounded bg-slate-800"
              >
                ✕
              </button>
            </div>

            {/* Checklist Verification Matrix */}
            <div className="bg-slate-950/60 rounded-xl p-4 border border-slate-800 space-y-2.5">
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wide">
                Strategy Verification Score: {selectedSignal.checklist_score}/4
              </h4>
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between p-2 rounded bg-slate-900/80 border border-slate-800">
                  <span>1. 21 EMA vs 44 EMA Golden/Death Cross</span>
                  <span className={selectedSignal.crossover_ok ? "text-emerald-400 font-bold" : "text-rose-400"}>
                    {selectedSignal.crossover_ok ? "✓ Confirmed" : "✗ Not Met"} (21 EMA: ₹{selectedSignal.ema21.toFixed(2)} vs 44 EMA: ₹{selectedSignal.ema44.toFixed(2)})
                  </span>
                </div>
                <div className="flex items-center justify-between p-2 rounded bg-slate-900/80 border border-slate-800">
                  <span>2. Candle Closes Above/Below Both EMAs</span>
                  <span className={selectedSignal.close_above_or_below_both ? "text-emerald-400 font-bold" : "text-rose-400"}>
                    {selectedSignal.close_above_or_below_both ? "✓ Confirmed" : "✗ Not Met"} (Close: ₹{selectedSignal.ltp.toFixed(2)})
                  </span>
                </div>
                <div className="flex items-center justify-between p-2 rounded bg-slate-900/80 border border-slate-800">
                  <span>3. 200 EMA Macro Trend (Institutional Alignment)</span>
                  <span className={selectedSignal.trend_200_ok ? "text-emerald-400 font-bold" : "text-rose-400"}>
                    {selectedSignal.trend_200_ok ? "✓ Confirmed" : "✗ Not Met"} (200 EMA: ₹{selectedSignal.ema200.toFixed(2)})
                  </span>
                </div>
                <div className="flex items-center justify-between p-2 rounded bg-slate-900/80 border border-slate-800">
                  <span>4. RSI(14) Momentum Filter (&gt;50 for BUY, &lt;50 for SELL)</span>
                  <span className={selectedSignal.rsi_ok ? "text-emerald-400 font-bold" : "text-rose-400"}>
                    {selectedSignal.rsi_ok ? "✓ Confirmed" : "✗ Not Met"} (Current RSI: {selectedSignal.rsi14.toFixed(1)})
                  </span>
                </div>
              </div>
            </div>

            {/* Risk-Reward & Execution Plan */}
            <div className="grid grid-cols-3 gap-2 bg-slate-950/60 p-3 rounded-xl border border-slate-800 text-center text-xs">
              <div>
                <div className="text-slate-400 text-[10px]">Suggested Entry</div>
                <div className="text-sm font-bold text-white mt-0.5">₹{selectedSignal.suggested_entry.toFixed(2)}</div>
                <div className="text-[10px] text-cyan-400 mt-0.5">
                  {selectedSignal.is_pullback ? "🎯 Pullback Zone" : "Breakout"}
                </div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px]">Defense Stop Loss</div>
                <div className="text-sm font-bold text-rose-400 mt-0.5">₹{selectedSignal.suggested_sl.toFixed(2)}</div>
                <div className="text-[10px] text-slate-400 mt-0.5">{selectedSignal.sl_reason}</div>
              </div>
              <div>
                <div className="text-slate-400 text-[10px]">1:2 Target</div>
                <div className="text-sm font-bold text-emerald-400 mt-0.5">₹{selectedSignal.suggested_target.toFixed(2)}</div>
                <div className="text-[10px] text-emerald-400 mt-0.5">{selectedSignal.target_reason}</div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                onClick={() => setSelectedSignal(null)}
                className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
              >
                Close
              </button>
              <button
                onClick={() => {
                  handleExecute(selectedSignal);
                  setSelectedSignal(null);
                }}
                disabled={executingSym === selectedSignal.symbol}
                className="px-4 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold shadow-lg"
              >
                ⚡ Execute 1-Click Paper Trade (₹1 Lakh)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Telegram Alerts Setup Modal */}
      {showTelegramModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-5 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <span className="text-xl">✈️</span>
                <h3 className="font-bold text-white text-base">Telegram Live Alerts Setup</h3>
              </div>
              <button
                onClick={() => setShowTelegramModal(false)}
                className="text-slate-400 hover:text-white p-1 text-sm rounded bg-slate-800"
              >
                ✕
              </button>
            </div>

            <div className="bg-sky-950/30 border border-sky-500/30 rounded-lg p-3 text-xs text-sky-200 space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-sky-300">
                <span>⚡ Quick Setup Guide (30 Seconds):</span>
              </div>
              <p>1. Open Telegram &amp; message <strong>@BotFather</strong> to create a bot and copy the <strong>HTTP API Token</strong>.</p>
              <p>2. Send <code>/start</code> to your new bot.</p>
              <p>3. Message <strong>@userinfobot</strong> to get your numeric <strong>Chat ID</strong>.</p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Telegram Bot Token
                </label>
                <input
                  type="password"
                  placeholder="e.g. 7123456789:AAHq..."
                  value={tgBotToken}
                  onChange={(e) => setTgBotToken(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
                {telegramStatus?.bot_token && !tgBotToken && (
                  <p className="text-[10px] text-slate-400 mt-1">
                    Current Token: <span className="font-mono">{telegramStatus.bot_token}</span>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Telegram Chat ID
                </label>
                <input
                  type="text"
                  placeholder="e.g. 123456789 or -100123456789 (Channel)"
                  value={tgChatId}
                  onChange={(e) => setTgChatId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2">
              <button
                onClick={handleTestTelegram}
                disabled={tgTesting || (!tgBotToken && !telegramStatus?.configured)}
                className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors"
              >
                <span>{tgTesting ? "⏳" : "🔔"}</span>
                <span>{tgTesting ? "Sending Ping..." : "Send Test Alert"}</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowTelegramModal(false)}
                  className="px-3 py-1.5 rounded bg-slate-800 text-slate-400 text-xs"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveTelegram}
                  disabled={tgSaving || !tgBotToken || !tgChatId}
                  className="px-4 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md transition-colors"
                >
                  {tgSaving ? "Saving..." : "Save Telegram"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
