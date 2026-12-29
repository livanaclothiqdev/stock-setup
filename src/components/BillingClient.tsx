"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ScanBarcode,
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Printer,
  History,
  X,
  Bluetooth,
  Search,
  ShoppingBag,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { BarcodeScannerModal } from "@/components/BarcodeScannerModal";
import {
  PAYMENT_MODES,
  STORE_LOCATION,
  STORE_NAME,
  type PaymentMode,
} from "@/lib/constants";
import {
  isWebBluetoothSupported,
  printReceipt,
  type PrintableReceipt,
} from "@/lib/printer";
import {
  formatDateTime,
  formatINR,
  formatShortDate,
  normalizeItemId,
  playFeedbackTone,
  roundMoney,
} from "@/lib/utils";

interface CartItem {
  itemId: string;
  name: string;
  category: string;
  color: string;
  size: string;
  markedPrice: number;
  discountMode: "flat" | "percent";
  discountInput: string;
  finalPriceInput: string;
  discount: number;
  finalSoldPrice: number;
}

interface CompletedBill {
  billId: string;
  timestamp: string;
  items: Array<{
    itemId: string;
    name: string;
    category: string;
    color: string;
    size: string;
    markedPrice: number;
    discount: number;
    finalSoldPrice: number;
  }>;
  subtotal: number;
  totalDiscount: number;
  grandTotal: number;
  paymentMode: PaymentMode;
  customerName?: string;
  customerMobile?: string;
}

interface FeedbackBanner {
  type: "success" | "warning" | "error";
  title: string;
  detail?: string;
}

