import { useEffect, useState } from "react";
import { STATUSES } from "../../lib/constants";
import { isDue } from "../../lib/lead-rules";
import type { Lead } from "../types";

interface Props {
  items: Lead[];
  today: string;
  onEdit: (lead: Lead) => void;
  onDelete: (lead: Lead) => Promise<void>;
  onStatusChange: (lead: Lead, status: string) => Promise<void>;
}

interface RowProps extends Omit<Props, "items"> {
  lead: Lead;
}

function LeadRow({ lead, today, onEdit, onDelete, onStatusChange }: RowProps) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const due = isDue(lead, today);

  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), 5000);
    return () => clearTimeout(timer);
  }, [confirming]);

  async function changeStatus(status: string) {
    setPending(true);
    try {
      await onStatusChange(lead, status);
    } finally {
      setPending(false);
    }
  }

  async function remove() {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setPending(true);
    try {
      await onDelete(lead);
    } finally {
      setPending(false);
    }
  }

  return (
    <tr className={due ? "row-due" : undefined}>
      <td data-label="Company" className="cell-company">
        {lead.company}
      </td>
      <td data-label="Contact">{lead.contact || <span className="muted">—</span>}</td>
      <td data-label="Phone or email" className="cell-reach">
        {lead.reach || <span className="muted">—</span>}
      </td>
      <td data-label="Channel">{lead.channel || <span className="muted">—</span>}</td>
      <td data-label="Date sent" className="cell-date">
        {lead.sentOn || <span className="muted">—</span>}
      </td>
      <td data-label="Next follow-up" className="cell-next">
        {lead.nextOn || <span className="muted">—</span>}
        {due ? <span className="badge-due"> (due)</span> : null}
      </td>
      <td data-label="Status">
        <select
          aria-label={`Status for ${lead.company}`}
          data-status={lead.status}
          value={lead.status}
          disabled={pending}
          onChange={(event) => void changeStatus(event.target.value)}
        >
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>
      </td>
      <td data-label="Notes" className="cell-notes">
        {lead.notes || <span className="muted">—</span>}
      </td>
      <td data-label="Actions">
        <div className="row-actions">
          <button type="button" className="btn btn-small" onClick={() => onEdit(lead)} disabled={pending}>
            Edit
          </button>
          <button
            type="button"
            className={confirming ? "btn btn-small btn-danger confirming" : "btn btn-small btn-danger"}
            onClick={() => void remove()}
            disabled={pending}
            aria-label={confirming ? `Confirm deleting ${lead.company}` : `Delete ${lead.company}`}
          >
            {confirming ? "Sure?" : "Delete"}
          </button>
        </div>
      </td>
    </tr>
  );
}

export function LeadTable({ items, today, onEdit, onDelete, onStatusChange }: Props) {
  if (items.length === 0) {
    return <p className="empty muted">No companies match this view yet.</p>;
  }

  return (
    <div className="table-wrap">
      <table className="leads">
        <caption className="sr-only">Companies you contacted</caption>
        <thead>
          <tr>
            <th scope="col">Company</th>
            <th scope="col">Contact</th>
            <th scope="col">Phone or email</th>
            <th scope="col">Channel</th>
            <th scope="col">Date sent</th>
            <th scope="col">Next follow-up</th>
            <th scope="col">Status</th>
            <th scope="col">Notes</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {items.map((lead) => (
            <LeadRow
              key={lead.id}
              lead={lead}
              today={today}
              onEdit={onEdit}
              onDelete={onDelete}
              onStatusChange={onStatusChange}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
