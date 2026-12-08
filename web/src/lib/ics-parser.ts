export type OccasionType = "Birthday" | "Anniversary" | "Other";

export interface ContactMatchTarget {
  id: number;
  displayName: string;
  firstName: string | null;
  lastName: string | null;
  primaryPhone: string | null;
  primaryEmail: string | null;
}

export interface ContactCandidateMatch {
  contactId: number;
  displayName: string;
  subtitle: string | null;
  score: number;
}

export interface ParsedCalendarEvent {
  uid: string;
  calendarName: string;
  summary: string;
  date: string; // YYYY-MM-DD
  monthDay: string; // MM-DD
  isYearly: boolean;
  occasionType: OccasionType;
  extractedNames: string[];
  hint: string | null;
  suggestions: ContactCandidateMatch[];
  bestMatch: ContactCandidateMatch | null;
}

export interface ParsedCalendarFile {
  fileName: string;
  calendarName: string;
  totalEvents: number;
  occasionEvents: ParsedCalendarEvent[];
}

function unescapeIcsText(val: string): string {
  return val
    .replace(/\\n/gi, " ")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

function parseIcsDate(raw: string): { date: string; monthDay: string } | null {
  const m = raw.trim().match(/^(\d{4})(\d{2})(\d{2})/);
  if (!m) return null;
  const [, y, mo, d] = m;
  return {
    date: `${y}-${mo}-${d}`,
    monthDay: `${mo}-${d}`,
  };
}

function classifyEvent(
  summary: string,
  calendarName: string,
  isYearly: boolean
): { include: boolean; occasionType: OccasionType } {
  const lower = summary.toLowerCase();
  const calLower = calendarName.toLowerCase();

  const isAnniversaryKw = /\b(anniversary|anniv|marriage|wedding)\b/i.test(lower);
  const isBirthdayKw = /\b(birthday|bday|b'day|b\.day|janamdin)\b/i.test(lower);

  if (isAnniversaryKw) {
    return { include: true, occasionType: "Anniversary" };
  }
  if (isBirthdayKw) {
    return { include: true, occasionType: "Birthday" };
  }
  if (!isYearly) {
    return { include: false, occasionType: "Other" };
  }

  // Yearly event in a dedicated birthday/family calendar without explicit keyword
  const looksPersonalCal =
    /(birthday|family|kukreja|kndw|banarasi)/i.test(calLower);
  if (looksPersonalCal) {
    if (summary.includes("/") || summary.includes("&")) {
      return { include: true, occasionType: "Anniversary" };
    }
    return { include: true, occasionType: "Birthday" };
  }

  return { include: true, occasionType: "Other" };
}

export function extractNamesFromSummary(summary: string): {
  names: string[];
  hint: string | null;
} {
  const hintMatches = [...summary.matchAll(/\(([^)]+)\)/g)].map((m) => m[1].trim());
  const hint = hintMatches.length > 0 ? hintMatches.join("; ") : null;

  let cleaned = summary
    .replace(/\([^)]*\)/g, " ")
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, " ")
    .replace(/'s\b/gi, " ")
    .replace(
      /\b(happy|marriage|wedding|anniversary|anniv|birthday|bday|b'day|b\.day|wishes|celebration)\b/gi,
      " "
    )
    .replace(/\bof\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Trim leading/trailing punctuation
  cleaned = cleaned.replace(/^[-–—:,.\/\s]+|[-–—:,.\/\s]+$/g, "");

  const parts = cleaned
    .split(/\s*(?:\/|&|,|\band\b|\s+-\s+)\s*/i)
    .map((p) => p.replace(/^[-–—:.\s]+|[-–—:.\s]+$/g, "").trim())
    .filter((p) => p.length >= 2);

  return { names: parts, hint };
}

function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function scoreNameMatch(query: string, contactNorm: string, contactTokens: string[]): number {
  if (!query || !contactNorm) return 0;
  if (query === contactNorm) return 1.0;

  const qTokens = query.split(" ").filter(Boolean);
  if (qTokens.length === 0 || contactTokens.length === 0) return 0;

  const contactSet = new Set(contactTokens);
  let exactHits = 0;
  let prefixHits = 0;

  for (const qt of qTokens) {
    if (contactSet.has(qt)) {
      exactHits++;
    } else if (
      qt.length >= 3 &&
      contactTokens.some((ct) => ct.startsWith(qt) || qt.startsWith(ct))
    ) {
      prefixHits++;
    }
  }

  const coverage = (exactHits + prefixHits * 0.65) / qTokens.length;
  if (coverage === 0) return 0;

  // Favor contacts whose full token count is close to query length
  const precision =
    (exactHits + prefixHits * 0.65) / Math.max(qTokens.length, contactTokens.length);

  if (exactHits === qTokens.length && exactHits === contactTokens.length) {
    return 0.96;
  }
  return Number((coverage * 0.72 + precision * 0.25).toFixed(3));
}

export interface PreparedMatcher {
  match: (names: string[]) => ContactCandidateMatch[];
}

export function createContactMatcher(contacts: ContactMatchTarget[]): PreparedMatcher {
  const indexed = contacts.map((c) => {
    const norm = normalizeName(c.displayName);
    const tokens = norm.split(" ").filter(Boolean);
    return {
      contact: c,
      norm,
      tokens,
      subtitle: c.primaryPhone || c.primaryEmail || null,
    };
  });

  return {
    match(names: string[]): ContactCandidateMatch[] {
      const bestById = new Map<number, ContactCandidateMatch>();

      for (const rawName of names) {
        const q = normalizeName(rawName);
        if (!q) continue;

        for (const item of indexed) {
          const score = scoreNameMatch(q, item.norm, item.tokens);
          if (score >= 0.48) {
            const existing = bestById.get(item.contact.id);
            if (!existing || score > existing.score) {
              bestById.set(item.contact.id, {
                contactId: item.contact.id,
                displayName: item.contact.displayName,
                subtitle: item.subtitle,
                score,
              });
            }
          }
        }
      }

      return [...bestById.values()]
        .sort((a, b) => b.score - a.score || a.displayName.localeCompare(b.displayName))
        .slice(0, 5);
    },
  };
}

export function parseIcsContent(
  icsText: string,
  fileName: string,
  matcher: PreparedMatcher
): ParsedCalendarFile {
  const unfolded = icsText.replace(/\r?\n[ \t]/g, "");
  const calNameMatch = unfolded.match(/^X-WR-CALNAME(?:;[^:]*)?:(.*)$/m);
  const fallbackName = fileName.replace(/_[a-z0-9@._-]+$/i, "").replace(/\.ics$/i, "");
  const calendarName = calNameMatch
    ? unescapeIcsText(calNameMatch[1])
    : fallbackName;

  const blocks = [...unfolded.matchAll(/BEGIN:VEVENT([\s\S]*?)END:VEVENT/g)];
  const occasionEvents: ParsedCalendarEvent[] = [];

  for (let idx = 0; idx < blocks.length; idx++) {
    const block = blocks[idx][1];
    const summaryMatch = block.match(/^SUMMARY(?:;[^:]*)?:(.*)$/m);
    const dtMatch = block.match(/^DTSTART(?:;[^:]*)?:(.*)$/m);
    if (!summaryMatch || !dtMatch) continue;

    const summary = unescapeIcsText(summaryMatch[1]);
    if (!summary) continue;

    const parsedDate = parseIcsDate(dtMatch[1]);
    if (!parsedDate) continue;

    const isYearly = /FREQ=YEARLY/i.test(block);
    const { include, occasionType } = classifyEvent(summary, calendarName, isYearly);
    if (!include) continue;

    const uidMatch = block.match(/^UID(?:;[^:]*)?:(.*)$/m);
    const uid = uidMatch ? uidMatch[1].trim() : `${fileName}-${idx}`;

    const { names, hint } = extractNamesFromSummary(summary);
    const suggestions = matcher.match(names);
    const bestMatch =
      suggestions[0] && suggestions[0].score >= 0.72 ? suggestions[0] : null;

    occasionEvents.push({
      uid,
      calendarName,
      summary,
      date: parsedDate.date,
      monthDay: parsedDate.monthDay,
      isYearly,
      occasionType,
      extractedNames: names,
      hint,
      suggestions,
      bestMatch,
    });
  }

  return {
    fileName,
    calendarName,
    totalEvents: blocks.length,
    occasionEvents,
  };
}
