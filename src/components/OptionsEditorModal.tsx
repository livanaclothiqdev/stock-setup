"use client";

import { useEffect, useState } from "react";
import { Check, Pencil, Plus, Trash2, X, AlertCircle } from "lucide-react";

interface OptionsEditorModalProps {
  open: boolean;
  title: string;
  placeholder: string;
  values: string[];
  allowEmpty: boolean;
  onClose: () => void;
  onSave: (
    nextValues: string[],
    selectedOverride?: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

export function OptionsEditorModal({
  open,
  title,
  placeholder,
  values,
  allowEmpty,
  onClose,
  onSave,
}: OptionsEditorModalProps) {
  const [newValue, setNewValue] = useState("");
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingValue, setEditingValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setNewValue("");
    setEditingIndex(null);
    setEditingValue("");
    setError(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newValue.trim().replace(/\s+/g, " ");
    if (!cleaned) {
      setError("Please type a name first.");
      return;
    }
    if (values.some((v) => v.toLowerCase() === cleaned.toLowerCase())) {
      setError(`"${cleaned}" is already in the list.`);
      return;
    }

    setBusy(true);
    setError(null);
    const result = await onSave([...values, cleaned], cleaned);
    setBusy(false);

    if (!result.ok) {
      setError(result.error || "Could not add option.");
      return;
    }
    setNewValue("");
  }

  async function handleCommitEdit(index: number) {
    const cleaned = editingValue.trim().replace(/\s+/g, " ");
    if (!cleaned) {
      setError("Option name cannot be empty.");
      return;
    }
    const duplicate = values.some(
      (v, i) => i !== index && v.toLowerCase() === cleaned.toLowerCase()
    );
    if (duplicate) {
      setError(`"${cleaned}" is already in the list.`);
      return;
    }

    const next = values.map((v, i) => (i === index ? cleaned : v));
    setBusy(true);
    setError(null);
    const result = await onSave(next, cleaned);
    setBusy(false);

    if (!result.ok) {
      setError(result.error || "Could not update option.");
      return;
    }
    setEditingIndex(null);
    setEditingValue("");
  }

  async function handleDelete(index: number) {
    if (!allowEmpty && values.length <= 1) {
      setError("Keep at least one option.");
      return;
    }
    const next = values.filter((_, i) => i !== index);
    setBusy(true);
    setError(null);
    const result = await onSave(next);
    setBusy(false);

    if (!result.ok) {
      setError(result.error || "Could not remove option.");
    }
    if (editingIndex === index) {
      setEditingIndex(null);
      setEditingValue("");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Manage ${title}`}
    >
      <div className="bg-white w-full max-w-lg max-h-[85vh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h2 className="text-[22px] font-extrabold text-slate-900">
            Manage {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-800"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Add new form */}
        <form
          onSubmit={handleAdd}
          className="p-4 border-b border-slate-200 bg-slate-50 space-y-2.5"
        >
          <div className="flex gap-2">
            <input
              type="text"
              value={newValue}
              onChange={(e) => {
                setError(null);
                setNewValue(e.target.value);
              }}
              placeholder={placeholder}
              maxLength={60}
              disabled={busy}
              className="flex-1 min-h-[52px] rounded-xl border-2 border-slate-300 focus:border-green-700 focus:outline-none px-4 text-[18px] font-medium bg-white"
            />
            <button
              type="submit"
              disabled={busy || !newValue.trim()}
              className="min-h-[52px] px-5 rounded-xl bg-green-700 hover:bg-green-800 active:bg-green-900 disabled:bg-slate-300 disabled:text-slate-500 text-white text-[18px] font-extrabold flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-5 h-5" strokeWidth={2.5} />
              <span>Add</span>
            </button>
          </div>

          {error && (
            <div className="flex items-start gap-2 text-red-800 bg-red-50 border border-red-300 rounded-xl px-3 py-2 text-[15px] font-semibold">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-700" />
              <span>{error}</span>
            </div>
          )}
        </form>

        {/* Existing options list */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {values.length === 0 ? (
            <p className="text-center text-[16px] text-slate-500 py-6">
              No options yet. Add one above.
            </p>
          ) : (
            values.map((val, idx) => {
              const isEditing = editingIndex === idx;
              return (
                <div
                  key={`${val}-${idx}`}
                  className="flex items-center gap-2 p-2.5 rounded-2xl border border-slate-200 bg-white"
                >
                  {isEditing ? (
                    <>
                      <input
                        type="text"
                        value={editingValue}
                        onChange={(e) => setEditingValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleCommitEdit(idx);
                          }
                        }}
                        maxLength={60}
                        autoFocus
                        disabled={busy}
                        className="flex-1 min-h-[48px] rounded-xl border-2 border-blue-600 focus:outline-none px-3 text-[18px] font-semibold bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleCommitEdit(idx)}
                        disabled={busy}
                        aria-label="Save change"
                        className="min-h-[48px] min-w-[48px] rounded-xl bg-green-700 hover:bg-green-800 text-white flex items-center justify-center shrink-0"
                      >
                        <Check className="w-5 h-5" strokeWidth={2.5} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingIndex(null);
                          setEditingValue("");
                          setError(null);
                        }}
                        disabled={busy}
                        aria-label="Cancel edit"
                        className="min-h-[48px] min-w-[48px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="flex-1 px-2 text-[18px] font-bold text-slate-900 truncate">
                        {val}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingIndex(idx);
                          setEditingValue(val);
                          setError(null);
                        }}
                        disabled={busy}
                        aria-label={`Edit ${val}`}
                        className="min-h-[46px] min-w-[46px] rounded-xl bg-blue-50 border border-blue-200 text-blue-800 hover:bg-blue-100 flex items-center justify-center shrink-0"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(idx)}
                        disabled={busy || (!allowEmpty && values.length <= 1)}
                        aria-label={`Delete ${val}`}
                        className="min-h-[46px] min-w-[46px] rounded-xl bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 disabled:opacity-40 flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 bg-white">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[54px] rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-[20px] font-extrabold"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
