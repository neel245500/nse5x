import React, { useState, useEffect } from "react";
import { Zap, RefreshCw, ShoppingCart, ArrowUpRight, ShieldAlert, CheckCircle2 } from "lucide-react";

interface Props {
  isDark: boolean;
  onTrade: (symbol: string) => void;
  onSelectStock: (symbol: string) => void;
}

export default function BlockDealsPage({ isDark, onTrade, onSelectStock }: Props) {
  const [data, setData] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [exchange, setExchange] = useState<string>("ALL");
  const [onlyHighValue, setOnlyHighValue] = useState(false);

  const fetchDeals = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/stocks/blockdeals?min_value_cr=0.5");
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
    fetchDeals();
  }, []);

  const filtered = data.filter((d) => {
    if (exchange !== "ALL" && d.exchange !== exchange) return false;
    if (onlyHighValue && d.value_cr < 10.0) return false;
    return true;
  });

  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className={`text-xl font-bold flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
            <Zap className="w-5 h-5 text-amber-500 fill-amber-500/20" />
            <span>Institutional Block Deals (Live & EOD)</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Large institutional block and bulk transaction flow with anomaly detection (₹Cr turnover)
          </p>
        </div>

        <button
          onClick={fetchDeals}
          className="p-1.5 self-end sm:self-auto rounded-xl border border-slate-700 text-slate-400 hover:text-white"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {/* Summary Stat Cards */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className={`p-4 rounded-xl border ${cardBg}`}>
            <div className="text-[11px] font-semibold text-slate-400">Total Deals Tracked</div>
            <div className="text-xl font-extrabold font-mono text-blue-400 mt-1">
              {summary.total_deals}
            </div>
          </div>
          <div className={`p-4 rounded-xl border ${cardBg}`}>
            <div className="text-[11px] font-semibold text-slate-400">High-Value (&gt;10 Cr)</div>
            <div className="text-xl font-extrabold font-mono text-amber-400 mt-1">
              {summary.high_value_deals}
            </div>
          </div>
          <div className={`p-4 rounded-xl border ${cardBg}`}>
            <div className="text-[11px] font-semibold text-slate-400">Total Turnover Value</div>
            <div className="text-xl font-extrabold font-mono text-emerald-400 mt-1">
              ₹{summary.total_value_cr} Cr
            </div>
          </div>
          <div className={`p-4 rounded-xl border ${cardBg}`}>
            <div className="text-[11px] font-semibold text-slate-400">Exchanges</div>
            <div className="text-xl font-extrabold font-mono text-purple-400 mt-1">
              NSE &amp; BSE
            </div>
          </div>
        </div>
      )}

      {/* Filters Bar */}
      <div className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${cardBg}`}>
        <div className="flex items-center gap-2 text-xs font-semibold">
          <span className="text-slate-400">Exchange:</span>
          {["ALL", "NSE", "BSE"].map((ex) => (
            <button
              key={ex}
              onClick={() => setExchange(ex)}
              className={`px-3 py-1 rounded-xl border transition-all ${
                exchange === ex
                  ? "bg-amber-600 text-white border-amber-500 shadow-sm"
                  : isDark ? "bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-600" : "bg-slate-100 text-slate-700 border-slate-200"
              }`}
            >
              {ex}
            </button>
          ))}

          <label className="flex items-center gap-1.5 ml-4 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyHighValue}
              onChange={(e) => setOnlyHighValue(e.target.checked)}
              className="rounded text-amber-500 focus:ring-0"
            />
            <span className="text-xs text-slate-300">Only High Value (&gt; 10 Cr)</span>
          </label>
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
                <th className="py-3 px-4">Symbol / Company</th>
                <th className="py-3 px-4 text-center">Exchange</th>
                <th className="py-3 px-4 text-right">Quantity</th>
                <th className="py-3 px-4 text-right">Deal Price (₹)</th>
                <th className="py-3 px-4 text-right">Value (₹ Cr)</th>
                <th className="py-3 px-4 text-center">Anomaly Flag</th>
                <th className="py-3 px-4 text-center">Time</th>
                <th className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? "divide-slate-800/60" : "divide-slate-100"}`}>
              {loading && filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-amber-500" />
                    <span>Loading Institutional Block Deals...</span>
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    No block deals matching the selected criteria.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => (
                  <tr
                    key={row.id}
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
                      <div className="text-[10px] text-slate-400 font-normal truncate max-w-[140px]">{row.company}</div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono ${
                        row.exchange === "NSE" ? "bg-blue-500/10 text-blue-400 border border-blue-500/20" : "bg-purple-500/10 text-purple-400 border border-purple-500/20"
                      }`}>
                        {row.exchange}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold">
                      {row.quantity?.toLocaleString("en-IN")}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold">
                      ₹{row.price?.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-black text-amber-400 text-sm">
                      ₹{row.value_cr} Cr
                    </td>
                    <td className="py-3 px-4 text-center">
                      {row.is_anomaly ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">
                          <ShieldAlert className="w-3 h-3 text-amber-400" />
                          <span>ANOM</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400">
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                          <span>OK</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-[11px] text-slate-400">
                      {row.time}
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
