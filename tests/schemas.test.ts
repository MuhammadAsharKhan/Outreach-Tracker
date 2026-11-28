import { describe, expect, it } from "vitest";
import {
  backupSchema,
  importSchema,
  leadCreateSchema,
  leadPatchSchema,
  leadsQuerySchema,
  loginSchema,
} from "../lib/schemas";

describe("leadCreateSchema", () => {
  it("accepts a minimal lead and fills blanks", () => {
    const result = leadCreateSchema.safeParse({ company: "Acme" });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        company: "Acme",
        contact: "",
        reach: "",
        channel: "",
        sentOn: "",
        nextOn: "",
        status: "Not sent",
        notes: "",
      });
    }
  });

  it("rejects unknown fields", () => {
    expect(leadCreateSchema.safeParse({ company: "Acme", owner: "me" }).success).toBe(false);
  });

  it("rejects empty and over-long companies", () => {
    expect(leadCreateSchema.safeParse({ company: "   " }).success).toBe(false);
    expect(leadCreateSchema.safeParse({ company: "x".repeat(201) }).success).toBe(false);
    expect(leadCreateSchema.safeParse({ company: "x".repeat(200) }).success).toBe(true);
  });

  it("rejects over-long notes", () => {
    expect(leadCreateSchema.safeParse({ company: "Acme", notes: "x".repeat(2001) }).success).toBe(false);
  });

  it("rejects impossible dates and bad statuses", () => {
    expect(leadCreateSchema.safeParse({ company: "Acme", sentOn: "2026-02-30" }).success).toBe(false);
    expect(leadCreateSchema.safeParse({ company: "Acme", nextOn: "2026-1-5" }).success).toBe(false);
    expect(leadCreateSchema.safeParse({ company: "Acme", nextOn: "05/01/2026" }).success).toBe(false);
    expect(leadCreateSchema.safeParse({ company: "Acme", status: "Maybe" }).success).toBe(false);
    expect(leadCreateSchema.safeParse({ company: "Acme", channel: "Fax" }).success).toBe(false);
  });
});

describe("leadPatchSchema", () => {
  it("accepts a status change with the client today", () => {
    const result = leadPatchSchema.safeParse({ status: "Sent", today: "2026-05-10" });
    expect(result.success).toBe(true);
  });

  it("requires at least one real field", () => {
    expect(leadPatchSchema.safeParse({}).success).toBe(false);
    expect(leadPatchSchema.safeParse({ today: "2026-05-10" }).success).toBe(false);
  });

  it("rejects unknown fields and bad dates", () => {
    expect(leadPatchSchema.safeParse({ status: "Sent", owner: "me" }).success).toBe(false);
    expect(leadPatchSchema.safeParse({ status: "Sent", today: "today" }).success).toBe(false);
  });
});

describe("leadsQuerySchema", () => {
  it("fills defaults", () => {
    const result = leadsQuerySchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        q: "",
        status: "",
        channel: "",
        due: "",
        sort: "followup",
        page: 1,
        limit: 500,
        today: "",
      });
    }
  });

  it("coerces page and limit and caps the limit at 1000", () => {
    const result = leadsQuerySchema.safeParse({ page: "2", limit: "250" });
    expect(result.success && result.data.limit).toBe(250);
    expect(leadsQuerySchema.safeParse({ limit: "1001" }).success).toBe(false);
    expect(leadsQuerySchema.safeParse({ page: "0" }).success).toBe(false);
  });

  it("rejects unknown filters and bad values", () => {
    expect(leadsQuerySchema.safeParse({ sort: "name" }).success).toBe(false);
    expect(leadsQuerySchema.safeParse({ status: "Maybe" }).success).toBe(false);
    expect(leadsQuerySchema.safeParse({ due: "yes" }).success).toBe(false);
    expect(leadsQuerySchema.safeParse({ whatever: "1" }).success).toBe(false);
  });

  it("accepts the 'none' channel filter", () => {
    const result = leadsQuerySchema.safeParse({ channel: "none" });
    expect(result.success && result.data.channel).toBe("none");
  });
});

describe("importSchema", () => {
  it("caps rows at 5000", () => {
    const rows = Array.from({ length: 5001 }, (_unused, index) => ({ company: `Co ${index}` }));
    expect(importSchema.safeParse({ mode: "add", rows }).success).toBe(false);
  });

  it("requires a known mode", () => {
    expect(importSchema.safeParse({ mode: "merge", rows: [] }).success).toBe(false);
    expect(importSchema.safeParse({ mode: "add", rows: [{ company: "Acme" }] }).success).toBe(true);
  });
});

describe("loginSchema and backupSchema", () => {
  it("validates login bodies", () => {
    expect(loginSchema.safeParse({ password: "secret" }).success).toBe(true);
    expect(loginSchema.safeParse({ password: "" }).success).toBe(false);
    expect(loginSchema.safeParse({ password: "secret", user: "me" }).success).toBe(false);
  });

  it("validates backup dates", () => {
    expect(backupSchema.safeParse({ date: "2026-05-10" }).success).toBe(true);
    expect(backupSchema.safeParse({ date: "" }).success).toBe(false);
    expect(backupSchema.safeParse({ date: "10/05/2026" }).success).toBe(false);
  });
});
