# HomeVault: Comprehensive Deep Dive, Research & Improvement Roadmap

> **Author**: Antigravity Engineering System  
> **Date**: October 2026  
> **Scope**: UI/UX Craft, Functional Architecture, iPhone & Mobile Backup, Storage Insights, and Native Windows Electron Desktop App.

---

## Executive Summary

HomeVault is a local-first, self-hosted personal file storage platform engineered for Windows, operating strictly under zero-cloud, privacy-first principles. This deep-dive roadmap establishes the technical foundation for elevating HomeVault from a solid MVP into a premier, pro-grade cloud alternative.

The improvement strategy spans five foundational pillars:
1. **Design Taste & UI/UX Craft**: Unifying modern interface guidelines (Anti-Slop, Impeccable Style, Emil Kowalski animations, and Vercel Web Interface Guidelines) with strict accessibility, responsive design, and tactile feedback.
2. **Pro-Grade Media & File Experience**: Keyboard-driven Command Palette (`Ctrl+K`), Pro Media Previewer with multi-file cycling, zoom/rotate, and batch file workflows.
3. **iPhone & Mobile Storage Backup Studio**: Progressive Web App (PWA) standalone capability, iOS Safe-Area ergonomics, multi-file camera roll sync with Screen WakeLock, HEIC/Live Photo conversion, QR pairing, and Apple Shortcuts automation.
4. **Storage Intelligence & Duplicate Cleaner**: Instant visual breakdown of drive space, SHA-256 duplicate detection, and reclaimable space optimization.
5. **Windows Electron Desktop Application**: A native Windows shell with system tray management, background service status, minimize-to-tray, native notifications, and Windows File Explorer drag-and-drop.

---

## Pillar 1: UI/UX Engineering & Modern Design System

### 1.1 The Anti-Slop & Craft Design System
- **Grounding Surfaces**: Replace generic gray/blue washes with curated dark (`#0f1216`, `#161b22`, `#21262d`) and crisp light (`#f8fafc`, `#ffffff`, `#f1f5f9`) themes. Darks and neutrals are subtly tinted with slate undertones.
- **Intentional Accent**: A singular signature accent—**Emerald Sage** (`#10b981` / `--accent: #10b981`), evoking security, resilience, and personal sovereignty.
- **Typography Precision**: Clean system font stack paired with micro-typography standards:
  - Non-breaking spaces `&nbsp;` between values and units (`10&nbsp;MB`, `4&nbsp;K`).
  - Real ellipsis `…` instead of `...`.
  - Tabular figures `font-variant-numeric: tabular-nums` for all stats, timestamps, and byte counts.
  - `text-wrap: balance` on headers to prevent orphan words.
- **Emil Kowalski Animation Engineering**:
  - High-frequency actions (Cmd+K, file selection, tab switching): **0ms animation** (instant state toggle).
  - Occasional transitions (dialogs, drawers, toasts): **<200ms** duration using custom cubic-bezier:
    ```css
    --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
    ```
  - Tactile press feedback: `:active { transform: scale(0.97); }` on buttons and pressable cards.
  - Entrances: Fade and slight scale `scale(0.96) -> scale(1.0)` (never `scale(0)`).
  - `prefers-reduced-motion` compliance.
- **Vercel Web Interface Guidelines**:
  - Visible `:focus-visible:ring-2` focus rings.
  - Icon buttons with explicit `aria-label`.
  - Container resilience: `min-w-0` on flex items with truncated text.
  - Form inputs: never disable paste (`onPaste` unblocked), `spellCheck={false}` on paths and tokens.
  - Complete 4 states: `loading` (pulse skeleton), `empty` (actionable CTA), `error` (inline recovery), `success` (active view).

---

## Pillar 2: Core Functionality Enhancements

### 2.1 Instant Command Palette (`Ctrl+K` / `Cmd+K`)
- Global keyboard-accessible spotlight palette.
- Capabilities:
  - Instant fuzzy search across folders, files, and recent uploads.
  - Quick navigation shortcuts (`Go to Files`, `Go to Gallery`, `Go to Mobile Sync`, `Go to Recycle Bin`, `Go to Settings`).
  - Action triggers (`Upload Files`, `Create Folder`, `Toggle Theme`, `Run Manual Backup`).

### 2.2 Pro Media & Document Previewer
- **Multi-File Carousel / Navigation**:
  - Navigate seamlessly between files in the current folder using Previous (`ArrowLeft`) and Next (`ArrowRight`) buttons and keyboard shortcuts.
- **Image Controls**:
  - Zoom in (`+`), Zoom out (`-`), Zoom reset, and 90-degree Rotation.
  - Fullscreen toggle.
- **Integrated Action Toolbar**:
  - Direct download, favorite toggle, delete to recycle bin, and copy shareable path.
- **Enhanced HEIC / Video Handling**:
  - Native HEIC detection, automated high-fidelity conversion fallback, and smooth video playback with native controls.

### 2.3 Fluid Batch Operations
- Global selection banner with item count, total selected size, and quick actions:
  - Multi-file Download as single ZIP (with smart folder naming).
  - Batch Favorite/Unfavorite.
  - Batch Move to folder.
  - Batch Delete to Recycle Bin.
  - Select All / Deselect All with keyboard shortcuts (`Ctrl+A`).

