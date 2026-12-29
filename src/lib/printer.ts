import { LABEL_BRAND_LINE, STORE_LOCATION, STORE_NAME } from "@/lib/constants";
import { formatDateTime, formatINR } from "@/lib/utils";

/**
 * Abstracted thermal printing service for the POSiFLOW PSF-20
 * (58mm / 2-inch, 203 DPI ~8 dots/mm, 15mm × 25mm thermal stickers, dual Bluetooth + USB).
 *
 * Confirmed hardware info: Firmware V4.3.9, Full Barcode Support (AB0123456789 sample).
 *
 * Architecture:
 * - Current fallback (active): Exact CSS @page print dialog (`25mm 15mm` for labels,
 *   `58mm auto` for receipts) so labels can be saved as PDF or sent to the POSiFLOW app.
 * - Direct print (hook ready): Web Bluetooth API with TSPL / ESC-POS command builders.
 *   Drop the official POSiFLOW SDK/GATT UUIDs & command protocol into
 *   `POSIFLOW_BLE_CONFIG` and `PosiflowBluetoothPrinter` without modifying any UI code.
 */

export interface PrintableLabel {
  itemId: string;
  barcodeValue: string;
  markedPrice: number;
}

export interface PrintableReceiptItem {
  itemId: string;
  name: string;
  size: string;
  color: string;
  markedPrice: number;
  discount: number;
  finalSoldPrice: number;
}

export interface PrintableReceipt {
  billId: string;
  timestamp: string | Date;
  items: PrintableReceiptItem[];
  subtotal: number;
  totalDiscount: number;
  grandTotal: number;
  paymentMode: "UPI" | "CASH" | "CARD";
  customerName?: string;
  customerMobile?: string;
}

export interface PrintResult {
  ok: boolean;
  mode: "browser" | "bluetooth";
  message: string;
}

/**
 * Replace these UUIDs with the official POSiFLOW PSF-20 GATT service & write
 * characteristic UUIDs once confirmed by POSiFLOW developer support.
 */
export const POSIFLOW_BLE_CONFIG = {
  serviceUuid: "0000ff00-0000-1000-8000-00805f9b34fb",
  writeCharacteristicUuid: "0000ff02-0000-1000-8000-00805f9b34fb",
  labelWidthMm: 25,
  labelHeightMm: 15,
  dpi: 203,
  chunkSizeBytes: 120,
} as const;

type BluetoothDeviceLike = {
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<{
      getPrimaryService: (uuid: string) => Promise<{
        getCharacteristic: (uuid: string) => Promise<{
          writeValue: (data: BufferSource) => Promise<void>;
          writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
        }>;
      }>;
    }>;
    disconnect: () => void;
  };
};

type NavigatorWithBluetooth = Navigator & {
  bluetooth?: {
    requestDevice: (options: {
      acceptAllDevices?: boolean;
      optionalServices?: string[];
    }) => Promise<BluetoothDeviceLike>;
  };
};

export function isWebBluetoothSupported(): boolean {
  if (typeof navigator === "undefined") return false;
  return Boolean((navigator as NavigatorWithBluetooth).bluetooth);
}

/**
 * Builds raw TSPL commands for 25mm × 15mm thermal stickers at 203 DPI (~200 × 120 dots).
 * Used when printing directly via Web Bluetooth / USB in label mode.
 */
