# rejson DevContainer

Open this repository in VS Code or GitHub Codespaces with Dev Containers enabled to get a pre-configured Node.js 22 environment for developing and building `rejson`.

## Included Setup

- **Base image:** `mcr.microsoft.com/devcontainers/javascript-node:1-22-bookworm`
- **Forwarded port:** `5173` (Vite dev server)
- **Post-create hook:** `npm ci && npm run build`
- **Extensions:** ESLint, Prettier, Vitest Explorer, Tailwind CSS IntelliSense

## Quick Commands

```bash
npm run dev           # Start Vite dev server on :5173
npm test              # Run Vitest unit tests
npm run test:coverage # Run tests with V8 LCOV coverage
npm run build         # Build /docs static site, MCP engine, and CLI bundle
./bin/rejson --help   # Run the bundled CLI
```
