"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, X, AlertTriangle } from "lucide-react";

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}

export function BarcodeScannerModal({
  open,
  onClose,
  onDetected,
}: BarcodeScannerModalProps) {
  const scannerRef = useRef<{
    stop: () => Promise<void>;
    clear: () => void;
  } | null>(null);
  const handledRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);

  useEffect(() => {
    if (!open) return;

    handledRef.current = false;
    setError(null);
    setStarting(true);

    let cancelled = false;
    const regionId = "livana-barcode-scanner-region";

    async function startScanner() {
      try {
        const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import(
          "html5-qrcode"
        );

        if (cancelled) return;

        const scanner = new Html5Qrcode(regionId, {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.EAN_13,
          ],
          verbose: false,
        });

        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: "environment" },
          {
            fps: 12,
            qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
              const width = Math.min(Math.floor(viewfinderWidth * 0.86), 340);
              const height = Math.min(Math.floor(viewfinderHeight * 0.55), 180);
              return { width: Math.max(width, 200), height: Math.max(height, 110) };
            },
            aspectRatio: 1.5,
          },
          (decodedText: string) => {
            if (handledRef.current || cancelled) return;
            const cleaned = decodedText.trim().toUpperCase();
            if (!cleaned) return;
            handledRef.current = true;
            scanner
              .stop()
              .catch(() => undefined)
              .finally(() => {
                onDetected(cleaned);
              });
          },
          () => {
            // Frame had no readable barcode — normal during scanning
          }
        );

        if (!cancelled) {
          setStarting(false);
        }
      } catch (err) {
        if (cancelled) return;
        console.error("Camera scanner error:", err);
        setStarting(false);
        setError(
          "Could not open the camera. Allow camera permission in your browser, or close this and type the short code (like LC1042)."
        );
      }
    }

    startScanner();

    return () => {
      cancelled = true;
      const instance = scannerRef.current;
      scannerRef.current = null;
      if (instance) {
        instance
          .stop()
          .catch(() => undefined)
          .finally(() => {
            try {
              instance.clear();
            } catch {
              // Ignore clear errors after unmount
            }
          });
      }
    };
  }, [open, onDetected]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/90 flex flex-col justify-between p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Scan barcode"
    >
      <div className="max-w-lg w-full mx-auto flex items-center justify-between text-white">
        <div className="flex items-center gap-2.5">
          <Camera className="w-6 h-6 text-blue-400" />
          <h2 className="text-[22px] font-bold">Scan Tag Barcode</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close scanner"
          className="min-h-[48px] min-w-[48px] rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center text-white"
        >
          <X className="w-6 h-6" />
        </button>
      </div>

      <div className="max-w-lg w-full mx-auto flex-1 flex flex-col items-center justify-center my-4">
        <div className="w-full rounded-2xl overflow-hidden bg-black border-2 border-blue-400 shadow-xl min-h-[260px] flex flex-col items-center justify-center relative">
          <div id="livana-barcode-scanner-region" className="w-full" />

          {starting && !error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 text-white p-6 text-center gap-3">
              <div className="w-10 h-10 border-4 border-blue-400 border-t-transparent rounded-full animate-spin" />
              <p className="text-[18px] font-semibold">Starting camera…</p>
            </div>
          )}

          {error && (
            <div className="p-6 text-center space-y-3 bg-slate-900 text-white w-full">
              <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
              <p className="text-[18px] leading-snug">{error}</p>
            </div>
          )}
        </div>

        <p className="text-white/90 text-[18px] font-medium text-center mt-4">
          Hold the sticker flat inside the box in good light.
        </p>
      </div>

      <div className="max-w-lg w-full mx-auto">
        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[56px] rounded-2xl bg-white text-slate-900 text-[20px] font-extrabold hover:bg-slate-100 active:bg-slate-200"
        >
          Close / Type Code Manually
        </button>
      </div>
    </div>
  );
}
