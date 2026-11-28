import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { CHANNELS, STATUSES, type Channel, type Status } from "../../lib/constants";
import { addDays } from "../../lib/dates";
import type { Lead, LeadInput } from "../types";

interface Props {
  lead: Lead | null;
  today: string;
  onClose: () => void;
  onSave: (input: LeadInput) => Promise<void>;
}

const CHANNEL_OPTIONS = CHANNELS.filter((channel) => channel !== "");
const QUICK_DAYS = [3, 7, 14, 21];

const EMPTY_LEAD: LeadInput = {
  company: "",
  contact: "",
  reach: "",
  channel: "",
  sentOn: "",
  nextOn: "",
  status: "Not sent",
  notes: "",
};

export function LeadDialog({ lead, today, onClose, onSave }: Props) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [form, setForm] = useState<LeadInput>(() =>
    lead
      ? {
          company: lead.company,
          contact: lead.contact,
          reach: lead.reach,
          channel: lead.channel,
          sentOn: lead.sentOn,
          nextOn: lead.nextOn,
          status: lead.status,
          notes: lead.notes,
        }
      : EMPTY_LEAD,
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function update<K extends keyof LeadInput>(key: K, value: LeadInput[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSave({ ...form, company: form.company.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this company.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialogRef} className="dialog" aria-labelledby={titleId} onClose={onClose}>
      <form className="dialog-body" onSubmit={submit}>
        <div className="dialog-head">
          <h2 id={titleId}>{lead ? "Edit company" : "Add company"}</h2>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close dialog"
          >
            Close
          </button>
        </div>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="company">Company *</label>
            <input
              id="company"
              value={form.company}
              onChange={(event) => update("company", event.target.value)}
              maxLength={200}
              required
              autoFocus
            />
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="contact">Contact</label>
              <input
                id="contact"
                value={form.contact}
                onChange={(event) => update("contact", event.target.value)}
                maxLength={200}
              />
            </div>
            <div className="field">
              <label htmlFor="reach">Phone or email</label>
              <input
                id="reach"
                value={form.reach}
                onChange={(event) => update("reach", event.target.value)}
                maxLength={200}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="channel">Channel</label>
              <select
                id="channel"
                value={form.channel}
                onChange={(event) => update("channel", event.target.value as Channel)}
              >
                <option value="">No channel</option>
                {CHANNEL_OPTIONS.map((channel) => (
                  <option key={channel} value={channel}>
                    {channel}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="status">Status</label>
              <select
                id="status"
                value={form.status}
                onChange={(event) => update("status", event.target.value as Status)}
              >
                {STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="sentOn">Date sent</label>
              <input
                id="sentOn"
                type="date"
                value={form.sentOn}
                onChange={(event) => update("sentOn", event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="nextOn">Next follow-up</label>
              <input
                id="nextOn"
                type="date"
                value={form.nextOn}
                onChange={(event) => update("nextOn", event.target.value)}
              />
            </div>
          </div>

          <div>
            <span className="field-label" id="quick-label">
              Quick next follow-up
            </span>
            <div className="quick" role="group" aria-labelledby="quick-label">
              {QUICK_DAYS.map((days) => (
                <button
                  key={days}
                  type="button"
                  className="btn btn-small"
                  onClick={() => update("nextOn", addDays(form.sentOn || today, days))}
                >
                  +{days}
                </button>
              ))}
              <button type="button" className="btn btn-small" onClick={() => update("nextOn", "")}>
                Clear
              </button>
            </div>
            <p className="hint muted">Days are added to the date sent, or to today when there is none.</p>
          </div>

          <div className="field">
            <label htmlFor="notes">Notes</label>
            <textarea
              id="notes"
              rows={4}
              maxLength={2000}
              value={form.notes}
              onChange={(event) => update("notes", event.target.value)}
            />
          </div>

          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <div className="dialog-actions">
          <button type="button" className="btn" onClick={() => dialogRef.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : lead ? "Save changes" : "Add company"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
