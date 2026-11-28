import type { Page, Route } from "@playwright/test";
import { DEFAULT_STATUS, REPLIED_STATUSES, type Status } from "../lib/constants";
import { todayLocal } from "../lib/dates";
import { applyStatusRules, isDue } from "../lib/lead-rules";

export interface MockLead {
  id: string;
  company: string;
  contact: string;
  reach: string;
  channel: string;
  sentOn: string;
  nextOn: string;
  status: Status;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface MockOptions {
  leads?: Array<Partial<MockLead> & { company: string }>;
  password?: string;
  lastBackupOn?: string;
}

type UndoKind = "import-replace" | "delete-all";

interface MockSnapshot {
  leads: MockLead[];
  savedAt: number;
}

export interface MockState {
  leads: MockLead[];
  password: string;
  signedIn: boolean;
  lastBackupOn: string;
  requests: string[];
  snapshots: Partial<Record<UndoKind, MockSnapshot>>;
}

function makeLead(input: Partial<MockLead> & { company: string }, index: number): MockLead {
  const stamp = `2026-01-0${(index % 9) + 1}T10:00:00.000Z`;
  return {
    id: `lead-${index + 1}`,
    contact: "",
    reach: "",
    channel: "",
    sentOn: "",
    nextOn: "",
    status: DEFAULT_STATUS,
    notes: "",
    createdAt: stamp,
    updatedAt: stamp,
    ...input,
  };
}

function json(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

function summarize(leads: MockLead[], today: string) {
  let messaged = 0;
  let replied = 0;
  let followUpsDue = 0;
  for (const lead of leads) {
    if (lead.status !== "Not sent") messaged += 1;
    if (REPLIED_STATUSES.includes(lead.status)) replied += 1;
    if (isDue(lead, today)) followUpsDue += 1;
  }
  return {
    companies: leads.length,
    messaged,
    replied,
    replyRate: messaged === 0 ? null : replied / messaged,
    followUpsDue,
  };
}

export async function installMockApi(page: Page, options: MockOptions = {}): Promise<MockState> {
  const state: MockState = {
    leads: (options.leads ?? []).map(makeLead),
    password: options.password ?? "correct-horse",
    signedIn: false,
    lastBackupOn: options.lastBackupOn ?? todayLocal(),
    requests: [],
    snapshots: {},
  };
  let tick = 0;
  const stamp = () => Date.now() + tick++;

  const newestSnapshot = (): { kind: UndoKind; snapshot: MockSnapshot } | null => {
    let newest: { kind: UndoKind; snapshot: MockSnapshot } | null = null;
    for (const kind of ["import-replace", "delete-all"] as const) {
      const snapshot = state.snapshots[kind];
      if (snapshot && (!newest || snapshot.savedAt > newest.snapshot.savedAt)) {
        newest = { kind, snapshot };
      }
    }
    return newest;
  };

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const method = request.method();
    const url = new URL(request.url());
    const path = url.pathname;
    state.requests.push(`${method} ${path}${url.search}`);

    if (path === "/api/me") {
      return state.signedIn
        ? json(route, 200, { authenticated: true })
        : json(route, 401, { error: "Sign in required." });
    }

    if (path === "/api/login" && method === "POST") {
      const body = (request.postDataJSON() ?? {}) as { password?: string };
      if (body.password !== state.password) {
        return json(route, 401, { error: "Incorrect password." });
      }
      state.signedIn = true;
      return json(route, 200, { authenticated: true });
    }

    if (path === "/api/logout" && method === "POST") {
      state.signedIn = false;
      return json(route, 200, { authenticated: false });
    }

    if (path === "/api/settings/backup") {
      if (method === "POST") {
        const body = (request.postDataJSON() ?? {}) as { date?: string };
        state.lastBackupOn = body.date ?? "";
      }
      return json(route, 200, { lastBackupOn: state.lastBackupOn });
    }

    if (path === "/api/leads/undo") {
      if (method === "GET") {
        const newest = newestSnapshot();
        return json(route, 200, {
          pending: newest
            ? {
                kind: newest.kind,
                savedAt: new Date(newest.snapshot.savedAt).toISOString(),
                count: newest.snapshot.leads.length,
              }
            : null,
        });
      }
      if (method === "DELETE") {
        const newest = newestSnapshot();
        if (!newest) return json(route, 404, { error: "There is no change to undo." });
        delete state.snapshots[newest.kind];
        return json(route, 200, { ok: true, kind: newest.kind });
      }
      if (method === "POST") {
        const body = (request.postDataJSON() ?? {}) as { kind?: UndoKind };
        const kind = body.kind;
        if (!kind) return json(route, 422, { error: "kind: Required" });
        const snapshot = state.snapshots[kind];
        if (!snapshot) return json(route, 404, { error: "There is no change to undo." });
        state.leads = [...snapshot.leads];
        delete state.snapshots[kind];
        return json(route, 200, { restored: state.leads.length, kind });
      }
    }

    if (path === "/api/leads/import" && method === "POST") {
      const body = (request.postDataJSON() ?? {}) as {
        mode?: "add" | "replace";
        rows?: Array<Record<string, unknown>>;
      };
      const rows = body.rows ?? [];
      if (body.mode === "replace") {
        if (state.leads.length > 0) {
          state.snapshots["import-replace"] = { leads: [...state.leads], savedAt: stamp() };
        }
        state.leads = [];
      }
      for (const row of rows) {
        state.leads.push(
          makeLead(
            {
              company: String(row.company ?? ""),
              contact: String(row.contact ?? ""),
              reach: String(row.reach ?? ""),
              channel: String(row.channel ?? ""),
              sentOn: String(row.sentOn ?? ""),
              nextOn: String(row.nextOn ?? ""),
              status: (row.status as Status) ?? DEFAULT_STATUS,
              notes: String(row.notes ?? ""),
            },
            state.leads.length,
          ),
        );
      }
      return json(route, 200, { mode: body.mode ?? "add", inserted: rows.length });
    }

    if (path === "/api/leads/export") {
      const today = url.searchParams.get("today") ?? todayLocal();
      const csv = `\uFEFF"Company"\r\n${state.leads.map((lead) => `"${lead.company}"`).join("\r\n")}\r\n`;
      return route.fulfill({
        status: 200,
        contentType: "text/csv; charset=utf-8",
        headers: { "Content-Disposition": `attachment; filename="outreach-tracker-${today}.csv"` },
        body: csv,
      });
    }

    if (path === "/api/leads" && method === "GET") {
      const today = url.searchParams.get("today") || todayLocal();
      let items = [...state.leads];
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      if (q) {
        items = items.filter((lead) =>
          [lead.company, lead.contact, lead.reach, lead.notes].some((value) =>
            value.toLowerCase().includes(q),
          ),
        );
      }
      const status = url.searchParams.get("status") ?? "";
      if (status) items = items.filter((lead) => lead.status === status);
      const channel = url.searchParams.get("channel") ?? "";
      if (channel === "none") items = items.filter((lead) => lead.channel === "");
      else if (channel) items = items.filter((lead) => lead.channel === channel);
      if (url.searchParams.get("due") === "1") items = items.filter((lead) => isDue(lead, today));

      const sort = url.searchParams.get("sort") ?? "followup";
      if (sort === "recent") items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      else if (sort === "company") items.sort((a, b) => a.company.localeCompare(b.company));
      else {
        items.sort(
          (a, b) =>
            (a.nextOn || "9999-12-31").localeCompare(b.nextOn || "9999-12-31") ||
            a.company.localeCompare(b.company),
        );
      }

      return json(route, 200, {
        items,
        total: items.length,
        page: 1,
        limit: 1000,
        hasMore: false,
        summary: summarize(state.leads, today),
        today,
      });
    }

    if (path === "/api/leads" && method === "DELETE") {
      const deleted = state.leads.length;
      if (deleted > 0) {
        state.snapshots["delete-all"] = { leads: [...state.leads], savedAt: stamp() };
        state.leads = [];
      }
      return json(route, 200, { deleted });
    }

    if (path === "/api/leads" && method === "POST") {
      const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
      const lead = makeLead(
        {
          company: String(body.company ?? ""),
          contact: String(body.contact ?? ""),
          reach: String(body.reach ?? ""),
          channel: String(body.channel ?? ""),
          sentOn: String(body.sentOn ?? ""),
          nextOn: String(body.nextOn ?? ""),
          status: (body.status as Status) ?? DEFAULT_STATUS,
          notes: String(body.notes ?? ""),
        },
        state.leads.length,
      );
      state.leads.push(lead);
      return json(route, 201, { lead });
    }

    const single = /^\/api\/leads\/([^/]+)$/.exec(path);
    if (single) {
      const lead = state.leads.find((item) => item.id === single[1]);
      if (!lead) return json(route, 404, { error: "Company not found." });

      if (method === "DELETE") {
        state.leads = state.leads.filter((item) => item.id !== lead.id);
        return json(route, 200, { ok: true });
      }

      if (method === "PATCH") {
        const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
        const today = typeof body.today === "string" && body.today ? body.today : todayLocal();
        const fields: Record<string, unknown> = { ...body };
        delete fields.today;
        const updates = applyStatusRules(
          { status: lead.status, sentOn: lead.sentOn, nextOn: lead.nextOn },
          fields as never,
          today,
        );
        Object.assign(lead, updates);
        lead.updatedAt = new Date().toISOString();
        return json(route, 200, { lead });
      }
    }

    return json(route, 404, { error: "Not found." });
  });

  return state;
}
