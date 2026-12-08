"use client";

import { useState } from "react";
import { FileSpreadsheet, Upload, X } from "lucide-react";
import type { CsvImportStats } from "@/lib/csv-import";

interface CsvImportPanelProps {
  onClose: () => void;
  onImported: () => Promise<void>;
}

export function CsvImportPanel({ onClose, onImported }: CsvImportPanelProps) {
  const [file, setFile] = useState<File | null>(null);
  const [replace, setReplace] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CsvImportStats | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setError(null);
    setResult(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("replace", replace ? "true" : "false");

      const res = await fetch("/api/import", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as { stats?: CsvImportStats; error?: string };
      if (!res.ok) {
        throw new Error(json.error || "Import failed");
      }
      if (json.stats) setResult(json.stats);
      await onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to import CSV");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-5 py-4">
      <div className="mx-auto max-w-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Import Google Contacts CSV
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Imported contacts and labels are saved privately to your account.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close importer"
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-3 flex flex-wrap items-center gap-3">
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block max-w-xs text-xs text-[var(--text-secondary)] file:mr-3 file:rounded-md file:border file:border-[var(--border-subtle)] file:bg-[var(--bg-surface)] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-[var(--text-primary)] hover:file:bg-[var(--bg-hover)]"
          />

          <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={replace}
              onChange={(e) => setReplace(e.target.checked)}
              className="rounded border-[var(--border-strong)] accent-[var(--accent)]"
            />
            <span>Replace prior CSV imports</span>
          </label>

          <button
            type="submit"
            disabled={!file || uploading}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{uploading ? "Importing..." : "Import"}</span>
          </button>
        </form>

        {error && <p className="mt-2 text-xs text-[var(--danger)]">{error}</p>}
        {result && (
          <p className="mt-2 text-xs text-[var(--text-secondary)]">
            Read {result.rowsRead.toLocaleString()} rows: inserted{" "}
            <strong className="font-semibold text-[var(--text-primary)]">
              {result.inserted.toLocaleString()}
            </strong>{" "}
            contacts, skipped {result.skippedExisting.toLocaleString()} duplicates, created{" "}
            {result.groupsCreated} labels.
          </p>
        )}
      </div>
    </div>
  );
}
