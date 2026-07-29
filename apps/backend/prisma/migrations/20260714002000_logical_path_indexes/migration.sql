CREATE INDEX "Folder_ownerId_logicalPath_deletedAt_idx" ON "Folder"("ownerId", "logicalPath", "deletedAt");
CREATE INDEX "FileEntry_ownerId_logicalPath_deletedAt_idx" ON "FileEntry"("ownerId", "logicalPath", "deletedAt");
