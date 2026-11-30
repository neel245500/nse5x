import React, { useState, useEffect, useMemo } from "react";
import { 
  FileText, 
  Search, 
  Calendar, 
  Download, 
  RefreshCw, 
  TrendingUp, 
  TrendingDown, 
  Layers, 
  ShoppingCart, 
  ChevronLeft, 
  ChevronRight, 
  Filter,
  CheckCircle,
  ExternalLink
} from "lucide-react";

interface Props {
  isDark: boolean;
  onTrade: (symbol: string) => void;
  onSelectStock: (symbol: string) => void;
}

export default function BhavcopyPage({ isDark, onTrade, onSelectStock }: Props) {
  const [date, setDate] = useState("2026-11-26");
  const [query, setQuery] = useState("");
  const [series, setSeries] = useState("EQ");
  const [deliveryFilter, setDeliveryFilter] = useState<"ALL" | "DELIVERY+" | "INTRADAY">("ALL");
  const [sortBy, setSortBy] = useState("turnover_cr");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [summary, setSummary] = useState<any>(null);

  const availableDates = ["2026-11-26", "2026-11-25", "2026-11-24", "2026-11-21", "2026-11-20"];

  useEffect(() => {
    setLoading(true);
    let minDelParam = "";
    if (deliveryFilter === "DELIVERY+") minDelParam = "&min_delivery_pct=65";

    fetch(`/api/reports/bhavdata?date=${date}&q=${encodeURIComponent(query)}&series=${series}${minDelParam}&sort_by=${sortBy}&order=${order}&page=${page}&page_size=${pageSize}`)
      .then((r) => r.json())
      .then((res) => {
        let rows = res.results || [];
        if (deliveryFilter === "INTRADAY") {
          rows = rows.filter((r: any) => r.deliv_per <= 30.0);
        }
        setData(rows);
        setTotalCount(res.total || res.count || 0);
        setSummary(res.summary || null);
      })
      .catch((err) => console.error("Error loading Bhavcopy:", err))
      .finally(() => setLoading(false));
  }, [date, query, series, deliveryFilter, sortBy, order, page]);

  const totalPages = Math.ceil(totalCount / pageSize) || 1;
  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className={`text-xl font-bold flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
            <FileText className="w-5 h-5 text-blue-400" />
            <span>Full Bhav — Compare (Fast, Working Days IST)</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Official NSE Security Bhavcopy data with complete delivery volumes, trade counts, turnover, and OHLC breakdown
          </p>
        </div>

        {/* Working Day Quick Pills */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs text-slate-400 font-semibold flex items-center gap-1 mr-1">
            <Calendar className="w-3.5 h-3.5" /> Date:
          </span>
          {availableDates.map((d) => (
            <button
              key={d}
              onClick={() => { setDate(d); setPage(1); }}
              className={`px-2.5 py-1 rounded-xl text-xs font-mono font-bold border transition-all ${
                date === d 
                  ? "bg-blue-600 text-white border-blue-500 shadow-sm" 
                  : isDark ? "bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700" : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200"
              }`}
            >
              {d.slice(5)}
            </button>
          ))}
        </div>
      </div>

      {/* Summary KPI Cards */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className={`p-3.5 rounded-2xl border ${cardBg}`}>
            <div className="text-[11px] font-semibold text-slate-400">Total Equities</div>
            <div className={`text-lg font-bold font-mono mt-0.5 ${isDark ? "text-white" : "text-slate-900"}`}>
              {summary.total_records?.toLocaleString("en-IN")}
            </div>
            <div className="text-[10px] text-slate-500 font-mono mt-0.5">Official Bhavcopy</div>
          </div>

          <div className={`p-3.5 rounded-2xl border ${cardBg}`}>
            <div className="text-[11px] font-semibold text-emerald-400">Advances (Green)</div>
            <div className="text-lg font-bold font-mono text-emerald-400 mt-0.5">
              +{summary.advances}
            </div>
            <div className="text-[10px] text-emerald-500/80 font-mono mt-0.5">Price Up vs Prev Close</div>
          </div>

          <div className={`p-3.5 rounded-2xl border ${cardBg}`}>
            <div className="text-[11px] font-semibold text-red-400">Declines (Red)</div>
            <div className="text-lg font-bold font-mono text-red-400 mt-0.5">
              -{summary.declines}
            </div>
            <div className="text-[10px] text-red-500/80 font-mono mt-0.5">Price Down vs Prev Close</div>
          </div>

          <div className={`p-3.5 rounded-2xl border ${cardBg}`}>
            <div className="text-[11px] font-semibold text-blue-400">Total Exchange Turnover</div>
            <div className="text-lg font-bold font-mono text-blue-400 mt-0.5">
              ₹{summary.total_turnover_cr?.toLocaleString("en-IN")} Cr
            </div>
            <div className="text-[10px] text-blue-500/80 font-mono mt-0.5">Day's Traded Value</div>
          </div>

          <div className={`p-3.5 rounded-2xl border ${cardBg}`}>
            <div className="text-[11px] font-semibold text-purple-400">Avg Delivery %</div>
            <div className="text-lg font-bold font-mono text-purple-400 mt-0.5">
              {summary.avg_delivery_pct}%
            </div>
            <div className="text-[10px] text-purple-500/80 font-mono mt-0.5">Institutional Hold</div>
          </div>
        </div>
      )}

      {/* Control Bar: Search & Filters */}
      <div className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 ${cardBg}`}>
        <div className="flex items-center gap-2 flex-1 max-w-md">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by Symbol (e.g. RELIANCE, HDFCBANK)..."
              value={query}
              onChange={(e) => { setQuery(e.target.value); setPage(1); }}
              className={`w-full pl-9 pr-3 py-1.5 rounded-xl text-xs border outline-none font-mono ${
                isDark ? "bg-slate-950 border-slate-800 text-white placeholder-slate-500 focus:border-blue-500" : "bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:border-blue-500"
              }`}
            />
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap text-xs">
          {/* Series Filter */}
          <div className="flex items-center gap-1">
            <span className="text-slate-400 font-semibold">Series:</span>
            {["EQ", "ALL"].map((s) => (
              <button
                key={s}
                onClick={() => { setSeries(s); setPage(1); }}
                className={`px-2.5 py-1 rounded-lg font-mono font-bold border ${
                  series === s ? "bg-blue-600 text-white border-blue-500" : isDark ? "bg-slate-800 text-slate-300 border-slate-700" : "bg-slate-100 text-slate-700 border-slate-200"
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          {/* Delivery Classification Filter */}
          <div className="flex items-center gap-1 ml-2">
            <span className="text-slate-400 font-semibold">Delivery:</span>
            {[
              { id: "ALL", label: "All" },
              { id: "DELIVERY+", label: "DELIVERY+ (≥65%)" },
              { id: "INTRADAY", label: "Intraday (≤30%)" },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => { setDeliveryFilter(f.id as any); setPage(1); }}
                className={`px-2 py-1 rounded-lg font-mono text-[11px] font-bold border ${
                  deliveryFilter === f.id ? "bg-emerald-600 text-white border-emerald-500" : isDark ? "bg-slate-800 text-slate-300 border-slate-700" : "bg-slate-100 text-slate-700 border-slate-200"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Bhavcopy Table */}
      <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className={`text-[11px] font-bold uppercase tracking-wider border-b ${
              isDark ? "bg-slate-950/80 border-slate-800 text-slate-400" : "bg-slate-50 border-slate-200 text-slate-500"
            }`}>
              <tr>
                <th className="py-3 px-3 cursor-pointer" onClick={() => { setSortBy("symbol"); setOrder(order === "asc" ? "desc" : "asc"); }}>Symbol</th>
                <th className="py-3 px-2 text-center">Series</th>
                <th className="py-3 px-3 text-right cursor-pointer" onClick={() => { setSortBy("close_price"); setOrder(order === "asc" ? "desc" : "asc"); }}>Close (₹)</th>
                <th className="py-3 px-3 text-right cursor-pointer" onClick={() => { setSortBy("change_pct"); setOrder(order === "asc" ? "desc" : "asc"); }}>Change (%)</th>
                <th className="py-3 px-2 text-right">Open (₹)</th>
                <th className="py-3 px-2 text-right">High (₹)</th>
                <th className="py-3 px-2 text-right">Low (₹)</th>
                <th className="py-3 px-2 text-right">Prev Close (₹)</th>
                <th className="py-3 px-3 text-right cursor-pointer" onClick={() => { setSortBy("ttl_trd_qnty"); setOrder(order === "asc" ? "desc" : "asc"); }}>Total Volume</th>
                <th className="py-3 px-3 text-right cursor-pointer" onClick={() => { setSortBy("turnover_cr"); setOrder(order === "asc" ? "desc" : "asc"); }}>Turnover (₹Cr)</th>
                <th className="py-3 px-2 text-right">Trades</th>
                <th className="py-3 px-3 text-right cursor-pointer" onClick={() => { setSortBy("deliv_per"); setOrder(order === "asc" ? "desc" : "asc"); }}>Delivery (%)</th>
                <th className="py-3 px-2 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? "divide-slate-800/60" : "divide-slate-100"}`}>
              {loading ? (
                <tr>
                  <td colSpan={13} className="py-12 text-center text-slate-400 font-mono">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-500" />
                    Fetching official NSE Bhavcopy for {date}...
                  </td>
                </tr>
              ) : data.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-12 text-center text-slate-400 font-mono">
                    No Bhavcopy records found for the applied filter.
                  </td>
                </tr>
              ) : (
                data.map((r) => {
                  const isUp = r.change >= 0;
                  return (
                    <tr key={`${r.symbol}_${r.series}`} className={isDark ? "hover:bg-slate-800/40" : "hover:bg-slate-50"}>
                      <td className="py-2.5 px-3 font-bold font-mono text-blue-400">
                        <button onClick={() => onSelectStock(r.symbol)} className="hover:underline flex items-center gap-1">
                          {r.symbol}
                        </button>
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <span className="px-1.5 py-0.5 rounded font-mono text-[10px] font-bold bg-slate-800/80 text-slate-300">
                          {r.series}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-200">
                        ₹{r.close_price?.toFixed(2)}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono font-bold ${isUp ? "text-emerald-400" : "text-red-400"}`}>
                        {isUp ? "+" : ""}{r.change_pct?.toFixed(2)}%
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-400">₹{r.open_price?.toFixed(2)}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-emerald-400">₹{r.high_price?.toFixed(2)}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-red-400">₹{r.low_price?.toFixed(2)}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-500">₹{r.prev_close?.toFixed(2)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-300">
                        {r.ttl_trd_qnty?.toLocaleString("en-IN")}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-blue-400">
                        ₹{r.turnover_cr} Cr
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-400">
                        {r.no_of_trades?.toLocaleString("en-IN")}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        <div className="flex items-center justify-end gap-1.5">
                          <span className={`font-bold ${
                            r.deliv_per >= 65.0 ? "text-emerald-400" : r.deliv_per <= 30.0 ? "text-amber-400" : "text-slate-300"
                          }`}>
                            {r.deliv_per}%
                          </span>
                          <span className={`text-[9px] px-1.5 py-0.2 rounded font-bold ${
                            r.deliv_per >= 65.0 ? "bg-emerald-500/20 text-emerald-400" : r.deliv_per <= 30.0 ? "bg-amber-500/20 text-amber-400" : "bg-slate-800 text-slate-400"
                          }`}>
                            {r.delivery_badge}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <button
                          onClick={() => onTrade(r.symbol)}
                          title="Open Trade Dialog"
                          className="p-1 rounded-lg bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20"
                        >
                          <ShoppingCart className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className={`p-3 border-t flex items-center justify-between text-xs ${
          isDark ? "bg-slate-950/60 border-slate-800 text-slate-400" : "bg-slate-50 border-slate-200 text-slate-600"
        }`}>
          <div>
            Showing {((page - 1) * pageSize) + 1} to {Math.min(page * pageSize, totalCount)} of {totalCount} records
          </div>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-slate-700 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-800"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono font-bold">
              Page {page} of {totalPages}
            </span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-slate-700 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-800"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
