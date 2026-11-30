import { useCallback, useEffect, useState } from "react";
import { AlertRec, Row, Status, api } from "./api";
import { beep, browserNotify, useLive } from "./hooks";
import StockAppHeader, { NavView } from "./StockAppHeader";
import BhavcopyPage from "./BhavcopyPage";
import AnnouncementsPage from "./AnnouncementsPage";
import StockAppDashboard from "./StockAppDashboard";
import LiveMarketPage from "./LiveMarketPage";
import VolumeShockersPage from "./VolumeShockersPage";
import ActiveFnoPage from "./ActiveFnoPage";
import TopGainersPage from "./TopGainersPage";
import BlockDealsPage from "./BlockDealsPage";
import LoginPage from "./LoginPage";
import AdminPasswordModal from "./AdminPasswordModal";
import CompanyDetailPage from "./CompanyDetailPage";
import PinPointTraderPage from "./PinPointTraderPage";
import MoneyFlowPage from "./MoneyFlowPage";
import VolumePullbackPage from "./VolumePullbackPage";
import {
  Trend3xPage,
  TopNewHighsPage,
  FlipsScannerPage,
  DeliveryComparisonPage,
  LiveVsPrevPage,
  PreOpenPage,
  OneMonthLowsPage,
} from "./ScannersAndAnalyticsPages";
import { WatchlistPage, SettingsPage } from "./WatchlistAndSettingsPages";
import AskAiAssistant from "./AskAiAssistant";
import { AlertHistory } from "./AlertsPanel";

