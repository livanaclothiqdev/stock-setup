"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Printer,
  Plus,
  Minus,
  AlertCircle,
  RotateCcw,
  Bluetooth,
  Tag,
  Pencil,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { OptionsEditorModal } from "@/components/OptionsEditorModal";
import { ThermalLabel } from "@/components/ThermalLabel";
import {
  CATEGORIES,
  QUICK_COLORS,
  SIZES,
  SUPPLIER_LOCATIONS,
} from "@/lib/constants";
import {
  isWebBluetoothSupported,
  printLabels,
  type PrintableLabel,
} from "@/lib/printer";
import { formatINR, getTodayIST, playFeedbackTone } from "@/lib/utils";

interface CreatedStockItem {
  itemId: string;
  barcodeValue: string;
  name: string;
  category: string;
  color: string;
  size: string;
  purchasePrice: number;
  markedPrice: number;
  purchaseDate: string;
  supplierLocation?: string;
}

type OptionField = "categories" | "sizes" | "supplierLocations";

export function AddStockClient() {
  const [categoryOptions, setCategoryOptions] = useState<string[]>([...CATEGORIES]);
  const [sizeOptions, setSizeOptions] = useState<string[]>([...SIZES]);
  const [supplierOptions, setSupplierOptions] = useState<string[]>([
    ...SUPPLIER_LOCATIONS,
  ]);
  const [editingField, setEditingField] = useState<OptionField | null>(null);

  const [name, setName] = useState("");
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [color, setColor] = useState("Black");
  const [size, setSize] = useState<string>("M");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [markedPrice, setMarkedPrice] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(() => getTodayIST());
  const [supplierLocation, setSupplierLocation] = useState<string>("Kochi Broadway");
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/settings")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.options) return;
        const { categories, sizes, supplierLocations } = data.options;
        if (Array.isArray(categories) && categories.length > 0) {
          setCategoryOptions(categories);
          setCategory((prev) =>
            categories.includes(prev) ? prev : categories[0]
          );
        }
        if (Array.isArray(sizes) && sizes.length > 0) {
          setSizeOptions(sizes);
          setSize((prev) => (sizes.includes(prev) ? prev : sizes[0]));
        }
        if (Array.isArray(supplierLocations)) {
          setSupplierOptions(supplierLocations);
          setSupplierLocation((prev) =>
            !prev || supplierLocations.includes(prev) ? prev : ""
          );
        }
      })
      .catch(() => {
        // Keep built-in defaults if settings cannot be fetched yet
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function saveOptionList(
    field: OptionField,
    nextValues: string[],
    selectedOverride?: string
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field, values: nextValues }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.options) {
        return { ok: false, error: data.error || "Could not save options." };
      }

      const { categories, sizes, supplierLocations } = data.options;
      setCategoryOptions(categories);
      setSizeOptions(sizes);
      setSupplierOptions(supplierLocations);

      if (field === "categories") {
        setCategory((prev) =>
          selectedOverride && categories.includes(selectedOverride)
            ? selectedOverride
            : categories.includes(prev)
            ? prev
            : categories[0] || ""
        );
      } else if (field === "sizes") {
        setSize((prev) =>
          selectedOverride && sizes.includes(selectedOverride)
            ? selectedOverride
            : sizes.includes(prev)
            ? prev
            : sizes[0] || ""
        );
      } else if (field === "supplierLocations") {
        setSupplierLocation((prev) =>
          selectedOverride && supplierLocations.includes(selectedOverride)
            ? selectedOverride
            : supplierLocations.includes(prev)
            ? prev
            : ""
        );
      }

      return { ok: true };
    } catch {
      return { ok: false, error: "Network error. Please try again." };
    }
  }

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedItems, setSavedItems] = useState<CreatedStockItem[] | null>(null);
  const [printMessage, setPrintMessage] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPrintMessage(null);

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setError("Please enter the item name (e.g., Rayon A-Line Kurti).");
      return;
    }

    const costNum = Number(purchasePrice);
    const mrpNum = Number(markedPrice);

    if (purchasePrice === "" || Number.isNaN(costNum) || costNum < 0) {
      setError("Please enter a valid cost price.");
      return;
    }
    if (markedPrice === "" || Number.isNaN(mrpNum) || mrpNum < 1) {
      setError("Please enter a valid MRP.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          category,
          color: color.trim() || "Other",
          size,
          purchasePrice: costNum,
          markedPrice: mrpNum,
          purchaseDate,
          supplierLocation: supplierLocation.trim() || undefined,
          quantity,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not save item. Please try again.");
        playFeedbackTone("error");
        return;
      }

      setSavedItems(data.items || []);
      playFeedbackTone("success");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("Network error. Please check your internet and try again.");
      playFeedbackTone("error");
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePrint(preferBluetooth = false) {
    if (!savedItems || savedItems.length === 0) return;
    setPrinting(true);
    setPrintMessage(null);

    const labels: PrintableLabel[] = savedItems.map((item) => ({
      itemId: item.itemId,
      barcodeValue: item.barcodeValue,
      markedPrice: item.markedPrice,
    }));

    try {
      const result = await printLabels(labels, { preferBluetooth });
      setPrintMessage(result.message);
    } finally {
      setPrinting(false);
    }
  }

  function handleAddNext() {
    // Retain purchaseDate and supplierLocation for fast bulk entry
    setSavedItems(null);
    setPrintMessage(null);
    setError(null);
    setName("");
    setPurchasePrice("");
    setMarkedPrice("");
    setQuantity(1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const btAvailable = typeof window !== "undefined" && isWebBluetoothSupported();

  // After Save: Dedicated Label Preview & Print Screen
  if (savedItems && savedItems.length > 0) {
    const first = savedItems[0];
    return (
      <AppShell>
        {/* Print-only portal: exact 25mm × 15mm pages, one label per piece */}
        <div className="print-only-labels" aria-hidden="true">
          {savedItems.map((item) => (
            <ThermalLabel
              key={item.itemId}
              itemId={item.itemId}
              barcodeValue={item.barcodeValue}
              markedPrice={item.markedPrice}
              variant="print"
            />
          ))}
        </div>

        <div className="print-hide space-y-5">
          <div className="bg-green-50 border-2 border-green-600 rounded-2xl p-4 flex items-start gap-3">
            <CheckCircle2 className="w-8 h-8 text-green-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-[24px] font-extrabold text-green-900 leading-tight">
                {savedItems.length === 1
                  ? "Saved! Ready to Print"
                  : `${savedItems.length} Pieces Saved!`}
              </h2>
              <p className="text-[18px] text-green-800 mt-0.5">
                {first.name} · {first.size} · {first.color} · MRP{" "}
                <strong>{formatINR(first.markedPrice)}</strong>
              </p>
            </div>
          </div>

          {/* Label Previews */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Tag className="w-5 h-5 text-slate-600" />
                <h3 className="text-[20px] font-bold text-slate-900">
                  15×25mm Sticker Preview
                </h3>
              </div>
              <span className="text-[14px] font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                {savedItems.length} {savedItems.length === 1 ? "tag" : "tags"}
              </span>
            </div>

            <div className="space-y-4 max-h-[380px] overflow-y-auto py-1">
              {savedItems.map((item) => (
                <div key={item.itemId} className="space-y-1.5">
                  <ThermalLabel
                    itemId={item.itemId}
                    barcodeValue={item.barcodeValue}
                    markedPrice={item.markedPrice}
                    variant="preview"
                  />
                  <p className="text-center text-[15px] font-semibold text-slate-500">
                    Code: <span className="font-mono font-bold text-slate-800">{item.itemId}</span>
                  </p>
                </div>
              ))}
            </div>

            <p className="text-[14px] text-slate-500 text-center">
              Print view uses exact <strong>25mm × 15mm</strong> sticker size. Save as
              PDF or send to the POSiFLOW app.
            </p>
          </div>

          {printMessage && (
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-300 text-blue-900 text-[16px] font-semibold text-center">
              {printMessage}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => handlePrint(false)}
              disabled={printing}
              className="w-full min-h-[60px] rounded-2xl bg-blue-700 hover:bg-blue-800 active:bg-blue-900 text-white text-[22px] font-extrabold flex items-center justify-center gap-3 shadow-sm transition-colors disabled:opacity-60"
            >
              <Printer className="w-7 h-7" />
              <span>
                {savedItems.length === 1
                  ? "Print Label"
                  : `Print All ${savedItems.length} Labels`}
              </span>
            </button>

            {btAvailable && (
              <button
                type="button"
                onClick={() => handlePrint(true)}
                disabled={printing}
                className="w-full min-h-[54px] rounded-2xl border-2 border-blue-700 bg-white text-blue-800 hover:bg-blue-50 text-[18px] font-bold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
              >
                <Bluetooth className="w-5 h-5" />
                <span>Direct Bluetooth Print (Beta)</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleAddNext}
              className="w-full min-h-[60px] rounded-2xl bg-green-700 hover:bg-green-800 active:bg-green-900 text-white text-[22px] font-extrabold flex items-center justify-center gap-2.5 shadow-sm transition-colors"
            >
              <RotateCcw className="w-6 h-6" />
              <span>OK / Add Next</span>
            </button>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="print-hide space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[26px] font-extrabold text-slate-900 leading-tight">
              Add New Stock
            </h2>
            <p className="text-[16px] text-slate-600">
              Fill item details to make a barcode sticker.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-4 rounded-2xl bg-red-50 border-2 border-red-400 text-red-900 text-[18px] font-semibold"
            >
              <AlertCircle className="w-6 h-6 shrink-0 mt-0.5 text-red-700" />
              <span>{error}</span>
            </div>
          )}

          {/* Item Name */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 shadow-sm">
            <label
              htmlFor="item-name"
              className="block text-[18px] font-bold text-slate-900"
            >
              Item Name
            </label>
            <input
              id="item-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Rayon A-Line Kurti"
              className="w-full min-h-[54px] rounded-xl border-2 border-slate-300 focus:border-green-700 focus:outline-none px-4 text-[18px] font-medium bg-white"
            />
          </div>

          {/* Category Chips */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[18px] font-bold text-slate-900">Dress Type</p>
              <button
                type="button"
                onClick={() => setEditingField("categories")}
                className="min-h-[40px] px-3 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 flex items-center gap-1.5 text-[14px] font-bold"
              >
                <Pencil className="w-4 h-4" />
                <span>Add / Edit</span>
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {categoryOptions.map((cat) => {
                const selected = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`min-h-[52px] px-2 rounded-xl border-2 text-[17px] font-bold transition-colors leading-tight ${
                      selected
                        ? "bg-green-700 border-green-700 text-white shadow-sm"
                        : "bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100"
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Size Chips */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[18px] font-bold text-slate-900">Size</p>
              <button
                type="button"
                onClick={() => setEditingField("sizes")}
                className="min-h-[40px] px-3 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 flex items-center gap-1.5 text-[14px] font-bold"
              >
                <Pencil className="w-4 h-4" />
                <span>Add / Edit</span>
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2.5">
              {sizeOptions.map((sz) => {
                const selected = size === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setSize(sz)}
                    className={`min-h-[52px] px-2 rounded-xl border-2 text-[17px] font-bold transition-colors leading-tight ${
                      sz.length > 6 ? "col-span-2" : ""
                    } ${
                      selected
                        ? "bg-green-700 border-green-700 text-white shadow-sm"
                        : "bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100"
                    }`}
                  >
                    {sz}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Color Quick-Select + Custom Input */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-sm">
            <label
              htmlFor="item-color"
              className="block text-[18px] font-bold text-slate-900"
            >
              Color
            </label>
            <input
              id="item-color"
              type="text"
              required
              value={color}
              onChange={(e) => setColor(e.target.value)}
              placeholder="Choose below or type color"
              className="w-full min-h-[52px] rounded-xl border-2 border-slate-300 focus:border-green-700 focus:outline-none px-4 text-[18px] font-medium bg-white"
            />
            <div className="flex flex-wrap gap-2">
              {QUICK_COLORS.map((c) => {
                const selected =
                  color.trim().toLowerCase() === c.name.toLowerCase();
                return (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => setColor(c.name)}
                    className={`min-h-[44px] px-3.5 rounded-full border-2 flex items-center gap-2 text-[16px] font-bold transition-colors ${
                      selected
                        ? "border-green-700 bg-green-50 text-green-900"
                        : "border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100"
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full border border-slate-300 shrink-0"
                      style={{ backgroundColor: c.hex }}
                    />
                    <span>{c.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Prices: Cost Price (Private) & MRP (On Tag) */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4 shadow-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="purchase-price"
                  className="block text-[18px] font-bold text-slate-900"
                >
                  Cost Price (₹)
                </label>
                <input
                  id="purchase-price"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  required
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(e.target.value)}
                  placeholder="Private (for profit)"
                  className="w-full min-h-[56px] rounded-xl border-2 border-slate-300 focus:border-green-700 focus:outline-none px-4 text-[22px] font-bold bg-white"
                />
                <p className="text-[13px] text-slate-500 font-medium">
                  Hidden from tag — used for profit tracking
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="marked-price"
                  className="block text-[18px] font-bold text-slate-900"
                >
                  MRP (₹)
                </label>
                <input
                  id="marked-price"
                  type="number"
                  inputMode="decimal"
                  min="1"
                  step="any"
                  required
                  value={markedPrice}
                  onChange={(e) => setMarkedPrice(e.target.value)}
                  placeholder="Printed on sticker"
                  className="w-full min-h-[56px] rounded-xl border-2 border-green-600 focus:border-green-700 focus:outline-none px-4 text-[22px] font-extrabold bg-green-50/40"
                />
                <p className="text-[13px] text-green-800 font-semibold">
                  Shown as bold MRP on sticker
                </p>
              </div>
            </div>
          </div>

          {/* Quantity Stepper */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 shadow-sm">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[18px] font-bold text-slate-900">
                  Quantity (Pieces)
                </p>
                <p className="text-[14px] text-slate-500">
                  Each piece gets its own unique barcode.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="w-[52px] h-[52px] rounded-xl border-2 border-slate-300 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 flex items-center justify-center text-slate-900"
                >
                  <Minus className="w-6 h-6" strokeWidth={2.5} />
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={100}
                  value={quantity}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (Number.isNaN(v)) setQuantity(1);
                    else setQuantity(Math.min(100, Math.max(1, v)));
                  }}
                  aria-label="Quantity"
                  className="w-16 min-h-[52px] rounded-xl border-2 border-slate-300 text-center text-[24px] font-extrabold bg-white"
                />
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => setQuantity((q) => Math.min(100, q + 1))}
                  className="w-[52px] h-[52px] rounded-xl border-2 border-slate-300 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 flex items-center justify-center text-slate-900"
                >
                  <Plus className="w-6 h-6" strokeWidth={2.5} />
                </button>
              </div>
            </div>
          </div>

          {/* Purchase Date & Supplier Location */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4 shadow-sm">
            <div className="space-y-1.5">
              <label
                htmlFor="purchase-date"
                className="block text-[18px] font-bold text-slate-900"
              >
                Purchase Date
              </label>
              <input
                id="purchase-date"
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full min-h-[52px] rounded-xl border-2 border-slate-300 focus:border-green-700 focus:outline-none px-4 text-[18px] font-semibold bg-white"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[18px] font-bold text-slate-900">
                  Supplier Location{" "}
                  <span className="text-slate-400 font-medium text-[15px]">
                    (Optional)
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => setEditingField("supplierLocations")}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 flex items-center gap-1.5 text-[14px] font-bold shrink-0"
                >
                  <Pencil className="w-4 h-4" />
                  <span>Add / Edit</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {supplierOptions.map((loc) => {
                  const selected = supplierLocation === loc;
                  return (
                    <button
                      key={loc}
                      type="button"
                      onClick={() =>
                        setSupplierLocation(selected ? "" : loc)
                      }
                      className={`min-h-[48px] px-4 rounded-xl border-2 text-[16px] font-bold transition-colors ${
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
            </div>
          </div>

          {/* Oversized Primary Save Button */}
          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[64px] rounded-2xl bg-green-700 hover:bg-green-800 active:bg-green-900 disabled:bg-green-400 text-white text-[22px] font-extrabold shadow-md transition-colors"
          >
            {submitting
              ? "Saving & Making Barcode…"
              : quantity > 1
              ? `Save & Generate ${quantity} Barcodes`
              : "Save & Generate Barcode"}
          </button>
        </form>
      </div>

      <OptionsEditorModal
        open={editingField === "categories"}
        title="Dress Types"
        placeholder="e.g., Churidar, Dupatta, Gown"
        values={categoryOptions}
        allowEmpty={false}
        onClose={() => setEditingField(null)}
        onSave={(next, override) =>
          saveOptionList("categories", next, override)
        }
      />

      <OptionsEditorModal
        open={editingField === "sizes"}
        title="Sizes"
        placeholder="e.g., 3XL, 42, 44"
        values={sizeOptions}
        allowEmpty={false}
        onClose={() => setEditingField(null)}
        onSave={(next, override) => saveOptionList("sizes", next, override)}
      />

      <OptionsEditorModal
        open={editingField === "supplierLocations"}
        title="Supplier Locations"
        placeholder="e.g., Surat, Thrissur, Ernakulam"
        values={supplierOptions}
        allowEmpty={true}
        onClose={() => setEditingField(null)}
        onSave={(next, override) =>
          saveOptionList("supplierLocations", next, override)
        }
      />
    </AppShell>
  );
}
