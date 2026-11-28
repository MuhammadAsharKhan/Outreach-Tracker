import { CHANNELS, STATUSES } from "../../lib/constants";
import type { Filters, SortKey } from "../types";

interface Props {
  filters: Filters;
  onChange: (next: Filters) => void;
}

const CHANNEL_OPTIONS = CHANNELS.filter((channel) => channel !== "");

export function Toolbar({ filters, onChange }: Props) {
  function update(patch: Partial<Filters>) {
    onChange({ ...filters, ...patch });
  }

  return (
    <section className="toolbar" aria-label="Search and filters">
      <div className="field grow">
        <label htmlFor="search">Search</label>
        <input
          id="search"
          type="search"
          placeholder="Company, contact, phone or email, notes"
          value={filters.q}
          onChange={(event) => update({ q: event.target.value })}
        />
      </div>

      <div className="field">
        <label htmlFor="status-filter">Status</label>
        <select
          id="status-filter"
          value={filters.status}
          onChange={(event) => update({ status: event.target.value })}
        >
          <option value="">All statuses</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor="channel-filter">Channel</label>
        <select
          id="channel-filter"
          value={filters.channel}
          onChange={(event) => update({ channel: event.target.value })}
        >
          <option value="">All channels</option>
          <option value="none">No channel</option>
          {CHANNEL_OPTIONS.map((channel) => (
            <option key={channel} value={channel}>
              {channel}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor="sort">Sort</label>
        <select
          id="sort"
          value={filters.sort}
          onChange={(event) => update({ sort: event.target.value as SortKey })}
        >
          <option value="followup">Next follow-up</option>
          <option value="recent">Recently added</option>
          <option value="company">Company A-Z</option>
        </select>
      </div>

      <label className="check" htmlFor="due-only">
        <input
          id="due-only"
          type="checkbox"
          checked={filters.due}
          onChange={(event) => update({ due: event.target.checked })}
        />
        Due today or overdue
      </label>
    </section>
  );
}
