import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import {
  saveOccasionMatches,
  type OccasionMatchSaveItem,
} from "@/lib/contacts-repo";

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { items?: OccasionMatchSaveItem[] };
    const items = body.items ?? [];
    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: "No items provided" }, { status: 400 });
    }
    const result = await saveOccasionMatches(userId, items);
    return NextResponse.json({ result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save calendar events";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
