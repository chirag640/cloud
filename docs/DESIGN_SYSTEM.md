# HomeVault Design System Specification

**Version:** 2.0  
**Design Philosophy:** Apple Human Interface Guidelines (HIG) + Linear-grade minimalism + Emil Kowalski animation craft.  
**Tone:** Calm, trustworthy, private, modern, effortless, restrained.

---

## 1. Design Tokens & Foundations

### 1.1 Color Palette
HomeVault uses an intentional, restrained palette. Raw un-tinted `#000000` is replaced with deep, warm slate-tinted darks (`#0a0c10`, `#121216`, `#1a1a20`) that feel physical and easy on the eyes. High-contrast white is balanced with calibrated alpha neutrals for secondary and tertiary copy.

#### Dark Mode (Primary Consumer Default)
- `--bg-canvas`: `#0a0c10` (Base screen background)
- `--surface-card`: `#13151b` (Primary elevated containers)
- `--surface-card-hover`: `#181b22` (Card hover state)
- `--surface-secondary`: `#1b1e28` (Nested surfaces, chips, inputs)
- `--surface-glass`: `rgba(19, 21, 27, 0.85)` (Liquid glass topbar and bottom sheets)
- `--border-subtle`: `rgba(255, 255, 255, 0.08)` (Crisp hairline borders)
- `--border-focus`: `rgba(10, 132, 255, 0.5)` (Accessible focus ring)
- `--text-primary`: `#ffffff` (Headings and primary text)
- `--text-secondary`: `rgba(235, 235, 245, 0.65)` (Descriptions, secondary metadata)
- `--text-tertiary`: `rgba(235, 235, 245, 0.35)` (Placeholders, inactive indicators)
- `--accent`: `#0a84ff` (Apple System Blue)
- `--accent-hover`: `#2693ff`
- `--accent-subtle`: `rgba(10, 132, 255, 0.12)`
- `--system-green`: `#30d158` (Apple Emerald, used for backups, success, and online state)
- `--system-orange`: `#ff9f0a` (Storage warning, attention)
- `--danger`: `#ff453a` (Destructive action only: permanent delete, empty trash)
- `--danger-hover`: `#ff6961`
- `--danger-subtle`: `rgba(255, 69, 58, 0.12)`

#### Light Mode (Daylight & Bright Ambient Environments)
- `--bg-canvas`: `#f5f6f9`
- `--surface-card`: `#ffffff`
- `--surface-card-hover`: `#f8f9fa`
- `--surface-secondary`: `#ebedf2`
- `--surface-glass`: `rgba(255, 255, 255, 0.82)`
- `--border-subtle`: `rgba(60, 60, 67, 0.12)`
- `--border-focus`: `rgba(0, 122, 255, 0.5)`
- `--text-primary`: `#1c1c1e`
- `--text-secondary`: `rgba(60, 60, 67, 0.7)`
- `--text-tertiary`: `rgba(60, 60, 67, 0.4)`
- `--accent`: `#007aff`
- `--accent-hover`: `#0062cc`
- `--accent-subtle`: `rgba(0, 122, 255, 0.1)`

---

### 1.2 Typography & Type Scale
- **Font Stack:** `-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", -apple-system-ui-font, system-ui, sans-serif`
- **Monospace Stack:** `"SF Mono", ui-monospace, Menlo, Monaco, monospace`
- **Tabular Figures:** Always enabled via `font-variant-numeric: tabular-nums` for file sizes, timestamps, item counts, and progress percentages.

| Style Token | Size / Line-Height | Weight | Tracking | Usage |
|:---|:---|:---|:---|:---|
| **Title Hero** | `26px / 32px` | 700 (Bold) | `-0.4px` | Page title (Files, Dashboard, Photos) |
| **Title Section**| `18px / 24px` | 600 (Semi-bold)| `-0.2px` | Inset group headers, dialog titles |
| **Card Header** | `15px / 20px` | 600 (Semi-bold)| `-0.1px` | Card headers, list section headers |
| **Body Primary**| `14px / 20px` | 400 (Regular) | `normal` | File names, main text, form inputs |
| **Body Medium** | `14px / 20px` | 500 (Medium) | `normal` | Button labels, table headings |
| **Footnote** | `12px / 16px` | 400 (Regular) | `normal` | File sizes, relative dates, subtitles |
| **Micro Caption**| `11px / 14px` | 500 (Medium) | `+0.2px` | Status badges, keyboard shortcuts |

