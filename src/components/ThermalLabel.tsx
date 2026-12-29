"use client";

import { useEffect, useRef } from "react";
import JsBarcode from "jsbarcode";
import { LABEL_BRAND_LINE } from "@/lib/constants";

interface ThermalLabelProps {
  itemId: string;
  barcodeValue?: string;
  markedPrice: number;
  variant: "preview" | "print";
}

/**
 * Renders the exact 15mm × 25mm (landscape: 25mm wide × 15mm tall) thermal sticker:
 *   Top Line (Small Bold): LIVANA CLOTHIQ
 *   Middle (Centered): Code 128 barcode encoding short itemId (e.g., LC1042)
 *   Bottom Row (Split): Left = LC1042, Right = MRP ₹799
 */
export function ThermalLabel({
  itemId,
  barcodeValue,
  markedPrice,
  variant,
}: ThermalLabelProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const code = (barcodeValue || itemId).trim().toUpperCase();
  const formattedMrp = `₹${Math.round(markedPrice).toLocaleString("en-IN")}`;

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !code) return;

    try {
      JsBarcode(svg, code, {
        format: "CODE128",
        displayValue: false,
        lineColor: "#000000",
        background: "#ffffff",
        width: variant === "print" ? 1.5 : 2.2,
        height: variant === "print" ? 36 : 74,
        margin: variant === "print" ? 9 : 12,
        marginTop: 0,
        marginBottom: 0,
      });

      svg.setAttribute("shape-rendering", "crispEdges");
      svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    } catch (err) {
      console.error("Failed to render barcode:", err);
    }
  }, [code, variant]);

  if (variant === "print") {
    return (
      <div className="thermal-label-physical">
        <div
          style={{
            textAlign: "center",
            fontWeight: 800,
            fontSize: "5.8pt",
            letterSpacing: "0.06em",
            lineHeight: 1.05,
            whiteSpace: "nowrap",
          }}
        >
          {LABEL_BRAND_LINE}
        </div>

        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            minHeight: 0,
            overflow: "hidden",
            margin: "0.2mm 0",
          }}
        >
          <svg
            ref={svgRef}
            style={{
              width: "100%",
              height: "8.2mm",
              display: "block",
            }}
          />
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            justifyContent: "space-between",
            fontWeight: 800,
            fontSize: "5.8pt",
            lineHeight: 1.05,
            whiteSpace: "nowrap",
            paddingLeft: "0.3mm",
            paddingRight: "0.3mm",
          }}
        >
          <span style={{ fontFamily: "monospace", letterSpacing: "0.02em" }}>
            {code}
          </span>
          <span>MRP {formattedMrp}</span>
        </div>
      </div>
    );
  }

  // On-screen high-legibility preview maintaining exact 25:15 (5:3) aspect ratio
  return (
    <div
      className="mx-auto w-full max-w-[300px] aspect-[25/15] bg-white border-2 border-dashed border-slate-400 rounded-lg p-2.5 flex flex-col justify-between shadow-sm text-black"
      aria-label={`Barcode label preview for ${code}, MRP ${formattedMrp}`}
    >
      <div className="text-center font-extrabold text-[13px] tracking-[0.08em] leading-none">
        {LABEL_BRAND_LINE}
      </div>

      <div className="flex-1 flex items-center justify-center min-h-0 my-1 overflow-hidden">
        <svg ref={svgRef} className="w-full h-full max-h-[88px] block" />
      </div>

      <div className="flex items-baseline justify-between font-extrabold text-[14px] leading-none px-1">
        <span className="font-mono tracking-wide">{code}</span>
        <span>MRP {formattedMrp}</span>
      </div>
    </div>
  );
}
