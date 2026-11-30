import React, { useState, useRef, useEffect } from "react";
import { 
  BarChart2, 
  TrendingUp, 
  Zap, 
  Layers, 
  Star, 
  Settings as SettingsIcon, 
  Moon, 
  Sun, 
  ChevronDown, 
  Menu, 
  X, 
  ShieldCheck, 
  Activity,
  LogOut,
  User,
  Lock,
  Unlock,
  Bell,
  Calendar,
  FileText,
  Target
} from "lucide-react";

export type NavView = 
  | "dashboard"
  | "pinpoint"
  | "money-flow"
  | "volume-pullback"
  | "live-market"
  | "pre-open"
  | "top-gainers"
  | "volume-shockers"
  | "block-deals"
  | "active-fno"
  | "1m-lows"
  | "trend-3x"
  | "top-new-highs"
  | "flips"
  | "live-vs-prev"
  | "delivery"
  | "bhavdata"
  | "announcements"
  | "watchlist"
  | "settings";

interface Props {
  currentView: NavView;
  onNavigate: (view: NavView) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  marketStatus: string;
  watchlistCount: number;
  user: { username: string; token: string; is_admin: boolean } | null;
  onLogout: () => void;
  adminUnlocked: boolean;
  onPromptAdminUnlock: () => void;
}

