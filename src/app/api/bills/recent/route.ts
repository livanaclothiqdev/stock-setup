import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/api-auth";
import { connectToDatabase } from "@/lib/mongodb";
import { Bill } from "@/lib/models/Bill";

export async function GET(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  try {
    await connectToDatabase();
    const bills = await Bill.find()
      .sort({ timestamp: -1 })
      .limit(10)
      .lean();

    return NextResponse.json({ bills });
  } catch (err) {
    console.error("GET /api/bills/recent error:", err);
    return NextResponse.json(
      { error: "Could not load recent bills." },
      { status: 500 }
    );
  }
}
