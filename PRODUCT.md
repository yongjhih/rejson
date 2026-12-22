# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Vite + React 19 + TypeScript + Tailwind CSS v4 + shadcn/ui (Base UI), static production build outputting to `/docs` for GitHub Pages. Companion Node.js CLI bundled with esbuild (`dist/cli.mjs` + `bin/rejson`), Vitest + V8 coverage (`covpages`), MCP Pages (`docs/mcp.html` + `docs/web/*.mjs`), `.devcontainer`, `Dockerfile`, `docker-wrapper`, and `skills/rejson/SKILL.md`.

## Users

Backend, frontend, full-stack, QA, and security engineers debugging API responses, webhook payloads, structured logs, and OAuth/OIDC tokens. They frequently encounter JSON strings containing escaped JSON, JWTs, or Base64/Base64URL payloads nested multiple levels deep, and need to inspect and modify inner fields while re-encoding back to a valid outer JSON string without leaking sensitive production data to third-party servers.

## Product Purpose

`rejson` is a 100% client-side, zero-backend recursive JSON decoder and bidirectional reverse-encoding editor. It automatically detects and unpacks inline Escaped JSON, JWTs, and Base64/Base64URL values inside any JSON document, preserves each layer's exact encoding metadata in a lossless wrapper AST, and lets engineers edit deep leaf nodes while synchronously re-encoding changes all the way back up to the root raw JSON string.

## Positioning

Unlike one-way decoding pipelines (CyberChef), read-only viewers (JSON Hero), standard tree editors (jsoneditor.io), or single-token tools (jwt.io), `rejson` combines recursive multi-layer detection with a lossless wrapper AST so every inner edit propagates deterministically back to the outer encoded string—preserving Base64 padding, URL-safe alphabets, JSON formatting/minification, and explicit JWT signing strategies (keep original signature, clear / `alg: none`, or live Web Crypto HS256 re-signing).

## Operating Context

- Runs completely offline/client-side in the browser (deployed via GitHub Pages `/docs`); pasted payloads never leave the browser.
- Multilingual UI supporting Traditional Chinese (`zh-TW`), English (`en`), Japanese (`ja`), and Korean (`ko`), defaulting from browser locale with instant manual switcher, plus realistic developer debugging sample payloads.
- Toggleable **Vim mode** supporting real Vim keybindings in the Raw JSON editor (`NORMAL` / `INSERT` / `VISUAL` / Ex commands like `:w`) and Vim-style keyboard navigation (`j`/`k`/`h`/`l`, `gg`/`G`, `za` fold toggle, `e`/`Enter` edit, `y` copy, `/` filter) in the Recursive Tree Inspector.
- Also ships as a composable CLI (`rejson`), agent skill (`skills/rejson/SKILL.md`), container wrapper (`docker-wrapper` + `Dockerfile`), `.devcontainer`, coverage site (`docs/covpages/`), and WebMCP endpoint (`docs/mcp.html`).

## Capabilities and Constraints

- **Lossless Wrapper AST**: Every detected string node retains metadata (`escaped-json`, `base64`, `base64url`, `jwt`, `raw`) plus format details (`hasPadding`, `isUrlSafe`, `indent` / `minified`, `jwtSignatureMode`, `jwtOriginalSignature`, `jwtSecret`, `jwtHeader`, `jwtPayload`).
- **Deterministic Detection Priority & Guardrails**: JWT (3 dot-separated parts with valid Base64URL JSON object header & payload) → Escaped JSON (starts with `{` or `[` and parses to object/array) → Base64 / Base64URL (minimum length threshold default ≥ 16, valid charset, valid UTF-8 without binary/control gibberish, recursively checked for nested JSON/JWT/Base64). Users can manually override any field's codec type or lock it as plain text (`raw`) to eliminate false positives.
- **Bidirectional Single-State Sync**: Raw JSON editor on the left and recursive expandable tree/inspector editor on the right. Editing any inner leaf or metadata option walks up the wrapper chain to re-encode the root JSON string immediately without fragile diff algorithms.
- **JWT Reverse-Encoding Strategies**:
  1. Keep original signature (inspect/mutate payload for test scripts or backend debugging)
  2. Clear signature / set `alg: "none"`
  3. Live HS256 re-signing via browser-native Web Crypto API (zero external crypto dependencies)
- **Strict Privacy**: Zero analytics, zero backend API calls, zero storage of secrets/tokens in shared origin storage.
- **UI Framework Constraint**: Built on `shadcn/ui` (Base UI primitives) with semantic Tailwind CSS v4 tokens, compliant with Impeccable craft standards and `impeccable detect`.

## Brand Commitments

- Name: `rejson`
- Visual direction: GitHub Primer-inspired light/dark developer workbench aesthetic (clean canvas/subtle neutrals, crisp 1px borders, Primer semantic status accents, tabular monospace precision) implemented via `shadcn/ui` (Base UI) semantic tokens.
- UI languages: Traditional Chinese (`zh-TW`), English (`en`), Japanese (`ja`), and Korean (`ko`).
- Editor interaction: Toggleable Vim mode across Raw JSON editor and Recursive Tree Inspector.
- Component foundation: `shadcn/ui` (Base UI).

## Evidence on Hand

- Built-in synthetic debugging payloads (API Gateway webhook with nested escaped JSON + Base64 envelope + HS256 JWT; OIDC auth exchange payload; multi-layer encoded event log), clearly labeled as sample data.
- No commercial claims, customer logos, or external benchmarks exist and none shall be fabricated.

## Product Principles

1. **Lossless Round-Trip Fidelity**: Never silently corrupt outer formatting, padding, URL-safety, or unrelated fields when editing a nested value.
2. **Transparent Encoding Provenance**: Every unwrapped layer visibly exposes its codec type, nesting depth, and encoding metadata, with instant manual override to plain text or another codec.
3. **Zero-Leak Local Execution**: Everything—including HS256 HMAC signing—runs natively in the browser (or local CLI) with zero external transmission.
4. **Immediate Developer Utility**: Load ready-to-use with realistic sample payloads, keyboard-friendly navigation, copy/export actions, and crisp error recovery.

## Accessibility & Inclusion

- Semantic HTML, keyboard-accessible tree expansion/editing, high-contrast light and dark modes, visible focus rings, proper ARIA labels on all icon-only controls, and `prefers-reduced-motion` compliance.
