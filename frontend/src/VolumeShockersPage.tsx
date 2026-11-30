import React, { useState, useEffect } from "react";
import { Flame, RefreshCw, ShoppingCart, ArrowUpRight, TrendingUp, TrendingDown, Zap } from "lucide-react";

interface Props {
  isDark: boolean;
  onTrade: (symbol: string) => void;
  onSelectStock: (symbol: string) => void;
}

export default function VolumeShockersPage({ isDark, onTrade, onSelectStock }: Props) {
  const [data, setData] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [multiplier, setMultiplier] = useState(1.5);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [refreshRate, setRefreshRate] = useState<number>(2000);
  const [lastUpdated, setLastUpdated] = useState<string>("");
  const [flashingSymbols, setFlashingSymbols] = useState<Record<string, "up" | "down">>({});
  const previousPricesRef = React.useRef<Record<string, number>>({});

  const fetchShockers = async (silent: boolean = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await fetch(`/api/stocks/volumeshockers?min_multiplier=${multiplier}&limit=100`);
      if (!res.ok) return;
      const json = await res.json();
      const newResults = json.results || [];

      // Detect tick changes for live flash highlights
      const flashes: Record<string, "up" | "down"> = {};
      newResults.forEach((r: any) => {
        const oldPrice = previousPricesRef.current[r.symbol];
        if (oldPrice !== undefined && r.ltp !== oldPrice) {
          flashes[r.symbol] = r.ltp > oldPrice ? "up" : "down";
        }
        previousPricesRef.current[r.symbol] = r.ltp;
      });

      if (Object.keys(flashes).length > 0) {
        setFlashingSymbols(prev => ({ ...prev, ...flashes }));
        setTimeout(() => {
          setFlashingSymbols({});
        }, 900);
      }

      setData(newResults);
      setSummary(json.summary || null);
      setLastUpdated(new Date().toLocaleTimeString("en-IN", { hour12: false }));
    } catch (e) {
      console.error(e);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchShockers(false);
  }, [multiplier]);

  useEffect(() => {
    if (!autoRefresh || refreshRate <= 0) return;
    const interval = setInterval(() => {
      fetchShockers(true);
    }, refreshRate);
    return () => clearInterval(interval);
  }, [autoRefresh, refreshRate, multiplier]);

  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className={`text-xl font-bold flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
            <Flame className="w-5 h-5 text-amber-500 fill-amber-500/20" />
            <span>Volume Shockers</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Stocks experiencing abnormal intraday volume surges relative to baseline expected cumulative volume
          </p>
        </div>

        {/* Multiplier Pills */}
        <div className="flex items-center gap-2">
          {/* Multiplier Pills */}
          <span className="text-xs text-slate-400 font-semibold">Min Multiplier:</span>
          {[1.5, 3.0, 5.0, 10.0].map((m) => (
            <button
              key={m}
              onClick={() => setMultiplier(m)}
              className={`px-3 py-1 rounded-xl text-xs font-bold font-mono transition-all border ${
                multiplier === m
                  ? "bg-blue-600 text-white border-blue-500 shadow-md shadow-blue-500/20"
                  : isDark ? "bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-600" : "bg-slate-100 text-slate-700 border-slate-200"
              }`}
            >
              {m}X+
            </button>
          ))}

          {/* Real-time Stream Selector */}
          <div className={`flex items-center gap-1.5 px-3 py-1 rounded-xl border ${isDark ? "bg-slate-950 border-slate-800" : "bg-slate-50 border-slate-200"}`}>
            <span className={`w-2 h-2 rounded-full ${autoRefresh && refreshRate > 0 ? "bg-amber-500 animate-pulse" : "bg-slate-500"}`} />
            <span className="text-[11px] font-bold text-slate-400">STREAM:</span>
            <select
              value={autoRefresh ? refreshRate : 0}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (val === 0) {
                  setAutoRefresh(false);
                } else {
                  setAutoRefresh(true);
                  setRefreshRate(val);
                }
              }}
              className={`bg-transparent text-[11px] font-bold focus:outline-none cursor-pointer ${
                autoRefresh && refreshRate > 0 ? "text-amber-400" : "text-slate-400"
              }`}
            >
              <option value={1000} className={isDark ? "bg-slate-900 text-white" : "bg-white text-slate-900"}>1s (Real-Time)</option>
              <option value={2000} className={isDark ? "bg-slate-900 text-white" : "bg-white text-slate-900"}>2s (Standard)</option>
              <option value={5000} className={isDark ? "bg-slate-900 text-white" : "bg-white text-slate-900"}>5s (Light)</option>
              <option value={0} className={isDark ? "bg-slate-900 text-white" : "bg-white text-slate-900"}>Paused</option>
            </select>
            {lastUpdated && (
              <span className="text-[10px] text-slate-500 font-mono hidden md:inline">({lastUpdated})</span>
            )}
          </div>

          <button
            onClick={() => fetchShockers(false)}
            className="p-1.5 rounded-xl border border-slate-700 text-slate-400 hover:text-white"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Summary Stat Cards */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className={`p-4 rounded-xl border ${cardBg}`}>
            <div className="text-[11px] font-semibold text-slate-400">Max Multiplier</div>
            <div className="text-xl font-extrabold font-mono text-amber-400 mt-1">
              {summary.max_multiplier}X
            </div>
          </div>
          <div className={`p-4 rounded-xl border ${cardBg}`}>
            <div className="text-[11px] font-semibold text-slate-400">Total Surges</div>
            <div className="text-xl font-extrabold font-mono text-blue-400 mt-1">
              {summary.total_surges}
            </div>
          </div>
          <div className={`p-4 rounded-xl border ${cardBg}`}>
            <div className="text-[11px] font-semibold text-slate-400">Bullish Surges</div>
            <div className="text-xl font-extrabold font-mono text-emerald-400 mt-1">
              {summary.bullish_surges}
            </div>
          </div>
          <div className={`p-4 rounded-xl border ${cardBg}`}>
            <div className="text-[11px] font-semibold text-slate-400">Bearish Surges</div>
            <div className="text-xl font-extrabold font-mono text-red-400 mt-1">
              {summary.bearish_surges}
            </div>
          </div>
        </div>
      )}

      {/* Shockers Table */}
      <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className={`text-[11px] font-bold uppercase tracking-wider border-b ${
              isDark ? "bg-slate-950/80 border-slate-800 text-slate-400" : "bg-slate-50 border-slate-200 text-slate-500"
            }`}>
              <tr>
                <th className="py-3 px-4">Symbol</th>
                <th className="py-3 px-4 text-right">LTP (₹)</th>
                <th className="py-3 px-4 text-right">Change (%)</th>
                <th className="py-3 px-4 text-right">Current Vol</th>
                <th className="py-3 px-4 text-right">Baseline Vol</th>
                <th className="py-3 px-4 text-center">Surge Multiplier</th>
                <th className="py-3 px-4 text-right">Turnover (₹Cr)</th>
                <th className="py-3 px-4 text-center">Trend Pace</th>
                <th className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? "divide-slate-800/60" : "divide-slate-100"}`}>
              {loading && data.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-500" />
                    <span>Scanning for Volume Shockers...</span>
                  </td>
                </tr>
              ) : data.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    No volume shockers found above {multiplier}X multiplier right now.
                  </td>
                </tr>
              ) : (
                data.map((row) => {
                  const isPositive = (row.change_pct || 0) >= 0;

                  return (
                    <tr
                      key={row.symbol}
                      className={`transition-colors ${
                        isDark ? "hover:bg-slate-800/40" : "hover:bg-slate-50"
                      }`}
                    >
                      <td className="py-3 px-4 font-bold font-mono">
                        <button
                          onClick={() => onSelectStock(row.symbol)}
                          className="hover:underline text-blue-400 hover:text-blue-300 text-left"
                        >
                          {row.symbol}
                        </button>
                        <div className="text-[10px] text-slate-400 font-normal truncate max-w-[140px]">{row.name}</div>
                      </td>
                      <td className={`py-3 px-4 text-right font-mono font-bold transition-all duration-300 ${
                        flashingSymbols[row.symbol] === "up" ? "bg-emerald-500/25 text-emerald-300 rounded font-black" :
                        flashingSymbols[row.symbol] === "down" ? "bg-red-500/25 text-red-300 rounded font-black" : ""
                      }`}>
                        ₹{row.ltp?.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className={`py-3 px-4 text-right font-mono font-bold ${
                        isPositive ? "text-emerald-500" : "text-red-400"
                      }`}>
                        {isPositive ? "+" : ""}{row.change_pct?.toFixed(2)}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold">
                        {row.current_volume?.toLocaleString("en-IN")}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-400">
                        {row.baseline_volume?.toLocaleString("en-IN")}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black font-mono shadow-sm ${
                          row.surge_multiplier >= 5.0 
                            ? "bg-amber-500/20 text-amber-400 border border-amber-500/40 animate-pulse" 
                            : row.surge_multiplier >= 3.0
                            ? "bg-blue-500/20 text-blue-400 border border-blue-500/40"
                            : "bg-slate-800 text-slate-300 border border-slate-700"
                        }`}>
                          <Zap className="w-3 h-3 text-amber-400 fill-amber-400" />
                          <span>{row.surge_multiplier?.toFixed(2)}X</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-amber-500 font-semibold">
                        ₹{row.turnover_cr} Cr
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-slate-800 text-slate-300">
                          {row.vol_trend}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => onTrade(row.symbol)}
                            title="Quick Paper Trade Buy"
                            className="p-1 rounded-lg bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20"
                          >
                            <ShoppingCart className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onSelectStock(row.symbol)}
                            title="View Detail Chart"
                            className="p-1 rounded-lg bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 border border-blue-500/20"
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
