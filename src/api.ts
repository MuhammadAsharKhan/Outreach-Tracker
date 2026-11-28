import type { ImportRow } from "../lib/csv-parse";
import type { Filters, Lead, LeadInput, LeadListResponse, UndoKind } from "./types";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, { credentials: "same-origin", ...init });
  const contentType = response.headers.get("content-type") ?? "";
  let payload: unknown = null;

  if (contentType.includes("application/json")) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && typeof (payload as { error?: unknown }).error === "string"
        ? (payload as { error: string }).error
        : `Request failed (${response.status}).`;
    throw new ApiError(response.status, message);
  }

  if (!contentType.includes("application/json")) {
    throw new ApiError(response.status, "The server returned an unexpected response.");
  }

  return payload as T;
}

function jsonRequest(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

export const api = {
  me: () => request<{ authenticated: boolean }>("/api/me"),
  login: (password: string) => request<{ authenticated: boolean }>("/api/login", jsonRequest("POST", { password })),
  logout: () => request<{ authenticated: boolean }>("/api/logout", jsonRequest("POST", {})),

  leads: (filters: Filters, today: string) => {
    const params = new URLSearchParams();
    if (filters.q.trim()) params.set("q", filters.q.trim());
    if (filters.status) params.set("status", filters.status);
    if (filters.channel) params.set("channel", filters.channel);
    if (filters.due) params.set("due", "1");
    params.set("sort", filters.sort);
    params.set("today", today);
    params.set("limit", "1000");
    return request<LeadListResponse>(`/api/leads?${params.toString()}`);
  },

  createLead: (input: LeadInput) => request<{ lead: Lead }>("/api/leads", jsonRequest("POST", input)),
  updateLead: (id: string, input: Partial<LeadInput> & { today?: string }) =>
    request<{ lead: Lead }>(`/api/leads/${id}`, jsonRequest("PATCH", input)),
  deleteLead: (id: string) => request<{ ok: boolean }>(`/api/leads/${id}`, { method: "DELETE" }),
  deleteAllLeads: () => request<{ deleted: number }>("/api/leads", { method: "DELETE" }),

  importLeads: (mode: "add" | "replace", rows: ImportRow[]) =>
    request<{ mode: string; inserted: number }>("/api/leads/import", jsonRequest("POST", { mode, rows })),
  undoLast: (kind: UndoKind) =>
    request<{ restored: number; kind: UndoKind }>("/api/leads/undo", jsonRequest("POST", { kind })),
  pendingUndo: () =>
    request<{ pending: { kind: UndoKind; savedAt: string; count: number } | null }>("/api/leads/undo"),
  dismissUndo: () => request<{ ok: boolean; kind: UndoKind }>("/api/leads/undo", { method: "DELETE" }),

  getBackup: () => request<{ lastBackupOn: string }>("/api/settings/backup"),
  setBackup: (date: string) => request<{ lastBackupOn: string }>("/api/settings/backup", jsonRequest("POST", { date })),

  exportUrl: (today: string) => `/api/leads/export?today=${encodeURIComponent(today)}`,
};
