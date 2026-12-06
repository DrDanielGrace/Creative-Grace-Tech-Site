/**
 * Renders the 1200x630 Open Graph banner to public/images/creative-grace-og.png
 * using Playwright (reused from the sibling project install).
 */
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire('/Users/danielgrace/Documents/Software Engineering/Paseo Agents Meetup/package.json');
const { chromium } = require('playwright');

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'public/images/creative-grace-og.png');

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  * { margin: 0; box-sizing: border-box; }
  body {
    width: 1200px; height: 630px; overflow: hidden;
    background: #11151D;
    font-family: 'Avenir Next', 'Segoe UI', system-ui, -apple-system, sans-serif;
    position: relative;
    color: #EDEAE2;
  }
  .orbit { position: absolute; inset: 0; }
  .inner {
    position: relative;
    height: 100%;
    padding: 72px 80px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .brand-row { display: flex; align-items: center; gap: 26px; }
  .mark { width: 96px; height: 96px; }
  .brand-name {
    font-size: 76px;
    font-weight: 800;
    letter-spacing: -0.02em;
    line-height: 1.02;
  }
  .brand-name .gold { color: #FFD466; }
  .mid { max-width: 760px; }
  .tagline {
    font-size: 44px;
    font-weight: 700;
    line-height: 1.14;
    letter-spacing: -0.01em;
    color: #C9D4F2;
  }
  .tagline .accent { color: #7E9BEE; }
  .foot {
    display: flex;
    align-items: center;
    gap: 18px;
    font-family: 'SF Mono', 'JetBrains Mono', ui-monospace, Menlo, monospace;
    font-size: 22px;
    color: #8B94A7;
    letter-spacing: 0.02em;
  }
  .foot .dot { color: #FFD466; }
  .beacon { position: absolute; right: 150px; top: 292px; }
</style></head><body>
<svg class="orbit" width="1200" height="630" viewBox="0 0 1200 630" fill="none">
  <!-- concentric orbital arcs, Lagos reticle on the right -->
  <g stroke="#3557B7" stroke-opacity="0.28">
    <circle cx="880" cy="315" r="120" stroke-dasharray="3 9"/>
    <circle cx="880" cy="315" r="200" stroke-dasharray="3 11"/>
    <circle cx="880" cy="315" r="290" stroke-dasharray="3 13"/>
    <circle cx="880" cy="315" r="390" stroke-dasharray="3 15"/>
  </g>
  <g stroke="#3E5DAE" stroke-opacity="0.22">
    <line x1="880" y1="0" x2="880" y2="630"/>
    <line x1="620" y1="315" x2="1200" y2="315"/>
    <ellipse cx="880" cy="315" rx="290" ry="96"/>
    <ellipse cx="880" cy="315" rx="290" ry="200"/>
  </g>
  <!-- beacons -->
  <circle cx="880" cy="315" r="7" fill="#FFD466"/>
  <circle cx="880" cy="315" r="14" fill="none" stroke="#FFD466" stroke-opacity="0.5"/>
  <circle cx="880" cy="315" r="24" fill="none" stroke="#FFD466" stroke-opacity="0.22"/>
  <circle cx="997" cy="232" r="4.5" fill="#7E9BEE"/>
  <circle cx="720" cy="390" r="4" fill="#7E9BEE"/>
  <circle cx="1080" cy="420" r="3.5" fill="#7E9BEE"/>
  <circle cx="655" cy="220" r="3" fill="#FFD466" fill-opacity="0.7"/>
  <!-- corner coordinates -->
  <text x="1180" y="604" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="15" fill="#5B6478" letter-spacing="1">6.52°N, 3.38°E</text>
</svg>
<div class="inner">
  <div class="brand-row">
    <svg class="mark" viewBox="0 0 64 64">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#4168D6"/>
          <stop offset="0.52" stop-color="#3557B7"/>
          <stop offset="1" stop-color="#223B89"/>
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="16" fill="url(#g)"/>
      <text x="32" y="42" font-family="system-ui, sans-serif" font-size="30" font-weight="800" fill="#F4F1EB" text-anchor="middle">CG</text>
      <circle cx="50" cy="14" r="5" fill="#FFD466"/>
    </svg>
    <div class="brand-name">Creative <span class="gold">Grace</span></div>
  </div>
  <div class="mid">
    <div class="tagline">Flight software &amp; <span class="accent">reliable systems</span>, built in Lagos.</div>
  </div>
  <div class="foot">
    <span>Lagos, Nigeria</span><span class="dot">·</span>
    <span>creativegrace.tech</span><span class="dot">·</span>
    <span>aerospace software built in Africa</span>
  </div>
</div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html, { waitUntil: 'load' });
await page.waitForTimeout(400);
await page.screenshot({ path: OUT, clip: { x: 0, y: 0, width: 1200, height: 630 } });
await browser.close();

const { readFileSync } = await import('node:fs');
const buf = readFileSync(OUT);
const w = buf.readUInt32BE(16);
const h = buf.readUInt32BE(20);
console.log(`wrote ${OUT} (${w}x${h}, ${buf.length} bytes)`);
if (w !== 1200 || h !== 630) {
  console.error('BAD DIMENSIONS');
  process.exit(1);
}
