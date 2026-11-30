import React, { useState, useEffect } from "react";
import { 
  Target, 
  Send, 
  TrendingUp, 
  Flame, 
  ArrowUpRight, 
  CheckCircle2, 
  RefreshCw
} from "lucide-react";

interface Props {
  isDark: boolean;
  onSelectStock: (symbol: string) => void;
}

export default function PinPointTraderPage({ isDark, onSelectStock }: Props) {
  const [setups, setSetups] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<"ALL" | "SURE_SHOT" | "SURGE" | "MOMENTUM">("ALL");
  const [sentAlerts, setSentAlerts] = useState<Record<string, boolean>>({});
  const [sendingAlert, setSendingAlert] = useState<string | null>(null);
  const [flashes, setFlashes] = useState<Record<string, "up" | "down">>({});

  const fetchSetups = async () => {
    try {
      const res = await fetch("/api/stocks/pinpoint-setups");
      if (!res.ok) return;
      const json = await res.json();
      setSetups(json.results || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSetups();
    const interval = setInterval(fetchSetups, 5000);
    return () => clearInterval(interval);
  }, []);

  // 1-Second real-time tick listener for instant price changes
  useEffect(() => {
    const handleWs = (evt: Event) => {
      const detail = (evt as CustomEvent).detail;
      if (!detail) return;
      if (detail.type === "paper_tick" && detail.quotes) {
        const tickQuotes = detail.quotes;
        const newFlashes: Record<string, "up" | "down"> = {};

        setSetups((prev) => {
          let changed = false;
          const updated = prev.map((s) => {
            const rawVal = tickQuotes[s.symbol];
            const newPrice = typeof rawVal === "number" ? rawVal : (rawVal && typeof rawVal.ltp === "number" ? rawVal.ltp : null);
            if (newPrice != null && Math.abs(newPrice - (s.ltp || 0)) > 0.001) {
              changed = true;
              newFlashes[s.symbol] = newPrice > (s.ltp || 0) ? "up" : "down";
              const pc = s.prev_close || (s.ltp ? s.ltp / (1 + (s.change_pct || 0) / 100) : newPrice);
              const chg = pc > 0 ? ((newPrice - pc) / pc) * 100 : (s.change_pct || 0);
              return {
                ...s,
                ltp: newPrice,
                change_pct: chg,
                target_1: +(newPrice * 1.015).toFixed(2),
                target_2: +(newPrice * 1.030).toFixed(2),
                target_3: +(newPrice * 1.050).toFixed(2),
                stop_loss: +(newPrice * 0.990).toFixed(2),
              };
            }
            return s;
          });
          return changed ? updated : prev;
        });

        if (Object.keys(newFlashes).length > 0) {
          setFlashes((prev) => ({ ...prev, ...newFlashes }));
          setTimeout(() => {
            setFlashes((prev) => {
              const copy = { ...prev };
              for (const k of Object.keys(newFlashes)) delete copy[k];
              return copy;
            });
          }, 800);
        }
      }
    };
    window.addEventListener("nse5x_ws", handleWs);
    return () => window.removeEventListener("nse5x_ws", handleWs);
  }, []);

  const sendTelegramAlert = async (setup: any) => {
    try {
      setSendingAlert(setup.symbol);
      const res = await fetch("/api/telegram/send-trade-alert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol: setup.symbol }),
      });
      if (res.ok) {
        setSentAlerts(prev => ({ ...prev, [setup.symbol]: true }));
        setTimeout(() => {
          setSentAlerts(prev => ({ ...prev, [setup.symbol]: false }));
        }, 4000);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSendingAlert(null);
    }
  };

  const filteredSetups = setups.filter(s => {
    if (filterType === "SURE_SHOT") return s.confidence_score >= 90;
    if (filterType === "SURGE") return s.spike_ratio >= 3.0;
    if (filterType === "MOMENTUM") return s.change_pct >= 2.0;
    return true;
  });

  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";

  return (
    <div className="space-y-6 max-w-[1700px] mx-auto pb-10">
      {/* Top Banner & Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-2xl bg-gradient-to-tr from-amber-500 via-rose-500 to-indigo-600 text-white shadow-lg shadow-amber-500/20">
              <Target className="w-5 h-5" />
            </div>
            <div>
              <h1 className={`text-xl font-black font-mono flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
                <span>Sure-Shot PinPoint Setups</span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  92%+ Confidence
                </span>
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Volume Expansion + Dynamic Trailing: Target 1 (+1.5%), Target 2 (+3.0%), Target 3 (+5.0%) with Instant Heavy Sell Order Exit
              </p>
            </div>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            onClick={() => setFilterType("ALL")}
            className={`px-3 py-1.5 rounded-xl font-bold font-mono transition-all border ${
              filterType === "ALL" 
                ? "bg-blue-600 text-white border-blue-500" 
                : isDark ? "bg-slate-900 text-slate-400 border-slate-800" : "bg-slate-100 text-slate-600 border-slate-200"
            }`}
          >
            All Setups ({setups.length})
          </button>
          <button
            onClick={() => setFilterType("SURE_SHOT")}
            className={`px-3 py-1.5 rounded-xl font-bold font-mono transition-all border flex items-center gap-1 ${
              filterType === "SURE_SHOT" 
                ? "bg-amber-600 text-white border-amber-500" 
                : isDark ? "bg-slate-900 text-slate-400 border-slate-800" : "bg-slate-100 text-slate-600 border-slate-200"
            }`}
          >
            <Target className="w-3.5 h-3.5" />
            <span>PinPoint 90%+ ({setups.filter(s => s.confidence_score >= 90).length})</span>
          </button>
          <button
            onClick={() => setFilterType("SURGE")}
            className={`px-3 py-1.5 rounded-xl font-bold font-mono transition-all border flex items-center gap-1 ${
              filterType === "SURGE" 
                ? "bg-purple-600 text-white border-purple-500" 
                : isDark ? "bg-slate-900 text-slate-400 border-slate-800" : "bg-slate-100 text-slate-600 border-slate-200"
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>3X+ Surge</span>
          </button>
          <button
            onClick={fetchSetups}
            className="p-1.5 rounded-xl border border-slate-700 text-slate-400 hover:text-white"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Setups Cards Grid */}
      {loading && setups.length === 0 ? (
        <div className="py-20 text-center text-slate-400">
          <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-3 text-blue-500" />
          <div className="font-bold font-mono">Analyzing 500 Equities for PinPoint Confluence Setups...</div>
          <div className="text-xs text-slate-500 mt-1">Filtering volume spikes, momentum breakouts, and order flow walls</div>
        </div>
      ) : filteredSetups.length === 0 ? (
        <div className="py-16 text-center text-slate-400 border rounded-2xl border-dashed border-slate-800">
          No setups matching current filter criteria. Check back in the next scan interval.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredSetups.map((setup) => {
            const isAlertSent = sentAlerts[setup.symbol];
            const isSending = sendingAlert === setup.symbol;

            return (
              <div
                key={setup.symbol}
                className={`rounded-2xl border p-4.5 transition-all duration-300 hover:shadow-xl ${cardBg} ${
                  setup.confidence_score >= 90 
                    ? "border-amber-500/40 ring-1 ring-amber-500/20" 
                    : isDark ? "hover:border-slate-700" : "hover:border-slate-300"
                }`}
              >
                {/* Card Header */}
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold font-mono text-lg text-white hover:text-blue-400 cursor-pointer" onClick={() => onSelectStock(setup.symbol)}>
                        {setup.symbol}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase font-mono bg-blue-500/20 text-blue-400 border border-blue-500/30">
                        {setup.setup_badge}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 truncate max-w-[200px] mt-0.5">
                      {setup.company_name}
                    </div>
                  </div>

                  {/* Confidence Score Pill */}
                  <div className="text-right">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Win Rate</div>
                    <div className="text-sm font-black font-mono text-emerald-400 flex items-center justify-end gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{setup.win_probability}</span>
                    </div>
                  </div>
                </div>

                {/* Price & Surge Stats */}
                <div className={`p-3 rounded-xl mb-3 flex items-center justify-between font-mono ${isDark ? "bg-slate-950/70 border border-slate-800/80" : "bg-slate-50 border border-slate-200"}`}>
                  <div>
                    <div className="text-[10px] text-slate-400 font-sans">Current Price</div>
                    <div className={`text-base font-black transition-all duration-300 px-1 -mx-1 rounded inline-block ${
                      flashes[setup.symbol] === "up" ? "text-emerald-300 bg-emerald-500/25 font-black" :
                      flashes[setup.symbol] === "down" ? "text-rose-300 bg-rose-500/25 font-black" :
                      "text-white"
                    }`}>
                      ₹{setup.ltp?.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      {flashes[setup.symbol] === "up" && <span className="ml-1 text-xs text-emerald-400 font-bold">▲</span>}
                      {flashes[setup.symbol] === "down" && <span className="ml-1 text-xs text-rose-400 font-bold">▼</span>}
                    </div>
                    <div className={`text-[11px] font-bold ${setup.change_pct >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                      {setup.change_pct >= 0 ? "+" : ""}{setup.change_pct?.toFixed(2)}%
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-[10px] text-slate-400 font-sans">Volume Surge</div>
                    <div className="text-base font-black text-amber-400">
                      {setup.spike_ratio?.toFixed(1)}X
                    </div>
                    <div className="text-[11px] text-slate-400 font-sans">
                      ₹{setup.value_cr} Cr TO
                    </div>
                  </div>
                </div>

                {/* Target Blueprint (Exact Entry, Targets, SL) */}
                <div className="space-y-1.5 mb-3 text-xs font-mono">
                  <div className="flex items-center justify-between px-2 py-1 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 font-bold">
                    <span>Target 1 (+1.5%):</span>
                    <span>₹{setup.target_1} (Book 50% / Trail SL)</span>
                  </div>
                  <div className="flex items-center justify-between px-2 py-1 rounded bg-blue-500/10 text-blue-300 border border-blue-500/20">
                    <span>Target 2 (+3.0%):</span>
                    <span>₹{setup.target_2} (Volume Stretch)</span>
                  </div>
                  <div className="flex items-center justify-between px-2 py-1 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20">
                    <span>Target 3 (+5.0%):</span>
                    <span>₹{setup.target_3} (Jackpot Exit)</span>
                  </div>
                  <div className="flex items-center justify-between px-2 py-1 rounded bg-red-500/10 text-red-300 border border-red-500/20 font-bold">
                    <span>Stop Loss (-1.0%):</span>
                    <span>₹{setup.stop_loss} (Strict Auto-Exit)</span>
                  </div>
                </div>

                {/* Why this trade (Reasons checklist) */}
                <div className="space-y-1 mb-4 text-[11px] text-slate-300">
                  {setup.reasons?.map((reason: string, idx: number) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <span className="text-emerald-400">✓</span>
                      <span>{reason}</span>
                    </div>
                  ))}
                </div>

                {/* Action Buttons */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/80">
                  <button
                    onClick={() => sendTelegramAlert(setup)}
                    disabled={isSending || isAlertSent}
                    className={`py-2 px-3 rounded-xl text-xs font-bold font-mono transition-all flex items-center justify-center gap-1.5 ${
                      isAlertSent 
                        ? "bg-emerald-600 text-white" 
                        : "bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-600/20"
                    }`}
                  >
                    {isAlertSent ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Sent to Bot ✅</span>
                      </>
                    ) : (
                      <>
                        <Send className={`w-3.5 h-3.5 ${isSending ? "animate-bounce" : ""}`} />
                        <span>{isSending ? "Sending..." : "Telegram Alert"}</span>
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => onSelectStock(setup.symbol)}
                    className="py-2 px-3 rounded-xl text-xs font-bold border border-slate-700 hover:bg-slate-800 text-slate-300 transition-colors flex items-center justify-center gap-1"
                  >
                    <span>Inspect</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
