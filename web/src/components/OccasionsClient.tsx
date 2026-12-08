"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { UserButton } from "@clerk/nextjs";
import {
  ArrowLeft,
  Cake,
  CalendarPlus,
  Check,
  Copy,
  Heart,
  Mail,
  Phone,
  Search,
  Sparkles,
} from "lucide-react";
import type { OccasionRecord } from "@/lib/contacts-repo";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function computeDaysUntil(monthDay: string, today: Date): number {
  const [mmStr, ddStr] = monthDay.split("-");
  const mm = Number(mmStr) - 1;
  const dd = Number(ddStr);
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let target = new Date(today.getFullYear(), mm, dd);
  if (target < startOfToday) {
    target = new Date(today.getFullYear() + 1, mm, dd);
  }
  return Math.round((target.getTime() - startOfToday.getTime()) / 86_400_000);
}

function formatMonthDay(monthDay: string): string {
  const [mmStr, ddStr] = monthDay.split("-");
  const idx = Number(mmStr) - 1;
  return `${MONTHS[idx] ?? mmStr} ${Number(ddStr)}`;
}

export function OccasionsClient({
  occasions,
}: {
  occasions: OccasionRecord[];
}) {
  const [viewMode, setViewMode] = useState<"upcoming" | "all" | "month">("upcoming");
  const [selectedMonth, setSelectedMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [typeFilter, setTypeFilter] = useState<"all" | "Birthday" | "Anniversary">("all");
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const enriched = useMemo(() => {
    const today = new Date();
    return occasions
      .map((o) => {
        const daysUntil = computeDaysUntil(o.monthDay, today);
        const monthNum = Number(o.monthDay.split("-")[0]);
        return { ...o, daysUntil, monthNum };
      })
      .sort((a, b) => a.daysUntil - b.daysUntil || a.displayName.localeCompare(b.displayName));
  }, [occasions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((o) => {
      if (viewMode === "upcoming" && o.daysUntil > 30) return false;
      if (viewMode === "month" && o.monthNum !== selectedMonth) return false;
      if (typeFilter === "Birthday" && o.occasionType !== "Birthday") return false;
      if (typeFilter === "Anniversary" && o.occasionType !== "Anniversary") return false;
      if (q) {
        const hay = `${o.displayName} ${o.occasionType} ${o.groupNames.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enriched, viewMode, selectedMonth, typeFilter, search]);

  const upcomingCount = useMemo(
    () => enriched.filter((o) => o.daysUntil <= 30).length,
    [enriched]
  );

  async function copyWish(id: string, displayName: string, occasionType: string) {
    const first = displayName.split(/\s+/)[0] || displayName;
    const text =
      occasionType === "Birthday"
        ? `Happy Birthday, ${first}! Wishing you a wonderful year ahead.`
        : occasionType === "Anniversary"
          ? `Happy Anniversary, ${first}! Wishing you both lots of joy.`
          : `Warm wishes on ${occasionType}, ${first}!`;
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
  }

  return (
    <div className="flex h-screen flex-col overflow-y-auto bg-[var(--bg-app)]">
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
            Birthdays &amp; Anniversaries
          </span>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/import/calendar"
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            <span>Import Calendar</span>
          </Link>
          <UserButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setViewMode("upcoming")}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  viewMode === "upcoming"
                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                }`}
              >
                Next 30 days ({upcomingCount})
              </button>
              <button
                type="button"
                onClick={() => setViewMode("all")}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  viewMode === "all"
                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                }`}
              >
                All ({enriched.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode("month")}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  viewMode === "month"
                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                }`}
              >
                By month
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={typeFilter}
                onChange={(e) =>
                  setTypeFilter(e.target.value as "all" | "Birthday" | "Anniversary")
                }
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 text-xs text-[var(--text-primary)]"
              >
                <option value="all">All occasions</option>
                <option value="Birthday">Birthdays</option>
                <option value="Anniversary">Anniversaries</option>
              </select>

              <div className="flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1">
                <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name or label..."
                  className="w-40 bg-transparent text-xs focus:outline-none"
                />
              </div>
            </div>
          </div>

          {viewMode === "month" && (
            <div className="flex flex-wrap gap-1.5">
              {MONTHS.map((m, idx) => {
                const monthNum = idx + 1;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSelectedMonth(monthNum)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                      selectedMonth === monthNum
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          )}

          {filtered.length === 0 ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No occasions found in this view
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Import your Google Calendar export to link birthdays and anniversaries to contacts.
              </p>
              <Link
                href="/import/calendar"
                className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                <span>Import Google Calendar</span>
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              {filtered.map((item) => {
                const countdownLabel =
                  item.daysUntil === 0
                    ? "Today"
                    : item.daysUntil === 1
                      ? "Tomorrow"
                      : `In ${item.daysUntil}d`;

                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div
                        className={`flex w-16 shrink-0 flex-col items-center rounded-lg border px-2 py-1.5 text-center ${
                          item.daysUntil <= 7
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-primary)]"
                        }`}
                      >
                        <span className="font-mono text-xs font-semibold">
                          {formatMonthDay(item.monthDay)}
                        </span>
                        <span className="text-[10px] opacity-80">{countdownLabel}</span>
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                            {item.displayName}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
                            {item.occasionType === "Birthday" ? (
                              <Cake className="h-3 w-3 text-[var(--accent)]" />
                            ) : item.occasionType === "Anniversary" ? (
                              <Heart className="h-3 w-3 text-[var(--danger)]" />
                            ) : (
                              <Sparkles className="h-3 w-3 text-[var(--text-muted)]" />
                            )}
                            <span>{item.occasionType}</span>
                          </span>
                          {item.groupNames.slice(0, 2).map((gn) => (
                            <span
                              key={gn}
                              className="rounded bg-[var(--bg-sidebar)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]"
                            >
                              {gn}
                            </span>
                          ))}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                          {item.primaryPhone && (
                            <a
                              href={`tel:${item.primaryPhone}`}
                              className="inline-flex items-center gap-1 font-mono hover:text-[var(--accent)]"
                            >
                              <Phone className="h-3 w-3" />
                              <span>{item.primaryPhone}</span>
                            </a>
                          )}
                          {item.primaryEmail && (
                            <a
                              href={`mailto:${item.primaryEmail}`}
                              className="inline-flex items-center gap-1 hover:text-[var(--accent)]"
                            >
                              <Mail className="h-3 w-3" />
                              <span>{item.primaryEmail}</span>
                            </a>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void copyWish(item.id, item.displayName, item.occasionType)
                        }
                        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        {copiedId === item.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
                            <span className="text-[var(--accent)]">Wish copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy wish</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
