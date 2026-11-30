import React, { useState, useEffect } from "react";
import { 
  ArrowLeft, 
  ExternalLink, 
  TrendingUp, 
  TrendingDown, 
  ChevronDown, 
  ChevronUp, 
  Zap, 
  Layers, 
  Clock, 
  Sparkles, 
  RefreshCw,
  Search,
  CheckCircle2
} from "lucide-react";

interface Props {
  symbol: string;
  isDark: boolean;
  onBack: () => void;
  onSelectStock: (sym: string) => void;
}

export default function CompanyDetailPage({ symbol, isDark, onBack, onSelectStock }: Props) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [summaryExpanded, setSummaryExpanded] = useState(true);
  const [activeTab, setActiveTab] = useState<"block_deals" | "live_stock">("block_deals");
  const [stackMode, setStackMode] = useState(false);
  const [exchange, setExchange] = useState("NSE");
  const [selectedSymbol, setSelectedSymbol] = useState(symbol);

  const fetchData = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/stocks/company-data/?symbol=${encodeURIComponent(selectedSymbol)}&exchange=${exchange}`);
      if (!res.ok) return;
      const json = await res.json();
      setData(json);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSelectedSymbol(symbol);
  }, [symbol]);

  useEffect(() => {
    fetchData();
  }, [selectedSymbol, exchange]);

  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";
  const compName = data?.company_name || selectedSymbol;
  const isPositive = (data?.change_pct || 0) >= 0;

  return (
    <div className="space-y-4 max-w-[1700px] mx-auto pb-10">
      {/* Top Breadcrumb & External Actions Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-2 border-b border-slate-800/60">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-1.5 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 transition-colors flex items-center gap-1 text-xs"
            title="Back to market"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Back</span>
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-blue-500 font-mono text-lg font-bold">▸</span>
              <h1 className={`text-2xl font-black font-mono tracking-tight ${isDark ? "text-white" : "text-slate-900"}`}>
                {selectedSymbol}
              </h1>
              <span className={`text-xs px-2 py-0.5 rounded font-mono font-bold ${isPositive ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" : "bg-red-500/10 text-red-400 border border-red-500/20"}`}>
                ₹{data?.ltp?.toLocaleString("en-IN", { minimumFractionDigits: 2 })} ({isPositive ? "+" : ""}{data?.change_pct?.toFixed(2)}%)
              </span>
            </div>
            <p className="text-xs text-slate-400 font-mono">
              NSE: <span className="text-blue-400 font-semibold">{selectedSymbol}</span> · {compName} · Real-time stock data & analysis
            </p>
          </div>
        </div>

        {/* 4 External Quick Action Pills matching Uncle's site */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <a
            href={`https://www.google.com/search?q=site:moneycontrol.com+${encodeURIComponent(selectedSymbol)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-xl bg-blue-600/15 text-blue-400 hover:bg-blue-600/25 border border-blue-500/30 flex items-center gap-1.5 transition-all"
          >
            <span>MoneyControl</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={`https://www.nseindia.com/get-quotes/equity?symbol=${encodeURIComponent(selectedSymbol)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-xl bg-emerald-600/15 text-emerald-400 hover:bg-emerald-600/25 border border-emerald-500/30 flex items-center gap-1.5 transition-all"
          >
            <span>NSE</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="https://www.moneycontrol.com/stocks/marketstats/hourly_gain/bse/curr_hour/index.php"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-xl bg-purple-600/15 text-purple-400 hover:bg-purple-600/25 border border-purple-500/30 flex items-center gap-1.5 transition-all"
          >
            <span>H-Gain</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="https://www.moneycontrol.com/stocks/marketstats/blockdeals/"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-xl bg-cyan-600/15 text-cyan-400 hover:bg-cyan-600/25 border border-cyan-500/30 flex items-center gap-1.5 transition-all"
          >
            <span>Block Deals</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Collapsible AI Summary Card (Exactly like Uncle's site) */}
      <div className={`rounded-2xl border overflow-hidden transition-all ${isDark ? "bg-slate-900/90 border-slate-800" : "bg-white border-slate-200"}`}>
        <button
          onClick={() => setSummaryExpanded(!summaryExpanded)}
          className={`w-full px-4 py-3 flex items-center justify-between text-left font-bold text-sm ${
            isDark ? "bg-slate-950/80 hover:bg-slate-950 text-white" : "bg-slate-50 hover:bg-slate-100 text-slate-900"
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="text-amber-400">📈</span>
            <span>{selectedSymbol} Summary (AI Powered)</span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 font-mono">
              Live Assessment
            </span>
          </div>
          <div className="p-1 rounded-lg text-slate-400">
            {summaryExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </button>

        {summaryExpanded && (
          <div className="p-4 space-y-3 text-xs leading-relaxed">
            <div className="flex flex-wrap items-center gap-3">
              <span className={`px-2.5 py-1 rounded-lg font-bold font-mono text-xs ${
                data?.ai_summary?.sentiment?.includes("BULLISH") 
                  ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                  : "bg-amber-500/20 text-amber-400 border border-amber-500/30"
              }`}>
                Posture: {data?.ai_summary?.sentiment || "BULLISH 🚀"}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-blue-500/15 text-blue-300 font-mono border border-blue-500/25">
                Surge: <strong>{data?.ai_summary?.volume_surge?.toFixed(1) || 1.0}X</strong> Baseline
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-purple-500/15 text-purple-300 font-mono border border-purple-500/25">
                Target 1: <strong>₹{data?.ai_summary?.target_1}</strong> (+1.5%)
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-red-500/15 text-red-300 font-mono border border-red-500/25">
                Trailing SL: <strong>₹{data?.ai_summary?.stop_loss}</strong> (-1.0%)
              </span>
            </div>
            <p className={isDark ? "text-slate-300" : "text-slate-700"}>
              {data?.ai_summary?.summary_text || `${compName} is trading with positive momentum. Volume expansion supports intraday continuation towards T1/T2 with trailing stop protection.`}
            </p>
          </div>
        )}
      </div>

      {/* Filter Toolbar Card (Matching Uncle's Toolbar) */}
      <div className={`p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${cardBg}`}>
        <div className="flex flex-wrap items-center gap-3">
          {/* Live Symbol Selector */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Live Symbol</label>
            <select
              value={selectedSymbol}
              onChange={(e) => {
                setSelectedSymbol(e.target.value);
                onSelectStock(e.target.value);
              }}
              className={`px-3 py-1.5 text-xs rounded-xl border font-mono font-bold focus:outline-none ${
                isDark ? "bg-slate-950 border-slate-800 text-white" : "bg-slate-50 border-slate-200 text-slate-900"
              }`}
            >
              <option value={selectedSymbol}>{selectedSymbol} — {compName}</option>
              {data?.related_symbols?.filter((s: string) => s !== selectedSymbol).map((sym: string) => (
                <option key={sym} value={sym}>{sym}</option>
              ))}
            </select>
          </div>

          {/* Exchange Selector */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Exchange</label>
            <select
              value={exchange}
              onChange={(e) => setExchange(e.target.value)}
              className={`px-3 py-1.5 text-xs rounded-xl border font-bold focus:outline-none ${
                isDark ? "bg-slate-950 border-slate-800 text-white" : "bg-slate-50 border-slate-200 text-slate-900"
              }`}
            >
              <option value="NSE">NSE</option>
              <option value="BSE">BSE</option>
              <option value="ALL">All</option>
            </select>
          </div>

          {/* Date Range Placeholders */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Date From (IST)</label>
            <input
              type="datetime-local"
              defaultValue="2026-11-27T09:00"
              className={`px-2.5 py-1 text-xs rounded-xl border font-mono focus:outline-none ${
                isDark ? "bg-slate-950 border-slate-800 text-slate-300" : "bg-slate-50 border-slate-200 text-slate-700"
              }`}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Date To (IST)</label>
            <input
              type="datetime-local"
              defaultValue="2026-11-27T16:30"
              className={`px-2.5 py-1 text-xs rounded-xl border font-mono focus:outline-none ${
                isDark ? "bg-slate-950 border-slate-800 text-slate-300" : "bg-slate-50 border-slate-200 text-slate-700"
              }`}
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 self-end">
          <button
            onClick={fetchData}
            disabled={loading}
            className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-500 transition-colors flex items-center gap-1.5 shadow-md shadow-blue-600/20"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>◎ View</span>
          </button>
          <button
            onClick={() => { setExchange("NSE"); setSelectedSymbol(symbol); fetchData(); }}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${
              isDark ? "border-slate-800 text-slate-400 hover:text-white" : "border-slate-200 text-slate-600 hover:text-slate-900"
            }`}
          >
            ✕ Clear
          </button>
          <button
            onClick={() => setStackMode(!stackMode)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors flex items-center gap-1 ${
              stackMode 
                ? "bg-amber-500/20 text-amber-400 border-amber-500/40" 
                : isDark ? "border-slate-800 text-slate-400 hover:text-white" : "border-slate-200 text-slate-600"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{stackMode ? "⊟ Unstack" : "⊞ Stack"}</span>
          </button>
        </div>
      </div>

      {/* Dataset Multi-Select Pills (Block Deals vs Live Stock) */}
      <div className="flex items-center gap-2 pt-1">
        <button
          onClick={() => setActiveTab("block_deals")}
          className={`px-4 py-2 rounded-xl text-xs font-bold font-mono flex items-center gap-2 transition-all border ${
            activeTab === "block_deals" || stackMode
              ? "bg-blue-600 text-white border-blue-500 shadow-lg shadow-blue-500/20"
              : isDark ? "bg-slate-900 text-slate-300 border-slate-800" : "bg-slate-100 text-slate-700 border-slate-200"
          }`}
        >
          <Zap className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
          <span>⚡ Block Deals</span>
          <span className="px-1.5 py-0.5 rounded-md bg-black/20 text-[11px]">
            {data?.block_deals_count || data?.block_deals?.length || 0}
          </span>
        </button>

        <button
          onClick={() => setActiveTab("live_stock")}
          className={`px-4 py-2 rounded-xl text-xs font-bold font-mono flex items-center gap-2 transition-all border ${
            activeTab === "live_stock" || stackMode
              ? "bg-purple-600 text-white border-purple-500 shadow-lg shadow-purple-500/20"
              : isDark ? "bg-slate-900 text-slate-300 border-slate-800" : "bg-slate-100 text-slate-700 border-slate-200"
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span>🟢 Live Stock</span>
          <span className="px-1.5 py-0.5 rounded-md bg-black/20 text-[11px]">
            {data?.live_stock_count || data?.live_stock?.length || 0}
          </span>
        </button>
      </div>

      {/* Main Tables Container (Side-by-Side Grid or Stacked) */}
      <div className={`grid gap-4 ${stackMode ? "grid-cols-1" : "grid-cols-1 xl:grid-cols-2"}`}>
        {/* Block Deals Table */}
        {(activeTab === "block_deals" || stackMode) && (
          <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
            <div className={`px-4 py-3 border-b flex items-center justify-between text-xs font-bold ${
              isDark ? "bg-slate-950/70 border-slate-800" : "bg-slate-50 border-slate-200"
            }`}>
              <div className="flex items-center gap-2 text-blue-400">
                <Zap className="w-4 h-4 text-amber-400 fill-amber-400" />
                <span>⚡ Block Deals ({data?.block_deals?.length || 0} rows)</span>
              </div>
              <span className="text-[11px] text-slate-400 font-mono">Real-time Institutional Trades</span>
            </div>

            <div className="overflow-x-auto max-h-[500px]">
              <table className="w-full text-left text-xs">
                <thead className={`text-[11px] font-bold uppercase tracking-wider sticky top-0 ${
                  isDark ? "bg-slate-950 border-b border-slate-800 text-slate-400" : "bg-slate-100 border-b border-slate-200 text-slate-600"
                }`}>
                  <tr>
                    <th className="py-2.5 px-3">Company / Symbol</th>
                    <th className="py-2.5 px-3 text-center">Exch</th>
                    <th className="py-2.5 px-3 text-right">Quantity</th>
                    <th className="py-2.5 px-3 text-right">Price</th>
                    <th className="py-2.5 px-3 text-right">Value (Cr)</th>
                    <th className="py-2.5 px-3 text-center">Date</th>
                  </tr>
                </thead>
                <tbody className={`divide-y font-mono ${isDark ? "divide-slate-800/60" : "divide-slate-100"}`}>
                  {(!data?.block_deals || data.block_deals.length === 0) ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No recent block deals recorded for this ticker.
                      </td>
                    </tr>
                  ) : (
                    data.block_deals.map((deal: any, i: number) => (
                      <tr key={i} className={isDark ? "hover:bg-slate-800/30" : "hover:bg-slate-50"}>
                        <td className="py-2.5 px-3 font-bold font-sans">
                          <div className="text-blue-400">{deal.company || compName}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{deal.symbol || selectedSymbol}</div>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300">
                            {deal.exchange || "NSE"}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-slate-200">
                          {deal.quantity?.toLocaleString("en-IN")}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-300 font-bold">
                          ₹{deal.price?.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-amber-400">
                          ₹{deal.value_cr} Cr
                        </td>
                        <td className="py-2.5 px-3 text-center text-[11px] text-slate-400">
                          {deal.date || deal.time}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Live Stock Minute Snapshots Table */}
        {(activeTab === "live_stock" || stackMode) && (
          <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
            <div className={`px-4 py-3 border-b flex items-center justify-between text-xs font-bold ${
              isDark ? "bg-slate-950/70 border-slate-800" : "bg-slate-50 border-slate-200"
            }`}>
              <div className="flex items-center gap-2 text-purple-400">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>🟢 Live Stock Snapshots ({data?.live_stock?.length || 0} rows)</span>
              </div>
              <span className="text-[11px] text-slate-400 font-mono">Intraday Ticks</span>
            </div>

            <div className="overflow-x-auto max-h-[500px]">
              <table className="w-full text-left text-xs">
                <thead className={`text-[11px] font-bold uppercase tracking-wider sticky top-0 ${
                  isDark ? "bg-slate-950 border-b border-slate-800 text-slate-400" : "bg-slate-100 border-b border-slate-200 text-slate-600"
                }`}>
                  <tr>
                    <th className="py-2.5 px-3">Symbol</th>
                    <th className="py-2.5 px-3 text-center">Series</th>
                    <th className="py-2.5 px-3 text-right">LTP (₹)</th>
                    <th className="py-2.5 px-3 text-right">% Chg</th>
                    <th className="py-2.5 px-3 text-right">High / Low</th>
                    <th className="py-2.5 px-3 text-right">Volume</th>
                    <th className="py-2.5 px-3 text-right">Value (Cr)</th>
                    <th className="py-2.5 px-3 text-center">Time</th>
                  </tr>
                </thead>
                <tbody className={`divide-y font-mono ${isDark ? "divide-slate-800/60" : "divide-slate-100"}`}>
                  {(!data?.live_stock || data.live_stock.length === 0) ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        No live stock ticks recorded.
                      </td>
                    </tr>
                  ) : (
                    data.live_stock.map((tick: any, i: number) => {
                      const pos = (tick.change_pct || 0) >= 0;
                      return (
                        <tr key={i} className={isDark ? "hover:bg-slate-800/30" : "hover:bg-slate-50"}>
                          <td className="py-2.5 px-3 font-bold font-sans text-blue-400">
                            {tick.symbol}
                          </td>
                          <td className="py-2.5 px-3 text-center text-slate-400">
                            {tick.series || "EQ"}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-white">
                            ₹{tick.ltp?.toFixed(2)}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-bold ${pos ? "text-emerald-400" : "text-red-400"}`}>
                            {pos ? "+" : ""}{tick.change_pct?.toFixed(2)}%
                          </td>
                          <td className="py-2.5 px-3 text-right text-[11px] text-slate-400">
                            <span className="text-emerald-400">{tick.high}</span> / <span className="text-red-400">{tick.low}</span>
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-300">
                            {tick.volume?.toLocaleString("en-IN")}
                          </td>
                          <td className="py-2.5 px-3 text-right text-amber-400 font-semibold">
                            ₹{tick.value_cr}
                          </td>
                          <td className="py-2.5 px-3 text-center text-[11px] text-slate-400">
                            {tick.datetime || tick.time}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
