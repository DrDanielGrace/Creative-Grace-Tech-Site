/**
 * Unit test for functions/api/telemetry.ts
 * Typechecks with tsc --noEmit, bundles with esbuild (same bundler
 * Cloudflare Pages uses — inlines the services.json import), imports
 * it, and invokes onRequestGet against mocked fetch responses:
 * all-200, mixed 502, and timeouts.
 */
import { execSync } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const outDir = mkdtempSync(join(tmpdir(), 'cg-telemetry-'));

execSync(
  `npx tsc functions/api/telemetry.ts --noEmit --module esnext --target es2022 --moduleResolution bundler --strict --skipLibCheck --resolveJsonModule`,
  { cwd: repoRoot, stdio: 'pipe' },
);
console.log('tsc --noEmit typecheck: clean');

execSync(
  `npx esbuild functions/api/telemetry.ts --bundle --format=esm --platform=neutral --outfile="${join(outDir, 'telemetry.mjs')}"`,
  { cwd: repoRoot, stdio: 'pipe' },
);

const modPath = join(outDir, 'telemetry.mjs');
if (!existsSync(modPath)) {
  console.error('esbuild did not emit telemetry.mjs');
  process.exit(1);
}
const { onRequestGet } = await import(pathToFileURL(modPath).href);

const realFetch = globalThis.fetch;
let passed = 0;
let failed = 0;

function assert(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.error(`  ✗ ${name} ${extra}`); }
}

function mockFetch(handler) {
  globalThis.fetch = async (url, init) => handler(url, init);
}

console.log('Scenario 1: all probes return 200');
mockFetch(async (url) => {
  await new Promise((r) => setTimeout(r, 15));
  return new Response('{"ok":true}', { status: 200 });
});
let res = await onRequestGet();
let body = await res.json();
assert('status 200', res.status === 200);
assert('cache-control has max-age=60, s-maxage=60, stale-while-revalidate=300',
  /max-age=60/.test(res.headers.get('cache-control')) &&
  /s-maxage=60/.test(res.headers.get('cache-control')) &&
  /stale-while-revalidate=300/.test(res.headers.get('cache-control')));
assert('content-type json', /application\/json/.test(res.headers.get('content-type')));
assert('checkedAt is ISO', !Number.isNaN(Date.parse(body.checkedAt)));
for (const id of ['cgtrivia', 'jury', 'hackathon', 'aerospace']) {
  assert(`${id} live with latencyMs`,
    body.services[id]?.status === 'live' && typeof body.services[id]?.latencyMs === 'number');
}
assert('testnet static (never fetched)', body.services.testnet?.status === 'static');
assert('poa static (never fetched)', body.services.poa?.status === 'static');

console.log('Scenario 2: mixed 502 + 404');
mockFetch(async (url) => {
  if (url.includes('cgtrivia')) return new Response('bad gateway', { status: 502 });
  if (url.includes('jury')) return new Response('{}', { status: 200 });
  return new Response('nope', { status: 404 });
});
res = await onRequestGet();
body = await res.json();
assert('cgtrivia degraded with HTTP 502 detail',
  body.services.cgtrivia?.status === 'degraded' && body.services.cgtrivia.detail === 'HTTP 502');
assert('jury still live', body.services.jury?.status === 'live');
assert('hackathon degraded HTTP 404', body.services.hackathon?.status === 'degraded');
assert('aerospace degraded HTTP 404', body.services.aerospace?.status === 'degraded');
assert('still HTTP 200 overall', res.status === 200);

console.log('Scenario 3: network failures & abort');
mockFetch(async (url, init) => {
  if (url.includes('hackathon')) {
    // hang until the function's AbortSignal.timeout(4500) fires;
    // ref'd fallback timer keeps the event loop alive until it does.
    return await new Promise((_, reject) => {
      const keepAlive = setTimeout(
        () => reject(new DOMException('The operation timed out', 'TimeoutError')),
        4700,
      );
      init?.signal?.addEventListener('abort', () => {
        clearTimeout(keepAlive);
        reject(new DOMException('The operation timed out', 'TimeoutError'));
      });
    });
  }
  throw new TypeError('fetch failed');
});
res = await onRequestGet();
body = await res.json();
assert('overall still 200', res.status === 200);
assert('hackathon degraded (4500ms timeout detail)',
  body.services.hackathon?.status === 'degraded' && /timeout 4500ms/.test(body.services.hackathon.detail ?? ''));
assert('cgtrivia degraded (unreachable)', body.services.cgtrivia?.status === 'degraded');
assert('aerospace degraded (unreachable)', body.services.aerospace?.status === 'degraded');
assert('testnet still static', body.services.testnet?.status === 'static');
assert('poa still static', body.services.poa?.status === 'static');

globalThis.fetch = realFetch;
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
