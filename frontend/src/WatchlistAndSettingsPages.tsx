import React, { useState, useEffect } from "react";
import { Star, Plus, Trash2, ShoppingCart, ArrowUpRight, Settings as SettingsIcon, Bell, Check, ShieldCheck } from "lucide-react";

interface SubPageProps {
  isDark: boolean;
  onTrade: (symbol: string) => void;
  onSelectStock: (symbol: string) => void;
  onWatchlistCountChange?: (count: number) => void;
}

// ----------------------------------------------------------------
// 1. WATCHLIST PAGE
// ----------------------------------------------------------------
export function WatchlistPage({ isDark, onTrade, onSelectStock, onWatchlistCountChange }: SubPageProps) {
  const [favorites, setFavorites] = useState<any[]>([]);
  const [newSymbol, setNewSymbol] = useState("");
  const [loading, setLoading] = useState(true);

  const fetchFavorites = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/stocks/favorites");
      const json = await res.json();
      setFavorites(json.results || []);
      if (onWatchlistCountChange) onWatchlistCountChange(json.count || 0);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFavorites();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const sym = newSymbol.trim().toUpperCase();
    if (!sym) return;

    await fetch("/api/stocks/favorites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ symbol: sym }),
    });
    setNewSymbol("");
    fetchFavorites();
  };

  const handleRemove = async (sym: string) => {
    await fetch(`/api/stocks/favorites/${sym}`, { method: "DELETE" });
    fetchFavorites();
  };

  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className={`text-xl font-bold flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
            <Star className="w-5 h-5 text-amber-400 fill-amber-400" />
            <span>Watchlist &amp; Starred Portfolios</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Your personal tracked universe with instant 1-click paper trading execution and surge alerts
          </p>
        </div>

        <form onSubmit={handleAdd} className="flex items-center gap-2">
          <input
            type="text"
            placeholder="Add SYMBOL (e.g. SBIN)..."
            value={newSymbol}
            onChange={(e) => setNewSymbol(e.target.value)}
            className={`px-3 py-1.5 text-xs rounded-xl border focus:outline-none uppercase font-mono ${
              isDark ? "bg-slate-950 border-slate-800 text-white placeholder-slate-500" : "bg-slate-50 border-slate-200 text-slate-900"
            }`}
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-500 flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </form>
      </div>

      <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className={`text-[11px] font-bold uppercase tracking-wider border-b ${
              isDark ? "bg-slate-950/80 border-slate-800 text-slate-400" : "bg-slate-50 border-slate-200 text-slate-500"
            }`}>
              <tr>
                <th className="py-3 px-4">Symbol</th>
                <th className="py-3 px-4 text-right">LTP (₹)</th>
                <th className="py-3 px-4 text-right">Change (%)</th>
                <th className="py-3 px-4 text-right">Volume</th>
                <th className="py-3 px-4 text-right">Spike Multiplier</th>
                <th className="py-3 px-4 text-center">Trade</th>
                <th className="py-3 px-4 text-center">Remove</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? "divide-slate-800/60" : "divide-slate-100"}`}>
              {loading && favorites.length === 0 ? (
                <tr><td colSpan={7} className="py-8 text-center text-slate-400">Loading Watchlist...</td></tr>
              ) : favorites.length === 0 ? (
                <tr><td colSpan={7} className="py-8 text-center text-slate-400">Your watchlist is currently empty. Add stocks using the input above.</td></tr>
              ) : (
                favorites.map((r) => (
                  <tr key={r.symbol} className={isDark ? "hover:bg-slate-800/40" : "hover:bg-slate-50"}>
                    <td className="py-3 px-4 font-bold font-mono text-blue-400">
                      <button onClick={() => onSelectStock(r.symbol)} className="hover:underline">{r.symbol}</button>
                      <div className="text-[10px] text-slate-400 font-normal">{r.name}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold">₹{r.ltp?.toFixed(2)}</td>
                    <td className={`py-3 px-4 text-right font-mono font-bold ${r.change_pct >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {r.change_pct >= 0 ? "+" : ""}{r.change_pct?.toFixed(2)}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-300">{r.actual_volume?.toLocaleString("en-IN")}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-amber-400">{r.spike_ratio}X</td>
                    <td className="py-3 px-4 text-center">
                      <button
                        onClick={() => onTrade(r.symbol)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20 font-bold flex items-center gap-1 mx-auto"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        <span>Buy</span>
                      </button>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        onClick={() => handleRemove(r.symbol)}
                        className="p-1 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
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

// ----------------------------------------------------------------
// 2. SETTINGS PAGE (NOTIFICATION RULES)
// ----------------------------------------------------------------
export function SettingsPage({ isDark }: { isDark: boolean }) {
  const [rules, setRules] = useState<any[]>([]);
  const [ruleName, setRuleName] = useState("");
  const [metric, setMetric] = useState("VOLUME_SURGE");
  const [operator, setOperator] = useState(">=");
  const [threshold, setThreshold] = useState("5.0");

  const fetchRules = async () => {
    try {
      const res = await fetch("/api/stocks/notify/rules");
      const json = await res.json();
      setRules(json.results || []);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchRules();
  }, []);

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim()) return;

    await fetch("/api/stocks/notify/rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: ruleName,
        metric,
        operator,
        threshold: parseFloat(threshold),
        active: true,
      }),
    });
    setRuleName("");
    fetchRules();
  };

  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className={`text-xl font-bold flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
          <SettingsIcon className="w-5 h-5 text-blue-500" />
          <span>Notification Rules &amp; Triggers</span>
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Configure real-time trigger rules across Volume Surges, LTP changes, New High bursts, and Open Interest
        </p>
      </div>

      {/* Create Rule Form */}
      <div className={`p-5 rounded-2xl border ${cardBg}`}>
        <h3 className={`text-sm font-bold mb-3 flex items-center gap-1.5 ${isDark ? "text-white" : "text-slate-900"}`}>
          <Bell className="w-4 h-4 text-amber-400" />
          <span>Add New Alert Trigger Rule</span>
        </h3>
        <form onSubmit={handleAddRule} className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block text-slate-400 mb-1">Rule Name</label>
            <input
              type="text"
              placeholder="e.g. Extreme Surge"
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              className={`w-full px-3 py-2 rounded-xl border focus:outline-none ${
                isDark ? "bg-slate-950 border-slate-800 text-white" : "bg-slate-50 border-slate-200 text-slate-900"
              }`}
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Metric</label>
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value)}
              className={`w-full px-3 py-2 rounded-xl border focus:outline-none ${
                isDark ? "bg-slate-950 border-slate-800 text-white" : "bg-slate-50 border-slate-200 text-slate-900"
              }`}
            >
              <option value="VOLUME_SURGE">VOLUME_SURGE (Multiplier)</option>
              <option value="PERCENT_CHANGE">PERCENT_CHANGE (%)</option>
              <option value="NEW_HIGH_BURST">NEW_HIGH_BURST (Counts)</option>
              <option value="OI_CHANGE">OI_CHANGE (Contracts %)</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Operator &amp; Value</label>
            <div className="flex gap-1.5">
              <select
                value={operator}
                onChange={(e) => setOperator(e.target.value)}
                className={`w-20 px-2 py-2 rounded-xl border focus:outline-none ${
                  isDark ? "bg-slate-950 border-slate-800 text-white" : "bg-slate-50 border-slate-200 text-slate-900"
                }`}
              >
                <option value=">=">&gt;=</option>
                <option value=">">&gt;</option>
                <option value="<=">&lt;=</option>
                <option value="==">==</option>
              </select>
              <input
                type="number"
                step="0.1"
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl border focus:outline-none font-mono ${
                  isDark ? "bg-slate-950 border-slate-800 text-white" : "bg-slate-50 border-slate-200 text-slate-900"
                }`}
              />
            </div>
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              className="w-full py-2 rounded-xl bg-blue-600 text-white font-bold hover:bg-blue-500 transition-colors"
            >
              Create Rule
            </button>
          </div>
        </form>
      </div>

      {/* Active Rules List */}
      <div className={`p-5 rounded-2xl border ${cardBg}`}>
        <h3 className={`text-sm font-bold mb-3 ${isDark ? "text-white" : "text-slate-900"}`}>Active Rules</h3>
        <div className="space-y-2 text-xs">
          {rules.map((rule) => (
            <div
              key={rule.id}
              className={`p-3 rounded-xl border flex items-center justify-between ${
                isDark ? "bg-slate-950/60 border-slate-800" : "bg-slate-50 border-slate-200"
              }`}
            >
              <div>
                <div className={`font-bold ${isDark ? "text-white" : "text-slate-900"}`}>{rule.name}</div>
                <div className="text-slate-400 font-mono text-[11px] mt-0.5">
                  IF {rule.metric} {rule.operator} {rule.threshold}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span>ACTIVE</span>
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
