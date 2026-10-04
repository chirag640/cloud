# HomeVault UX Decisions & Architectural Rationale

**Date:** October 2026  
**Status:** Approved & Implemented  
**Authors:** Lead Product Engineer & Principal Design System Architect  

---

## 1. Decision: Eliminate Raw System Diagnostics from the Primary Dashboard
- **Context:** The previous Dashboard allocated prominent visual cards to "Database Ready", "Storage Ready", "Network 192.168.1.35", and low-level audit logs (`auth.login - success`).
- **User Impact:** A consumer using personal cloud storage wants to see their media, remaining capacity, and quick actions. Displaying raw internal database readiness and IP addresses created an intimidating "developer dashboard" impression.
- **Decision:** 
  1. Replace the metric grid with a cohesive **Personal Cloud Storage Hero** showing total storage, percentage used, and a multi-segment color breakdown (Photos, Videos, Documents, Trash, Free).
  2. Relocate system diagnostics (Database health, Storage disk health, Tailscale / LAN IP, Sleep/wake events) to *Settings → System Health & Advanced Diagnostics*.
  3. Feature interactive "Recent Photos & Media" with direct lightbox preview.

---

## 2. Decision: Universal 4-State UI Contract
- **Context:** Screens previously flashed raw "No files here" or blank screens before API requests completed.
- **User Impact:** Users experienced perceived lag, layout shift, and confusion over whether their data had been lost.
- **Decision:**
  - Standardized all async views onto explicit states: `loading` (custom shape-matched skeletons), `success` (smooth opacity transition), `empty` (rich icon + helpful explanation + primary CTA), and `error` (human-readable message + "Try Again" recovery button).
  - Shimmer pulse animations match the exact geometry of destination list rows and gallery grids, eliminating cumulative layout shift (CLS).

---

## 3. Decision: Natural Consumer Language for iPhone & Mobile Sync
- **Context:** The backup studio previously used developer terms like "Smart Delta Sync" and "Smart Auto-Sort".
- **User Impact:** Non-technical family members using an iPhone found the options ambiguous.
- **Decision:**
  - Rephrased "Smart Delta Sync" to: **"Skip items already backed up"** (*"Instantly checks your vault and uploads only new photos and videos"*).
  - Rephrased "Smart Auto-Sort" to: **"Organize by date automatically"** (*"Sorts photos and videos into monthly folders e.g. 2026-10"*).
  - Added live item-by-item verification feedback: e.g. *"213 items verified — 210 already backed up (skipped), 3 new items uploading now"*.

---

## 4. Decision: Double-Gated Destructive Safety (Recycle Bin & Duplicate Cleaner)
- **Context:** Permanent deletions and duplicate cleaning previously relied on single clicks or generic browser alerts.
- **User Impact:** Risk of irreversible data loss and user anxiety when freeing up storage.
- **Decision:**
  - Implemented accessible modal confirmation dialogs (`ConfirmDialog`) for all destructive operations.
  - "Empty Recycle Bin" explicitly calculates and warns of the exact file count and megabytes being permanently erased from disk.
  - "Clean Duplicate Files" confirms moving only redundant copies to the Recycle Bin while safely keeping the original files.

---

## 5. Decision: Visual Depth via Slate Tints & Apple Liquid Glass
- **Context:** The previous dark mode used pure un-tinted `#000000` with high-contrast thin borders, creating a sterile terminal vibe.
- **User Impact:** High eye strain and lack of physical hierarchy.
- **Decision:**
  - Transitioned the dark theme to warm, slate-tinted darks (`#0c0d12` canvas, `#15171f` card surfaces, `#1e212b` secondary elements).
  - Adopted Apple Human Interface Guidelines (HIG) translucent liquid glass for navigation and toolbars (`backdrop-filter: blur(24px)`).
  - Enforced Emil Kowalski motion laws: tactile active button press (`:active { transform: scale(0.97) }`) and snappy cubic-bezier curves (`cubic-bezier(0.23, 1, 0.32, 1)`).