---

## Pillar 3: iPhone & Mobile Storage Backup Studio

### 3.1 PWA (Progressive Web App) & iOS Standalone Optimization
- `manifest.webmanifest` defining standalone display, app icons, and theme colors.
- iOS-specific meta tags:
  ```html
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  ```
- CSS safe-area insets (`env(safe-area-inset-top)`, `env(safe-area-inset-bottom)`) ensuring bottom navigation and top headers clear the iPhone notch, dynamic island, and home indicator.

### 3.2 Mobile Sync & iPhone Backup Studio
- Dedicated "Mobile Sync & Backup" view accessible from navigation or mobile dashboard.
- Features:
  - **1-Tap Photo & Video Backup**: Allows picking hundreds of photos/videos at once from the iOS Camera Roll.
  - **Screen WakeLock API**: Uses `navigator.wakeLock` to prevent the iPhone screen from sleeping during long video and photo uploads.
  - **Smart Folder Routing**: Backs up automatically into structured folders (e.g. `iPhone / Photos / YYYY-MM`) without cluttering root.
  - **Pre-Upload Deduplication**: Validates file hashes and sizes to skip already backed-up items before re-uploading.
  - **Detailed Progress Tracker**: Shows items completed, current file progress, upload rate, and elapsed/remaining time.
- **Apple Shortcuts Automation Guide**:
  - Step-by-step setup in Apple Shortcuts to automate photo uploads or share files directly from the iOS Share Sheet into HomeVault via authenticated endpoints.
- **Desktop QR Code Pairing**:
  - A scannable QR code displayed in HomeVault's Desktop Dashboard / Settings that lets an iPhone immediately connect to the Tailscale or Cloudflare Tunnel HTTPS endpoint without typing long URLs.

---

## Pillar 4: Storage Insights & Duplicate Detection Cleaner

### 4.1 Storage Distribution Analytics
- Visual category breakdown bar: Photos, Videos, Audio, Documents, Archives, Other, and Free Disk Space.
- Largest files inspector: quickly identifies space hogs (>100MB, >1GB).

### 4.2 SHA-256 Duplicate File Finder
- Leverages existing indexed `sha256` hashes in SQLite.
- Identifies duplicate file clusters across folders.
- Displays reclaimable disk space and provides safe 1-click cleanup to move duplicates to the Recycle Bin.

---

## Pillar 5: Windows Electron Desktop Application

### 5.1 Architecture & Security Model
- Package name: `@homevault/desktop` in `apps/desktop`.
- Electron security invariants:
  - `contextIsolation: true`
  - `nodeIntegration: false`
  - `sandbox: true`
  - Strict Content Security Policy (CSP).
- Zero interference with backend loopback binding (`127.0.0.1:5050`):
  - Desktop app communicates via loopback HTTP/IPC, preserving all existing security controls.

### 5.2 Native Windows Features
- **System Tray Icon**:
  - Stays alive in the Windows system notification area.
  - Tray Context Menu:
    * `Open HomeVault`
    * `Status: Server Running (127.0.0.1:5050)`
    * `Open Storage Directory in Windows Explorer`
    * `Copy Remote Access URL`
    * `Check for Updates`
    * `Quit HomeVault`
- **Minimize-to-Tray**: Closing the window hides to tray so the local server continues serving iPhone backups in the background.
- **Native Windows Notifications**: Alerts when backups complete, large uploads finish, or storage alerts trigger.
- **Native File Drag & Drop**: Dragging files from Windows File Explorer directly into the Electron window triggers seamless uploads.

---

## Implementation Slices & Quality Gates

| Slice | Scope | Quality Gate |
|---|---|---|
| **Slice 1** | Deep Dive Spec & Architecture Roadmap | Docs created, `.agents` state updated. |
| **Slice 2** | UI/UX Redesign & Design System Tokens | Anti-Slop check, Kowalski motion, responsive 375px-1440px. |
| **Slice 3** | Pro Media Viewer, Command Palette (`Ctrl+K`), Batch Bar | Vitest tests, keyboard navigation, clean lint/typecheck. |
| **Slice 4** | Mobile & iPhone Storage Backup Studio & PWA | WakeLock, iOS manifest, Safe Area insets, QR pairing. |
| **Slice 5** | Storage Insights & Duplicate Detection Cleaner | Backend analytics endpoints, unit/integration tests, UI dashboard. |
| **Slice 6** | Windows Electron Desktop App (`apps/desktop`) | Electron build, system tray, IPC preload, package scripts. |
| **Slice 7** | Full Monorepo Quality Gate & Verification | Backend Vitest, Frontend Vitest, TypeScript, ESLint, Builds. |

---

## Non-Negotiable Safety Checklist
- [x] Backend bound strictly to `127.0.0.1:5050`.
- [x] Remote access strictly through secure Cloudflare Tunnel / Tailscale HTTPS.
- [x] Tests run exclusively against isolated temporary databases and mock storage paths.
- [x] Real user storage at `D:\PersonalServer\storage` is strictly protected and untouched.
- [x] Argon2 password security and CSRF tokens enforced across all endpoints.
