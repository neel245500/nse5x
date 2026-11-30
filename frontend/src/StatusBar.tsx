import { Status, fmtTime } from "./api";
import { useNow } from "./hooks";

const pill = (c: string) => `px-2 py-0.5 rounded text-[11px] font-semibold ${c}`;

export default function StatusBar(props: {
  status: Status | null;
  ws: string;
  apiError: string | null;
  muted: boolean;
  kiteConnected?: boolean;
  onMute: () => void;
  onNotify: () => void;
  onOpenKite?: () => void;
  onRestartServer?: () => void;
}) {
  const { status: s, ws, apiError } = props;
  const now = useNow();
  const countdown = s?.next_scan_at ? Math.max(0, Math.round((new Date(s.next_scan_at).getTime() - now) / 1000)) : null;
  const istNow = new Date(now).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour12: false });
  const lastAgeS = s?.last_scan_at ? (now - new Date(s.last_scan_at).getTime()) / 1000 : null;
  const marketOpen = s?.market_status === "OPEN";
  const staleFeed = !!s && s.mode === "LIVE" && marketOpen && lastAgeS != null && lastAgeS > 3 * s.scan_interval_seconds;

  const tone = (v: string) =>
    v === "OPEN" || v === "RUNNING" ? "bg-up/20 text-up" : v === "ERROR" ? "bg-down/20 text-down" : "bg-warn/20 text-warn";

  return (
    <div>
      {s?.mode === "DEMO" && (
        <div className="bg-warn text-black text-center font-bold py-1 tracking-wide">
          DEMO MODE — SYNTHETIC DATA, NOT NSE MARKET DATA{s.simulated_clock ? " — simulated clock (10x speed)" : ""}
        </div>
      )}
      {s?.mode === "LIVE" && (
        <div className="bg-up/10 text-up text-center font-semibold py-0.5 text-[11px] flex items-center justify-center gap-3">
          <span>● LIVE MODE · {s.provider.toUpperCase()}</span>
          <span className="text-muted">|</span>
          <span className="font-mono text-slate-300">Timezone: Asia/Kolkata (IST, UTC+05:30)</span>
        </div>
      )}
      {(ws !== "open" || apiError || staleFeed || s?.scanner_status === "ERROR") && (
        <div className="bg-down/20 text-down px-4 py-1 text-[12px] flex gap-4 flex-wrap">
          {ws !== "open" && <span>● Live push disconnected — polling every 15s, reconnecting…</span>}
          {apiError && <span>● Backend unreachable: {apiError}</span>}
          {staleFeed && <span>● Data may be stale: no successful scan for {Math.round(lastAgeS!)}s</span>}
          {s?.scanner_status === "ERROR" && <span>● Scanner error: {s.last_error}</span>}
        </div>
      )}
      {s && !s.calendar_loaded && (
        <div className="bg-warn/20 text-warn px-4 py-1 text-[12px]">
          Holiday calendar file not loaded — weekends excluded, NSE holidays unknown. See README → Trading calendar.
        </div>
      )}
      <div className="flex items-center gap-3 flex-wrap px-4 py-2 border-b border-line bg-panel">
        <h1 className="font-bold text-base flex items-center gap-1.5">
          <span>📈</span> NSE 5X Scanner
        </h1>
        <div className="flex items-center gap-1.5 font-mono text-xs bg-surface px-2 py-1 rounded border border-line">
          <span className="text-slate-100 font-semibold">{istNow}</span>
          <span className="text-accent text-[10px]">IST (+05:30)</span>
        </div>
        <span className={pill(tone(s?.market_status ?? "UNKNOWN"))}>MARKET {s?.market_status ?? "UNKNOWN"}</span>
        <span className={pill(tone(s?.scanner_status ?? "PAUSED"))}>SCANNER {s?.scanner_status ?? "—"}</span>

        {/* Kite Connect Status Pill */}
        {props.onOpenKite && (
          <button
            onClick={props.onOpenKite}
            className={`px-2 py-0.5 rounded text-[11px] font-semibold flex items-center gap-1.5 transition-all ${
              props.kiteConnected
                ? "bg-up/20 text-up border border-up/30 hover:bg-up/30"
                : "bg-down/20 text-down border border-down/30 hover:bg-down/30"
            }`}
            title="Zerodha Kite Connect status — click to configure API key & token"
          >
            <span className={`w-1.5 h-1.5 rounded-full ${props.kiteConnected ? "bg-up animate-pulse" : "bg-down"}`} />
            {props.kiteConnected ? "KITE CONNECTED" : "KITE DISCONNECTED"}
          </button>
        )}

        <span className="text-muted text-xs">Last scan: <b className="text-slate-200">{fmtTime(s?.last_scan_at)}</b></span>
        <span className="text-muted text-xs">Next in: <b className="text-slate-200 font-mono">{countdown == null ? "—" : `${countdown}s`}</b></span>

        <div className="ml-auto flex items-center gap-2">
          {props.onRestartServer && (
            <button
              className="border border-line rounded px-2.5 py-1 text-xs hover:bg-line text-slate-200 flex items-center gap-1 font-semibold"
              onClick={props.onRestartServer}
              title="Restart scanner process & re-fetch market quotes"
            >
              <span>🔄</span> Restart
            </button>
          )}
          <button className="border border-line rounded px-2 py-1 text-xs hover:bg-line" onClick={props.onMute}>
            {props.muted ? "🔇 Sound off" : "🔔 Sound on"}
          </button>
          <button className="border border-line rounded px-2 py-1 text-xs hover:bg-line" onClick={props.onNotify}>
            Notifications
          </button>
        </div>
      </div>
      {s && (
        <div className="grid grid-cols-2 md:grid-cols-6 gap-px bg-line border-b border-line">
          {[
            ["Eligible stocks", s.stats.eligible],
            ["Price > ₹100", s.stats.above_price],
            ["Change ≥ +1%", s.stats.change_ok],
            ["≥ 5X expected volume", s.stats.spike_5x],
            ["Stale quotes", s.stats.stale],
            ["Alerts today", s.stats.alerts_today],
          ].map(([k, v]) => (
            <div key={k as string} className="bg-panel px-4 py-2">
              <div className="text-muted text-[11px]">{k}</div>
              <div className="text-lg font-mono">{(v as number).toLocaleString("en-IN")}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
