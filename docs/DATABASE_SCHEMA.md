# Database Schema

Planned database: SQLite with Prisma migrations.

The schema below is the Phase 1 contract. Names may be adjusted during implementation if tests or Prisma constraints require it, but security properties must remain.

## Core Models

```prisma
model User {
  id                       String        @id @default(cuid())
  username                 String        @unique
  passwordHash             String
  role                     String        @default("admin")
  failedLoginCount         Int           @default(0)
  lockedUntil              DateTime?
  lastLoginAt              DateTime?
  passwordChangedAt        DateTime?
  requireNewDeviceApproval Boolean       @default(false)
  recoveryEnabled          Boolean       @default(false)
  createdAt                DateTime      @default(now())
  updatedAt                DateTime      @updatedAt
  sessions                 Session[]
  recoveryCodes            RecoveryCode[]
  files                    FileEntry[]
  folders                  Folder[]
  favorites                Favorite[]
  activityLogs             ActivityLog[]
}

model Session {
  id              String    @id @default(cuid())
  userId          String
  sessionHash     String    @unique
  deviceName      String?
  userAgentHash   String?
  ipAddress       String?
  networkKind     String?
  approvalStatus  String    @default("approved")
  approvedAt      DateTime?
  lastSeenAt      DateTime  @default(now())
  expiresAt       DateTime
  revokedAt       DateTime?
  createdAt       DateTime  @default(now())
  user            User      @relation(fields: [userId], references: [id], onDelete: Cascade)
}

model RecoveryCode {
  id        String    @id @default(cuid())
  userId    String
  codeHash  String
  usedAt    DateTime?
  createdAt DateTime  @default(now())
  user      User      @relation(fields: [userId], references: [id], onDelete: Cascade)
}

model Folder {
  id               String      @id @default(cuid())
  name             String
  logicalPath      String
  parentId         String?
  originalParentId String?
  ownerId          String
  deletedAt        DateTime?
  createdAt        DateTime    @default(now())
  updatedAt        DateTime    @updatedAt
  owner            User        @relation(fields: [ownerId], references: [id], onDelete: Cascade)
  parent           Folder?     @relation("FolderTree", fields: [parentId], references: [id])
  children         Folder[]    @relation("FolderTree")
  files            FileEntry[]
}

model FileEntry {
  id                   String    @id @default(cuid())
  internalName         String    @unique
  originalName         String
  logicalPath          String
  physicalRelativePath String
  mimeType             String
  extension            String?
  size                 BigInt
  sha256               String
  parentId             String?
  originalParentId     String?
  ownerId              String
  deletedAt            DateTime?
  thumbnailStatus      String    @default("pending")
  thumbnailRelativePath String?
  createdAt            DateTime  @default(now())
  updatedAt            DateTime  @updatedAt
  owner                User      @relation(fields: [ownerId], references: [id], onDelete: Cascade)
  parent               Folder?   @relation(fields: [parentId], references: [id])
}
```

## Supporting Models

```prisma
model Favorite {
  id        String   @id @default(cuid())
  userId    String
  fileId    String?
  folderId  String?
  createdAt DateTime @default(now())
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([userId, fileId])
  @@unique([userId, folderId])
}

model Upload {
  id               String    @id @default(cuid())
  userId           String
  parentId         String?
  originalName     String
  tempRelativePath String
  status           String
  expectedSize     BigInt?
  bytesReceived    BigInt    @default(0)
  sha256           String?
  duplicateFileId  String?
  errorCode        String?
  startedAt        DateTime  @default(now())
  completedAt      DateTime?
  cancelledAt      DateTime?
}

model ActivityLog {
  id          String   @id @default(cuid())
  actorUserId String?
  action      String
  entityType  String?
  entityId    String?
  outcome     String
  ipAddress   String?
  detailsJson String?
  createdAt   DateTime @default(now())
  actor       User?    @relation(fields: [actorUserId], references: [id], onDelete: SetNull)
}

model Setting {
  key       String   @id
  valueJson String
  updatedAt DateTime @updatedAt
}

model BackupRecord {
  id                String    @id @default(cuid())
  destinationPath   String
  backupPath        String
  status            String
  manifestSha256    String?
  startedAt         DateTime  @default(now())
  completedAt       DateTime?
  verifiedAt        DateTime?
  errorCode         String?
  logPath           String?
}
```

## Indexes and Constraints

Planned indexes:

- `FileEntry(ownerId, parentId, deletedAt)`
- `FileEntry(sha256, size)`
- `FileEntry(originalName)`
- `Folder(ownerId, parentId, deletedAt)`
- `Session(userId, expiresAt, revokedAt)`
- `ActivityLog(createdAt)`
- `Upload(status, startedAt)`

Restore and move operations must also validate logical sibling-name collisions in application code inside transactions.
