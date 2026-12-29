import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/api-auth";
import { ITEM_ID_OFFSET, ITEM_ID_PREFIX } from "@/lib/constants";
import { connectToDatabase } from "@/lib/mongodb";
import { reserveSequenceRange } from "@/lib/models/Counter";
import { StockItem } from "@/lib/models/StockItem";
import { roundMoney } from "@/lib/utils";
import { createStockSchema } from "@/lib/validation";

export async function POST(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json().catch(() => null);
    const parsed = createStockSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Please check all fields and try again.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    await connectToDatabase();

    const { start, end } = await reserveSequenceRange("itemId", data.quantity);
    const purchaseDate = new Date(data.purchaseDate);
    // Keep date anchored at midday IST if YYYY-MM-DD was provided
    if (/^\d{4}-\d{2}-\d{2}$/.test(data.purchaseDate)) {
      purchaseDate.setUTCHours(6, 30, 0, 0);
    }

    const docs = [];
    for (let seq = start; seq <= end; seq++) {
      const itemId = `${ITEM_ID_PREFIX}${ITEM_ID_OFFSET + seq}`;
      docs.push({
        itemId,
        barcodeValue: itemId,
        name: data.name,
        category: data.category,
        color: data.color,
        size: data.size,
        purchasePrice: roundMoney(data.purchasePrice),
        markedPrice: roundMoney(data.markedPrice),
        purchaseDate,
        supplierLocation: data.supplierLocation || undefined,
        status: "IN_STOCK" as const,
      });
    }

    const created = await StockItem.insertMany(docs, { ordered: true });

    return NextResponse.json(
      {
        count: created.length,
        items: created.map((item) => ({
          itemId: item.itemId,
          barcodeValue: item.barcodeValue,
          name: item.name,
          category: item.category,
          color: item.color,
          size: item.size,
          purchasePrice: item.purchasePrice,
          markedPrice: item.markedPrice,
          purchaseDate: item.purchaseDate,
          supplierLocation: item.supplierLocation,
          status: item.status,
          createdAt: item.createdAt,
        })),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/stock error:", err);
    return NextResponse.json(
      { error: "Could not save stock right now. Check database connection." },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  try {
    await connectToDatabase();
    const limitParam = Number(request.nextUrl.searchParams.get("limit") || "12");
    const limit = Math.min(Math.max(Number.isFinite(limitParam) ? limitParam : 12, 1), 50);

    const items = await StockItem.find()
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    return NextResponse.json({ items });
  } catch (err) {
    console.error("GET /api/stock error:", err);
    return NextResponse.json(
      { error: "Could not load recent stock." },
      { status: 500 }
    );
  }
}
