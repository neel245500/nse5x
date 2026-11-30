import React, { useState, useEffect } from "react";
import { TrendingUp, RefreshCw, ShoppingCart, ArrowUpRight, Zap, Layers, Activity, Star } from "lucide-react";

interface SubPageProps {
  isDark: boolean;
  onTrade: (symbol: string) => void;
  onSelectStock: (symbol: string) => void;
}

// ----------------------------------------------------------------
// 1. TREND 3X (BULL/BEAR CONFLUENCE)
// ----------------------------------------------------------------
export function Trend3xPage({ isDark, onTrade, onSelectStock }: SubPageProps) {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/stocks/livestockstraded/trend3x")
      .then((r) => r.json())
      .then((res) => setData(res.results || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";

  return (
    <div className="space-y-4">
      <div>
        <h2 className={`text-xl font-bold flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
          <TrendingUp className="w-5 h-5 text-blue-400" />
          <span>Trend 3X (Triple-Confluence Momentum)</span>
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Confluence rating combining EMA alignment (20/50/200), Supertrend directional momentum, and RSI confirmation
        </p>
      </div>

      <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className={`text-[11px] font-bold uppercase tracking-wider border-b ${
              isDark ? "bg-slate-950/80 border-slate-800 text-slate-400" : "bg-slate-50 border-slate-200 text-slate-500"
            }`}>
              <tr>
                <th className="py-3 px-4">Symbol</th>
                <th className="py-3 px-4 text-center">Trend Rating</th>
                <th className="py-3 px-4 text-center">Confluence Score</th>
                <th className="py-3 px-4 text-right">LTP (₹)</th>
                <th className="py-3 px-4 text-right">Change (%)</th>
                <th className="py-3 px-4 text-right">Spike Multiplier</th>
                <th className="py-3 px-4 text-right">Volume</th>
                <th className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? "divide-slate-800/60" : "divide-slate-100"}`}>
              {loading ? (
                <tr><td colSpan={8} className="py-8 text-center text-slate-400">Loading Trend 3X signals...</td></tr>
              ) : data.length === 0 ? (
                <tr><td colSpan={8} className="py-8 text-center text-slate-400">No 3X trend confluence signals active.</td></tr>
              ) : (
                data.map((r) => (
                  <tr key={r.symbol} className={isDark ? "hover:bg-slate-800/40" : "hover:bg-slate-50"}>
                    <td className="py-3 px-4 font-bold font-mono text-blue-400">
                      <button onClick={() => onSelectStock(r.symbol)} className="hover:underline">{r.symbol}</button>
                      <div className="text-[10px] text-slate-400 font-normal">{r.name}</div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                        r.trend_rating.includes("BULLISH") ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30" : "bg-red-500/20 text-red-400 border border-red-500/30"
                      }`}>
                        {r.trend_rating}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center font-bold font-mono text-amber-400">{r.confluence_score}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold">₹{r.ltp?.toFixed(2)}</td>
                    <td className={`py-3 px-4 text-right font-mono font-bold ${r.change_pct >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {r.change_pct >= 0 ? "+" : ""}{r.change_pct?.toFixed(2)}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-blue-400">{r.spike_ratio}X</td>
                    <td className="py-3 px-4 text-right font-mono text-slate-400">{r.volume?.toLocaleString("en-IN")}</td>
                    <td className="py-3 px-4 text-center">
                      <button onClick={() => onTrade(r.symbol)} className="p-1 rounded-lg bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20">
                        <ShoppingCart className="w-3.5 h-3.5" />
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
// 2. TOP NEW HIGHS (BURSTS)
// ----------------------------------------------------------------
export function TopNewHighsPage({ isDark, onTrade, onSelectStock }: SubPageProps) {
  const [data, setData] = useState<any[]>([]);
  const [windowMin, setWindowMin] = useState(10);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/ai/top-new-highs?window=${windowMin}&profile=aggressive&min_window_nh=1`)
      .then((r) => r.json())
      .then((res) => setData(res.results || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [windowMin]);

  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className={`text-xl font-bold flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
            <Zap className="w-5 h-5 text-emerald-400" />
            <span>Top New Highs (Rolling Window Bursts)</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Real-time burst leaderboard counting tick breakouts pushing to new highs inside rolling micro-windows
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400 font-semibold">Window:</span>
          {[5, 10, 15, 30].map((w) => (
            <button
              key={w}
              onClick={() => setWindowMin(w)}
              className={`px-3 py-1 rounded-xl text-xs font-bold font-mono border ${
                windowMin === w ? "bg-emerald-600 text-white border-emerald-500" : isDark ? "bg-slate-800 text-slate-300 border-slate-700" : "bg-slate-100 text-slate-700 border-slate-200"
              }`}
            >
              {w}m
            </button>
          ))}
        </div>
      </div>

      <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className={`text-[11px] font-bold uppercase tracking-wider border-b ${
              isDark ? "bg-slate-950/80 border-slate-800 text-slate-400" : "bg-slate-50 border-slate-200 text-slate-500"
            }`}>
              <tr>
                <th className="py-3 px-4">Symbol</th>
                <th className="py-3 px-4 text-center">New High Bursts</th>
                <th className="py-3 px-4 text-right">LTP (₹)</th>
                <th className="py-3 px-4 text-right">Change (%)</th>
                <th className="py-3 px-4 text-right">Window Peak</th>
                <th className="py-3 px-4 text-right">Breakout Volume</th>
                <th className="py-3 px-4 text-center">Last High Ticked</th>
                <th className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? "divide-slate-800/60" : "divide-slate-100"}`}>
              {loading ? (
                <tr><td colSpan={8} className="py-8 text-center text-slate-400">Tracking New High bursts...</td></tr>
              ) : data.length === 0 ? (
                <tr><td colSpan={8} className="py-8 text-center text-slate-400">No new high bursts detected in the current window.</td></tr>
              ) : (
                data.map((r) => (
                  <tr key={r.symbol} className={isDark ? "hover:bg-slate-800/40" : "hover:bg-slate-50"}>
                    <td className="py-3 px-4 font-bold font-mono text-blue-400">
                      <button onClick={() => onSelectStock(r.symbol)} className="hover:underline">{r.symbol}</button>
                      <div className="text-[10px] text-slate-400 font-normal">{r.name}</div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-black font-mono bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                        ⚡ {r.nh_burst_count} NH
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold">₹{r.last_price?.toFixed(2)}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-emerald-400">+{r.change_pct?.toFixed(2)}%</td>
                    <td className="py-3 px-4 text-right font-mono text-amber-400 font-semibold">₹{r.window_peak}</td>
                    <td className="py-3 px-4 text-right font-mono text-slate-300">{r.breakout_volume?.toLocaleString("en-IN")}</td>
                    <td className="py-3 px-4 text-center font-mono text-[11px] text-slate-400">{r.last_high_time}</td>
                    <td className="py-3 px-4 text-center">
                      <button onClick={() => onTrade(r.symbol)} className="p-1 rounded-lg bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20">
                        <ShoppingCart className="w-3.5 h-3.5" />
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
// 3. FLIPS SCANNER (RED-TO-GREEN & GREEN-TO-RED)
// ----------------------------------------------------------------
export function FlipsScannerPage({ isDark, onTrade, onSelectStock }: SubPageProps) {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/ai/flips")
      .then((r) => r.json())
      .then((res) => setData(res.results || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";

  return (
    <div className="space-y-4">
      <div>
        <h2 className={`text-xl font-bold flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
          <Activity className="w-5 h-5 text-purple-400" />
          <span>Flips Scanner (Red-to-Green &amp; Green-to-Red Reversals)</span>
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Intraday inflection setups identifying stocks transitioning from red-to-green (bullish flip) or green-to-red
        </p>
      </div>

      <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className={`text-[11px] font-bold uppercase tracking-wider border-b ${
              isDark ? "bg-slate-950/80 border-slate-800 text-slate-400" : "bg-slate-50 border-slate-200 text-slate-500"
            }`}>
              <tr>
                <th className="py-3 px-4">Symbol</th>
                <th className="py-3 px-4 text-center">Flip Direction</th>
                <th className="py-3 px-4 text-right">LTP (₹)</th>
                <th className="py-3 px-4 text-right">Change (%)</th>
                <th className="py-3 px-4 text-right">Spike Ratio</th>
                <th className="py-3 px-4 text-right">Volume</th>
                <th className="py-3 px-4 text-center">Timestamp</th>
                <th className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? "divide-slate-800/60" : "divide-slate-100"}`}>
              {loading ? (
                <tr><td colSpan={8} className="py-8 text-center text-slate-400">Scanning for market flips...</td></tr>
              ) : data.length === 0 ? (
                <tr><td colSpan={8} className="py-8 text-center text-slate-400">No active intraday flips found right now.</td></tr>
              ) : (
                data.map((r) => (
                  <tr key={r.symbol} className={isDark ? "hover:bg-slate-800/40" : "hover:bg-slate-50"}>
                    <td className="py-3 px-4 font-bold font-mono text-blue-400">
                      <button onClick={() => onSelectStock(r.symbol)} className="hover:underline">{r.symbol}</button>
                      <div className="text-[10px] text-slate-400 font-normal">{r.name}</div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                        r.flip_type.includes("BULLISH") ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30" : "bg-red-500/20 text-red-400 border border-red-500/30"
                      }`}>
                        {r.flip_type}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold">₹{r.current_ltp?.toFixed(2)}</td>
                    <td className={`py-3 px-4 text-right font-mono font-bold ${r.change_pct >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {r.change_pct >= 0 ? "+" : ""}{r.change_pct?.toFixed(2)}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-blue-400">{r.spike_ratio}X</td>
                    <td className="py-3 px-4 text-right font-mono text-slate-400">{r.volume?.toLocaleString("en-IN")}</td>
                    <td className="py-3 px-4 text-center font-mono text-[11px] text-slate-400">{r.timestamp}</td>
                    <td className="py-3 px-4 text-center">
                      <button onClick={() => onTrade(r.symbol)} className="p-1 rounded-lg bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20">
                        <ShoppingCart className="w-3.5 h-3.5" />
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
// 4. DELIVERY COMPARISON (DELIVERY+ / INTRADAY)
// ----------------------------------------------------------------
export function DeliveryComparisonPage({ isDark, onTrade, onSelectStock }: SubPageProps) {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/reports/delivery-comparison")
      .then((r) => r.json())
      .then((res) => setData(res.results || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";

  return (
    <div className="space-y-4">
      <div>
        <h2 className={`text-xl font-bold flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
          <Layers className="w-5 h-5 text-emerald-400" />
          <span>Delivery Comparison (Institutional Accumulation)</span>
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Stocks classified by delivery volume accumulation: DELIVERY+ (≥70% delivery) vs INTRADAY (≤30% speculative volume)
        </p>
      </div>

      <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className={`text-[11px] font-bold uppercase tracking-wider border-b ${
              isDark ? "bg-slate-950/80 border-slate-800 text-slate-400" : "bg-slate-50 border-slate-200 text-slate-500"
            }`}>
              <tr>
                <th className="py-3 px-4">Symbol</th>
                <th className="py-3 px-4 text-center">Delivery Classification</th>
                <th className="py-3 px-4 text-right">Delivery %</th>
                <th className="py-3 px-4 text-right">LTP (₹)</th>
                <th className="py-3 px-4 text-right">Change (%)</th>
                <th className="py-3 px-4 text-right">Delivery Qty</th>
                <th className="py-3 px-4 text-right">Total Traded Volume</th>
                <th className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? "divide-slate-800/60" : "divide-slate-100"}`}>
              {loading ? (
                <tr><td colSpan={8} className="py-8 text-center text-slate-400">Loading Delivery metrics...</td></tr>
              ) : data.length === 0 ? (
                <tr><td colSpan={8} className="py-8 text-center text-slate-400">No delivery data available.</td></tr>
              ) : (
                data.map((r) => (
                  <tr key={r.symbol} className={isDark ? "hover:bg-slate-800/40" : "hover:bg-slate-50"}>
                    <td className="py-3 px-4 font-bold font-mono text-blue-400">
                      <button onClick={() => onSelectStock(r.symbol)} className="hover:underline">{r.symbol}</button>
                      <div className="text-[10px] text-slate-400 font-normal">{r.name}</div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        r.badge === "DELIVERY+" ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30" : r.badge === "INTRADAY" ? "bg-amber-500/20 text-amber-400 border border-amber-500/30" : "bg-slate-800 text-slate-400"
                      }`}>
                        {r.badge_label}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-black text-sm text-emerald-400">
                      {r.delivery_pct}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold">₹{r.ltp?.toFixed(2)}</td>
                    <td className={`py-3 px-4 text-right font-mono font-bold ${r.change_pct >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {r.change_pct >= 0 ? "+" : ""}{r.change_pct?.toFixed(2)}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-500 font-semibold">{r.delivery_qty?.toLocaleString("en-IN")}</td>
                    <td className="py-3 px-4 text-right font-mono text-slate-400">{r.traded_volume?.toLocaleString("en-IN")}</td>
                    <td className="py-3 px-4 text-center">
                      <button onClick={() => onTrade(r.symbol)} className="p-1 rounded-lg bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20">
                        <ShoppingCart className="w-3.5 h-3.5" />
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
// 5. LIVE VS PREVIOUS COMPARISON
// ----------------------------------------------------------------
export function LiveVsPrevPage({ isDark, onTrade, onSelectStock }: SubPageProps) {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/reports/live-stocks-comparison")
      .then((r) => r.json())
      .then((res) => setData(res.results || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";

  return (
    <div className="space-y-4">
      <div>
        <h2 className={`text-xl font-bold flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
          <Layers className="w-5 h-5 text-purple-400" />
          <span>Live vs Prev Comparison (Intraday Time-Travel Delta)</span>
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Dual-snapshot comparative delta tracking price change, volume expansion ratio, and day range
        </p>
      </div>

      <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className={`text-[11px] font-bold uppercase tracking-wider border-b ${
              isDark ? "bg-slate-950/80 border-slate-800 text-slate-400" : "bg-slate-50 border-slate-200 text-slate-500"
            }`}>
              <tr>
                <th className="py-3 px-4">Symbol</th>
                <th className="py-3 px-4 text-right">Current LTP (₹)</th>
                <th className="py-3 px-4 text-right">Prev Close (₹)</th>
                <th className="py-3 px-4 text-right">Price Diff (₹)</th>
                <th className="py-3 px-4 text-right">Change (%)</th>
                <th className="py-3 px-4 text-right">Current Vol</th>
                <th className="py-3 px-4 text-right">Prev Vol</th>
                <th className="py-3 px-4 text-center">Vol Ratio</th>
                <th className="py-3 px-4 text-center">Day Range</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? "divide-slate-800/60" : "divide-slate-100"}`}>
              {loading ? (
                <tr><td colSpan={9} className="py-8 text-center text-slate-400">Loading Comparative Snapshots...</td></tr>
              ) : data.length === 0 ? (
                <tr><td colSpan={9} className="py-8 text-center text-slate-400">No snapshot comparison data available.</td></tr>
              ) : (
                data.map((r) => (
                  <tr key={r.symbol} className={isDark ? "hover:bg-slate-800/40" : "hover:bg-slate-50"}>
                    <td className="py-3 px-4 font-bold font-mono text-blue-400">
                      <button onClick={() => onSelectStock(r.symbol)} className="hover:underline">{r.symbol}</button>
                      <div className="text-[10px] text-slate-400 font-normal">{r.name}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold">₹{r.current_ltp?.toFixed(2)}</td>
                    <td className="py-3 px-4 text-right font-mono text-slate-400">₹{r.previous_close?.toFixed(2)}</td>
                    <td className={`py-3 px-4 text-right font-mono font-semibold ${r.price_diff >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {r.price_diff >= 0 ? "+" : ""}{r.price_diff?.toFixed(2)}
                    </td>
                    <td className={`py-3 px-4 text-right font-mono font-bold ${r.change_pct >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {r.change_pct >= 0 ? "+" : ""}{r.change_pct?.toFixed(2)}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-300">{r.current_volume?.toLocaleString("en-IN")}</td>
                    <td className="py-3 px-4 text-right font-mono text-slate-400">{r.previous_volume?.toLocaleString("en-IN")}</td>
                    <td className="py-3 px-4 text-center">
                      <span className="px-2 py-0.5 rounded font-mono font-bold text-[11px] bg-blue-500/10 text-blue-400">
                        {r.volume_ratio}X
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-[11px] text-slate-400">{r.day_range}</td>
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
// 6. PRE-OPEN COMPARISON
// ----------------------------------------------------------------
export function PreOpenPage({ isDark, onTrade, onSelectStock }: SubPageProps) {
  const [data, setData] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/stocks/preopen-comparison")
      .then((r) => r.json())
      .then((res) => {
        setData(res.results || []);
        setSummary(res.summary || null);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className={`text-xl font-bold flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
            <Layers className="w-5 h-5 text-amber-400" />
            <span>Pre-Open Comparison (Indicative Equilibrium Price - IEP)</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            NSE Pre-Market session order book imbalances and equilibrium price determination vs previous close
          </p>
        </div>

        {summary && (
          <div className="flex items-center gap-2 text-xs">
            <span className="px-3 py-1 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold">
              Adv: {summary.advances}
            </span>
            <span className="px-3 py-1 rounded-xl bg-red-500/10 text-red-400 border border-red-500/20 font-bold">
              Dec: {summary.declines}
            </span>
            <span className="px-3 py-1 rounded-xl bg-slate-800 text-slate-300 font-bold">
              Unch: {summary.unchanged}
            </span>
          </div>
        )}
      </div>

      <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className={`text-[11px] font-bold uppercase tracking-wider border-b ${
              isDark ? "bg-slate-950/80 border-slate-800 text-slate-400" : "bg-slate-50 border-slate-200 text-slate-500"
            }`}>
              <tr>
                <th className="py-3 px-4">Symbol</th>
                <th className="py-3 px-4 text-right">IEP Price (₹)</th>
                <th className="py-3 px-4 text-right">Prev Close (₹)</th>
                <th className="py-3 px-4 text-right">Change (₹)</th>
                <th className="py-3 px-4 text-right">Change (%)</th>
                <th className="py-3 px-4 text-right">Final Matched Qty</th>
                <th className="py-3 px-4 text-right">Value (₹Cr)</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? "divide-slate-800/60" : "divide-slate-100"}`}>
              {loading ? (
                <tr><td colSpan={7} className="py-8 text-center text-slate-400">Loading Pre-Open auction data...</td></tr>
              ) : data.length === 0 ? (
                <tr><td colSpan={7} className="py-8 text-center text-slate-400">No pre-open auction data available.</td></tr>
              ) : (
                data.map((r) => (
                  <tr key={r.symbol} className={isDark ? "hover:bg-slate-800/40" : "hover:bg-slate-50"}>
                    <td className="py-3 px-4 font-bold font-mono text-blue-400">
                      <button onClick={() => onSelectStock(r.symbol)} className="hover:underline">{r.symbol}</button>
                      <div className="text-[10px] text-slate-400 font-normal">{r.name}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-amber-400">₹{r.iep_price?.toFixed(2)}</td>
                    <td className="py-3 px-4 text-right font-mono text-slate-400">₹{r.prev_close?.toFixed(2)}</td>
                    <td className={`py-3 px-4 text-right font-mono font-semibold ${r.change >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {r.change >= 0 ? "+" : ""}{r.change?.toFixed(2)}
                    </td>
                    <td className={`py-3 px-4 text-right font-mono font-bold ${r.change_pct >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {r.change_pct >= 0 ? "+" : ""}{r.change_pct?.toFixed(2)}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-300">{r.final_qty?.toLocaleString("en-IN")}</td>
                    <td className="py-3 px-4 text-right font-mono text-amber-500 font-semibold">₹{r.value_cr} Cr</td>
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
// 7. 1M LOWS (LIVE)
// ----------------------------------------------------------------
export function OneMonthLowsPage({ isDark, onTrade, onSelectStock }: SubPageProps) {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/stocks/live-one-month-low")
      .then((r) => r.json())
      .then((res) => setData(res.results || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const cardBg = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm";

  return (
    <div className="space-y-4">
      <div>
        <h2 className={`text-xl font-bold flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
          <Layers className="w-5 h-5 text-amber-400" />
          <span>1-Month Lows (Live Support Testing)</span>
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Equities trading within &lt;4% distance from rolling 30-day low support levels
        </p>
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
                <th className="py-3 px-4 text-right">1-Month Low (₹)</th>
                <th className="py-3 px-4 text-right">Distance (%)</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-right">Volume</th>
                <th className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? "divide-slate-800/60" : "divide-slate-100"}`}>
              {loading ? (
                <tr><td colSpan={7} className="py-8 text-center text-slate-400">Loading 1M Low stocks...</td></tr>
              ) : data.length === 0 ? (
                <tr><td colSpan={7} className="py-8 text-center text-slate-400">No stocks testing 1M lows right now.</td></tr>
              ) : (
                data.map((r) => (
                  <tr key={r.symbol} className={isDark ? "hover:bg-slate-800/40" : "hover:bg-slate-50"}>
                    <td className="py-3 px-4 font-bold font-mono text-blue-400">
                      <button onClick={() => onSelectStock(r.symbol)} className="hover:underline">{r.symbol}</button>
                      <div className="text-[10px] text-slate-400 font-normal">{r.name}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold">₹{r.ltp?.toFixed(2)}</td>
                    <td className="py-3 px-4 text-right font-mono text-slate-400">₹{r.one_month_low?.toFixed(2)}</td>
                    <td className="py-3 px-4 text-right font-mono font-black text-amber-400">+{r.distance_pct}%</td>
                    <td className="py-3 px-4 text-center">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        r.is_testing ? "bg-amber-500/20 text-amber-400 border border-amber-500/30" : "bg-emerald-500/10 text-emerald-400"
                      }`}>
                        {r.bounce_indicator}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-300">{r.volume?.toLocaleString("en-IN")}</td>
                    <td className="py-3 px-4 text-center">
                      <button onClick={() => onTrade(r.symbol)} className="p-1 rounded-lg bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20">
                        <ShoppingCart className="w-3.5 h-3.5" />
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
