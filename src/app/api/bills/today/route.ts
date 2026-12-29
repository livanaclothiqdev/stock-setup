import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/api-auth";
import { connectToDatabase } from "@/lib/mongodb";
import { Bill } from "@/lib/models/Bill";
import { getTodayIST, roundMoney } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  try {
    await connectToDatabase();

    // Compute exact IST (Asia/Kolkata, UTC+05:30) day boundaries.
    const todayIST = getTodayIST();
    const startOfDay = new Date(`${todayIST}T00:00:00.000+05:30`);
    const endOfDay = new Date(`${todayIST}T23:59:59.999+05:30`);

    const bills = await Bill.find({
      timestamp: { $gte: startOfDay, $lte: endOfDay },
    })
      .sort({ timestamp: -1 })
      .lean();

    let totalSales = 0;
    let totalDiscount = 0;
    let totalProfit = 0;
    let itemCount = 0;
    const byPaymentMode: Record<string, number> = {
      UPI: 0,
      CASH: 0,
      CARD: 0,
    };

    const mapped = bills.map((bill) => {
      const grandTotal = roundMoney(Number(bill.grandTotal) || 0);
      const disc = roundMoney(Number(bill.totalDiscount) || 0);
      const profit = roundMoney(Number(bill.totalProfit) || 0);
      totalSales += grandTotal;
      totalDiscount += disc;
      totalProfit += profit;
      itemCount += bill.items?.length || 0;

      const mode = bill.paymentMode || "UPI";
      byPaymentMode[mode] = roundMoney((byPaymentMode[mode] || 0) + grandTotal);

      return {
        billId: bill.billId,
        timestamp: bill.timestamp,
        items: (bill.items || []).map((item) => ({
          itemId: item.itemId,
          name: item.name,
          size: item.size,
          color: item.color,
          markedPrice: item.markedPrice,
          discount: item.discount,
          finalSoldPrice: item.finalSoldPrice,
        })),
        subtotal: bill.subtotal,
        totalDiscount: disc,
        grandTotal,
        paymentMode: mode,
        customerName: bill.customerName,
        customerMobile: bill.customerMobile,
      };
    });

    return NextResponse.json({
      dateKey: todayIST,
      bills: mapped,
      summary: {
        billCount: mapped.length,
        itemCount,
        totalSales: roundMoney(totalSales),
        totalDiscount: roundMoney(totalDiscount),
        totalProfit: roundMoney(totalProfit),
        byPaymentMode,
      },
    });
  } catch (err) {
    console.error("GET /api/bills/today error:", err);
    return NextResponse.json(
      { error: "Could not load today's sales." },
      { status: 500 }
    );
  }
}
