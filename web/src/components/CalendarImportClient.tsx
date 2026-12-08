"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { UserButton } from "@clerk/nextjs";
import { unzipSync, strFromU8 } from "fflate";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Plus,
  Search,
  Sparkles,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import {
  createContactMatcher,
  parseIcsContent,
  type ContactMatchTarget,
  type OccasionType,
  type ParsedCalendarEvent,
  type ParsedCalendarFile,
} from "@/lib/ics-parser";
import type { OccasionMatchSaveItem } from "@/lib/contacts-repo";

interface ReviewRow {
  rowKey: string;
  event: ParsedCalendarEvent;
  selected: boolean;
  occasionType: OccasionType;
  primaryContactId: number | null;
  secondaryContactId: number | null;
  createContactName: string | null;
}

type ReviewTab = "all" | "matched" | "suggestions" | "unmatched" | "selected";

interface ContactPickerPopoverProps {
  contacts: ContactMatchTarget[];
  event: ParsedCalendarEvent;
  selectedContactId: number | null;
  createContactName: string | null;
  onPickContact: (contactId: number) => void;
  onPickCreate: (name: string) => void;
  onClear: () => void;
  onClose: () => void;
}

function ContactPickerPopover({
  contacts,
  event,
  selectedContactId,
  createContactName,
  onPickContact,
  onPickCreate,
  onClear,
  onClose,
}: ContactPickerPopoverProps) {
  const [q, setQ] = useState(event.extractedNames[0] ?? "");

  const results = useMemo(() => {
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return contacts.slice(0, 25);
    const matched: ContactMatchTarget[] = [];
    for (const c of contacts) {
      const hay = `${c.displayName} ${c.primaryPhone ?? ""} ${c.primaryEmail ?? ""}`.toLowerCase();
      if (terms.every((t) => hay.includes(t))) {
        matched.push(c);
        if (matched.length >= 25) break;
      }
    }
    return matched;
  }, [contacts, q]);

  const suggestedIds = new Set(event.suggestions.map((s) => s.contactId));

  return (
    <div className="absolute right-0 top-full z-30 mt-1 w-80 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2 shadow-xl">
      <div className="mb-1.5 flex items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 focus-within:border-[var(--accent)]">
        <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search contacts..."
          autoFocus
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
          }}
          className="min-w-0 flex-1 bg-transparent text-xs text-[var(--text-primary)] focus:outline-none"
        />
        <button
          type="button"
          onClick={onClose}
          className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="max-h-60 overflow-y-auto text-xs">
        {event.suggestions.length > 0 && (
          <div className="mb-1.5 border-b border-[var(--border-subtle)] pb-1.5">
            <div className="px-2 py-0.5 text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
              Suggested matches
            </div>
            {event.suggestions.map((s) => (
              <button
                key={`sug-${s.contactId}`}
                type="button"
                onClick={() => {
                  onPickContact(s.contactId);
                  onClose();
                }}
                className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left hover:bg-[var(--bg-hover)]"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-[var(--text-primary)]">
                    {s.displayName}
                  </div>
                  {s.subtitle && (
                    <div className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                      {s.subtitle}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--accent)]">
                    {Math.round(s.score * 100)}%
                  </span>
                  {selectedContactId === s.contactId && (
                    <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
                  )}
                </div>
              </button>
            ))}
          </div>
        )}

        <div className="px-2 py-0.5 text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
          All contacts
        </div>
        {results
          .filter((c) => !suggestedIds.has(c.id))
          .map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                onPickContact(c.id);
                onClose();
              }}
              className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left hover:bg-[var(--bg-hover)]"
            >
              <div className="min-w-0">
                <div className="truncate font-medium text-[var(--text-primary)]">
                  {c.displayName}
                </div>
                {(c.primaryPhone || c.primaryEmail) && (
                  <div className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                    {c.primaryPhone || c.primaryEmail}
                  </div>
                )}
              </div>
              {selectedContactId === c.id && (
                <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
              )}
            </button>
          ))}

        {q.trim().length >= 2 && (
          <button
            type="button"
            onClick={() => {
              onPickCreate(q.trim());
              onClose();
            }}
            className="mt-1 flex w-full items-center gap-1.5 rounded bg-[var(--accent-soft)] px-2 py-1.5 text-left font-medium text-[var(--accent)] hover:opacity-90"
          >
            <UserPlus className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Create contact &ldquo;{q.trim()}&rdquo;</span>
          </button>
        )}

        {(selectedContactId || createContactName) && (
          <button
            type="button"
            onClick={() => {
              onClear();
              onClose();
            }}
            className="mt-1 flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left text-[var(--danger)] hover:bg-[var(--danger-soft)]"
          >
            <X className="h-3.5 w-3.5" />
            <span>Unlink / skip</span>
          </button>
        )}
      </div>
    </div>
  );
}

