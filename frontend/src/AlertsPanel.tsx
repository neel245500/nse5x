import { AlertRec, PaperTradeRec, Row, fmtNum, fmtPct, fmtTime, fmtX } from "./api";

/** Live 5X table: stocks currently passing all three conditions. */
export function LiveAlertsTable({
  rows,
  paperPositions = [],
  onSelect,
  onTradeOrder,
}: {
  rows: Row[];
  paperPositions?: PaperTradeRec[];
  onSelect: (s: string) => void;
  onTradeOrder?: (s: string) => void;
}) {
  const hot = rows.filter((r) => r.all_passed).sort((a, b) => (b.spike_ratio ?? 0) - (a.spike_ratio ?? 0));
  const openSymbols = new Map(paperPositions.map((p) => [p.symbol, p]));

  return (
    <div className="px-4 py-2">
      <div className="flex items-center justify-between mb-2">
        <h2 className="font-semibold text-slate-100 flex items-center gap-2">
          <span>🚨 5X VOLUME SPIKE ALERTS</span>
          <span className="px-2 py-0.5 rounded-full text-xs bg-accent/20 text-accent font-bold">
            {hot.length} Active
          </span>
        </h2>
        <span className="text-xs text-slate-400">
          Click <strong>⚡ Trade (5X)</strong> to execute directly on any alert
        </span>
      </div>

      {hot.length === 0 ? (
        <div className="text-muted py-6 text-center border border-line rounded">
          No stock currently satisfies all three 5X volume spike conditions.
        </div>
      ) : (
        <table className="w-full text-[12px] border border-line">
          <thead>
            <tr className="text-muted text-left">
              {[
                "Symbol",
                "Company",
                "LTP (₹)",
                "Chg %",
                "90s Vol",
                "Cum Spike",
                "Targets (T1/T2)",
                "Stop Loss (SL)",
                "Action / Exit Signal",
                "Paper Trade (5X)",
                "Quote time",
              ].map((h) => (
                <th key={h} className="px-2 py-1.5 font-semibold text-slate-300">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {hot.map((r) => {
              const activePos = openSymbols.get(r.symbol);
              const pnl = activePos ? (activePos.pnl ?? 0) : null;
              const pnlPct = activePos ? (activePos.pnl_pct ?? 0) : null;

              return (
                <tr
                  key={r.symbol}
                  className={`border-t border-line/60 hover:bg-line/50 transition-colors ${
                    r.should_exit ? "bg-rose-950/20" : "bg-accent/10"
                  }`}
                >
                  <td
                    onClick={() => onSelect(r.symbol)}
                    className="px-2 py-1.5 font-bold text-slate-100 cursor-pointer hover:underline"
                  >
                    {r.symbol}
                  </td>
                  <td onClick={() => onSelect(r.symbol)} className="px-2 py-1.5 cursor-pointer max-w-[150px] truncate">
                    {r.name}
                  </td>
                  <td className="px-2 py-1.5 num font-semibold">₹{fmtNum(r.ltp, 2)}</td>
                  <td className="px-2 py-1.5 num text-up font-medium">{fmtPct(r.change_pct)}</td>
                  <td className="px-2 py-1.5 num">
                    {r.vol_90s != null ? `+${fmtNum(r.vol_90s)}` : "—"} {r.spike_90s ? `(${fmtX(r.spike_90s)})` : ""}
                  </td>
                  <td className="px-2 py-1.5 num font-bold text-accent">{fmtX(r.spike_ratio)}</td>
                  <td className="px-2 py-1.5">
                    {r.target_1 ? (
                      <span className="font-mono text-[11px] text-emerald-400">
                        T1: ₹{fmtNum(r.target_1, 2)} | T2: ₹{fmtNum(r.target_2, 2)}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    {r.stop_loss ? (
                      <span className="font-mono text-[11px] text-rose-400 font-semibold">
                        ₹{fmtNum(r.stop_loss, 2)}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    {r.action_signal ? (
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                          r.should_exit
                            ? "bg-rose-950 text-rose-200 border border-rose-500/80"
                            : "bg-emerald-950 text-emerald-300 border border-emerald-500/50"
                        }`}
                      >
                        {r.action_signal}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    {activePos ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                        In Portfolio ({pnl != null && pnl >= 0 ? "+" : ""}₹{fmtNum(pnl, 1)})
                      </span>
                    ) : (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onTradeOrder && onTradeOrder(r.symbol);
                        }}
                        className="px-2 py-0.5 rounded text-[11px] font-bold bg-accent hover:bg-accent/90 text-slate-950 shadow transition-all"
                      >
                        ⚡ Trade (5X)
                      </button>
                    )}
                  </td>
                  <td className="px-2 py-1.5 font-mono text-[11px]">{fmtTime(r.quote_time)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** Stored alert history (DB). */
export function AlertHistory({
  alerts,
  paperPositions = [],
  onSelect,
  onTradeOrder,
}: {
  alerts: AlertRec[];
  paperPositions?: PaperTradeRec[];
  onSelect: (s: string) => void;
  onTradeOrder?: (s: string) => void;
}) {
  const openSymbols = new Set(paperPositions.map((p) => p.symbol));

  return (
    <div className="px-4 py-2">
      <div className="flex items-center justify-between mb-2">
        <h2 className="font-semibold text-slate-100 flex items-center gap-2">
          <span>📜 Alert History</span>
          <span className="px-2 py-0.5 rounded-full text-xs bg-slate-800 text-slate-300">
            {alerts.length} Total
          </span>
        </h2>
        <span className="text-xs text-slate-400">
          Showing all historical 5X alerts with 1-click execution
        </span>
      </div>

      {alerts.length === 0 ? (
        <div className="text-muted py-6 text-center border border-line rounded">
          No alerts have been generated yet.
        </div>
      ) : (
        <div className="overflow-auto max-h-[70vh] border border-line">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="text-muted text-left">
                {[
                  "Time (IST)",
                  "Symbol",
                  "Company",
                  "LTP (₹)",
                  "Chg %",
                  "Prev close",
                  "Expected cum",
                  "Actual cum",
                  "Diff",
                  "Spike",
                  "Paper Trade",
                  "Telegram",
                  "Mode",
                ].map((h) => (
                  <th key={h} className="px-2 py-1.5 font-semibold text-slate-300">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {alerts.map((a) => {
                const isOpen = openSymbols.has(a.symbol);

                return (
                  <tr
                    key={a.id}
                    className="border-t border-line/60 hover:bg-line/50 transition-colors"
                  >
                    <td className="px-2 py-1.5 font-mono whitespace-nowrap">{fmtTime(a.alert_time, true)}</td>
                    <td
                      onClick={() => onSelect(a.symbol)}
                      className="px-2 py-1.5 font-bold cursor-pointer hover:underline text-slate-100"
                    >
                      {a.symbol}
                    </td>
                    <td onClick={() => onSelect(a.symbol)} className="px-2 py-1.5 cursor-pointer max-w-[150px] truncate">
                      {a.name}
                    </td>
                    <td className="px-2 py-1.5 num">₹{fmtNum(a.ltp, 2)}</td>
                    <td className="px-2 py-1.5 num text-up font-medium">{fmtPct(a.change_pct)}</td>
                    <td className="px-2 py-1.5 num">₹{fmtNum(a.prev_close, 2)}</td>
                    <td className="px-2 py-1.5 num">{fmtNum(a.expected_cum)}</td>
                    <td className="px-2 py-1.5 num">{fmtNum(a.actual_volume)}</td>
                    <td className="px-2 py-1.5 num">{fmtNum(a.volume_diff)}</td>
                    <td className="px-2 py-1.5 num font-bold text-accent">{fmtX(a.spike_ratio)}</td>
                    <td className="px-2 py-1.5">
                      {isOpen ? (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          Active 🟢
                        </span>
                      ) : (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onTradeOrder && onTradeOrder(a.symbol);
                          }}
                          className="px-2 py-0.5 rounded text-[10px] font-bold bg-accent/80 hover:bg-accent text-slate-950 transition-all"
                        >
                          ⚡ Trade (5X)
                        </button>
                      )}
                    </td>
                    <td className="px-2 py-1.5">{a.telegram_sent ? "sent" : "—"}</td>
                    <td className="px-2 py-1.5">
                      {a.mode === "DEMO" ? <span className="text-warn">DEMO</span> : "LIVE"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
