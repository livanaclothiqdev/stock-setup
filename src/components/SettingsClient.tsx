"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Cloud,
  Database,
  IndianRupee,
  RefreshCw,
  Trash2,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  EXPENSE_PAYERS,
  SUPPLIER_LOCATIONS,
  type ExpensePayer,
} from "@/lib/constants";
import {
  formatDateTime,
  formatINR,
  formatShortDate,
  getTodayIST,
  playFeedbackTone,
} from "@/lib/utils";

type SettingsTab = "status" | "bookkeeping";

interface HealthState {
  vercelReachable: boolean;
  dbConnected: boolean;
  httpLatencyMs: number | null;
  dbLatencyMs: number | null;
  hosting: string;
  environment: string;
  region?: string;
  checkedAt: string;
}

interface ExpenseItem {
  id: string;
  name: string;
  date: string;
  amount: number;
  shop?: string;
  place?: string;
  paidBy?: string;
}

interface ExpenseSummary {
  totalAll: number;
  totalThisMonth: number;
  count: number;
  byPayer?: Record<string, number>;
}

interface TodayBillItem {
  itemId: string;
  name: string;
  size: string;
  color: string;
  markedPrice: number;
  discount: number;
  finalSoldPrice: number;
}

interface TodayBill {
  billId: string;
  timestamp: string;
  items: TodayBillItem[];
  subtotal: number;
  totalDiscount: number;
  grandTotal: number;
  paymentMode: "UPI" | "CASH" | "CARD";
  customerName?: string;
  customerMobile?: string;
}

interface TodaySalesSummary {
  billCount: number;
  itemCount: number;
  totalSales: number;
  totalDiscount: number;
  totalProfit: number;
  byPaymentMode: Record<string, number>;
}

