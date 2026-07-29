import type { ReactElement } from "react";
import { Download, Folder, MoreVertical, Trash2 } from "lucide-react";
import type { FileItem, FolderItem } from "../api";
import { formatBytes, resultLocation } from "../fileUtils";
import { FileTypeIcon } from "./FileTypeIcon";
import { GalleryCard } from "./GalleryCard";
import type { LayoutMode } from "./FilesFilterBar";

export function FileBrowserItems({
  galleryOnly,
  layout,
  folders,
  files,
  isGlobalSearch,
  selectedFileIds,
  selectedFolderIds,
  onOpenFolder,
  onPreviewFile,
  onDeleteFile,
  onRenameFile,
  onToggleSelectFile,
  onToggleSelectFolder,
}: {
  galleryOnly: boolean;
  layout: LayoutMode;
  folders: FolderItem[];
  files: FileItem[];
  isGlobalSearch: boolean;
  selectedFileIds?: Set<string>;
  selectedFolderIds?: Set<string>;
  onOpenFolder: (folder: FolderItem) => void;
  onPreviewFile: (file: FileItem) => void;
  onDeleteFile: (file: FileItem) => void;
  onRenameFile: (file: FileItem) => void;
  onToggleSelectFile?: (id: string) => void;
  onToggleSelectFolder?: (id: string) => void;
}): ReactElement {
  const empty = files.length === 0 && (galleryOnly || folders.length === 0);

  return (
    <div
      className={
        galleryOnly
          ? "gallery-grid"
          : layout === "grid"
            ? "item-grid"
            : "item-list"
      }
    >
      {!galleryOnly
        ? folders.map((folder) => (
            <div
              className={`file-row folder-row ${selectedFolderIds?.has(folder.id) ? "selected" : ""}`}
              key={folder.id}
            >
              {onToggleSelectFolder ? (
                <input
                  type="checkbox"
                  className="row-checkbox"
                  checked={selectedFolderIds?.has(folder.id) ?? false}
                  onChange={() => onToggleSelectFolder(folder.id)}
                  aria-label={`Select folder ${folder.name}`}
                />
              ) : null}
              <button
                className="file-main"
                onClick={() => onOpenFolder(folder)}
              >
                <Folder size={22} />
                <span>{folder.name}</span>
                <small>
                  {isGlobalSearch
                    ? folder.logicalPath
                    : formatBytes(folder.size)}
                </small>
              </button>
            </div>
          ))
        : null}
      {files.map((file) =>
        galleryOnly || layout === "grid" ? (
          <GalleryCard
            key={file.id}
            file={file}
            selected={selectedFileIds?.has(file.id) ?? false}
            onPreview={() => onPreviewFile(file)}
            onDelete={() => onDeleteFile(file)}
            onDownload={`/api/v1/downloads/files/${file.id}`}
            onRename={() => onRenameFile(file)}
            {...(onToggleSelectFile
              ? { onToggleSelect: () => onToggleSelectFile(file.id) }
              : {})}
          />
        ) : (
          <div
            className={`file-row ${selectedFileIds?.has(file.id) ? "selected" : ""}`}
            key={file.id}
          >
            {onToggleSelectFile ? (
              <input
                type="checkbox"
                className="row-checkbox"
                checked={selectedFileIds?.has(file.id) ?? false}
                onChange={() => onToggleSelectFile(file.id)}
                aria-label={`Select ${file.originalName}`}
              />
            ) : null}
            <button
              className="file-main"
              onClick={() => onPreviewFile(file)}
              title="Preview"
              aria-label={`Preview ${file.originalName}`}
            >
              {file.preview.thumbnail ? (
                <img
                  src={`/api/v1/thumbnails/files/${file.id}`}
                  alt=""
                  className="row-thumb"
                  loading="lazy"
                />
              ) : (
                <FileTypeIcon file={file} />
              )}
              <span className="file-name">{file.originalName}</span>
              <small>
                {isGlobalSearch
                  ? resultLocation(file.logicalPath)
                  : formatBytes(file.size)}
              </small>
            </button>
            <div className="row-actions">
              <a
                className="icon-button"
                href={`/api/v1/downloads/files/${file.id}`}
                title="Download"
                aria-label={`Download ${file.originalName}`}
              >
                <Download size={18} />
              </a>
              <button
                className="icon-button"
                onClick={() => void onRenameFile(file)}
                title="Rename"
                aria-label={`Rename ${file.originalName}`}
              >
                <MoreVertical size={18} />
              </button>
              <button
                className="icon-button danger"
                onClick={() => onDeleteFile(file)}
                title="Delete"
                aria-label={`Delete ${file.originalName}`}
              >
                <Trash2 size={18} />
              </button>
            </div>
          </div>
        ),
      )}
      {empty ? (
        <div className="empty-state">
          {galleryOnly ? "No gallery items here" : "No files here"}
        </div>
      ) : null}
    </div>
  );
}
