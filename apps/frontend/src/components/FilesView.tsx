import { useCallback, useEffect, useRef, useState } from "react";
import type { DragEvent, ReactElement } from "react";
import {
  api,
  type Breadcrumb,
  type DirectoryContents,
  type FileItem,
  type FolderItem,
  type UploadProgress,
} from "../api";
import {
  folderUploadError,
  isGalleryFile,
  largeFolderUploadConfirmationMessage,
  matchesCategory,
  needsLargeFolderUploadConfirmation,
  readError,
  type FileCategory,
  type UploadEntry,
  uploadName,
  upsertProgress,
} from "../fileUtils";
import {
  collectDroppedFolderTransfer,
  copyReadableFile,
} from "../folderDropUtils";
import { Download, Trash2 } from "lucide-react";
import { ConfirmDialog, type ConfirmAction } from "./ConfirmDialog";
import { FileBrowserItems } from "./FileBrowserItems";
import {
  FilesFilterBar,
  type LayoutMode,
  type SearchScope,
} from "./FilesFilterBar";
import { FilesToolbar } from "./FilesToolbar";
import { PreviewDialog } from "./PreviewDialog";
import { UploadTray } from "./UploadTray";
import { FileSkeletonRows, GallerySkeletonGrid } from "./ui/Skeleton";

