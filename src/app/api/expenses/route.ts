import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/api-auth";
import { connectToDatabase } from "@/lib/mongodb";
import { ExpenseEntry } from "@/lib/models/ExpenseEntry";
import { getDateKeyIST, roundMoney } from "@/lib/utils";
import { createExpenseSchema } from "@/lib/validation";

export async function GET(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  try {
    await connectToDatabase();
    const limitParam = Number(request.nextUrl.searchParams.get("limit") || "50");
    const limit = Math.min(Math.max(Number.isFinite(limitParam) ? limitParam : 50, 1), 200);

    const entries = await ExpenseEntry.find()
      .sort({ date: -1, createdAt: -1 })
      .limit(limit)
      .lean();

    const currentMonthKey = getDateKeyIST().slice(0, 6); // YYYYMM
    let totalAll = 0;
    let totalThisMonth = 0;
    const byPayer: Record<string, number> = {};

    const mapped = entries.map((entry) => {
      const amt = roundMoney(Number(entry.amount) || 0);
      totalAll += amt;
      if (getDateKeyIST(new Date(entry.date)).slice(0, 6) === currentMonthKey) {
        totalThisMonth += amt;
      }
      if (entry.paidBy) {
        byPayer[entry.paidBy] = roundMoney((byPayer[entry.paidBy] || 0) + amt);
      }
      return {
        id: String(entry._id),
        name: entry.name,
        date: entry.date,
        amount: amt,
        shop: entry.shop,
        place: entry.place,
        paidBy: entry.paidBy,
        createdAt: entry.createdAt,
      };
    });

    return NextResponse.json({
      entries: mapped,
      summary: {
        totalAll: roundMoney(totalAll),
        totalThisMonth: roundMoney(totalThisMonth),
        count: mapped.length,
        byPayer,
      },
    });
  } catch (err) {
    console.error("GET /api/expenses error:", err);
    return NextResponse.json(
      { error: "Could not load bookkeeping entries." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json().catch(() => null);
    const parsed = createExpenseSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Please check the form fields and try again.",
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const entryDate = new Date(data.date);
    if (/^\d{4}-\d{2}-\d{2}$/.test(data.date)) {
      entryDate.setUTCHours(6, 30, 0, 0);
    }

    await connectToDatabase();
    const created = await ExpenseEntry.create({
      name: data.name,
      date: entryDate,
      amount: roundMoney(data.amount),
      paidBy: data.paidBy,
      ...(data.shop ? { shop: data.shop } : {}),
      ...(data.place ? { place: data.place } : {}),
    });

    return NextResponse.json(
      {
        entry: {
          id: String(created._id),
          name: created.name,
          date: created.date,
          amount: created.amount,
          shop: created.shop,
          place: created.place,
          paidBy: created.paidBy,
          createdAt: created.createdAt,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/expenses error:", err);
    return NextResponse.json(
      { error: "Could not save expense entry right now." },
      { status: 500 }
    );
  }
}
