ALTER TABLE "Folder" ADD COLUMN "nameKey" TEXT NOT NULL DEFAULT '';
ALTER TABLE "FileEntry" ADD COLUMN "nameKey" TEXT NOT NULL DEFAULT '';

UPDATE "Folder" SET "nameKey" = lower("name");
UPDATE "FileEntry" SET "nameKey" = lower("originalName");

CREATE INDEX "Folder_ownerId_parentId_nameKey_deletedAt_idx" ON "Folder"("ownerId", "parentId", "nameKey", "deletedAt");
CREATE INDEX "FileEntry_ownerId_parentId_nameKey_deletedAt_idx" ON "FileEntry"("ownerId", "parentId", "nameKey", "deletedAt");

CREATE UNIQUE INDEX "Folder_active_sibling_nameKey_unique" ON "Folder"("ownerId", COALESCE("parentId", ''), "nameKey") WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX "FileEntry_active_sibling_nameKey_unique" ON "FileEntry"("ownerId", COALESCE("parentId", ''), "nameKey") WHERE "deletedAt" IS NULL;

CREATE TRIGGER "Folder_active_file_name_insert_check" BEFORE INSERT ON "Folder" WHEN NEW."deletedAt" IS NULL AND EXISTS (SELECT 1 FROM "FileEntry" WHERE "ownerId" = NEW."ownerId" AND COALESCE("parentId", '') = COALESCE(NEW."parentId", '') AND "nameKey" = NEW."nameKey" AND "deletedAt" IS NULL) BEGIN SELECT RAISE(ABORT, 'Folder name conflicts with active file'); END;
CREATE TRIGGER "Folder_active_file_name_update_check" BEFORE UPDATE OF "ownerId", "parentId", "nameKey", "deletedAt" ON "Folder" WHEN NEW."deletedAt" IS NULL AND EXISTS (SELECT 1 FROM "FileEntry" WHERE "ownerId" = NEW."ownerId" AND COALESCE("parentId", '') = COALESCE(NEW."parentId", '') AND "nameKey" = NEW."nameKey" AND "deletedAt" IS NULL) BEGIN SELECT RAISE(ABORT, 'Folder name conflicts with active file'); END;
CREATE TRIGGER "FileEntry_active_folder_name_insert_check" BEFORE INSERT ON "FileEntry" WHEN NEW."deletedAt" IS NULL AND EXISTS (SELECT 1 FROM "Folder" WHERE "ownerId" = NEW."ownerId" AND COALESCE("parentId", '') = COALESCE(NEW."parentId", '') AND "nameKey" = NEW."nameKey" AND "deletedAt" IS NULL) BEGIN SELECT RAISE(ABORT, 'File name conflicts with active folder'); END;
CREATE TRIGGER "FileEntry_active_folder_name_update_check" BEFORE UPDATE OF "ownerId", "parentId", "nameKey", "deletedAt" ON "FileEntry" WHEN NEW."deletedAt" IS NULL AND EXISTS (SELECT 1 FROM "Folder" WHERE "ownerId" = NEW."ownerId" AND COALESCE("parentId", '') = COALESCE(NEW."parentId", '') AND "nameKey" = NEW."nameKey" AND "deletedAt" IS NULL) BEGIN SELECT RAISE(ABORT, 'File name conflicts with active folder'); END;

CREATE TRIGGER "FileEntry_collection_insert_check" BEFORE INSERT ON "FileEntry" WHEN NEW."collection" NOT IN ('files', 'gallery') BEGIN SELECT RAISE(ABORT, 'FileEntry.collection must be files or gallery'); END;
CREATE TRIGGER "FileEntry_collection_update_check" BEFORE UPDATE OF "collection" ON "FileEntry" WHEN NEW."collection" NOT IN ('files', 'gallery') BEGIN SELECT RAISE(ABORT, 'FileEntry.collection must be files or gallery'); END;
