import { describe, expect, it } from "vitest";
import { CSV_HEADERS, exportFileName, guardFormula, toCsv, type CsvLead } from "../lib/csv";

function lead(overrides: Partial<CsvLead> = {}): CsvLead {
  return {
    company: "Acme",
    contact: "",
    reach: "",
    channel: "",
    sentOn: "",
    nextOn: "",
    status: "Not sent",
    notes: "",
    ...overrides,
  };
}

describe("guardFormula", () => {
  it("prefixes cells that would be executed by a spreadsheet", () => {
    expect(guardFormula("=1+1")).toBe("'=1+1");
    expect(guardFormula("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(guardFormula("\tcmd")).toBe("'\tcmd");
    expect(guardFormula("\rcmd")).toBe("'\rcmd");
    expect(guardFormula("-5")).toBe("'-5");
  });

  it("keeps genuine phone numbers readable", () => {
    expect(guardFormula("+1 555 0100")).toBe("+1 555 0100");
    expect(guardFormula("+44 (0)20-7946-0958")).toBe("+44 (0)20-7946-0958");
    expect(guardFormula("+1234567890")).toBe("+1234567890");
  });

  it("guards a plus sign that is not a phone number", () => {
    expect(guardFormula("+SUM(A1)")).toBe("'+SUM(A1)");
    expect(guardFormula("+")).toBe("'+");
  });

  it("leaves ordinary text alone", () => {
    expect(guardFormula("Acme Ltd")).toBe("Acme Ltd");
    expect(guardFormula("")).toBe("");
  });
});

describe("toCsv", () => {
  it("starts with a BOM, quotes every cell and uses CRLF", () => {
    const csv = toCsv([lead()]);
    expect(csv.startsWith("\uFEFF")).toBe(true);

    const lines = csv.split("\r\n");
    expect(lines[0]).toBe(`\uFEFF${CSV_HEADERS.map((header) => `"${header}"`).join(",")}`);
    expect(lines[1]).toBe('"Acme","","","","","","Not sent",""');
  });

  it("escapes doubled quotes and keeps multi-line notes inside one quoted cell", () => {
    const csv = toCsv([lead({ company: 'Ac"me', notes: "line one\r\nline two" })]);
    expect(csv).toContain('"Ac""me"');
    expect(csv).toContain('"line one\r\nline two"');
  });

  it("guards formula cells on export", () => {
    const csv = toCsv([lead({ company: "=cmd|calc", notes: "@import" })]);
    expect(csv).toContain('"\'=cmd|calc"');
    expect(csv).toContain('"\'@import"');
  });

  it("ends with CRLF", () => {
    expect(toCsv([lead()]).endsWith("\r\n")).toBe(true);
  });
});

describe("exportFileName", () => {
  it("includes the date", () => {
    expect(exportFileName("2026-03-04")).toBe("outreach-tracker-2026-03-04.csv");
  });
});
