"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, AlertCircle, Delete } from "lucide-react";
import { DbPrewarmer } from "@/components/DbPrewarmer";
import { STORE_LOCATION, STORE_NAME } from "@/lib/constants";

export function LoginForm() {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submitPin(pinToCheck: string) {
    if (!pinToCheck.trim()) {
      setError("Please enter your PIN.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pinToCheck }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Incorrect PIN. Please try again.");
        setPin("");
        return;
      }

      router.replace("/");
      router.refresh();
    } catch {
      setError("Could not connect. Check your internet and try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    submitPin(pin);
  }

  function handleDigit(digit: string) {
    if (pin.length >= 12 || loading) return;
    setError(null);
    setPin((prev) => prev + digit);
  }

  function handleBackspace() {
    if (loading) return;
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  }

  return (
    <div className="min-h-screen bg-[#f8f9fa] flex flex-col items-center justify-center px-4 py-8">
      <DbPrewarmer />
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-3xl p-6 shadow-sm space-y-6">
        <div className="text-center space-y-1.5">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-green-700 text-white flex items-center justify-center shadow-sm">
            <Lock className="w-8 h-8" strokeWidth={2.5} />
          </div>
          <h1 className="text-[28px] font-extrabold text-slate-900 tracking-tight pt-2">
            {STORE_NAME}
          </h1>
          <p className="text-[16px] font-medium text-slate-500">
            {STORE_LOCATION} · Private Store App
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="pin-input"
              className="block text-[18px] font-bold text-slate-800 mb-2 text-center"
            >
              Enter Store PIN
            </label>
            <input
              id="pin-input"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              value={pin}
              onChange={(e) => {
                setError(null);
                setPin(e.target.value);
              }}
              placeholder="••••"
              className="w-full min-h-[60px] rounded-2xl border-2 border-slate-300 focus:border-green-700 focus:outline-none text-center text-[28px] font-extrabold tracking-[0.35em] px-4 bg-slate-50"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-300 text-red-800 text-[16px] font-semibold"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Oversized parent-friendly keypad */}
          <div className="grid grid-cols-3 gap-2.5 pt-1">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => handleDigit(digit)}
                disabled={loading}
                className="min-h-[58px] rounded-2xl bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-900 text-[24px] font-extrabold transition-colors"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setError(null);
                setPin("");
              }}
              disabled={loading}
              className="min-h-[58px] rounded-2xl bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 text-[16px] font-bold transition-colors"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => handleDigit("0")}
              disabled={loading}
              className="min-h-[58px] rounded-2xl bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-900 text-[24px] font-extrabold transition-colors"
            >
              0
            </button>
            <button
              type="button"
              onClick={handleBackspace}
              disabled={loading}
              aria-label="Backspace"
              className="min-h-[58px] rounded-2xl bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 flex items-center justify-center transition-colors"
            >
              <Delete className="w-6 h-6" />
            </button>
          </div>

          <button
            type="submit"
            disabled={loading || !pin.trim()}
            className="w-full min-h-[60px] rounded-2xl bg-green-700 hover:bg-green-800 active:bg-green-900 disabled:bg-slate-300 disabled:text-slate-500 text-white text-[22px] font-extrabold shadow-sm transition-colors mt-2"
          >
            {loading ? "Signing in…" : "Unlock Store App"}
          </button>
        </form>
      </div>
    </div>
  );
}
