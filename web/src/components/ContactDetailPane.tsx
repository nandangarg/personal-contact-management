"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Building2,
  Calendar,
  Check,
  Copy,
  Globe,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Save,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import type {
  AddressValue,
  ContactDetail,
  ContactInput,
  GroupItem,
  LabeledValue,
} from "@/lib/types";
import { formatLabelName, getAvatarTone, getInitials } from "./ui-helpers";

interface ContactDetailPaneProps {
  detail: ContactDetail | null;
  loading: boolean;
  mode: "view" | "edit" | "create";
  groups: GroupItem[];
  onBackMobile: () => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveContact: (input: ContactInput, existingId?: number) => Promise<void>;
  onDeleteContact: (id: number) => Promise<void>;
  onToggleGroup: (contactId: number, groupId: number, nextAssigned: boolean) => Promise<void>;
  onCreateAndAssignGroup: (contactId: number, name: string) => Promise<void>;
  onSaveNotes: (contactId: number, notes: string) => Promise<void>;
}

function emptyContactInput(): ContactInput {
  return {
    firstName: "",
    middleName: "",
    lastName: "",
    namePrefix: "",
    nameSuffix: "",
    nickname: "",
    organizationName: "",
    organizationTitle: "",
    organizationDepartment: "",
    birthday: "",
    notes: "",
    phones: [{ label: "Mobile", value: "" }],
    emails: [{ label: "Personal", value: "" }],
    addresses: [],
    websites: [],
    events: [],
    groupIds: [],
  };
}

function detailToInput(detail: ContactDetail): ContactInput {
  return {
    firstName: detail.firstName ?? "",
    middleName: detail.middleName ?? "",
    lastName: detail.lastName ?? "",
    namePrefix: detail.namePrefix ?? "",
    nameSuffix: detail.nameSuffix ?? "",
    nickname: detail.nickname ?? "",
    organizationName: detail.organizationName ?? "",
    organizationTitle: detail.organizationTitle ?? "",
    organizationDepartment: detail.organizationDepartment ?? "",
    birthday: detail.birthday ?? "",
    notes: detail.notes ?? "",
    photoUrl: detail.photoUrl ?? "",
    phones:
      detail.phones.length > 0
        ? detail.phones.map((p) => ({ label: p.label ?? "", value: p.value }))
        : [],
    emails:
      detail.emails.length > 0
        ? detail.emails.map((e) => ({ label: e.label ?? "", value: e.value }))
        : [],
    addresses: detail.addresses.map((a) => ({ ...a })),
    websites: detail.websites.map((w) => ({ label: w.label ?? "", value: w.value })),
    events: detail.events.map((ev) => ({ label: ev.label ?? "", value: ev.value })),
    groupIds: [...detail.groupIds],
  };
}

