const MULTI_SEP = ":::";

const ADDRESS_FIELDS = [
  ["Formatted", "formatted"],
  ["Street", "street"],
  ["City", "city"],
  ["PO Box", "po_box"],
  ["Region", "region"],
  ["Postal Code", "postal_code"],
  ["Country", "country"],
  ["Extended Address", "extended_address"],
] as const;

export interface PreparedCsvAddress {
  label: string | null;
  formatted: string | null;
  street: string | null;
  city: string | null;
  poBox: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
  extendedAddress: string | null;
}

export interface PreparedCsvContact {
  displayName: string | null;
  firstName: string | null;
  middleName: string | null;
  lastName: string | null;
  phoneticFirstName: string | null;
  phoneticMiddleName: string | null;
  phoneticLastName: string | null;
  namePrefix: string | null;
  nameSuffix: string | null;
  nickname: string | null;
  fileAs: string | null;
  organizationName: string | null;
  organizationTitle: string | null;
  organizationDepartment: string | null;
  birthday: string | null;
  notes: string | null;
  photoUrl: string | null;
  emails: Array<{ label: string | null; value: string }>;
  phones: Array<{ label: string | null; value: string }>;
  addresses: PreparedCsvAddress[];
  websites: Array<{ label: string | null; value: string }>;
  events: Array<{ label: string | null; value: string }>;
  labels: string[];
}

export interface ParsedGoogleCsv {
  totalRows: number;
  labels: string[];
  contacts: PreparedCsvContact[];
}

/** Parse RFC 4180 CSV text handling quoted newlines and escaped quotes. */
export function parseCsvRecords(text: string): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const cleaned = text.replace(/^\uFEFF/, "");
  const records: string[][] = [];
  let currentField = "";
  let currentRow: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField);
      currentField = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && cleaned[i + 1] === "\n") i++;
      currentRow.push(currentField);
      records.push(currentRow);
      currentField = "";
      currentRow = [];
    } else {
      currentField += ch;
    }
  }
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    records.push(currentRow);
  }

  if (records.length === 0) {
    throw new Error("CSV file is empty");
  }

  const headers = records[0];
  const rows: Record<string, string>[] = [];
  for (let r = 1; r < records.length; r++) {
    const vals = records[r];
    if (vals.length === 1 && vals[0] === "") continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = vals[c] ?? "";
    }
    rows.push(obj);
  }
  return { headers, rows };
}

function cleanStr(val: string | undefined): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function splitMultivalue(raw: string | undefined): string[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(MULTI_SEP)
    .map((p) => p.trim())
    .filter(Boolean);
}

function pairLabeledValues(
  rawLabel: string | undefined,
  rawValue: string | undefined
): Array<{ label: string | null; value: string }> {
  const values = splitMultivalue(rawValue);
  if (values.length === 0) return [];
  const labels = splitMultivalue(rawLabel);
  if (labels.length === 0) return values.map((value) => ({ label: null, value }));
  if (labels.length === values.length) {
    return values.map((value, i) => ({ label: labels[i], value }));
  }
  if (labels.length === 1) return values.map((value) => ({ label: labels[0], value }));
  return values.map((value, i) => ({
    label: i < labels.length ? labels[i] : labels[0],
    value,
  }));
}

