import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import { Download, File, X } from "lucide-react";
import type { FileItem } from "../api";
import { formatBytes, previewKind } from "../fileUtils";

export function PreviewDialog({
  file,
  onClose,
}: {
  file: FileItem;
  onClose: () => void;
}): ReactElement {
  const url = `/api/v1/previews/files/${file.id}`;
  const kind = previewKind(file);
  const [imageFailed, setImageFailed] = useState(false);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [textLoading, setTextLoading] = useState(false);
  const showFallback = kind === "none" || (kind === "image" && imageFailed);

  useEffect(() => {
    setImageFailed(false);
    setTextContent(null);

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [file.id, onClose]);

  useEffect(() => {
    if (kind === "text") {
      setTextLoading(true);
      fetch(url)
        .then((res) => {
          if (!res.ok) throw new Error("Failed to load text");
          return res.text();
        })
        .then((text) => {
          setTextContent(text);
          setTextLoading(false);
        })
        .catch(() => {
          setTextContent("Unable to load text preview.");
          setTextLoading(false);
        });
    }
  }, [kind, url]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${file.originalName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="preview-modal">
        <header>
          <div className="preview-title">
            <strong>{file.originalName}</strong>
            <small>
              {file.mimeType || "Unknown type"} - {formatBytes(file.size)}
            </small>
          </div>
          <div className="row-actions">
            <a
              className="icon-button"
              href={`/api/v1/downloads/files/${file.id}`}
              title="Download"
              aria-label={`Download ${file.originalName}`}
            >
              <Download size={18} />
            </a>
            <button className="icon-button" onClick={onClose} title="Close">
              <X size={18} />
            </button>
          </div>
        </header>
        <div className="preview-body">
          {kind === "image" && !imageFailed ? (
            <img
              src={url}
              alt={file.originalName}
              onError={() => setImageFailed(true)}
            />
          ) : null}
          {kind === "video" ? <video src={url} controls autoPlay /> : null}
          {kind === "audio" ? <audio src={url} controls autoPlay /> : null}
          {kind === "pdf" ? (
            <iframe
              src={url}
              title={file.originalName}
              className="pdf-iframe"
            />
          ) : null}
          {kind === "text" ? (
            textLoading ? (
              <div className="preview-loading">Loading preview...</div>
            ) : (
              <pre className="code-preview">
                <code>{textContent}</code>
              </pre>
            )
          ) : null}
          {showFallback ? (
            <div className="preview-fallback">
              <File size={44} />
              <strong>{file.originalName}</strong>
              <span>
                {imageFailed
                  ? "Preview unavailable"
                  : file.mimeType || "Preview unavailable"}
              </span>
              <a
                className="primary-button"
                href={`/api/v1/downloads/files/${file.id}`}
              >
                <Download size={18} />
                <span>Download</span>
              </a>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
