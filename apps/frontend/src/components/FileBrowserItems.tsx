import type { ReactElement } from "react";
import { Download, Folder, Image as ImageIcon, Pencil, Trash2, Upload } from "lucide-react";
import type { FileItem, FolderItem } from "../api";
import { formatBytes, resultLocation } from "../fileUtils";
import { FileTypeIcon } from "./FileTypeIcon";
import { GalleryCard } from "./GalleryCard";
import type { LayoutMode } from "./FilesFilterBar";
import { EmptyState } from "./ui/EmptyState";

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
  onUploadFiles,
  onCreateFolder,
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
  onUploadFiles?: () => void;
  onCreateFolder?: () => void;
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
                <Pencil size={17} />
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
        galleryOnly ? (
          <EmptyState
            icon={<ImageIcon size={32} />}
            title="Your photo library is empty"
            description="Upload photos and 4K videos from your device to start building your private, uncompressed media library."
            action={
              onUploadFiles
                ? {
                    label: "Upload Photos",
                    onClick: onUploadFiles,
                    icon: <Upload size={16} />,
                  }
                : undefined
            }
          />
        ) : (
          <EmptyState
            icon={<Folder size={32} />}
            title={isGlobalSearch ? "No matching files found" : "This folder is empty"}
            description={
              isGlobalSearch
                ? "Try searching with a different file name, extension, or check spelling."
                : "Drag and drop files here, or use the buttons below to add files to this vault folder."
            }
            action={
              !isGlobalSearch && onUploadFiles
                ? {
                    label: "Upload Files",
                    onClick: onUploadFiles,
                    icon: <Upload size={16} />,
                  }
                : undefined
            }
            secondaryAction={
              !isGlobalSearch && onCreateFolder
                ? {
                    label: "New Folder",
                    onClick: onCreateFolder,
                  }
                : undefined
            }
          />
        )
      ) : null}
    </div>
  );
}
