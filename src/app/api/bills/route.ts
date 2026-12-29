import mongoose from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/api-auth";
import { connectToDatabase } from "@/lib/mongodb";
import { Bill, type IBill, type IBillItem } from "@/lib/models/Bill";
import { reserveSequenceRange } from "@/lib/models/Counter";
import { StockItem, type IStockItem } from "@/lib/models/StockItem";
import { getDateKeyIST, normalizeItemId, roundMoney } from "@/lib/utils";
import { createBillSchema } from "@/lib/validation";

class BillConflictError extends Error {
  status: number;
  details: Record<string, unknown>;
  constructor(
    message: string,
    status: number,
    details: Record<string, unknown> = {}
  ) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function buildBillFromItems(
  dbItems: IStockItem[],
  requestedById: Map<string, { discount?: number; finalSoldPrice?: number }>,
  billId: string,
  timestamp: Date,
  paymentMode: "UPI" | "CASH" | "CARD",
  customerName?: string,
  customerMobile?: string
): IBill {
  const billItems: IBillItem[] = dbItems.map((dbItem) => {
    const req = requestedById.get(dbItem.itemId) || {};
    const markedPrice = roundMoney(dbItem.markedPrice);
    const purchasePrice = roundMoney(dbItem.purchasePrice);

    let discount = 0;
    let finalSoldPrice = markedPrice;

    if (typeof req.finalSoldPrice === "number") {
      finalSoldPrice = roundMoney(Math.max(0, Math.min(req.finalSoldPrice, markedPrice)));
      discount = roundMoney(Math.max(0, markedPrice - finalSoldPrice));
    } else if (typeof req.discount === "number") {
      discount = roundMoney(Math.max(0, Math.min(req.discount, markedPrice)));
      finalSoldPrice = roundMoney(Math.max(0, markedPrice - discount));
    }

    const netProfit = roundMoney(finalSoldPrice - purchasePrice);

    return {
      itemId: dbItem.itemId,
      name: dbItem.name,
      category: dbItem.category,
      color: dbItem.color,
      size: dbItem.size,
      purchasePrice,
      markedPrice,
      discount,
      finalSoldPrice,
      netProfit,
    };
  });

  const subtotal = roundMoney(billItems.reduce((sum, i) => sum + i.markedPrice, 0));
  const totalDiscount = roundMoney(billItems.reduce((sum, i) => sum + i.discount, 0));
  const grandTotal = roundMoney(billItems.reduce((sum, i) => sum + i.finalSoldPrice, 0));
  const totalProfit = roundMoney(billItems.reduce((sum, i) => sum + i.netProfit, 0));

  return {
    billId,
    timestamp,
    items: billItems,
    subtotal,
    totalDiscount,
    grandTotal,
    totalProfit,
    paymentMode,
    ...(customerName ? { customerName } : {}),
    ...(customerMobile ? { customerMobile } : {}),
  };
}

function isTransactionUnsupportedError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const msg = "message" in err ? String((err as { message?: unknown }).message) : "";
  return (
    msg.includes("Transaction numbers are only allowed on a replica set") ||
    msg.includes("does not support transactions")
  );
}

