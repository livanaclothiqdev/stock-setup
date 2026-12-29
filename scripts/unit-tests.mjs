import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, ".test-build");

function compileLibModules() {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const tempTsconfigPath = path.join(OUT_DIR, "tsconfig.json");
  fs.writeFileSync(
    tempTsconfigPath,
    JSON.stringify({
      compilerOptions: {
        outDir: ".",
        rootDir: "../src/lib",
        module: "commonjs",
        target: "ES2020",
        lib: ["ES2020", "dom"],
        types: ["node"],
        moduleResolution: "bundler",
        esModuleInterop: true,
        skipLibCheck: true,
        strict: true,
        noEmit: false,
        paths: {
          "@/*": ["../src/*"],
        },
      },
      files: [
        "../src/lib/constants.ts",
        "../src/lib/auth.ts",
        "../src/lib/utils.ts",
        "../src/lib/validation.ts",
        "../src/lib/printer.ts",
      ],
    }),
    "utf8"
  );

  execFileSync(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["tsc", "-p", tempTsconfigPath],
    { cwd: ROOT, stdio: "pipe" }
  );

  // Rewrite "@/lib/..." imports to relative "./..." inside compiled CJS output.
  const entries = fs.readdirSync(OUT_DIR).filter((f) => f.endsWith(".js"));
  for (const file of entries) {
    const fullPath = path.join(OUT_DIR, file);
    const code = fs.readFileSync(fullPath, "utf8");
    const rewritten = code.replace(/require\("@\/lib\/([^"]+)"\)/g, 'require("./$1")');
    fs.writeFileSync(fullPath, rewritten, "utf8");
  }
}

compileLibModules();

const auth = require(path.join(OUT_DIR, "auth.js"));
const utils = require(path.join(OUT_DIR, "utils.js"));
const validation = require(path.join(OUT_DIR, "validation.js"));
const printer = require(path.join(OUT_DIR, "printer.js"));
const JsBarcode = require("jsbarcode");

// Ensure cleanup runs after node:test finishes
process.on("exit", () => {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
});

test("auth: verifyPinString matches exact PIN and rejects wrong PIN", () => {
  assert.equal(auth.verifyPinString("1234", "1234"), true);
  assert.equal(auth.verifyPinString(" 1234 ", "1234"), true);
  assert.equal(auth.verifyPinString("1235", "1234"), false);
  assert.equal(auth.verifyPinString("123", "1234"), false);
  assert.equal(auth.verifyPinString("", "1234"), false);
});

test("auth: createSessionToken & verifySessionToken accept valid and reject tampered", async () => {
  process.env.AUTH_SECRET = "unit-test-secret-key-at-least-32-chars";
  const token = await auth.createSessionToken();
  assert.ok(token.includes("."), "token should have payload.signature format");

  const verified = await auth.verifySessionToken(token);
  assert.ok(verified);
  assert.equal(verified.role, "owner");

  // Tamper with payload
  const [payload, sig] = token.split(".");
  const tamperedPayload = payload.slice(0, -1) + (payload.endsWith("A") ? "B" : "A");
  assert.equal(await auth.verifySessionToken(`${tamperedPayload}.${sig}`), null);

  // Tamper with signature
  const tamperedSig = sig.slice(0, -1) + (sig.endsWith("A") ? "B" : "A");
  assert.equal(await auth.verifySessionToken(`${payload}.${tamperedSig}`), null);

  // Empty / malformed
  assert.equal(await auth.verifySessionToken(""), null);
  assert.equal(await auth.verifySessionToken("not-a-token"), null);
});

test("validation: createStockSchema allows custom Dress Type and Size", () => {
  const result = validation.createStockSchema.safeParse({
    name: "Banarasi Dupatta",
    category: "Dupatta",
    color: "Gold",
    size: "2.5m",
    purchasePrice: 300,
    markedPrice: 599,
    purchaseDate: "2026-12-29",
    supplierLocation: "Surat",
    quantity: 3,
  });
  assert.equal(result.success, true);
  assert.equal(result.data.category, "Dupatta");
  assert.equal(result.data.size, "2.5m");
  assert.equal(result.data.quantity, 3);
});

test("validation: createStockSchema rejects invalid quantity or MRP", () => {
  assert.equal(
    validation.createStockSchema.safeParse({
      name: "Test",
      category: "Kurti",
      color: "Red",
      size: "M",
      purchasePrice: 100,
      markedPrice: 0,
      purchaseDate: "2026-12-29",
      quantity: 1,
    }).success,
    false
  );
  assert.equal(
    validation.createStockSchema.safeParse({
      name: "Test",
      category: "Kurti",
      color: "Red",
      size: "M",
      purchasePrice: 100,
      markedPrice: 500,
      purchaseDate: "2026-12-29",
      quantity: 150,
    }).success,
    false
  );
});

test("validation: createBillSchema treats customer fields as optional", () => {
  // Without customer details
  const withoutCustomer = validation.createBillSchema.safeParse({
    paymentMode: "UPI",
    items: [{ itemId: "LC1001", discount: 50 }],
  });
  assert.equal(withoutCustomer.success, true);
  assert.equal(withoutCustomer.data.customerName, undefined);
  assert.equal(withoutCustomer.data.customerMobile, undefined);

  // Blank strings coerced to undefined
  const blankCustomer = validation.createBillSchema.safeParse({
    paymentMode: "CASH",
    customerName: "   ",
    customerMobile: "",
    items: [{ itemId: "LC1001" }],
  });
  assert.equal(blankCustomer.success, true);
  assert.equal(blankCustomer.data.customerName, undefined);
  assert.equal(blankCustomer.data.customerMobile, undefined);

  // Valid customer details
  const withCustomer = validation.createBillSchema.safeParse({
    paymentMode: "CARD",
    customerName: "Anjali Nair",
    customerMobile: "+91 9876543210",
    items: [{ itemId: "LC1001", finalSoldPrice: 700 }],
  });
  assert.equal(withCustomer.success, true);
  assert.equal(withCustomer.data.customerName, "Anjali Nair");
  assert.equal(withCustomer.data.customerMobile, "+91 9876543210");

  // Invalid mobile number
  const badMobile = validation.createBillSchema.safeParse({
    paymentMode: "UPI",
    customerMobile: "abc-not-a-phone",
    items: [{ itemId: "LC1001" }],
  });
  assert.equal(badMobile.success, false);
});

