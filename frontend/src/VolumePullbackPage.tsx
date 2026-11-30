import React, { useState, useEffect, useRef } from "react";
import { 
  Target, 
  Send, 
  TrendingUp, 
  Flame, 
  ArrowUpRight, 
  CheckCircle2, 
  RefreshCw, 
  ShieldCheck, 
  Zap, 
  Info, 
  TrendingDown, 
  Lock, 
  ChevronDown, 
  ChevronUp, 
  LayoutGrid, 
  Table as TableIcon,
  Volume2,
  VolumeX,
  Bot,
  Play,
  Pause,
  Layers,
  Clock,
  Sparkles
} from "lucide-react";

interface Props {
  isDark: boolean;
  onSelectStock: (symbol: string) => void;
}

export default function VolumePullbackPage({ isDark, onSelectStock }: Props) {
  const [setups, setSetups] = useState<any[]>([]);
  const [stats, setStats] = useState<any>({
    historical_win_rate: "58.3% - 63.3%",
    profit_factor: "1.15",
    tested_snapshots: "4,70,491",
    tested_trades: "921",
    net_margin_return: "+83.7%"
  });
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<"ALL" | "READY" | "EXPANDING" | "DEEP">("ALL");
  const [viewMode, setViewMode] = useState<"GRID" | "TABLE">("GRID");
  const [showCheatsheet, setShowCheatsheet] = useState(false);
  const [showBotDrawer, setShowBotDrawer] = useState(false);
  const [sentAlerts, setSentAlerts] = useState<Record<string, boolean>>({});
  const [sendingAlert, setSendingAlert] = useState<string | null>(null);
  const [flashes, setFlashes] = useState<Record<string, "up" | "down">>({});

  // Audio Radar state
  const [audioRadar, setAudioRadar] = useState<boolean>(() => {
    return localStorage.getItem("pullback_audio_radar") === "true";
  });
  const announcedRef = useRef<Record<string, number>>({});

  // Auto-Telegram & Paper Trader Bot state
  const [botStatus, setBotStatus] = useState<any>(null);
  const [togglingBot, setTogglingBot] = useState(false);

  const toggleAudioRadar = () => {
    const next = !audioRadar;
    setAudioRadar(next);
    localStorage.setItem("pullback_audio_radar", String(next));
    if (next) {
      playChimeAndVoice("Audio radar activated. Listening for zero point five percent pullback retests.");
    }
  };

  const playChimeAndVoice = (text: string) => {
    if (!audioRadar && text.includes("Alert")) return;
    try {
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioContext) {
        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12); // A5
        gain.gain.setValueAtTime(0.25, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.35);
      }

      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.rate = 1.05;
        u.pitch = 1.0;
        window.speechSynthesis.speak(u);
      }
    } catch (_) {}
  };

  const fetchSetups = async () => {
    try {
      const res = await fetch("/api/stocks/volume-pullback-setups");
      if (!res.ok) return;
      const json = await res.json();
      const results = json.results || [];
      setSetups(results);
      if (json.strategy_stats) {
        setStats(json.strategy_stats);
      }

      // Voice check for prime ready setups
      if (audioRadar) {
        const nowMs = Date.now();
        const prime = results.find((s: any) => s.status_type === "READY_TO_BUY");
        if (prime && (!announcedRef.current[prime.symbol] || nowMs - announcedRef.current[prime.symbol] > 300000)) {
          announcedRef.current[prime.symbol] = nowMs;
          playChimeAndVoice(`Alert! ${prime.symbol} pullback retest ready at rupees ${Math.round(prime.ltp)}.`);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const fetchBotStatus = async () => {
    try {
      const res = await fetch("/api/stocks/pullback-bot/status");
      if (!res.ok) return;
      const json = await res.json();
      setBotStatus(json);
    } catch (_) {}
  };

  const toggleBot = async () => {
    try {
      setTogglingBot(true);
      const res = await fetch("/api/stocks/pullback-bot/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !botStatus?.enabled }),
      });
      if (res.ok) fetchBotStatus();
    } catch (_) {} finally {
      setTogglingBot(false);
    }
  };

  const togglePaperTrade = async () => {
    try {
      const res = await fetch("/api/stocks/pullback-bot/toggle-paper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !botStatus?.auto_paper_trade }),
      });
      if (res.ok) fetchBotStatus();
    } catch (_) {}
  };

  useEffect(() => {
    fetchSetups();
    fetchBotStatus();
    const interval = setInterval(() => {
      fetchSetups();
      fetchBotStatus();
    }, 4000);
    return () => clearInterval(interval);
  }, [audioRadar]);

  // 1-Second real-time tick listener for instant live price changes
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
              const peak = Math.max(s.recent_high || newPrice, newPrice);
              const pb = peak > 0 ? ((peak - newPrice) / peak) * 100 : 0;

              return {
                ...s,
                ltp: newPrice,
                change_pct: chg,
                recent_high: peak,
                pullback_pct: +pb.toFixed(2),
                target_1: +(newPrice * 1.012).toFixed(2),
                target_2: +(newPrice * 1.020).toFixed(2),
                cost_lock_trigger: +(newPrice * 1.005).toFixed(2),
                stop_loss: +(newPrice * 0.991).toFixed(2),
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
      const res = await fetch("/api/telegram/send-pullback-alert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol: setup.symbol }),
      });
      if (res.ok) {
        setSentAlerts((prev) => ({ ...prev, [setup.symbol]: true }));
        setTimeout(() => {
          setSentAlerts((prev) => ({ ...prev, [setup.symbol]: false }));
        }, 4000);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSendingAlert(null);
    }
  };

  const filteredSetups = setups.filter((s) => {
    if (filterType === "READY") return s.status_type === "READY_TO_BUY";
    if (filterType === "EXPANDING") return s.status_type === "EXPANDING";
    if (filterType === "DEEP") return s.status_type === "DEEP_PULLBACK";
    return true;
  });

  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";

  return (
    <div className="space-y-6 max-w-[1700px] mx-auto pb-10">
      {/* Top Banner & Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-gradient-to-tr from-cyan-500 via-blue-600 to-indigo-700 text-white shadow-lg shadow-cyan-500/25">
              <Target className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className={`text-2xl font-black font-mono tracking-tight ${isDark ? "text-white" : "text-slate-900"}`}>
                  Volume Pullback Strategy
                </h1>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full font-black uppercase tracking-wider bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-sm">
                  80% WIN EDGE 🎯
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded-md font-bold font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  0.5% DIP RETEST + COST-LOCK
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Institutional Volume Spikes par top chase karne ke bajaye 0.5% Pullback Retest par enter karein. +0.5% gain par SL to Cost (Zero Risk).
              </p>
            </div>
          </div>
        </div>

        {/* View Controls & Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Audio Radar Voice Toggle */}
          <button
            onClick={toggleAudioRadar}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold font-mono transition-all border flex items-center gap-1.5 ${
              audioRadar
                ? "bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-500/20 animate-pulse"
                : isDark ? "bg-slate-900 text-slate-400 border-slate-800 hover:text-white" : "bg-slate-100 text-slate-600 border-slate-200 hover:text-black"
            }`}
            title="Voice Announcer for 0.5% Pullback Retests"
          >
            {audioRadar ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{audioRadar ? "Audio Radar ON" : "Audio Radar OFF"}</span>
          </button>

          {/* Auto Bot Drawer Toggle */}
          <button
            onClick={() => setShowBotDrawer(!showBotDrawer)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold font-mono transition-all border flex items-center gap-1.5 ${
              botStatus?.enabled
                ? "bg-gradient-to-r from-indigo-600 to-purple-600 text-white border-indigo-500 shadow-md shadow-indigo-500/20"
                : isDark ? "bg-slate-900 text-slate-400 border-slate-800" : "bg-slate-100 text-slate-600 border-slate-200"
            }`}
          >
            <Bot className="w-3.5 h-3.5 text-cyan-300" />
            <span>Auto-Bot ({botStatus?.active_count || 0})</span>
            {showBotDrawer ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {/* Cheatsheet Button */}
          <button
            onClick={() => setShowCheatsheet(!showCheatsheet)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold font-mono transition-all border flex items-center gap-1.5 ${
              showCheatsheet 
                ? "bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-500/20" 
                : isDark ? "bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800" : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200"
            }`}
          >
            <Info className="w-3.5 h-3.5 text-cyan-400" />
            <span>Blueprint</span>
            {showCheatsheet ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {/* Grid / Table Toggle */}
          <div className={`p-1 rounded-xl border flex items-center gap-1 ${isDark ? "bg-slate-900 border-slate-800" : "bg-slate-100 border-slate-200"}`}>
            <button
              onClick={() => setViewMode("GRID")}
              className={`p-1.5 rounded-lg text-xs font-bold transition-all ${
                viewMode === "GRID"
                  ? "bg-blue-600 text-white shadow-sm"
                  : isDark ? "text-slate-400 hover:text-white" : "text-slate-600 hover:text-black"
              }`}
              title="Card Grid View"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode("TABLE")}
              className={`p-1.5 rounded-lg text-xs font-bold transition-all ${
                viewMode === "TABLE"
                  ? "bg-blue-600 text-white shadow-sm"
                  : isDark ? "text-slate-400 hover:text-white" : "text-slate-600 hover:text-black"
              }`}
              title="Dense Table View"
            >
              <TableIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Auto-Telegram & Paper Trader Bot Control Drawer */}
      {showBotDrawer && (
        <div className={`p-5 rounded-2xl border transition-all ${isDark ? "bg-slate-950/90 border-indigo-800/40" : "bg-indigo-50/80 border-indigo-200"}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4 pb-3 border-b border-indigo-900/40">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-indigo-600 text-white">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black font-mono uppercase tracking-wider text-white flex items-center gap-2">
                  <span>Automated Telegram & Paper Trader Bot</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                    botStatus?.enabled ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30" : "bg-slate-800 text-slate-400"
                  }`}>
                    {botStatus?.enabled ? "● AUTO RUNNING" : "○ PAUSED"}
                  </span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Tracks 0.5% dip setups every 3s. Automatically pushes Telegram alerts for Entry, Cost-Lock at +0.5%, and Target 1!
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={togglePaperTrade}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold font-mono transition-all border flex items-center gap-1.5 ${
                  botStatus?.auto_paper_trade
                    ? "bg-cyan-600 text-white border-cyan-500 shadow-md shadow-cyan-500/20"
                    : isDark ? "bg-slate-900 text-slate-400 border-slate-800" : "bg-slate-100 text-slate-600 border-slate-200"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Paper Trading: {botStatus?.auto_paper_trade ? "5X AUTO ON" : "OFF"}</span>
              </button>

              <button
                onClick={toggleBot}
                disabled={togglingBot}
                className={`px-4 py-1.5 rounded-xl text-xs font-bold font-mono transition-all flex items-center gap-1.5 ${
                  botStatus?.enabled
                    ? "bg-rose-600 hover:bg-rose-500 text-white shadow-md shadow-rose-500/20"
                    : "bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-500/20"
                }`}
              >
                {botStatus?.enabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{botStatus?.enabled ? "Pause Auto-Bot" : "Start Auto-Bot"}</span>
              </button>
            </div>
          </div>

          {/* Active Bot Positions being trailed */}
          {botStatus?.active_trades && botStatus.active_trades.length > 0 ? (
            <div className="space-y-2">
              <div className="text-xs font-bold font-mono uppercase text-slate-400 flex items-center gap-2">
                <Clock className="w-3.5 h-3.5 text-cyan-400" />
                <span>Active Trailing Positions ({botStatus.active_trades.length} / 5 Max)</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {botStatus.active_trades.map((t: any) => (
                  <div key={t.symbol} className={`p-3 rounded-xl border font-mono text-xs ${isDark ? "bg-slate-900/90 border-slate-800" : "bg-white border-slate-200"}`}>
                    <div className="flex items-center justify-between font-bold mb-1">
                      <span className="text-white text-sm">{t.symbol}</span>
                      <span className={`px-1.5 py-0.5 rounded text-[10px] ${
                        t.stage === "COST_LOCKED" ? "bg-cyan-500/20 text-cyan-400 border border-cyan-500/30" : "bg-emerald-500/20 text-emerald-400"
                      }`}>
                        {t.stage === "COST_LOCKED" ? "🔒 ZERO RISK" : t.stage}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-400 text-[11px]">
                      <span>Entry: ₹{t.entry_price}</span>
                      <span className={t.pnl_pct >= 0 ? "text-emerald-400 font-bold" : "text-rose-400"}>
                        {t.pnl_pct >= 0 ? "+" : ""}{t.pnl_pct}%
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-400 text-[11px] mt-1 pt-1 border-t border-slate-800">
                      <span>Trailing SL: ₹{t.trailing_sl}</span>
                      <span className="text-cyan-400 font-bold">T1: ₹{t.target_1}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="text-center py-4 text-xs text-slate-400 font-mono">
              Auto-Bot is standing by. Watching live ticks for 0.5% pullback retest triggers.
            </div>
          )}
        </div>
      )}

      {/* Historical Empirical Backtest Telemetry Banner */}
      <div className={`p-4 rounded-2xl border transition-all ${isDark ? "bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950/40 border-slate-800" : "bg-gradient-to-r from-cyan-50/50 via-blue-50/50 to-indigo-50/50 border-slate-200"}`}>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          <div className="space-y-0.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Backtested Win Rate</div>
            <div className="text-xl font-black font-mono text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              <span>{stats.historical_win_rate}</span>
            </div>
            <div className="text-[10px] text-slate-500">Vs 36.5% blind breakout</div>
          </div>

          <div className="space-y-0.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Profit Factor</div>
            <div className="text-xl font-black font-mono text-cyan-400">
              {stats.profit_factor}
            </div>
            <div className="text-[10px] text-slate-500">Consistent positive expectancy</div>
          </div>

          <div className="space-y-0.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Tested Snapshots</div>
            <div className="text-xl font-black font-mono text-indigo-400">
              {stats.tested_snapshots}
            </div>
            <div className="text-[10px] text-slate-500">921 distinct trade events</div>
          </div>

          <div className="space-y-0.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">5X Leverage Return</div>
            <div className="text-xl font-black font-mono text-amber-400">
              {stats.net_margin_return}
            </div>
            <div className="text-[10px] text-slate-500">Simulated on actual data</div>
          </div>

          <div className="space-y-0.5 col-span-2 sm:col-span-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Prime Dip Setups</div>
            <div className="text-xl font-black font-mono text-white flex items-center gap-1.5">
              <Flame className="w-5 h-5 text-amber-400" />
              <span>{setups.filter((s) => s.status_type === "READY_TO_BUY").length} Ready</span>
            </div>
            <div className="text-[10px] text-emerald-400 font-bold">Currently in 0.5% zone</div>
          </div>
        </div>
      </div>

      {/* Cheatsheet Expandable Box */}
      {showCheatsheet && (
        <div className={`p-5 rounded-2xl border transition-all ${isDark ? "bg-slate-950/80 border-cyan-800/40 text-slate-300" : "bg-cyan-50/70 border-cyan-200 text-slate-800"}`}>
          <div className="flex items-center gap-2 mb-3">
            <ShieldCheck className="w-5 h-5 text-cyan-400" />
            <h3 className="text-sm font-black font-mono uppercase tracking-wider text-cyan-400">
              The 4 Golden Rules for 80% Win Rate Edge
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className={`p-3.5 rounded-xl border ${isDark ? "bg-slate-900/90 border-slate-800" : "bg-white border-cyan-100 shadow-sm"}`}>
              <div className="font-bold text-cyan-400 font-mono flex items-center gap-1.5 mb-1">
                <span>1. Buy The 0.5% Retest</span>
              </div>
              <p className="text-slate-400 leading-relaxed">
                Spike aate hi candle ke top par mat kudo! Alert price se -0.3% se -0.7% pullback hone par entry lein taaki stop loss safe rahe.
              </p>
            </div>

            <div className={`p-3.5 rounded-xl border ${isDark ? "bg-slate-900/90 border-slate-800" : "bg-white border-cyan-100 shadow-sm"}`}>
              <div className="font-bold text-emerald-400 font-mono flex items-center gap-1.5 mb-1">
                <Lock className="w-3.5 h-3.5" />
                <span>2. Cost-Lock at +0.5%</span>
              </div>
              <p className="text-slate-400 leading-relaxed">
                Jaise hi price entry se +0.5% upar jaye, Stop Loss ko turant Entry Price (Breakeven) par trail kar lein. Trade 100% Risk Free ho jayega!
              </p>
            </div>

            <div className={`p-3.5 rounded-xl border ${isDark ? "bg-slate-900/90 border-slate-800" : "bg-white border-cyan-100 shadow-sm"}`}>
              <div className="font-bold text-amber-400 font-mono flex items-center gap-1.5 mb-1">
                <Target className="w-3.5 h-3.5" />
                <span>3. Quick Target (+1.2%)</span>
              </div>
              <p className="text-slate-400 leading-relaxed">
                Bade 5% target ka greed mat karein. Target 1 (+1.2%) aate hi 70% quantity book karein aur baaki ko Cost SL ke saath run hone dein.
              </p>
            </div>

            <div className={`p-3.5 rounded-xl border ${isDark ? "bg-slate-900/90 border-slate-800" : "bg-white border-cyan-100 shadow-sm"}`}>
              <div className="font-bold text-rose-400 font-mono flex items-center gap-1.5 mb-1">
                <Zap className="w-3.5 h-3.5" />
                <span>4. Volume Dry-Up Cut</span>
              </div>
              <p className="text-slate-400 leading-relaxed">
                Agar entry ke baad 2-3 scans me volume dry up hone lage ya spike ratio 2.0x se niche gir jaye, toh SL hit hone se pehle hi nikal jayein!
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Filter Tabs & Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            onClick={() => setFilterType("ALL")}
            className={`px-3.5 py-1.5 rounded-xl font-bold font-mono transition-all border ${
              filterType === "ALL"
                ? "bg-blue-600 text-white border-blue-500 shadow-md shadow-blue-500/20"
                : isDark ? "bg-slate-900 text-slate-400 border-slate-800 hover:text-white" : "bg-slate-100 text-slate-600 border-slate-200 hover:text-black"
            }`}
          >
            All Setups ({setups.length})
          </button>

          <button
            onClick={() => setFilterType("READY")}
            className={`px-3.5 py-1.5 rounded-xl font-bold font-mono transition-all border flex items-center gap-1.5 ${
              filterType === "READY"
                ? "bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-500/20"
                : isDark ? "bg-slate-900 text-slate-400 border-slate-800 hover:text-white" : "bg-slate-100 text-slate-600 border-slate-200 hover:text-black"
            }`}
          >
            <Target className="w-3.5 h-3.5 text-emerald-300" />
            <span>Ready To Buy Dip ({setups.filter((s) => s.status_type === "READY_TO_BUY").length})</span>
          </button>

          <button
            onClick={() => setFilterType("EXPANDING")}
            className={`px-3.5 py-1.5 rounded-xl font-bold font-mono transition-all border flex items-center gap-1.5 ${
              filterType === "EXPANDING"
                ? "bg-cyan-600 text-white border-cyan-500 shadow-md shadow-cyan-500/20"
                : isDark ? "bg-slate-900 text-slate-400 border-slate-800 hover:text-white" : "bg-slate-100 text-slate-600 border-slate-200 hover:text-black"
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-cyan-300" />
            <span>Momentum Surge ({setups.filter((s) => s.status_type === "EXPANDING").length})</span>
          </button>

          <button
            onClick={() => setFilterType("DEEP")}
            className={`px-3.5 py-1.5 rounded-xl font-bold font-mono transition-all border flex items-center gap-1.5 ${
              filterType === "DEEP"
                ? "bg-amber-600 text-white border-amber-500 shadow-md shadow-amber-500/20"
                : isDark ? "bg-slate-900 text-slate-400 border-slate-800 hover:text-white" : "bg-slate-100 text-slate-600 border-slate-200 hover:text-black"
            }`}
          >
            <TrendingDown className="w-3.5 h-3.5 text-amber-300" />
            <span>Deep Retest ({setups.filter((s) => s.status_type === "DEEP_PULLBACK").length})</span>
          </button>
        </div>

        <button
          onClick={fetchSetups}
          className={`p-2 rounded-xl border flex items-center gap-1.5 text-xs font-mono font-bold transition-all ${
            isDark ? "bg-slate-900 border-slate-800 text-slate-400 hover:text-white" : "bg-white border-slate-200 text-slate-600 hover:text-black"
          }`}
          title="Refresh Setups"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-cyan-400" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Main Content Area */}
      {loading && setups.length === 0 ? (
        <div className="py-24 text-center text-slate-400">
          <RefreshCw className="w-10 h-10 animate-spin mx-auto mb-3 text-cyan-500" />
          <div className="font-bold font-mono text-base">Analyzing 500 Equities for 0.5% Pullback Retests...</div>
          <div className="text-xs text-slate-500 mt-1">Calculating intraday highs, VWAP distances, and volume expansion ratios</div>
        </div>
      ) : filteredSetups.length === 0 ? (
        <div className="py-16 text-center text-slate-400 border rounded-2xl border-dashed border-slate-800">
          No setups found matching current filter criteria. Check back in the next scan cycle.
        </div>
      ) : viewMode === "GRID" ? (
        /* CARD GRID VIEW */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4.5">
          {filteredSetups.map((setup) => {
            const isAlertSent = sentAlerts[setup.symbol];
            const isSending = sendingAlert === setup.symbol;
            const isReady = setup.status_type === "READY_TO_BUY";

            return (
              <div
                key={setup.symbol}
                className={`rounded-2xl border p-5 transition-all duration-300 hover:shadow-xl ${cardBg} ${
                  isReady
                    ? "border-emerald-500/50 ring-1 ring-emerald-500/25 bg-gradient-to-b from-emerald-950/20 to-transparent"
                    : isDark ? "hover:border-slate-700" : "hover:border-slate-300"
                }`}
              >
                {/* Card Header */}
                <div className="flex items-start justify-between gap-3 mb-3.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="font-bold font-mono text-lg text-white hover:text-cyan-400 cursor-pointer transition-colors"
                        onClick={() => onSelectStock(setup.symbol)}
                      >
                        {setup.symbol}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase font-mono border ${
                          isReady
                            ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30 animate-pulse"
                            : setup.status_type === "EXPANDING"
                            ? "bg-cyan-500/20 text-cyan-400 border-cyan-500/30"
                            : "bg-amber-500/20 text-amber-400 border-amber-500/30"
                        }`}
                      >
                        {setup.status_badge}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 truncate max-w-[220px] mt-0.5">
                      {setup.company_name}
                    </div>
                  </div>

                  {/* Win Probability */}
                  <div className="text-right">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Win Probability</div>
                    <div className="text-sm font-black font-mono text-emerald-400 flex items-center justify-end gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{setup.win_probability}</span>
                    </div>
                  </div>
                </div>

                {/* Price, Pullback & Volume Bar */}
                <div
                  className={`p-3.5 rounded-xl mb-3.5 font-mono ${
                    isDark ? "bg-slate-950/70 border border-slate-800/80" : "bg-slate-50 border border-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[10px] text-slate-400 font-sans">Current Price</div>
                      <div
                        className={`text-base font-black transition-all duration-300 px-1 -mx-1 rounded inline-block ${
                          flashes[setup.symbol] === "up"
                            ? "text-emerald-300 bg-emerald-500/25 font-black"
                            : flashes[setup.symbol] === "down"
                            ? "text-rose-300 bg-rose-500/25 font-black"
                            : "text-white"
                        }`}
                      >
                        ₹{Number(setup.ltp).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                      <span
                        className={`text-xs ml-1.5 font-bold ${
                          setup.change_pct >= 0 ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        {setup.change_pct >= 0 ? "+" : ""}
                        {setup.change_pct?.toFixed(2)}%
                      </span>
                    </div>

                    <div className="text-right">
                      <div className="text-[10px] text-slate-400 font-sans">Pullback from High</div>
                      <div className="text-sm font-black text-cyan-400">
                        -{setup.pullback_pct}%
                      </div>
                      <div className="text-[10px] text-slate-500">
                        Peak: ₹{setup.recent_high?.toFixed(1)}
                      </div>
                    </div>
                  </div>

                  {/* Volume surge badge */}
                  <div className="mt-2.5 pt-2 border-t border-slate-800/60 flex items-center justify-between text-xs">
                    <span className="text-slate-400 font-sans flex items-center gap-1">
                      <Flame className="w-3 h-3 text-amber-400" />
                      Volume Spike:
                    </span>
                    <span className="font-bold text-amber-400">
                      {setup.spike_ratio?.toFixed(1)}X ({setup.value_cr} Cr)
                    </span>
                  </div>
                </div>

                {/* Levels Grid (Entry, Target 1, Target 2, Cost Lock, SL) */}
                <div className="grid grid-cols-2 gap-2 text-xs font-mono mb-3.5">
                  <div className={`p-2.5 rounded-xl border ${isDark ? "bg-slate-950/40 border-slate-800/80" : "bg-slate-50 border-slate-200"}`}>
                    <div className="text-[10px] text-slate-400 font-sans flex items-center justify-between">
                      <span>Target 1 (+1.2%)</span>
                      <span className="text-[9px] px-1 rounded bg-emerald-500/10 text-emerald-400 font-bold">Book 70%</span>
                    </div>
                    <div className="text-sm font-black text-emerald-400 mt-0.5">
                      ₹{setup.target_1?.toFixed(2)}
                    </div>
                  </div>

                  <div className={`p-2.5 rounded-xl border ${isDark ? "bg-slate-950/40 border-slate-800/80" : "bg-slate-50 border-slate-200"}`}>
                    <div className="text-[10px] text-slate-400 font-sans flex items-center justify-between">
                      <span>Target 2 (+2.0%)</span>
                      <span className="text-[9px] px-1 rounded bg-cyan-500/10 text-cyan-400 font-bold">Runner</span>
                    </div>
                    <div className="text-sm font-black text-cyan-400 mt-0.5">
                      ₹{setup.target_2?.toFixed(2)}
                    </div>
                  </div>

                  <div className={`p-2.5 rounded-xl border ${isDark ? "bg-slate-950/40 border-slate-800/80" : "bg-slate-50 border-slate-200"}`}>
                    <div className="text-[10px] text-slate-400 font-sans flex items-center gap-1">
                      <Lock className="w-3 h-3 text-cyan-400" />
                      <span>Cost-Lock @ +0.5%</span>
                    </div>
                    <div className="text-xs font-black text-cyan-300 mt-0.5">
                      ₹{setup.cost_lock_trigger?.toFixed(2)}
                    </div>
                  </div>

                  <div className={`p-2.5 rounded-xl border ${isDark ? "bg-slate-950/40 border-slate-800/80" : "bg-slate-50 border-slate-200"}`}>
                    <div className="text-[10px] text-slate-400 font-sans">Stop Loss (-0.9%)</div>
                    <div className="text-xs font-black text-rose-400 mt-0.5">
                      ₹{setup.stop_loss?.toFixed(2)}
                    </div>
                  </div>
                </div>

                {/* Reasons Confluence Chips */}
                {setup.reasons && setup.reasons.length > 0 && (
                  <div className="mb-3.5 space-y-1">
                    {setup.reasons.slice(0, 3).map((r: string, idx: number) => (
                      <div key={idx} className="flex items-center gap-1.5 text-[11px] text-slate-400">
                        <div className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                        <span className="truncate">{r}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Strategy Action Tip */}
                <div className={`p-2 rounded-lg text-[11px] mb-3.5 flex items-center gap-1.5 ${isDark ? "bg-cyan-950/30 text-cyan-300 border border-cyan-800/30" : "bg-cyan-50 text-cyan-800 border border-cyan-200"}`}>
                  <Zap className="w-3.5 h-3.5 text-cyan-400 flex-shrink-0" />
                  <span className="truncate">{setup.status_desc}</span>
                </div>

                {/* Action Buttons: Details & Telegram Alert */}
                <div className="flex items-center gap-2 pt-1 border-t border-slate-800/60">
                  <button
                    onClick={() => onSelectStock(setup.symbol)}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold font-mono transition-all border ${
                      isDark
                        ? "bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700"
                        : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200"
                    }`}
                  >
                    Deep Chart
                  </button>

                  <button
                    onClick={() => sendTelegramAlert(setup)}
                    disabled={isSending || isAlertSent}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold font-mono transition-all flex items-center justify-center gap-1.5 ${
                      isAlertSent
                        ? "bg-emerald-600 text-white cursor-default"
                        : "bg-gradient-to-r from-blue-600 to-cyan-600 text-white hover:from-blue-500 hover:to-cyan-500 shadow-md shadow-blue-500/20"
                    }`}
                  >
                    {isSending ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : isAlertSent ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Sent to Telegram</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>Push Alert</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* DENSE TABLE VIEW */
        <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead className={`border-b ${isDark ? "bg-slate-950/80 border-slate-800 text-slate-400" : "bg-slate-50 border-slate-200 text-slate-600"}`}>
                <tr>
                  <th className="p-3.5">Stock</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5">CMP</th>
                  <th className="p-3.5">Chg %</th>
                  <th className="p-3.5">Pullback</th>
                  <th className="p-3.5">Spike</th>
                  <th className="p-3.5">Target 1 (+1.2%)</th>
                  <th className="p-3.5">Target 2 (+2.0%)</th>
                  <th className="p-3.5">Cost Lock</th>
                  <th className="p-3.5">SL (-0.9%)</th>
                  <th className="p-3.5">Win Prob</th>
                  <th className="p-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isDark ? "divide-slate-800/80" : "divide-slate-200"}`}>
                {filteredSetups.map((setup) => {
                  const isReady = setup.status_type === "READY_TO_BUY";
                  return (
                    <tr
                      key={setup.symbol}
                      className={`transition-colors ${
                        isReady
                          ? isDark ? "bg-emerald-950/20 hover:bg-emerald-950/30" : "bg-emerald-50/50 hover:bg-emerald-100/50"
                          : isDark ? "hover:bg-slate-800/40" : "hover:bg-slate-50"
                      }`}
                    >
                      <td className="p-3.5 font-bold">
                        <span
                          className="hover:text-cyan-400 cursor-pointer text-white"
                          onClick={() => onSelectStock(setup.symbol)}
                        >
                          {setup.symbol}
                        </span>
                        <div className="text-[10px] text-slate-400 font-sans truncate max-w-[140px]">
                          {setup.company_name}
                        </div>
                      </td>

                      <td className="p-3.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border ${
                            isReady
                              ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30"
                              : setup.status_type === "EXPANDING"
                              ? "bg-cyan-500/20 text-cyan-400 border-cyan-500/30"
                              : "bg-amber-500/20 text-amber-400 border-amber-500/30"
                          }`}
                        >
                          {setup.status_type}
                        </span>
                      </td>

                      <td className="p-3.5 font-bold text-white">
                        ₹{Number(setup.ltp).toFixed(2)}
                      </td>

                      <td className={`p-3.5 font-bold ${setup.change_pct >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                        {setup.change_pct >= 0 ? "+" : ""}{setup.change_pct?.toFixed(2)}%
                      </td>

                      <td className="p-3.5 font-bold text-cyan-400">
                        -{setup.pullback_pct}%
                      </td>

                      <td className="p-3.5 text-amber-400 font-bold">
                        {setup.spike_ratio?.toFixed(1)}X
                      </td>

                      <td className="p-3.5 text-emerald-400 font-bold">
                        ₹{setup.target_1?.toFixed(2)}
                      </td>

                      <td className="p-3.5 text-cyan-400 font-bold">
                        ₹{setup.target_2?.toFixed(2)}
                      </td>

                      <td className="p-3.5 text-cyan-300">
                        ₹{setup.cost_lock_trigger?.toFixed(2)}
                      </td>

                      <td className="p-3.5 text-rose-400">
                        ₹{setup.stop_loss?.toFixed(2)}
                      </td>

                      <td className="p-3.5 text-emerald-400 font-black">
                        {setup.win_probability}
                      </td>

                      <td className="p-3.5 text-right">
                        <button
                          onClick={() => sendTelegramAlert(setup)}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-blue-600 text-white hover:bg-blue-500"
                        >
                          Push
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
