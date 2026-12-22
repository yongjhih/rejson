import fs from 'node:fs';
import path from 'node:path';

const docsDir = path.resolve(process.cwd(), 'docs');
fs.mkdirSync(docsDir, { recursive: true });

// Ensure GitHub Pages serves underscore/dot assets cleanly
fs.writeFileSync(path.join(docsDir, '.nojekyll'), '');

// Mirror index.html as 404.html for clean SPA fallback on GitHub Pages
const indexPath = path.join(docsDir, 'index.html');
const fallbackPath = path.join(docsDir, '404.html');
if (fs.existsSync(indexPath)) {
  fs.copyFileSync(indexPath, fallbackPath);
}

console.log('Postbuild docs complete: ensured docs/.nojekyll and docs/404.html');
