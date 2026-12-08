import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { createGroup, listWorkspaceData } from "@/lib/contacts-repo";

export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { groups } = await listWorkspaceData(userId);
  return NextResponse.json({ groups });
}

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { name?: string; color?: string | null };
    if (!body.name || !body.name.trim()) {
      return NextResponse.json({ error: "Label name is required" }, { status: 400 });
    }
    const result = await createGroup(userId, body.name, body.color);
    if (result.conflict) {
      return NextResponse.json(
        { error: "A label with that name already exists" },
        { status: 409 }
      );
    }
    return NextResponse.json({ group: result.group }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create label";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
