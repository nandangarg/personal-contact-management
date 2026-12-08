"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpDown,
  Menu,
  PanelLeftOpen,
  Plus,
  Search,
  StickyNote,
  Upload,
  X,
} from "lucide-react";
import type { ContactListItem, GroupItem } from "@/lib/types";
import { formatLabelName, getAvatarTone, getInitials } from "./ui-helpers";

const ROW_HEIGHT = 58;
const OVERSCAN = 8;

export type SortOrder = "name" | "updated";

interface ContactListPaneProps {
  contacts: ContactListItem[];
  totalCount: number;
  groupsById: Map<number, GroupItem>;
  selectedContactId: number | null;
  searchQuery: string;
  sortOrder: SortOrder;
  filterTitle: string;
  sidebarCollapsed: boolean;
  onSearchChange: (q: string) => void;
  onSortChange: (order: SortOrder) => void;
  onSelectContact: (id: number) => void;
  onCreateNew: () => void;
  onOpenImport: () => void;
  onExpandSidebar: () => void;
  onClearFilters: () => void;
}

export function ContactListPane({
  contacts,
  totalCount,
  groupsById,
  selectedContactId,
  searchQuery,
  sortOrder,
  filterTitle,
  sidebarCollapsed,
  onSearchChange,
  onSortChange,
  onSelectContact,
  onCreateNew,
  onOpenImport,
  onExpandSidebar,
  onClearFilters,
}: ContactListPaneProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(600);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    setViewportHeight(el.clientHeight);
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setViewportHeight(entry.contentRect.height);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Reset scroll to top when filter or search changes
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
      setScrollTop(0);
    }
  }, [searchQuery, filterTitle, sortOrder]);

  // '/' focuses instant search
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (
        e.key === "/" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA" &&
        document.activeElement?.tagName !== "SELECT"
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const { startIdx, endIdx, totalHeight } = useMemo(() => {
    const total = contacts.length * ROW_HEIGHT;
    const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
    const visibleCount = Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN * 2;
    const end = Math.min(contacts.length, start + visibleCount);
    return { startIdx: start, endIdx: end, totalHeight: total };
  }, [contacts.length, scrollTop, viewportHeight]);

  const visibleSlice = contacts.slice(startIdx, endIdx);

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      if (searchQuery) {
        onSearchChange("");
      } else {
        searchInputRef.current?.blur();
      }
    } else if (e.key === "ArrowDown" && contacts.length > 0) {
      e.preventDefault();
      const idx = contacts.findIndex((c) => c.id === selectedContactId);
      const next = contacts[Math.min(contacts.length - 1, idx + 1)] ?? contacts[0];
      onSelectContact(next.id);
    } else if (e.key === "ArrowUp" && contacts.length > 0) {
      e.preventDefault();
      const idx = contacts.findIndex((c) => c.id === selectedContactId);
      const prev = contacts[Math.max(0, idx - 1)] ?? contacts[0];
      onSelectContact(prev.id);
    }
  }

  return (
    <section
      aria-label="Contacts list"
      className="flex h-full w-full flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-app)] md:w-88 lg:w-96 md:shrink-0"
    >
      {/* Top toolbar */}
      <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 pt-2.5 pb-2.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {sidebarCollapsed && (
              <button
                type="button"
                onClick={onExpandSidebar}
                title="Open sidebar"
                className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <PanelLeftOpen className="hidden h-4 w-4 md:block" />
                <Menu className="h-4 w-4 md:hidden" />
              </button>
            )}
            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={onExpandSidebar}
                title="Open sidebar"
                className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] md:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
            )}
            <h1 className="truncate text-sm font-semibold text-[var(--text-primary)]">
              {filterTitle}
            </h1>
            <span className="rounded bg-[var(--bg-sidebar)] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
              {contacts.length.toLocaleString()}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSortChange(sortOrder === "name" ? "updated" : "name")}
              title={
                sortOrder === "name"
                  ? "Sorted by name (click for recently updated)"
                  : "Sorted by recently updated (click for name)"
              }
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <ArrowUpDown className="h-3 w-3" />
              <span>{sortOrder === "name" ? "A-Z" : "Recent"}</span>
            </button>
            <button
              type="button"
              onClick={onCreateNew}
              className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New</span>
            </button>
          </div>
        </div>

        {/* Instant client-side search */}
        <div className="relative flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-1.5 transition-colors focus-within:border-[var(--accent)] focus-within:bg-[var(--bg-surface)]">
          <Search className="mr-2 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search name, phone, email, org..."
            aria-label="Search contacts"
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label="Clear search"
              className="ml-1 rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <kbd className="ml-1 hidden rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] sm:inline-block">
              /
            </kbd>
          )}
        </div>
      </div>

      {/* Virtualized list */}
      <div
        ref={scrollRef}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        className="relative flex-1 overflow-y-auto"
      >
        {contacts.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            {totalCount === 0 ? (
              <>
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  Your contact directory is empty
                </p>
                <p className="mt-1 max-w-xs text-xs text-[var(--text-secondary)]">
                  Import a Google Contacts CSV export or add your first contact to get started.
                </p>
                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenImport}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Import CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={onCreateNew}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add contact</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  No contacts match
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Try another search term or clear your active label filter.
                </p>
                <button
                  type="button"
                  onClick={onClearFilters}
                  className="mt-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  Reset filters
                </button>
              </>
            )}
          </div>
        ) : (
          <div style={{ height: totalHeight, position: "relative" }}>
            {visibleSlice.map((contact, idx) => {
              const rowIndex = startIdx + idx;
              const isSelected = contact.id === selectedContactId;
              const tone = getAvatarTone(contact.displayName);
              const customLabels = contact.groupIds
                .map((gid) => groupsById.get(gid))
                .filter((g): g is GroupItem => Boolean(g && g.groupType === "USER_CONTACT_GROUP"));
              const subtitle =
                contact.primaryPhone ||
                contact.primaryEmail ||
                [contact.organizationTitle, contact.organizationName]
                  .filter(Boolean)
                  .join(" at ") ||
                "No phone or email";

              return (
                <button
                  key={contact.id}
                  type="button"
                  onClick={() => onSelectContact(contact.id)}
                  style={{
                    position: "absolute",
                    top: rowIndex * ROW_HEIGHT,
                    left: 0,
                    right: 0,
                    height: ROW_HEIGHT,
                  }}
                  className={`flex w-full items-center gap-3 border-b border-[var(--border-subtle)] px-3 text-left transition-colors duration-100 ${
                    isSelected
                      ? "bg-[var(--bg-selected)]"
                      : "hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  <div
                    style={{ backgroundColor: tone.bg, color: tone.fg }}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
                  >
                    {getInitials(contact.displayName)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-sm ${
                          isSelected
                            ? "font-semibold text-[var(--accent)]"
                            : "font-medium text-[var(--text-primary)]"
                        }`}
                      >
                        {contact.displayName}
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        {contact.hasNotes && (
                          <StickyNote
                            aria-label="Has notes"
                            className="h-3 w-3 text-[var(--text-muted)]"
                          />
                        )}
                        {customLabels.slice(0, 1).map((g) => (
                          <span
                            key={g.id}
                            className="max-w-20 truncate rounded bg-[var(--bg-sidebar)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]"
                          >
                            {formatLabelName(g.name)}
                          </span>
                        ))}
                        {customLabels.length > 1 && (
                          <span className="text-[10px] text-[var(--text-muted)]">
                            +{customLabels.length - 1}
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="truncate font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                      {subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
