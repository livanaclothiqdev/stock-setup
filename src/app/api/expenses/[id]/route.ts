import mongoose from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/api-auth";
import { connectToDatabase } from "@/lib/mongodb";
import { ExpenseEntry } from "@/lib/models/ExpenseEntry";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  try {
    const { id } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { error: "Invalid entry ID." },
        { status: 400 }
      );
    }

    await connectToDatabase();
    const deleted = await ExpenseEntry.findByIdAndDelete(id).lean();
    if (!deleted) {
      return NextResponse.json(
        { error: "Entry not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error("DELETE /api/expenses/[id] error:", err);
    return NextResponse.json(
      { error: "Could not delete entry right now." },
      { status: 500 }
    );
  }
}
