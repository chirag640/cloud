import { useState } from "react";
import type { ReactElement } from "react";
import { Download, Pencil, Play, Trash2 } from "lucide-react";
import type { FileItem } from "../api";
import { formatBytes, previewKind } from "../fileUtils";
import { FileTypeIcon } from "./FileTypeIcon";

export function GalleryCard({
  file,
  selected = false,
  onPreview,
  onDelete,
  onDownload,
  onRename,
  onToggleSelect,
}: {
  file: FileItem;
  selected?: boolean;
  onPreview: () => void;
  onDelete: () => void;
  onDownload: string;
  onRename?: () => void;
  onToggleSelect?: () => void;
}): ReactElement {
  const hasThumbnail = file.preview.thumbnail;
  const kind = previewKind(file);
  const [imageFailed, setImageFailed] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);

  const imageSrc = hasThumbnail
    ? `/api/v1/thumbnails/files/${file.id}`
    : kind === "image" || kind === "video"
      ? `/api/v1/previews/files/${file.id}`
      : null;

  const rawExt =
    file.extension?.replace(".", "") ||
    file.originalName.split(".").pop() ||
    "file";
  const extBadge = rawExt.toUpperCase().slice(0, 5);

  return (
    <div className={`gallery-card ${selected ? "selected" : ""}`} tabIndex={0}>
      {onToggleSelect ? (
        <input
          type="checkbox"
          className="card-checkbox"
          checked={selected}
          onChange={(e) => {
            e.stopPropagation();
            onToggleSelect();
          }}
          aria-label={`Select ${file.originalName}`}
        />
      ) : null}
      <button
        className="gallery-thumb"
        onClick={onPreview}
        title={file.originalName}
        aria-label={`Preview ${file.originalName}`}
      >
        {imageSrc && !imageFailed ? (
          <div className="gallery-thumb-wrapper">
            {!imageLoaded ? <div className="gallery-shimmer-skeleton" /> : null}
            <img
              src={imageSrc}
              alt={file.originalName}
              loading="lazy"
              decoding="async"
              className={imageLoaded ? "loaded" : "loading"}
              onLoad={() => setImageLoaded(true)}
              onError={() => setImageFailed(true)}
            />
            {kind === "video" ? (
              <div className="video-play-badge" aria-label="Video">
                <Play size={12} fill="currentColor" />
              </div>
            ) : null}
          </div>
        ) : (
          <div className="gallery-placeholder">
            <FileTypeIcon file={file} size={36} />
            <span className="ext-badge">{extBadge}</span>
          </div>
        )}
      </button>
      <div className="gallery-caption">
        <div className="gallery-info" onClick={onPreview}>
          <span className="gallery-name" title={file.originalName}>
            {file.originalName}
          </span>
          <small className="gallery-meta">{formatBytes(file.size)}</small>
        </div>
        <div className="gallery-actions">
          <a
            className="icon-button"
            href={onDownload}
            title="Download"
            aria-label={`Download ${file.originalName}`}
            onClick={(e) => e.stopPropagation()}
          >
            <Download size={15} />
          </a>
          {onRename ? (
            <button
              className="icon-button"
              onClick={(e) => {
                e.stopPropagation();
                onRename();
              }}
              title="Rename file"
              aria-label={`Rename ${file.originalName}`}
            >
              <Pencil size={15} />
            </button>
          ) : null}
          <button
            className="icon-button danger"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            title="Delete"
            aria-label={`Delete ${file.originalName}`}
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
