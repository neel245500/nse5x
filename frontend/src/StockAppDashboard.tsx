import React from "react";
import { 
  BarChart2, 
  TrendingUp, 
  Zap, 
  Layers, 
  ArrowUpRight, 
  Clock, 
  AlertTriangle, 
  Flame, 
  ShieldCheck, 
  Star,
  Activity,
  FileText,
  Lock,
  Unlock,
  Bell
} from "lucide-react";
import { NavView } from "./StockAppHeader";

interface Props {
  isDark: boolean;
  onNavigate: (view: NavView) => void;
  status: any;
  stocksCount: number;
  adminUnlocked: boolean;
  onPromptAdminUnlock: () => void;
}

export default function StockAppDashboard({
  isDark,
  onNavigate,
  status,
  stocksCount,
  adminUnlocked,
  onPromptAdminUnlock,
}: Props) {
  const cardBg = isDark 
    ? "bg-slate-900/80 border-slate-800/80 hover:border-slate-700" 
    : "bg-white border-slate-200/80 hover:border-slate-300 shadow-sm";

  return (
    <div className="space-y-6">
      {/* Top Banner / Hero */}
      <div className={`rounded-2xl p-6 border relative overflow-hidden ${
        isDark 
          ? "bg-gradient-to-r from-blue-950/40 via-slate-900 to-indigo-950/30 border-blue-900/30" 
          : "bg-gradient-to-r from-blue-50 via-indigo-50 to-white border-blue-100 shadow-sm"
      }`}>
        <div className="max-w-3xl">
          <div className="flex items-center gap-2 mb-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-blue-500">
              StockApp Workbench Active
            </span>
          </div>
          <h1 className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${isDark ? "text-white" : "text-slate-900"}`}>
            Professional NSE Market Intelligence &amp; Scanners
          </h1>
          <p className={`mt-2 text-sm leading-relaxed ${isDark ? "text-slate-300" : "text-slate-600"}`}>
            Live NSE market tracking, 5X volume shockers, active F&amp;O OI build-up matrix, institutional block deals, 
            official exchange Bhavcopy, and corporate filings all synchronized in one professional workspace.
          </p>
        </div>

        {/* 4 Fast Action Launchers */}
        <div className="mt-5 pt-4 border-t border-slate-800/40 grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
          <button
            onClick={() => onNavigate("volume-shockers")}
            className={`p-2.5 rounded-xl border text-left transition-all group flex items-center justify-between ${
              isDark ? "bg-slate-900/90 border-slate-800 hover:bg-slate-800" : "bg-white border-slate-200 hover:bg-slate-50"
            }`}
          >
            <div>
              <div className="text-[11px] font-semibold text-blue-500 flex items-center gap-1">
                <Flame className="w-3 h-3" />
                <span>Volume Shockers</span>
              </div>
              <div className={`text-xs font-bold mt-0.5 ${isDark ? "text-white" : "text-slate-900"}`}>5X+ Surges</div>
            </div>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
          </button>

          <button
            onClick={() => onNavigate("active-fno")}
            className={`p-2.5 rounded-xl border text-left transition-all group flex items-center justify-between ${
              isDark ? "bg-slate-900/90 border-slate-800 hover:bg-slate-800" : "bg-white border-slate-200 hover:bg-slate-50"
            }`}
          >
            <div>
              <div className="text-[11px] font-semibold text-purple-400 flex items-center gap-1">
                <Activity className="w-3 h-3" />
                <span>Active F&amp;O</span>
              </div>
              <div className={`text-xs font-bold mt-0.5 ${isDark ? "text-white" : "text-slate-900"}`}>15-Col Matrix</div>
            </div>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-purple-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
          </button>

          <button
            onClick={() => onNavigate("block-deals")}
            className={`p-2.5 rounded-xl border text-left transition-all group flex items-center justify-between ${
              isDark ? "bg-slate-900/90 border-slate-800 hover:bg-slate-800" : "bg-white border-slate-200 hover:bg-slate-50"
            }`}
          >
            <div>
              <div className="text-[11px] font-semibold text-amber-500 flex items-center gap-1">
                <Zap className="w-3 h-3" />
                <span>Block Deals</span>
              </div>
              <div className={`text-xs font-bold mt-0.5 ${isDark ? "text-white" : "text-slate-900"}`}>Inst. Flows</div>
            </div>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-amber-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
          </button>

          <button
            onClick={() => onNavigate("bhavdata")}
            className={`p-2.5 rounded-xl border text-left transition-all group flex items-center justify-between ${
              isDark ? "bg-slate-900/90 border-slate-800 hover:bg-slate-800" : "bg-white border-slate-200 hover:bg-slate-50"
            }`}
          >
            <div>
              <div className="text-[11px] font-semibold text-emerald-500 flex items-center gap-1">
                <FileText className="w-3 h-3" />
                <span>Full Bhavcopy</span>
              </div>
              <div className={`text-xs font-bold mt-0.5 ${isDark ? "text-white" : "text-slate-900"}`}>
                Fast EOD
              </div>
            </div>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-500 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
          </button>
        </div>
      </div>

      {/* 4 Category Workspace Panels */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Panel 1: Market Watch */}
        <div className={`p-5 rounded-2xl border transition-all ${cardBg}`}>
          <div className="flex items-center gap-2 mb-3">
            <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-blue-500 flex items-center justify-center font-bold">
              <BarChart2 className="w-4 h-4" />
            </div>
            <h3 className={`font-bold text-sm ${isDark ? "text-white" : "text-slate-900"}`}>Market Watch</h3>
          </div>
          <div className="space-y-1.5 text-xs">
            <button onClick={() => onNavigate("live-market")} className="w-full text-left p-2 rounded-lg hover:bg-blue-500/10 hover:text-blue-500 transition-colors flex justify-between">
              <span>Live Market (NSE)</span>
              <span className="font-mono text-slate-400">{stocksCount} stocks</span>
            </button>
            <button onClick={() => onNavigate("top-gainers")} className="w-full text-left p-2 rounded-lg hover:bg-blue-500/10 hover:text-blue-500 transition-colors flex justify-between">
              <span>Top Gainers</span>
              <span className="text-emerald-500 font-bold">▲ Hot</span>
            </button>
            <button onClick={() => onNavigate("volume-shockers")} className="w-full text-left p-2 rounded-lg hover:bg-blue-500/10 hover:text-blue-500 transition-colors flex justify-between">
              <span>Volume Shockers</span>
              <span className="text-blue-400 font-mono">5X+</span>
            </button>
            <button onClick={() => onNavigate("block-deals")} className="w-full text-left p-2 rounded-lg hover:bg-blue-500/10 hover:text-blue-500 transition-colors flex justify-between">
              <span>Block Deals (Live)</span>
              <span className="text-amber-500 font-mono">₹Cr</span>
            </button>
            <button onClick={() => onNavigate("active-fno")} className="w-full text-left p-2 rounded-lg hover:bg-blue-500/10 hover:text-blue-500 transition-colors flex justify-between">
              <span>Active F&amp;O Stocks</span>
              <span className="text-purple-400 font-mono">OI Buildup</span>
            </button>
          </div>
        </div>

        {/* Panel 2: Predictive Scanners (Admin Gated) */}
        <div className={`p-5 rounded-2xl border transition-all ${cardBg}`}>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center font-bold">
                <TrendingUp className="w-4 h-4" />
              </div>
              <h3 className={`font-bold text-sm ${isDark ? "text-white" : "text-slate-900"}`}>Scanners</h3>
            </div>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold ${
              adminUnlocked ? "bg-emerald-500/20 text-emerald-400" : "bg-amber-500/20 text-amber-400"
            }`}>
              {adminUnlocked ? "🔓 UNLOCKED" : "🔒 PROTECTED"}
            </span>
          </div>
          <div className="space-y-1.5 text-xs">
            <button onClick={() => onNavigate("trend-3x")} className="w-full text-left p-2 rounded-lg hover:bg-emerald-500/10 hover:text-emerald-500 transition-colors flex justify-between">
              <span>Trend 3X (Bull/Bear)</span>
              <span className="text-blue-400 font-bold">{adminUnlocked ? "3X Confluence" : "🔒 Admin"}</span>
            </button>
            <button onClick={() => onNavigate("top-new-highs")} className="w-full text-left p-2 rounded-lg hover:bg-emerald-500/10 hover:text-emerald-500 transition-colors flex justify-between">
              <span>Top New Highs</span>
              <span className="text-emerald-400 font-mono">{adminUnlocked ? "NH Bursts" : "🔒 Admin"}</span>
            </button>
            <button onClick={() => onNavigate("flips")} className="w-full text-left p-2 rounded-lg hover:bg-emerald-500/10 hover:text-emerald-500 transition-colors flex justify-between">
              <span>Flips Scanner</span>
              <span className="text-purple-400 font-mono">{adminUnlocked ? "Red➔Green" : "🔒 Admin"}</span>
            </button>
            <button onClick={() => onNavigate("announcements")} className="w-full text-left p-2 rounded-lg hover:bg-emerald-500/10 hover:text-emerald-500 transition-colors flex justify-between">
              <span>Corporate Announcements</span>
              <span className="text-amber-400 font-bold">PDF Filings</span>
            </button>
          </div>
        </div>

        {/* Panel 3: Reports & Comparison */}
        <div className={`p-5 rounded-2xl border transition-all ${cardBg}`}>
          <div className="flex items-center gap-2 mb-3">
            <div className="w-7 h-7 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center font-bold">
              <Layers className="w-4 h-4" />
            </div>
            <h3 className={`font-bold text-sm ${isDark ? "text-white" : "text-slate-900"}`}>Reports</h3>
          </div>
          <div className="space-y-1.5 text-xs">
            <button onClick={() => onNavigate("bhavdata")} className="w-full text-left p-2 rounded-lg hover:bg-purple-500/10 hover:text-purple-400 transition-colors flex justify-between">
              <span>Full Bhavcopy (Bhavdata)</span>
              <span className="text-blue-400 font-mono font-bold">Fast EOD</span>
            </button>
            <button onClick={() => onNavigate("delivery")} className="w-full text-left p-2 rounded-lg hover:bg-purple-500/10 hover:text-purple-400 transition-colors flex justify-between">
              <span>Delivery Comparison</span>
              <span className="text-emerald-400 font-mono">70%+ Accum</span>
            </button>
            <button onClick={() => onNavigate("live-vs-prev")} className="w-full text-left p-2 rounded-lg hover:bg-purple-500/10 hover:text-purple-400 transition-colors flex justify-between">
              <span>Live vs Prev Comparison</span>
              <span className="text-slate-400 font-mono">Time-Travel</span>
            </button>
            <button onClick={() => onNavigate("pre-open")} className="w-full text-left p-2 rounded-lg hover:bg-purple-500/10 hover:text-purple-400 transition-colors flex justify-between">
              <span>Pre-Open IEP vs Prev</span>
              <span className="text-slate-400 font-mono">09:08 AM</span>
            </button>
            <button onClick={() => onNavigate("1m-lows")} className="w-full text-left p-2 rounded-lg hover:bg-purple-500/10 hover:text-purple-400 transition-colors flex justify-between">
              <span>1M Lows (Support Test)</span>
              <span className="text-amber-400 font-mono">{adminUnlocked ? "Rebound" : "🔒 Admin"}</span>
            </button>
          </div>
        </div>

        {/* Panel 4: Administration & Access */}
        <div className={`p-5 rounded-2xl border transition-all ${cardBg}`}>
          <div className="flex items-center gap-2 mb-3">
            <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-500 flex items-center justify-center font-bold">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <h3 className={`font-bold text-sm ${isDark ? "text-white" : "text-slate-900"}`}>Access &amp; Watchlist</h3>
          </div>
          <div className="space-y-1.5 text-xs">
            <button onClick={onPromptAdminUnlock} className="w-full text-left p-2 rounded-lg hover:bg-amber-500/10 hover:text-amber-500 transition-colors flex justify-between">
              <span>Admin Predictive Pass</span>
              <span className="font-mono font-bold text-amber-400">{adminUnlocked ? "🔓 Verified" : "🔒 Enter Pass"}</span>
            </button>
            <button onClick={() => onNavigate("watchlist")} className="w-full text-left p-2 rounded-lg hover:bg-amber-500/10 hover:text-amber-500 transition-colors flex justify-between">
              <span>Watchlist / Favorites</span>
              <span className="text-amber-400 font-bold">Starred</span>
            </button>
            <button onClick={() => onNavigate("settings")} className="w-full text-left p-2 rounded-lg hover:bg-amber-500/10 hover:text-amber-500 transition-colors flex justify-between">
              <span>Notification Rules</span>
              <span className="text-slate-400">Web Push</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