export function ContactDetailPane({
  detail,
  loading,
  mode,
  groups,
  onBackMobile,
  onStartEdit,
  onCancelEdit,
  onSaveContact,
  onDeleteContact,
  onToggleGroup,
  onCreateAndAssignGroup,
  onSaveNotes,
}: ContactDetailPaneProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Inline note editing in view mode
  const [noteDraft, setNoteDraft] = useState(() => detail?.notes ?? "");
  const [savingNote, setSavingNote] = useState(false);
  const [noteSavedToast, setNoteSavedToast] = useState(false);

  // Inline label dropdown in view mode
  const [labelPickerOpen, setLabelPickerOpen] = useState(false);
  const [labelSearch, setLabelSearch] = useState("");
  const [creatingLabel, setCreatingLabel] = useState(false);

  // Full form state (edit/create)
  const [form, setForm] = useState<ContactInput>(() =>
    mode === "create"
      ? emptyContactInput()
      : detail
        ? detailToInput(detail)
        : emptyContactInput()
  );
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const groupsById = useMemo(
    () => new Map(groups.map((g) => [g.id, g])),
    [groups]
  );

  const filteredPickerGroups = useMemo(() => {
    const q = labelSearch.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        formatLabelName(g.name).toLowerCase().includes(q)
    );
  }, [groups, labelSearch]);

  const exactLabelMatch = useMemo(() => {
    const q = labelSearch.trim().toLowerCase();
    if (!q) return true;
    return groups.some(
      (g) =>
        g.name.toLowerCase() === q ||
        formatLabelName(g.name).toLowerCase() === q
    );
  }, [groups, labelSearch]);

  async function copyValue(key: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1500);
  }

  async function handleNoteSave() {
    if (!detail) return;
    setSavingNote(true);
    try {
      await onSaveNotes(detail.id, noteDraft);
      setNoteSavedToast(true);
      setTimeout(() => setNoteSavedToast(false), 1600);
    } finally {
      setSavingNote(false);
    }
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSavingForm(true);
    setFormError(null);
    try {
      await onSaveContact(form, mode === "edit" && detail ? detail.id : undefined);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save contact");
    } finally {
      setSavingForm(false);
    }
  }

  if (loading && mode === "view") {
    return (
      <div className="flex-1 overflow-y-auto bg-[var(--bg-surface)] p-6 md:p-8">
        <div className="mx-auto max-w-2xl animate-pulse space-y-6">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 rounded-full bg-[var(--bg-hover)]" />
            <div className="space-y-2">
              <div className="h-5 w-48 rounded bg-[var(--bg-hover)]" />
              <div className="h-3.5 w-32 rounded bg-[var(--bg-hover)]" />
            </div>
          </div>
          <div className="h-24 rounded-lg bg-[var(--bg-sidebar)]" />
          <div className="h-36 rounded-lg bg-[var(--bg-sidebar)]" />
        </div>
      </div>
    );
  }

  if (!detail && mode === "view") {
    return (
      <div className="hidden flex-1 flex-col items-center justify-center bg-[var(--bg-surface)] p-8 text-center md:flex">
        <p className="text-sm font-medium text-[var(--text-primary)]">
          Select a contact to inspect or edit
        </p>
        <p className="mt-1 max-w-sm text-xs text-[var(--text-secondary)]">
          Use the search bar (<kbd className="font-mono">/</kbd>) or labels on the left to filter your directory.
        </p>
      </div>
    );
  }

  if (mode === "edit" || mode === "create") {
    const updateLabeledList = (
      field: "phones" | "emails" | "websites" | "events",
      idx: number,
      key: keyof LabeledValue,
      val: string
    ) => {
      const list = [...(form[field] ?? [])];
      list[idx] = { ...list[idx], [key]: val };
      setForm({ ...form, [field]: list });
    };

    const removeLabeledRow = (
      field: "phones" | "emails" | "websites" | "events",
      idx: number
    ) => {
      const list = [...(form[field] ?? [])];
      list.splice(idx, 1);
      setForm({ ...form, [field]: list });
    };

    const addLabeledRow = (
      field: "phones" | "emails" | "websites" | "events",
      defaultLabel: string
    ) => {
      setForm({
        ...form,
        [field]: [...(form[field] ?? []), { label: defaultLabel, value: "" }],
      });
    };

    const updateAddress = (idx: number, key: keyof AddressValue, val: string) => {
      const list = [...(form.addresses ?? [])];
      list[idx] = { ...list[idx], [key]: val };
      setForm({ ...form, addresses: list });
    };

    const inputCls =
      "w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2.5 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:outline-none";

    return (
      <div className="flex-1 overflow-y-auto bg-[var(--bg-surface)]">
        <form onSubmit={handleFormSubmit} className="mx-auto max-w-2xl p-6 md:p-8">
          <div className="mb-6 flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCancelEdit}
                className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] md:hidden"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                {mode === "create" ? "New contact" : `Edit ${detail?.displayName}`}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCancelEdit}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingForm}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{savingForm ? "Saving..." : "Save contact"}</span>
              </button>
            </div>
          </div>

          {formError && (
            <div className="mb-4 rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
              {formError}
            </div>
          )}

          <div className="space-y-6">
            {/* Name */}
            <fieldset className="space-y-3">
              <legend className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Name
              </legend>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  placeholder="First name"
                  value={form.firstName ?? ""}
                  onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                  className={inputCls}
                />
                <input
                  type="text"
                  placeholder="Middle name"
                  value={form.middleName ?? ""}
                  onChange={(e) => setForm({ ...form, middleName: e.target.value })}
                  className={inputCls}
                />
                <input
                  type="text"
                  placeholder="Last name"
                  value={form.lastName ?? ""}
                  onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  placeholder="Prefix (Dr., Mr.)"
                  value={form.namePrefix ?? ""}
                  onChange={(e) => setForm({ ...form, namePrefix: e.target.value })}
                  className={inputCls}
                />
                <input
                  type="text"
                  placeholder="Suffix (Jr., PhD)"
                  value={form.nameSuffix ?? ""}
                  onChange={(e) => setForm({ ...form, nameSuffix: e.target.value })}
                  className={inputCls}
                />
                <input
                  type="text"
                  placeholder="Nickname"
                  value={form.nickname ?? ""}
                  onChange={(e) => setForm({ ...form, nickname: e.target.value })}
                  className={inputCls}
                />
              </div>
            </fieldset>

            {/* Organization */}
            <fieldset className="space-y-3">
              <legend className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Organization
              </legend>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  placeholder="Company / Organization"
                  value={form.organizationName ?? ""}
                  onChange={(e) =>
                    setForm({ ...form, organizationName: e.target.value })
                  }
                  className={inputCls}
                />
                <input
                  type="text"
                  placeholder="Title / Role"
                  value={form.organizationTitle ?? ""}
                  onChange={(e) =>
                    setForm({ ...form, organizationTitle: e.target.value })
                  }
                  className={inputCls}
                />
                <input
                  type="text"
                  placeholder="Department"
                  value={form.organizationDepartment ?? ""}
                  onChange={(e) =>
                    setForm({ ...form, organizationDepartment: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
            </fieldset>

            {/* Phones */}
            <fieldset className="space-y-2">
              <div className="flex items-center justify-between">
                <legend className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                  Phones
                </legend>
                <button
                  type="button"
                  onClick={() => addLabeledRow("phones", "Mobile")}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  <Plus className="h-3 w-3" /> Add phone
                </button>
              </div>
              {(form.phones ?? []).map((phone, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Label"
                    value={phone.label ?? ""}
                    onChange={(e) => updateLabeledList("phones", idx, "label", e.target.value)}
                    className={`${inputCls} w-28 shrink-0`}
                  />
                  <input
                    type="tel"
                    placeholder="+1 555 123 4567"
                    value={phone.value}
                    onChange={(e) => updateLabeledList("phones", idx, "value", e.target.value)}
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={() => removeLabeledRow("phones", idx)}
                    className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--danger)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </fieldset>

            {/* Emails */}
            <fieldset className="space-y-2">
              <div className="flex items-center justify-between">
                <legend className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                  Emails
                </legend>
                <button
                  type="button"
                  onClick={() => addLabeledRow("emails", "Personal")}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  <Plus className="h-3 w-3" /> Add email
                </button>
              </div>
              {(form.emails ?? []).map((email, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Label"
                    value={email.label ?? ""}
                    onChange={(e) => updateLabeledList("emails", idx, "label", e.target.value)}
                    className={`${inputCls} w-28 shrink-0`}
                  />
                  <input
                    type="email"
                    placeholder="name@example.com"
                    value={email.value}
                    onChange={(e) => updateLabeledList("emails", idx, "value", e.target.value)}
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={() => removeLabeledRow("emails", idx)}
                    className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--danger)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </fieldset>

            {/* Addresses */}
            <fieldset className="space-y-2">
              <div className="flex items-center justify-between">
                <legend className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                  Addresses
                </legend>
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      ...form,
                      addresses: [
                        ...(form.addresses ?? []),
                        {
                          label: "Home",
                          formatted: "",
                          street: "",
                          city: "",
                          poBox: "",
                          region: "",
                          postalCode: "",
                          country: "",
                          extendedAddress: "",
                        },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  <Plus className="h-3 w-3" /> Add address
                </button>
              </div>
              {(form.addresses ?? []).map((addr, idx) => (
                <div
                  key={idx}
                  className="space-y-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Label (Home, Work)"
                      value={addr.label ?? ""}
                      onChange={(e) => updateAddress(idx, "label", e.target.value)}
                      className={`${inputCls} w-36`}
                    />
                    <input
                      type="text"
                      placeholder="Street"
                      value={addr.street ?? ""}
                      onChange={(e) => updateAddress(idx, "street", e.target.value)}
                      className={inputCls}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = [...(form.addresses ?? [])];
                        next.splice(idx, 1);
                        setForm({ ...form, addresses: next });
                      }}
                      className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--danger)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <input
                      type="text"
                      placeholder="City"
                      value={addr.city ?? ""}
                      onChange={(e) => updateAddress(idx, "city", e.target.value)}
                      className={inputCls}
                    />
                    <input
                      type="text"
                      placeholder="State / Region"
                      value={addr.region ?? ""}
                      onChange={(e) => updateAddress(idx, "region", e.target.value)}
                      className={inputCls}
                    />
                    <input
                      type="text"
                      placeholder="Postal code"
                      value={addr.postalCode ?? ""}
                      onChange={(e) => updateAddress(idx, "postalCode", e.target.value)}
                      className={inputCls}
                    />
                    <input
                      type="text"
                      placeholder="Country"
                      value={addr.country ?? ""}
                      onChange={(e) => updateAddress(idx, "country", e.target.value)}
                      className={inputCls}
                    />
                  </div>
                </div>
              ))}
            </fieldset>

            {/* Websites & Birthday */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                  Birthday
                </label>
                <input
                  type="text"
                  placeholder="YYYY-MM-DD or --MM-DD"
                  value={form.birthday ?? ""}
                  onChange={(e) => setForm({ ...form, birthday: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                    Websites
                  </span>
                  <button
                    type="button"
                    onClick={() => addLabeledRow("websites", "Website")}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                  >
                    <Plus className="h-3 w-3" /> Add
                  </button>
                </div>
                <div className="space-y-2">
                  {(form.websites ?? []).map((site, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="url"
                        placeholder="https://..."
                        value={site.value}
                        onChange={(e) =>
                          updateLabeledList("websites", idx, "value", e.target.value)
                        }
                        className={inputCls}
                      />
                      <button
                        type="button"
                        onClick={() => removeLabeledRow("websites", idx)}
                        className="rounded p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Labels */}
            {groups.length > 0 && (
              <fieldset className="space-y-2">
                <legend className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                  Labels
                </legend>
                <div className="flex flex-wrap gap-1.5">
                  {groups.map((g) => {
                    const checked = (form.groupIds ?? []).includes(g.id);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          const cur = new Set(form.groupIds ?? []);
                          if (cur.has(g.id)) cur.delete(g.id);
                          else cur.add(g.id);
                          setForm({ ...form, groupIds: [...cur] });
                        }}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                          checked
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                        }`}
                      >
                        {checked && <Check className="h-3 w-3" />}
                        <span>{formatLabelName(g.name)}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}

            {/* Notes */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Notes
              </label>
              <textarea
                rows={4}
                placeholder="Context, how you met, follow-up notes..."
                value={form.notes ?? ""}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>
        </form>
      </div>
    );
  }

  // VIEW MODE
  if (!detail) return null;
  const tone = getAvatarTone(detail.displayName);
  const noteDirty = noteDraft !== (detail.notes ?? "");
  const assignedSet = new Set(detail.groupIds);

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--bg-surface)]">
      <div className="mx-auto max-w-2xl p-5 sm:p-8">
        {/* Top mobile back + actions */}
        <div className="mb-5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackMobile}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] md:hidden"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Contacts</span>
          </button>
          <div className="ml-auto flex items-center gap-2">
            {confirmDelete ? (
              <div className="flex items-center gap-2 rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-2.5 py-1">
                <span className="text-xs font-medium text-[var(--danger)]">
                  Delete contact?
                </span>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={async () => {
                    setDeleting(true);
                    await onDeleteContact(detail.id);
                    setDeleting(false);
                  }}
                  className="rounded bg-[var(--danger)] px-2 py-0.5 text-xs font-medium text-white"
                >
                  {deleting ? "Deleting..." : "Confirm"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="text-xs text-[var(--text-secondary)] hover:underline"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onStartEdit}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  title="Delete contact"
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--danger)] hover:text-[var(--danger)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Contact Header */}
        <div className="flex items-start gap-4">
          {detail.photoUrl && !imgFailed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={detail.photoUrl}
              alt={detail.displayName}
              onError={() => setImgFailed(true)}
              className="h-14 w-14 shrink-0 rounded-full border border-[var(--border-subtle)] object-cover"
            />
          ) : (
            <div
              style={{ backgroundColor: tone.bg, color: tone.fg }}
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-lg font-semibold"
            >
              {getInitials(detail.displayName)}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              {detail.displayName}
            </h2>
            {(detail.organizationTitle || detail.organizationName) && (
              <p className="mt-0.5 flex items-center gap-1.5 text-sm text-[var(--text-secondary)]">
                <Building2 className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                <span>
                  {[detail.organizationTitle, detail.organizationName, detail.organizationDepartment]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </p>
            )}
            {detail.nickname && (
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Nickname: {detail.nickname}
              </p>
            )}
          </div>
        </div>

        {/* Labels bar with inline toggle + create */}
        <div className="relative mt-5 flex flex-wrap items-center gap-1.5 border-b border-[var(--border-subtle)] pb-5">
          {detail.groupIds.map((gid) => {
            const g = groupsById.get(gid);
            if (!g) return null;
            return (
              <span
                key={gid}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-primary)]"
              >
                <Tag className="h-3 w-3 text-[var(--text-muted)]" />
                <span>{formatLabelName(g.name)}</span>
                <button
                  type="button"
                  onClick={() => void onToggleGroup(detail.id, gid, false)}
                  title={`Remove ${formatLabelName(g.name)}`}
                  className="ml-0.5 rounded-full p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            );
          })}

          <div className="relative">
            <button
              type="button"
              onClick={() => setLabelPickerOpen((o) => !o)}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-[var(--border-strong)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Plus className="h-3 w-3" />
              <span>Add label</span>
            </button>

            {labelPickerOpen && (
              <div className="absolute top-full left-0 z-20 mt-1.5 w-60 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 shadow-lg">
                <input
                  type="text"
                  value={labelSearch}
                  onChange={(e) => setLabelSearch(e.target.value)}
                  placeholder="Find or create label..."
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setLabelPickerOpen(false);
                  }}
                  className="mb-1.5 w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] px-2 py-1 text-xs focus:border-[var(--accent)] focus:outline-none"
                />
                <div className="max-h-48 overflow-y-auto">
                  {filteredPickerGroups.map((g) => {
                    const active = assignedSet.has(g.id);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => void onToggleGroup(detail.id, g.id, !active)}
                        className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <span className="truncate">{formatLabelName(g.name)}</span>
                        {active && <Check className="h-3.5 w-3.5 text-[var(--accent)]" />}
                      </button>
                    );
                  })}
                  {labelSearch.trim() && !exactLabelMatch && (
                    <button
                      type="button"
                      disabled={creatingLabel}
                      onClick={async () => {
                        setCreatingLabel(true);
                        try {
                          await onCreateAndAssignGroup(detail.id, labelSearch.trim());
                          setLabelSearch("");
                        } finally {
                          setCreatingLabel(false);
                        }
                      }}
                      className="mt-1 flex w-full items-center gap-1.5 rounded bg-[var(--accent-soft)] px-2 py-1.5 text-left text-xs font-medium text-[var(--accent)] hover:opacity-90"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Create &ldquo;{labelSearch.trim()}&rdquo;</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Contact details */}
        <div className="mt-6 space-y-6">
          {detail.phones.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Phone
              </h3>
              <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]">
                {detail.phones.map((phone, idx) => {
                  const key = `phone-${idx}`;
                  return (
                    <div
                      key={phone.id ?? idx}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Phone className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                        <a
                          href={`tel:${phone.value}`}
                          className="truncate font-mono text-sm tabular-nums text-[var(--text-primary)] hover:text-[var(--accent)]"
                        >
                          {phone.value}
                        </a>
                        {phone.label && (
                          <span className="rounded bg-[var(--bg-sidebar)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
                            {phone.label}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyValue(key, phone.value)}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                      >
                        {copiedKey === key ? (
                          <>
                            <Check className="h-3 w-3 text-[var(--accent)]" />
                            <span className="text-[var(--accent)]">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {detail.emails.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Email
              </h3>
              <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]">
                {detail.emails.map((email, idx) => {
                  const key = `email-${idx}`;
                  return (
                    <div
                      key={email.id ?? idx}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Mail className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                        <a
                          href={`mailto:${email.value}`}
                          className="truncate text-sm text-[var(--text-primary)] hover:text-[var(--accent)]"
                        >
                          {email.value}
                        </a>
                        {email.label && (
                          <span className="rounded bg-[var(--bg-sidebar)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
                            {email.label}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyValue(key, email.value)}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                      >
                        {copiedKey === key ? (
                          <>
                            <Check className="h-3 w-3 text-[var(--accent)]" />
                            <span className="text-[var(--accent)]">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {detail.addresses.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Address
              </h3>
              <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]">
                {detail.addresses.map((addr, idx) => {
                  const line =
                    addr.formatted ||
                    [
                      addr.street,
                      addr.extendedAddress,
                      addr.city,
                      addr.region,
                      addr.postalCode,
                      addr.country,
                    ]
                      .filter(Boolean)
                      .join(", ");
                  return (
                    <div
                      key={addr.id ?? idx}
                      className="flex items-start gap-2.5 px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
                    >
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                      <div className="min-w-0 flex-1">
                        <p className="whitespace-pre-line">{line}</p>
                        {addr.label && (
                          <span className="mt-1 inline-block rounded bg-[var(--bg-sidebar)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
                            {addr.label}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {(detail.websites.length > 0 ||
            detail.birthday ||
            detail.events.length > 0) && (
            <div>
              <h3 className="mb-2 text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Details
              </h3>
              <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]">
                {detail.birthday && (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 text-sm">
                    <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                    <span className="text-[var(--text-secondary)]">Birthday:</span>
                    <span className="font-mono text-sm text-[var(--text-primary)]">
                      {detail.birthday}
                    </span>
                  </div>
                )}
                {detail.events.map((ev, idx) => (
                  <div
                    key={ev.id ?? idx}
                    className="flex items-center gap-2.5 px-3.5 py-2.5 text-sm"
                  >
                    <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                    <span className="text-[var(--text-secondary)]">
                      {ev.label || "Event"}:
                    </span>
                    <span className="font-mono text-sm text-[var(--text-primary)]">
                      {ev.value}
                    </span>
                  </div>
                ))}
                {detail.websites.map((site, idx) => (
                  <div
                    key={site.id ?? idx}
                    className="flex items-center gap-2.5 px-3.5 py-2.5 text-sm"
                  >
                    <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                    <a
                      href={
                        site.value.startsWith("http")
                          ? site.value
                          : `https://${site.value}`
                      }
                      target="_blank"
                      rel="noreferrer"
                      className="truncate text-[var(--accent)] hover:underline"
                    >
                      {site.value}
                    </a>
                    {site.label && (
                      <span className="rounded bg-[var(--bg-sidebar)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
                        {site.label}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Direct inline Notes editor */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor="contact-notes-inline"
                className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase"
              >
                Notes
              </label>
              <div className="flex items-center gap-2">
                {noteSavedToast && (
                  <span className="text-xs text-[var(--accent)]">Saved</span>
                )}
                {noteDirty && (
                  <button
                    type="button"
                    disabled={savingNote}
                    onClick={() => void handleNoteSave()}
                    className="inline-flex items-center gap-1 rounded bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                  >
                    <Save className="h-3 w-3" />
                    <span>{savingNote ? "Saving..." : "Save note"}</span>
                  </button>
                )}
              </div>
            </div>
            <textarea
              id="contact-notes-inline"
              rows={4}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && noteDirty) {
                  e.preventDefault();
                  void handleNoteSave();
                }
              }}
              placeholder="Add personal notes, context, or reminders..."
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:outline-none"
            />
          </div>

          {/* Sync readiness metadata */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--border-subtle)] pt-4 font-mono text-[11px] text-[var(--text-muted)]">
            <span>Source: {detail.source}</span>
            <span>
              Google API:{" "}
              {detail.googleResourceName || "Not linked yet"}
            </span>
            <span>
              Updated: {new Date(detail.updatedAt).toLocaleDateString()}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
