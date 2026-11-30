import React, { useState, useEffect } from "react";
import { Activity, RefreshCw, ShoppingCart, ArrowUpRight, TrendingUp, TrendingDown, Layers } from "lucide-react";

interface Props {
  isDark: boolean;
  onTrade: (symbol: string) => void;
  onSelectStock: (symbol: string) => void;
}

export default function ActiveFnoPage({ isDark, onTrade, onSelectStock }: Props) {
  const [data, setData] = useState<any[]>([]);
  const [filterType, setFilterType] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);

  const fetchFno = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/stocks/active-fno-stocks?filter_type=${filterType}`);
      const json = await res.json();
      setData(json.results || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFno();
  }, [filterType]);

  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";

  const getBuildupBadgeClass = (type: string) => {
    switch (type) {
      case "LONG_BUILDUP":
        return "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40";
      case "SHORT_COVERING":
        return "bg-sky-500/20 text-sky-400 border border-sky-500/40";
      case "SHORT_BUILDUP":
        return "bg-red-500/20 text-red-400 border border-red-500/40";
      case "LONG_UNWINDING":
        return "bg-amber-500/20 text-amber-400 border border-amber-500/40";
      default:
        return "bg-slate-800 text-slate-300";
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className={`text-xl font-bold flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
            <Activity className="w-5 h-5 text-purple-400" />
            <span>Active F&O (15 Columns & Buildup Matrix)</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Full 15-column derivatives stream with Price vs Open Interest (OI) accumulation classification
          </p>
        </div>

        <button
          onClick={fetchFno}
          className="p-1.5 self-end sm:self-auto rounded-xl border border-slate-700 text-slate-400 hover:text-white"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {/* Classification Matrix Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
        {[
          { key: "ALL", label: "All Contracts" },
          { key: "LONG_BUILDUP", label: "Long Buildup 🟢 (Price ↑ OI ↑)" },
          { key: "SHORT_COVERING", label: "Short Covering ⚡ (Price ↑ OI ↓)" },
          { key: "SHORT_BUILDUP", label: "Short Buildup 🔴 (Price ↓ OI ↑)" },
          { key: "LONG_UNWINDING", label: "Long Unwinding ⚠️ (Price ↓ OI ↓)" },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setFilterType(tab.key)}
            className={`px-3 py-1.5 rounded-xl border transition-all ${
              filterType === tab.key
                ? "bg-purple-600 text-white border-purple-500 shadow-md shadow-purple-500/20"
                : isDark ? "bg-slate-800/80 text-slate-300 border-slate-700 hover:border-slate-600" : "bg-slate-100 text-slate-700 border-slate-200"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 15-Column Table */}
      <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className={`text-[10px] font-bold uppercase tracking-wider border-b ${
              isDark ? "bg-slate-950/80 border-slate-800 text-slate-400" : "bg-slate-50 border-slate-200 text-slate-500"
            }`}>
              <tr>
                <th className="py-3 px-3">Symbol</th>
                <th className="py-3 px-3">Expiry</th>
                <th className="py-3 px-3 text-right">LTP (₹)</th>
                <th className="py-3 px-3 text-right">Change (%)</th>
                <th className="py-3 px-3 text-center">Buildup Setup</th>
                <th className="py-3 px-3 text-right">High / Low</th>
                <th className="py-3 px-3 text-right">Avg Price</th>
                <th className="py-3 px-3 text-right">Volume</th>
                <th className="py-3 px-3 text-right">Contracts</th>
                <th className="py-3 px-3 text-right">Value (₹ Lakh)</th>
                <th className="py-3 px-3 text-right">Open Interest (OI)</th>
                <th className="py-3 px-3 text-right">OI Change (%)</th>
                <th className="py-3 px-3 text-center">Fetched</th>
                <th className="py-3 px-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? "divide-slate-800/60" : "divide-slate-100"}`}>
              {loading && data.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-purple-400" />
                    <span>Loading Derivatives Matrix...</span>
                  </td>
                </tr>
              ) : data.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-12 text-center text-slate-400">
                    No active contracts found for the selected buildup filter.
                  </td>
                </tr>
              ) : (
                data.map((row) => {
                  const isPositive = (row.change_pct || 0) >= 0;
                  const isOiPositive = (row.oi_change_pct || 0) >= 0;

                  return (
                    <tr
                      key={row.symbol}
                      className={`transition-colors ${
                        isDark ? "hover:bg-slate-800/40" : "hover:bg-slate-50"
                      }`}
                    >
                      <td className="py-2.5 px-3 font-bold font-mono text-purple-400">
                        <button
                          onClick={() => onSelectStock(row.symbol)}
                          className="hover:underline text-left"
                        >
                          {row.symbol}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400">
                        {row.expiry_date}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold">
                        ₹{row.last_price?.toFixed(2)}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono font-bold ${
                        isPositive ? "text-emerald-500" : "text-red-400"
                      }`}>
                        {isPositive ? "+" : ""}{row.change_pct?.toFixed(2)}%
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${getBuildupBadgeClass(row.buildup_badge)}`}>
                          {row.buildup_label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[11px] text-slate-400">
                        <span className="text-emerald-400">{row.high}</span> / <span className="text-red-400">{row.low}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-400">
                        ₹{row.average_price?.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {row.volume_shares?.toLocaleString("en-IN")}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-400">
                        {row.contracts?.toLocaleString("en-IN")}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-amber-400">
                        ₹{row.value_lakh?.toLocaleString("en-IN")} L
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-200">
                        {row.open_interest?.toLocaleString("en-IN")}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono font-bold ${
                        isOiPositive ? "text-emerald-400" : "text-red-400"
                      }`}>
                        {isOiPositive ? "+" : ""}{row.oi_change_pct}%
                      </td>
                      <td className="py-2.5 px-3 text-center text-[10px] text-slate-400 font-mono">
                        {row.fetched_at}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => onTrade(row.symbol)}
                            title="Paper Trade"
                            className="p-1 rounded-lg bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20"
                          >
                            <ShoppingCart className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onSelectStock(row.symbol)}
                            title="Chart"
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
