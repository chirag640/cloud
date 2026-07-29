import type { ReactElement } from "react";
import { X } from "lucide-react";
import type { UploadProgress } from "../api";

export function UploadTray({
  uploads,
  onCancel,
}: {
  uploads: UploadProgress[];
  onCancel: () => void;
}): ReactElement | null {
  if (uploads.length === 0) {
    return null;
  }

  return (
    <div className="upload-tray">
      {uploads.map((upload) => (
        <div key={upload.filename}>
          <span>{upload.filename}</span>
          <progress max={upload.total || 1} value={upload.loaded} />
          <small title={upload.message}>{upload.status}</small>
          <button
            className="icon-button"
            onClick={onCancel}
            disabled={upload.status !== "uploading"}
            title="Cancel upload"
          >
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}
