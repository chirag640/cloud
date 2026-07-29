import type { ReactElement, RefObject } from "react";
import {
  ArrowLeft,
  Camera,
  FolderOpen,
  Plus,
  RefreshCw,
  Upload,
} from "lucide-react";
import type { Breadcrumb } from "../api";

export function FilesToolbar({
  breadcrumbs,
  visibleBreadcrumbs,
  galleryOnly,
  fileInputRef,
  folderInputRef,
  cameraInputRef,
  onBack,
  onBreadcrumb,
  onRefresh,
  onCreateFolder,
  onFilesSelected,
  onFolderSelected,
  onCameraSelected,
}: {
  breadcrumbs: Breadcrumb[];
  visibleBreadcrumbs: Breadcrumb[];
  galleryOnly: boolean;
  fileInputRef: RefObject<HTMLInputElement | null>;
  folderInputRef: RefObject<HTMLInputElement | null>;
  cameraInputRef: RefObject<HTMLInputElement | null>;
  onBack: () => void;
  onBreadcrumb: (index: number) => void;
  onRefresh: () => void;
  onCreateFolder: () => void;
  onFilesSelected: (files: FileList | null) => void;
  onFolderSelected: (files: FileList | null) => void;
  onCameraSelected: (files: FileList | null) => void;
}): ReactElement {
  return (
    <div className="toolbar">
      <div className="breadcrumb">
        {breadcrumbs.length > 1 ? (
          <button className="icon-button" onClick={onBack} title="Back">
            <ArrowLeft size={18} />
          </button>
        ) : null}
        {visibleBreadcrumbs.map((crumb, index) => (
          <button
            key={`${crumb.id ?? "root"}-${index}`}
            onClick={() => onBreadcrumb(index)}
          >
            {crumb.name}
          </button>
        ))}
      </div>
      <div className="toolbar-actions">
        <button className="icon-button" onClick={onRefresh} title="Refresh">
          <RefreshCw size={18} />
        </button>
        {!galleryOnly ? (
          <button
            className="icon-button"
            onClick={onCreateFolder}
            title="New folder"
          >
            <Plus size={18} />
          </button>
        ) : null}
        <button
          className="icon-button"
          onClick={() => fileInputRef.current?.click()}
          title="Upload files"
        >
          <Upload size={18} />
        </button>
        {!galleryOnly ? (
          <button
            className="icon-button"
            onClick={() => {
              if (folderInputRef.current) {
                folderInputRef.current.value = "";
                folderInputRef.current.click();
              }
            }}
            title="Upload folder"
            aria-label="Upload folder"
          >
            <FolderOpen size={18} />
          </button>
        ) : null}
        {galleryOnly ? (
          <button
            className="icon-button"
            onClick={() => cameraInputRef.current?.click()}
            title="Camera upload"
          >
            <Camera size={18} />
          </button>
        ) : null}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={galleryOnly ? "image/*,video/*,.heic,.heif" : undefined}
          onChange={(event) => onFilesSelected(event.target.files)}
          hidden
        />
        <input
          ref={folderInputRef}
          type="file"
          // @ts-expect-error webkitdirectory is not in React's typedefs
          webkitdirectory=""
          multiple
          onChange={(event) => onFolderSelected(event.target.files)}
          hidden
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(event) => onCameraSelected(event.target.files)}
          hidden
        />
      </div>
    </div>
  );
}
