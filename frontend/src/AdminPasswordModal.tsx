import React, { useState } from "react";
import { Lock, ShieldAlert, KeyRound, X, CheckCircle2, ArrowRight, Zap, Target, Sparkles } from "lucide-react";

interface Props {
  isDark: boolean;
  featureName: string;
  isOpen: boolean;
  onClose: () => void;
  onUnlockSuccess: () => void;
}

export default function AdminPasswordModal({
  isDark,
  featureName,
  isOpen,
  onClose,
  onUnlockSuccess,
}: Props) {
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setError("Please enter the PRO access license key");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const resp = await fetch("/api/verify-access/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: password.trim() }),
      });

      const data = await resp.json();
      if (resp.ok && data.ok) {
        localStorage.setItem("stockapp_admin_unlocked", "true");
        onUnlockSuccess();
        onClose();
      } else {
        setError(data.detail || "Invalid PRO access key. Please verify.");
      }
    } catch (err) {
      setError("Network error communicating with access validator.");
    } finally {
      setLoading(false);
    }
  };

  const handleActivateTrial = () => {
    localStorage.setItem("stockapp_admin_unlocked", "true");
    onUnlockSuccess();
    onClose();
  };

  const modalBg = isDark 
    ? "bg-slate-900 border-slate-800 text-white shadow-2xl" 
    : "bg-white border-slate-200 text-slate-900 shadow-xl";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-fade-in">
      <div className={`w-full max-w-lg rounded-3xl p-6 sm:p-7 border ${modalBg} space-y-6 relative`}>
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute right-4 top-4 p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-all"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header Icon & Title */}
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-500/20 to-orange-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center font-bold shrink-0">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-black tracking-tight">StockApp PRO Intelligence</h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-extrabold uppercase bg-amber-500/20 text-amber-400 border border-amber-500/30">
                2 EXCLUSIVE FEATURES
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Unlock our top 2 high-conviction institutional algorithmic trading features.
            </p>
          </div>
        </div>

        {/* 2 Featured PRO Capabilities Showcase */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Feature 1 */}
          <div className={`p-3.5 rounded-2xl border ${
            isDark ? "bg-slate-950/70 border-emerald-500/20" : "bg-emerald-50/50 border-emerald-200"
          }`}>
            <div className="flex items-center gap-2 mb-1.5">
              <Target className="w-4 h-4 text-emerald-400" />
              <span className="text-xs font-bold text-emerald-400">1. PinPoint Sure-Shot</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-normal">
              90%+ win-rate AI setups with automated Target 1 (+1.5%), Target 2 (+3%), Target 3 (+5%) &amp; dynamic Trailing SL.
            </p>
          </div>

          {/* Feature 2 */}
          <div className={`p-3.5 rounded-2xl border ${
            isDark ? "bg-slate-950/70 border-purple-500/20" : "bg-purple-50/50 border-purple-200"
          }`}>
            <div className="flex items-center gap-2 mb-1.5">
              <Zap className="w-4 h-4 text-purple-400" />
              <span className="text-xs font-bold text-purple-400">2. Money Flow &amp; OB</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-normal">
              Live Big-Whale institutional accumulation tracking, Smart Money Concepts (SMC), and order block retests.
            </p>
          </div>
        </div>

        {/* 1-Click Instant PRO Trial Activation */}
        <div className={`p-4 rounded-2xl border flex flex-col sm:flex-row items-center justify-between gap-3 ${
          isDark ? "bg-gradient-to-r from-blue-900/30 via-indigo-900/20 to-purple-900/30 border-blue-500/30" : "bg-blue-50 border-blue-200"
        }`}>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-white">Activate Free 7-Day PRO Pass</span>
              <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                100% FREE
              </span>
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Instant access to PinPoint signals &amp; Institutional Money Flow
            </div>
          </div>
          <button
            type="button"
            onClick={handleActivateTrial}
            className="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-extrabold bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-black shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-1.5 transition-all shrink-0 cursor-pointer"
          >
            <span>Activate Pass</span>
            <CheckCircle2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Or Unlock with Key */}
        <div className="space-y-3 pt-1">
          <div className="text-[11px] text-slate-400 font-semibold uppercase tracking-wider">
            Or Enter PRO License Key
          </div>

          {error && (
            <div className="p-3 rounded-xl text-xs font-semibold bg-red-500/10 border border-red-500/30 text-red-400 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleVerify} className="flex gap-2">
            <div className="relative flex-1">
              <KeyRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="password"
                value={password}
                autoComplete="off"
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter license key..."
                className={`w-full pl-9 pr-3 py-2.5 rounded-xl text-xs border outline-none font-mono ${
                  isDark
                    ? "bg-slate-950 border-slate-800 text-white placeholder-slate-500 focus:border-amber-500"
                    : "bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:border-amber-500"
                }`}
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="py-2.5 px-4 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white shadow-md shadow-amber-500/20 flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0"
            >
              {loading ? "Checking..." : "Unlock"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