export function buildTsplLabelCommands(labels: PrintableLabel[]): Uint8Array {
  const lines: string[] = [
    `SIZE ${POSIFLOW_BLE_CONFIG.labelWidthMm} mm,${POSIFLOW_BLE_CONFIG.labelHeightMm} mm`,
    "GAP 2 mm,0 mm",
    "DIRECTION 1",
    "DENSITY 8",
    "SPEED 3",
  ];

  for (const label of labels) {
    const safeBarcode = label.barcodeValue.replace(/"/g, "");
    const safeItemId = label.itemId.replace(/"/g, "");
    const mrpText = `MRP Rs.${Math.round(label.markedPrice)}`;

    lines.push("CLS");
    // Top line: LIVANA CLOTHIQ (centered-ish inside 200 dots)
    lines.push(`TEXT 16,8,"1",0,1,1,"${LABEL_BRAND_LINE}"`);
    // Middle: Code 128 barcode (narrow=2 fits 90-module codes like LC1042 cleanly across 200 dots)
    lines.push(`BARCODE 10,28,"128",54,0,0,2,2,"${safeBarcode}"`);
    // Bottom split row: SKU left, MRP right
    lines.push(`TEXT 10,92,"1",0,1,1,"${safeItemId}"`);
    lines.push(`TEXT 98,92,"1",0,1,1,"${mrpText}"`);
    lines.push("PRINT 1,1");
  }

  return new TextEncoder().encode(lines.join("\r\n") + "\r\n");
}

/**
 * Builds raw ESC/POS commands for a 58mm receipt (~32 characters per line).
 * Used when printing directly via Web Bluetooth / USB in receipt mode.
 */
export function buildEscPosReceiptCommands(receipt: PrintableReceipt): Uint8Array {
  const ESC = "\x1b";
  const GS = "\x1d";
  const divider = "-".repeat(32);

  const lines: string[] = [
    `${ESC}@`, // Initialize
    `${ESC}a\x01`, // Center align
    `${ESC}E\x01${STORE_NAME}\n${ESC}E\x00`,
    `${STORE_LOCATION}\n`,
    `${divider}\n`,
    `${ESC}a\x00`, // Left align
    `Bill: ${receipt.billId}\n`,
    `Date: ${formatDateTime(receipt.timestamp)}\n`,
    `Mode: ${receipt.paymentMode}\n`,
    ...(receipt.customerName
      ? [`Customer: ${receipt.customerName.slice(0, 22)}\n`]
      : []),
    ...(receipt.customerMobile ? [`Phone: ${receipt.customerMobile}\n`] : []),
    `${divider}\n`,
  ];

  for (const item of receipt.items) {
    lines.push(`${item.name.slice(0, 32)}\n`);
    const left = `${item.itemId} (${item.size})`;
    const right = `Rs.${Math.round(item.finalSoldPrice)}`;
    const gap = Math.max(1, 32 - left.length - right.length);
    lines.push(`${left}${" ".repeat(gap)}${right}\n`);
    if (item.discount > 0) {
      lines.push(`  MRP Rs.${Math.round(item.markedPrice)}  Off Rs.${Math.round(item.discount)}\n`);
    }
  }

  lines.push(`${divider}\n`);
  lines.push(`Subtotal: Rs.${Math.round(receipt.subtotal)}\n`);
  if (receipt.totalDiscount > 0) {
    lines.push(`Discount: -Rs.${Math.round(receipt.totalDiscount)}\n`);
  }
  lines.push(`${ESC}E\x01TOTAL: ${formatINR(receipt.grandTotal).replace("₹", "Rs.")}\n${ESC}E\x00`);
  lines.push(`${divider}\n`);
  lines.push(`${ESC}a\x01Thank you for shopping!\n\n\n\n`);
  lines.push(`${GS}V\x41\x03`); // Partial cut if supported

  return new TextEncoder().encode(lines.join(""));
}

/**
 * Web Bluetooth direct-print hook for POSiFLOW PSF-20.
 * Ready to be wired to the official POSiFLOW SDK/protocol once provided.
 */
class PosiflowBluetoothPrinter {
  private device: BluetoothDeviceLike | null = null;
  private characteristic: {
    writeValue: (data: BufferSource) => Promise<void>;
    writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
  } | null = null;

  async connect(): Promise<void> {
    const bt = (navigator as NavigatorWithBluetooth).bluetooth;
    if (!bt) {
      throw new Error(
        "Web Bluetooth is not supported on this browser. Please use Print / Save PDF."
      );
    }

    const device = await bt.requestDevice({
      acceptAllDevices: true,
      optionalServices: [POSIFLOW_BLE_CONFIG.serviceUuid],
    });

    if (!device.gatt) {
      throw new Error("Selected Bluetooth device does not support GATT.");
    }

    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(POSIFLOW_BLE_CONFIG.serviceUuid);
    const char = await service.getCharacteristic(
      POSIFLOW_BLE_CONFIG.writeCharacteristicUuid
    );

    this.device = device;
    this.characteristic = char;
  }

  disconnect(): void {
    this.device?.gatt?.disconnect();
    this.device = null;
    this.characteristic = null;
  }

  private async writeChunked(bytes: Uint8Array): Promise<void> {
    if (!this.characteristic) {
      await this.connect();
    }
    if (!this.characteristic) {
      throw new Error("Printer characteristic is not available.");
    }

    const chunkSize = POSIFLOW_BLE_CONFIG.chunkSizeBytes;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      const chunk = bytes.slice(offset, offset + chunkSize);
      if (this.characteristic.writeValueWithoutResponse) {
        await this.characteristic.writeValueWithoutResponse(chunk);
      } else {
        await this.characteristic.writeValue(chunk);
      }
    }
  }

  async printLabels(labels: PrintableLabel[]): Promise<PrintResult> {
    const payload = buildTsplLabelCommands(labels);
    await this.writeChunked(payload);
    return {
      ok: true,
      mode: "bluetooth",
      message: `Sent ${labels.length} label(s) to POSiFLOW PSF-20.`,
    };
  }

  async printReceipt(receipt: PrintableReceipt): Promise<PrintResult> {
    const payload = buildEscPosReceiptCommands(receipt);
    await this.writeChunked(payload);
    return {
      ok: true,
      mode: "bluetooth",
      message: `Sent receipt ${receipt.billId} to POSiFLOW PSF-20.`,
    };
  }
}

export const bluetoothPrinter = new PosiflowBluetoothPrinter();

/**
 * Current primary fallback: triggers the OS print dialog using exact CSS `@page` rules
 * (`25mm 15mm` for thermal labels, `58mm auto` for thermal receipts).
 */
export function triggerBrowserPrint(mode: "labels" | "receipt"): void {
  if (typeof window === "undefined") return;

  const html = document.documentElement;
  const previousMode = html.getAttribute("data-print-mode");
  html.setAttribute("data-print-mode", mode);

  // Dynamically inject matching @page rule so label vs receipt sizing never conflicts.
  const styleId = "livana-dynamic-page-size";
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.id = styleId;
    document.head.appendChild(styleEl);
  }

  styleEl.textContent =
    mode === "labels"
      ? `@page { size: 25mm 15mm; margin: 0; }`
      : `@page { size: 58mm auto; margin: 0; }`;

  const cleanup = () => {
    if (previousMode) {
      html.setAttribute("data-print-mode", previousMode);
    } else {
      html.removeAttribute("data-print-mode");
    }
    window.removeEventListener("afterprint", cleanup);
  };

  window.addEventListener("afterprint", cleanup);

  // Allow style tag & SVG barcodes a frame to settle before print preview opens.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      window.print();
    });
  });
}

