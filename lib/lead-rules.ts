import { CLOSED_STATUSES, OPEN_STATUSES, type Status } from "./constants.js";
import { addDays } from "./dates.js";

export interface StatusFields {
  status: Status;
  sentOn: string;
  nextOn: string;
}

export type StatusPatch = Partial<StatusFields>;

function isClosed(status: Status): boolean {
  return (CLOSED_STATUSES as readonly string[]).includes(status);
}

function isOpen(status: Status): boolean {
  return (OPEN_STATUSES as readonly string[]).includes(status);
}

/**
 * The only bit of lead logic the app has:
 * - moving to "Sent" with no date sent fills date sent (the client's today)
 *   and, when no follow-up exists yet, three days later;
 * - a closed status drops the follow-up date.
 */
export function applyStatusRules(
  current: StatusFields,
  patch: StatusPatch,
  today: string,
): StatusPatch {
  const updates: StatusPatch = { ...patch };

  if (patch.status === "Sent") {
    const sentOn = patch.sentOn ?? current.sentOn;
    if (!sentOn) {
      updates.sentOn = today;
      const nextOn = patch.nextOn ?? current.nextOn;
      if (!nextOn) updates.nextOn = addDays(today, 3);
    }
  }

  if (patch.status && isClosed(patch.status)) {
    updates.nextOn = "";
  }

  return updates;
}

/** A follow-up is due when it is today or overdue and the lead is still open. */
export function isDue(lead: { nextOn: string; status: Status }, today: string): boolean {
  return lead.nextOn !== "" && lead.nextOn <= today && isOpen(lead.status);
}
