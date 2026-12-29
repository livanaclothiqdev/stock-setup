import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * End-to-end API + MongoDB smoke test for Livana Clothiq POS.
 *
 * Prerequisites:
 *   1. Add real MONGODB_URI (and APP_PIN) to .env.local
 *   2. Run `npm run dev` (or `npm run start`) in another terminal
 *   3. Run `npm run test:smoke`
 *
 * Optional flags:
 *   --base-url=http://localhost:3000   (default)
 *   --cleanup                          Deletes test items/bills from MongoDB after passing
 */

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvLocal();

const args = process.argv.slice(2);
const baseUrlArg = args.find((a) => a.startsWith("--base-url="));
const BASE_URL = (baseUrlArg ? baseUrlArg.split("=")[1] : "http://localhost:3000").replace(
  /\/+$/,
  ""
);
const SHOULD_CLEANUP = args.includes("--cleanup");
const APP_PIN = process.env.APP_PIN || "1234";

let cookieHeader = "";
const createdItemIds = [];
const createdBillIds = [];
let originalSettings = null;
let passed = 0;
let failed = 0;

function extractCookie(res) {
  const setCookie = res.headers.getSetCookie
    ? res.headers.getSetCookie()
    : [res.headers.get("set-cookie")].filter(Boolean);
  for (const raw of setCookie) {
    const pair = raw.split(";")[0];
    if (pair && pair.startsWith("lc_session=")) {
      cookieHeader = pair;
    }
  }
}

async function api(route, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(cookieHeader ? { Cookie: cookieHeader } : {}),
    ...(options.headers || {}),
  };
  const res = await fetch(`${BASE_URL}${route}`, { ...options, headers });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { res, json, text };
}

