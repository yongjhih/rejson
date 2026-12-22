---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: ["index.html"]
---

# Surface Brief: rejson Workbench

- **Scope:** Main single-page developer tool workbench (`src/App.tsx`, `index.html`, built to `docs/index.html`)
- **Visitor Mode:** Operate
- **Audience & Job:** Developers, QA, and security engineers inspecting and modifying nested JSON payloads containing Escaped JSON, Base64/Base64URL, and JWT tokens locally in-browser.
- **Constraints:** Vite + React 19 + TypeScript + Tailwind CSS v4 + shadcn/ui (Base UI), GitHub Primer visual system (light & dark mode), `zh-TW` / `en` / `ja` / `ko` i18n, toggleable Vim mode (`NORMAL`/`INSERT`/`VISUAL` + tree Vim motions), zero network leakage, GitHub Pages `/docs` deployment.

## Direction contract

THESIS: `rejson` translates recursive encoding depth into GitHub Primer's crisp canvas-and-subtle surface layers so developers inspect and reverse-edit deeply nested JSON, Base64, and JWT envelopes with zero friction, refusing cluttered dark-neon cyber dashboards.

OWN-WORLD: GitHub Primer light/dark workbench built strictly on shadcn/ui (Base UI) semantic tokens—crisp `#ffffff`/`#f6f8fa` light and `#0d1117`/`#161b22` dark canvases, `#d0d7de`/`#30363d` 1px hairline borders, Primer accent blue (`#0969da`/`#2f81f7`), success green for Escaped JSON (`#1a7f37`/`#3fb950`), attention amber for Base64 (`#9a6700`/`#d29922`), danger/crimson for JWT (`#cf222e`/`#f85149`), system sans UI paired with JetBrains Mono / tabular monospace data, and explicit geometric badge/state labels alongside color.

STORY: On first glance the engineer sees a live webhook payload already unpacked three levels deep across Escaped JSON → Base64URL → HS256 JWT; editing any inner field or toggling a JWT signing strategy updates the outer raw JSON string immediately with lossless padding and formatting.

FIRST VIEWPORT: Full-height `100dvh` Primer header bar (brand mark, sample selector, Vim mode toggle, language switcher `zh-TW/EN/JA/KO`, light/dark theme toggle, copy/format actions) above a compact codec summary strip and a resizable 45/55 split workbench—left pane holds a CodeMirror 6 Raw JSON editor with real Vim keybindings; right pane holds the Recursive Strata Tree Inspector with search/filter, depth-stepped collapsible wrapper nodes, manual codec override/raw-lock controls, and inline JWT signature strategy bar (Keep / Clear `alg:none` / Web Crypto HS256 re-sign); bottom status bar shows AST sync latency, Vim mode indicator, and MCP Pages / Covpages links.

FORM: User-pinned GitHub Primer workbench combined with Candidate 3's elevation-strata depth rhythm and kept disciplines (action-color discipline, structural state encoding, full-viewport ownership); seed:61bed6d6fb0a4a91.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
