import type { Channel, Status } from "../lib/constants";

export interface Lead {
  id: string;
  company: string;
  contact: string;
  reach: string;
  channel: Channel;
  sentOn: string;
  nextOn: string;
  status: Status;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface LeadSummary {
  companies: number;
  messaged: number;
  replied: number;
  replyRate: number | null;
  followUpsDue: number;
}

export interface LeadListResponse {
  items: Lead[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
  summary: LeadSummary;
  today: string;
}

export interface LeadInput {
  company: string;
  contact: string;
  reach: string;
  channel: Channel;
  sentOn: string;
  nextOn: string;
  status: Status;
  notes: string;
}

export type SortKey = "followup" | "recent" | "company";

/** Destructive actions that keep an undo copy; matches the server's slots. */
export type UndoKind = "import-replace" | "delete-all";

export interface Filters {
  q: string;
  status: string;
  channel: string;
  due: boolean;
  sort: SortKey;
}

export const EMPTY_FILTERS: Filters = {
  q: "",
  status: "",
  channel: "",
  due: false,
  sort: "followup",
};