async function runCheck(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function cleanupMongo() {
  const uri = process.env.MONGODB_URI;
  if (!uri || uri.includes("<username>")) return;

  const mongoose = (await import("mongoose")).default;
  await mongoose.connect(uri);
  try {
    if (createdItemIds.length > 0) {
      await mongoose.connection
        .collection("items")
        .deleteMany({ itemId: { $in: createdItemIds } });
    }
    if (createdBillIds.length > 0) {
      await mongoose.connection
        .collection("bills")
        .deleteMany({ billId: { $in: createdBillIds } });
    }
    console.log(
      `Cleaned up ${createdItemIds.length} test item(s) and ${createdBillIds.length} test bill(s).`
    );
  } finally {
    await mongoose.disconnect();
  }
}

async function main() {
  console.log(`\nLivana Clothiq smoke tests -> ${BASE_URL}\n`);

  // Check MongoDB env status before hitting endpoints
  if (
    !process.env.MONGODB_URI ||
    process.env.MONGODB_URI.includes("<username>") ||
    process.env.MONGODB_URI.includes("<cluster>")
  ) {
    console.error(
      "MONGODB_URI in .env.local still looks like a placeholder.\n" +
        "Add your real MongoDB Atlas connection string, start `npm run dev`, and re-run `npm run test:smoke`."
    );
    process.exit(1);
  }

  // 0. Health check / MongoDB ping
  await runCheck("GET /api/health confirms MongoDB connection", async () => {
    const { res, json } = await api("/api/health");
    assert.equal(res.status, 200, json?.db || "Database health check failed");
    assert.equal(json.status, "ok");
    assert.equal(json.db, "connected");
  });

  // 1. Auth gate blocks unauthenticated requests
  await runCheck("Unauthenticated GET /api/bills/recent returns 401", async () => {
    const { res } = await api("/api/bills/recent");
    assert.equal(res.status, 401);
  });

  // 2. Wrong PIN rejected
  await runCheck("Wrong PIN returns 401", async () => {
    const { res } = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ pin: "__wrong_pin__" }),
    });
    assert.equal(res.status, 401);
  });

  // 3. Correct PIN issues session cookie
  await runCheck("Valid PIN logs in and sets session cookie", async () => {
    const { res } = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ pin: APP_PIN }),
    });
    assert.equal(res.status, 200);
    extractCookie(res);
    assert.ok(cookieHeader.startsWith("lc_session="));
  });

  // 4. Settings GET + PUT custom Dress Type / Size / Supplier Location
  await runCheck("GET /api/settings returns option lists", async () => {
    const { res, json } = await api("/api/settings");
    assert.equal(res.status, 200, json?.error);
    assert.ok(Array.isArray(json.options.categories));
    assert.ok(Array.isArray(json.options.sizes));
    assert.ok(Array.isArray(json.options.supplierLocations));
    originalSettings = json.options;
  });

  await runCheck("PUT /api/settings saves custom category & restores it", async () => {
    const tempCat = "SmokeTestDress";
    const { res, json } = await api("/api/settings", {
      method: "PUT",
      body: JSON.stringify({
        field: "categories",
        values: [...originalSettings.categories, tempCat],
      }),
    });
    assert.equal(res.status, 200, json?.error);
    assert.ok(json.options.categories.includes(tempCat));
  });

  // 5. Create 2 stock items using custom category
  let item1 = null;
  let item2 = null;
  await runCheck("POST /api/stock creates 2 unique pieces", async () => {
    const { res, json } = await api("/api/stock", {
      method: "POST",
      body: JSON.stringify({
        name: "Smoke Test Kurti",
        category: "SmokeTestDress",
        color: "Maroon",
        size: originalSettings.sizes[0],
        purchasePrice: 400,
        markedPrice: 800,
        purchaseDate: "2026-12-29",
        supplierLocation: originalSettings.supplierLocations[0] || "Other",
        quantity: 2,
      }),
    });
    assert.equal(res.status, 201, json?.error);
    assert.equal(json.items.length, 2);
    [item1, item2] = json.items;
    assert.notEqual(item1.itemId, item2.itemId);
    createdItemIds.push(item1.itemId, item2.itemId);
  });

  // Restore original settings right after testing custom category
  if (originalSettings) {
    await api("/api/settings", {
      method: "PUT",
      body: JSON.stringify({
        field: "categories",
        values: originalSettings.categories,
      }),
    });
  }

  // 6. Lookup item
  await runCheck("GET /api/stock/[itemId] returns IN_STOCK", async () => {
    const { res, json } = await api(`/api/stock/${encodeURIComponent(item1.itemId)}`);
    assert.equal(res.status, 200, json?.error);
    assert.equal(json.item.status, "IN_STOCK");
  });

  await runCheck("GET /api/stock/LC000000 returns 404", async () => {
    const { res } = await api("/api/stock/LC000000");
    assert.equal(res.status, 404);
  });

  // 7. Submit bill WITH optional customer details + discount
  await runCheck("POST /api/bills saves bill with customer details & profit", async () => {
    const { res, json } = await api("/api/bills", {
      method: "POST",
      body: JSON.stringify({
        paymentMode: "UPI",
        customerName: "Test Customer",
        customerMobile: "9876543210",
        items: [{ itemId: item1.itemId, discount: 50 }],
      }),
    });
    assert.equal(res.status, 201, json?.error);
    assert.equal(json.bill.grandTotal, 750);
    assert.equal(json.bill.totalProfit, 350);
    assert.equal(json.bill.customerName, "Test Customer");
    assert.equal(json.bill.customerMobile, "9876543210");
    createdBillIds.push(json.bill.billId);
  });

  // 8. Submit bill WITHOUT customer details
  await runCheck("POST /api/bills works with blank optional customer fields", async () => {
    const { res, json } = await api("/api/bills", {
      method: "POST",
      body: JSON.stringify({
        paymentMode: "CASH",
        items: [{ itemId: item2.itemId, finalSoldPrice: 700 }],
      }),
    });
    assert.equal(res.status, 201, json?.error);
    assert.equal(json.bill.grandTotal, 700);
    assert.equal(json.bill.totalDiscount, 100);
    assert.equal(json.bill.totalProfit, 300);
    assert.equal(json.bill.customerName, undefined);
    createdBillIds.push(json.bill.billId);
  });

  // 9. Double-sell protection
  await runCheck("POST /api/bills blocks already-sold item with 409", async () => {
    const { res } = await api("/api/bills", {
      method: "POST",
      body: JSON.stringify({
        paymentMode: "CARD",
        items: [{ itemId: item1.itemId, discount: 0 }],
      }),
    });
    assert.equal(res.status, 409);
  });

  // 10. Recent bills contains our new bills
  await runCheck("GET /api/bills/recent lists newly created bills", async () => {
    const { res, json } = await api("/api/bills/recent");
    assert.equal(res.status, 200, json?.error);
    const ids = new Set(json.bills.map((b) => b.billId));
    for (const id of createdBillIds) {
      assert.ok(ids.has(id), `Expected ${id} in recent bills`);
    }
  });

  // 10b. Today's sales includes our newly created bills
  await runCheck("GET /api/bills/today returns today's sales summary & bills", async () => {
    const { res, json } = await api("/api/bills/today");
    assert.equal(res.status, 200, json?.error);
    assert.ok(Array.isArray(json.bills));
    assert.ok(json.summary.totalSales >= 1450);
    const ids = new Set(json.bills.map((b) => b.billId));
    for (const id of createdBillIds) {
      assert.ok(ids.has(id), `Expected ${id} in today's sales`);
    }
  });

  // 11. Bookkeeping create -> list -> delete
  let createdExpenseId = null;
  await runCheck("POST /api/expenses creates bookkeeping entry", async () => {
    const { res, json } = await api("/api/expenses", {
      method: "POST",
      body: JSON.stringify({
        name: "Smoke Test Carry Bags",
        date: "2026-12-29",
        amount: 350,
        shop: "Test Shop",
        place: "Alur",
        paidBy: "Amal",
      }),
    });
    assert.equal(res.status, 201, json?.error);
    assert.equal(json.entry.amount, 350);
    assert.equal(json.entry.paidBy, "Amal");
    createdExpenseId = json.entry.id;
  });

  await runCheck("GET /api/expenses lists entry and summary", async () => {
    const { res, json } = await api("/api/expenses");
    assert.equal(res.status, 200, json?.error);
    assert.ok(json.entries.some((e) => e.id === createdExpenseId));
  });

  await runCheck("DELETE /api/expenses/[id] removes test entry", async () => {
    const { res } = await api(`/api/expenses/${encodeURIComponent(createdExpenseId)}`, {
      method: "DELETE",
    });
    assert.equal(res.status, 200);
  });

  // 12. Logout clears cookie
  await runCheck("POST /api/auth/logout clears session", async () => {
    const { res } = await api("/api/auth/logout", { method: "POST" });
    assert.equal(res.status, 200);
    cookieHeader = "";
    const check = await api("/api/bills/recent");
    assert.equal(check.res.status, 401);
  });

  if (SHOULD_CLEANUP) {
    await cleanupMongo();
  }

  console.log(`\nDone: ${passed} passed, ${failed} failed.\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error("Smoke test crashed:", err);
  process.exit(1);
});