export async function printLabels(
  labels: PrintableLabel[],
  options?: { preferBluetooth?: boolean }
): Promise<PrintResult> {
  if (options?.preferBluetooth && isWebBluetoothSupported()) {
    try {
      return await bluetoothPrinter.printLabels(labels);
    } catch {
      // Fall back cleanly to browser print dialog if Bluetooth fails or is cancelled.
      triggerBrowserPrint("labels");
      return {
        ok: true,
        mode: "browser",
        message: "Bluetooth unavailable — opened Print / Save PDF view.",
      };
    }
  }

  triggerBrowserPrint("labels");
  return {
    ok: true,
    mode: "browser",
    message: "Opened 25mm × 15mm label print view.",
  };
}

export async function printReceipt(
  receipt: PrintableReceipt,
  options?: { preferBluetooth?: boolean }
): Promise<PrintResult> {
  if (options?.preferBluetooth && isWebBluetoothSupported()) {
    try {
      return await bluetoothPrinter.printReceipt(receipt);
    } catch {
      triggerBrowserPrint("receipt");
      return {
        ok: true,
        mode: "browser",
        message: "Bluetooth unavailable — opened 58mm receipt print view.",
      };
    }
  }

  triggerBrowserPrint("receipt");
  return {
    ok: true,
    mode: "browser",
    message: "Opened 58mm receipt print view.",
  };
}
