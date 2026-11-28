import { describe, expect, it } from "vitest";
import { detectDelimiter, parseImportCsv, splitCsvRecords } from "../lib/csv-parse";

describe("parseImportCsv", () => {
  it("reads a comma file with header aliases, a BOM and DD/MM/YYYY dates", () => {
    const text = [
      "\uFEFFName,Email,Sent,Follow-up,Status,Comments",
      "Acme,a@b.com,2026-01-05,08/01/2026,sent,\"first line",
      "second line\"",
    ].join("\n");

    const result = parseImportCsv(text);
    expect(result.skipped).toBe(0);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      company: "Acme",
      reach: "a@b.com",
      sentOn: "2026-01-05",
      nextOn: "2026-01-08",
      status: "Sent",
      notes: "first line\nsecond line",
    });
  });

  it("detects semicolon and tab files", () => {
    expect(detectDelimiter("Company;Contact;Notes\nA;B;C")).toBe(";");
    expect(detectDelimiter("Company\tContact\tNotes\nA\tB\tC")).toBe("\t");

    const semi = parseImportCsv("Company;Contact\nAcme;Jane");
    expect(semi.rows[0]).toMatchObject({ company: "Acme", contact: "Jane" });

    const tabbed = parseImportCsv("Company\tStatus\nBeta\tWon");
    expect(tabbed.rows[0]).toMatchObject({ company: "Beta", status: "Won" });
  });

  it("handles doubled quotes", () => {
    const result = parseImportCsv('Company,Contact\n"Acme ""Ltd""","Jane"');
    expect(result.rows[0]).toMatchObject({ company: 'Acme "Ltd"', contact: "Jane" });
  });

  it("skips and counts rows without a company", () => {
    const result = parseImportCsv("Company,Contact\nAcme,Jane\n,Novalue\n\nBeta,Bob");
    expect(result.rows).toHaveLength(2);
    expect(result.skipped).toBe(1);
  });

  it("maps unknown statuses to Not sent and normalises channels", () => {
    const result = parseImportCsv("Company,Status,Channel\nAcme,whatever,whatsapp\nBeta,,email");
    expect(result.rows[0].status).toBe("Not sent");
    expect(result.rows[1].status).toBe("Not sent");
    expect(result.rows[0].channel).toBe("WhatsApp");
    expect(result.rows[1].channel).toBe("Email");
  });

  it("drops the leading apostrophe the exporter adds", () => {
    const result = parseImportCsv('Company,Notes\n"\'=SUM(A1)",ok');
    expect(result.rows[0].company).toBe("=SUM(A1)");
  });

  it("keeps unknown dates empty", () => {
    const result = parseImportCsv("Company,Date sent,Next follow-up\nAcme,31/02/2026,not a date");
    expect(result.rows[0].sentOn).toBe("");
    expect(result.rows[0].nextOn).toBe("");
  });

  it("rejects a file without a company column", () => {
    expect(() => parseImportCsv("Telephone,Notes\n1,2")).toThrow(/company column/i);
  });

  it("rejects an empty file", () => {
    expect(() => parseImportCsv("   ")).toThrow(/empty/i);
  });
});

describe("splitCsvRecords", () => {
  it("keeps quoted newlines in a single field", () => {
    const records = splitCsvRecords('a,"b\nc",d\ne,f,g', ",");
    expect(records).toEqual([
      ["a", "b\nc", "d"],
      ["e", "f", "g"],
    ]);
  });

  it("handles CRLF line ends", () => {
    expect(splitCsvRecords("a,b\r\nc,d\r\n", ",")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });
});
