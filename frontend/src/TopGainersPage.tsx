import React, { useState, useEffect } from "react";
import { TrendingUp, RefreshCw, ShoppingCart, ArrowUpRight } from "lucide-react";

interface Props {
  isDark: boolean;
  onTrade: (symbol: string) => void;
  onSelectStock: (symbol: string) => void;
}

export default function TopGainersPage({ isDark, onTrade, onSelectStock }: Props) {
  const [data, setData] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchGainers = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/stocks/stockgainers?limit=100");
      const json = await res.json();
      setData(json.results || []);
      setSummary(json.summary || null);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGainers();
  }, []);

  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className={`text-xl font-bold flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
            <TrendingUp className="w-5 h-5 text-emerald-500" />
            <span>Top Gainers (Real-Time Momentum)</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Top performing equities leading the intraday market session by percentage gains
          </p>
        </div>

        <button
          onClick={fetchGainers}
          className="p-1.5 self-end sm:self-auto rounded-xl border border-slate-700 text-slate-400 hover:text-white"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {/* Summary Stat Cards */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className={`p-4 rounded-xl border ${cardBg}`}>
            <div className="text-[11px] font-semibold text-slate-400">Top Gainer</div>
            <div className="text-xl font-extrabold font-mono text-emerald-400 mt-1">
              {summary.top_symbol}
            </div>
          </div>
          <div className={`p-4 rounded-xl border ${cardBg}`}>
            <div className="text-[11px] font-semibold text-slate-400">Top Gain %</div>
            <div className="text-xl font-extrabold font-mono text-emerald-400 mt-1">
              +{summary.top_gain_pct}%
            </div>
          </div>
          <div className={`p-4 rounded-xl border ${cardBg}`}>
            <div className="text-[11px] font-semibold text-slate-400">Average Leader Gain</div>
            <div className="text-xl font-extrabold font-mono text-blue-400 mt-1">
              +{summary.avg_gain_pct}%
            </div>
          </div>
          <div className={`p-4 rounded-xl border ${cardBg}`}>
            <div className="text-[11px] font-semibold text-slate-400">Total Stocks Advancing</div>
            <div className="text-xl font-extrabold font-mono text-purple-400 mt-1">
              {summary.total_gainers}
            </div>
          </div>
        </div>
      )}

      {/* Table */}
      <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className={`text-[11px] font-bold uppercase tracking-wider border-b ${
              isDark ? "bg-slate-950/80 border-slate-800 text-slate-400" : "bg-slate-50 border-slate-200 text-slate-500"
            }`}>
              <tr>
                <th className="py-3 px-4">Symbol</th>
                <th className="py-3 px-4 text-right">LTP (₹)</th>
                <th className="py-3 px-4 text-right">Gain (%)</th>
                <th className="py-3 px-4 text-right">Change (₹)</th>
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
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-emerald-500" />
                    <span>Loading Top Gainers...</span>
                  </td>
                </tr>
              ) : data.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    No gainers found.
                  </td>
                </tr>
              ) : (
                data.map((row) => (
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
                    <td className="py-3 px-4 text-right font-mono font-bold">
                      ₹{row.ltp?.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-emerald-400 text-sm">
                      +{row.change_pct?.toFixed(2)}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-500">
                      +{row.change?.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-400">
                      ₹{row.prev_close?.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-[11px] text-slate-400">
                      <span className="text-emerald-400">{row.high}</span> / <span className="text-red-400">{row.low}</span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold">
                      {row.volume?.toLocaleString("en-IN")}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-amber-500 font-semibold">
                      ₹{row.value_cr} Cr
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
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