export default function App() {
  // User Authentication State
  const [user, setUser] = useState<{ username: string; token: string; is_admin: boolean; name?: string; email?: string } | null>(() => {
    const saved = localStorage.getItem("stockapp_auth_user");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (_) {}
    }
    return null;
  });

  // Admin Access Lock for Predictive Intelligence
  const [adminUnlocked, setAdminUnlocked] = useState<boolean>(() => {
    return localStorage.getItem("stockapp_admin_unlocked") === "true";
  });
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [pendingFeature, setPendingFeature] = useState<{ view: NavView; label: string } | null>(null);

  const [view, setView] = useState<NavView>("dashboard");
  const [isDark, setIsDark] = useState<boolean>(() => {
    return localStorage.getItem("app_theme") !== "light";
  });
  const [status, setStatus] = useState<Status | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [alerts, setAlerts] = useState<AlertRec[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [watchlistCount, setWatchlistCount] = useState(5);

  // Sync theme class
  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add("dark");
      localStorage.setItem("app_theme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("app_theme", "light");
    }
  }, [isDark]);

  const toggleTheme = () => setIsDark((prev) => !prev);

  const refresh = useCallback(async () => {
    try {
      const r = await api.stocks();
      setStatus(r.status);
      setRows(r.rows);
      setApiError(null);
      setLoading(false);
    } catch (e) {
      setApiError(String(e));
    }
  }, []);

  const refreshAlerts = useCallback(() => api.alerts().then(setAlerts).catch(() => {}), []);

  const refreshAll = useCallback(() => {
    refresh();
    refreshAlerts();
  }, [refresh, refreshAlerts]);

  // WebSocket live updates
  const onWsMessage = useCallback((msg: any) => {
    if (msg.status) setStatus(msg.status);
    if (msg.new_alert_texts && msg.new_alert_texts.length > 0) {
      refreshAlerts();
    }
  }, [refreshAlerts]);

  useLive(onWsMessage);

  // 1-Second real-time tick listener for live price & metric changes
  useEffect(() => {
    const handleWs = (evt: Event) => {
      const detail = (evt as CustomEvent).detail;
      if (!detail) return;
      if (detail.type === "paper_tick" && detail.quotes) {
        setRows((prev) => {
          let changed = false;
          const next = prev.map((r) => {
            const q = detail.quotes[r.symbol];
            const newLtp = typeof q === "number" ? q : (q && typeof q.ltp === "number" ? q.ltp : null);
            if (newLtp != null && Math.abs(newLtp - (r.ltp || 0)) > 0.001) {
              changed = true;
              const prevClose = r.prev_close || newLtp;
              const chg = newLtp - prevClose;
              const chgPct = prevClose > 0 ? (chg / prevClose) * 100 : r.change_pct;
              return {
                ...r,
                ltp: newLtp,
                price_change: chg,
                change_pct: chgPct,
                price_ok: newLtp >= 100,
              };
            }
            return r;
          });
          return changed ? next : prev;
        });
      } else if (detail.type === "scan" || detail.type === "daily_reset") {
        refreshAll();
      }
    };
    window.addEventListener("nse5x_ws", handleWs);
    return () => window.removeEventListener("nse5x_ws", handleWs);
  }, [refreshAll]);

  useEffect(() => {
    refreshAll();
    const interval = setInterval(refreshAll, 15000);
    return () => clearInterval(interval);
  }, [refreshAll]);

  const handleLogout = () => {
    localStorage.removeItem("stockapp_auth_user");
    setUser(null);
  };

  // Admin access gate for restricted predictive views
  const handleNavigate = (targetView: NavView) => {
    const adminGatedViews: Record<string, string> = {
      "pinpoint": "PinPoint Sure-Shot 90%+ AI Signals (PRO)",
      "money-flow": "Institutional Money Flow & Order Blocks (PRO)",
      "trend-3x": "Trend 3X (Triple-Confluence Momentum)",
      "top-new-highs": "Top New Highs (Rolling Window Bursts)",
      "flips": "Flips Scanner (Red-to-Green & Green-to-Red)",
      "1m-lows": "1-Month Lows (Live Predictions)",
    };

    if (adminGatedViews[targetView] && !adminUnlocked) {
      setPendingFeature({ view: targetView, label: adminGatedViews[targetView] });
      setAdminModalOpen(true);
      return;
    }

    setView(targetView);
  };

  const handleUnlockSuccess = () => {
    setAdminUnlocked(true);
    if (pendingFeature) {
      setView(pendingFeature.view);
      setPendingFeature(null);
    }
  };

  const handleQuickTrade = useCallback(
    (sym: string) => {
      setSelected(sym);
    },
    []
  );

  // If user is not authenticated, render Login Panel
  if (!user) {
    return <LoginPage isDark={isDark} onLoginSuccess={(u) => setUser(u)} />;
  }

  const marketStatusText = status?.market_status === "OPEN" ? "OPEN" : "CLOSED";

  return (
    <div className={`min-h-screen transition-colors duration-200 ${
      isDark ? "bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-900"
    }`}>
      {/* Top Header */}
      <StockAppHeader
        currentView={view}
        onNavigate={handleNavigate}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        marketStatus={marketStatusText}
        watchlistCount={watchlistCount}
        user={user}
        onLogout={handleLogout}
        adminUnlocked={adminUnlocked}
        onPromptAdminUnlock={() => {
          setPendingFeature({ view: "trend-3x", label: "Admin Predictive Scanners" });
          setAdminModalOpen(true);
        }}
      />

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {selected ? (
          <CompanyDetailPage
            symbol={selected}
            isDark={isDark}
            onBack={() => setSelected(null)}
            onSelectStock={(sym) => setSelected(sym)}
          />
        ) : (
          <>
            {view === "dashboard" && (
              <StockAppDashboard
                isDark={isDark}
                onNavigate={handleNavigate}
                status={status}
                stocksCount={rows.length}
                adminUnlocked={adminUnlocked}
                onPromptAdminUnlock={() => {
                  setPendingFeature({ view: "trend-3x", label: "Admin Predictive Scanners" });
                  setAdminModalOpen(true);
                }}
              />
            )}

            {view === "pinpoint" && (
              <PinPointTraderPage
                isDark={isDark}
                onSelectStock={setSelected}
              />
            )}

            {view === "money-flow" && (
              <MoneyFlowPage
                onRefreshAll={refreshAll}
                onSelectStock={setSelected}
              />
            )}

            {view === "volume-pullback" && (
              <VolumePullbackPage
                isDark={isDark}
                onSelectStock={setSelected}
              />
            )}

            {view === "live-market" && (
          <LiveMarketPage
            isDark={isDark}
            onTrade={handleQuickTrade}
            onSelectStock={setSelected}
          />
        )}

        {view === "volume-shockers" && (
          <VolumeShockersPage
            isDark={isDark}
            onTrade={handleQuickTrade}
            onSelectStock={setSelected}
          />
        )}

        {view === "active-fno" && (
          <ActiveFnoPage
            isDark={isDark}
            onTrade={handleQuickTrade}
            onSelectStock={setSelected}
          />
        )}

        {view === "top-gainers" && (
          <TopGainersPage
            isDark={isDark}
            onTrade={handleQuickTrade}
            onSelectStock={setSelected}
          />
        )}

        {view === "block-deals" && (
          <BlockDealsPage
            isDark={isDark}
            onTrade={handleQuickTrade}
            onSelectStock={setSelected}
          />
        )}

        {view === "trend-3x" && (
          <Trend3xPage
            isDark={isDark}
            onTrade={handleQuickTrade}
            onSelectStock={setSelected}
          />
        )}

        {view === "top-new-highs" && (
          <TopNewHighsPage
            isDark={isDark}
            onTrade={handleQuickTrade}
            onSelectStock={setSelected}
          />
        )}

        {view === "flips" && (
          <FlipsScannerPage
            isDark={isDark}
            onTrade={handleQuickTrade}
            onSelectStock={setSelected}
          />
        )}

        {view === "bhavdata" && (
          <BhavcopyPage
            isDark={isDark}
            onTrade={handleQuickTrade}
            onSelectStock={setSelected}
          />
        )}

        {view === "announcements" && (
          <AnnouncementsPage
            isDark={isDark}
            onSelectStock={setSelected}
          />
        )}

        {view === "delivery" && (
          <DeliveryComparisonPage
            isDark={isDark}
            onTrade={handleQuickTrade}
            onSelectStock={setSelected}
          />
        )}

        {view === "live-vs-prev" && (
          <LiveVsPrevPage
            isDark={isDark}
            onTrade={handleQuickTrade}
            onSelectStock={setSelected}
          />
        )}

        {view === "pre-open" && (
          <PreOpenPage
            isDark={isDark}
            onTrade={handleQuickTrade}
            onSelectStock={setSelected}
          />
        )}

        {view === "1m-lows" && (
          <OneMonthLowsPage
            isDark={isDark}
            onTrade={handleQuickTrade}
            onSelectStock={setSelected}
          />
        )}

        {view === "watchlist" && (
          <WatchlistPage
            isDark={isDark}
            onTrade={handleQuickTrade}
            onSelectStock={setSelected}
          />
        )}

        {view === "settings" && <SettingsPage isDark={isDark} />}
          </>
        )}
      </main>

      {/* Floating Ask AI Assistant */}
      <AskAiAssistant isDark={isDark} />

      {/* Admin Password Gate Modal */}
      <AdminPasswordModal
        isDark={isDark}
        featureName={pendingFeature?.label || "Predictive Intelligence"}
        isOpen={adminModalOpen}
        onClose={() => setAdminModalOpen(false)}
        onUnlockSuccess={handleUnlockSuccess}
      />
    </div>
  );
}
