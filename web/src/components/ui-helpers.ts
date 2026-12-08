import type { ContactListItem } from "@/lib/types";

const SYSTEM_LABEL_MAP: Record<string, string> = {
  "* myContacts": "My Contacts",
  "* starred": "Starred",
  "* family": "Family",
  "* friends": "Friends",
};

export function formatLabelName(raw: string): string {
  if (SYSTEM_LABEL_MAP[raw]) return SYSTEM_LABEL_MAP[raw];
  if (raw.startsWith("* ")) return raw.slice(2);
  return raw;
}

export function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return "?";
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return `${words[0][0] ?? ""}${words[words.length - 1][0] ?? ""}`.toUpperCase();
}

export function getAvatarTone(name: string): { bg: string; fg: string } {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  const hues = [245, 215, 190, 160, 140, 45, 25, 330, 285];
  const hue = hues[Math.abs(hash) % hues.length];
  return {
    bg: `oklch(0.93 0.035 ${hue})`,
    fg: `oklch(0.36 0.09 ${hue})`,
  };
}

export function buildSearchText(contact: ContactListItem, groupNamesById: Map<number, string>): string {
  const parts: string[] = [
    contact.displayName,
    contact.organizationName ?? "",
    contact.organizationTitle ?? "",
    ...contact.phones,
    ...contact.phones.map((p) => p.replace(/\D/g, "")),
    ...contact.emails,
    ...contact.groupIds.map((gid) => groupNamesById.get(gid) ?? ""),
  ];
  return parts.join(" ").toLowerCase();
}
