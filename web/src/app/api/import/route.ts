import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { importGoogleCsvForUser } from "@/lib/csv-import";

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const replace = formData.get("replace") === "true";

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "CSV file is required" }, { status: 400 });
    }

    const csvText = await file.text();
    const stats = await importGoogleCsvForUser(userId, csvText, replace);
    return NextResponse.json({ stats });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to import CSV";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
