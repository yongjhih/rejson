# rejson

[![Coverage](https://yongjhih.github.io/rejson/covpages/badge.svg)](https://yongjhih.github.io/rejson/covpages/)
[![MCP Pages: Connect](https://img.shields.io/badge/MCP%20Pages-Connect-238636?logo=github&logoColor=white)](https://yongjhih.github.io/ai-proxy/dashboard#add-url=https%3A%2F%2Fyongjhih.github.io%2Frejson%2Fmcp.html)
[![Devcontainer](https://img.shields.io/badge/devcontainer-ready-0969da.svg)](.devcontainer/README.md)
[![Docker](https://img.shields.io/badge/docker-wrapper-1f2328.svg)](Dockerfile)
[![shadcn/ui](https://img.shields.io/badge/shadcn%2Fui-Base%20UI-111827.svg)](components.json)

> **100% client-side recursive decoder & lossless bidirectional reverse-encoding editor.**  
> Accepts **JSON**, **YAML**, **TOML**, **CSV**, **TSV**, or standalone **JWT**, **URL**, and **Base64 / Base64URL** inputs, automatically detects nested inline encodings recursively, and propagates edits from deep leaf fields cleanly back up to the original outer format.

- **Web Workbench (GitHub Pages `/docs`)**: [https://yongjhih.github.io/rejson/](https://yongjhih.github.io/rejson/)
- **MCP Pages Endpoint**: [https://yongjhih.github.io/rejson/mcp.html](https://yongjhih.github.io/rejson/mcp.html)
- **Unit Test Coverage (Covpages)**: [https://yongjhih.github.io/rejson/covpages/](https://yongjhih.github.io/rejson/covpages/)

---

## Key Capabilities

- **Multi-Format Root & Lossless Wrapper AST**: Accepts **JSON**, **YAML**, **TOML**, **CSV**, **TSV**, and standalone bare **JWT**, **URL**, **Base64 / Base64URL** inputs. Preserves encoding metadata per detected node—codec type (`escaped-json`, `base64`, `base64url`, `jwt`, `url`, `yaml`, `toml`, `csv`, `tsv`, `raw`), Base64 padding (`=` vs unpadded), URL-safe vs standard alphabet (`-_` vs `+/`) and JSON indentation vs minification—so edits round-trip cleanly back to the original format.
- **Deterministic Detection Priority & Guardrails**:
  1. **JWT** (3 dot-separated parts whose first two Base64URL segments parse to JSON objects)
  2. **Escaped JSON** (strings starting with `{` or `[` parsing to object/array)
  3. **URL** (standard or percent-encoded URLs with query params/hash recursively decoded and losslessly re-encoded)
  4. **Base64 / Base64URL** (configurable minimum length threshold, default `>= 16`, valid UTF-8 printable text check, recursive re-inspection for nested JSON/JWT)
  5. **Inline Multiline TOML / TSV / CSV / YAML**
  - Clickable inline codec pills (`"key": [jwt] {` ↔ `"key": [jwt] "eyJ..."`) stay anchored in place for instant raw/decoded toggling, plus manual **Codec Override** in Tree mode.
- **Responsive Across Desktop, Surface Duo, Tablet & Mobile**: Adapts automatically to dual-screen foldables via CSS Viewport Segments (`horizontal-viewport-segments: 2` / `vertical-viewport-segments: 2`), tablets (`>= 768px` split), and phones (`< 768px` touch-friendly tabs with safe-area support).
- **JWT Reverse-Encoding Strategies**:
  - **Keep Original Signature**: Mutate payload claims while keeping the original third segment for test scripts or backend debugging.
  - **Clear / `alg:none`**: Automatically sets header `alg` to `"none"` and clears the signature (`header.payload.`).
  - **HS256 Live Re-sign**: Signs with browser/Node-native **Web Crypto API** (`crypto.subtle`, zero external crypto libraries). Secrets live strictly in volatile memory.
- **Vim Mode (Dual-Pane)**:
  - Left Raw JSON pane: Full CodeMirror 6 Vim mode (`NORMAL` / `INSERT` / `VISUAL`, `h/j/k/l`, `dd`, `yy`, `:w` to format).
  - Right Recursive Tree Inspector: `j`/`k` move focus, `h`/`l`/`za` collapse/expand, `gg`/`G` jump top/bottom, `e`/`Enter` edit focused leaf, `y` copy node, `/` filter search.
- **4-Language i18n**: Traditional Chinese (`繁體中文`), English (`EN`), Japanese (`日本語`), and Korean (`한국어`), plus **GitHub Primer** Light & Dark themes built on `shadcn/ui` (Base UI).
- **Zero-Leak Privacy**: Runs completely offline in your browser or local CLI—payloads and JWT secrets never leave your machine.

---

## CLI Usage

```bash
# Build the bundled Node.js CLI
npm run build:cli

# Inspect detected wrappers (with optional per-path codec overrides / raw-lock)
./bin/rejson sample webhook | ./bin/rejson inspect - --override '$.auth_token=raw'

# Recursively decode all detected layers
./bin/rejson decode payload.json

# Patch a 3-layer nested JWT claim and losslessly reverse-encode up to root JSON
./bin/rejson patch payload.json \
  --path '$.envelope.session_b64.access_token.$payload.role' \
  --value 'super_admin' \
  --jwt-strategy hs256 \
  --jwt-secret 'local-dev-secret'

# Re-sign a standalone JWT with HS256 or clear to alg:none
./bin/rejson sign-jwt "$TOKEN" --secret 'local-dev-secret'
./bin/rejson sign-jwt "$TOKEN" --none
```

---

## Docker Wrapper & DevContainer

Run the CLI in an isolated container (supports both Docker and Podman):

```bash
./docker-wrapper sample webhook | ./docker-wrapper inspect -
./docker-wrapper --rebuild decode payload.json
```

Or open the repository in VS Code / GitHub Codespaces using [`.devcontainer/devcontainer.json`](.devcontainer/devcontainer.json).

---

## Agent Skill & MCP Pages

- **Agent Skill**: See [`skills/rejson/SKILL.md`](skills/rejson/SKILL.md) for CLI, Docker wrapper, and WebMCP usage instructions.
- **MCP Pages**: Connect the static GitHub Pages endpoint to your local `ai-proxy` relay:

```bash
npx ai-proxy add https://yongjhih.github.io/rejson/mcp.html --name rejson
```

Verify static compliance at any time:

```bash
ai-proxy doctor --dir docs
```

---

## Development & Testing

```bash
npm install
npm run dev           # Start Vite dev server on http://localhost:5173
npm test              # Run Vitest unit tests
npm run test:coverage # Generate V8 LCOV coverage report (coverage/lcov.info)
npm run build         # Build /docs static site, public/mcp-engine.mjs, and dist/cli.mjs
```