export function BillingClient() {
  const [scannerOpen, setScannerOpen] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("UPI");
  const [customerName, setCustomerName] = useState("");
  const [customerMobile, setCustomerMobile] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [completedBill, setCompletedBill] = useState<CompletedBill | null>(null);
  const [receiptMsg, setReceiptMsg] = useState<string | null>(null);

  // Recent bills drawer
  const [recentOpen, setRecentOpen] = useState(false);
  const [recentBills, setRecentBills] = useState<CompletedBill[]>([]);
  const [recentLoading, setRecentLoading] = useState(false);

  const lookupAndAddItem = useCallback(
    async (rawCode: string) => {
      const code = normalizeItemId(rawCode);
      if (!code) {
        setFeedback({
          type: "warning",
          title: "Please enter an item code (e.g., LC1042).",
        });
        return;
      }

      // Duplicate check in current cart
      if (cart.some((item) => item.itemId === code)) {
        playFeedbackTone("warning");
        setFeedback({
          type: "warning",
          title: `${code} is already in this bill.`,
          detail: "Each barcode is 1 unique piece.",
        });
        return;
      }

      setLookupLoading(true);
      setFeedback(null);

      try {
        const res = await fetch(`/api/stock/${encodeURIComponent(code)}`);
        const data = await res.json().catch(() => ({}));

        if (res.status === 404) {
          playFeedbackTone("error");
          setFeedback({
            type: "error",
            title: `Item ${code} not found.`,
            detail: "Check the sticker code and try again.",
          });
          return;
        }

        if (!res.ok || !data.item) {
          playFeedbackTone("error");
          setFeedback({
            type: "error",
            title: data.error || "Could not look up item.",
          });
          return;
        }

        const item = data.item;

        if (item.status === "SOLD") {
          playFeedbackTone("warning");
          const soldWhen = item.soldDate
            ? `on ${formatShortDate(item.soldDate)}`
            : "previously";
          setFeedback({
            type: "warning",
            title: `Already sold ${soldWhen}`,
            detail: `${item.itemId} — ${item.name} (${item.size}, ${item.color})`,
          });
          return;
        }

        if (item.status !== "IN_STOCK") {
          playFeedbackTone("warning");
          setFeedback({
            type: "warning",
            title: `Item ${item.itemId} is marked ${item.status}.`,
            detail: item.name,
          });
          return;
        }

        const mrp = roundMoney(Number(item.markedPrice));
        const cartEntry: CartItem = {
          itemId: item.itemId,
          name: item.name,
          category: item.category,
          color: item.color,
          size: item.size,
          markedPrice: mrp,
          discountMode: "flat",
          discountInput: "0",
          finalPriceInput: String(mrp),
          discount: 0,
          finalSoldPrice: mrp,
        };

        setCart((prev) => {
          if (prev.some((p) => p.itemId === cartEntry.itemId)) return prev;
          return [...prev, cartEntry];
        });
        setManualCode("");
        playFeedbackTone("success");
        setFeedback({
          type: "success",
          title: `Added ${item.name}`,
          detail: `${item.itemId} · ${item.size} · ${formatINR(mrp)}`,
        });
      } catch {
        playFeedbackTone("error");
        setFeedback({
          type: "error",
          title: "Connection error.",
          detail: "Check your internet and try again.",
        });
      } finally {
        setLookupLoading(false);
      }
    },
    [cart]
  );

  const handleBarcodeDetected = useCallback(
    (code: string) => {
      setScannerOpen(false);
      lookupAndAddItem(code);
    },
    [lookupAndAddItem]
  );

  function updateDiscount(itemId: string, rawValue: string) {
    setCart((prev) =>
      prev.map((item) => {
        if (item.itemId !== itemId) return item;
        const parsed = rawValue === "" ? 0 : Number(rawValue);
        const safeNum = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;

        let flatDiscount = 0;
        if (item.discountMode === "percent") {
          const pct = Math.min(100, safeNum);
          flatDiscount = roundMoney((item.markedPrice * pct) / 100);
        } else {
          flatDiscount = roundMoney(Math.min(item.markedPrice, safeNum));
        }
        const finalPrice = roundMoney(Math.max(0, item.markedPrice - flatDiscount));

        return {
          ...item,
          discountInput: rawValue,
          finalPriceInput: rawValue === "" ? String(item.markedPrice) : String(finalPrice),
          discount: flatDiscount,
          finalSoldPrice: finalPrice,
        };
      })
    );
  }

  function updateDiscountMode(itemId: string, mode: "flat" | "percent") {
    setCart((prev) =>
      prev.map((item) => {
        if (item.itemId !== itemId || item.discountMode === mode) return item;
        let nextInput = "0";
        if (item.discount > 0 && item.markedPrice > 0) {
          if (mode === "percent") {
            const pct = roundMoney((item.discount / item.markedPrice) * 100);
            nextInput = String(pct);
          } else {
            nextInput = String(item.discount);
          }
        }
        return {
          ...item,
          discountMode: mode,
          discountInput: nextInput,
        };
      })
    );
  }

  function updateFinalPrice(itemId: string, rawValue: string) {
    setCart((prev) =>
      prev.map((item) => {
        if (item.itemId !== itemId) return item;
        const parsed = rawValue === "" ? item.markedPrice : Number(rawValue);
        const clamped =
          Number.isFinite(parsed) && parsed >= 0
            ? roundMoney(Math.min(item.markedPrice, parsed))
            : item.markedPrice;
        const flatDiscount = roundMoney(Math.max(0, item.markedPrice - clamped));
        const discountInput =
          item.discountMode === "percent"
            ? String(
                item.markedPrice > 0
                  ? roundMoney((flatDiscount / item.markedPrice) * 100)
                  : 0
              )
            : String(flatDiscount);

        return {
          ...item,
          finalPriceInput: rawValue,
          discountInput,
          discount: flatDiscount,
          finalSoldPrice: clamped,
        };
      })
    );
  }

  function removeItem(itemId: string) {
    setCart((prev) => prev.filter((item) => item.itemId !== itemId));
    setFeedback({
      type: "warning",
      title: `Removed ${itemId} from bill.`,
    });
  }

  const subtotal = roundMoney(cart.reduce((sum, i) => sum + i.markedPrice, 0));
  const totalDiscount = roundMoney(cart.reduce((sum, i) => sum + i.discount, 0));
  const grandTotal = roundMoney(cart.reduce((sum, i) => sum + i.finalSoldPrice, 0));

  async function handleSubmitBill() {
    if (cart.length === 0) return;
    setSubmitting(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentMode,
          customerName: customerName.trim() || undefined,
          customerMobile: customerMobile.trim() || undefined,
          items: cart.map((item) => ({
            itemId: item.itemId,
            discount: item.discount,
            finalSoldPrice: item.finalSoldPrice,
          })),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        playFeedbackTone("error");
        setFeedback({
          type: "error",
          title: data.error || "Could not submit bill.",
          detail: "Please review items and try again.",
        });
        return;
      }

      playFeedbackTone("success");
      setCompletedBill(data.bill);
      setCart([]);
      setManualCode("");
      setCustomerName("");
      setCustomerMobile("");
      setReceiptMsg(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      playFeedbackTone("error");
      setFeedback({
        type: "error",
        title: "Network error while saving bill.",
        detail: "Please check your internet and try again.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePrintReceipt(
    bill: CompletedBill,
    preferBluetooth = false
  ) {
    const payload: PrintableReceipt = {
      billId: bill.billId,
      timestamp: bill.timestamp,
      items: bill.items,
      subtotal: bill.subtotal,
      totalDiscount: bill.totalDiscount,
      grandTotal: bill.grandTotal,
      paymentMode: bill.paymentMode,
      customerName: bill.customerName,
      customerMobile: bill.customerMobile,
    };
    const result = await printReceipt(payload, { preferBluetooth });
    setReceiptMsg(result.message);
  }

  function handleNewBill() {
    setCompletedBill(null);
    setFeedback(null);
    setReceiptMsg(null);
    setCart([]);
    setManualCode("");
    setCustomerName("");
    setCustomerMobile("");
    setPaymentMode("UPI");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function loadRecentBills() {
    setRecentOpen(true);
    setRecentLoading(true);
    try {
      const res = await fetch("/api/bills/recent");
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setRecentBills(data.bills || []);
      }
    } finally {
      setRecentLoading(false);
    }
  }

  // Escape closes recent drawer
  useEffect(() => {
    if (!recentOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRecentOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [recentOpen]);

  const btAvailable = typeof window !== "undefined" && isWebBluetoothSupported();

  const headerAction = (
    <button
      type="button"
      onClick={loadRecentBills}
      className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 active:bg-slate-200 flex items-center gap-1.5 text-[14px] font-bold"
    >
      <History className="w-4 h-4" />
      <span>Bills</span>
    </button>
  );

  // Completed Bill Summary Screen
  if (completedBill) {
    return (
      <AppShell headerAction={headerAction}>
        {/* Print-only 58mm receipt portal */}
        <div className="print-only-receipt" aria-hidden="true">
          <div className="thermal-receipt-physical">
            <div style={{ textAlign: "center", fontWeight: 700, fontSize: "14px" }}>
              {STORE_NAME.toUpperCase()}
            </div>
            <div style={{ textAlign: "center", fontSize: "10px", marginBottom: "4px" }}>
              {STORE_LOCATION}
            </div>
            <div style={{ borderTop: "1px dashed #000", margin: "4px 0" }} />
            <div>Bill: {completedBill.billId}</div>
            <div>Date: {formatDateTime(completedBill.timestamp)}</div>
            <div>Mode: {completedBill.paymentMode}</div>
            {completedBill.customerName && (
              <div>Customer: {completedBill.customerName}</div>
            )}
            {completedBill.customerMobile && (
              <div>Phone: {completedBill.customerMobile}</div>
            )}
            <div style={{ borderTop: "1px dashed #000", margin: "4px 0" }} />
            {completedBill.items.map((item) => (
              <div key={item.itemId} style={{ marginBottom: "4px" }}>
                <div style={{ fontWeight: 700 }}>{item.name}</div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>
                    {item.itemId} ({item.size})
                  </span>
                  <span>{formatINR(item.finalSoldPrice)}</span>
                </div>
                {item.discount > 0 && (
                  <div style={{ fontSize: "10px" }}>
                    MRP {formatINR(item.markedPrice)} | Off {formatINR(item.discount)}
                  </div>
                )}
              </div>
            ))}
            <div style={{ borderTop: "1px dashed #000", margin: "4px 0" }} />
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>Subtotal</span>
              <span>{formatINR(completedBill.subtotal)}</span>
            </div>
            {completedBill.totalDiscount > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>Discount</span>
                <span>-{formatINR(completedBill.totalDiscount)}</span>
              </div>
            )}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontWeight: 700,
                fontSize: "14px",
                marginTop: "3px",
              }}
            >
              <span>TOTAL</span>
              <span>{formatINR(completedBill.grandTotal)}</span>
            </div>
            <div style={{ borderTop: "1px dashed #000", margin: "6px 0 4px" }} />
            <div style={{ textAlign: "center", fontWeight: 600 }}>
              Thank you for shopping!
            </div>
          </div>
        </div>

        <div className="print-hide space-y-5">
          <div className="bg-green-50 border-2 border-green-600 rounded-2xl p-5 flex items-start gap-3">
            <CheckCircle2 className="w-9 h-9 text-green-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-[26px] font-extrabold text-green-900 leading-tight">
                Bill Saved!
              </h2>
              <p className="text-[16px] font-mono font-bold text-green-800 mt-0.5">
                {completedBill.billId}
              </p>
              <p className="text-[15px] text-green-800">
                {formatDateTime(completedBill.timestamp)} ·{" "}
                <strong>{completedBill.paymentMode}</strong>
              </p>
              {(completedBill.customerName || completedBill.customerMobile) && (
                <p className="text-[15px] text-green-900 font-semibold mt-0.5">
                  {[completedBill.customerName, completedBill.customerMobile]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
            <h3 className="text-[20px] font-bold text-slate-900">
              Bill Summary ({completedBill.items.length}{" "}
              {completedBill.items.length === 1 ? "item" : "items"})
            </h3>

            <div className="divide-y divide-slate-200">
              {completedBill.items.map((item) => (
                <div
                  key={item.itemId}
                  className="py-3 flex items-start justify-between gap-3"
                >
                  <div>
                    <p className="text-[18px] font-bold text-slate-900 leading-snug">
                      {item.name}
                    </p>
                    <p className="text-[15px] text-slate-600">
                      <span className="font-mono font-bold">{item.itemId}</span> ·{" "}
                      {item.size} · {item.color}
                    </p>
                    {item.discount > 0 && (
                      <p className="text-[14px] text-amber-800 font-semibold">
                        MRP {formatINR(item.markedPrice)} − Discount{" "}
                        {formatINR(item.discount)}
                      </p>
                    )}
                  </div>
                  <p className="text-[20px] font-extrabold text-slate-900 shrink-0">
                    {formatINR(item.finalSoldPrice)}
                  </p>
                </div>
              ))}
            </div>

            <div className="border-t-2 border-slate-200 pt-3 space-y-1.5">
              <div className="flex justify-between text-[18px] text-slate-600">
                <span>Subtotal</span>
                <span>{formatINR(completedBill.subtotal)}</span>
              </div>
              {completedBill.totalDiscount > 0 && (
                <div className="flex justify-between text-[18px] text-amber-800 font-semibold">
                  <span>Discount</span>
                  <span>−{formatINR(completedBill.totalDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between text-[28px] font-extrabold text-slate-900 pt-1">
                <span>Grand Total</span>
                <span>{formatINR(completedBill.grandTotal)}</span>
              </div>
            </div>
          </div>

          {receiptMsg && (
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-300 text-blue-900 text-[16px] font-semibold text-center">
              {receiptMsg}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => handlePrintReceipt(completedBill, false)}
              className="w-full min-h-[58px] rounded-2xl bg-blue-700 hover:bg-blue-800 active:bg-blue-900 text-white text-[20px] font-extrabold flex items-center justify-center gap-2.5 shadow-sm"
            >
              <Printer className="w-6 h-6" />
              <span>Print 58mm Receipt</span>
            </button>

            {btAvailable && (
              <button
                type="button"
                onClick={() => handlePrintReceipt(completedBill, true)}
                className="w-full min-h-[52px] rounded-2xl border-2 border-blue-700 bg-white text-blue-800 hover:bg-blue-50 text-[18px] font-bold flex items-center justify-center gap-2"
              >
                <Bluetooth className="w-5 h-5" />
                <span>Direct Bluetooth Receipt (Beta)</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleNewBill}
              className="w-full min-h-[62px] rounded-2xl bg-green-700 hover:bg-green-800 active:bg-green-900 text-white text-[22px] font-extrabold shadow-sm"
            >
              New Bill
            </button>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell headerAction={headerAction}>
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleBarcodeDetected}
      />

      {/* Recent Bills Drawer */}
      {recentOpen && (
        <div
          className="print-hide fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Recent Bills"
        >
          <div className="bg-white w-full max-w-lg max-h-[82vh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2 className="text-[22px] font-extrabold text-slate-900">
                Recent Bills
              </h2>
              <button
                type="button"
                onClick={() => setRecentOpen(false)}
                aria-label="Close recent bills"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-800"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {recentLoading && (
                <p className="text-center text-[18px] text-slate-500 py-8">
                  Loading bills…
                </p>
              )}
              {!recentLoading && recentBills.length === 0 && (
                <p className="text-center text-[18px] text-slate-500 py-8">
                  No bills recorded yet.
                </p>
              )}
              {!recentLoading &&
                recentBills.map((bill) => (
                  <div
                    key={bill.billId}
                    className="border border-slate-200 rounded-2xl p-4 space-y-1.5 bg-slate-50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[15px] text-slate-800">
                        {bill.billId}
                      </span>
                      <span className="text-[20px] font-extrabold text-green-800">
                        {formatINR(bill.grandTotal)}
                      </span>
                    </div>
                    <p className="text-[14px] text-slate-600">
                      {formatDateTime(bill.timestamp)} · {bill.items.length}{" "}
                      {bill.items.length === 1 ? "item" : "items"} ·{" "}
                      <strong>{bill.paymentMode}</strong>
                    </p>
                    {(bill.customerName || bill.customerMobile) && (
                      <p className="text-[14px] text-slate-700 font-semibold">
                        {[bill.customerName, bill.customerMobile]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      <div className="print-hide space-y-5">
        <div>
          <h2 className="text-[26px] font-extrabold text-slate-900 leading-tight">
            Sales & Billing
          </h2>
          <p className="text-[16px] text-slate-600">
            Scan a sticker barcode or type its short code.
          </p>
        </div>

        {/* Scan Button + Manual SKU Fallback */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-sm">
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            disabled={lookupLoading}
            className="w-full min-h-[64px] rounded-2xl bg-blue-700 hover:bg-blue-800 active:bg-blue-900 text-white text-[22px] font-extrabold flex items-center justify-center gap-3 shadow-sm transition-colors disabled:opacity-60"
          >
            <ScanBarcode className="w-8 h-8" strokeWidth={2.5} />
            <span>Scan Barcode</span>
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              lookupAndAddItem(manualCode);
            }}
            className="flex gap-2.5"
          >
            <div className="relative flex-1">
              <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                placeholder="Type code (LC1042)"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                className="w-full min-h-[54px] pl-11 pr-3 rounded-xl border-2 border-slate-300 focus:border-blue-700 focus:outline-none text-[18px] font-mono font-bold uppercase bg-white"
              />
            </div>
            <button
              type="submit"
              disabled={lookupLoading || !manualCode.trim()}
              className="min-h-[54px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 active:bg-blue-900 disabled:bg-slate-300 disabled:text-slate-500 text-white text-[18px] font-extrabold shrink-0"
            >
              {lookupLoading ? "…" : "Add"}
            </button>
          </form>
        </div>

        {/* Instant Feedback Banner */}
        {feedback && (
          <div
            role="status"
            className={`rounded-2xl border-2 p-4 flex items-start gap-3 ${
              feedback.type === "success"
                ? "bg-green-50 border-green-600 text-green-900"
                : feedback.type === "warning"
                ? "bg-amber-50 border-amber-500 text-amber-950"
                : "bg-red-50 border-red-500 text-red-900"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-6 h-6 shrink-0 mt-0.5 text-green-700" />
            ) : (
              <AlertTriangle
                className={`w-6 h-6 shrink-0 mt-0.5 ${
                  feedback.type === "warning"
                    ? "text-amber-600"
                    : "text-red-700"
                }`}
              />
            )}
            <div className="min-w-0">
              <p className="text-[18px] font-extrabold leading-snug">
                {feedback.title}
              </p>
              {feedback.detail && (
                <p className="text-[16px] font-medium opacity-90 mt-0.5">
                  {feedback.detail}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Empty Cart State */}
        {cart.length === 0 ? (
          <div className="bg-white border-2 border-dashed border-slate-300 rounded-2xl p-8 text-center space-y-2">
            <ShoppingBag className="w-12 h-12 text-slate-400 mx-auto" />
            <p className="text-[20px] font-bold text-slate-700">
              No items in this bill yet
            </p>
            <p className="text-[16px] text-slate-500">
              Tap <strong>Scan Barcode</strong> above or enter a short code like{" "}
              <span className="font-mono font-bold">LC1001</span>.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Cart Items */}
            {cart.map((item) => (
              <div
                key={item.itemId}
                className="bg-white border-2 border-slate-200 rounded-2xl p-4 space-y-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <h3 className="text-[20px] font-extrabold text-slate-900 leading-snug">
                      {item.name}
                    </h3>
                    <p className="text-[16px] text-slate-600">
                      <span className="font-mono font-bold text-slate-800">
                        {item.itemId}
                      </span>{" "}
                      · {item.size} · {item.color}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-800 text-[15px] font-bold">
                        MRP {formatINR(item.markedPrice)}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-800 text-[14px] font-bold">
                        Qty: 1
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(item.itemId)}
                    aria-label={`Remove ${item.name}`}
                    className="min-h-[48px] px-3 rounded-xl bg-red-50 border border-red-300 text-red-700 hover:bg-red-100 active:bg-red-200 flex items-center gap-1.5 text-[15px] font-bold shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Remove</span>
                  </button>
                </div>

                {/* Discount OR Direct Final Price */}
                <div className="grid grid-cols-2 gap-3 pt-1 border-t border-slate-100">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <label
                        htmlFor={`disc-${item.itemId}`}
                        className="text-[15px] font-bold text-slate-800"
                      >
                        Discount
                      </label>
                      <div className="flex rounded-lg border border-slate-300 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => updateDiscountMode(item.itemId, "flat")}
                          className={`px-2.5 py-1 text-[14px] font-extrabold ${
                            item.discountMode === "flat"
                              ? "bg-slate-900 text-white"
                              : "bg-slate-50 text-slate-700"
                          }`}
                        >
                          ₹
                        </button>
                        <button
                          type="button"
                          onClick={() => updateDiscountMode(item.itemId, "percent")}
                          className={`px-2.5 py-1 text-[14px] font-extrabold ${
                            item.discountMode === "percent"
                              ? "bg-slate-900 text-white"
                              : "bg-slate-50 text-slate-700"
                          }`}
                        >
                          %
                        </button>
                      </div>
                    </div>
                    <input
                      id={`disc-${item.itemId}`}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={item.discountInput}
                      onChange={(e) =>
                        updateDiscount(item.itemId, e.target.value)
                      }
                      className="w-full min-h-[52px] rounded-xl border-2 border-slate-300 focus:border-blue-700 focus:outline-none px-3 text-[20px] font-bold bg-slate-50"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor={`final-${item.itemId}`}
                      className="block text-[15px] font-bold text-green-900 leading-[30px]"
                    >
                      Final Price (₹)
                    </label>
                    <input
                      id={`final-${item.itemId}`}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max={item.markedPrice}
                      step="any"
                      value={item.finalPriceInput}
                      onChange={(e) =>
                        updateFinalPrice(item.itemId, e.target.value)
                      }
                      className="w-full min-h-[52px] rounded-xl border-2 border-green-600 focus:border-green-700 focus:outline-none px-3 text-[22px] font-extrabold bg-green-50/40 text-green-950"
                    />
                  </div>
                </div>
              </div>
            ))}

            {/* Prominent + Add Another Item Button */}
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="w-full min-h-[56px] rounded-2xl border-2 border-blue-700 bg-blue-50 hover:bg-blue-100 active:bg-blue-200 text-blue-800 text-[20px] font-extrabold flex items-center justify-center gap-2 transition-colors"
            >
              <Plus className="w-6 h-6" strokeWidth={2.5} />
              <span>Add Another Item</span>
            </button>

            {/* Optional Customer Details */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-sm">
              <p className="text-[18px] font-bold text-slate-900">
                Customer Details{" "}
                <span className="text-slate-400 font-medium text-[15px]">
                  (Optional)
                </span>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="customer-name"
                    className="block text-[15px] font-bold text-slate-700"
                  >
                    Customer Name
                  </label>
                  <input
                    id="customer-name"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Optional"
                    maxLength={100}
                    className="w-full min-h-[52px] rounded-xl border-2 border-slate-300 focus:border-blue-700 focus:outline-none px-4 text-[18px] font-medium bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="customer-mobile"
                    className="block text-[15px] font-bold text-slate-700"
                  >
                    Mobile Number
                  </label>
                  <input
                    id="customer-mobile"
                    type="tel"
                    inputMode="tel"
                    value={customerMobile}
                    onChange={(e) => setCustomerMobile(e.target.value)}
                    placeholder="Optional"
                    maxLength={20}
                    className="w-full min-h-[52px] rounded-xl border-2 border-slate-300 focus:border-blue-700 focus:outline-none px-4 text-[18px] font-medium bg-white"
                  />
                </div>
              </div>
            </div>

            {/* Payment Mode Selector */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-sm">
              <p className="text-[18px] font-bold text-slate-900">
                Payment Mode
              </p>
              <div className="grid grid-cols-3 gap-2">
                {PAYMENT_MODES.map((mode) => {
                  const selected = paymentMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setPaymentMode(mode.id)}
                      className={`min-h-[54px] rounded-xl border-2 px-2 text-[16px] font-extrabold transition-colors leading-tight ${
                        selected
                          ? "bg-slate-900 border-slate-900 text-white"
                          : "bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100"
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Grand Total & Submit Bill */}
            <div className="bg-white border-2 border-slate-900 rounded-2xl p-5 space-y-4 shadow-md">
              <div className="space-y-1.5">
                <div className="flex justify-between text-[18px] text-slate-600">
                  <span>
                    Subtotal ({cart.length}{" "}
                    {cart.length === 1 ? "piece" : "pieces"})
                  </span>
                  <span className="font-bold">{formatINR(subtotal)}</span>
                </div>
                {totalDiscount > 0 && (
                  <div className="flex justify-between text-[18px] text-amber-800 font-semibold">
                    <span>Total Discount</span>
                    <span>−{formatINR(totalDiscount)}</span>
                  </div>
                )}
                <div className="flex items-baseline justify-between pt-2 border-t border-slate-200">
                  <span className="text-[22px] font-extrabold text-slate-900">
                    Grand Total
                  </span>
                  <span className="text-[32px] font-extrabold text-slate-900 leading-none">
                    {formatINR(grandTotal)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSubmitBill}
                disabled={submitting}
                className="w-full min-h-[64px] rounded-2xl bg-green-700 hover:bg-green-800 active:bg-green-900 disabled:bg-green-400 text-white text-[24px] font-extrabold shadow-sm transition-colors"
              >
                {submitting ? "Submitting Bill…" : "Submit Bill"}
              </button>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
