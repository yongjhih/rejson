---
name: rejson
description: GitHub Primer-inspired light and dark recursive JSON / JWT / Base64 bidirectional workbench built on shadcn/ui (Base UI).
colors:
  primer-blue-light: "#0969da"
  primer-blue-dark: "#1f6feb"
  primer-blue-text-dark: "#58a6ff"
  canvas-light: "#ffffff"
  canvas-subtle-light: "#f6f8fa"
  border-light: "#d0d7de"
  ink-light: "#1f2328"
  ink-muted-light: "#59636e"
  canvas-dark: "#0d1117"
  canvas-subtle-dark: "#161b22"
  border-dark: "#30363d"
  ink-dark: "#e6edf3"
  ink-muted-dark: "#8b949e"
  codec-json-light: "#1a7f37"
  codec-json-bg-light: "#dafbe1"
  codec-b64-light: "#9a6700"
  codec-b64-bg-light: "#fff8c5"
  codec-jwt-light: "#cf222e"
  codec-jwt-bg-light: "#ffebe9"
  codec-dirty-light: "#8250df"
  codec-dirty-bg-light: "#fbefff"
typography:
  title:
    fontFamily: "ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Geist Variable, -apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans TC, Noto Sans JP, Noto Sans KR, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  code:
    fontFamily: "ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.4
  meta:
    fontFamily: "ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.35
  micro:
    fontFamily: "ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace"
    fontSize: "10px"
    fontWeight: 600
    lineHeight: 1.3
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
components:
  button-primary:
    backgroundColor: "{colors.primer-blue-light}"
    textColor: "{colors.canvas-light}"
    rounded: "{rounded.md}"
    padding: "4px 10px"
    height: "24px"
  button-outline:
    backgroundColor: "{colors.canvas-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.md}"
    padding: "4px 10px"
    height: "24px"
  input-leaf:
    backgroundColor: "{colors.canvas-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.md}"
    padding: "4px 8px"
    height: "28px"
  badge-jwt:
    backgroundColor: "{colors.codec-jwt-bg-light}"
    textColor: "{colors.codec-jwt-light}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
---

# Design System: rejson

## Overview

**Creative North Star: "The Calibrated Primer Strata Workbench"**

`rejson` is a zero-backend developer tool built in the visual grammar of GitHub Primer and implemented strictly through `shadcn/ui` (Base UI `base-nova`) semantic tokens. Its operating mode prioritizes instantaneous scanability, earned developer familiarity, and unambiguous state encoding over decorative flair. Recursive encoding depth (Escaped JSON, Base64/Base64URL, and JWT) is communicated through stepped tonal surface strata (`strata-0` through `strata-3`) paired with color-coded semantic codec badges and structural metadata pills.

Every interactive control belongs to the standard web platform and Base UI vocabulary—no faux terminal bezels, no neon glow halos, no marketing chrome above the workbench. Full viewport ownership (`100dvh`) keeps raw JSON input and the recursive decoded inspector side-by-side at all times on desktop and cleanly tabbed on narrow viewports.

**Key Characteristics:**
- Authentic GitHub Primer light (`#ffffff` / `#f6f8fa`) and dark (`#0d1117` / `#161b22`) canvases with 1px hairline borders.
- Stepped tonal depth strata (`strata-0` to `strata-3`) so 1–3+ layers of recursive decoding remain legible without thick colored left-border stripes.
- High-contrast semantic codec roles separating Escaped JSON (green), Base64/Base64URL (amber), JWT (crimson), and Modified/Dirty state (purple), always paired with explicit text labels.
- Full WCAG 2.1 AA contrast compliance across both light and dark themes, including dark-mode primary buttons (`#1f6feb` with `#ffffff` at 4.63:1) and dark-mode accent text (`#58a6ff` at 7.49:1).

## Colors

The palette follows a **Restrained** Primer strategy: cool neutral canvas/subtle surfaces carry 90%+ of the viewport, while saturated semantic hues are reserved strictly for primary actions, codec badges, JWT signature status, and dirty edit indicators.

### Primary
- **Primer Action Blue (Light)** (`#0969da`): Primary CTA button ("Copy Raw JSON"), active Vim toggle, active ToggleGroup pills, focus rings, and syntax property keys in Light mode.
- **Primer Action Blue (Dark Fill)** (`#1f6feb`): Filled primary buttons and active toggle controls in Dark mode (`4.63:1` contrast with `#ffffff`).
- **Primer Link Blue (Dark Text)** (`#58a6ff`): Text links, syntax property keys, logo mark, and active Vim status pill in Dark mode (`7.49:1` contrast on `#0d1117`).