---

### 1.3 Spacing & 8pt Grid System
Every padding, margin, gap, and container height conforms strictly to the 4pt/8pt grid:
- `4px` (`--space-1`): Micro gaps between icons and labels
- `8px` (`--space-2`): Button internal padding, list item gap
- `12px` (`--space-3`): Card internal padding (compact), input padding
- `16px` (`--space-4`): Standard container padding, toolbar gap
- `20px` (`--space-5`): Section spacing
- `24px` (`--space-6`): Layout gap between main panels
- `32px` (`--space-8`): Major section vertical margins
- `48px` (`--space-12`): Empty state vertical clearance

---

### 1.4 Radii Hierarchy
- `--radius-xs`: `6px` (Badges, keyboard shortcuts)
- `--radius-sm`: `8px` (Buttons, inputs, dropdown menus)
- `--radius-md`: `12px` (Cards, list rows, file thumbnails)
- `--radius-lg`: `16px` (Panels, modal sheets)
- `--radius-xl`: `20px` (Full screen modals, bottom sheets)
- `--radius-full`: `9999px` (Avatars, segmented pill indicators)

---

### 1.5 Elevation & Shadows
Shadows denote functional elevation and spatial layering only. Cards sit grounded with 1px subtle borders.
- `--shadow-sm`: `0 1px 3px rgba(0, 0, 0, 0.3)` (Floating buttons, active segment)
- `--shadow-md`: `0 6px 20px rgba(0, 0, 0, 0.45)` (Popovers, context menus, tooltips)
- `--shadow-modal`: `0 24px 64px rgba(0, 0, 0, 0.7)` (Modal dialogs, preview lightbox)

---

### 1.6 Emil Kowalski Animation Timings & Easing
- **Frequency Gate:** Keyboard shortcuts, tab switches, and command palette instant (<50ms).
- **Interactive Microinteractions:** `120ms – 160ms`
- **Modal & Popover Entrances:** `180ms – 220ms`
- **Custom Easings:**
  - `--ease-out`: `cubic-bezier(0.23, 1, 0.32, 1)` (Entrances, dropdowns)
  - `--ease-drawer`: `cubic-bezier(0.32, 0.72, 0, 1)` (Bottom sheets, drawers)
- **Active Button Press:** `:active { transform: scale(0.97); }`
- **Scale Entrances:** Always from `scale(0.96)` to `scale(1.0)` with `opacity: 0 -> 1`.
- **Prefers-Reduced-Motion:** Instantly disabled when OS reduces motion.

---

## 2. Universal 4-State UI Contract

Every async view, list, and container must adhere to the 4-state contract:

```
[IDLE / LOADING]  ──► [SKELETON COMPONENT] (Shape matches real UI, zero layout shift)
       │
       ▼
   [SUCCESS]      ──► [CONTENT RENDERED] (Smooth 160ms opacity fade)
       │
       ▼
     [EMPTY]      ──► [EMPTY STATE] (Title + Explanation + Actionable CTA)
       │
       ▼
     [ERROR]      ──► [RECOVERABLE ERROR STATE] (Human message + "Try Again" CTA)
```

---

## 3. Core Component Library Specification

1. **`EmptyState`:** Clean icon in subtle accent container, bold title, concise description, primary CTA button. Never bare text.
2. **`Skeleton`:** Shimmer pulse animation with exact width, height, and border-radius matching the destination component.
3. **`StorageHero`:** Unified horizontal storage capacity bar with color-coded categories, percentage indicators, and quick action shortcuts.
4. **`FileRow` & `GalleryCard`:** Consistent selection checkbox, thumbnail with progressive load, human file size, relative date, and action overflow.
5. **`BulkActionBar`:** Contextual toolbar that replaces or accents the main bar when 1+ items are selected, providing ZIP download, Move, and Delete.
6. **`ConfirmDialog`:** Accessible modal trap with clear destructive consequence warning (file count, exact reclaimable megabytes, irreversibility).
