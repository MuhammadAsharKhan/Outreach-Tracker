import { useEffect, useId, useRef, useState } from "react";

interface Props {
  count: number;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

const CONFIRM_WORD = "DELETE";

export function DeleteAllDialog({ count, busy, onClose, onConfirm }: Props) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [word, setWord] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const ready = word.trim() === CONFIRM_WORD;

  return (
    <dialog ref={dialogRef} className="dialog" aria-labelledby={titleId} onClose={onClose}>
      <div className="dialog-body">
        <div className="dialog-head">
          <h2 id={titleId}>Delete all companies</h2>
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
          <p>
            This removes all {count} companies. The list is kept as an undo until you dismiss it, or
            for 30 days. Downloading a CSV backup first is still the safer move.
          </p>
          <div className="field">
            <label htmlFor="delete-all-word">Type DELETE to confirm</label>
            <input
              id="delete-all-word"
              value={word}
              onChange={(event) => setWord(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
        </div>

        <div className="dialog-actions">
          <button type="button" className="btn" onClick={() => dialogRef.current?.close()}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={onConfirm}
            disabled={!ready || busy}
          >
            {busy ? "Deleting…" : "Delete all"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
