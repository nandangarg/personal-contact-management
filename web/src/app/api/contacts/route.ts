import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import {
  createContact,
  listWorkspaceData,
  toListItem,
} from "@/lib/contacts-repo";
import type { ContactInput } from "@/lib/types";

export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const data = await listWorkspaceData(userId);
  return NextResponse.json(data);
}

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as ContactInput;
    const detail = await createContact(userId, body);
    return NextResponse.json(
      { detail, listItem: toListItem(detail) },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create contact";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
