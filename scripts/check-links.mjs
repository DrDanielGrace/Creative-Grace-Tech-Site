/**
 * Link checker: verifies every internal href/src starting with "/"
 * in built HTML files resolves to a real file in dist/.
 */
import { readdirSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist', import.meta.url));

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(p);
    else if (entry.name.endsWith('.html')) yield p;
  }
}

function resolves(urlPath) {
  // strip query/hash
  const clean = decodeURIComponent(urlPath.split('#')[0].split('?')[0]);
  if (!clean || clean === '/') return true;
  const abs = join(root, clean);
  if (existsSync(abs)) return true;
  // directory routes -> index.html
  if (existsSync(join(abs, 'index.html'))) return true;
  // trailing-slash normalized
  if (existsSync(join(abs.replace(/\/$/, ''), 'index.html'))) return true;
  return false;
}

let checked = 0;
const failures = [];
const seen = new Set();

for (const file of walk(root)) {
  const html = await import('node:fs').then((fs) => fs.readFileSync(file, 'utf8'));
  const rel = file.slice(root.length);
  for (const m of html.matchAll(/(?:href|src)="(\/[^"#?]*)"/g)) {
    const u = m[1];
    if (u.startsWith('//')) continue;
    checked++;
    if (!seen.has(u) && !resolves(u)) {
      failures.push(`${rel} -> ${u}`);
      seen.add(u);
    }
  }
}

if (failures.length > 0) {
  console.error(`✗ ${failures.length} broken internal link(s):`);
  for (const f of failures) console.error('  ' + f);
  process.exit(1);
}
console.log(`✓ ${checked} internal link references checked — all resolve.`);