export async function POST(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json().catch(() => null);
    const parsed = createBillSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Please check the bill items and try again.",
        },
        { status: 400 }
      );
    }

    const requestedById = new Map<
      string,
      { discount?: number; finalSoldPrice?: number }
    >();
    const itemIds: string[] = [];

    for (const entry of parsed.data.items) {
      const normalized = normalizeItemId(entry.itemId);
      if (requestedById.has(normalized)) {
        return NextResponse.json(
          { error: `Duplicate item ${normalized} in the same bill.` },
          { status: 400 }
        );
      }
      requestedById.set(normalized, {
        discount: entry.discount,
        finalSoldPrice: entry.finalSoldPrice,
      });
      itemIds.push(normalized);
    }

    await connectToDatabase();

    const now = new Date();
    const dateKey = getDateKeyIST(now);
    const { start: seq } = await reserveSequenceRange(`bill-${dateKey}`, 1);
    const billId = `BILL-${dateKey}-${String(seq).padStart(3, "0")}`;

    let createdBill: IBill | null = null;

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const dbItems = await StockItem.find({ itemId: { $in: itemIds } })
          .session(session)
          .lean();

        const foundMap = new Map(dbItems.map((i) => [i.itemId, i]));
        const missing = itemIds.filter((id) => !foundMap.has(id));
        if (missing.length > 0) {
          throw new BillConflictError(
            `Item(s) not found: ${missing.join(", ")}`,
            404,
            { missing }
          );
        }

        const unavailable = dbItems.filter((i) => i.status !== "IN_STOCK");
        if (unavailable.length > 0) {
          const list = unavailable.map((i) => i.itemId).join(", ");
          throw new BillConflictError(
            `Already sold or unavailable: ${list}`,
            409,
            {
              unavailable: unavailable.map((i) => ({
                itemId: i.itemId,
                status: i.status,
                soldDate: i.soldDate,
              })),
            }
          );
        }

        const orderedDbItems = itemIds.map((id) => foundMap.get(id)!);
        const billDoc = buildBillFromItems(
          orderedDbItems,
          requestedById,
          billId,
          now,
          parsed.data.paymentMode,
          parsed.data.customerName,
          parsed.data.customerMobile
        );

        const updateResult = await StockItem.updateMany(
          { itemId: { $in: itemIds }, status: "IN_STOCK" },
          { $set: { status: "SOLD", soldDate: now, billId } },
          { session }
        );

        if (updateResult.modifiedCount !== itemIds.length) {
          throw new BillConflictError(
            "One or more items were just sold by another device. Please review your cart.",
            409
          );
        }

        await Bill.create([billDoc], { session });
        createdBill = billDoc;
      });
    } catch (txErr) {
      if (!isTransactionUnsupportedError(txErr)) {
        throw txErr;
      }

      // Fallback for standalone local MongoDB without replica set:
      // atomic conditional updateMany with rollback on mismatch.
      const dbItems = await StockItem.find({ itemId: { $in: itemIds } }).lean();
      const foundMap = new Map(dbItems.map((i) => [i.itemId, i]));
      const missing = itemIds.filter((id) => !foundMap.has(id));
      if (missing.length > 0) {
        throw new BillConflictError(
          `Item(s) not found: ${missing.join(", ")}`,
          404,
          { missing }
        );
      }

      const unavailable = dbItems.filter((i) => i.status !== "IN_STOCK");
      if (unavailable.length > 0) {
        throw new BillConflictError(
          `Already sold or unavailable: ${unavailable.map((i) => i.itemId).join(", ")}`,
          409,
          {
            unavailable: unavailable.map((i) => ({
              itemId: i.itemId,
              status: i.status,
              soldDate: i.soldDate,
            })),
          }
        );
      }

      const orderedDbItems = itemIds.map((id) => foundMap.get(id)!);
      const billDoc = buildBillFromItems(
        orderedDbItems,
        requestedById,
        billId,
        now,
        parsed.data.paymentMode,
        parsed.data.customerName,
        parsed.data.customerMobile
      );

      const updateResult = await StockItem.updateMany(
        { itemId: { $in: itemIds }, status: "IN_STOCK" },
        { $set: { status: "SOLD", soldDate: now, billId } }
      );

      if (updateResult.modifiedCount !== itemIds.length) {
        // Roll back items tagged with this billId
        await StockItem.updateMany(
          { billId },
          { $set: { status: "IN_STOCK" }, $unset: { soldDate: 1, billId: 1 } }
        );
        throw new BillConflictError(
          "One or more items were just sold. Please check your cart and try again.",
          409
        );
      }

      await Bill.create(billDoc);
      createdBill = billDoc;
    } finally {
      await session.endSession();
    }

    return NextResponse.json({ bill: createdBill }, { status: 201 });
  } catch (err) {
    if (err instanceof BillConflictError) {
      return NextResponse.json(
        { error: err.message, ...err.details },
        { status: err.status }
      );
    }
    console.error("POST /api/bills error:", err);
    return NextResponse.json(
      { error: "Could not submit bill right now. Please try again." },
      { status: 500 }
    );
  }
}
