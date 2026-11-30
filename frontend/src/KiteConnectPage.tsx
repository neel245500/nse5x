import { useEffect, useState } from "react";
import { KiteProfile, KiteStatus, Status, api } from "./api";
import { useNow } from "./hooks";

export default function KiteConnectPage(props: {
  status: Status | null;
  onRefreshAll: () => void;
}) {
  const [kite, setKite] = useState<KiteStatus | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [requestTokenInput, setRequestTokenInput] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [exchanging, setExchanging] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);
  const now = useNow();

  const loadKiteStatus = async () => {
    try {
      const data = await api.kiteStatus();
      setKite(data);
    } catch (e: any) {
      setNotice({ type: "error", text: `Failed to load Kite status: ${e.message || e}` });
    }
  };

  useEffect(() => {
    loadKiteStatus();

    // Check URL parameters for OAuth redirect results
    const params = new URLSearchParams(window.location.search);
    if (params.get("kite") === "connected") {
      const u = params.get("user") || "account";
      setNotice({ type: "success", text: `Zerodha Kite OAuth successful! Connected as ${u}. Live scanner active.` });
      // clean query string
      window.history.replaceState({}, document.title, window.location.pathname);
      props.onRefreshAll();
    } else if (params.get("kite_error")) {
      setNotice({ type: "error", text: `Kite OAuth error: ${decodeURIComponent(params.get("kite_error")!)}` });
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  const handleTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey.trim() || !accessToken.trim()) {
      setNotice({ type: "error", text: "Please enter both Kite API Key and Access Token to test connection." });
      return;
    }
    setTesting(true);
    setNotice(null);
    try {
      const res = await api.kiteVerify(apiKey.trim(), accessToken.trim());
      if (res.connected && res.profile) {
        setNotice({
          type: "success",
          text: `Connection verified successfully! Account: ${res.profile.user_name || res.profile.user_id} (${res.profile.email || "Zerodha"})`,
        });
      } else {
        setNotice({ type: "error", text: `Verification failed: ${res.error || "Invalid credentials"}` });
      }
    } catch (err: any) {
      setNotice({ type: "error", text: `Verification error: ${err.message || err}` });
    } finally {
      setTesting(false);
    }
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey.trim() || !accessToken.trim()) {
      setNotice({ type: "error", text: "Please enter both Kite API Key and Access Token." });
      return;
    }
    setLoading(true);
    setNotice(null);
    try {
      const res = await api.kiteConnect(apiKey.trim(), accessToken.trim());
      setNotice({
        type: "success",
        text: `Connected to Kite Connect! Server reconfigured and scanning live data for account ${res.profile.user_name || res.profile.user_id}.`,
      });
      await loadKiteStatus();
      props.onRefreshAll();
    } catch (err: any) {
      setNotice({ type: "error", text: `Failed to connect: ${err.message || err}` });
    } finally {
      setLoading(false);
    }
  };

  const handleExchange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestTokenInput.trim()) {
      setNotice({ type: "error", text: "Please paste your Request Token or full redirect URL." });
      return;
    }
    setExchanging(true);
    setNotice(null);
    try {
      const res = await api.kiteExchangeToken(requestTokenInput.trim());
      setNotice({
        type: "success",
        text: `Success! Request token exchanged. Connected to Kite as ${res.profile.user_name || res.profile.user_id}.`,
      });
      setRequestTokenInput("");
      await loadKiteStatus();
      props.onRefreshAll();
    } catch (err: any) {
      setNotice({ type: "error", text: `Exchange failed: ${err.message || err}` });
    } finally {
      setExchanging(false);
    }
  };

  const handleDisconnect = async () => {
    if (!confirm("Are you sure you want to disconnect Kite Connect and clear credentials?")) return;
    setLoading(true);
    try {
      await api.kiteDisconnect();
      setApiKey("");
      setAccessToken("");
      setNotice({ type: "info", text: "Kite credentials cleared. Provider disconnected." });
      await loadKiteStatus();
      props.onRefreshAll();
    } catch (err: any) {
      setNotice({ type: "error", text: `Disconnect failed: ${err.message || err}` });
    } finally {
      setLoading(false);
    }
  };

  const handleRestart = async () => {
    setRestarting(true);
    try {
      const res = await api.restartServer();
      setNotice({ type: "success", text: `Server restarted & re-scanned: ${res.message}` });
      await loadKiteStatus();
      props.onRefreshAll();
    } catch (err: any) {
      setNotice({ type: "error", text: `Restart failed: ${err.message || err}` });
    } finally {
      setRestarting(false);
    }
  };

  const istString = new Date(now).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour12: false,
    dateStyle: "medium",
    timeStyle: "medium",
  });

  const localTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const loginUrl = kite?.login_url || (kite?.api_key ? `https://kite.zerodha.com/connect/login?v=3&api_key=coaj5piq0bszdc4j` : "");

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      {/* Header card */}
      <div className="bg-panel border border-line rounded-lg p-5">
        <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
          <div>
            <h2 className="text-xl font-bold flex items-center gap-2">
              <span>🪁</span> Zerodha Kite Connect API Integration
            </h2>
            <p className="text-xs text-muted mt-1">
              Real-time NSE market data feed powered directly by your Zerodha Kite Connect account.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {kite?.connected ? (
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-up/20 text-up border border-up/40 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-up animate-pulse" />
                KITE CONNECTED
              </span>
            ) : (
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-down/20 text-down border border-down/40 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-down" />
                KITE DISCONNECTED
              </span>
            )}
          </div>
        </div>

        {/* Real Timezone Info */}
        <div className="mt-4 pt-4 border-t border-line/60 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="bg-surface/50 p-2.5 rounded border border-line/40">
            <div className="text-muted text-[10px] uppercase font-mono">Real Exchange Timezone</div>
            <div className="font-semibold text-slate-100 mt-0.5">Asia/Kolkata (IST, UTC+05:30)</div>
          </div>
          <div className="bg-surface/50 p-2.5 rounded border border-line/40">
            <div className="text-muted text-[10px] uppercase font-mono">Current Live IST Time</div>
            <div className="font-mono font-semibold text-accent mt-0.5">{istString}</div>
          </div>
          <div className="bg-surface/50 p-2.5 rounded border border-line/40">
            <div className="text-muted text-[10px] uppercase font-mono">Your Browser Timezone</div>
            <div className="font-semibold text-slate-200 mt-0.5">{localTimezone}</div>
          </div>
        </div>
      </div>

      {/* Notification banner */}
      {notice && (
        <div
          className={`p-4 rounded-lg text-sm border flex items-start justify-between ${
            notice.type === "success"
              ? "bg-up/10 border-up/40 text-up"
              : notice.type === "error"
              ? "bg-down/10 border-down/40 text-down"
              : "bg-accent/10 border-accent/40 text-accent"
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="ml-4 font-bold opacity-75 hover:opacity-100">
            ×
          </button>
        </div>
      )}

      {/* Profile Details Card if connected */}
      {kite?.connected && kite.profile && (
        <div className="bg-surface border border-up/30 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm text-up flex items-center gap-2">
              <span>✓</span> Connected Zerodha Profile
            </h3>
            <div className="flex items-center gap-2">
              <button
                onClick={handleRestart}
                disabled={restarting}
                className="px-3 py-1.5 bg-accent/20 hover:bg-accent/30 text-accent border border-accent/40 rounded text-xs font-semibold disabled:opacity-50"
              >
                {restarting ? "Restarting Server..." : "🔄 Restart Server / Re-scan"}
              </button>
              <button
                onClick={handleDisconnect}
                disabled={loading}
                className="px-3 py-1.5 bg-down/20 hover:bg-down/30 text-down border border-down/40 rounded text-xs font-semibold disabled:opacity-50"
              >
                Disconnect
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-2">
            <div className="bg-panel p-2.5 rounded border border-line">
              <span className="text-muted block text-[10px] uppercase font-mono">User ID</span>
              <span className="font-mono font-bold text-slate-100 text-sm">{kite.profile.user_id || "—"}</span>
            </div>
            <div className="bg-panel p-2.5 rounded border border-line">
              <span className="text-muted block text-[10px] uppercase font-mono">User Name</span>
              <span className="font-semibold text-slate-100">{kite.profile.user_name || "—"}</span>
            </div>
            <div className="bg-panel p-2.5 rounded border border-line">
              <span className="text-muted block text-[10px] uppercase font-mono">Email</span>
              <span className="text-slate-100 truncate block">{kite.profile.email || "—"}</span>
            </div>
            <div className="bg-panel p-2.5 rounded border border-line">
              <span className="text-muted block text-[10px] uppercase font-mono">Broker</span>
              <span className="font-semibold text-slate-100">{kite.profile.broker || "ZERODHA"}</span>
            </div>
          </div>
        </div>
      )}

      {/* Option A: 1-Click Login via Zerodha */}
      <div className="bg-panel border border-accent/40 rounded-lg p-5">
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div>
            <h3 className="font-semibold text-base flex items-center gap-2 text-accent">
              <span>🚀</span> Option 1: 1-Click Login with Zerodha
            </h3>
            <p className="text-xs text-slate-300 mt-1 max-w-xl leading-relaxed">
              Click the button below to authorize with your Zerodha account. Kite will automatically redirect back to your server, exchange your token, and activate real-time scanning instantly.
            </p>
          </div>
          {loginUrl ? (
            <a
              href={loginUrl}
              className="px-5 py-2.5 bg-accent hover:bg-accent/80 text-black font-bold rounded text-xs flex items-center gap-2 shadow-md transition-all self-center"
            >
              <span>🔑</span> Login to Zerodha Kite →
            </a>
          ) : (
            <span className="text-xs text-muted">Enter API Key below to enable 1-click login</span>
          )}
        </div>
      </div>

      {/* Option B: Paste Redirect URL or Request Token */}
      <div className="bg-panel border border-line rounded-lg p-5 space-y-3">
        <h3 className="font-semibold text-base flex items-center gap-2">
          <span>🔗</span> Option 2: Paste Request Token or Redirect URL
        </h3>
        <p className="text-xs text-muted">
          If Zerodha redirected to a URL like <code className="text-accent bg-surface px-1 py-0.5 rounded">http://127.0.0.1:8000/?request_token=...</code>, simply paste the full URL or token below to connect:
        </p>
        <form onSubmit={handleExchange} className="space-y-3">
          <input
            type="text"
            value={requestTokenInput}
            onChange={(e) => setRequestTokenInput(e.target.value)}
            placeholder="Paste full URL or request_token here (e.g. yo4C5kO7OvGCR4DAo4D3alt1aenj9zs4)"
            className="w-full bg-surface border border-line rounded px-3 py-2 text-sm text-slate-100 font-mono focus:outline-none focus:border-accent"
          />
          <button
            type="submit"
            disabled={exchanging || !requestTokenInput.trim()}
            className="px-4 py-2 bg-accent/20 hover:bg-accent/30 text-accent border border-accent/40 rounded text-xs font-semibold disabled:opacity-50 flex items-center gap-2"
          >
            {exchanging ? (
              <>
                <span className="w-3 h-3 border-2 border-accent border-t-transparent rounded-full animate-spin" />
                Exchanging Token...
              </>
            ) : (
              "⚡ Exchange & Connect"
            )}
          </button>
        </form>
      </div>

      {/* Option C: Direct API Key & Access Token Entry */}
      <div className="bg-panel border border-line rounded-lg p-5">
        <h3 className="font-semibold text-base mb-1">
          <span>🛠️</span> Option 3: Manual API Key & Access Token
        </h3>
        <p className="text-xs text-muted mb-4">
          Directly provide your active Kite Connect API Key and daily Access Token:
        </p>

        <form onSubmit={handleConnect} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-200 mb-1">
              Kite API Key <span className="text-down">*</span>
            </label>
            <input
              type="text"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={kite?.api_key ? `Current: ${kite.api_key}` : "e.g. coaj5piq0bszdc4j"}
              className="w-full bg-surface border border-line rounded px-3 py-2 text-sm text-slate-100 font-mono focus:outline-none focus:border-accent"
              required
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-200">
                Kite Access Token <span className="text-down">*</span>{" "}
                <span className="text-muted font-normal">(Daily session token)</span>
              </label>
              <button
                type="button"
                onClick={() => setShowToken(!showToken)}
                className="text-[11px] text-accent hover:underline"
              >
                {showToken ? "Hide" : "Show"}
              </button>
            </div>
            <input
              type={showToken ? "text" : "password"}
              value={accessToken}
              onChange={(e) => setAccessToken(e.target.value)}
              placeholder="e.g. daily_access_token_from_login_flow"
              className="w-full bg-surface border border-line rounded px-3 py-2 text-sm text-slate-100 font-mono focus:outline-none focus:border-accent"
              required
            />
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleTest}
              disabled={testing || loading}
              className="px-4 py-2 bg-surface hover:bg-line/40 text-slate-200 border border-line rounded text-xs font-semibold disabled:opacity-50"
            >
              {testing ? "Testing..." : "🔍 Test Connection"}
            </button>

            <button
              type="submit"
              disabled={loading || testing}
              className="px-5 py-2 bg-accent hover:bg-accent/80 text-black rounded text-xs font-bold disabled:opacity-50 flex items-center gap-2"
            >
              {loading ? (
                <>
                  <span className="w-3 h-3 border-2 border-black border-t-transparent rounded-full animate-spin" />
                  Saving & Restarting...
                </>
              ) : (
                "💾 Save & Connect Server"
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Guide Card */}
      <div className="bg-surface/60 border border-line rounded-lg p-5 space-y-3">
        <h4 className="font-semibold text-sm flex items-center gap-1.5">
          <span>📖</span> Daily Zerodha Kite Login Instructions
        </h4>
        <ol className="list-decimal list-inside space-y-2 text-xs text-slate-300 leading-relaxed">
          <li>
            Zerodha expires access tokens daily at 06:00 AM IST.
          </li>
          <li>
            Click <strong>Login to Zerodha Kite</strong> above.
          </li>
          <li>
            Complete 2FA login on Zerodha.
          </li>
          <li>
            Zerodha automatically redirects back to your scanner and connects the feed!
          </li>
        </ol>
      </div>
    </div>
  );
}