export function CalendarImportClient({
  contacts,
}: {
  contacts: ContactMatchTarget[];
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const matcher = useMemo(() => createContactMatcher(contacts), [contacts]);
  const contactsById = useMemo(
    () => new Map(contacts.map((c) => [c.id, c])),
    [contacts]
  );

  const [dragging, setDragging] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsedFiles, setParsedFiles] = useState<ParsedCalendarFile[]>([]);
  const [enabledFiles, setEnabledFiles] = useState<Set<string>>(new Set());
  const [rows, setRows] = useState<ReviewRow[]>([]);

  const [tab, setTab] = useState<ReviewTab>("all");
  const [typeFilter, setTypeFilter] = useState<"all" | OccasionType>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [overwriteBirthday, setOverwriteBirthday] = useState(false);

  const [openPicker, setOpenPicker] = useState<{
    rowKey: string;
    slot: "primary" | "secondary";
  } | null>(null);

  const [saving, setSaving] = useState(false);
  const [savePct, setSavePct] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveResult, setSaveResult] = useState<{
    updatedBirthdays: number;
    addedEvents: number;
    createdContacts: number;
    skipped: number;
  } | null>(null);

  async function handleFilesSelected(fileList: FileList) {
    setParseError(null);
    setSaveResult(null);
    setSaveError(null);

    try {
      const files: ParsedCalendarFile[] = [];
      for (const file of Array.from(fileList)) {
        if (file.name.toLowerCase().endsWith(".zip")) {
          const buf = new Uint8Array(await file.arrayBuffer());
          const unzipped = unzipSync(buf);
          for (const [entryName, data] of Object.entries(unzipped)) {
            if (!entryName.toLowerCase().endsWith(".ics")) continue;
            const text = strFromU8(data);
            files.push(parseIcsContent(text, entryName, matcher));
          }
        } else if (file.name.toLowerCase().endsWith(".ics")) {
          const text = await file.text();
          files.push(parseIcsContent(text, file.name, matcher));
        }
      }

      if (files.length === 0) {
        throw new Error("No .ics calendar files found in selection.");
      }

      const initialEnabled = new Set(
        files.filter((f) => f.occasionEvents.length > 0).map((f) => f.fileName)
      );

      const builtRows: ReviewRow[] = [];
      for (const f of files) {
        f.occasionEvents.forEach((ev, idx) => {
          const best = ev.bestMatch;
          builtRows.push({
            rowKey: `${f.fileName}::${ev.uid}::${idx}`,
            event: ev,
            selected: Boolean(best),
            occasionType: ev.occasionType,
            primaryContactId: best?.contactId ?? null,
            secondaryContactId: null,
            createContactName: null,
          });
        });
      }

      setParsedFiles(files);
      setEnabledFiles(initialEnabled);
      setRows(builtRows);
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : "Could not read calendar file."
      );
    }
  }

  const activeRows = useMemo(() => {
    return rows.filter((r) => {
      const filePrefix = r.rowKey.split("::")[0];
      return enabledFiles.has(filePrefix);
    });
  }, [rows, enabledFiles]);

  const counts = useMemo(() => {
    let matched = 0;
    let suggestions = 0;
    let unmatched = 0;
    let selected = 0;
    for (const r of activeRows) {
      if (r.primaryContactId || r.createContactName) matched++;
      else if (r.event.suggestions.length > 0) suggestions++;
      else unmatched++;
      if (r.selected && (r.primaryContactId || r.createContactName)) selected++;
    }
    return {
      all: activeRows.length,
      matched,
      suggestions,
      unmatched,
      selected,
    };
  }, [activeRows]);

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeRows.filter((r) => {
      if (tab === "matched" && !r.primaryContactId && !r.createContactName) return false;
      if (
        tab === "suggestions" &&
        (r.primaryContactId || r.createContactName || r.event.suggestions.length === 0)
      ) {
        return false;
      }
      if (
        tab === "unmatched" &&
        (r.primaryContactId || r.createContactName || r.event.suggestions.length > 0)
      ) {
        return false;
      }
      if (tab === "selected" && (!r.selected || (!r.primaryContactId && !r.createContactName))) {
        return false;
      }

      if (typeFilter !== "all" && r.occasionType !== typeFilter) return false;

      if (q) {
        const primaryName = r.primaryContactId
          ? contactsById.get(r.primaryContactId)?.displayName ?? ""
          : "";
        const hay = `${r.event.summary} ${r.event.calendarName} ${primaryName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeRows, tab, typeFilter, searchQuery, contactsById]);

  function updateRow(rowKey: string, patch: Partial<ReviewRow>) {
    setRows((prev) =>
      prev.map((r) => (r.rowKey === rowKey ? { ...r, ...patch } : r))
    );
  }

  async function handleSaveSelected() {
    const toSave: OccasionMatchSaveItem[] = [];
    for (const r of activeRows) {
      if (!r.selected) continue;
      if (r.primaryContactId) {
        toSave.push({
          contactId: r.primaryContactId,
          occasionType: r.occasionType,
          label:
            r.occasionType === "Other" ? r.event.summary : r.occasionType,
          date: r.event.date,
          hint: r.event.hint,
          overwriteBirthday,
        });
      } else if (r.createContactName) {
        toSave.push({
          createContactName: r.createContactName,
          occasionType: r.occasionType,
          label:
            r.occasionType === "Other" ? r.event.summary : r.occasionType,
          date: r.event.date,
          hint: r.event.hint,
          overwriteBirthday,
        });
      }

      if (r.secondaryContactId) {
        toSave.push({
          contactId: r.secondaryContactId,
          occasionType: r.occasionType,
          label:
            r.occasionType === "Other" ? r.event.summary : r.occasionType,
          date: r.event.date,
          hint: r.event.hint,
          overwriteBirthday,
        });
      }
    }

    if (toSave.length === 0) return;

    setSaving(true);
    setSavePct(0);
    setSaveError(null);

    const agg = {
      updatedBirthdays: 0,
      addedEvents: 0,
      createdContacts: 0,
      skipped: 0,
    };

    try {
      const BATCH = 120;
      for (let i = 0; i < toSave.length; i += BATCH) {
        const chunk = toSave.slice(i, i + BATCH);
        const res = await fetch("/api/calendar/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: chunk }),
        });
        const json = (await res.json()) as {
          result?: typeof agg;
          error?: string;
        };
        if (!res.ok || !json.result) {
          throw new Error(json.error || "Failed to save matches");
        }
        agg.updatedBirthdays += json.result.updatedBirthdays;
        agg.addedEvents += json.result.addedEvents;
        agg.createdContacts += json.result.createdContacts;
        agg.skipped += json.result.skipped;
        setSavePct(Math.round(((i + chunk.length) / toSave.length) * 100));
      }
      setSaveResult(agg);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex h-screen flex-col overflow-y-auto bg-[var(--bg-app)]">
      <header className="sticky top-0 z-20 flex h-13 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 sm:px-6">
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
            Import Birthdays &amp; Anniversaries (.ics / .zip)
          </span>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/occasions"
            className="text-xs font-medium text-[var(--accent)] hover:underline"
          >
            Birthdays &amp; Anniversaries
          </Link>
          <UserButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {parsedFiles.length === 0 ? (
          <div className="mx-auto max-w-2xl space-y-5">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                Match Google Calendar birthdays &amp; anniversaries to contacts
              </h1>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                Upload your Google Calendar export (<code className="font-mono text-xs">.ical.zip</code>{" "}
                or <code className="font-mono text-xs">.ics</code> files). Events are parsed locally,
                fuzzy-matched to your {contacts.length.toLocaleString()} contacts, and reviewed before
                saving.
              </p>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (e.dataTransfer.files.length > 0) {
                  void handleFilesSelected(e.dataTransfer.files);
                }
              }}
              className={`rounded-xl border border-dashed p-10 text-center transition-colors ${
                dragging
                  ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                  : "border-[var(--border-strong)] bg-[var(--bg-surface)]"
              }`}
            >
              <Calendar className="mx-auto h-9 w-9 text-[var(--accent)]" />
              <p className="mt-3 text-sm font-medium text-[var(--text-primary)]">
                Drop your <code className="font-mono text-xs">.ical.zip</code> or{" "}
                <code className="font-mono text-xs">.ics</code> files here
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                In Google Calendar: Settings → Import &amp; export → Export
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept=".zip,.ics,text/calendar,application/zip"
                multiple
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    void handleFilesSelected(e.target.files);
                  }
                }}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-5 inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Choose calendar export</span>
              </button>
            </div>

            {parseError && (
              <div className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
                {parseError}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            {/* Calendars included */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="mb-2.5 flex items-center justify-between gap-3">
                <h2 className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                  Calendars in export ({parsedFiles.length})
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setParsedFiles([]);
                    setRows([]);
                    setSaveResult(null);
                  }}
                  className="text-xs text-[var(--text-secondary)] hover:underline"
                >
                  Choose different file
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {parsedFiles.map((f) => {
                  const active = enabledFiles.has(f.fileName);
                  return (
                    <button
                      key={f.fileName}
                      type="button"
                      onClick={() => {
                        setEnabledFiles((prev) => {
                          const next = new Set(prev);
                          if (next.has(f.fileName)) next.delete(f.fileName);
                          else next.add(f.fileName);
                          return next;
                        });
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${
                        active
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {active && <Check className="h-3 w-3" />}
                      <span>{f.calendarName}</span>
                      <span className="font-mono text-[10px] opacity-75">
                        {f.occasionEvents.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Save banner / progress */}
            {saveResult && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] px-5 py-4">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="h-5 w-5 text-[var(--accent)]" />
                  <div className="text-sm text-[var(--text-primary)]">
                    Saved{" "}
                    <strong>{saveResult.updatedBirthdays}</strong> birthdays,{" "}
                    <strong>{saveResult.addedEvents}</strong> anniversaries/events, and created{" "}
                    <strong>{saveResult.createdContacts}</strong> new contacts
                    {saveResult.skipped > 0 ? ` (${saveResult.skipped} unchanged skipped)` : ""}.
                  </div>
                </div>
                <Link
                  href="/occasions"
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                >
                  <span>View Birthdays &amp; Anniversaries</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}

            {saveError && (
              <div className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
                {saveError}
              </div>
            )}

            {/* Controls bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ["all", `All (${counts.all})`],
                    ["matched", `Matched (${counts.matched})`],
                    ["suggestions", `Needs review (${counts.suggestions})`],
                    ["unmatched", `Unmatched (${counts.unmatched})`],
                    ["selected", `Ready to save (${counts.selected})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTab(key)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      tab === key
                        ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value as "all" | OccasionType)}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 text-xs text-[var(--text-primary)]"
                >
                  <option value="all">All types</option>
                  <option value="Birthday">Birthdays</option>
                  <option value="Anniversary">Anniversaries</option>
                  <option value="Other">Other yearly</option>
                </select>

                <div className="flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1">
                  <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter events..."
                    className="w-36 bg-transparent text-xs focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Action bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={overwriteBirthday}
                  onChange={(e) => setOverwriteBirthday(e.target.checked)}
                  className="rounded border-[var(--border-strong)] accent-[var(--accent)]"
                />
                <span>Overwrite existing birthday if a contact already has one</span>
              </label>

              <div className="flex items-center gap-2">
                {saving && (
                  <span className="font-mono text-xs text-[var(--text-secondary)]">
                    Saving {savePct}%...
                  </span>
                )}
                <button
                  type="button"
                  disabled={saving || counts.selected === 0}
                  onClick={() => void handleSaveSelected()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>
                    Save {counts.selected} matched {counts.selected === 1 ? "event" : "events"}
                  </span>
                </button>
              </div>
            </div>

            {/* Review list */}
            <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              {visibleRows.length === 0 ? (
                <div className="p-8 text-center text-sm text-[var(--text-secondary)]">
                  No events match this filter.
                </div>
              ) : (
                visibleRows.map((row) => {
                  const primaryContact = row.primaryContactId
                    ? contactsById.get(row.primaryContactId)
                    : null;
                  const secondaryContact = row.secondaryContactId
                    ? contactsById.get(row.secondaryContactId)
                    : null;
                  const topSuggestion = row.event.suggestions[0] ?? null;

                  return (
                    <div
                      key={row.rowKey}
                      className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          disabled={!row.primaryContactId && !row.createContactName}
                          onChange={(e) =>
                            updateRow(row.rowKey, { selected: e.target.checked })
                          }
                          className="mt-1 rounded border-[var(--border-strong)] accent-[var(--accent)] disabled:opacity-40"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-sm text-[var(--text-primary)]">
                              {row.event.summary}
                            </span>
                            <span className="rounded bg-[var(--bg-sidebar)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                              {row.event.date}
                            </span>
                            <span className="rounded bg-[var(--bg-app)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                              {row.event.calendarName}
                            </span>
                          </div>
                          {row.event.hint && (
                            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                              Note: {row.event.hint}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                        <select
                          value={row.occasionType}
                          onChange={(e) =>
                            updateRow(row.rowKey, {
                              occasionType: e.target.value as OccasionType,
                            })
                          }
                          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 text-xs text-[var(--text-primary)]"
                        >
                          <option value="Birthday">Birthday</option>
                          <option value="Anniversary">Anniversary</option>
                          <option value="Other">Other</option>
                        </select>

                        {/* Primary match picker */}
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenPicker((cur) =>
                                cur?.rowKey === row.rowKey && cur.slot === "primary"
                                  ? null
                                  : { rowKey: row.rowKey, slot: "primary" }
                              )
                            }
                            className={`inline-flex max-w-60 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs ${
                              primaryContact || row.createContactName
                                ? "border-[var(--border-strong)] bg-[var(--bg-app)] text-[var(--text-primary)]"
                                : topSuggestion
                                  ? "border-dashed border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                                  : "border-dashed border-[var(--border-strong)] text-[var(--text-secondary)]"
                            }`}
                          >
                            {primaryContact ? (
                              <>
                                <Check className="h-3 w-3 shrink-0 text-[var(--accent)]" />
                                <span className="truncate font-medium">
                                  {primaryContact.displayName}
                                </span>
                              </>
                            ) : row.createContactName ? (
                              <>
                                <UserPlus className="h-3 w-3 shrink-0 text-[var(--accent)]" />
                                <span className="truncate font-medium">
                                  New: {row.createContactName}
                                </span>
                              </>
                            ) : topSuggestion ? (
                              <>
                                <Sparkles className="h-3 w-3 shrink-0" />
                                <span className="truncate">
                                  Maybe: {topSuggestion.displayName}
                                </span>
                              </>
                            ) : (
                              <span>Pick contact...</span>
                            )}
                          </button>

                          {openPicker?.rowKey === row.rowKey &&
                            openPicker.slot === "primary" && (
                              <ContactPickerPopover
                                contacts={contacts}
                                event={row.event}
                                selectedContactId={row.primaryContactId}
                                createContactName={row.createContactName}
                                onPickContact={(contactId) =>
                                  updateRow(row.rowKey, {
                                    primaryContactId: contactId,
                                    createContactName: null,
                                    selected: true,
                                  })
                                }
                                onPickCreate={(name) =>
                                  updateRow(row.rowKey, {
                                    primaryContactId: null,
                                    createContactName: name,
                                    selected: true,
                                  })
                                }
                                onClear={() =>
                                  updateRow(row.rowKey, {
                                    primaryContactId: null,
                                    createContactName: null,
                                    selected: false,
                                  })
                                }
                                onClose={() => setOpenPicker(null)}
                              />
                            )}
                        </div>

                        {/* Secondary spouse/couple link for Anniversaries or multi-person events */}
                        {(row.occasionType === "Anniversary" ||
                          row.event.extractedNames.length > 1) && (
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() =>
                                setOpenPicker((cur) =>
                                  cur?.rowKey === row.rowKey && cur.slot === "secondary"
                                    ? null
                                    : { rowKey: row.rowKey, slot: "secondary" }
                                )
                              }
                              title="Also link to spouse/partner"
                              className="inline-flex max-w-44 items-center gap-1 rounded-md border border-dashed border-[var(--border-subtle)] px-2 py-1 text-xs text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                            >
                              {secondaryContact ? (
                                <span className="truncate">+ {secondaryContact.displayName}</span>
                              ) : (
                                <>
                                  <Plus className="h-3 w-3" />
                                  <span>2nd</span>
                                </>
                              )}
                            </button>

                            {openPicker?.rowKey === row.rowKey &&
                              openPicker.slot === "secondary" && (
                                <ContactPickerPopover
                                  contacts={contacts}
                                  event={row.event}
                                  selectedContactId={row.secondaryContactId}
                                  createContactName={null}
                                  onPickContact={(contactId) =>
                                    updateRow(row.rowKey, {
                                      secondaryContactId: contactId,
                                    })
                                  }
                                  onPickCreate={() => {}}
                                  onClear={() =>
                                    updateRow(row.rowKey, {
                                      secondaryContactId: null,
                                    })
                                  }
                                  onClose={() => setOpenPicker(null)}
                                />
                              )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
