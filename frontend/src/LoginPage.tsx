import React, { useState } from "react";
import { Lock, User, Eye, EyeOff, ShieldCheck, ArrowRight, TrendingUp } from "lucide-react";

interface Props {
  isDark: boolean;
  onLoginSuccess: (user: { username: string; token: string; is_admin: boolean }) => void;
}

export default function LoginPage({ isDark, onLoginSuccess }: Props) {
  const [username, setUsername] = useState("xyzwuh5500");
  const [password, setPassword] = useState("Dnp1577@");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setError("Please enter both username and password");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const resp = await fetch("/api/login/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password: password.trim() }),
      });

      const data = await resp.json();
      if (resp.ok && data.ok) {
        localStorage.setItem("stockapp_auth_user", JSON.stringify(data));
        onLoginSuccess(data);
      } else {
        setError(data.detail || data.message || "Invalid username or password");
      }
    } catch (err: any) {
      setError("Network connection error. Ensure backend server is running.");
    } finally {
      setLoading(false);
    }
  };

  const handleQuickFill = () => {
    setUsername("xyzwuh5500");
    setPassword("Dnp1577@");
    setError(null);
  };

  const cardBg = isDark 
    ? "bg-slate-900/90 border-slate-800 text-slate-100 shadow-2xl backdrop-blur-xl" 
    : "bg-white border-slate-200 text-slate-900 shadow-xl";

  return (
    <div className={`min-h-screen flex items-center justify-center p-4 relative overflow-hidden ${
      isDark ? "bg-slate-950 text-white" : "bg-slate-50 text-slate-900"
    }`}>
      {/* Background Glows */}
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

        {/* Quick Credentials Pill */}
        <div className={`p-3 rounded-2xl border text-xs flex items-center justify-between ${
          isDark ? "bg-slate-950/60 border-slate-800/80" : "bg-slate-50 border-slate-200"
        }`}>
          <div>
            <div className="text-[10px] uppercase font-bold text-slate-400">Default Authorized User</div>
            <div className="font-mono text-blue-400 font-bold mt-0.5">xyzwuh5500 ••••••••</div>
          </div>
          <button
            type="button"
            onClick={handleQuickFill}
            className="px-2.5 py-1 rounded-lg text-[11px] font-bold font-mono bg-blue-600/20 text-blue-400 hover:bg-blue-600/30 border border-blue-500/30 transition-all"
          >
            Auto Fill
          </button>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="p-3 rounded-xl text-xs font-semibold bg-red-500/10 border border-red-500/30 text-red-400">
            {error}
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1.5 text-slate-300">Username</label>
            <div className="relative">
              <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                required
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

          <div>
            <label className="block text-xs font-semibold mb-1.5 text-slate-300">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type={showPassword ? "text" : "password"}
                required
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
            ) : (
              <>
                <span>Sign In to Workbench</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        {/* Footer info */}
        <div className="pt-2 border-t border-slate-800/60 flex items-center justify-center gap-2 text-[11px] text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          <span>Encrypted Session • Single-Sign-On Workbench</span>
        </div>
      </div>
    </div>
  );
}
