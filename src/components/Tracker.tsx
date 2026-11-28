import { useCallback, useEffect, useMemo, useState } from "react";
import { daysBetween, todayLocal } from "../../lib/dates";
import { api, ApiError } from "../api";
import { useDebounced } from "../hooks";
import type { Theme } from "../theme";
import {
  EMPTY_FILTERS,
  type Filters,
  type Lead,
  type LeadInput,
  type LeadListResponse,
  type UndoKind,
} from "../types";
import { DeleteAllDialog } from "./DeleteAllDialog";
import { ImportDialog } from "./ImportDialog";
import { LeadDialog } from "./LeadDialog";
import { LeadTable } from "./LeadTable";
import { ThemeToggle } from "./ThemeToggle";
import { Tiles } from "./Tiles";
import { Toolbar } from "./Toolbar";

interface Props {
  theme: Theme;
  onToggleTheme: () => void;
  onSignedOut: () => void;
}

interface Notice {
  message: string;
  /** Kind of change the undo button reverts, or null when there is nothing to undo. */
  undo: UndoKind | null;
}

const UNDO_TEXT: Record<UndoKind, string> = {
  "import-replace": "Your list was replaced by an import",
  "delete-all": "All companies were deleted",
};

export function Tracker({ theme, onToggleTheme, onSignedOut }: Props) {
  const today = useMemo(() => todayLocal(), []);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const search = useDebounced(filters.q, 250);
  const { status, channel, due, sort } = filters;

  const [data, setData] = useState<LeadListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dialog, setDialog] = useState<{ lead: Lead | null } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [deleteAllOpen, setDeleteAllOpen] = useState(false);
  const [lastBackupOn, setLastBackupOn] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [resetting, setResetting] = useState(false);

  const handleError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof ApiError && err.status === 401) {
        onSignedOut();
        return;
      }
      setError(err instanceof Error ? err.message : fallback);
    },
    [onSignedOut],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.leads({ q: search, status, channel, due, sort }, today);
      setData(response);
      setError("");
    } catch (err) {
      handleError(err, "Could not load your companies.");
    } finally {
      setLoading(false);
    }
  }, [search, status, channel, due, sort, today, handleError]);

  useEffect(() => {
    void load();
  }, [load]);

  /** The banner mirrors the snapshot on the server, so it survives a reload. */
  const refreshPending = useCallback(async () => {
    try {
      const result = await api.pendingUndo();
      setNotice(
        result.pending
          ? { message: UNDO_TEXT[result.pending.kind], undo: result.pending.kind }
          : null,
      );
    } catch {
      // no banner is better than an error banner for a missing undo
    }
  }, []);

  useEffect(() => {
    void refreshPending();
  }, [refreshPending]);

  useEffect(() => {
    let active = true;
    api
      .getBackup()
      .then((result) => {
        if (active) setLastBackupOn(result.lastBackupOn);
      })
      .catch(() => {
        if (active) setLastBackupOn("");
      });
    return () => {
      active = false;
    };
  }, []);

  async function saveLead(input: LeadInput) {
    if (dialog?.lead) await api.updateLead(dialog.lead.id, input);
    else await api.createLead(input);
    setDialog(null);
    await load();
  }

  async function changeStatus(lead: Lead, nextStatus: string) {
    try {
      await api.updateLead(lead.id, { status: nextStatus as Lead["status"], today });
      await load();
    } catch (err) {
      handleError(err, "Could not save that status.");
    }
  }

  async function removeLead(lead: Lead) {
    try {
      await api.deleteLead(lead.id);
      await load();
    } catch (err) {
      handleError(err, "Could not delete that company.");
    }
  }

  async function recordBackup() {
    try {
      const result = await api.setBackup(today);
      setLastBackupOn(result.lastBackupOn);
      setError("");
    } catch (err) {
      handleError(err, "Download started, but the backup date could not be saved.");
    }
  }

  async function finishImport(mode: "add" | "replace", inserted: number) {
    setImportOpen(false);
    if (mode === "add") {
      setNotice({ message: `Added ${inserted} companies to your list.`, undo: null });
    } else {
      await refreshPending();
    }
    await load();
  }

  async function undoLast(kind: UndoKind) {
    setUndoing(true);
    try {
      const result = await api.undoLast(kind);
      const pending = await api.pendingUndo();
      setNotice(
        pending.pending
          ? { message: UNDO_TEXT[pending.pending.kind], undo: pending.pending.kind }
          : { message: `Restored the previous list (${result.restored} companies).`, undo: null },
      );
      await load();
    } catch (err) {
      handleError(err, "Could not undo that change.");
    } finally {
      setUndoing(false);
    }
  }

  async function dismissNotice() {
    if (!notice?.undo) {
      setNotice(null);
      return;
    }
    try {
      await api.dismissUndo();
      await refreshPending();
    } catch (err) {
      handleError(err, "Could not dismiss that undo.");
    }
  }

  async function deleteAllLeads() {
    setResetting(true);
    try {
      const result = await api.deleteAllLeads();
      setDeleteAllOpen(false);
      if (result.deleted === 0) setNotice({ message: "There was nothing to delete.", undo: null });
      else await refreshPending();
      await load();
    } catch (err) {
      handleError(err, "Could not delete your companies.");
      setDeleteAllOpen(false);
    } finally {
      setResetting(false);
    }
  }

  async function signOut() {
    try {
      await api.logout();
    } catch {
      // signing out locally is still the right outcome
    }
    onSignedOut();
  }

  const backupAge = lastBackupOn ? daysBetween(lastBackupOn, today) : 0;
  const backupStale = lastBackupOn !== null && (lastBackupOn === "" || backupAge >= 7);
  const undoKind = notice?.undo ?? null;

  return (
    <div className="page">
      <header className="site-header">
        <h1>Outreach Tracker</h1>
        <div className="header-actions">
          <button type="button" className="btn btn-primary" onClick={() => setDialog({ lead: null })}>
            + Add company
          </button>
          <a
            className="btn"
            href={api.exportUrl(today)}
            download={`outreach-tracker-${today}.csv`}
            onClick={() => void recordBackup()}
          >
            Download backup (CSV)
          </a>
          <button type="button" className="btn" onClick={() => setImportOpen(true)}>
            Import CSV
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => setDeleteAllOpen(true)}
            disabled={(data?.summary.companies ?? 0) === 0}
            aria-label="Delete all companies"
          >
            Delete all
          </button>
          <ThemeToggle theme={theme} onToggleTheme={onToggleTheme} />
          <button type="button" className="btn btn-ghost" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </header>

      {backupStale ? (
        <p className="banner" role="status">
          {lastBackupOn
            ? `Last backup was ${lastBackupOn} (${backupAge} days ago).`
            : "No backup yet."}{" "}
          Download a CSV backup so your list survives a cleared browser or a lost cluster.
        </p>
      ) : null}

      {notice ? (
        <div className="notice" role="status">
          <span>{notice.message}</span>
          {undoKind ? (
            <button
              type="button"
              className="btn btn-small"
              onClick={() => void undoLast(undoKind)}
              disabled={undoing}
            >
              {undoing ? "Undoing…" : "Undo"}
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => void dismissNotice()}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <Tiles summary={data?.summary ?? null} />

      <Toolbar filters={filters} onChange={setFilters} />

      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}

      {data ? (
        <LeadTable
          items={data.items}
          today={data.today}
          onEdit={(lead) => setDialog({ lead })}
          onDelete={removeLead}
          onStatusChange={changeStatus}
        />
      ) : (
        <p className="empty muted">{loading ? "Loading your companies…" : "Nothing loaded yet."}</p>
      )}

      <p className="muted footer-note">
        {data
          ? `Showing ${data.items.length} of ${data.total} companies${data.hasMore ? " (refine the filters to see the rest)" : ""}.`
          : ""}
      </p>

      {dialog ? (
        <LeadDialog
          lead={dialog.lead}
          today={today}
          onClose={() => setDialog(null)}
          onSave={saveLead}
        />
      ) : null}

      {importOpen ? (
        <ImportDialog onClose={() => setImportOpen(false)} onImported={finishImport} />
      ) : null}

      {deleteAllOpen ? (
        <DeleteAllDialog
          count={data?.summary.companies ?? 0}
          busy={resetting}
          onClose={() => setDeleteAllOpen(false)}
          onConfirm={() => void deleteAllLeads()}
        />
      ) : null}
    </div>
  );
}
