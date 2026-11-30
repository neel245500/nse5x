import { useEffect, useMemo, useState } from "react";
import AnimatedFlowVisualizer from "./AnimatedFlowVisualizer";
import {
  api,
  fmtNum,
  fmtPct,
  fmtX,
  MoneyFlowStockItem,
  MoneyFlowSummaryResponse,
  SectorFlowItem,
} from "./api";

export default function MoneyFlowPage(props: {
  onRefreshAll: () => void;
  onSelectStock?: (symbol: string) => void;
}) {
  const [data, setData] = useState<MoneyFlowSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [nse500Only, setNse500Only] = useState(true);
  const [selectedSector, setSelectedSector] = useState<string>("ALL");
  const [selectedSetup, setSelectedSetup] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedStock, setSelectedStock] = useState<MoneyFlowStockItem | null>(null);
  const [tradeLoading, setTradeLoading] = useState(false);
  const [actionNotice, setActionNotice] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);
  const [activeView, setActiveView] = useState<"animation" | "migration" | "blast" | "table">("animation");
  const [autoRefreshInterval, setAutoRefreshInterval] = useState<number>(3); // 3 seconds = real-time mode
  const [lastSyncTime, setLastSyncTime] = useState<Date>(new Date());
  const [secondsAgo, setSecondsAgo] = useState<number>(0);

  const loadData = async (force = false) => {
    try {
      const res = await api.moneyFlowSummary(nse500Only, force);
      setData(res);
      setLastSyncTime(new Date());
      setSecondsAgo(0);
      setLoading(false);
    } catch (err: any) {
      console.error("Failed to load Money Flow data:", err);
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(false);
    if (autoRefreshInterval <= 0) return;
    const interval = setInterval(() => loadData(false), autoRefreshInterval * 1000);
    return () => clearInterval(interval);
  }, [nse500Only, autoRefreshInterval]);

  useEffect(() => {
    const t = setInterval(() => {
      setSecondsAgo(Math.floor((Date.now() - lastSyncTime.getTime()) / 1000));
    }, 1000);
    return () => clearInterval(t);
  }, [lastSyncTime]);

  const handleExecutePaperTrade = async (stock: MoneyFlowStockItem) => {
    try {
      setTradeLoading(true);
      await api.paperOrder(stock.symbol);
      setActionNotice({
        type: "success",
        text: `⚡ Executed 5X Paper Trade for ${stock.symbol} @ ₹${fmtNum(stock.ltp, 2)} with Order Block defense SL ₹${fmtNum(stock.defense_sl, 2)}!`,
      });
      props.onRefreshAll();
      await loadData(true);
    } catch (err: any) {
      setActionNotice({
        type: "error",
        text: `Trade execution failed: ${err.message || err}`,
      });
    } finally {
      setTradeLoading(false);
    }
  };

  // Filtered stocks for the table view
  const filteredStocks = useMemo(() => {
    if (!data?.all_stocks) return [];
    let list = data.all_stocks;

    if (selectedSector !== "ALL") {
      list = list.filter((s) => s.sector.toLowerCase() === selectedSector.toLowerCase());
    }

    if (selectedSetup === "BLAST_READY") {
      list = list.filter((s) => s.blast_score >= 75);
    } else if (selectedSetup === "INFLOW") {
      list = list.filter((s) => s.net_flow_cr > 0);
    } else if (selectedSetup === "OUTFLOW") {
      list = list.filter((s) => s.net_flow_cr < 0);
    } else if (selectedSetup === "DEMAND_OB") {
      list = list.filter((s) => s.ob_status === "RETESTING_DEMAND");
    } else if (selectedSetup === "SQUEEZE") {
      list = list.filter((s) => s.is_squeeze);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter((s) => s.symbol.toLowerCase().includes(q) || s.name.toLowerCase().includes(q));
    }

    return list;
  }, [data, selectedSector, selectedSetup, searchQuery]);

  const market = data?.market_summary;
  const topInflowSectors = data?.top_inflow_sectors ?? [];
  const topOutflowSectors = data?.top_outflow_sectors ?? [];
  const blastReadyStocks = data?.blast_ready_stocks ?? [];

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-3 sm:p-5">
      {/* Action Notification */}
      {actionNotice && (
        <div
          className={`p-3.5 rounded-lg border flex items-center justify-between text-xs sm:text-sm transition-all ${
            actionNotice.type === "success"
              ? "bg-emerald-950/70 border-emerald-500/50 text-emerald-200"
              : actionNotice.type === "error"
              ? "bg-rose-950/70 border-rose-500/50 text-rose-200"
              : "bg-blue-950/70 border-blue-500/50 text-blue-200"
          }`}
        >
          <div className="flex items-center gap-2">
            <span>{actionNotice.type === "success" ? "✅" : actionNotice.type === "error" ? "❌" : "ℹ️"}</span>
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

      {/* Header Banner & Filter Controls */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 shadow-lg shadow-black/20 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-500/20 via-orange-500/10 to-emerald-500/20 border border-amber-500/40 flex items-center justify-center text-2xl shadow-inner shrink-0">
            🌊
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold text-slate-100">
                NSE 500 Smart Money Flow &amp; Order Block Scanner
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse">
                🚀 FATNE KE LIYE READY
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1 max-w-2xl">
              <strong>Kaha se paisa nikal raha hai aur kis share me buying aa rahi hai?</strong> Institutional Smart Money
              footprint, Order Block demand zones, Chaikin Money Flow (CMF), aur Volatility Squeeze se breakout pakdo.
            </p>

            {/* Real-Time Live Sync Status Badge */}
            <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] font-mono">
              <span className="flex items-center gap-1.5 text-emerald-400 bg-emerald-950/70 px-2 py-0.5 rounded-full border border-emerald-500/40">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping inline-block" />
                <span className="font-bold">REAL-TIME LIVE STREAM</span>
              </span>
              <span className="text-slate-400">
                Tick: <strong className="text-emerald-300">{secondsAgo}s ago</strong>
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-400">
                Auto-Refresh: <strong className="text-cyan-300">{autoRefreshInterval > 0 ? `${autoRefreshInterval}s` : "Paused"}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Global Universe Toggles, Real-Time Selector & Refresh */}
        <div className="flex flex-wrap items-center gap-2 self-end md:self-auto">
          {/* Real-time sync speed selector */}
          <div className="bg-slate-950 p-1 rounded-lg border border-slate-800 flex items-center text-xs">
            <span className="text-[10px] font-bold text-slate-400 px-1.5">Speed:</span>
            <button
              onClick={() => setAutoRefreshInterval(3)}
              className={`px-2 py-1 rounded text-[10px] font-bold transition-all ${
                autoRefreshInterval === 3
                  ? "bg-emerald-600 text-white shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              title="Real-time 3-second sync"
            >
              ⚡ 3s
            </button>
            <button
              onClick={() => setAutoRefreshInterval(5)}
              className={`px-2 py-1 rounded text-[10px] font-bold transition-all ${
                autoRefreshInterval === 5
                  ? "bg-emerald-600 text-white shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              5s
            </button>
            <button
              onClick={() => setAutoRefreshInterval(15)}
              className={`px-2 py-1 rounded text-[10px] font-bold transition-all ${
                autoRefreshInterval === 15
                  ? "bg-emerald-600 text-white shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              15s
            </button>
            <button
              onClick={() => setAutoRefreshInterval(0)}
              className={`px-2 py-1 rounded text-[10px] font-bold transition-all ${
                autoRefreshInterval === 0
                  ? "bg-rose-900 text-rose-200 shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Pause
            </button>
          </div>

          <div className="bg-slate-950 p-1 rounded-lg border border-slate-800 flex items-center text-xs">
            <button
              onClick={() => setNse500Only(true)}
              className={`px-3 py-1.5 rounded-md font-bold transition-all ${
                nse500Only
                  ? "bg-accent text-slate-950 shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              🇮🇳 NSE 500 (Top 500)
            </button>
            <button
              onClick={() => setNse500Only(false)}
              className={`px-3 py-1.5 rounded-md font-bold transition-all ${
                !nse500Only
                  ? "bg-accent text-slate-950 shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              🌐 All Universe (2,600+)
            </button>
          </div>

          <button
            onClick={() => loadData(true)}
            disabled={loading}
            className="px-3 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5 transition-all shadow"
          >
            <span className={loading ? "animate-spin" : ""}>🔄</span>
            <span>Refresh Flow</span>
          </button>
        </div>
      </div>

      {/* Top Level Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-slate-900 border border-slate-800 p-3.5 rounded-xl">
          <div className="text-[11px] font-medium text-slate-400">Total Scanned Turnover</div>
          <div className="text-lg font-bold text-slate-100 font-mono mt-0.5">
            ₹{fmtNum(market?.total_turnover_cr ?? 0)} Cr
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            Across {data?.total_analyzed ?? 0} {nse500Only ? "NSE 500" : "NSE"} shares
          </div>
        </div>

        <div className="bg-slate-900 border border-emerald-500/30 p-3.5 rounded-xl bg-emerald-950/10">
          <div className="text-[11px] font-medium text-emerald-400 flex items-center justify-between">
            <span>Smart Money Inflow</span>
            <span>🟢</span>
          </div>
          <div className="text-lg font-bold text-emerald-400 font-mono mt-0.5">
            +₹{fmtNum(market?.total_inflow_cr ?? 0)} Cr
          </div>
          <div className="text-[10px] text-emerald-500/80 mt-0.5">
            {topInflowSectors.length} Sectors attracting fresh capital
          </div>
        </div>

        <div className="bg-slate-900 border border-rose-500/30 p-3.5 rounded-xl bg-rose-950/10">
          <div className="text-[11px] font-medium text-rose-400 flex items-center justify-between">
            <span>Capital Outflow</span>
            <span>🔴</span>
          </div>
          <div className="text-lg font-bold text-rose-400 font-mono mt-0.5">
            -₹{fmtNum(market?.total_outflow_cr ?? 0)} Cr
          </div>
          <div className="text-[10px] text-rose-500/80 mt-0.5">
            {topOutflowSectors.length} Sectors facing institutional selling
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-3.5 rounded-xl">
          <div className="text-[11px] font-medium text-slate-400">Net Market Flow</div>
          <div
            className={`text-lg font-bold font-mono mt-0.5 ${
              (market?.net_market_flow_cr ?? 0) >= 0 ? "text-emerald-400" : "text-rose-400"
            }`}
          >
            {(market?.net_market_flow_cr ?? 0) >= 0 ? "+" : ""}₹{fmtNum(market?.net_market_flow_cr ?? 0)} Cr
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {(market?.net_market_flow_cr ?? 0) >= 0 ? "Net Buyer Accumulation" : "Net Seller Distribution"}
          </div>
        </div>

        <div className="bg-gradient-to-br from-amber-950/40 to-slate-900 border border-amber-500/40 p-3.5 rounded-xl col-span-2 sm:col-span-1">
          <div className="text-[11px] font-bold text-amber-300 flex items-center justify-between">
            <span>Fatne Ke Liye Ready</span>
            <span>🚀</span>
          </div>
          <div className="text-lg font-black text-amber-300 font-mono mt-0.5">
            {market?.blast_ready_count ?? 0} Setups
          </div>
          <div className="text-[10px] text-amber-400/80 mt-0.5">
            Order block demand + Squeeze active
          </div>
        </div>
      </div>

      {/* Main View Tabs */}
      <div className="flex border-b border-line gap-2 text-xs sm:text-sm font-semibold overflow-x-auto">
        <button
          onClick={() => setActiveView("animation")}
          className={`pb-2 px-3 border-b-2 transition-all flex items-center gap-1.5 whitespace-nowrap ${
            activeView === "animation"
              ? "border-emerald-400 text-emerald-300 font-bold"
              : "border-transparent text-muted hover:text-slate-300"
          }`}
        >
          <span>✨ Live Animated Flow (Streams & Radar)</span>
          <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 animate-pulse">
            LIVE ANIMATION
          </span>
        </button>

        <button
          onClick={() => setActiveView("migration")}
          className={`pb-2 px-3 border-b-2 transition-all flex items-center gap-1.5 whitespace-nowrap ${
            activeView === "migration"
              ? "border-accent text-slate-100 font-bold"
              : "border-transparent text-muted hover:text-slate-300"
          }`}
        >
          <span>🔄 Kaha Se Nikal Ke Kaha Ja Raha Hai (Sector Rotation)</span>
        </button>

        <button
          onClick={() => setActiveView("blast")}
          className={`pb-2 px-3 border-b-2 transition-all flex items-center gap-1.5 whitespace-nowrap ${
            activeView === "blast"
              ? "border-amber-400 text-amber-300 font-bold"
              : "border-transparent text-muted hover:text-slate-300"
          }`}
        >
          <span>🚀 Fatne Ke Liye Ready ({blastReadyStocks.length})</span>
          {blastReadyStocks.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/40">
              {blastReadyStocks.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveView("table")}
          className={`pb-2 px-3 border-b-2 transition-all flex items-center gap-1.5 whitespace-nowrap ${
            activeView === "table"
              ? "border-accent text-slate-100 font-bold"
              : "border-transparent text-muted hover:text-slate-300"
          }`}
        >
          <span>📋 All Money Flow Scanner Table ({filteredStocks.length})</span>
        </button>
      </div>

      {/* VIEW 0: Interactive Live Animation Engine */}
      {activeView === "animation" && (
        <AnimatedFlowVisualizer
          sectors={data?.sectors ?? []}
          allStocks={data?.all_stocks ?? []}
          blastStocks={blastReadyStocks}
          onSelectStock={(st) => setSelectedStock(st)}
          onExecuteTrade={handleExecutePaperTrade}
        />
      )}

      {/* VIEW 1: Sector Capital Migration Map ("Kaha Se Nikal Ke Kaha Ja Raha Hai") */}
      {activeView === "migration" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Outflow Column: Kaha Se Nikal Raha Hai */}
            <div className="bg-slate-900 border border-rose-500/30 rounded-xl p-4 sm:p-5 shadow">
              <div className="flex items-center justify-between pb-3 border-b border-rose-500/20">
                <div className="flex items-center gap-2">
                  <span className="text-lg">🔴</span>
                  <div>
                    <h3 className="font-bold text-slate-100 text-sm sm:text-base">
                      CAPITAL OUTFLOW (Kaha Se Nikal Raha Hai)
                    </h3>
                    <p className="text-[11px] text-rose-300/80">
                      Sectors where Smart Money is dumping/selling and capital is exiting
                    </p>
                  </div>
                </div>
                <span className="text-xs font-bold text-rose-400 px-2 py-0.5 rounded bg-rose-950 border border-rose-500/40">
                  {topOutflowSectors.length} Sectors
                </span>
              </div>

              <div className="space-y-3 mt-4">
                {topOutflowSectors.length === 0 ? (
                  <div className="p-8 text-center text-slate-500 text-xs">
                    No major sector experiencing heavy capital outflow currently.
                  </div>
                ) : (
                  topOutflowSectors.map((sec) => (
                    <div
                      key={sec.sector}
                      className="bg-slate-950 p-3.5 rounded-lg border border-slate-800 hover:border-rose-500/40 transition-all"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-bold text-slate-100 text-xs sm:text-sm">{sec.sector}</span>
                          <span className="text-[10px] text-slate-500 ml-2">({sec.stock_count} stocks)</span>
                        </div>
                        <div className="text-right">
                          <span className="font-mono font-bold text-rose-400 text-xs sm:text-sm">
                            ₹{fmtNum(sec.net_flow_cr)} Cr
                          </span>
                          <div className={`text-[10px] font-semibold ${sec.avg_change_pct >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                            Avg: {fmtPct(sec.avg_change_pct)}
                          </div>
                        </div>
                      </div>

                      {/* Top Dumped Stocks in this sector */}
                      {sec.top_outflow_stocks && sec.top_outflow_stocks.length > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-slate-900 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="text-[10px] text-slate-500 uppercase tracking-wider">Top Selling:</span>
                          {sec.top_outflow_stocks.map((st) => (
                            <button
                              key={st.symbol}
                              onClick={() => {
                                const found = data?.all_stocks.find((s) => s.symbol === st.symbol);
                                if (found) setSelectedStock(found);
                              }}
                              className="px-2 py-0.5 rounded bg-rose-950/60 border border-rose-500/30 text-rose-200 font-mono hover:bg-rose-900 transition-colors"
                            >
                              <strong>{st.symbol}</strong> ({fmtPct(st.change_pct)})
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Inflow Column: Kis Share / Sector Me Buying Aa Rahi Hai */}
            <div className="bg-slate-900 border border-emerald-500/30 rounded-xl p-4 sm:p-5 shadow">
              <div className="flex items-center justify-between pb-3 border-b border-emerald-500/20">
                <div className="flex items-center gap-2">
                  <span className="text-lg">🟢</span>
                  <div>
                    <h3 className="font-bold text-slate-100 text-sm sm:text-base">
                      CAPITAL INFLOW (Kis Sector Me Buying Aa Rahi Hai)
                    </h3>
                    <p className="text-[11px] text-emerald-300/80">
                      Sectors where Smart Money is accumulating and fresh capital is entering
                    </p>
                  </div>
                </div>
                <span className="text-xs font-bold text-emerald-400 px-2 py-0.5 rounded bg-emerald-950 border border-emerald-500/40">
                  {topInflowSectors.length} Sectors
                </span>
              </div>

              <div className="space-y-3 mt-4">
                {topInflowSectors.length === 0 ? (
                  <div className="p-8 text-center text-slate-500 text-xs">
                    No major sector experiencing heavy capital inflow currently.
                  </div>
                ) : (
                  topInflowSectors.map((sec) => (
                    <div
                      key={sec.sector}
                      className="bg-slate-950 p-3.5 rounded-lg border border-slate-800 hover:border-emerald-500/40 transition-all"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-bold text-slate-100 text-xs sm:text-sm">{sec.sector}</span>
                          <span className="text-[10px] text-slate-500 ml-2">({sec.stock_count} stocks)</span>
                        </div>
                        <div className="text-right">
                          <span className="font-mono font-bold text-emerald-400 text-xs sm:text-sm">
                            +₹{fmtNum(sec.net_flow_cr)} Cr
                          </span>
                          <div className={`text-[10px] font-semibold ${sec.avg_change_pct >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                            Avg: {fmtPct(sec.avg_change_pct)}
                          </div>
                        </div>
                      </div>

                      {/* Top Accumulated Stocks in this sector */}
                      {sec.top_inflow_stocks && sec.top_inflow_stocks.length > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-slate-900 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="text-[10px] text-slate-500 uppercase tracking-wider">Top Buying:</span>
                          {sec.top_inflow_stocks.map((st) => (
                            <button
                              key={st.symbol}
                              onClick={() => {
                                const found = data?.all_stocks.find((s) => s.symbol === st.symbol);
                                if (found) setSelectedStock(found);
                              }}
                              className="px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/30 text-emerald-200 font-mono hover:bg-emerald-900 transition-colors"
                            >
                              <strong>{st.symbol}</strong> ({fmtPct(st.change_pct)})
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Quick Snapshot: Top 10 Buying Shares vs Top 10 Selling Shares */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <h4 className="font-bold text-xs uppercase tracking-wider text-emerald-400 flex items-center gap-2 mb-3">
                <span>🔥 Top 10 Shares With Highest Buying Inflow</span>
              </h4>
              <div className="divide-y divide-slate-800/60 text-xs font-mono">
                {data?.top_inflow_stocks?.slice(0, 8).map((st) => (
                  <div
                    key={st.symbol}
                    onClick={() => setSelectedStock(st)}
                    className="py-2.5 flex items-center justify-between hover:bg-slate-800/40 px-2 rounded cursor-pointer transition-colors"
                  >
                    <div>
                      <div className="font-bold text-slate-100 flex items-center gap-1.5">
                        <span>{st.symbol}</span>
                        {st.blast_score >= 75 && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-amber-500/20 text-amber-300 font-sans font-black">
                            🚀 BLAST
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500 font-sans truncate max-w-[170px]">{st.name}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-emerald-400 font-bold">+₹{fmtNum(st.net_flow_cr)} Cr</div>
                      <div className="text-[11px] text-slate-400">
                        ₹{fmtNum(st.ltp, 2)} ({fmtPct(st.change_pct)})
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <h4 className="font-bold text-xs uppercase tracking-wider text-rose-400 flex items-center gap-2 mb-3">
                <span>🔻 Top 10 Shares With Heaviest Selling Outflow</span>
              </h4>
              <div className="divide-y divide-slate-800/60 text-xs font-mono">
                {data?.top_outflow_stocks?.slice(0, 8).map((st) => (
                  <div
                    key={st.symbol}
                    onClick={() => setSelectedStock(st)}
                    className="py-2.5 flex items-center justify-between hover:bg-slate-800/40 px-2 rounded cursor-pointer transition-colors"
                  >
                    <div>
                      <div className="font-bold text-slate-100">{st.symbol}</div>
                      <div className="text-[10px] text-slate-500 font-sans truncate max-w-[170px]">{st.name}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-rose-400 font-bold">₹{fmtNum(st.net_flow_cr)} Cr</div>
                      <div className="text-[11px] text-slate-400">
                        ₹{fmtNum(st.ltp, 2)} ({fmtPct(st.change_pct)})
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: 'Fatne Ke Liye Ready' (Blast Readiness Cards) */}
      {activeView === "blast" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-slate-900/80 p-3 rounded-lg border border-slate-800 text-xs text-slate-300">
            <span>
              Showing <strong>{blastReadyStocks.length}</strong> stocks holding{" "}
              <strong className="text-amber-300">Order Block Demand Zones</strong> with active{" "}
              <strong className="text-cyan-300">Volatility Squeeze</strong> and institutional inflow.
            </span>
            <span className="text-[11px] text-slate-400 font-mono">Strict Defense SL &lt; 1.2% Risk</span>
          </div>

          {blastReadyStocks.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-12 text-center text-slate-400">
              <div className="text-4xl mb-3">⏳</div>
              <div className="text-base font-bold text-slate-200">No Stocks in Extreme Blast Setup Right Now</div>
              <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                Stocks will appear here automatically when price touches and holds an institutional Demand Order Block,
                volatility squeeze coils, and smart money starts aggressively accumulating.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {blastReadyStocks.map((st) => (
                <div
                  key={st.symbol}
                  className="bg-slate-900 border border-amber-500/40 hover:border-amber-400 rounded-xl p-4 shadow-lg shadow-black/20 flex flex-col justify-between transition-all"
                >
                  <div>
                    {/* Header: Symbol & Blast Score */}
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-base font-black text-slate-100">{st.symbol}</span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded font-semibold bg-slate-800 text-slate-300">
                            {st.sector}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 truncate max-w-[200px]" title={st.name}>
                          {st.name}
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="px-2 py-1 rounded bg-amber-500/20 border border-amber-500/50 text-amber-300 font-black text-xs inline-flex items-center gap-1 animate-pulse">
                          <span>🚀</span>
                          <span>{st.blast_score}/100</span>
                        </div>
                      </div>
                    </div>

                    {/* Price & Flow Metrics */}
                    <div className="grid grid-cols-3 gap-2 bg-slate-950 p-2.5 rounded-lg border border-slate-800/80 my-3 text-center">
                      <div>
                        <div className="text-[10px] text-slate-500">LTP</div>
                        <div className="font-bold text-slate-100 font-mono text-xs">₹{fmtNum(st.ltp, 2)}</div>
                        <div className={`text-[10px] font-semibold ${st.change_pct >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                          {fmtPct(st.change_pct)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Net Flow</div>
                        <div className="font-bold text-emerald-400 font-mono text-xs">
                          {st.net_flow_cr >= 0 ? "+" : ""}₹{fmtNum(st.net_flow_cr)} Cr
                        </div>
                        <div className="text-[10px] text-slate-400">CMF {st.cmf_score}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Squeeze</div>
                        <div className={`font-bold text-xs ${st.is_squeeze ? "text-cyan-300" : "text-slate-400"}`}>
                          {st.is_squeeze ? "COILED ⚡" : `${st.bb_bandwidth_pct}%`}
                        </div>
                        <div className="text-[10px] text-slate-400">{st.order_book_imbalance}% Bids</div>
                      </div>
                    </div>

                    {/* Order Block Demand Zone */}
                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400 flex items-center gap-1">
                          <span>🎯 Demand Order Block:</span>
                        </span>
                        <span className="font-mono font-bold text-amber-300">
                          ₹{fmtNum(st.ob_bottom, 2)} - ₹{fmtNum(st.ob_top, 2)}
                        </span>
                      </div>

                      {/* Trade Levels */}
                      <div className="grid grid-cols-3 gap-1 bg-slate-950/60 p-2 rounded border border-slate-800 text-[11px] font-mono">
                        <div>
                          <span className="text-slate-500 block text-[10px]">Entry &gt;</span>
                          <span className="text-slate-200 font-bold">₹{fmtNum(st.trigger_entry, 2)}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[10px]">Defense SL</span>
                          <span className="text-rose-400 font-bold">₹{fmtNum(st.defense_sl, 2)}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[10px]">Target 1</span>
                          <span className="text-emerald-400 font-bold">₹{fmtNum(st.target_1, 2)}</span>
                        </div>
                      </div>

                      <div className="text-[10px] text-slate-400 mt-1 italic flex items-center gap-1">
                        <span>ℹ️</span>
                        <span>{st.why_ready}</span>
                      </div>
                    </div>
                  </div>

                  {/* 1-Click Action Buttons */}
                  <div className="flex items-center gap-2 mt-4 pt-3 border-t border-slate-800">
                    <button
                      onClick={() => handleExecutePaperTrade(st)}
                      disabled={tradeLoading}
                      className="flex-1 py-2 px-3 rounded-lg text-xs font-black bg-accent hover:bg-accent/90 text-slate-950 transition-all shadow flex items-center justify-center gap-1"
                    >
                      <span>⚡ Trade (5X Margin)</span>
                    </button>

                    <button
                      onClick={() => setSelectedStock(st)}
                      className="py-2 px-3 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-all"
                    >
                      Details ›
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: Full Money Flow & Order Block Scanner Table */}
      {activeView === "table" && (
        <div className="space-y-3">
          {/* Table Filters */}
          <div className="flex flex-wrap items-center gap-2 bg-slate-900/90 p-3 rounded-xl border border-slate-800 text-xs">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search symbol or company..."
              className="bg-slate-950 border border-slate-700 rounded px-3 py-1.5 w-60 text-slate-100 outline-none focus:border-accent"
            />

            {/* Sector Dropdown */}
            <select
              value={selectedSector}
              onChange={(e) => setSelectedSector(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200 outline-none focus:border-accent"
            >
              <option value="ALL">All Sectors ({data?.sectors?.length ?? 0})</option>
              {data?.sectors?.map((s) => (
                <option key={s.sector} value={s.sector}>
                  {s.sector} ({s.stock_count})
                </option>
              ))}
            </select>

            {/* Setup filter chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto py-1">
              {[
                { id: "ALL", label: "All Stocks" },
                { id: "BLAST_READY", label: "🚀 Blast Ready" },
                { id: "INFLOW", label: "🟢 Net Inflow (Buying)" },
                { id: "OUTFLOW", label: "🔴 Net Outflow (Selling)" },
                { id: "DEMAND_OB", label: "🎯 Retesting Order Block" },
                { id: "SQUEEZE", label: "⚡ Squeeze Active" },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setSelectedSetup(f.id)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold whitespace-nowrap transition-all border ${
                    selectedSetup === f.id
                      ? "bg-accent/20 border-accent text-accent font-bold"
                      : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <span className="text-slate-400 ml-auto font-mono text-[11px]">
              Showing {filteredStocks.length} of {data?.all_stocks?.length ?? 0}
            </span>
          </div>

          {/* Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto shadow">
            <table className="w-full text-xs text-left text-slate-300">
              <thead className="bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-bold">Symbol</th>
                  <th className="py-3 px-3">Sector</th>
                  <th className="py-3 px-3 text-right">LTP (₹)</th>
                  <th className="py-3 px-3 text-right">Change %</th>
                  <th className="py-3 px-3 text-right">Turnover (₹ Cr)</th>
                  <th className="py-3 px-3 text-right font-bold text-accent">Net Money Flow</th>
                  <th className="py-3 px-3 text-center">Order Block Status</th>
                  <th className="py-3 px-3 text-center">Squeeze</th>
                  <th className="py-3 px-3 text-center">Blast Score</th>
                  <th className="py-3 px-4 text-center font-bold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {filteredStocks.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="p-8 text-center text-slate-500 font-sans">
                      No stocks match the selected sector and setup filters.
                    </td>
                  </tr>
                ) : (
                  filteredStocks.map((st) => (
                    <tr
                      key={st.symbol}
                      onClick={() => setSelectedStock(st)}
                      className="hover:bg-slate-800/40 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 font-sans font-bold text-slate-100">
                        <div className="flex items-center gap-1.5">
                          <span>{st.symbol}</span>
                          {st.is_nse500 && (
                            <span className="text-[9px] px-1 py-0.2 rounded bg-blue-500/20 text-blue-300 font-mono">
                              N500
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-normal text-slate-500 truncate max-w-[150px]">{st.name}</div>
                      </td>

                      <td className="py-3 px-3 font-sans text-slate-300 text-[11px]">
                        <div>{st.sector}</div>
                        <div className="text-[10px] text-slate-500">{st.industry}</div>
                      </td>

                      <td className="py-3 px-3 text-right font-bold text-slate-100">₹{fmtNum(st.ltp, 2)}</td>

                      <td className={`py-3 px-3 text-right font-semibold font-sans ${st.change_pct >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                        {fmtPct(st.change_pct)}
                      </td>

                      <td className="py-3 px-3 text-right text-slate-400">₹{fmtNum(st.turnover_cr)} Cr</td>

                      <td className="py-3 px-3 text-right font-bold">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] border ${
                            st.net_flow_cr > 0
                              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                              : "bg-rose-500/15 text-rose-300 border-rose-500/30"
                          }`}
                        >
                          {st.net_flow_cr > 0 ? "+" : ""}₹{fmtNum(st.net_flow_cr)} Cr
                        </span>
                      </td>

                      <td className="py-3 px-3 text-center font-sans">
                        {st.ob_status === "RETESTING_DEMAND" ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse">
                            🎯 Retesting Demand
                          </span>
                        ) : st.ob_status === "BOUNCED" ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-300">
                            Bounced Demand
                          </span>
                        ) : (
                          <span className="text-slate-500 text-[10px]">Neutral</span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-center font-sans">
                        {st.is_squeeze ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                            ⚡ Coiled
                          </span>
                        ) : (
                          <span className="text-slate-500 text-[10px]">{st.bb_bandwidth_pct}%</span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                            st.blast_score >= 80
                              ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40 animate-pulse"
                              : st.blast_score >= 65
                              ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                              : "bg-slate-800 text-slate-400 border-slate-700"
                          }`}
                        >
                          {st.blast_score}/100
                        </span>
                      </td>

                      <td className="py-3 px-4 text-center font-sans" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleExecutePaperTrade(st)}
                          disabled={tradeLoading}
                          className="px-2.5 py-1 rounded text-[11px] font-bold bg-accent hover:bg-accent/90 text-slate-950 shadow"
                        >
                          ⚡ 5X Trade
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detail Modal for Selected Stock */}
      {selectedStock && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-xl w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-slate-100">{selectedStock.symbol}</h3>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                    {selectedStock.sector}
                  </span>
                </div>
                <div className="text-xs text-slate-400">{selectedStock.name}</div>
              </div>
              <button
                onClick={() => setSelectedStock(null)}
                className="text-slate-400 hover:text-slate-200 text-lg px-2 py-1 rounded"
              >
                ✕
              </button>
            </div>

            {/* Smart Money Blast Diagnostic */}
            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Blast Readiness Score:</span>
                <span className="font-mono font-black text-amber-300 text-sm px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40">
                  {selectedStock.blast_score} / 100 ({selectedStock.blast_label})
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Institutional Net Flow:</span>
                <span className={`font-mono font-bold text-xs ${selectedStock.net_flow_cr >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                  {selectedStock.net_flow_cr >= 0 ? "+" : ""}₹{fmtNum(selectedStock.net_flow_cr)} Cr (CMF: {selectedStock.cmf_score})
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Order Block Zone:</span>
                <span className="font-mono font-bold text-amber-300 text-xs">
                  ₹{fmtNum(selectedStock.ob_bottom, 2)} - ₹{fmtNum(selectedStock.ob_top, 2)} ({selectedStock.ob_status})
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Volatility Squeeze:</span>
                <span className="font-mono font-bold text-cyan-300 text-xs">
                  {selectedStock.is_squeeze ? "Squeeze Active ⚡ (Coiling Spring)" : `Bandwidth ${selectedStock.bb_bandwidth_pct}%`}
                </span>
              </div>
            </div>

            {/* Trade Plan */}
            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
              <div className="text-xs font-bold text-slate-300 mb-2 uppercase tracking-wider">
                🎯 Institutional Trade Plan (1:2+ R:R)
              </div>
              <div className="grid grid-cols-3 gap-2 text-center text-xs font-mono">
                <div className="bg-slate-900 p-2 rounded">
                  <div className="text-[10px] text-slate-400">Trigger Entry</div>
                  <div className="font-bold text-slate-100">₹{fmtNum(selectedStock.trigger_entry, 2)}</div>
                </div>
                <div className="bg-slate-900 p-2 rounded">
                  <div className="text-[10px] text-rose-400">Defense SL</div>
                  <div className="font-bold text-rose-400">₹{fmtNum(selectedStock.defense_sl, 2)}</div>
                </div>
                <div className="bg-slate-900 p-2 rounded">
                  <div className="text-[10px] text-emerald-400">Target 1</div>
                  <div className="font-bold text-emerald-400">₹{fmtNum(selectedStock.target_1, 2)}</div>
                </div>
              </div>

              <div className="mt-2 text-[11px] text-slate-400 flex items-center justify-between">
                <span>R:R Ratio: <strong className="text-slate-200">{selectedStock.risk_reward}</strong></span>
                <span>Risk: <strong className="text-rose-400">-{selectedStock.risk_pct}%</strong></span>
                <span>Target 2: <strong className="text-emerald-400">₹{fmtNum(selectedStock.target_2, 2)}</strong></span>
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={() => handleExecutePaperTrade(selectedStock)}
                disabled={tradeLoading}
                className="flex-1 py-2.5 px-4 rounded-xl text-xs font-black bg-accent hover:bg-accent/90 text-slate-950 transition-all shadow flex items-center justify-center gap-1.5"
              >
                <span>⚡ Execute Paper Trade with 5X Leverage</span>
              </button>
              <button
                onClick={() => setSelectedStock(null)}
                className="py-2.5 px-4 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
