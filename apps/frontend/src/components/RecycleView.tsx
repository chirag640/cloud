import { useCallback, useEffect, useState } from "react";
import type { ReactElement } from "react";
import { File, Folder, RefreshCw, Trash2 } from "lucide-react";
import { api, type DirectoryContents } from "../api";
import { readError } from "../fileUtils";
import { ConfirmDialog, type ConfirmAction } from "./ConfirmDialog";

export function RecycleView(): ReactElement {
  const [contents, setContents] = useState<DirectoryContents>({
    folders: [],
    files: [],
  });
  const [error, setError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(
    null,
  );

  const refresh = useCallback(async () => {
    setContents(await api.get<DirectoryContents>("/api/v1/recycle-bin"));
  }, []);

  useEffect(() => {
    refresh().catch((err: unknown) => setError(readError(err)));
  }, [refresh]);

  const restore = async (
    type: "file" | "folder",
    id: string,
  ): Promise<void> => {
    await api.post(`/api/v1/recycle-bin/${id}/restore`, { type });
    await refresh();
  };

  const purge = (type: "file" | "folder", id: string, name: string): void => {
    setConfirmAction({
      title: "Delete permanently",
      message: name,
      confirmLabel: "Delete forever",
      tone: "danger",
      onConfirm: async () => {
        await api.delete(`/api/v1/recycle-bin/${id}?type=${type}`);
        await refresh();
      },
    });
  };

  const emptyRecycleBin = (): void => {
    setConfirmAction({
      title: "Empty recycle bin",
      message: "All recycled files and folders will be permanently deleted.",
      confirmLabel: "Empty",
      tone: "danger",
      onConfirm: async () => {
        await api.post("/api/v1/recycle-bin/empty");
        await refresh();
      },
    });
  };

  return (
    <section className="surface">
      <div className="toolbar">
        <h2>Recycle</h2>
        <button
          className="icon-button danger"
          onClick={emptyRecycleBin}
          title="Empty"
        >
          <Trash2 size={18} />
        </button>
      </div>
      {error ? <p className="form-error">{error}</p> : null}
      <div className="item-list">
        {contents.folders.map((folder) => (
          <RecycleRow
            key={folder.id}
            icon={<Folder size={22} />}
            name={folder.name}
            onRestore={() => void restore("folder", folder.id)}
            onPurge={() => purge("folder", folder.id, folder.name)}
          />
        ))}
        {contents.files.map((file) => (
          <RecycleRow
            key={file.id}
            icon={<File size={22} />}
            name={file.originalName}
            onRestore={() => void restore("file", file.id)}
            onPurge={() => purge("file", file.id, file.originalName)}
          />
        ))}
      </div>
      {confirmAction ? (
        <ConfirmDialog
          action={confirmAction}
          onClose={() => setConfirmAction(null)}
        />
      ) : null}
    </section>
  );
}

function RecycleRow({
  icon,
  name,
  onRestore,
  onPurge,
}: {
  icon: ReactElement;
  name: string;
  onRestore: () => void;
  onPurge: () => void;
}): ReactElement {
  return (
    <div className="file-row">
      <div className="file-main">
        {icon}
        <span>{name}</span>
      </div>
      <div className="row-actions">
        <button className="icon-button" onClick={onRestore} title="Restore">
          <RefreshCw size={18} />
        </button>
        <button
          className="icon-button danger"
          onClick={onPurge}
          title="Delete permanently"
        >
          <Trash2 size={18} />
        </button>
      </div>
    </div>
  );
}
