import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { parseImportCsv, type ImportParseResult } from "../../lib/csv-parse";
import { api } from "../api";

interface Props {
  onClose: () => void;
  onImported: (mode: "add" | "replace", inserted: number) => Promise<void>;
}

const PREVIEW_COUNT = 5;

export function ImportDialog({ onClose, onImported }: Props) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<ImportParseResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"add" | "replace" | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setParsed(null);
    setError("");
    try {
      const text = await file.text();
      setParsed(parseImportCsv(text));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read that file.");
    }
  }

  async function submit(mode: "add" | "replace") {
    if (!parsed || parsed.rows.length === 0) return;
    setBusy(mode);
    setError("");
    try {
      const result = await api.importLeads(mode, parsed.rows);
      await onImported(mode, result.inserted);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not import that file.");
      setBusy(null);
    }
  }

  return (
    <dialog ref={dialogRef} className="dialog" aria-labelledby={titleId} onClose={onClose}>
      <div className="dialog-body">
        <div className="dialog-head">
          <h2 id={titleId}>Import CSV</h2>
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
            <label htmlFor="csv-file">CSV file</label>
            <input id="csv-file" type="file" accept=".csv,text/csv,text/plain" onChange={(event) => void handleFile(event)} />
            <p className="hint muted">
              Comma, semicolon and tab files work. Columns: Company, Contact, Phone or email, Channel,
              Date sent, Next follow-up, Status, Notes.
            </p>
          </div>

          {fileName ? <p className="muted">{fileName}</p> : null}

          {parsed ? (
            <div className="import-summary" role="status">
              <p>
                Found {parsed.rows.length} companies, {parsed.skipped} skipped
              </p>
              {parsed.rows.length > 0 ? (
                <p className="muted">
                  {parsed.rows
                    .slice(0, PREVIEW_COUNT)
                    .map((row) => row.company)
                    .join(", ")}
                  {parsed.rows.length > PREVIEW_COUNT ? `, and ${parsed.rows.length - PREVIEW_COUNT} more` : ""}
                </p>
              ) : (
                <p className="muted">Nothing to import: every row needs a company name.</p>
              )}
            </div>
          ) : null}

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
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => void submit("replace")}
            disabled={!parsed || parsed.rows.length === 0 || busy !== null}
          >
            {busy === "replace" ? "Replacing…" : "Replace everything"}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void submit("add")}
            disabled={!parsed || parsed.rows.length === 0 || busy !== null}
          >
            {busy === "add" ? "Adding…" : "Add to my list"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