export default function StockAppHeader({
  currentView,
  onNavigate,
  isDark,
  onToggleTheme,
  marketStatus,
  watchlistCount,
  user,
  onLogout,
  adminUnlocked,
  onPromptAdminUnlock,
}: Props) {
  const [marketOpen, setMarketOpen] = useState(false);
  const [scannersOpen, setScannersOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const marketRef = useRef<HTMLDivElement>(null);
  const scannersRef = useRef<HTMLDivElement>(null);
  const analyticsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (marketRef.current && !marketRef.current.contains(event.target as Node)) {
        setMarketOpen(false);
      }
      if (scannersRef.current && !scannersRef.current.contains(event.target as Node)) {
        setScannersOpen(false);
      }
      if (analyticsRef.current && !analyticsRef.current.contains(event.target as Node)) {
        setAnalyticsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelect = (view: NavView) => {
    onNavigate(view);
    setMarketOpen(false);
    setScannersOpen(false);
    setAnalyticsOpen(false);
    setMobileMenuOpen(false);
  };

  const navItemClass = (active: boolean) => `
    flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold transition-all duration-150 cursor-pointer
    ${active 
      ? isDark ? "bg-blue-600/20 text-blue-400" : "bg-blue-50 text-blue-600" 
      : isDark ? "text-slate-300 hover:text-white hover:bg-slate-800/60" : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"}
  `;

  const dropdownClass = `
    absolute top-full left-0 mt-1.5 w-60 rounded-xl shadow-xl border py-1.5 z-50
    ${isDark ? "bg-slate-900 border-slate-800 text-slate-200 shadow-black/60" : "bg-white border-slate-200 text-slate-700 shadow-slate-200/80"}
  `;

  const dropdownItemClass = (active: boolean) => `
    w-full text-left px-3.5 py-2 text-xs font-semibold flex items-center justify-between transition-colors
    ${active 
      ? isDark ? "bg-blue-500/20 text-blue-400" : "bg-blue-50 text-blue-600"
      : isDark ? "hover:bg-slate-800 text-slate-300 hover:text-white" : "hover:bg-slate-50 text-slate-700 hover:text-slate-900"}
  `;

  return (
    <header className={`sticky top-0 z-40 border-b transition-colors ${
      isDark ? "bg-slate-950/90 border-slate-800 backdrop-blur-md" : "bg-white/95 border-slate-200 backdrop-blur-md"
    }`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between h-16">
          {/* Left: Brand + Nav */}
          <div className="flex items-center gap-8">
            {/* Logo */}
            <button 
              onClick={() => handleSelect("dashboard")} 
              className="flex items-center gap-2.5 text-left focus:outline-none group"
            >
              <span className="w-8 h-8 rounded-lg flex items-center justify-center font-black text-sm bg-gradient-to-tr from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-500/20 group-hover:scale-105 transition-transform">
                ▸
              </span>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className={`font-bold tracking-tight text-base font-mono ${isDark ? "text-white" : "text-slate-900"}`}>
                    StockApp
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-blue-500/10 text-blue-500 border border-blue-500/20">
                    PRO
                  </span>
                </div>
                <div className={`text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"} leading-tight`}>
                  Market Workbench
                </div>
              </div>
            </button>

            {/* Desktop Navigation */}
            <nav className="hidden lg:flex items-center gap-1">
              <button 
                onClick={() => handleSelect("dashboard")} 
                className={navItemClass(currentView === "dashboard")}
              >
                Dashboard
              </button>

              {/* PRO Feature 1: PinPoint High-Conviction AI Setups */}
              <button
                onClick={() => handleSelect("pinpoint")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-bold transition-all duration-150 cursor-pointer ${
                  currentView === "pinpoint"
                    ? "bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-lg shadow-emerald-500/25"
                    : isDark
                      ? "text-emerald-400 bg-emerald-950/40 border border-emerald-800/40 hover:bg-emerald-900/60"
                      : "text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100"
                }`}
              >
                <Target className="w-3.5 h-3.5" />
                <span>PinPoint Setups</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full font-extrabold uppercase bg-emerald-500 text-black">
                  PRO AI
                </span>
              </button>

              {/* PRO Feature 2: Institutional Money Flow & Order Blocks */}
              <button
                onClick={() => handleSelect("money-flow")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-bold transition-all duration-150 cursor-pointer ${
                  currentView === "money-flow"
                    ? "bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-lg shadow-purple-500/25"
                    : isDark
                      ? "text-purple-400 bg-purple-950/40 border border-purple-800/40 hover:bg-purple-900/60"
                      : "text-purple-700 bg-purple-50 border border-purple-200 hover:bg-purple-100"
                }`}
              >
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                <span>Money Flow</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full font-extrabold uppercase bg-amber-400 text-black">
                  PRO VIP
                </span>
              </button>

              {/* High Win Rate Strategy: Volume Pullback (0.5% Retest + Cost-Lock) */}
              <button
                onClick={() => handleSelect("volume-pullback")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-bold transition-all duration-150 cursor-pointer ${
                  currentView === "volume-pullback"
                    ? "bg-gradient-to-r from-cyan-600 to-blue-600 text-white shadow-lg shadow-cyan-500/25"
                    : isDark
                      ? "text-cyan-400 bg-cyan-950/40 border border-cyan-800/40 hover:bg-cyan-900/60"
                      : "text-cyan-700 bg-cyan-50 border border-cyan-200 hover:bg-cyan-100"
                }`}
              >
                <Target className="w-3.5 h-3.5 text-cyan-400" />
                <span>Volume Pullback</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full font-extrabold uppercase bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950">
                  80% EDGE
                </span>
              </button>

              {/* Market Dropdown */}
              <div className="relative" ref={marketRef}>
                <button 
                  onClick={() => setMarketOpen(!marketOpen)} 
                  className={navItemClass(["live-market", "top-gainers", "volume-shockers", "block-deals", "active-fno", "1m-lows"].includes(currentView))}
                >
                  <BarChart2 className="w-3.5 h-3.5" />
                  <span>Market</span>
                  <ChevronDown className={`w-3 h-3 transition-transform ${marketOpen ? "rotate-180" : ""}`} />
                </button>
                {marketOpen && (
                  <div className={dropdownClass}>
                    <button onClick={() => handleSelect("live-market")} className={dropdownItemClass(currentView === "live-market")}>
                      <span>Live Market (NSE)</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-500 font-bold">Live</span>
                    </button>
                    <button onClick={() => handleSelect("top-gainers")} className={dropdownItemClass(currentView === "top-gainers")}>
                      <span>Top Gainers</span>
                      <span className="text-[10px] text-emerald-500 font-bold">▲ Hot</span>
                    </button>
                    <button onClick={() => handleSelect("volume-shockers")} className={dropdownItemClass(currentView === "volume-shockers")}>
                      <span>Volume Shockers</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-500 font-mono">5X+</span>
                    </button>
                    <button onClick={() => handleSelect("block-deals")} className={dropdownItemClass(currentView === "block-deals")}>
                      <span>Block Deals</span>
                      <span className="text-[10px] text-amber-500 font-mono">₹Cr</span>
                    </button>
                    <button onClick={() => handleSelect("active-fno")} className={dropdownItemClass(currentView === "active-fno")}>
                      <span>Active F&O (15 Col)</span>
                      <span className="text-[10px] px-1 py-0.5 rounded bg-purple-500/10 text-purple-400 font-bold">OI</span>
                    </button>
                    <button onClick={() => handleSelect("1m-lows")} className={dropdownItemClass(currentView === "1m-lows")}>
                      <span>1M Lows (Support Test)</span>
                      <span className="text-[10px] px-1 py-0.5 rounded bg-amber-500/20 text-amber-400 font-mono">
                        {adminUnlocked ? "🔓" : "🔒"}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {/* Scanners Dropdown */}
              <div className="relative" ref={scannersRef}>
                <button 
                  onClick={() => setScannersOpen(!scannersOpen)} 
                  className={navItemClass(["trend-3x", "top-new-highs", "flips", "announcements"].includes(currentView))}
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Scanners</span>
                  <ChevronDown className={`w-3 h-3 transition-transform ${scannersOpen ? "rotate-180" : ""}`} />
                </button>
                {scannersOpen && (
                  <div className={dropdownClass}>
                    <button onClick={() => handleSelect("trend-3x")} className={dropdownItemClass(currentView === "trend-3x")}>
                      <span>Trend 3X (Bull/Bear)</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-400 font-bold">
                        {adminUnlocked ? "3X" : "🔒 Pass"}
                      </span>
                    </button>
                    <button onClick={() => handleSelect("top-new-highs")} className={dropdownItemClass(currentView === "top-new-highs")}>
                      <span>Top New Highs (Bursts)</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-bold">
                        {adminUnlocked ? "NH" : "🔒 Pass"}
                      </span>
                    </button>
                    <button onClick={() => handleSelect("flips")} className={dropdownItemClass(currentView === "flips")}>
                      <span>Flips Scanner (Red/Green)</span>
                      <span className="text-[10px] text-purple-400 font-bold">
                        {adminUnlocked ? "⚡" : "🔒 Pass"}
                      </span>
                    </button>
                    <button onClick={() => handleSelect("announcements")} className={dropdownItemClass(currentView === "announcements")}>
                      <span>Corporate Announcements</span>
                      <span className="text-[10px] text-amber-400 font-bold">PDF</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Analytics Dropdown */}
              <div className="relative" ref={analyticsRef}>
                <button 
                  onClick={() => setAnalyticsOpen(!analyticsOpen)} 
                  className={navItemClass(["bhavdata", "delivery", "live-vs-prev", "pre-open"].includes(currentView))}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Reports</span>
                  <ChevronDown className={`w-3 h-3 transition-transform ${analyticsOpen ? "rotate-180" : ""}`} />
                </button>
                {analyticsOpen && (
                  <div className={dropdownClass}>
                    <button onClick={() => handleSelect("bhavdata")} className={dropdownItemClass(currentView === "bhavdata")}>
                      <span>Full Bhavcopy (Bhavdata)</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 font-bold">Fast EOD</span>
                    </button>
                    <button onClick={() => handleSelect("delivery")} className={dropdownItemClass(currentView === "delivery")}>
                      <span>Delivery Comparison</span>
                      <span className="text-[10px] px-1 py-0.5 rounded bg-emerald-500/10 text-emerald-400">70%+</span>
                    </button>
                    <button onClick={() => handleSelect("live-vs-prev")} className={dropdownItemClass(currentView === "live-vs-prev")}>
                      <span>Live vs Prev Comparison</span>
                    </button>
                    <button onClick={() => handleSelect("pre-open")} className={dropdownItemClass(currentView === "pre-open")}>
                      <span>Pre-Open IEP vs Prev</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Watchlist */}
              <button 
                onClick={() => handleSelect("watchlist")} 
                className={navItemClass(currentView === "watchlist")}
              >
                <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400/20" />
                <span>Watchlist</span>
                {watchlistCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-500">
                    {watchlistCount}
                  </span>
                )}
              </button>
            </nav>
          </div>

          {/* Right: Controls & User Profile */}
          <div className="flex items-center gap-2">
            {/* Market Status Pill */}
            <div className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
              marketStatus === "OPEN"
                ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                : "bg-amber-500/10 text-amber-500 border-amber-500/20"
            }`}>
              <span className={`w-2 h-2 rounded-full ${marketStatus === "OPEN" ? "bg-emerald-500 animate-pulse" : "bg-amber-500"}`} />
              <span className="font-mono text-[11px]">{marketStatus === "OPEN" ? "NSE OPEN" : "MARKET CLOSED"}</span>
            </div>

            {/* Admin Lock / Unlock Pill */}
            <button
              onClick={onPromptAdminUnlock}
              title={adminUnlocked ? "Admin Features Unlocked" : "Click to unlock premium scanners with Admin Password"}
              className={`hidden md:flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold font-mono border transition-all ${
                adminUnlocked 
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/20" 
                  : "bg-amber-500/10 text-amber-400 border-amber-500/30 hover:bg-amber-500/20"
              }`}
            >
              {adminUnlocked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
              <span>{adminUnlocked ? "Admin Active" : "Admin Lock"}</span>
            </button>

            {/* User Account / Logout */}
            {user && (
              <div className="hidden sm:flex items-center gap-1.5 pl-2 border-l border-slate-800">
                <div className={`px-2.5 py-1 rounded-xl border flex items-center gap-1.5 text-xs font-mono font-bold ${
                  isDark ? "bg-slate-900 border-slate-800 text-slate-300" : "bg-slate-100 border-slate-200 text-slate-700"
                }`}>
                  <User className="w-3.5 h-3.5 text-blue-400" />
                  <span>{user.username}</span>
                </div>
                <button
                  onClick={onLogout}
                  title="Sign Out"
                  className="p-1.5 rounded-xl border border-red-500/20 bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-all"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Settings */}
            <button 
              onClick={() => handleSelect("settings")} 
              className={`p-2 rounded-xl border transition-all ${
                currentView === "settings"
                  ? "bg-blue-600/20 text-blue-400 border-blue-500/30"
                  : isDark ? "bg-slate-900 border-slate-800 text-slate-400 hover:text-white" : "bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900"
              }`}
              title="Notification Rules & Settings"
            >
              <SettingsIcon className="w-4 h-4" />
            </button>

            {/* Dark / Light Toggle */}
            <button
              onClick={onToggleTheme}
              className={`p-2 rounded-xl border transition-all ${
                isDark 
                  ? "bg-slate-900 border-slate-800 text-amber-400 hover:bg-slate-800" 
                  : "bg-slate-100 border-slate-200 text-blue-600 hover:bg-slate-200"
              }`}
              title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Mobile Menu Button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 rounded-xl border border-slate-800 text-slate-400 hover:text-white"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className={`lg:hidden border-t px-4 py-3 space-y-1 ${
          isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200"
        }`}>
          <div className="grid grid-cols-2 gap-2 text-xs font-semibold pb-2 border-b border-slate-800">
            <button onClick={() => handleSelect("dashboard")} className="p-2 rounded text-left bg-slate-800/40 text-blue-400">Dashboard</button>
            <button onClick={() => handleSelect("volume-pullback")} className="p-2 rounded text-left bg-cyan-500/20 text-cyan-400 font-bold border border-cyan-500/30">🎯 Volume Pullback (80%)</button>
            <button onClick={() => handleSelect("pinpoint")} className="p-2 rounded text-left bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/30">🎯 PinPoint AI (PRO)</button>
            <button onClick={() => handleSelect("money-flow")} className="p-2 rounded text-left bg-purple-500/20 text-purple-400 font-bold border border-purple-500/30">💎 Money Flow (PRO)</button>
            <button onClick={() => handleSelect("live-market")} className="p-2 rounded text-left hover:bg-slate-800">Live Market</button>
            <button onClick={() => handleSelect("top-gainers")} className="p-2 rounded text-left hover:bg-slate-800">Top Gainers</button>
            <button onClick={() => handleSelect("volume-shockers")} className="p-2 rounded text-left hover:bg-slate-800">Volume Shockers</button>
            <button onClick={() => handleSelect("block-deals")} className="p-2 rounded text-left hover:bg-slate-800">Block Deals</button>
            <button onClick={() => handleSelect("active-fno")} className="p-2 rounded text-left hover:bg-slate-800">Active F&O</button>
            <button onClick={() => handleSelect("trend-3x")} className="p-2 rounded text-left hover:bg-slate-800">Trend 3X 🔒</button>
            <button onClick={() => handleSelect("top-new-highs")} className="p-2 rounded text-left hover:bg-slate-800">Top New Highs 🔒</button>
            <button onClick={() => handleSelect("flips")} className="p-2 rounded text-left hover:bg-slate-800">Flips 🔒</button>
            <button onClick={() => handleSelect("1m-lows")} className="p-2 rounded text-left hover:bg-slate-800">1M Lows 🔒</button>
            <button onClick={() => handleSelect("bhavdata")} className="p-2 rounded text-left hover:bg-slate-800 text-blue-400">Full Bhavcopy</button>
            <button onClick={() => handleSelect("announcements")} className="p-2 rounded text-left hover:bg-slate-800 text-amber-400">Announcements</button>
            <button onClick={() => handleSelect("delivery")} className="p-2 rounded text-left hover:bg-slate-800">Delivery</button>
            <button onClick={() => handleSelect("watchlist")} className="p-2 rounded text-left hover:bg-slate-800">Watchlist ({watchlistCount})</button>
          </div>
          {user && (
            <div className="pt-2 flex items-center justify-between text-xs">
              <span className="font-mono text-slate-400">User: {user.username}</span>
              <button onClick={onLogout} className="text-red-400 font-bold flex items-center gap-1">
                <LogOut className="w-3.5 h-3.5" /> Logout
              </button>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