function extractSlotIndices(headers: string[], prefix: string): number[] {
  const re = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} (\\d+) - `);
  const indices = new Set<number>();
  for (const h of headers) {
    const m = h.match(re);
    if (m) indices.add(Number(m[1]));
  }
  return [...indices].sort((a, b) => a - b);
}

function extractLabeledSlots(
  row: Record<string, string>,
  prefix: string,
  slots: number[]
): Array<{ label: string | null; value: string }> {
  const out: Array<{ label: string | null; value: string }> = [];
  for (const idx of slots) {
    out.push(
      ...pairLabeledValues(row[`${prefix} ${idx} - Label`], row[`${prefix} ${idx} - Value`])
    );
  }
  return out;
}

function extractAddresses(
  row: Record<string, string>,
  slots: number[]
): PreparedCsvAddress[] {
  const addresses: PreparedCsvAddress[] = [];
  for (const idx of slots) {
    const labels = splitMultivalue(row[`Address ${idx} - Label`]);
    const splitCols: Record<string, string[]> = {};
    let maxParts = 0;

    for (const [csvSuffix, dbCol] of ADDRESS_FIELDS) {
      const rawVal = row[`Address ${idx} - ${csvSuffix}`] ?? "";
      const parts = rawVal.trim() ? rawVal.split(MULTI_SEP).map((p) => p.trim()) : [];
      splitCols[dbCol] = parts;
      if (parts.length > maxParts) maxParts = parts.length;
    }

    for (let i = 0; i < maxParts; i++) {
      const vals: Record<string, string | null> = {};
      let hasContent = false;
      for (const [, dbCol] of ADDRESS_FIELDS) {
        const val = cleanStr(splitCols[dbCol][i]);
        vals[dbCol] = val;
        if (val !== null) hasContent = true;
      }
      if (!hasContent) continue;

      let label: string | null = null;
      if (labels.length === maxParts) label = labels[i];
      else if (labels.length === 1) label = labels[0];
      else if (labels.length > 0) label = i < labels.length ? labels[i] : labels[0];

      addresses.push({
        label,
        formatted: vals.formatted ?? null,
        street: vals.street ?? null,
        city: vals.city ?? null,
        poBox: vals.po_box ?? null,
        region: vals.region ?? null,
        postalCode: vals.postal_code ?? null,
        country: vals.country ?? null,
        extendedAddress: vals.extended_address ?? null,
      });
    }
  }
  return addresses;
}

/** Parse a Google Contacts CSV export into normalized contacts and distinct labels. */
export function parseGoogleCsv(text: string): ParsedGoogleCsv {
  const { headers, rows } = parseCsvRecords(text);
  const emailSlots = extractSlotIndices(headers, "E-mail");
  const phoneSlots = extractSlotIndices(headers, "Phone");
  const addressSlots = extractSlotIndices(headers, "Address");
  const websiteSlots = extractSlotIndices(headers, "Website");
  const eventSlots = extractSlotIndices(headers, "Event");

  const labelSet = new Set<string>();
  const contacts: PreparedCsvContact[] = [];

  for (const row of rows) {
    const emails = extractLabeledSlots(row, "E-mail", emailSlots);
    const phones = extractLabeledSlots(row, "Phone", phoneSlots);
    const addresses = extractAddresses(row, addressSlots);
    const websites = extractLabeledSlots(row, "Website", websiteSlots);
    const events = extractLabeledSlots(row, "Event", eventSlots);
    const labels = [...new Set(splitMultivalue(row["Labels"]))];
    for (const lbl of labels) labelSet.add(lbl);

    const nicknames = splitMultivalue(row["Nickname"]);
    const nickname = nicknames.length > 0 ? nicknames.join(", ") : null;

    const nameParts = [
      cleanStr(row["Name Prefix"]),
      cleanStr(row["First Name"]),
      cleanStr(row["Middle Name"]),
      cleanStr(row["Last Name"]),
      cleanStr(row["Name Suffix"]),
    ].filter(Boolean);

    const displayName =
      nameParts.join(" ") ||
      nickname ||
      cleanStr(row["Organization Name"]) ||
      emails[0]?.value ||
      phones[0]?.value ||
      null;

    contacts.push({
      displayName,
      firstName: cleanStr(row["First Name"]),
      middleName: cleanStr(row["Middle Name"]),
      lastName: cleanStr(row["Last Name"]),
      phoneticFirstName: cleanStr(row["Phonetic First Name"]),
      phoneticMiddleName: cleanStr(row["Phonetic Middle Name"]),
      phoneticLastName: cleanStr(row["Phonetic Last Name"]),
      namePrefix: cleanStr(row["Name Prefix"]),
      nameSuffix: cleanStr(row["Name Suffix"]),
      nickname,
      fileAs: cleanStr(row["File As"]),
      organizationName: cleanStr(row["Organization Name"]),
      organizationTitle: cleanStr(row["Organization Title"]),
      organizationDepartment: cleanStr(row["Organization Department"]),
      birthday: cleanStr(row["Birthday"]),
      notes: cleanStr(row["Notes"]),
      photoUrl: cleanStr(row["Photo"]),
      emails,
      phones,
      addresses,
      websites,
      events,
      labels,
    });
  }

  return {
    totalRows: rows.length,
    labels: [...labelSet].sort((a, b) => a.localeCompare(b)),
    contacts,
  };
}