export function SettingsClient() {
  const [activeTab, setActiveTab] = useState<SettingsTab>("bookkeeping");

  // Status state
  const [health, setHealth] = useState<HealthState | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  // Today's sales state
  const [todaySales, setTodaySales] = useState<TodayBill[]>([]);
  const [todaySummary, setTodaySummary] = useState<TodaySalesSummary>({
    billCount: 0,
    itemCount: 0,
    totalSales: 0,
    totalDiscount: 0,
    totalProfit: 0,
    byPaymentMode: { UPI: 0, CASH: 0, CARD: 0 },
  });
  const [loadingSales, setLoadingSales] = useState(false);

  // Bookkeeping state
  const [entries, setEntries] = useState<ExpenseItem[]>([]);
  const [summary, setSummary] = useState<ExpenseSummary>({
    totalAll: 0,
    totalThisMonth: 0,
    count: 0,
  });
  const [loadingExpenses, setLoadingExpenses] = useState(false);
  const [placeOptions, setPlaceOptions] = useState<string[]>([
    ...SUPPLIER_LOCATIONS,
  ]);

  // Form state
  const [name, setName] = useState("");
  const [date, setDate] = useState(() => getTodayIST());
  const [amount, setAmount] = useState("");
  const [shop, setShop] = useState("");
  const [place, setPlace] = useState("");
  const [paidBy, setPaidBy] = useState<ExpensePayer>("Livana Account");
  const [saving, setSaving] = useState(false);
  const [formMsg, setFormMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const checkHealth = useCallback(async () => {
    setCheckingHealth(true);
    const start = performance.now();
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      const httpLatencyMs = Math.round(performance.now() - start);
      const data = await res.json().catch(() => ({}));
      setHealth({
        vercelReachable: true,
        dbConnected: res.ok && data.db === "connected",
        httpLatencyMs,
        dbLatencyMs: typeof data.latencyMs === "number" ? data.latencyMs : null,
        hosting: data.hosting || "unknown",
        environment: data.environment || "unknown",
        region: data.region,
        checkedAt: data.timestamp || new Date().toISOString(),
      });
    } catch {
      setHealth({
        vercelReachable: false,
        dbConnected: false,
        httpLatencyMs: null,
        dbLatencyMs: null,
        hosting: "unreachable",
        environment: "unknown",
        checkedAt: new Date().toISOString(),
      });
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  const loadTodaySales = useCallback(async () => {
    setLoadingSales(true);
    try {
      const res = await fetch("/api/bills/today", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setTodaySales(data.bills || []);
        if (data.summary) setTodaySummary(data.summary);
      }
    } finally {
      setLoadingSales(false);
    }
  }, []);

  const loadExpenses = useCallback(async () => {
    setLoadingExpenses(true);
    try {
      const res = await fetch("/api/expenses", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setEntries(data.entries || []);
        if (data.summary) setSummary(data.summary);
      }
    } finally {
      setLoadingExpenses(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "status") {
      checkHealth();
    }
  }, [activeTab, checkHealth]);

  useEffect(() => {
    if (activeTab !== "bookkeeping") return;
    loadTodaySales();
    loadExpenses();
    fetch("/api/settings")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const locs = data?.options?.supplierLocations;
        if (Array.isArray(locs) && locs.length > 0) {
          setPlaceOptions(locs);
        }
      })
      .catch(() => undefined);
  }, [activeTab, loadExpenses, loadTodaySales]);

  async function handleSaveExpense(e: React.FormEvent) {
    e.preventDefault();
    setFormMsg(null);

    if (name.trim().length < 2) {
      setFormMsg({ type: "error", text: "Please enter what you spent on." });
      return;
    }
    const amtNum = Number(amount);
    if (amount === "" || Number.isNaN(amtNum) || amtNum <= 0) {
      setFormMsg({ type: "error", text: "Please enter a valid amount." });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          date,
          amount: amtNum,
          shop: shop.trim() || undefined,
          place: place.trim() || undefined,
          paidBy,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        playFeedbackTone("error");
        setFormMsg({
          type: "error",
          text: data.error || "Could not save entry.",
        });
        return;
      }

      playFeedbackTone("success");
      setFormMsg({
        type: "success",
        text: `Saved "${data.entry.name}" — ${formatINR(data.entry.amount)}`,
      });
      setName("");
      setAmount("");
      setShop("");
      // Keep date and place for fast bulk entry
      await loadExpenses();
    } catch {
      playFeedbackTone("error");
      setFormMsg({
        type: "error",
        text: "Network error. Please try again.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteExpense(id: string) {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/expenses/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setConfirmDeleteId(null);
        await loadExpenses();
      } else {
        setFormMsg({ type: "error", text: "Could not delete entry." });
      }
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <h2 className="text-[26px] font-extrabold text-slate-900 leading-tight">
            Settings
          </h2>
          <p className="text-[16px] text-slate-600">
            Connection health and shop purchase bookkeeping.
          </p>
        </div>

        {/* Sub-tab switcher */}
        <div
          role="tablist"
          aria-label="Settings sections"
          className="grid grid-cols-2 gap-2 p-1.5 bg-slate-200/80 rounded-2xl"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "bookkeeping"}
            onClick={() => setActiveTab("bookkeeping")}
            className={`min-h-[52px] rounded-xl flex items-center justify-center gap-2 text-[17px] font-extrabold transition-colors ${
              activeTab === "bookkeeping"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-700 hover:bg-white/50"
            }`}
          >
            <BookOpen className="w-5 h-5" />
            <span>Bookkeeping</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "status"}
            onClick={() => setActiveTab("status")}
            className={`min-h-[52px] rounded-xl flex items-center justify-center gap-2 text-[17px] font-extrabold transition-colors ${
              activeTab === "status"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-700 hover:bg-white/50"
            }`}
          >
            <Activity className="w-5 h-5" />
            <span>System Status</span>
          </button>
        </div>

        {activeTab === "status" ? (
          <div className="space-y-4">
            {/* Vercel Status Card */}
            <div className="bg-white border-2 border-slate-200 rounded-2xl p-5 space-y-3 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                      !health
                        ? "bg-slate-100 text-slate-500"
                        : health.vercelReachable
                        ? "bg-green-100 text-green-800"
                        : "bg-red-100 text-red-700"
                    }`}
                  >
                    <Cloud className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-[20px] font-extrabold text-slate-900">
                      Vercel App Server
                    </h3>
                    <p className="text-[15px] text-slate-500 capitalize">
                      {health
                        ? `${health.hosting} · ${health.environment}${
                            health.region ? ` · ${health.region}` : ""
                          }`
                        : "Checking…"}
                    </p>
                  </div>
                </div>
                {health &&
                  (health.vercelReachable ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-green-100 text-green-900 text-[14px] font-extrabold shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                      Online
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-100 text-red-800 text-[14px] font-extrabold shrink-0">
                      <XCircle className="w-4 h-4" />
                      Offline
                    </span>
                  ))}
              </div>
              {health?.httpLatencyMs !== null && health && (
                <p className="text-[16px] text-slate-700 pt-1 border-t border-slate-100">
                  Response time:{" "}
                  <strong className="text-slate-900">
                    {health.httpLatencyMs} ms
                  </strong>
                </p>
              )}
            </div>

            {/* MongoDB Status Card */}
            <div className="bg-white border-2 border-slate-200 rounded-2xl p-5 space-y-3 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                      !health
                        ? "bg-slate-100 text-slate-500"
                        : health.dbConnected
                        ? "bg-green-100 text-green-800"
                        : "bg-red-100 text-red-700"
                    }`}
                  >
                    <Database className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-[20px] font-extrabold text-slate-900">
                      MongoDB Database
                    </h3>
                    <p className="text-[15px] text-slate-500">
                      Daily keep-alive runs at 9:30 AM IST
                    </p>
                  </div>
                </div>
                {health &&
                  (health.dbConnected ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-green-100 text-green-900 text-[14px] font-extrabold shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                      Connected
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-100 text-red-800 text-[14px] font-extrabold shrink-0">
                      <XCircle className="w-4 h-4" />
                      Issue
                    </span>
                  ))}
              </div>
              {health && (
                <p className="text-[16px] text-slate-700 pt-1 border-t border-slate-100">
                  {health.dbConnected && health.dbLatencyMs !== null ? (
                    <>
                      Database ping:{" "}
                      <strong className="text-slate-900">
                        {health.dbLatencyMs} ms
                      </strong>
                    </>
                  ) : (
                    "Could not reach MongoDB. Check MONGODB_URI and Atlas Network Access."
                  )}
                </p>
              )}
            </div>

            {health && (
              <p className="text-center text-[14px] text-slate-500">
                Last checked: {formatDateTime(health.checkedAt)}
              </p>
            )}

            <button
              type="button"
              onClick={checkHealth}
              disabled={checkingHealth}
              className="w-full min-h-[58px] rounded-2xl bg-blue-700 hover:bg-blue-800 active:bg-blue-900 disabled:bg-blue-400 text-white text-[20px] font-extrabold flex items-center justify-center gap-2.5 shadow-sm transition-colors"
            >
              <RefreshCw
                className={`w-6 h-6 ${checkingHealth ? "animate-spin" : ""}`}
              />
              <span>{checkingHealth ? "Checking…" : "Check Connection Now"}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Today's Sales Card */}
            <div className="bg-white border-2 border-green-600 rounded-2xl p-4 space-y-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-11 h-11 rounded-2xl bg-green-100 text-green-800 flex items-center justify-center shrink-0">
                    <IndianRupee className="w-6 h-6" strokeWidth={2.5} />
                  </div>
                  <div>
                    <h3 className="text-[20px] font-extrabold text-slate-900 leading-tight">
                      Today&apos;s Sales
                    </h3>
                    <p className="text-[14px] text-slate-600">
                      {todaySummary.billCount}{" "}
                      {todaySummary.billCount === 1 ? "bill" : "bills"} ·{" "}
                      {todaySummary.itemCount}{" "}
                      {todaySummary.itemCount === 1 ? "piece" : "pieces"} sold
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={loadTodaySales}
                  disabled={loadingSales}
                  aria-label="Refresh today's sales"
                  className="min-h-[42px] px-3 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 flex items-center gap-1.5 text-[14px] font-bold shrink-0"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${loadingSales ? "animate-spin" : ""}`}
                  />
                  <span>Refresh</span>
                </button>
              </div>

              <div className="flex items-baseline justify-between pt-2 border-t border-slate-100">
                <span className="text-[16px] font-bold text-slate-600">
                  Total Sold Today
                </span>
                <span className="text-[30px] font-extrabold text-green-800 leading-none">
                  {formatINR(todaySummary.totalSales)}
                </span>
              </div>

              {/* Payment mode breakdown */}
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "UPI", label: "UPI" },
                    { id: "CASH", label: "Cash" },
                    { id: "CARD", label: "Card" },
                  ] as const
                ).map((mode) => (
                  <div
                    key={mode.id}
                    className="rounded-xl bg-slate-50 border border-slate-200 px-2.5 py-2 text-center"
                  >
                    <p className="text-[12px] font-bold text-slate-500">
                      {mode.label}
                    </p>
                    <p className="text-[16px] font-extrabold text-slate-900">
                      {formatINR(todaySummary.byPaymentMode[mode.id] || 0)}
                    </p>
                  </div>
                ))}
              </div>

              {/* List of today's bills */}
              <div className="pt-2 border-t border-slate-200 space-y-2.5">
                {loadingSales ? (
                  <p className="text-center text-[16px] text-slate-500 py-4">
                    Loading today&apos;s sales…
                  </p>
                ) : todaySales.length === 0 ? (
                  <p className="text-center text-[16px] text-slate-500 py-4">
                    No sales recorded today yet.
                  </p>
                ) : (
                  <div className="space-y-3 max-h-[380px] overflow-y-auto pr-0.5">
                    {todaySales.map((bill) => (
                      <div
                        key={bill.billId}
                        className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-mono text-[14px] font-extrabold text-slate-800">
                              {bill.billId}
                            </p>
                            <p className="text-[13px] text-slate-600">
                              {formatDateTime(bill.timestamp)} ·{" "}
                              <strong>{bill.paymentMode}</strong>
                            </p>
                            {(bill.customerName || bill.customerMobile) && (
                              <p className="text-[13px] font-semibold text-slate-700">
                                {[bill.customerName, bill.customerMobile]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            )}
                          </div>
                          <span className="text-[20px] font-extrabold text-green-800 shrink-0">
                            {formatINR(bill.grandTotal)}
                          </span>
                        </div>

                        <div className="border-t border-slate-200/80 pt-2 space-y-1">
                          {bill.items.map((item) => (
                            <div
                              key={`${bill.billId}-${item.itemId}`}
                              className="flex items-baseline justify-between gap-2 text-[14px]"
                            >
                              <span className="text-slate-800 truncate">
                                <span className="font-mono font-bold text-slate-700">
                                  {item.itemId}
                                </span>{" "}
                                {item.name} ({item.size})
                              </span>
                              <span className="font-bold text-slate-900 shrink-0">
                                {formatINR(item.finalSoldPrice)}
                              </span>
                            </div>
                          ))}
                          {bill.totalDiscount > 0 && (
                            <p className="text-[12px] font-semibold text-amber-800 pt-0.5">
                              Discount applied: −{formatINR(bill.totalDiscount)}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Bookkeeping Form */}
            <form
              onSubmit={handleSaveExpense}
              className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4 shadow-sm"
            >
              <h3 className="text-[20px] font-extrabold text-slate-900">
                Add Purchase / Expense
              </h3>

              {formMsg && (
                <div
                  role={formMsg.type === "error" ? "alert" : "status"}
                  className={`flex items-start gap-2.5 p-3.5 rounded-xl border-2 text-[16px] font-bold ${
                    formMsg.type === "success"
                      ? "bg-green-50 border-green-600 text-green-900"
                      : "bg-red-50 border-red-400 text-red-900"
                  }`}
                >
                  {formMsg.type === "success" ? (
                    <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-green-700" />
                  ) : (
                    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-700" />
                  )}
                  <span>{formMsg.text}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="exp-name"
                  className="block text-[17px] font-bold text-slate-900"
                >
                  Name / What was purchased *
                </label>
                <input
                  id="exp-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Kurti Bundle, Carry Bags"
                  className="w-full min-h-[52px] rounded-xl border-2 border-slate-300 focus:border-green-700 focus:outline-none px-4 text-[18px] font-medium bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="exp-date"
                    className="block text-[17px] font-bold text-slate-900"
                  >
                    Date *
                  </label>
                  <input
                    id="exp-date"
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-h-[52px] rounded-xl border-2 border-slate-300 focus:border-green-700 focus:outline-none px-4 text-[18px] font-semibold bg-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="exp-amount"
                    className="block text-[17px] font-bold text-slate-900"
                  >
                    Amount Spent (₹) *
                  </label>
                  <input
                    id="exp-amount"
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="any"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="e.g., 5000"
                    className="w-full min-h-[52px] rounded-xl border-2 border-green-600 focus:border-green-700 focus:outline-none px-4 text-[22px] font-extrabold bg-green-50/40"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="exp-shop"
                  className="block text-[17px] font-bold text-slate-900"
                >
                  Shop / Vendor{" "}
                  <span className="text-slate-400 font-medium text-[14px]">
                    (Optional)
                  </span>
                </label>
                <input
                  id="exp-shop"
                  type="text"
                  value={shop}
                  onChange={(e) => setShop(e.target.value)}
                  placeholder="e.g., Lakshmi Textiles"
                  className="w-full min-h-[52px] rounded-xl border-2 border-slate-300 focus:border-green-700 focus:outline-none px-4 text-[18px] font-medium bg-white"
                />
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="exp-place"
                  className="block text-[17px] font-bold text-slate-900"
                >
                  Place{" "}
                  <span className="text-slate-400 font-medium text-[14px]">
                    (Optional)
                  </span>
                </label>
                <input
                  id="exp-place"
                  type="text"
                  value={place}
                  onChange={(e) => setPlace(e.target.value)}
                  placeholder="Choose below or type place"
                  className="w-full min-h-[52px] rounded-xl border-2 border-slate-300 focus:border-green-700 focus:outline-none px-4 text-[18px] font-medium bg-white"
                />
                {placeOptions.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {placeOptions.map((loc) => {
                      const selected =
                        place.trim().toLowerCase() === loc.toLowerCase();
                      return (
                        <button
                          key={loc}
                          type="button"
                          onClick={() => setPlace(selected ? "" : loc)}
                          className={`min-h-[42px] px-3.5 rounded-xl border-2 text-[15px] font-bold transition-colors ${
                            selected
                              ? "bg-slate-900 border-slate-900 text-white"
                              : "bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100"
                          }`}
                        >
                          {loc}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Who Paid Chips */}
              <div className="space-y-2">
                <p className="text-[17px] font-bold text-slate-900">
                  Who Paid *
                </p>
                <div className="flex flex-wrap gap-2">
                  {EXPENSE_PAYERS.map((payer) => {
                    const selected = paidBy === payer;
                    return (
                      <button
                        key={payer}
                        type="button"
                        onClick={() => setPaidBy(payer)}
                        className={`min-h-[48px] px-4 rounded-xl border-2 text-[16px] font-bold transition-colors ${
                          selected
                            ? "bg-green-700 border-green-700 text-white shadow-sm"
                            : "bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100"
                        }`}
                      >
                        {payer}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[60px] rounded-2xl bg-green-700 hover:bg-green-800 active:bg-green-900 disabled:bg-green-400 text-white text-[22px] font-extrabold shadow-sm transition-colors"
              >
                {saving ? "Saving…" : "Save Entry"}
              </button>
            </form>

            {/* Summary Strip */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                <p className="text-[14px] font-bold text-slate-500">
                  This Month
                </p>
                <p className="text-[24px] font-extrabold text-slate-900 mt-0.5">
                  {formatINR(summary.totalThisMonth)}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                <p className="text-[14px] font-bold text-slate-500">
                  Recent ({summary.count})
                </p>
                <p className="text-[24px] font-extrabold text-slate-900 mt-0.5">
                  {formatINR(summary.totalAll)}
                </p>
              </div>
            </div>

            {/* Paid By Breakdown */}
            {summary.byPayer && Object.keys(summary.byPayer).length > 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 shadow-sm">
                <p className="text-[16px] font-extrabold text-slate-900">
                  Paid By Breakdown
                </p>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(summary.byPayer).map(([payer, total]) => (
                    <span
                      key={payer}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-[15px] font-bold"
                    >
                      {payer}:{" "}
                      <span className="text-slate-950 font-extrabold">
                        {formatINR(total)}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Recent Entries List */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-sm">
              <h3 className="text-[20px] font-extrabold text-slate-900">
                Recent Purchases
              </h3>

              {loadingExpenses ? (
                <p className="text-center text-[17px] text-slate-500 py-6">
                  Loading entries…
                </p>
              ) : entries.length === 0 ? (
                <p className="text-center text-[17px] text-slate-500 py-6">
                  No bookkeeping entries yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-200">
                  {entries.map((entry) => {
                    const isConfirming = confirmDeleteId === entry.id;
                    return (
                      <div key={entry.id} className="py-3.5 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-[18px] font-extrabold text-slate-900 leading-snug">
                              {entry.name}
                            </p>
                            <p className="text-[15px] text-slate-600">
                              {formatShortDate(entry.date)}
                              {entry.shop ? ` · ${entry.shop}` : ""}
                              {entry.place ? ` · ${entry.place}` : ""}
                            </p>
                            {entry.paidBy && (
                              <span className="inline-block mt-1 px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-900 text-[13px] font-bold">
                                Paid by {entry.paidBy}
                              </span>
                            )}
                          </div>
                          <p className="text-[20px] font-extrabold text-slate-900 shrink-0">
                            {formatINR(entry.amount)}
                          </p>
                        </div>

                        <div className="flex justify-end gap-2">
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[42px] px-3.5 rounded-xl bg-slate-100 text-slate-800 text-[14px] font-bold"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === entry.id}
                                onClick={() => handleDeleteExpense(entry.id)}
                                className="min-h-[42px] px-3.5 rounded-xl bg-red-700 text-white text-[14px] font-extrabold disabled:opacity-60"
                              >
                                {deletingId === entry.id
                                  ? "Deleting…"
                                  : "Confirm Delete"}
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(entry.id)}
                              className="min-h-[40px] px-3 rounded-xl border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 flex items-center gap-1.5 text-[14px] font-bold"
                            >
                              <Trash2 className="w-4 h-4" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