### Secondary (Semantic Codecs)
- **Escaped JSON Green** (`#1a7f37` on `#dafbe1` light; `#3fb950` on `#12261e` dark): Marks Escaped JSON wrapper nodes, valid JSON status, HS256 signed status, and privacy badge.
- **Base64 Attention Amber** (`#9a6700` on `#fff8c5` light; `#e3b341` on `#272115` dark): Marks Base64 / Base64URL wrapper nodes, pending HS256 secret warnings, and numeric syntax highlights.
- **JWT Crimson** (`#cf222e` on `#ffebe9` light; `#ff7b72` on `#2c1619` dark): Marks JWT wrapper nodes, unsigned `alg:none` indicators, invalid JSON alerts, and destructive states.
- **Mutation Violet** (`#8250df` on `#fbefff` light; `#d2a8ff` on `#221a33` dark): Persistently highlights modified leaves and ancestor wrappers after an inner edit propagates to the outer JSON.

### Neutral
- **Canvas Default** (`#ffffff` light / `#0d1117` dark): Primary editing surfaces, CodeMirror editor background, and root strata.
- **Canvas Subtle** (`#f6f8fa` light / `#161b22` dark): Top navigation bar, pane headers, CodeMirror gutter, filter toolbar, and bottom status bar.
- **Hairline Border** (`#d0d7de` light / `#30363d` dark): 1px structural dividers across panes, wrapper nodes, and form controls.
- **Primary Ink** (`#1f2328` light / `#e6edf3` dark): Primary labels, keys, values, and headings.
- **Muted Ink** (`#59636e` light / `#8b949e` dark): Metadata pills (`minified`, `no-pad`, `url-safe`), byte counts, and helper copy (`>= 5.7:1` contrast).

### Named Rules
**The Action-Color Discipline Rule.** Saturated blue (`--primary`) appears exclusively on actionable primary buttons, active toggles, active selections, and focus rings—never on decorative containers or passive headings.

**The Dual-Cue State Rule.** Every codec type, JWT signing strategy, raw-lock state, and edit state carries an explicit textual badge alongside its semantic hue so information remains legible in monochrome or color-vision deficiency.

## Typography

**UI / Body Font:** `Geist Variable` with native system and CJK fallbacks (`-apple-system`, `BlinkMacSystemFont`, `Segoe UI`, `Noto Sans TC`, `Noto Sans JP`, `Noto Sans KR`, `sans-serif`) for crisp rendering across Traditional Chinese, English, Japanese, and Korean.
**Code / Data / Label Font:** System monospace stack (`ui-monospace`, `SFMono-Regular`, `SF Mono`, `Menlo`, `Consolas`, `monospace`) with `font-variant-numeric: tabular-nums` enforced on line numbers, byte sizes, sync latency, depth badges, and counts.

**Character:** Compact, tabular, and workhorse-first—zero display serif flourishes or fluid `clamp()` scaling on tool chrome.

### Hierarchy
- **Title** (`700`, `16px`, `1.25`, `-0.02em`): Brand mark `rejson` in the top Primer header.
- **Pane Heading** (`600`, `12px`, `1.4`): Monospace pane titles (`Raw JSON Input`, `Recursive Decoded Inspector`).
- **Code** (`400`, `13px`, `1.6`): CodeMirror 6 JSON source editor.
- **Tree Field & Value** (`400–600`, `12px`, `1.45`): Interactive leaf keys, inputs, and wrapper headers.
- **Badge & Status Micro-Label** (`600`, `10px–11px`, `1.3`): Codec pills, depth badges (`D1`–`D3`), lossless metadata, and bottom status bar telemetry.

### Named Rules
**The Tabular Numerals Rule.** Every numeric counter, line gutter, byte readout, depth marker, and millisecond timing uses `tabular-nums` so live updates never cause horizontal layout jitter.

## Layout

- **Full-Viewport Shell (`100dvh`, `overflow-hidden`)**: Four vertical bands—Primer top header (`~45px`), compact codec telemetry strip (`~33px`), flexible `1fr` split workbench, and bottom status bar (`~28px`).
- **Desktop Split (`>= 1024px`)**: Single-mounted resizable two-pane split defaulting to `45%` Raw JSON (left) / `55%` Recursive Tree Inspector (right), separated by a `6px` draggable and keyboard-accessible (`ArrowLeft`/`ArrowRight`, clamped `28%–72%`) vertical hairline separator.
- **Compact / Mobile (`< 1024px`)**: Switches to a single-mounted full-width `Tabs` view toggling between the Recursive Tree Inspector and Raw JSON Input with zero dual-mounted editor duplication.
- **Spacing Rhythm**: Tight `4px–8px` (`gap-1`, `gap-2`) inside control groups and node headers; `10px–12px` (`p-2.5`, `p-3`) inside wrapper strata containers; strictly flex/grid `gap-*` (zero `space-y-*` / `space-x-*`).

## Elevation & Depth

`rejson` is **Flat and Tonally Layered**. Surfaces rest cleanly on 1px hairline borders (`--border`) rather than drop shadows. Recursive nesting depth is communicated via progressive subtle canvas shifts (`--strata-0` → `--strata-1` → `--strata-2` → `--strata-3`). Subtle elevation (`shadow-md` + `ring-1 ring-foreground/10`) appears strictly on transient portal overlays (`SelectContent`, `DropdownMenuContent`, `PopoverContent`).

