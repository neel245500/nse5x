import { useEffect, useMemo, useState } from "react";
import { Detail, api, fmtNum, fmtPct, fmtTime, fmtX } from "./api";
import LineChart from "./LineChart";

const Stat = ({ k, v, cls = "" }: { k: string; v: string; cls?: string }) => (
  <div className="bg-panel border border-line rounded px-3 py-2">
    <div className="text-muted text-[11px]">{k}</div>
    <div className={`font-mono text-sm ${cls}`}>{v}</div>
  </div>
);
const Cond = ({ ok, label }: { ok: boolean; label: string }) => (
  <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${ok ? "bg-up/20 text-up" : "bg-down/20 text-down"}`}>{ok ? "✓" : "✗"} {label}</span>
);

export default function StockDetail({ symbol, tick, mode, onClose }: { symbol: string; tick: number; mode: string; onClose: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api.detail(symbol).then((x) => { if (live) { setD(x); setErr(null); } }).catch((e) => live && setErr(String(e)));
    return () => { live = false; };
  }, [symbol, tick]);

  const lines = useMemo(() => {
    if (!d) return null;
    const h = d.history;
    return {
      price: [{ name: "LTP", color: "#4f8cff", data: h.map((x) => ({ t: x.scan_time, v: x.ltp })) }],
      vol: [
        { name: "Actual", color: "#26a69a", data: h.map((x) => ({ t: x.scan_time, v: x.actual_volume })) },
        { name: "Expected", color: "#8b98a9", dashed: true, data: h.map((x) => ({ t: x.scan_time, v: x.expected_cum })) },
      ],
      ratio: [{ name: "Spike ratio", color: "#f5a524", data: h.map((x) => ({ t: x.scan_time, v: x.spike_ratio })) }],
    };
  }, [d]);

  const r = d?.row;
  const fm = d?.five_min;
  return (
    <div className="fixed inset-0 z-20 flex justify-end bg-black/50" onClick={onClose}>
      <div className="w-full max-w-3xl h-full overflow-y-auto bg-bg border-l border-line p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between mb-3">
          <div>
            <div className="text-xl font-bold">{symbol}</div>
            <div className="text-muted">{r?.name ?? "…"}</div>
          </div>
          <button className="border border-line rounded px-3 py-1 hover:bg-line" onClick={onClose}>Close ✕</button>
        </div>
        {mode === "DEMO" && <div className="bg-warn text-black text-center text-[11px] font-bold py-0.5 mb-3">DEMO — SYNTHETIC DATA</div>}
        {err && <div className="text-down mb-3">Failed to load details: {err}</div>}
        {!d && !err && <div className="text-muted">Loading…</div>}
        {d && r && lines && (
          <>
            {/* Prominent Action / Exit Signal Banner */}
            {r.action_signal && r.action_signal !== "-" && (
              <div className={`p-3 rounded-lg mb-3 border flex flex-col gap-1 shadow-md ${
                r.should_exit || r.action_color === "danger"
                  ? "bg-rose-950/90 border-rose-500/80 text-rose-200 shadow-rose-950/50 animate-pulse"
                  : r.action_color === "warning"
                  ? "bg-amber-950/90 border-amber-500/80 text-amber-200"
                  : r.action_color === "profit"
                  ? "bg-emerald-950/90 border-emerald-500/80 text-emerald-200"
                  : r.action_color === "ride"
                  ? "bg-cyan-950/90 border-cyan-500/80 text-cyan-200"
                  : "bg-emerald-950/80 border-emerald-500/60 text-emerald-200"
              }`}>
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase font-extrabold tracking-wider opacity-80">
                    {r.should_exit ? "🚨 ACTION REQUIRED: EXIT ADVICE" : "🚀 ACTIVE SIGNAL & STRATEGY"}
                  </span>
                  {r.pnl_pct != null && (
                    <span className={`text-xs font-bold px-2 py-0.5 rounded ${r.pnl_pct >= 0 ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"}`}>
                      Trade P&L: {r.pnl_pct > 0 ? "+" : ""}{r.pnl_pct}%
                    </span>
                  )}
                </div>
                <div className="text-sm sm:text-base font-bold">
                  {r.action_signal}
                </div>
              </div>
            )}

            {/* 90-Second Scan & Compare Card */}
            <div className="bg-panel/90 border border-line rounded-lg p-3 mb-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  <span>⏱️</span> 90-Second Interval Comparison (Last 90s vs Expected)
                </span>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                  r.vol_trend?.includes("EXPANDING")
                    ? "bg-emerald-950/80 border-emerald-500/40 text-emerald-300"
                    : r.vol_trend?.includes("DRYING") || r.vol_trend?.includes("SLOWING")
                    ? "bg-amber-950/80 border-amber-500/40 text-amber-300"
                    : "bg-slate-800 border-slate-700 text-slate-300"
                }`}>
                  Trend: {r.vol_trend ?? "STABLE ➡️"}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <Stat k="90s Vol Added" v={r.vol_90s != null ? `+${fmtNum(r.vol_90s)}` : "—"} cls="text-slate-100 font-bold" />
                <Stat k="90s Expected Vol" v={r.expected_90s != null ? fmtNum(r.expected_90s) : "—"} />
                <Stat k="90s Spike Multiple" v={r.spike_90s != null ? `${r.spike_90s}X` : "—"} cls="text-accent font-bold" />
                <Stat k="90s Price Change" v={r.price_change_90s != null ? `${r.price_change_90s > 0 ? "+" : ""}₹${r.price_change_90s} (${r.price_change_90s_pct}%)` : "—"} cls={(r.price_change_90s ?? 0) >= 0 ? "text-up" : "text-down"} />
              </div>
            </div>

            {/* Profit Targets & Trailing Stop Loss Card */}
            <div className="bg-panel/90 border border-line rounded-lg p-3 mb-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  <span>🎯</span> Profit Targets & Stop Loss (SL)
                </span>
                <span className="text-[11px] font-mono text-muted">
                  Status: <b className="text-slate-200">{r.target_status ?? "Active"}</b>
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                <Stat k="Entry Price" v={r.entry_price != null ? `₹${fmtNum(r.entry_price, 2)}` : "—"} cls="text-slate-200" />
                <Stat k="Stop Loss (SL)" v={r.stop_loss != null ? `₹${fmtNum(r.stop_loss, 2)}` : "—"} cls="text-rose-400 font-bold" />
                <Stat k="Target 1 (+1.5%)" v={r.target_1 != null ? `₹${fmtNum(r.target_1, 2)}` : "—"} cls="text-emerald-400 font-semibold" />
                <Stat k="Target 2 (+3.0%)" v={r.target_2 != null ? `₹${fmtNum(r.target_2, 2)}` : "—"} cls="text-emerald-300 font-semibold" />
                <Stat k="Target 3 (+5.0%)" v={r.target_3 != null ? `₹${fmtNum(r.target_3, 2)}` : "—"} cls="text-emerald-200 font-semibold" />
              </div>
            </div>

            <div className="flex gap-2 flex-wrap mb-3">
              <Cond ok={r.price_ok} label="Price > ₹100" />
              <Cond ok={r.change_ok} label="Change ≥ +1%" />
              <Cond ok={r.volume_ok} label="Volume ≥ 5X expected" />
              {r.stale && <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-warn/20 text-warn">STALE QUOTE</span>}
              {r.all_passed && <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-accent/20 text-accent">ALL CONDITIONS PASSED</span>}
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-4">
              <Stat k={`LTP · ${fmtTime(r.quote_time)}`} v={`₹${fmtNum(r.ltp, 2)}`} />
              <Stat k="Prev close" v={`₹${fmtNum(r.prev_close, 2)}`} />
              <Stat k="Change" v={fmtPct(r.change_pct)} cls={(r.change_pct ?? 0) >= 0 ? "text-up" : "text-down"} />
              <Stat k="Prev day volume" v={fmtNum(r.prev_day_volume)} />
              <Stat k="Expected / min" v={fmtNum(r.expected_per_min, 1)} />
              <Stat k={`Expected cum (${r.elapsed_minutes} min)`} v={fmtNum(r.expected_cum)} />
              <Stat k="Actual cum" v={fmtNum(r.actual_volume)} />
              <Stat k="Difference" v={fmtNum(r.volume_diff)} />
              <Stat k="Cumulative Spike" v={fmtX(r.spike_ratio)} cls="text-accent font-bold" />
              <Stat k="Spike %" v={fmtPct(r.spike_pct)} />
              <Stat k="Last 5 min vol" v={fm?.current_5m != null ? fmtNum(fm.current_5m) : "—"} />
              <Stat k="Prev 5 min vol" v={fm?.previous_5m != null ? `${fmtNum(fm.previous_5m)}${fm.change_vs_previous != null ? ` (${fm.change_vs_previous.toFixed(2)}x)` : ""}` : "—"} />
            </div>
            <div className="text-muted text-[11px] mb-3">5-minute volumes are derived from cumulative snapshots taken every scan, so their resolution is the scan interval.</div>
            <LineChart title="Intraday price (per scan, IST)" lines={lines.price} />
            <LineChart title="Cumulative volume: actual vs expected" lines={lines.vol} />
            <LineChart title="Volume spike ratio through the session (dashed = 5X)" lines={lines.ratio} threshold={{ value: 5, label: "5X" }} />

            <h3 className="font-semibold mt-4 mb-2">Alert history</h3>
            {d.alerts.length === 0 ? <div className="text-muted mb-3">No alerts recorded for this stock.</div> : (
              <ul className="mb-3 space-y-1">
                {d.alerts.map((a) => (
                  <li key={a.id} className="font-mono text-[12px]">{fmtTime(a.alert_time, true)} IST · ₹{fmtNum(a.ltp, 2)} · {fmtPct(a.change_pct)} · {fmtX(a.spike_ratio)}{a.mode === "DEMO" ? " · DEMO" : ""}</li>
                ))}
              </ul>
            )}

            <h3 className="font-semibold mt-4 mb-2">Scan history (what the numbers were at each scan)</h3>
            <div className="overflow-auto max-h-80 border border-line rounded">
              <table className="w-full text-[12px]">
                <thead><tr className="text-muted text-left">
                  {["Time", "LTP", "Chg %", "Exp cum vol", "Actual cum vol", "Spike", "Conditions"].map((h) => <th key={h} className="px-2 py-1.5">{h}</th>)}
                </tr></thead>
                <tbody>
                  {[...d.history].reverse().map((x) => (
                    <tr key={x.scan_time} className={`border-t border-line/60 ${x.all_passed ? "bg-accent/10" : ""}`}>
                      <td className="px-2 py-1 font-mono">{fmtTime(x.scan_time)}</td>
                      <td className="px-2 py-1 num">₹{fmtNum(x.ltp, 2)}</td>
                      <td className="px-2 py-1 num">{fmtPct(x.change_pct)}</td>
                      <td className="px-2 py-1 num">{fmtNum(x.expected_cum)}</td>
                      <td className="px-2 py-1 num">{fmtNum(x.actual_volume)}</td>
                      <td className="px-2 py-1 num">{fmtX(x.spike_ratio)}</td>
                      <td className="px-2 py-1">{x.stale ? <span className="text-warn">STALE</span> : x.all_passed ? <span className="text-up font-semibold">ALL PASSED</span> : <span className="text-muted">{[x.price_ok && "price", x.change_ok && "change", x.volume_ok && "volume"].filter(Boolean).join(" + ") || "none"}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-muted text-[11px] mt-3">Informational scanner output only. A volume spike is not a buy or sell recommendation.</p>
          </>
        )}
      </div>
    </div>
  );
}
