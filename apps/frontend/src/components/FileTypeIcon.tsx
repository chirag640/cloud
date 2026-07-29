import type { ReactElement } from "react";
import { File, FileText, Image } from "lucide-react";
import type { FileItem } from "../api";
import { previewKind } from "../fileUtils";

export function FileTypeIcon({
  file,
  size = 22,
}: {
  file: FileItem;
  size?: number;
}): ReactElement {
  const kind = previewKind(file);
  if (kind === "image") {
    return <Image size={size} />;
  }
  if (kind === "pdf" || kind === "text") {
    return <FileText size={size} />;
  }
  return <File size={size} />;
}
