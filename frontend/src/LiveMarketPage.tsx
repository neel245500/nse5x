import React, { useState, useEffect, useMemo } from "react";
import { Search, Star, ArrowUpRight, TrendingUp, TrendingDown, Filter, RefreshCw, ShoppingCart } from "lucide-react";

interface Props {
  isDark: boolean;
  onTrade: (symbol: string) => void;
  onSelectStock: (symbol: string) => void;
}

export default function LiveMarketPage({ isDark, onTrade, onSelectStock }: Props) {
  const [data, setData] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [minPrice, setMinPrice] = useState<string>("");
  const [minChange, setMinChange] = useState<string>("");
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [refreshRate, setRefreshRate] = useState<number>(2000);
  const [lastUpdated, setLastUpdated] = useState<string>("");
  const [flashingSymbols, setFlashingSymbols] = useState<Record<string, "up" | "down">>({});
  const previousPricesRef = React.useRef<Record<string, number>>({});

  const fetchData = async (silent: boolean = false) => {
    try {
      if (!silent) setLoading(true);
      const params = new URLSearchParams();
      if (search) params.append("q", search);
      if (minPrice) params.append("min_price", minPrice);
      if (minChange) params.append("min_change", minChange);
      params.append("page_size", "200");

      const res = await fetch(`/api/stocks/livestockstraded?${params.toString()}`);
      if (!res.ok) return;
      const json = await res.json();
      const newResults = json.results || [];

      // Detect tick changes for real-time flash highlights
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
    fetchData(false);
  }, [search, minPrice, minChange]);

  useEffect(() => {
    if (!autoRefresh || refreshRate <= 0) return;
    const interval = setInterval(() => {
      fetchData(true);
    }, refreshRate);
    return () => clearInterval(interval);
  }, [autoRefresh, refreshRate, search, minPrice, minChange]);

  const toggleFavorite = async (sym: string) => {
    const isFav = favorites.has(sym);
    if (isFav) {
      await fetch(`/api/stocks/favorites/${sym}`, { method: "DELETE" });
      setFavorites(prev => {
        const next = new Set(prev);
        next.delete(sym);
        return next;
      });
    } else {
      await fetch(`/api/stocks/favorites`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol: sym }),
      });
      setFavorites(prev => new Set(prev).add(sym));
    }
  };

  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";

  return (
    <div className="space-y-5">
      {/* Header & Stats */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className={`text-xl font-bold flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
            <span>Live Market (NSE Equities)</span>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">Real-time equity quotes with tick-by-tick delta & turnover</p>
        </div>

        {summary && (
          <div className="flex items-center gap-2 text-xs">
            <div className={`px-3 py-1.5 rounded-xl border ${cardBg}`}>
              <span className="text-slate-400">Total: </span>
              <span className="font-bold font-mono">{summary.total_rows}</span>
            </div>
            <div className={`px-3 py-1.5 rounded-xl border ${cardBg} text-emerald-500 font-bold font-mono`}>
              ▲ {summary.gainers}
            </div>
            <div className={`px-3 py-1.5 rounded-xl border ${cardBg} text-red-400 font-bold font-mono`}>
              ▼ {summary.losers}
            </div>
          </div>
        )}
      </div>

      {/* Filters Bar */}
      <div className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${cardBg}`}>
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative min-w-[200px] flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search symbol or company..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                isDark ? "bg-slate-950 border-slate-800 text-white placeholder-slate-500" : "bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400"
              }`}
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-slate-400">Min Price ₹:</span>
            <input
              type="number"
              placeholder="100"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              className={`w-20 px-2 py-1.5 text-xs rounded-xl border focus:outline-none ${
                isDark ? "bg-slate-950 border-slate-800 text-white" : "bg-slate-50 border-slate-200 text-slate-900"
              }`}
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-slate-400">Min %:</span>
            <input
              type="number"
              placeholder="1.0"
              value={minChange}
              onChange={(e) => setMinChange(e.target.value)}
              className={`w-16 px-2 py-1.5 text-xs rounded-xl border focus:outline-none ${
                isDark ? "bg-slate-950 border-slate-800 text-white" : "bg-slate-50 border-slate-200 text-slate-900"
              }`}
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className={`flex items-center gap-1.5 px-3 py-1 rounded-xl border ${isDark ? "bg-slate-950 border-slate-800" : "bg-slate-50 border-slate-200"}`}>
            <span className={`w-2 h-2 rounded-full ${autoRefresh && refreshRate > 0 ? "bg-emerald-500 animate-pulse" : "bg-slate-500"}`} />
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
                autoRefresh && refreshRate > 0 ? "text-emerald-400" : "text-slate-400"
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
            onClick={() => fetchData(false)}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-blue-600/10 text-blue-500 hover:bg-blue-600/20 border border-blue-500/20 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Table */}
      <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className={`text-[11px] font-bold uppercase tracking-wider border-b ${
              isDark ? "bg-slate-950/80 border-slate-800 text-slate-400" : "bg-slate-50 border-slate-200 text-slate-500"
            }`}>
              <tr>
                <th className="py-3 px-3 w-8">Fav</th>
                <th className="py-3 px-4">Symbol</th>
                <th className="py-3 px-4 text-right">LTP (₹)</th>
                <th className="py-3 px-4 text-right">Change (%)</th>
                <th className="py-3 px-4 text-right">Prev Close</th>
                <th className="py-3 px-4 text-right">High / Low</th>
                <th className="py-3 px-4 text-right">Volume</th>
                <th className="py-3 px-4 text-right">Turnover (₹Cr)</th>
                <th className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? "divide-slate-800/60" : "divide-slate-100"}`}>
              {loading && data.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-500" />
                    <span>Loading Live Market Feeds...</span>
                  </td>
                </tr>
              ) : data.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    No matching stocks found with current filters.
                  </td>
                </tr>
              ) : (
                data.map((row) => {
                  const isPositive = (row.change_pct || 0) >= 0;
                  const isFav = favorites.has(row.symbol) || row.is_fav;

                  return (
                    <tr
                      key={row.symbol}
                      className={`transition-colors ${
                        isDark ? "hover:bg-slate-800/40" : "hover:bg-slate-50"
                      }`}
                    >
                      <td className="py-2.5 px-3">
                        <button
                          onClick={() => toggleFavorite(row.symbol)}
                          className="text-slate-400 hover:text-amber-400 focus:outline-none"
                        >
                          <Star className={`w-3.5 h-3.5 ${isFav ? "text-amber-400 fill-amber-400" : ""}`} />
                        </button>
                      </td>
                      <td className="py-2.5 px-4 font-bold font-mono">
                        <button
                          onClick={() => onSelectStock(row.symbol)}
                          className="hover:underline text-blue-400 hover:text-blue-300 text-left"
                        >
                          {row.symbol}
                        </button>
                        <div className="text-[10px] text-slate-400 font-normal truncate max-w-[140px]">{row.name}</div>
                      </td>
                      <td className={`py-2.5 px-4 text-right font-mono font-bold transition-all duration-300 ${
                        flashingSymbols[row.symbol] === "up" ? "bg-emerald-500/25 text-emerald-300 rounded font-black" :
                        flashingSymbols[row.symbol] === "down" ? "bg-red-500/25 text-red-300 rounded font-black" : ""
                      }`}>
                        ₹{row.ltp?.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className={`py-2.5 px-4 text-right font-mono font-bold ${
                        isPositive ? "text-emerald-500" : "text-red-400"
                      }`}>
                        <div className="flex items-center justify-end gap-1">
                          {isPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                          <span>{isPositive ? "+" : ""}{row.change_pct?.toFixed(2)}%</span>
                        </div>
                        <div className="text-[10px] opacity-75 font-normal">
                          {isPositive ? "+" : ""}{row.change?.toFixed(2)}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-400">
                        ₹{row.prev_close?.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-[11px] text-slate-400">
                        <span className="text-emerald-400">{row.high}</span> / <span className="text-red-400">{row.low}</span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold">
                        {row.volume?.toLocaleString("en-IN")}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-amber-500 font-semibold">
                        ₹{row.value_cr} Cr
                      </td>
                      <td className="py-2.5 px-4 text-center">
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
