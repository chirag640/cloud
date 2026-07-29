import { useState } from "react";
import type { ReactElement } from "react";
import { Trash2, X } from "lucide-react";
import { readError } from "../fileUtils";

export type ConfirmTone = "default" | "danger";

export interface ConfirmAction {
  title: string;
  message: string;
  confirmLabel: string;
  tone?: ConfirmTone;
  onConfirm: () => Promise<void>;
}

export function ConfirmDialog({
  action,
  onClose,
}: {
  action: ConfirmAction;
  onClose: () => void;
}): ReactElement {
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const confirm = async (): Promise<void> => {
    setBusy(true);
    setDialogError(null);
    try {
      await action.onConfirm();
      onClose();
    } catch (err) {
      setDialogError(readError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={action.title}
    >
      <div className="confirm-modal">
        <h2>{action.title}</h2>
        <p>{action.message}</p>
        {dialogError ? <p className="form-error">{dialogError}</p> : null}
        <div className="dialog-actions">
          <button className="secondary-button" onClick={onClose} type="button">
            <X size={18} />
            <span>Cancel</span>
          </button>
          <button
            className={
              action.tone === "danger"
                ? "primary-button danger"
                : "primary-button"
            }
            onClick={() => void confirm()}
            disabled={busy}
            type="button"
          >
            <Trash2 size={18} />
            <span>{busy ? "Working" : action.confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
