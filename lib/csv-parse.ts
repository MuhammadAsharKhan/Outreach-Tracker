import {
  CHANNELS,
  DEFAULT_STATUS,
  STATUSES,
  type Channel,
  type Status,
} from "./constants.js";
import { isValidDate } from "./dates.js";

export interface ImportRow {
  company: string;
  contact: string;
  reach: string;
  channel: Channel;
  sentOn: string;
  nextOn: string;
  status: Status;
  notes: string;
}

export interface ImportParseResult {
  rows: ImportRow[];
  skipped: number;
}

const MAX_COMPANY = 200;
const MAX_CONTACT = 200;
const MAX_REACH = 200;
const MAX_NOTES = 2000;

const HEADER_ALIASES: Record<string, keyof ImportRow> = {
  company: "company",
  "company name": "company",
  name: "company",
  business: "company",
  contact: "contact",
  "contact name": "contact",
  "contact person": "contact",
  person: "contact",
  reach: "reach",
  phone: "reach",
  "phone number": "reach",
  "phone or email": "reach",
  email: "reach",
  number: "reach",
  mobile: "reach",
  channel: "channel",
  "date sent": "sentOn",
  "sent on": "sentOn",
  sent: "sentOn",
  date: "sentOn",
  "next follow-up": "nextOn",
  "next follow up": "nextOn",
  "next followup": "nextOn",
  "next on": "nextOn",
  followup: "nextOn",
  "follow-up": "nextOn",
  status: "status",
  notes: "notes",
  note: "notes",
  comments: "notes",
  comment: "notes",
};

function normalizeHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[._]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/[:.]$/, "");
}

/** Strip the apostrophe the exporter adds for spreadsheet safety. */
function unguard(value: string): string {
  return value.startsWith("'") ? value.slice(1) : value;
}

/** Look at the header line and pick the delimiter with the most hits. */
export function detectDelimiter(text: string): string {
  const candidates = [",", ";", "\t"];
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0 };
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') i += 1;
        else inQuotes = false;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
      continue;
    }
    if (char === "\n") break;
    if (char in counts) counts[char] += 1;
  }
  let best = ",";
  for (const candidate of candidates) {
    if (counts[candidate] > counts[best]) best = candidate;
  }
  return best;
}

/** RFC4180-ish reader: quotes, doubled quotes, multi-line fields, CRLF. */
export function splitCsvRecords(text: string, delimiter: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      record.push(field);
      field = "";
    } else if (char === "\r") {
      // handled by the following \n
    } else if (char === "\n") {
      record.push(field);
      records.push(record);
      record = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (field !== "" || record.length > 0) {
    record.push(field);
    records.push(record);
  }

  return records.filter((row) => row.some((cell) => cell.trim() !== ""));
}

function normalizeStatus(value: string): Status {
  const wanted = value.trim().toLowerCase();
  for (const status of STATUSES) {
    if (status.toLowerCase() === wanted) return status;
  }
  return DEFAULT_STATUS;
}

function normalizeChannel(value: string): Channel {
  const wanted = value.trim().toLowerCase();
  if (!wanted) return "";
  for (const channel of CHANNELS) {
    if (channel && channel.toLowerCase() === wanted) return channel;
  }
  if (wanted === "phone" || wanted === "call" || wanted === "phonecall") return "Phone call";
  return "";
}

function normalizeDate(value: string): string {
  const raw = value.trim();
  if (!raw) return "";
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  if (iso) {
    const candidate = `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
    return isValidDate(candidate) ? candidate : "";
  }
  const dayFirst = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (dayFirst) {
    const candidate = `${dayFirst[3]}-${dayFirst[2].padStart(2, "0")}-${dayFirst[1].padStart(2, "0")}`;
    return isValidDate(candidate) ? candidate : "";
  }
  return "";
}

/**
 * Parse an exported (or hand-made) CSV file in the browser.
 * Rows without a company are skipped and counted.
 */
export function parseImportCsv(text: string): ImportParseResult {
  const clean = text.replace(/^\uFEFF/, "");
  if (!clean.trim()) throw new Error("That file is empty.");

  const delimiter = detectDelimiter(clean);
  const records = splitCsvRecords(clean, delimiter);
  if (records.length === 0) throw new Error("That file is empty.");

  const mapping = records[0].map((header) => HEADER_ALIASES[normalizeHeader(header)] ?? null);
  if (!mapping.includes("company")) {
    throw new Error('No company column found. Expected a header such as "Company" or "Name".');
  }

  const rows: ImportRow[] = [];
  let skipped = 0;

  for (const record of records.slice(1)) {
    const values: Record<string, string> = {};
    record.forEach((cell, index) => {
      const key = mapping[index];
      if (key && !(key in values)) values[key] = unguard(cell);
    });

    const company = (values.company ?? "").trim().slice(0, MAX_COMPANY);
    if (!company) {
      skipped += 1;
      continue;
    }

    rows.push({
      company,
      contact: (values.contact ?? "").trim().slice(0, MAX_CONTACT),
      reach: (values.reach ?? "").trim().slice(0, MAX_REACH),
      channel: normalizeChannel(values.channel ?? ""),
      sentOn: normalizeDate(values.sentOn ?? ""),
      nextOn: normalizeDate(values.nextOn ?? ""),
      status: normalizeStatus(values.status ?? ""),
      notes: (values.notes ?? "").trim().slice(0, MAX_NOTES),
    });
  }

  return { rows, skipped };
}
