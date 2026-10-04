import { useEffect, useState, useRef, useCallback } from "react";
import type { ReactElement } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  File,
  Maximize2,
  Minimize2,
  RotateCw,
  Star,
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Check,
  Trash2,
} from "lucide-react";
import type { FileItem } from "../api";
import { formatBytes, formatDateTime, previewKind } from "../fileUtils";

export function PreviewDialog({
  file,
  files = [],
  onClose,
  onNavigate,
  onToggleFavorite,
  onDelete,
}: {
  file: FileItem;
  files?: FileItem[];
  onClose: () => void;
  onNavigate?: (file: FileItem) => void;
  onToggleFavorite?: (fileId: string) => Promise<void>;
  onDelete?: (file: FileItem) => void | Promise<void>;
}): ReactElement {
  const url = `/api/v1/previews/files/${file.id}`;
  const kind = previewKind(file);
  const [imageFailed, setImageFailed] = useState(false);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [textLoading, setTextLoading] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isFavorited, setIsFavorited] = useState(file.isFavorite);
  const modalRef = useRef<HTMLDivElement>(null);

  const currentIndex = files.findIndex((f) => f.id === file.id);
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < files.length - 1;

  const handlePrev = useCallback(() => {
    if (hasPrev && onNavigate) {
      setZoom(1);
      setRotation(0);
      onNavigate(files[currentIndex - 1]!);
    }
  }, [hasPrev, onNavigate, files, currentIndex]);

  const handleNext = useCallback(() => {
    if (hasNext && onNavigate) {
      setZoom(1);
      setRotation(0);
      onNavigate(files[currentIndex + 1]!);
    }
  }, [hasNext, onNavigate, files, currentIndex]);

  useEffect(() => {
    setImageFailed(false);
    setTextContent(null);
    setZoom(1);
    setRotation(0);
    setIsFavorited(file.isFavorite);

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        onClose();
      } else if (event.key === "ArrowLeft") {
        handlePrev();
      } else if (event.key === "ArrowRight") {
        handleNext();
      } else if (event.key === "+" || event.key === "=") {
        setZoom((z) => Math.min(z + 0.25, 4));
      } else if (event.key === "-") {
        setZoom((z) => Math.max(z - 0.25, 0.5));
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [file.id, file.isFavorite, onClose, handlePrev, handleNext]);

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

  const toggleFullscreen = async (): Promise<void> => {
    if (!modalRef.current) return;
    if (!document.fullscreenElement) {
      await modalRef.current.requestFullscreen().catch(() => undefined);
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen().catch(() => undefined);
      setIsFullscreen(false);
    }
  };

  const handleCopyLink = async (): Promise<void> => {
    const fullUrl = `${window.location.origin}/api/v1/downloads/files/${file.id}`;
    await navigator.clipboard.writeText(fullUrl).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleFavoriteClick = async (): Promise<void> => {
    if (onToggleFavorite) {
      await onToggleFavorite(file.id);
      setIsFavorited(!isFavorited);
    }
  };

  const showFallback = kind === "none" || (kind === "image" && imageFailed);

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
      <div className={`preview-modal ${isFullscreen ? "fullscreen" : ""}`} ref={modalRef}>
        <header>
          <div className="preview-title">
            <strong>{file.originalName}</strong>
            <small>
              {file.mimeType || "Unknown type"} • {formatBytes(file.size)} • {formatDateTime(file.createdAt)}
              {files.length > 1 ? ` • (${currentIndex + 1} of ${files.length})` : ""}
            </small>
          </div>
          <div className="row-actions">
            {kind === "image" && !imageFailed ? (
              <div className="image-toolbar-actions">
                <button
                  className="icon-button"
                  onClick={() => setZoom((z) => Math.min(z + 0.25, 4))}
                  title="Zoom In (+)"
                  aria-label="Zoom in"
                >
                  <ZoomIn size={18} />
                </button>
                <button
                  className="icon-button"
                  onClick={() => setZoom((z) => Math.max(z - 0.25, 0.5))}
                  title="Zoom Out (-)"
                  aria-label="Zoom out"
                >
                  <ZoomOut size={18} />
                </button>
                <button
                  className="icon-button"
                  onClick={() => {
                    setZoom(1);
                    setRotation(0);
                  }}
                  title="Reset Zoom"
                  aria-label="Reset zoom"
                >
                  <RotateCcw size={18} />
                </button>
                <button
                  className="icon-button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  title="Rotate 90°"
                  aria-label="Rotate image"
                >
                  <RotateCw size={18} />
                </button>
              </div>
            ) : null}

            <button
              className="icon-button"
              onClick={() => void handleCopyLink()}
              title={copied ? "Copied!" : "Copy download link"}
              aria-label="Copy file link"
            >
              {copied ? <Check size={18} color="var(--accent)" /> : <Copy size={18} />}
            </button>

            {onToggleFavorite ? (
              <button
                className={`icon-button ${isFavorited ? "active-favorite" : ""}`}
                onClick={() => void handleFavoriteClick()}
                title={isFavorited ? "Remove from Favorites" : "Add to Favorites"}
                aria-label="Toggle favorite"
              >
                <Star size={18} fill={isFavorited ? "currentColor" : "none"} />
              </button>
            ) : null}

            <button
              className="icon-button"
              onClick={() => void toggleFullscreen()}
              title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
              aria-label="Toggle fullscreen"
            >
              {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>

            {onDelete ? (
              <button
                className="icon-button"
                onClick={() => {
                  void onDelete(file);
                  onClose();
                }}
                title="Delete to Recycle Bin"
                aria-label="Delete file"
              >
                <Trash2 size={18} />
              </button>
            ) : null}

            <a
              className="icon-button"
              href={`/api/v1/downloads/files/${file.id}`}
              title="Download"
              aria-label={`Download ${file.originalName}`}
            >
              <Download size={18} />
            </a>

            <button className="icon-button" onClick={onClose} title="Close (Esc)" aria-label="Close preview">
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="preview-body">
          {hasPrev ? (
            <button
              className="preview-nav-btn prev"
              onClick={handlePrev}
              title="Previous file (Left arrow)"
              aria-label="Previous file"
            >
              <ChevronLeft size={28} />
            </button>
          ) : null}

          <div className="preview-canvas">
            {kind === "image" && !imageFailed ? (
              <img
                src={url}
                alt={file.originalName}
                className="preview-image"
                style={{
                  transform: `scale(${zoom}) rotate(${rotation}deg)`,
                  transition: "transform 180ms cubic-bezier(0.23, 1, 0.32, 1)",
                }}
                onError={() => setImageFailed(true)}
              />
            ) : null}

            {kind === "video" ? (
              <video
                src={url}
                className="preview-video"
                controls
                autoPlay
                playsInline
                preload="metadata"
              >
                <source src={url} type={file.mimeType || "video/mp4"} />
                <source src={url} type="video/mp4" />
                <source src={url} type="video/quicktime" />
                Your browser does not support playing this video format directly.
              </video>
            ) : null}
            {kind === "audio" ? <audio src={url} className="preview-audio" controls autoPlay /> : null}
            {kind === "pdf" ? (
              <iframe
                src={`${url}#view=FitH`}
                title={file.originalName}
                className="pdf-iframe"
                allow="fullscreen"
              />
            ) : null}
            {kind === "text" ? (
              textLoading ? (
                <div className="preview-loading">Loading preview…</div>
              ) : (
                <pre className="code-preview">
                  <code>{textContent}</code>
                </pre>
              )
            ) : null}
            {showFallback ? (
              <div className="preview-fallback">
                <File size={48} />
                <strong>{file.originalName}</strong>
                <span>
                  {imageFailed
                    ? "High-res preview unavailable"
                    : file.mimeType || "Preview unavailable"}
                </span>
                <a
                  className="primary-button"
                  href={`/api/v1/downloads/files/${file.id}`}
                >
                  <Download size={18} />
                  <span>Download file</span>
                </a>
              </div>
            ) : null}
          </div>

          {hasNext ? (
            <button
              className="preview-nav-btn next"
              onClick={handleNext}
              title="Next file (Right arrow)"
              aria-label="Next file"
            >
              <ChevronRight size={28} />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
