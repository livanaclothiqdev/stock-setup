import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/api-auth";
import { connectToDatabase } from "@/lib/mongodb";
import { StockItem } from "@/lib/models/StockItem";
import { normalizeItemId } from "@/lib/utils";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ itemId: string }> }
) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  try {
    const { itemId: rawItemId } = await context.params;
    const itemId = normalizeItemId(decodeURIComponent(rawItemId || ""));

    if (!itemId) {
      return NextResponse.json(
        { error: "Please enter a valid item code." },
        { status: 400 }
      );
    }

    await connectToDatabase();
    const item = await StockItem.findOne({ itemId }).lean();

    if (!item) {
      return NextResponse.json(
        { error: `Item ${itemId} was not found.` },
        { status: 404 }
      );
    }

    return NextResponse.json({
      item: {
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
        soldDate: item.soldDate,
        billId: item.billId,
      },
    });
  } catch (err) {
    console.error("GET /api/stock/[itemId] error:", err);
    return NextResponse.json(
      { error: "Could not look up item. Check database connection." },
      { status: 500 }
    );
  }
}
