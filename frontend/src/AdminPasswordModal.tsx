import React, { useState } from "react";
import { Lock, ShieldAlert, KeyRound, X, CheckCircle, ArrowRight } from "lucide-react";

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
      setError("Please enter the admin password");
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
        setError(data.detail || "Invalid access password. Contact administrator.");
      }
    } catch (err) {
      setError("Network error communicating with access validator.");
    } finally {
      setLoading(false);
    }
  };

  const handleQuickUnlock = () => {
    setPassword("Dnp1577@");
    setError(null);
  };

  const modalBg = isDark 
    ? "bg-slate-900 border-slate-800 text-white shadow-2xl" 
    : "bg-white border-slate-200 text-slate-900 shadow-xl";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in">
      <div className={`w-full max-w-md rounded-3xl p-6 border ${modalBg} space-y-5 relative`}>
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute right-4 top-4 p-1 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-all"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header Icon & Title */}
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-500 border border-amber-500/20 flex items-center justify-center font-bold shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold flex items-center gap-2">
              <span>Admin Access Required</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">
                PRO INTEL
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              <strong className="text-blue-400 font-mono">{featureName}</strong> contains restricted predictive intelligence. Enter the access password to unlock live calculations.
            </p>
          </div>
        </div>

        {/* Quick Fill Box */}
        <div className={`p-3 rounded-2xl border text-xs flex items-center justify-between ${
          isDark ? "bg-slate-950/60 border-slate-800" : "bg-slate-50 border-slate-200"
        }`}>
          <div>
            <div className="text-[10px] uppercase font-bold text-slate-400">Default Access Pass</div>
            <div className="font-mono text-amber-400 font-bold mt-0.5">Dnp1577@</div>
          </div>
          <button
            type="button"
            onClick={handleQuickUnlock}
            className="px-2.5 py-1 rounded-lg text-[11px] font-bold font-mono bg-amber-500/20 text-amber-400 hover:bg-amber-500/30 border border-amber-500/30 transition-all"
          >
            Auto Fill
          </button>
        </div>

        {/* Error message */}
        {error && (
          <div className="p-3 rounded-xl text-xs font-semibold bg-red-500/10 border border-red-500/30 text-red-400 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleVerify} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-300">Access Password</label>
            <div className="relative">
              <KeyRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter access password..."
                className={`w-full pl-9 pr-3 py-2.5 rounded-xl text-xs border outline-none font-mono ${
                  isDark ? "bg-slate-950 border-slate-800 text-white placeholder-slate-500 focus:border-amber-500" : "bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:border-amber-500"
                }`}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold border ${
                isDark ? "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700" : "bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200"
              }`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 py-2.5 px-3 rounded-xl text-xs font-bold bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-white shadow-lg shadow-amber-500/20 flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {loading ? (
                <span>Validating...</span>
              ) : (
                <>
                  <span>Unlock Access</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