### Named Rules
**The Strata-Not-Shadow Rule.** Convey recursive nesting through subtle stepped background tints and 1px hairline borders—never stacked drop shadows or colored `border-left` stripes thicker than 1px.

## Shapes

Crisp GitHub Primer geometry centered on a `6px` base radius (`--radius: 0.375rem`):
- **Small badges & inline pills:** `4px` (`rounded-sm`)
- **Buttons, inputs, wrapper nodes, alerts:** `6px` (`rounded-md`)
- **Overlay popups (Select, Dropdown, Popover):** `8px` (`rounded-lg`)

All interactive browser surfaces (`::selection`, `caret-color`, thin scrollbars, and `:focus-visible` 3px rings) are explicitly themed from `--primary` and `--border`.

## Components

### Buttons
- **Shape:** Crisp `6px` corners (`rounded-md`), compact `size="xs"` (`24px` height) in dense toolbars and `size="icon-xs"` (`24x24px`) for inline row controls.
- **Primary:** `--primary` background (`#0969da` light / `#1f6feb` dark) with `#ffffff` text.
- **Outline / Ghost:** `--background` fill with 1px `--border` stroke (or transparent for ghost row actions), transitioning to `--accent` on hover.
- **Icons:** Lucide icons with `data-icon="inline-start"` inside labeled buttons; explicit `aria-label` and `title` on every icon-only or breakpoint-collapsed button.

### Toggle Groups (Codec Filter & JWT Strategy)
- **Shape:** Joined segmented bar (`spacing={0}`, `6px` outer corners).
- **State:** Inactive items sit on `--background` with 1px `--input` border; active (`aria-pressed="true"` / `data-pressed`) switches cleanly to `--primary` fill and `--primary-foreground` bold text for unmistakable contrast in both themes.

### Inputs & Selects
- **Style:** `28px` height (`h-7`), `6px` radius, 1px `--input` border, monospace `12px` text for JSON values and search.
- **Validation:** Numeric leaves use local draft state and set `aria-invalid="true"` (highlighting with `--destructive`) on incomplete or malformed numeric syntax without mutating the underlying JSON type.
- **Selects:** Base UI `<Select>` with explicit localized `<SelectValue>` children and `<SelectGroup>` wrapping all items.

### Recursive Wrapper Strata Node (Signature Component)
- A `1px` bordered container using `strata-1` through `strata-3` tonal background stepping.
- Header carries collapse chevron, monospace key, semantic codec `<Badge>`, depth pill (`D1`–`D3`), lossless metadata readout (`minified` / `2sp`, `url-safe` / `std`, `padded (=)` / `no-pad`), dirty indicator (`edited`), one-click **Lock as Raw Text** button, manual codec override dropdown, and copy button.
- JWT wrappers embed an inline **Header / Payload / Signature Strategy** control bar (`Keep Original`, `Clear / alg:none`, `HS256 Re-sign` with show/hide secret input and live Base64URL signature readout).

### Raw JSON Editor (CodeMirror 6 + Vim)
- Full-height CodeMirror 6 editor with Primer syntax tokens, tabular line numbers, code folding, active-line highlight, and toggleable Vim mode (`NORMAL` / `INSERT` / `VISUAL` / `:w` format command) synchronized with the bottom status bar.

## Do's and Don'ts

### Do:
- **Do** use semantic CSS variables (`bg-background`, `bg-muted`, `text-foreground`, `text-primary-text`, `bg-codec-jwt-bg`) so Light and Dark Primer themes stay automatically synchronized.
- **Do** wrap all Base UI `SelectItem` and `DropdownMenuItem` elements inside `SelectGroup` / `DropdownMenuGroup` and pass explicit localized children to `<SelectValue>`.
- **Do** preserve lossless encoding metadata (padding, URL-safety, indentation/minification) and expose it as compact monospace metadata on every wrapper node.
- **Do** maintain `>= 4.5:1` WCAG AA contrast on all interactive buttons, badges, tabs, and status indicators across both Light and Dark themes.
- **Do** honor `prefers-reduced-motion: reduce` and keep keyboard focus rings clearly visible on every interactive element.

### Don't:
- **Don't** add thick colored `border-left` stripes (`> 1px`), neon glows, gradient text, or kickers/eyebrows above headings.
- **Don't** use raw Tailwind palette utilities (e.g., `bg-blue-500`, `text-emerald-600`) or manual `dark:` color overrides in component JSX.
- **Don't** use `space-x-*` or `space-y-*`; always use `flex` / `grid` with `gap-*`.
- **Don't** persist JWT secrets, pasted payloads, or MCP keys to `localStorage`, `sessionStorage`, `IndexedDB`, or cookies.
- **Don't** mount duplicate editor or tree instances across responsive breakpoints; switch cleanly via `matchMedia`.
