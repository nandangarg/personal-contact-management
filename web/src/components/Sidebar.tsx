"use client";

import Link from "next/link";
import { useState } from "react";
import { UserButton } from "@clerk/nextjs";
import {
  Cake,
  CalendarPlus,
  Check,
  FolderOpen,
  PanelLeftClose,
  Pencil,
  Plus,
  Star,
  Tag,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import type { GroupItem } from "@/lib/types";
import { formatLabelName } from "./ui-helpers";

export type SidebarFilter =
  | { kind: "all" }
  | { kind: "starred" }
  | { kind: "unlabeled" }
  | { kind: "group"; groupId: number };

interface SidebarProps {
  totalContacts: number;
  starredCount: number;
  unlabeledCount: number;
  groups: GroupItem[];
  activeFilter: SidebarFilter;
  onSelectFilter: (filter: SidebarFilter) => void;
  onCreateGroup: (name: string) => Promise<void>;
  onRenameGroup: (groupId: number, name: string) => Promise<void>;
  onDeleteGroup: (groupId: number) => Promise<void>;
  onCollapse: () => void;
}

export function Sidebar({
  totalContacts,
  starredCount,
  unlabeledCount,
  groups,
  activeFilter,
  onSelectFilter,
  onCreateGroup,
  onRenameGroup,
  onDeleteGroup,
  onCollapse,
}: SidebarProps) {
  const [creatingLabel, setCreatingLabel] = useState(false);
  const [newLabelName, setNewLabelName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [submittingCreate, setSubmittingCreate] = useState(false);

  const [editingGroupId, setEditingGroupId] = useState<number | null>(null);
  const [editingGroupName, setEditingGroupName] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const systemGroups = groups.filter((g) => g.groupType === "SYSTEM_CONTACT_GROUP");
  const userGroups = groups.filter((g) => g.groupType === "USER_CONTACT_GROUP");

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newLabelName.trim();
    if (!trimmed) return;
    setSubmittingCreate(true);
    setCreateError(null);
    try {
      await onCreateGroup(trimmed);
      setNewLabelName("");
      setCreatingLabel(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Could not create label");
    } finally {
      setSubmittingCreate(false);
    }
  }

  async function handleRenameSubmit(groupId: number) {
    const trimmed = editingGroupName.trim();
    if (!trimmed) return;
    await onRenameGroup(groupId, trimmed);
    setEditingGroupId(null);
  }

  const isSelected = (candidate: SidebarFilter) => {
    if (candidate.kind !== activeFilter.kind) return false;
    if (candidate.kind === "group" && activeFilter.kind === "group") {
      return candidate.groupId === activeFilter.groupId;
    }
    return true;
  };

  const navItemClass = (selected: boolean) =>
    `group flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-sm transition-colors duration-150 ${
      selected
        ? "bg-[var(--accent-soft)] font-medium text-[var(--accent)]"
        : "text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
    }`;

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
      <div className="flex h-13 items-center justify-between border-b border-[var(--border-subtle)] px-3">
        <div className="flex items-center gap-2.5">
          <UserButton />
          <span className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            Contacts
          </span>
        </div>
        <button
          type="button"
          onClick={onCollapse}
          title="Collapse sidebar"
          className="rounded p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-2.5 py-3">
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => onSelectFilter({ kind: "all" })}
            className={navItemClass(isSelected({ kind: "all" }))}
          >
            <span className="flex items-center gap-2 truncate">
              <Users className="h-4 w-4 shrink-0 opacity-75" />
              <span>All contacts</span>
            </span>
            <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              {totalContacts.toLocaleString()}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectFilter({ kind: "starred" })}
            className={navItemClass(isSelected({ kind: "starred" }))}
          >
            <span className="flex items-center gap-2 truncate">
              <Star className="h-4 w-4 shrink-0 opacity-75" />
              <span>Starred</span>
            </span>
            <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              {starredCount.toLocaleString()}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectFilter({ kind: "unlabeled" })}
            className={navItemClass(isSelected({ kind: "unlabeled" }))}
          >
            <span className="flex items-center gap-2 truncate">
              <FolderOpen className="h-4 w-4 shrink-0 opacity-75" />
              <span>No custom label</span>
            </span>
            <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              {unlabeledCount.toLocaleString()}
            </span>
          </button>
        </div>

        <div className="mt-5">
          <div className="mb-1.5 flex items-center justify-between px-2">
            <span className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
              Labels
            </span>
            <button
              type="button"
              onClick={() => {
                setCreatingLabel((v) => !v);
                setCreateError(null);
              }}
              title="Create label"
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New</span>
            </button>
          </div>

          {creatingLabel && (
            <form onSubmit={handleCreateSubmit} className="mb-2 px-1">
              <div className="flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1 focus-within:border-[var(--accent)]">
                <input
                  type="text"
                  value={newLabelName}
                  onChange={(e) => setNewLabelName(e.target.value)}
                  placeholder="Label name..."
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setCreatingLabel(false);
                      setNewLabelName("");
                    }
                  }}
                  className="min-w-0 flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submittingCreate || !newLabelName.trim()}
                  title="Save label"
                  className="rounded p-0.5 text-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-40"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreatingLabel(false);
                    setNewLabelName("");
                  }}
                  title="Cancel"
                  className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {createError && (
                <p className="mt-1 px-1 text-xs text-[var(--danger)]">{createError}</p>
              )}
            </form>
          )}

          <div className="space-y-0.5">
            {userGroups.map((group) => {
              const selected = isSelected({ kind: "group", groupId: group.id });
              if (editingGroupId === group.id) {
                return (
                  <div
                    key={group.id}
                    className="flex items-center gap-1 rounded-md border border-[var(--accent)] bg-[var(--bg-surface)] px-2 py-1"
                  >
                    <input
                      type="text"
                      value={editingGroupName}
                      onChange={(e) => setEditingGroupName(e.target.value)}
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void handleRenameSubmit(group.id);
                        if (e.key === "Escape") setEditingGroupId(null);
                      }}
                      className="min-w-0 flex-1 bg-transparent text-sm focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleRenameSubmit(group.id)}
                      className="rounded p-0.5 text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingGroupId(null)}
                      className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              }

              if (confirmDeleteId === group.id) {
                return (
                  <div
                    key={group.id}
                    className="flex items-center justify-between rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-2 py-1 text-xs"
                  >
                    <span className="truncate font-medium text-[var(--danger)]">
                      Delete &ldquo;{group.name}&rdquo;?
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteGroup(group.id);
                          setConfirmDeleteId(null);
                        }}
                        className="rounded bg-[var(--danger)] px-1.5 py-0.5 font-medium text-white"
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded px-1.5 py-0.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                      >
                        No
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={group.id}
                  className={`group flex items-center justify-between rounded-md px-2.5 py-1.5 text-sm transition-colors duration-150 ${
                    selected
                      ? "bg-[var(--accent-soft)] font-medium text-[var(--accent)]"
                      : "text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectFilter({ kind: "group", groupId: group.id })}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <Tag className="h-3.5 w-3.5 shrink-0 opacity-70" />
                    <span className="truncate">{formatLabelName(group.name)}</span>
                  </button>
                  <div className="flex items-center gap-1">
                    <div className="hidden items-center gap-0.5 group-hover:flex">
                      <button
                        type="button"
                        title="Rename label"
                        onClick={() => {
                          setEditingGroupId(group.id);
                          setEditingGroupName(group.name);
                        }}
                        className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="Delete label"
                        onClick={() => setConfirmDeleteId(group.id)}
                        className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-[var(--text-muted)] group-hover:hidden">
                      {group.contactCount}
                    </span>
                  </div>
                </div>
              );
            })}

            {systemGroups.length > 0 && (
              <div className="pt-2">
                <div className="mb-1 px-2 text-[11px] font-medium text-[var(--text-muted)]">
                  System groups
                </div>
                {systemGroups.map((group) => (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => onSelectFilter({ kind: "group", groupId: group.id })}
                    className={navItemClass(isSelected({ kind: "group", groupId: group.id }))}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Tag className="h-3.5 w-3.5 shrink-0 opacity-55" />
                      <span className="truncate">{formatLabelName(group.name)}</span>
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                      {group.contactCount}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {groups.length === 0 && !creatingLabel && (
              <p className="px-2 py-2 text-xs text-[var(--text-muted)]">
                No labels yet. Click New to organize contacts.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Extensible workspace tools footer */}
      <div className="space-y-0.5 border-t border-[var(--border-subtle)] p-2.5">
        <div className="mb-1 px-2 text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
          Tools
        </div>
        <Link
          href="/occasions"
          prefetch={false}
          className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-sm text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-hover)]"
        >
          <Cake className="h-4 w-4 text-[var(--text-secondary)]" />
          <span>Birthdays &amp; Anniversaries</span>
        </Link>
        <Link
          href="/import/calendar"
          prefetch={false}
          className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-sm text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-hover)]"
        >
          <CalendarPlus className="h-4 w-4 text-[var(--text-secondary)]" />
          <span>Import Google Calendar</span>
        </Link>
        <Link
          href="/import"
          prefetch={false}
          className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-sm text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-hover)]"
        >
          <Upload className="h-4 w-4 text-[var(--text-secondary)]" />
          <span>Import Google CSV</span>
        </Link>
      </div>
    </aside>
  );
}
