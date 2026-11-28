import { describe, expect, it } from "vitest";
import { applyStatusRules, isDue } from "../lib/lead-rules";

const blank = { status: "Not sent" as const, sentOn: "", nextOn: "" };

describe("applyStatusRules", () => {
  it("fills date sent and a three day follow-up when status becomes Sent", () => {
    const updates = applyStatusRules(blank, { status: "Sent" }, "2026-05-10");
    expect(updates.sentOn).toBe("2026-05-10");
    expect(updates.nextOn).toBe("2026-05-13");
  });

  it("does not invent a follow-up when one already exists", () => {
    const updates = applyStatusRules(
      { status: "Not sent", sentOn: "", nextOn: "2026-05-20" },
      { status: "Sent" },
      "2026-05-10",
    );
    expect(updates.sentOn).toBe("2026-05-10");
    expect(updates.nextOn).toBeUndefined();
  });

  it("keeps an existing date sent and sets no follow-up", () => {
    const updates = applyStatusRules(
      { status: "Replied", sentOn: "2026-05-01", nextOn: "" },
      { status: "Sent" },
      "2026-05-10",
    );
    expect(updates.sentOn).toBeUndefined();
    expect(updates.nextOn).toBeUndefined();
  });

  it("keeps an explicitly saved sent date and adds no follow-up", () => {
    const updates = applyStatusRules(blank, { status: "Sent", sentOn: "2026-05-01" }, "2026-05-10");
    expect(updates).toEqual({ status: "Sent", sentOn: "2026-05-01" });
  });

  it("clears the follow-up for closed statuses", () => {
    for (const status of ["Won", "Not now", "Stop"] as const) {
      const updates = applyStatusRules(
        { status: "Sent", sentOn: "2026-05-01", nextOn: "2026-05-04" },
        { status },
        "2026-05-10",
      );
      expect(updates.nextOn).toBe("");
    }
  });

  it("leaves other edits untouched", () => {
    const updates = applyStatusRules(blank, { company: "Acme" } as never, "2026-05-10");
    expect(updates).toEqual({ company: "Acme" });
  });
});

describe("isDue", () => {
  it("is true for open leads due today or earlier", () => {
    expect(isDue({ nextOn: "2026-05-10", status: "Sent" }, "2026-05-10")).toBe(true);
    expect(isDue({ nextOn: "2026-05-01", status: "Replied" }, "2026-05-10")).toBe(true);
  });

  it("is false for future, empty or closed follow-ups", () => {
    expect(isDue({ nextOn: "2026-05-11", status: "Sent" }, "2026-05-10")).toBe(false);
    expect(isDue({ nextOn: "", status: "Sent" }, "2026-05-10")).toBe(false);
    expect(isDue({ nextOn: "2026-05-01", status: "Won" }, "2026-05-10")).toBe(false);
  });
});
