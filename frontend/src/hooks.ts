import { useEffect, useRef, useState } from "react";
import { AlertRec, Status } from "./api";

export interface LiveState {
  ws: "connecting" | "open" | "closed";
  tick: number; // increments on every scan push
  newAlerts: string[];
}

/** WebSocket with auto-reconnect. The REST poll in App is the fallback if the socket is down. */
export function useLive(onScan: (s: Status, alerts: string[]) => void) {
  const [ws, setWs] = useState<LiveState["ws"]>("connecting");
  const cb = useRef(onScan);
  cb.current = onScan;
  useEffect(() => {
    let sock: WebSocket | null = null;
    let timer: number | undefined;
    let stop = false;
    const connect = () => {
      const proto = location.protocol === "https:" ? "wss" : "ws";
      sock = new WebSocket(`${proto}://${location.host}/ws`);
      sock.onopen = () => setWs("open");
      sock.onmessage = (e) => {
        try {
          const m = JSON.parse(e.data);
          if (m.type === "scan") cb.current(m as Status, m.new_alerts ?? []);
          window.dispatchEvent(new CustomEvent("nse5x_ws", { detail: m }));
        } catch { /* ignore malformed */ }
      };
      sock.onclose = () => {
        setWs("closed");
        if (!stop) timer = window.setTimeout(connect, 3000);
      };
      sock.onerror = () => sock?.close();
    };
    connect();
    const ping = window.setInterval(() => sock?.readyState === 1 && sock.send("ping"), 25000);
    return () => { stop = true; clearTimeout(timer); clearInterval(ping); sock?.close(); };
  }, []);
  return ws;
}

let audioCtx: AudioContext | null = null;
export function beep() {
  try {
    audioCtx ??= new AudioContext();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.frequency.value = 880; g.gain.value = 0.06;
    o.connect(g); g.connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + 0.18);
  } catch { /* autoplay blocked until first user gesture */ }
}

export function browserNotify(title: string, body: string) {
  if ("Notification" in window && Notification.permission === "granted") new Notification(title, { body });
}

export function useNow(intervalMs = 1000) {
  const [n, setN] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setN(Date.now()), intervalMs); return () => clearInterval(t); }, [intervalMs]);
  return n;
}

export type { AlertRec };
