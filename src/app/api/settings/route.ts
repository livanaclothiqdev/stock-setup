import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/api-auth";
import { connectToDatabase } from "@/lib/mongodb";
import {
  getOrCreateStoreSettings,
  STORE_SETTINGS_ID,
  StoreSettings,
} from "@/lib/models/StoreSettings";
import { updateSettingsSchema } from "@/lib/validation";

function dedupeOptions(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const trimmed = raw.trim().replace(/\s+/g, " ");
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

export async function GET(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  try {
    await connectToDatabase();
    const options = await getOrCreateStoreSettings();
    return NextResponse.json({ options });
  } catch (err) {
    console.error("GET /api/settings error:", err);
    return NextResponse.json(
      { error: "Could not load store options." },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  const authError = await requireApiAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json().catch(() => null);
    const parsed = updateSettingsSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Please check the option values and try again.",
        },
        { status: 400 }
      );
    }

    const { field, values } = parsed.data;
    const cleaned = dedupeOptions(values);

    if (field !== "supplierLocations" && cleaned.length === 0) {
      return NextResponse.json(
        { error: "Keep at least one option in this list." },
        { status: 400 }
      );
    }

    await connectToDatabase();
    await getOrCreateStoreSettings();

    const updated = await StoreSettings.findOneAndUpdate(
      { _id: STORE_SETTINGS_ID },
      { $set: { [field]: cleaned } },
      { new: true }
    ).lean();

    if (!updated) {
      return NextResponse.json(
        { error: "Could not save options." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      options: {
        categories: updated.categories,
        sizes: updated.sizes,
        supplierLocations: updated.supplierLocations,
      },
    });
  } catch (err) {
    console.error("PUT /api/settings error:", err);
    return NextResponse.json(
      { error: "Could not save store options right now." },
      { status: 500 }
    );
  }
}
