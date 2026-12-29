# Livana Clothiq — POS & Inventory Web App

Private, login-protected, mobile-first web app for **Livana Clothiq** (Alur, Kodakara) to track single-piece clothing inventory with Code 128 barcodes, thermal label printing on a **POSiFLOW PSF-20**, and real-time MongoDB billing.

## Features

- **PIN Auth Gate**: Every page and API route is protected behind a large-button PIN screen issuing a signed HTTP-only session cookie (30-day expiry).
- **Two-Screen Workflow** (persistent oversized bottom navigation):
  1. **Add Stock** (`/` or `/stock`): Oversized inputs, dress type/size/color chips, cost price (private) vs MRP (printed on tag), quantity stepper (creates 1 unique `StockItem` + 1 unique Code 128 barcode per piece), and instant **15×25mm** label preview + print view.
  2. **Sales / Billing** (`/billing`): Camera barcode scanner (`html5-qrcode`, Code 128) + manual SKU fallback (`LC1042`), duplicate/already-sold alerts with beep feedback, flat `₹` / `%` discount or direct final price auto-calculation, payment mode selector (PayApp/UPI, Cash, Card), atomic MongoDB bill submission, 58mm receipt print, and Recent Bills drawer.
- **Thermal Printing Abstraction** (`src/lib/printer.ts`):
  - **Active now**: Exact CSS `@page { size: 25mm 15mm; margin: 0; }` print view for saving PDFs or sending to the POSiFLOW mobile app, plus `@page { size: 58mm auto; margin: 0; }` for receipts.
  - **Hook ready**: Web Bluetooth API class with TSPL (labels) and ESC/POS (receipts) builders. Drop the official POSiFLOW PSF-20 GATT UUIDs / SDK commands into `POSIFLOW_BLE_CONFIG` in `src/lib/printer.ts` without touching any UI code.
- **AI Analytics-Ready MongoDB Schema**:
  - `items` collection (`StockItem`) — tracks `purchasePrice`, `markedPrice`, `purchaseDate`, `soldDate` ("Days on Shelf"), `supplierLocation`, `category`, `color`, `size`, `status`.
  - `bills` collection (`Bill`) — full timestamp, line-item `discount`, `finalSoldPrice`, `netProfit`, `totalProfit`, and `paymentMode`.
  - `counters` collection (`Counter`) — atomic sequential SKU (`LC1001`, `LC1002`, …) and daily bill ID (`BILL-YYYYMMDD-001`) generator.

## Local Setup

1. Install dependencies (if not already installed):
   ```bash
   npm install
   ```
2. Copy `.env.local.example` to `.env.local` and fill in your values:
   ```env
   MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/livana_clothiq?retryWrites=true&w=majority
   APP_PIN=1234
   AUTH_SECRET=<random-32-byte-hex>
   ```
   Generate a secure secret:
   ```bash
   openssl rand -hex 32
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000` (on a phone, use HTTPS via Vercel or a tunnel so the browser allows camera access for barcode scanning).

## Deploy to Vercel

1. Push this repository to GitHub / GitLab / Bitbucket and import it into Vercel.
2. Add the environment variables (`MONGODB_URI`, `APP_PIN`, `AUTH_SECRET`) in **Vercel → Settings → Environment Variables**.
3. Deploy. In MongoDB Atlas **Network Access**, allow connections from Vercel (or `0.0.0.0/0` with a strong database user password).
4. On parents' phones, open the deployed URL in Chrome (Android) or Safari (iOS) and tap **Add to Home Screen** for full-screen app behavior.

## Printing on POSiFLOW PSF-20 (15mm × 25mm Labels)

1. Tap **Print Label** after saving new stock.
2. In the OS print dialog, choose **Paper size: 25mm × 15mm** (or Save as PDF and open in the POSiFLOW mobile app).
3. Ensure **Scale: 100% / Actual size**, **Margins: None**, and **Headers & footers: Off** so the Code 128 bars stay crisp and scannable at 203 DPI.
4. Once POSiFLOW developer support shares their SDK/BLE UUIDs, update `POSIFLOW_BLE_CONFIG` in `src/lib/printer.ts`.

## Notes on Next.js Build

Remember to verify your MongoDB Atlas cluster is a replica set (all Atlas clusters are) so `POST /api/bills` uses multi-document transactions. A safe conditional atomic update fallback is also included for standalone local MongoDB instances.
