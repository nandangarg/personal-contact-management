"use client";

import { useCallback, useMemo, useState } from "react";
import type {
  ContactDetail,
  ContactInput,
  ContactListItem,
  GroupItem,
} from "@/lib/types";
import { ContactDetailPane } from "./ContactDetailPane";
import { ContactListPane, type SortOrder } from "./ContactListPane";
import { CsvImportPanel } from "./CsvImportPanel";
import { Sidebar, type SidebarFilter } from "./Sidebar";
import { buildSearchText, formatLabelName } from "./ui-helpers";

interface ContactsWorkspaceProps {
  initialContacts: ContactListItem[];
  initialGroups: GroupItem[];
  initialDetail: ContactDetail | null;
}

export function ContactsWorkspace({
  initialContacts,
  initialGroups,
  initialDetail,
}: ContactsWorkspaceProps) {
  const [contacts, setContacts] = useState<ContactListItem[]>(initialContacts);
  const [groups, setGroups] = useState<GroupItem[]>(initialGroups);

  const [filter, setFilter] = useState<SidebarFilter>({ kind: "all" });
  const [searchQuery, setSearchQuery] = useState("");
  const [sortOrder, setSortOrder] = useState<SortOrder>("name");

  const [selectedId, setSelectedId] = useState<number | null>(
    initialDetail?.id ?? initialContacts[0]?.id ?? null
  );
  const [detail, setDetail] = useState<ContactDetail | null>(initialDetail);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [mode, setMode] = useState<"view" | "edit" | "create">("view");

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState<"list" | "detail">("list");
  const [importOpen, setImportOpen] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const groupsById = useMemo(
    () => new Map(groups.map((g) => [g.id, g])),
    [groups]
  );

  const starredGroupId = useMemo(
    () => groups.find((g) => g.name === "* starred")?.id ?? null,
    [groups]
  );

  const userGroupIds = useMemo(
    () =>
      new Set(
        groups
          .filter((g) => g.groupType === "USER_CONTACT_GROUP")
          .map((g) => g.id)
      ),
    [groups]
  );

  // Precompute normalized lowercase search strings once when contacts/groups update
  const searchIndex = useMemo(() => {
    const groupNamesById = new Map(
      groups.map((g) => [g.id, `${g.name} ${formatLabelName(g.name)}`])
    );
    const map = new Map<number, string>();
    for (const c of contacts) {
      map.set(c.id, buildSearchText(c, groupNamesById));
    }
    return map;
  }, [contacts, groups]);

  const starredCount = useMemo(() => {
    if (!starredGroupId) return 0;
    return contacts.filter((c) => c.groupIds.includes(starredGroupId)).length;
  }, [contacts, starredGroupId]);

  const unlabeledCount = useMemo(() => {
    return contacts.filter(
      (c) => !c.groupIds.some((gid) => userGroupIds.has(gid))
    ).length;
  }, [contacts, userGroupIds]);

  const filteredContacts = useMemo(() => {
    const terms = searchQuery
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const list = contacts.filter((c) => {
      if (filter.kind === "starred") {
        if (!starredGroupId || !c.groupIds.includes(starredGroupId)) return false;
      } else if (filter.kind === "unlabeled") {
        if (c.groupIds.some((gid) => userGroupIds.has(gid))) return false;
      } else if (filter.kind === "group") {
        if (!c.groupIds.includes(filter.groupId)) return false;
      }

      if (terms.length > 0) {
        const haystack = searchIndex.get(c.id) ?? "";
        for (const term of terms) {
          if (!haystack.includes(term)) return false;
        }
      }
      return true;
    });

    if (sortOrder === "updated") {
      return [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    return list;
  }, [contacts, filter, searchQuery, sortOrder, starredGroupId, userGroupIds, searchIndex]);

  const filterTitle = useMemo(() => {
    if (filter.kind === "all") return "All contacts";
    if (filter.kind === "starred") return "Starred";
    if (filter.kind === "unlabeled") return "No custom label";
    const g = groupsById.get(filter.groupId);
    return g ? formatLabelName(g.name) : "Label";
  }, [filter, groupsById]);

  const refreshWorkspace = useCallback(async () => {
    const res = await fetch("/api/contacts", { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as {
      contacts: ContactListItem[];
      groups: GroupItem[];
    };
    setContacts(data.contacts);
    setGroups(data.groups);
  }, []);

  const loadDetail = useCallback(async (contactId: number) => {
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/contacts/${contactId}`, { cache: "no-store" });
      if (!res.ok) {
        setDetail(null);
        return;
      }
      const data = (await res.json()) as { detail: ContactDetail };
      setDetail(data.detail);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const handleSelectContact = useCallback(
    (id: number) => {
      setSelectedId(id);
      setMode("view");
      setMobilePane("detail");
      void loadDetail(id);
    },
    [loadDetail]
  );

  function reconcileGroupCounts(nextContacts: ContactListItem[], baseGroups: GroupItem[]) {
    const counts = new Map<number, number>();
    for (const c of nextContacts) {
      for (const gid of c.groupIds) {
        counts.set(gid, (counts.get(gid) ?? 0) + 1);
      }
    }
    return baseGroups.map((g) => ({ ...g, contactCount: counts.get(g.id) ?? 0 }));
  }

  async function handleCreateGroup(name: string) {
    const res = await fetch("/api/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const json = (await res.json()) as { group?: GroupItem; error?: string };
    if (!res.ok || !json.group) {
      throw new Error(json.error || "Could not create label");
    }
    setGroups((prev) =>
      [...prev, json.group!].sort((a, b) => a.name.localeCompare(b.name))
    );
  }

  async function handleRenameGroup(groupId: number, name: string) {
    const res = await fetch(`/api/groups/${groupId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const json = (await res.json()) as { group?: GroupItem; error?: string };
    if (!res.ok || !json.group) {
      setErrorBanner(json.error || "Could not rename label");
      return;
    }
    setGroups((prev) => prev.map((g) => (g.id === groupId ? json.group! : g)));
  }

  async function handleDeleteGroup(groupId: number) {
    const res = await fetch(`/api/groups/${groupId}`, { method: "DELETE" });
    if (!res.ok) {
      setErrorBanner("Failed to delete label");
      return;
    }
    setGroups((prev) => prev.filter((g) => g.id !== groupId));
    setContacts((prev) =>
      prev.map((c) => ({
        ...c,
        groupIds: c.groupIds.filter((id) => id !== groupId),
      }))
    );
    setDetail((prev) =>
      prev
        ? { ...prev, groupIds: prev.groupIds.filter((id) => id !== groupId) }
        : null
    );
    if (filter.kind === "group" && filter.groupId === groupId) {
      setFilter({ kind: "all" });
    }
  }

  async function handleSaveContact(input: ContactInput, existingId?: number) {
    const url = existingId ? `/api/contacts/${existingId}` : "/api/contacts";
    const method = existingId ? "PATCH" : "POST";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const json = (await res.json()) as {
      detail?: ContactDetail;
      listItem?: ContactListItem;
      error?: string;
    };
    if (!res.ok || !json.detail || !json.listItem) {
      throw new Error(json.error || "Could not save contact");
    }

    const nextContacts = existingId
      ? contacts.map((c) => (c.id === existingId ? json.listItem! : c))
      : [json.listItem, ...contacts].sort((a, b) =>
          a.displayName.localeCompare(b.displayName)
        );
    setContacts(nextContacts);
    setGroups((prev) => reconcileGroupCounts(nextContacts, prev));
    setDetail(json.detail);
    setSelectedId(json.detail.id);
    setMode("view");
  }

  async function handleDeleteContact(contactId: number) {
    const res = await fetch(`/api/contacts/${contactId}`, { method: "DELETE" });
    if (!res.ok) {
      setErrorBanner("Failed to delete contact");
      return;
    }
    const nextContacts = contacts.filter((c) => c.id !== contactId);
    setContacts(nextContacts);
    setGroups((prev) => reconcileGroupCounts(nextContacts, prev));
    const nextSelected =
      filteredContacts.find((c) => c.id !== contactId)?.id ??
      nextContacts[0]?.id ??
      null;
    setSelectedId(nextSelected);
    if (nextSelected) {
      void loadDetail(nextSelected);
    } else {
      setDetail(null);
    }
    setMobilePane("list");
  }

  async function handleToggleGroup(
    contactId: number,
    groupId: number,
    nextAssigned: boolean
  ) {
    if (!detail || detail.id !== contactId) return;
    const nextGroupIds = nextAssigned
      ? [...new Set([...detail.groupIds, groupId])]
      : detail.groupIds.filter((id) => id !== groupId);

    const res = await fetch(`/api/contacts/${contactId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupIds: nextGroupIds }),
    });
    const json = (await res.json()) as {
      detail?: ContactDetail;
      listItem?: ContactListItem;
    };
    if (!res.ok || !json.detail || !json.listItem) return;

    const nextContacts = contacts.map((c) =>
      c.id === contactId ? json.listItem! : c
    );
    setContacts(nextContacts);
    setGroups((prev) => reconcileGroupCounts(nextContacts, prev));
    setDetail(json.detail);
  }

  async function handleCreateAndAssignGroup(contactId: number, name: string) {
    const res = await fetch("/api/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const json = (await res.json()) as { group?: GroupItem };
    if (!res.ok || !json.group) return;
    setGroups((prev) =>
      [...prev, json.group!].sort((a, b) => a.name.localeCompare(b.name))
    );
    await handleToggleGroup(contactId, json.group.id, true);
  }

  async function handleSaveNotes(contactId: number, notes: string) {
    const res = await fetch(`/api/contacts/${contactId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes }),
    });
    const json = (await res.json()) as {
      detail?: ContactDetail;
      listItem?: ContactListItem;
    };
    if (!res.ok || !json.detail || !json.listItem) return;
    setContacts((prev) =>
      prev.map((c) => (c.id === contactId ? json.listItem! : c))
    );
    setDetail(json.detail);
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--bg-app)]">
      {errorBanner && (
        <div className="flex items-center justify-between border-b border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-2 text-xs text-[var(--danger)]">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {importOpen && (
        <CsvImportPanel
          onClose={() => setImportOpen(false)}
          onImported={refreshWorkspace}
        />
      )}

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop sidebar */}
        {!sidebarCollapsed && (
          <div className="hidden h-full md:block">
            <Sidebar
              totalContacts={contacts.length}
              starredCount={starredCount}
              unlabeledCount={unlabeledCount}
              groups={groups}
              activeFilter={filter}
              onSelectFilter={(next) => {
                setFilter(next);
                setMobilePane("list");
              }}
              onCreateGroup={handleCreateGroup}
              onRenameGroup={handleRenameGroup}
              onDeleteGroup={handleDeleteGroup}
              onOpenImport={() => setImportOpen((o) => !o)}
              onCollapse={() => setSidebarCollapsed(true)}
            />
          </div>
        )}

        {/* Mobile sidebar drawer */}
        {mobileSidebarOpen && (
          <div className="fixed inset-0 z-40 flex md:hidden">
            <div
              className="fixed inset-0 bg-black/25"
              onClick={() => setMobileSidebarOpen(false)}
            />
            <div className="relative z-10 h-full">
              <Sidebar
                totalContacts={contacts.length}
                starredCount={starredCount}
                unlabeledCount={unlabeledCount}
                groups={groups}
                activeFilter={filter}
                onSelectFilter={(next) => {
                  setFilter(next);
                  setMobileSidebarOpen(false);
                  setMobilePane("list");
                }}
                onCreateGroup={handleCreateGroup}
                onRenameGroup={handleRenameGroup}
                onDeleteGroup={handleDeleteGroup}
                onOpenImport={() => {
                  setImportOpen(true);
                  setMobileSidebarOpen(false);
                }}
                onCollapse={() => setMobileSidebarOpen(false)}
              />
            </div>
          </div>
        )}

        {/* Middle list column */}
        <div
          className={`h-full w-full md:w-auto ${
            mobilePane === "detail" && mode !== "view"
              ? "hidden md:flex"
              : mobilePane === "detail"
                ? "hidden md:flex"
                : "flex"
          }`}
        >
          <ContactListPane
            contacts={filteredContacts}
            totalCount={contacts.length}
            groupsById={groupsById}
            selectedContactId={selectedId}
            searchQuery={searchQuery}
            sortOrder={sortOrder}
            filterTitle={filterTitle}
            sidebarCollapsed={sidebarCollapsed}
            onSearchChange={setSearchQuery}
            onSortChange={setSortOrder}
            onSelectContact={handleSelectContact}
            onCreateNew={() => {
              setMode("create");
              setMobilePane("detail");
            }}
            onOpenImport={() => setImportOpen(true)}
            onExpandSidebar={() => {
              if (window.innerWidth < 768) {
                setMobileSidebarOpen(true);
              } else {
                setSidebarCollapsed(false);
              }
            }}
            onClearFilters={() => {
              setFilter({ kind: "all" });
              setSearchQuery("");
            }}
          />
        </div>

        {/* Right detail / editor pane */}
        <div
          className={`min-w-0 flex-1 ${
            mobilePane === "list" ? "hidden md:flex" : "flex"
          }`}
        >
          <ContactDetailPane
            key={`${detail?.id ?? "none"}-${mode}`}
            detail={detail}
            loading={loadingDetail}
            mode={mode}
            groups={groups}
            onBackMobile={() => {
              setMobilePane("list");
              setMode("view");
            }}
            onStartEdit={() => setMode("edit")}
            onCancelEdit={() => {
              setMode("view");
              if (!selectedId) setMobilePane("list");
            }}
            onSaveContact={handleSaveContact}
            onDeleteContact={handleDeleteContact}
            onToggleGroup={handleToggleGroup}
            onCreateAndAssignGroup={handleCreateAndAssignGroup}
            onSaveNotes={handleSaveNotes}
          />
        </div>
      </div>
    </div>
  );
}
