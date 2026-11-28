export interface CsvLead {
  company: string;
  contact: string;
  reach: string;
  channel: string;
  sentOn: string;
  nextOn: string;
  status: string;
  notes: string;
}

export const CSV_HEADERS = [
  "Company",
  "Contact",
  "Phone or email",
  "Channel",
  "Date sent",
  "Next follow-up",
  "Status",
  "Notes",
] as const;

/** + followed only by digits, spaces, dots, dashes or parentheses = a phone number. */
const PHONE_LIKE = /^\+[0-9 .()\-]+$/;

/**
 * Spreadsheet apps execute cells that start with a formula character.
 * Prefix those with an apostrophe, but keep genuine phone numbers readable.
 */
export function guardFormula(value: string): string {
  if (!value) return value;
  const first = value[0];
  if (first === "=" || first === "@" || first === "\t" || first === "\r") return `'${value}`;
  if (first === "+") return PHONE_LIKE.test(value) ? value : `'${value}`;
  if (first === "-") return `'${value}`;
  return value;
}

function quote(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

/** UTF-8 BOM, CRLF line ends, every cell quoted. */
export function toCsv(leads: CsvLead[]): string {
  const lines = [CSV_HEADERS.map(quote).join(",")];
  for (const lead of leads) {
    const cells = [
      lead.company,
      lead.contact,
      lead.reach,
      lead.channel,
      lead.sentOn,
      lead.nextOn,
      lead.status,
      lead.notes,
    ];
    lines.push(cells.map((cell) => quote(guardFormula(cell ?? ""))).join(","));
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function exportFileName(today: string): string {
  return `outreach-tracker-${today}.csv`;
}
