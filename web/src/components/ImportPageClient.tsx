"use client";

import { useRef, useState } from "react";
import { UserButton } from "@clerk/nextjs";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  Tag,
  Upload,
  XCircle,
} from "lucide-react";
import { parseGoogleCsv, type ParsedGoogleCsv } from "@/lib/csv-parser";
import { formatLabelName } from "./ui-helpers";

const CHUNK_SIZE = 150;

interface ImportProgress {
  total: number;
  processed: number;
  inserted: number;
  skippedExisting: number;
  groupsCreated: number;
  currentBatch: number;
  totalBatches: number;
  startedAt: number;
}

export function ImportPageClient({ existingCount }: { existingCount: number }) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cancelRef = useRef(false);

  const [fileName, setFileName] = useState<string | null>(null);
  const [fileSize, setFileSize] = useState<number>(0);
  const [parsed, setParsed] = useState<ParsedGoogleCsv | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [replace, setReplace] = useState(false);
  const [dragging, setDragging] = useState(false);

  const [status, setStatus] = useState<"idle" | "running" | "done" | "cancelled" | "error">(
    "idle"
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState<ImportProgress | null>(null);

  async function handleFileSelect(file: File) {
    setParseError(null);
    setErrorMessage(null);
    setStatus("idle");
    setProgress(null);

    try {
      const text = await file.text();
      const result = parseGoogleCsv(text);
      if (result.contacts.length === 0) {
        throw new Error("No contact rows found in this CSV file.");
      }
      setFileName(file.name);
      setFileSize(file.size);
      setParsed(result);
    } catch (err) {
      setParsed(null);
      setFileName(null);
      setParseError(err instanceof Error ? err.message : "Could not parse CSV file.");
    }
  }

  async function handleStartImport() {
    if (!parsed) return;
    cancelRef.current = false;
    setStatus("running");
    setErrorMessage(null);

    const total = parsed.contacts.length;
    const totalBatches = Math.ceil(total / CHUNK_SIZE);
    const startedAt = Date.now();

    const state: ImportProgress = {
      total,
      processed: 0,
      inserted: 0,
      skippedExisting: 0,
      groupsCreated: 0,
      currentBatch: 0,
      totalBatches,
      startedAt,
    };
    setProgress({ ...state });

    try {
      const prepRes = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "prepare",
          labels: parsed.labels,
          replace,
        }),
      });
      const prepJson = (await prepRes.json()) as {
        groupsCreated?: number;
        error?: string;
      };
      if (!prepRes.ok) {
        throw new Error(prepJson.error || "Failed to prepare import");
      }
      state.groupsCreated = prepJson.groupsCreated ?? 0;
      setProgress({ ...state });

      for (let i = 0; i < total; i += CHUNK_SIZE) {
        if (cancelRef.current) {
          setStatus("cancelled");
          return;
        }

        const chunk = parsed.contacts.slice(i, i + CHUNK_SIZE);
        state.currentBatch += 1;
        setProgress({ ...state });

        const chunkRes = await fetch("/api/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "chunk",
            contacts: chunk,
          }),
        });
        const chunkJson = (await chunkRes.json()) as {
          processed?: number;
          inserted?: number;
          skippedExisting?: number;
          error?: string;
        };
        if (!chunkRes.ok) {
          throw new Error(
            chunkJson.error || `Batch ${state.currentBatch} failed`
          );
        }

        state.processed += chunkJson.processed ?? chunk.length;
        state.inserted += chunkJson.inserted ?? 0;
        state.skippedExisting += chunkJson.skippedExisting ?? 0;
        setProgress({ ...state });
      }

      setStatus("done");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Import failed");
      setStatus("error");
    }
  }

  function handleReset() {
    setFileName(null);
    setFileSize(0);
    setParsed(null);
    setParseError(null);
    setStatus("idle");
    setErrorMessage(null);
    setProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.processed / progress.total) * 100))
      : 0;

  return (
    <div className="flex h-screen flex-col overflow-y-auto bg-[var(--bg-app)]">
      {/* Header bar */}
      <header className="sticky top-0 z-10 flex h-13 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 sm:px-6">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a
            href="/"
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to contacts</span>
          </a>
          <span className="text-sm font-semibold text-[var(--text-primary)]">
            Import Google Contacts CSV
          </span>
        </div>
        <UserButton />
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <div className="space-y-6">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              Import contacts from Google CSV
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Select a Google Contacts CSV export. Rows are parsed locally, uploaded in batches
              with live progress, and isolated to your account.
              {existingCount > 0 && (
                <>
                  {" "}
                  You currently have{" "}
                  <strong className="font-medium text-[var(--text-primary)]">
                    {existingCount.toLocaleString()}
                  </strong>{" "}
                  contacts saved.
                </>
              )}
            </p>
          </div>

          {/* File dropzone */}
          {status === "idle" && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) void handleFileSelect(dropped);
              }}
              className={`rounded-xl border border-dashed p-8 text-center transition-colors ${
                dragging
                  ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                  : "border-[var(--border-strong)] bg-[var(--bg-surface)]"
              }`}
            >
              <FileSpreadsheet className="mx-auto h-8 w-8 text-[var(--accent)]" />
              <p className="mt-3 text-sm font-medium text-[var(--text-primary)]">
                {fileName ? fileName : "Drop your Google Contacts CSV file here"}
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {fileName
                  ? `${(fileSize / 1024).toFixed(1)} KB`
                  : "Export from contacts.google.com using Google CSV format"}
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (chosen) void handleFileSelect(chosen);
                }}
                className="hidden"
              />

              <div className="mt-4 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-app)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{fileName ? "Choose another file" : "Choose CSV file"}</span>
                </button>
              </div>
            </div>
          )}

          {parseError && (
            <div className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
              {parseError}
            </div>
          )}

          {/* Parsed summary & launch controls */}
          {parsed && status === "idle" && (
            <div className="space-y-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <div className="grid grid-cols-2 gap-4 border-b border-[var(--border-subtle)] pb-4 sm:grid-cols-3">
                <div>
                  <div className="text-xs text-[var(--text-muted)]">Contacts found</div>
                  <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                    {parsed.totalRows.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[var(--text-muted)]">Labels detected</div>
                  <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                    {parsed.labels.length}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[var(--text-muted)]">Upload batches</div>
                  <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                    {Math.ceil(parsed.contacts.length / CHUNK_SIZE)}
                  </div>
                </div>
              </div>

              {parsed.labels.length > 0 && (
                <div>
                  <div className="mb-2 text-xs font-medium text-[var(--text-secondary)]">
                    Labels to preserve
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {parsed.labels.slice(0, 14).map((lbl) => (
                      <span
                        key={lbl}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-0.5 text-xs text-[var(--text-secondary)]"
                      >
                        <Tag className="h-3 w-3 text-[var(--text-muted)]" />
                        <span>{formatLabelName(lbl)}</span>
                      </span>
                    ))}
                    {parsed.labels.length > 14 && (
                      <span className="px-1.5 py-0.5 text-xs text-[var(--text-muted)]">
                        +{parsed.labels.length - 14} more
                      </span>
                    )}
                  </div>
                </div>
              )}

              <label className="flex items-start gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 text-xs">
                <input
                  type="checkbox"
                  checked={replace}
                  onChange={(e) => setReplace(e.target.checked)}
                  className="mt-0.5 rounded border-[var(--border-strong)] accent-[var(--accent)]"
                />
                <span>
                  <strong className="block font-medium text-[var(--text-primary)]">
                    Replace prior CSV imports
                  </strong>
                  <span className="text-[var(--text-secondary)]">
                    Clears previously CSV-imported contacts in your account before importing this
                    file. Manually added contacts are kept.
                  </span>
                </span>
              </label>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleReset}
                  className="rounded-md border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => void handleStartImport()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Start import ({parsed.totalRows.toLocaleString()} contacts)</span>
                </button>
              </div>
            </div>
          )}

          {/* Live progress & completion */}
          {progress && status !== "idle" && (
            <div className="space-y-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {status === "done" ? (
                    <CheckCircle2 className="h-5 w-5 text-[var(--accent)]" />
                  ) : status === "error" || status === "cancelled" ? (
                    <XCircle className="h-5 w-5 text-[var(--danger)]" />
                  ) : (
                    <Upload className="h-5 w-5 animate-pulse text-[var(--accent)]" />
                  )}
                  <div>
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      {status === "running" &&
                        `Importing ${fileName} (batch ${progress.currentBatch} of ${progress.totalBatches})`}
                      {status === "done" && "Import complete"}
                      {status === "cancelled" && "Import cancelled"}
                      {status === "error" && "Import interrupted"}
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {progress.processed.toLocaleString()} of{" "}
                      {progress.total.toLocaleString()} rows processed
                    </p>
                  </div>
                </div>
                <span className="font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                  {pct}%
                </span>
              </div>

              {/* Progress bar */}
              <div
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-sidebar)]"
              >
                <div
                  style={{ width: `${pct}%` }}
                  className={`h-full transition-all duration-200 ${
                    status === "error" || status === "cancelled"
                      ? "bg-[var(--danger)]"
                      : "bg-[var(--accent)]"
                  }`}
                />
              </div>

              {/* Live counters */}
              <div className="grid grid-cols-3 gap-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] p-4">
                <div>
                  <div className="text-xs text-[var(--text-muted)]">Inserted</div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">
                    {progress.inserted.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[var(--text-muted)]">Skipped duplicates</div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">
                    {progress.skippedExisting.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[var(--text-muted)]">New labels</div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">
                    {progress.groupsCreated.toLocaleString()}
                  </div>
                </div>
              </div>

              {errorMessage && (
                <p className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
                  {errorMessage}
                </p>
              )}

              <div className="flex items-center justify-end gap-2">
                {status === "running" ? (
                  <button
                    type="button"
                    onClick={() => {
                      cancelRef.current = true;
                    }}
                    className="rounded-md border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    Cancel after current batch
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleReset}
                      className="rounded-md border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    >
                      Import another file
                    </button>
                    {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                    <a
                      href="/"
                      className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                    >
                      <span>View contacts</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </a>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
