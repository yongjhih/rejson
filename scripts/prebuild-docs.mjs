import fs from 'node:fs';
import path from 'node:path';

// Clean only Vite's docs/assets directory before build so docs/covpages, docs/web, and docs/mcp.html stay intact
const assetsDir = path.resolve(process.cwd(), 'docs/assets');
if (fs.existsSync(assetsDir)) {
  fs.rmSync(assetsDir, { recursive: true, force: true });
}
