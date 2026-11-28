export const CHANNELS = ["WhatsApp", "Email", "LinkedIn", "Phone call", ""] as const;
export type Channel = (typeof CHANNELS)[number];

export const STATUSES = [
  "Not sent",
  "Sent",
  "Replied",
  "Demo booked",
  "Won",
  "Not now",
  "Stop",
] as const;
export type Status = (typeof STATUSES)[number];

/** Statuses that still need a follow-up and can therefore be "due". */
export const OPEN_STATUSES: readonly Status[] = ["Not sent", "Sent", "Replied"];

/** Statuses that mean the company replied at least once. */
export const REPLIED_STATUSES: readonly Status[] = ["Replied", "Demo booked", "Won"];

/** Statuses that close a lead, so no follow-up date is kept. */
export const CLOSED_STATUSES: readonly Status[] = ["Won", "Not now", "Stop"];

export const DEFAULT_STATUS: Status = "Not sent";
export const DATABASE_NAME = "outreach_tracker";
