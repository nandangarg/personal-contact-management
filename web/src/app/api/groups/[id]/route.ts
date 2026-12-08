import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { deleteGroup, updateGroup } from "@/lib/contacts-repo";

type RouteContext = { params: Promise<{ id: string }> };

function parseId(raw: string): number | null {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

export async function PATCH(request: Request, context: RouteContext) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const groupId = parseId(id);
  if (!groupId) {
    return NextResponse.json({ error: "Invalid label ID" }, { status: 400 });
  }

  try {
    const body = (await request.json()) as { name?: string; color?: string | null };
    const updated = await updateGroup(userId, groupId, body.name, body.color);
    if (!updated) {
      return NextResponse.json({ error: "Label not found" }, { status: 404 });
    }
    return NextResponse.json({ group: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update label";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const groupId = parseId(id);
  if (!groupId) {
    return NextResponse.json({ error: "Invalid label ID" }, { status: 400 });
  }

  const deleted = await deleteGroup(userId, groupId);
  if (!deleted) {
    return NextResponse.json({ error: "Label not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