test("validation: updateSettingsSchema validates allowed fields", () => {
  assert.equal(
    validation.updateSettingsSchema.safeParse({
      field: "categories",
      values: ["Kurti", "Gown"],
    }).success,
    true
  );
  assert.equal(
    validation.updateSettingsSchema.safeParse({
      field: "sizes",
      values: ["S", "M", "3XL"],
    }).success,
    true
  );
  assert.equal(
    validation.updateSettingsSchema.safeParse({
      field: "unknownField",
      values: ["X"],
    }).success,
    false
  );
});

test("validation: createExpenseSchema validates bookkeeping entries", () => {
  const valid = validation.createExpenseSchema.safeParse({
    name: "Cotton Kurti Bundle",
    date: "2026-12-29",
    amount: 4500,
    shop: "Lakshmi Textiles",
    place: "Kochi Broadway",
    paidBy: "Aleena",
  });
  assert.equal(valid.success, true);
  assert.equal(valid.data.amount, 4500);
  assert.equal(valid.data.shop, "Lakshmi Textiles");
  assert.equal(valid.data.paidBy, "Aleena");

  const optionalBlank = validation.createExpenseSchema.safeParse({
    name: "Carry Bags",
    date: "2026-12-29",
    amount: 250,
    shop: "   ",
    place: "",
    paidBy: "Livana Account",
  });
  assert.equal(optionalBlank.success, true);
  assert.equal(optionalBlank.data.shop, undefined);
  assert.equal(optionalBlank.data.place, undefined);
  assert.equal(optionalBlank.data.paidBy, "Livana Account");

  assert.equal(
    validation.createExpenseSchema.safeParse({
      name: "Bad Amount",
      date: "2026-12-29",
      amount: 0,
      paidBy: "Babu",
    }).success,
    false
  );

  assert.equal(
    validation.createExpenseSchema.safeParse({
      name: "Bad Payer",
      date: "2026-12-29",
      amount: 100,
      paidBy: "Someone Else",
    }).success,
    false
  );
});

test("utils: normalizeItemId, roundMoney, formatINR, getDateKeyIST", () => {
  assert.equal(utils.normalizeItemId(" lc 1042 "), "LC1042");
  assert.equal(utils.roundMoney(199.996), 200);
  assert.equal(utils.roundMoney(799 - 79.9), 719.1);
  assert.equal(utils.formatINR(799), "₹799");
  assert.equal(utils.formatINR(1250.5), "₹1,250.50");
  assert.match(utils.getDateKeyIST(new Date("2026-12-29T10:00:00Z")), /^\d{8}$/);
});

test("printer: TSPL label commands target 25mm x 15mm with Code 128", () => {
  const bytes = printer.buildTsplLabelCommands([
    { itemId: "LC1042", barcodeValue: "LC1042", markedPrice: 799 },
  ]);
  const text = new TextDecoder().decode(bytes);
  assert.match(text, /SIZE 25 mm,15 mm/);
  assert.match(text, /LIVANA CLOTHIQ/);
  assert.match(text, /BARCODE 10,28,"128"/);
  assert.match(text, /"LC1042"/);
  assert.match(text, /MRP Rs\.799/);
  assert.match(text, /PRINT 1,1/);
});

test("printer: ESC/POS receipt prints optional customer fields only when set", () => {
  const baseReceipt = {
    billId: "BILL-20261229-001",
    timestamp: "2026-12-29T11:30:00.000Z",
    items: [
      {
        itemId: "LC1042",
        name: "Rayon A-Line Kurti",
        size: "M",
        color: "Maroon",
        markedPrice: 799,
        discount: 50,
        finalSoldPrice: 749,
      },
    ],
    subtotal: 799,
    totalDiscount: 50,
    grandTotal: 749,
    paymentMode: "UPI",
  };

  const withoutCustomer = new TextDecoder().decode(
    printer.buildEscPosReceiptCommands(baseReceipt)
  );
  assert.doesNotMatch(withoutCustomer, /Customer:/);
  assert.doesNotMatch(withoutCustomer, /Phone:/);
  assert.match(withoutCustomer, /BILL-20261229-001/);

  const withCustomer = new TextDecoder().decode(
    printer.buildEscPosReceiptCommands({
      ...baseReceipt,
      customerName: "Anjali Nair",
      customerMobile: "9876543210",
    })
  );
  assert.match(withCustomer, /Customer: Anjali Nair/);
  assert.match(withCustomer, /Phone: 9876543210/);
});

test("barcode: Code 128 encodes short SKUs within 25mm thermal width", () => {
  for (const code of ["LC1001", "LC1042", "LC99999"]) {
    const target = {};
    JsBarcode(target, code, { format: "CODE128", width: 1.5, margin: 9 });
    const modules = target.encodings[0].data.length;
    assert.ok(
      modules <= 105,
      `${code} encoded to ${modules} modules (too wide for 25mm @ 203 DPI)`
    );
  }
});
