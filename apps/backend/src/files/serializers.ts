import type { FileEntry, Folder, Session } from "@prisma/client";

export function serializeFolder(folder: Folder): object {
  return {
    id: folder.id,
    name: folder.name,
    logicalPath: folder.logicalPath,
    parentId: folder.parentId,
    originalParentId: folder.originalParentId,
    ownerId: folder.ownerId,
    deletedAt: folder.deletedAt,
    createdAt: folder.createdAt,
    updatedAt: folder.updatedAt,
  };
}

export function serializeFile(file: FileEntry): object {
  return {
    id: file.id,
    internalName: file.internalName,
    originalName: file.originalName,
    logicalPath: file.logicalPath,
    mimeType: file.mimeType,
    extension: file.extension,
    size: file.size.toString(),
    sha256: file.sha256,
    parentId: file.parentId,
    originalParentId: file.originalParentId,
    ownerId: file.ownerId,
    deletedAt: file.deletedAt,
    thumbnailStatus: file.thumbnailStatus,
    createdAt: file.createdAt,
    updatedAt: file.updatedAt,
  };
}

export function serializeSession(session: Session): object {
  return {
    id: session.id,
    deviceName: session.deviceName,
    approvalStatus: session.approvalStatus,
    approvedAt: session.approvedAt,
    lastSeenAt: session.lastSeenAt,
    expiresAt: session.expiresAt,
    revokedAt: session.revokedAt,
    createdAt: session.createdAt,
  };
}
