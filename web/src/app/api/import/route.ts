import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import {
  importCsvChunkForUser,
  importGoogleCsvForUser,
  prepareCsvImportForUser,
} from "@/lib/csv-import";
import type { PreparedCsvContact } from "@/lib/csv-parser";

type ImportBody =
  | {
      action: "prepare";
      labels: string[];
      replace?: boolean;
    }
  | {
      action: "chunk";
      contacts: PreparedCsvContact[];
    };

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const body = (await request.json()) as ImportBody;
      if (body.action === "prepare") {
        const result = await prepareCsvImportForUser(
          userId,
          body.labels ?? [],
          Boolean(body.replace)
        );
        return NextResponse.json(result);
      }
      if (body.action === "chunk") {
        const result = await importCsvChunkForUser(userId, body.contacts ?? []);
        return NextResponse.json(result);
      }
      return NextResponse.json({ error: "Invalid import action" }, { status: 400 });
    }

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
