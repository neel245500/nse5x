import React, { useState } from "react";
import { Lock, User, Eye, EyeOff, ShieldCheck, ArrowRight, Mail, Sparkles, CheckCircle2 } from "lucide-react";

interface Props {
  isDark: boolean;
  onLoginSuccess: (user: { username: string; token: string; is_admin: boolean; name?: string; email?: string }) => void;
}

export default function LoginPage({ isDark, onLoginSuccess }: Props) {
  const [tab, setTab] = useState<"signin" | "register">("signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Google Modal State
  const [googleModalOpen, setGoogleModalOpen] = useState(false);
  const [googleEmail, setGoogleEmail] = useState("");
  const [googleName, setGoogleName] = useState("");
  const [googleLoading, setGoogleLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setError("Please enter both username and password");
      return;
    }

    setLoading(true);
    setError(null);

    const endpoint = tab === "signin" ? "/api/login/" : "/api/register";
    const payload = tab === "signin"
      ? { username: username.trim(), password: password.trim() }
      : { username: username.trim(), password: password.trim(), email: email.trim() };

    try {
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await resp.json();
      if (resp.ok && data.ok) {
        localStorage.setItem("stockapp_auth_user", JSON.stringify(data));
        onLoginSuccess(data);
      } else {
        setError(data.detail || data.message || "Authentication failed. Please check credentials.");
      }
    } catch (err: any) {
      setError("Network connection error. Ensure backend server is running.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuth = async (targetEmail: string, targetName?: string) => {
    if (!targetEmail.trim() || !targetEmail.includes("@")) {
      setError("Please provide a valid Google email address");
      return;
    }

    setGoogleLoading(true);
    setError(null);

    try {
      const resp = await fetch("/api/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: targetEmail.trim(),
          name: targetName || targetEmail.split("@")[0],
          google_id: "g_" + Date.now(),
        }),
      });

      const data = await resp.json();
      if (resp.ok && data.ok) {
        localStorage.setItem("stockapp_auth_user", JSON.stringify(data));
        setGoogleModalOpen(false);
        onLoginSuccess(data);
      } else {
        setError(data.detail || "Google authentication failed");
      }
    } catch (err) {
      setError("Failed to connect to Google authentication service");
    } finally {
      setGoogleLoading(false);
    }
  };

  const cardBg = isDark
    ? "bg-slate-900/90 border-slate-800 text-slate-100 shadow-2xl backdrop-blur-xl"
    : "bg-white border-slate-200 text-slate-900 shadow-xl";

  return (
    <div className={`min-h-screen flex items-center justify-center p-4 relative overflow-hidden ${
      isDark ? "bg-slate-950 text-white" : "bg-slate-50 text-slate-900"
    }`}>
      {/* Background Ambient Glows */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-purple-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className={`w-full max-w-md rounded-3xl p-8 border ${cardBg} relative z-10 space-y-6`}>
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-500/30 font-black text-xl mb-1">
            ▸
          </div>
          <div className="flex items-center justify-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight font-mono">StockApp</h1>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-blue-500/10 text-blue-500 border border-blue-500/20">
              PRO
            </span>
          </div>
          <p className="text-xs text-slate-400 font-medium">
            Market Workbench &amp; Live Exchange Intelligence
          </p>
        </div>

        {/* Tab Toggle: Sign In vs Create Account */}
        <div className={`p-1 rounded-2xl border flex items-center gap-1 ${
          isDark ? "bg-slate-950/80 border-slate-800" : "bg-slate-100 border-slate-200"
        }`}>
          <button
            type="button"
            onClick={() => { setTab("signin"); setError(null); }}
            className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${
              tab === "signin"
                ? isDark
                  ? "bg-blue-600 text-white shadow-md shadow-blue-600/30"
                  : "bg-white text-blue-600 shadow-sm"
                : isDark
                  ? "text-slate-400 hover:text-white"
                  : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => { setTab("register"); setError(null); }}
            className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${
              tab === "register"
                ? isDark
                  ? "bg-blue-600 text-white shadow-md shadow-blue-600/30"
                  : "bg-white text-blue-600 shadow-sm"
                : isDark
                  ? "text-slate-400 hover:text-white"
                  : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Create Account
          </button>
        </div>

        {/* Google One-Click Sign In Button */}
        <button
          type="button"
          onClick={() => setGoogleModalOpen(true)}
          className={`w-full py-2.5 px-4 rounded-xl font-bold text-xs border flex items-center justify-center gap-3 transition-all ${
            isDark
              ? "bg-slate-950/80 hover:bg-slate-800/80 border-slate-700/80 text-white shadow-md hover:border-slate-600"
              : "bg-white hover:bg-slate-50 border-slate-300 text-slate-700 shadow-sm"
          }`}
        >
          {/* Authentic Google Multi-Color SVG Icon */}
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
            />
          </svg>
          <span>{tab === "signin" ? "Sign in with Google" : "Sign up with Google"}</span>
        </button>

        {/* Divider */}
        <div className="relative flex items-center justify-center">
          <div className="border-t border-slate-700/60 w-full" />
          <span className={`px-2 text-[10px] uppercase font-bold tracking-wider relative ${
            isDark ? "bg-slate-900 text-slate-500" : "bg-white text-slate-400"
          }`}>
            or continue with credentials
          </span>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="p-3 rounded-xl text-xs font-semibold bg-red-500/10 border border-red-500/30 text-red-400">
            {error}
          </div>
        )}

        {/* Credentials Form (Clean - No dummy autofill) */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1.5 text-slate-300">Username</label>
            <div className="relative">
              <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                required
                autoComplete="off"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter trader username..."
                className={`w-full pl-9 pr-3 py-2.5 rounded-xl text-xs border outline-none font-mono transition-all ${
                  isDark 
                    ? "bg-slate-950 border-slate-800 text-white placeholder-slate-500 focus:border-blue-500 focus:ring-1 focus:ring-blue-500" 
                    : "bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:border-blue-500"
                }`}
              />
            </div>
          </div>

          {tab === "register" && (
            <div>
              <label className="block text-xs font-semibold mb-1.5 text-slate-300">Email Address (Optional)</label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  autoComplete="off"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="trader@domain.com"
                  className={`w-full pl-9 pr-3 py-2.5 rounded-xl text-xs border outline-none font-mono transition-all ${
                    isDark 
                      ? "bg-slate-950 border-slate-800 text-white placeholder-slate-500 focus:border-blue-500" 
                      : "bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:border-blue-500"
                  }`}
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold mb-1.5 text-slate-300">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type={showPassword ? "text" : "password"}
                required
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password..."
                className={`w-full pl-9 pr-10 py-2.5 rounded-xl text-xs border outline-none font-mono transition-all ${
                  isDark 
                    ? "bg-slate-950 border-slate-800 text-white placeholder-slate-500 focus:border-blue-500 focus:ring-1 focus:ring-blue-500" 
                    : "bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:border-blue-500"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-xl font-bold text-xs bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-lg shadow-blue-500/25 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading ? (
              <span>Authenticating...</span>
            ) : tab === "signin" ? (
              <>
                <span>Sign In to Workbench</span>
                <ArrowRight className="w-4 h-4" />
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span>Create Free Account</span>
              </>
            )}
          </button>
        </form>

        {/* Footer info */}
        <div className="pt-2 border-t border-slate-800/60 flex items-center justify-center gap-2 text-[11px] text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          <span>Real-time NSE Data • Multi-Device Session</span>
        </div>
      </div>

      {/* Google Sign-in Interactive Dialog */}
      {googleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-fade-in">
          <div className={`w-full max-w-sm rounded-3xl p-6 border space-y-5 relative ${cardBg}`}>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-white shadow-md flex items-center justify-center shrink-0">
                <svg className="w-5 h-5" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
              </div>
              <div>
                <h3 className="text-sm font-bold">Sign in with Google</h3>
                <p className="text-[11px] text-slate-400">Continue directly to StockApp PRO</p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold mb-1 text-slate-300">Google Email</label>
                <input
                  type="email"
                  autoFocus
                  value={googleEmail}
                  onChange={(e) => setGoogleEmail(e.target.value)}
                  placeholder="your.email@gmail.com"
                  className={`w-full px-3 py-2 rounded-xl text-xs border outline-none font-mono ${
                    isDark ? "bg-slate-950 border-slate-800 text-white" : "bg-slate-50 border-slate-300 text-slate-900"
                  }`}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold mb-1 text-slate-300">Full Name (Optional)</label>
                <input
                  type="text"
                  value={googleName}
                  onChange={(e) => setGoogleName(e.target.value)}
                  placeholder="e.g. Neel Trader"
                  className={`w-full px-3 py-2 rounded-xl text-xs border outline-none ${
                    isDark ? "bg-slate-950 border-slate-800 text-white" : "bg-slate-50 border-slate-300 text-slate-900"
                  }`}
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setGoogleModalOpen(false)}
                className={`flex-1 py-2 rounded-xl text-xs font-bold border ${
                  isDark ? "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700" : "bg-slate-100 border-slate-200 text-slate-700"
                }`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={googleLoading || !googleEmail.trim()}
                onClick={() => handleGoogleAuth(googleEmail, googleName)}
                className="flex-1 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {googleLoading ? "Connecting..." : "Continue"}
              </button>
            </div>

            {/* Quick 1-Click One-Tap Option */}
            <div className="pt-2 border-t border-slate-800 text-center">
              <button
                type="button"
                onClick={() => handleGoogleAuth("trader.pro@gmail.com", "PRO Trader")}
                className="text-[11px] text-blue-400 hover:text-blue-300 font-semibold underline underline-offset-2"
              >
                Instant 1-Click Demo Google Sign-In
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