export function FilesView({
  galleryOnly,
}: {
  galleryOnly: boolean;
}): ReactElement {
  const [contents, setContents] = useState<DirectoryContents>({
    folders: [],
    files: [],
  });
  const [breadcrumbs, setBreadcrumbs] = useState<Breadcrumb[]>([
    { id: null, name: "Files" },
  ]);
  const [query, setQuery] = useState("");
  const [searchScope, setSearchScope] = useState<SearchScope>("current");
  const [layout, setLayout] = useState<LayoutMode>(
    galleryOnly ? "grid" : "list",
  );
  const [sortBy, setSortBy] = useState("name");
  const [category, setCategory] = useState<FileCategory>("all");
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(
    new Set(),
  );
  const [selectedFolderIds, setSelectedFolderIds] = useState<Set<string>>(
    new Set(),
  );
  const [preview, setPreview] = useState<FileItem | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(
    null,
  );
  const [uploads, setUploads] = useState<UploadProgress[]>([]);
  const [loading, setLoading] = useState(true);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const cameraInput = useRef<HTMLInputElement | null>(null);
  const folderInput = useRef<HTMLInputElement | null>(null);
  const currentUploadAbort = useRef<(() => void) | null>(null);
  const currentParentId = breadcrumbs.at(-1)?.id ?? null;
  const trimmedQuery = query.trim();
  const isGlobalSearch = searchScope === "all" && trimmedQuery.length > 0;

  const toggleSelectFile = (id: string): void => {
    setSelectedFileIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectFolder = (id: string): void => {
    setSelectedFolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const clearSelection = (): void => {
    setSelectedFileIds(new Set());
    setSelectedFolderIds(new Set());
  };

  const selectAll = (): void => {
    const currentFiles = contents.files.filter((file) =>
      matchesCategory(file, category),
    );
    setSelectedFileIds(new Set(currentFiles.map((f) => f.id)));
    if (!galleryOnly) {
      setSelectedFolderIds(new Set(contents.folders.map((f) => f.id)));
    }
  };

  const totalSelected = selectedFileIds.size + selectedFolderIds.size;

  const downloadSelectedZip = async (): Promise<void> => {
    setError(null);
    setMessage("Preparing ZIP archive...");
    try {
      const response = await fetch("/api/v1/downloads/zip", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": api.getCsrfToken() ?? "",
        },
        body: JSON.stringify({
          fileIds: Array.from(selectedFileIds),
          folderIds: Array.from(selectedFolderIds),
        }),
        credentials: "include",
      });

      if (!response.ok) {
        // Try to extract the structured error message from the response body.
        let errorMessage = "Failed to create ZIP download.";
        try {
          const errorJson = await response.json() as { error?: { message?: string } };
          if (errorJson?.error?.message) {
            errorMessage = errorJson.error.message;
          }
        } catch {
          // ignore parse failure, keep generic message
        }
        throw new Error(errorMessage);
      }

      const blob = await response.blob();

      // Use the filename from the server's Content-Disposition header so the
      // downloaded ZIP keeps the meaningful name the server assigned, not a
      // generic generated one.
      let filename = `homevault-download.zip`;
      const disposition = response.headers.get("Content-Disposition");
      if (disposition) {
        const match = disposition.match(
          /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/,
        );
        if (match?.[1]) {
          filename = match[1].replace(/['"]/g, "");
        }
      }

      const downloadUrl = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = downloadUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(downloadUrl);
      setMessage("ZIP download started.");
    } catch (err: unknown) {
      setError(readError(err));
    }
  };

  const bulkDeleteSelected = (): void => {
    setConfirmAction({
      title: "Move to recycle bin",
      message: `Move ${totalSelected} selected item${totalSelected === 1 ? "" : "s"} to recycle bin?`,
      confirmLabel: "Move selected to recycle",
      tone: "danger",
      onConfirm: async () => {
        setError(null);
        setMessage(null);
        try {
          await Promise.all([
            ...Array.from(selectedFileIds).map((id) =>
              api.delete(`/api/v1/files/${id}`),
            ),
            ...Array.from(selectedFolderIds).map((id) =>
              api.delete(`/api/v1/folders/${id}`),
            ),
          ]);
          clearSelection();
          await refresh();
          setMessage(`Moved ${totalSelected} items to recycle bin.`);
        } catch (err: unknown) {
          setError(readError(err));
        }
      },
    });
  };

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      if (searchScope === "all" && trimmedQuery.length > 0) {
        const params = new URLSearchParams({ q: trimmedQuery });
        params.set("collection", galleryOnly ? "gallery" : "files");
        const data = await api.get<DirectoryContents>(
          `/api/v1/search?${params.toString()}`,
        );
        setContents(data);
        return;
      }

      const params = new URLSearchParams({ sortBy, direction: "asc" });
      params.set("collection", galleryOnly ? "gallery" : "files");
      if (currentParentId) params.set("parentId", currentParentId);
      if (trimmedQuery) params.set("search", trimmedQuery);
      const data = await api.get<DirectoryContents>(
        `/api/v1/files?${params.toString()}`,
      );
      setContents(data);
      if (data.breadcrumbs) setBreadcrumbs(data.breadcrumbs);
    } finally {
      setLoading(false);
    }
  }, [currentParentId, galleryOnly, searchScope, sortBy, trimmedQuery]);

  useEffect(() => {
    refresh().catch((err: unknown) => setError(readError(err)));
  }, [refresh]);

  useEffect(() => {
    folderInput.current?.setAttribute("webkitdirectory", "");
    folderInput.current?.setAttribute("directory", "");
  }, []);

  // Auto-dismiss the upload tray 2.5 s after all items reach a terminal state.
  useEffect(() => {
    if (uploads.length === 0 || uploads.some((u) => u.status === "uploading")) {
      return;
    }
    const id = setTimeout(() => setUploads([]), 2500);
    return () => clearTimeout(id);
  }, [uploads]);

  const openFolder = (folder: FolderItem): void => {
    setQuery("");
    setSearchScope("current");
    setBreadcrumbs((items) => [...items, { id: folder.id, name: folder.name }]);
  };

  const createFolder = async (): Promise<void> => {
    const name = window.prompt("Folder name");
    if (!name) return;
    setError(null);
    setMessage(null);
    await api.post("/api/v1/folders", { name, parentId: currentParentId });
    await refresh();
  };

  const uploadFiles = async (
    selectedFiles: FileList | File[] | null,
  ): Promise<void> => {
    const fileArray = Array.from(selectedFiles ?? []);

    if (fileArray.length === 0) return;

    setError(null);
    setMessage(null);
    setUploads(
      fileArray.map((file) => ({
        filename: uploadName(file),
        loaded: 0,
        total: file.size,
        status: "uploading",
      })),
    );

    const BATCH_SIZE = 5;
    const batches: File[][] = [];
    for (let i = 0; i < fileArray.length; i += BATCH_SIZE) {
      batches.push(fileArray.slice(i, i + BATCH_SIZE));
    }

    try {
      for (const batch of batches) {
        const task = await api.upload(
          batch,
          currentParentId,
          "keep",
          galleryOnly ? "gallery" : "files",
          (progress) => {
            setUploads((items) => upsertProgress(items, progress));
          },
        );
        currentUploadAbort.current = task.abort;
        await task.promise;
        const batchNames = new Set(batch.map(uploadName));
        setUploads((items) =>
          items.map((item) =>
            batchNames.has(item.filename) ? { ...item, status: "done" } : item,
          ),
        );
      }
      await refresh();
      setMessage(
        `Successfully uploaded ${fileArray.length} file${fileArray.length === 1 ? "" : "s"}.`,
      );
    } catch (err) {
      const message = readError(err);
      const cancelled = message.toLowerCase().includes("cancel");
      setUploads((items) =>
        items.map((item) => ({
          ...item,
          status: cancelled ? "cancelled" : "failed",
        })),
      );
      if (!cancelled) {
        setError(message);
      }
    } finally {
      currentUploadAbort.current = null;
      if (fileInput.current) fileInput.current.value = "";
      if (cameraInput.current) cameraInput.current.value = "";
      if (folderInput.current) folderInput.current.value = "";
    }
  };

  const uploadFolder = async (
    selectedFiles: FileList | null,
  ): Promise<void> => {
    if (!selectedFiles || selectedFiles.length === 0) {
      setError(
        "No readable files were found. Browser folder selection cannot expose empty folders; use New folder or drag the folder onto this page.",
      );
      return;
    }
    await uploadFolderEntries(
      Array.from(selectedFiles).map((file) => ({
        file,
        path: uploadName(file),
      })),
    );
  };

  const uploadFolderEntries = async (entries: UploadEntry[]): Promise<void> => {
    if (entries.length === 0) return;
    if (!confirmLargeFolderUpload(entries)) {
      if (folderInput.current) folderInput.current.value = "";
      return;
    }

    setError(null);
    setMessage(null);
    setUploads(
      entries.map((entry) => ({
        filename: entry.path,
        loaded: 0,
        total: entry.file.size,
        status: "uploading",
      })),
    );

    let uploadedCount = 0;
    let failedCount = 0;
    for (const entry of entries) {
      try {
        const readableFile = await copyReadableFile(entry.file);
        const task = await api.upload(
          [readableFile],
          currentParentId,
          "keep",
          "files",
          (progress) => {
            setUploads((items) => upsertProgress(items, progress));
          },
          [entry.path],
        );
        currentUploadAbort.current = task.abort;
        await task.promise;
        setUploads((items) =>
          items.map((item) =>
            item.filename === entry.path && item.status === "uploading"
              ? { ...item, status: "done" }
              : item,
          ),
        );
        uploadedCount += 1;
      } catch (err) {
        const message = readError(err);
        const cancelled = message.toLowerCase().includes("cancel");
        const failedMessage = cancelled
          ? "Upload cancelled."
          : folderUploadError(entry.path, message);
        setUploads((items) =>
          items.map((item) =>
            item.filename === entry.path && item.status === "uploading"
              ? {
                  ...item,
                  status: cancelled ? "cancelled" : "failed",
                  message: failedMessage,
                }
              : item,
          ),
        );
        if (!cancelled) {
          failedCount += 1;
          setError(failedMessage);
        }
      }
    }
    currentUploadAbort.current = null;
    if (folderInput.current) folderInput.current.value = "";
    await refresh();
    if (failedCount > 0) {
      setError(
        uploadedCount > 0
          ? `Uploaded ${uploadedCount} item${uploadedCount === 1 ? "" : "s"}. ${failedCount} item${failedCount === 1 ? "" : "s"} could not be read.`
          : "Folder upload failed because the browser could not read the selected files.",
      );
    }
  };

  const ensureDroppedEmptyFolders = async (
    folderPaths: string[],
  ): Promise<number> => {
    const normalizedPaths = uniqueSortedFolderPaths(folderPaths);
    if (normalizedPaths.length === 0) return 0;

    const folderCache = new Map<string, FolderItem[]>();
    let createdCount = 0;

    const loadFolders = async (
      parentId: string | null,
    ): Promise<FolderItem[]> => {
      const key = folderParentCacheKey(parentId);
      const cached = folderCache.get(key);
      if (cached) return cached;

      const params = new URLSearchParams({
        collection: galleryOnly ? "gallery" : "files",
      });
      if (parentId) params.set("parentId", parentId);
      const data = await api.get<DirectoryContents>(
        `/api/v1/files?${params.toString()}`,
      );
      folderCache.set(key, data.folders);
      return data.folders;
    };

    const ensureChildFolder = async (
      parentId: string | null,
      name: string,
    ): Promise<string> => {
      const key = folderParentCacheKey(parentId);
      let folders = await loadFolders(parentId);
      const existing = folders.find((folder) =>
        folderNameMatches(folder, name),
      );
      if (existing) return existing.id;

      try {
        const created = await api.post<{ folder: FolderItem }>(
          "/api/v1/folders",
          { name, parentId },
        );
        folderCache.set(key, [...folders, created.folder]);
        createdCount += 1;
        return created.folder.id;
      } catch (errorDuringCreate) {
        folderCache.delete(key);
        folders = await loadFolders(parentId);
        const racedFolder = folders.find((folder) =>
          folderNameMatches(folder, name),
        );
        if (racedFolder) return racedFolder.id;
        throw errorDuringCreate;
      }
    };

    for (const path of normalizedPaths) {
      let parentId = currentParentId;
      for (const name of folderPathParts(path)) {
        parentId = await ensureChildFolder(parentId, name);
      }
    }

    return createdCount;
  };

  const cancelUpload = (): void => {
    currentUploadAbort.current?.();
    setUploads((items) =>
      items.map((item) =>
        item.status === "uploading" ? { ...item, status: "cancelled" } : item,
      ),
    );
  };

  const handleDragOver = (event: DragEvent<HTMLElement>): void => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setDragActive(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLElement>): void => {
    const relatedTarget = event.relatedTarget;

    if (
      !(relatedTarget instanceof Node) ||
      !event.currentTarget.contains(relatedTarget)
    ) {
      setDragActive(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLElement>): void => {
    event.preventDefault();
    setDragActive(false);
    const items = Array.from(event.dataTransfer.items);
    const files = Array.from(event.dataTransfer.files);
    if (!galleryOnly) {
      void uploadDroppedEntries(items, files);
      return;
    }
    void uploadFiles(files);
  };

  const uploadDroppedEntries = async (
    items: DataTransferItem[],
    files: File[],
  ): Promise<void> => {
    setError(null);
    setMessage(null);
    const transfer = await collectDroppedFolderTransfer(items);
    if (transfer.entries.length > 0 || transfer.emptyFolderPaths.length > 0) {
      let createdFolders = 0;
      try {
        createdFolders = await ensureDroppedEmptyFolders(
          transfer.emptyFolderPaths,
        );
      } catch (err) {
        await refresh();
        setError(readError(err));
        return;
      }

      if (transfer.entries.length > 0) {
        await uploadFolderEntries(transfer.entries);
        if (createdFolders > 0) {
          setMessage(emptyFolderCreationMessage(createdFolders));
        }
        return;
      }

      await refresh();
      setMessage(emptyFolderCreationMessage(createdFolders));
      return;
    }
    await uploadFiles(files);
  };

  const removeFile = (file: FileItem): void => {
    setConfirmAction({
      title: "Move to recycle bin",
      message: file.originalName,
      confirmLabel: "Move to recycle",
      tone: "danger",
      onConfirm: async () => {
        await api.delete(`/api/v1/files/${file.id}`);
        await refresh();
      },
    });
  };

  const renameFile = async (file: FileItem): Promise<void> => {
    const name = window.prompt("Name", file.originalName);
    if (!name) return;
    await api.patch(`/api/v1/files/${file.id}`, { name });
    await refresh();
  };

  const viewLabel = galleryOnly ? "Gallery" : "Files";
  const visibleBreadcrumbs = breadcrumbs.map((crumb, index) =>
    index === 0 ? { ...crumb, name: viewLabel } : crumb,
  );
  const files = galleryOnly
    ? contents.files.filter(isGalleryFile)
    : contents.files;

  return (
    <section
      className={dragActive ? "surface drop-active" : "surface"}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <FilesToolbar
        breadcrumbs={breadcrumbs}
        visibleBreadcrumbs={visibleBreadcrumbs}
        galleryOnly={galleryOnly}
        fileInputRef={fileInput}
        folderInputRef={folderInput}
        cameraInputRef={cameraInput}
        onBack={() => setBreadcrumbs((items) => items.slice(0, -1))}
        onBreadcrumb={(index) =>
          setBreadcrumbs((items) => items.slice(0, index + 1))
        }
        onRefresh={() => void refresh()}
        onCreateFolder={() => void createFolder()}
        onFilesSelected={(files) => void uploadFiles(files)}
        onFolderSelected={(files) => void uploadFolder(files)}
        onCameraSelected={(files) => void uploadFiles(files)}
      />

      <FilesFilterBar
        query={query}
        searchScope={searchScope}
        sortBy={sortBy}
        layout={layout}
        category={category}
        galleryOnly={galleryOnly}
        onQueryChange={setQuery}
        onSearchScopeChange={setSearchScope}
        onSortByChange={setSortBy}
        onLayoutChange={setLayout}
        onCategoryChange={setCategory}
      />

      {totalSelected > 0 ? (
        <div className="bulk-actions-bar">
          <div className="bulk-info">
            <span>
              {totalSelected} item{totalSelected === 1 ? "" : "s"} selected
            </span>
            <button className="text-button" onClick={selectAll} type="button">
              Select All
            </button>
            <button
              className="text-button"
              onClick={clearSelection}
              type="button"
            >
              Clear
            </button>
          </div>
          <div className="bulk-buttons">
            <button
              className="secondary-button"
              onClick={() => void downloadSelectedZip()}
              type="button"
            >
              <Download size={16} />
              <span>Download ZIP</span>
            </button>
            <button
              className="danger-button"
              onClick={bulkDeleteSelected}
              type="button"
            >
              <Trash2 size={16} />
              <span>Delete Selected</span>
            </button>
          </div>
        </div>
      ) : null}

      <UploadTray uploads={uploads} onCancel={cancelUpload} />

      {error ? <p className="form-error">{error}</p> : null}
      {message ? <p className="notice success">{message}</p> : null}
      {loading && contents.folders.length === 0 && files.length === 0 ? (
        galleryOnly || layout === "grid" ? (
          <GallerySkeletonGrid count={8} />
        ) : (
          <FileSkeletonRows count={6} />
        )
      ) : (
        <FileBrowserItems
          galleryOnly={galleryOnly}
          layout={layout}
          folders={contents.folders}
          files={files.filter((file) => matchesCategory(file, category))}
          isGlobalSearch={isGlobalSearch}
          selectedFileIds={selectedFileIds}
          selectedFolderIds={selectedFolderIds}
          onOpenFolder={openFolder}
          onPreviewFile={setPreview}
          onDeleteFile={removeFile}
          onRenameFile={(file) => void renameFile(file)}
          onToggleSelectFile={toggleSelectFile}
          onToggleSelectFolder={toggleSelectFolder}
          onUploadFiles={() => fileInput.current?.click()}
          onCreateFolder={() => void createFolder()}
        />
      )}

      {preview ? (
        <PreviewDialog
          file={preview}
          files={files.filter((file) => matchesCategory(file, category))}
          onNavigate={setPreview}
          onDelete={removeFile}
          onClose={() => setPreview(null)}
        />
      ) : null}
      {confirmAction ? (
        <ConfirmDialog
          action={confirmAction}
          onClose={() => setConfirmAction(null)}
        />
      ) : null}
    </section>
  );
}

function confirmLargeFolderUpload(entries: UploadEntry[]): boolean {
  if (!needsLargeFolderUploadConfirmation(entries)) {
    return true;
  }

  return window.confirm(largeFolderUploadConfirmationMessage(entries));
}

function uniqueSortedFolderPaths(paths: string[]): string[] {
  return Array.from(new Set(paths))
    .filter((path) => folderPathParts(path).length > 0)
    .sort((left, right) => {
      const depth =
        folderPathParts(left).length - folderPathParts(right).length;
      return depth === 0 ? left.localeCompare(right) : depth;
    });
}

function folderPathParts(path: string): string[] {
  return path.split(/[\\/]+/u).filter(Boolean);
}

function folderParentCacheKey(parentId: string | null): string {
  return parentId ?? "root";
}

function folderNameMatches(folder: Pick<FolderItem, "name">, name: string) {
  return folder.name.toLowerCase() === name.toLowerCase();
}

function emptyFolderCreationMessage(count: number): string {
  if (count === 0) {
    return "Dropped empty folders already exist.";
  }

  return `Created ${count} empty folder${count === 1 ? "" : "s"}.`;
}
