import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import {
  deleteContact,
  getContactDetail,
  toListItem,
  updateContact,
} from "@/lib/contacts-repo";
import type { ContactInput } from "@/lib/types";

type RouteContext = { params: Promise<{ id: string }> };

function parseId(raw: string): number | null {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

export async function GET(_request: Request, context: RouteContext) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const contactId = parseId(id);
  if (!contactId) {
    return NextResponse.json({ error: "Invalid contact ID" }, { status: 400 });
  }

  const detail = await getContactDetail(userId, contactId);
  if (!detail) {
    return NextResponse.json({ error: "Contact not found" }, { status: 404 });
  }

  return NextResponse.json({ detail });
}

export async function PATCH(request: Request, context: RouteContext) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const contactId = parseId(id);
  if (!contactId) {
    return NextResponse.json({ error: "Invalid contact ID" }, { status: 400 });
  }

  try {
    const body = (await request.json()) as ContactInput;
    const detail = await updateContact(userId, contactId, body);
    if (!detail) {
      return NextResponse.json({ error: "Contact not found" }, { status: 404 });
    }
    return NextResponse.json({ detail, listItem: toListItem(detail) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update contact";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const contactId = parseId(id);
  if (!contactId) {
    return NextResponse.json({ error: "Invalid contact ID" }, { status: 400 });
  }

  const deleted = await deleteContact(userId, contactId);
  if (!deleted) {
    return NextResponse.json({ error: "Contact not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
