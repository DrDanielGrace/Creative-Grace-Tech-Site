/**
 * Playwright verification for the built site at http://127.0.0.1:4321
 * Reuses the playwright install from the sibling project (no new download).
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire('/Users/danielgrace/Documents/Software Engineering/Paseo Agents Meetup/package.json');
const { chromium } = require('playwright');

const BASE = 'http://127.0.0.1:4321';
const SHOTS = '/tmp/cg-site-verify';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
mkdirSync(SHOTS, { recursive: true });

let passed = 0;
let failed = 0;
const assert = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.error(`  ✗ ${name} ${extra}`); }
};

// Local preview has no Cloudflare Function — /api/telemetry 404s are EXPECTED.
const isExpected = (t) => /api\/telemetry/.test(t) || /Failed to load resource.*404/.test(t);

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  colorScheme: 'dark',
  permissions: ['clipboard-read', 'clipboard-write'],
});

const consoleErrors = [];
const pageErrors = [];
function watch(p) {
  p.on('console', (msg) => {
    if (msg.type() === 'error' && !isExpected(msg.text())) consoleErrors.push(msg.text());
  });
  p.on('pageerror', (err) => pageErrors.push(String(err)));
}

const page = await ctx.newPage();
watch(page);
await page.addInitScript(() => { history.scrollRestoration = 'manual'; });

// ---------- 0. Voice scan: zero em-dashes & banned buzzwords in dist HTML + llms.txt ----------
console.log('== Voice scan (em-dash + buzzword hygiene) ==');
{
  const htmlFiles = [];
  const walk = (dir) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (f.endsWith('.html')) htmlFiles.push(p);
    }
  };
  walk(join(ROOT, 'dist'));
  const texts = htmlFiles.map((f) => readFileSync(f, 'utf8'));
  texts.push(readFileSync(join(ROOT, 'dist/llms.txt'), 'utf8'));
  texts.push(readFileSync(join(ROOT, 'dist/registry.json'), 'utf8'));
  texts.push(readFileSync(join(ROOT, 'dist/tokens/cg-tokens.css'), 'utf8'));
  texts.push(readFileSync(join(ROOT, 'dist/brand/creative-grace-script.svg'), 'utf8'));
  texts.push(readFileSync(join(ROOT, 'dist/brand/creative-grace-studios.svg'), 'utf8'));
  assert('no unexpanded data placeholders', texts.every(t => !t.includes('{{trivia')));
  const dashHits = texts.filter((t) => t.includes('—')).length;
  const buzzRe = /mission-driven|trajectory|bespoke|rigor|craftsmanship/i;
  const buzzHits = texts.filter((t) => buzzRe.test(t)).length;
  const soloRe = /\bsolo\b|\balone\b|\bi build\b|inside knowledge|\$7,250 gensyn arena result|on-chain poa payouts|indigenous satellite|7-\d+ year course/i;
  const soloHits = texts.filter((t) => soloRe.test(t)).length;
  assert(`zero em-dashes across ${htmlFiles.length} pages + llms.txt`, dashHits === 0, `${dashHits} files`);
  assert('zero banned buzzwords across dist + llms.txt', buzzHits === 0, `${buzzHits} files`);
  assert('zero solo/first-person/stale phrasing across dist + llms.txt', soloHits === 0, `${soloHits} files`);
  // mercor-daemon removed: no route, no card
  assert('mercor-daemon removed from build', !existsSync(join(ROOT, 'dist/work/mercor-daemon/index.html')));
  // Quick Pitch keeps testnet/poa out: they live on /systems and the project grid only.
  // The command palette's search index legitimately still lists them, so scope the
  // check to rendered page content with the palette removed.
  const gq = await ctx.newPage();
  watch(gq);
  await gq.goto(BASE + '/grants', { waitUntil: 'domcontentloaded' });
  const grantsHtml = await gq.evaluate(() => {
    document.getElementById('cmd-palette')?.remove();
    document.getElementById('cmd-index')?.remove();
    document.querySelector('.site-nav')?.remove();
    document.querySelector('.site-footer')?.remove();
    return document.body.innerHTML;
  });
  await gq.close();
  const grantsInfraRe = /testnet\.creativegrace\.tech|poa\.creativegrace\.tech|170-bot|170 agents|150\+ agents|all in public repos/i;
  assert('/grants Quick Pitch has zero testnet/poa/fleet refs', !grantsInfraRe.test(grantsHtml), grantsInfraRe.exec(grantsHtml)?.[0]);
  assert('/grants includes Concordium', /concordium/i.test(grantsHtml));
}

// ---------- 0c. Zero-leak scan: no internal infra terms anywhere in dist/ or llms.txt ----------
console.log('== Zero-leak scan (infra terms banned from build output) ==');
{
  const textExts = new Set(['.html', '.css', '.js', '.mjs', '.txt', '.svg', '.json', '.xml', '.md']);
  const files = [];
  const walkAll = (dir) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walkAll(p);
      else if (textExts.has(f.slice(f.lastIndexOf('.'))) || f === '_redirects') files.push(p);
    }
  };
  walkAll(join(ROOT, 'dist'));
  const stripGeometry = (t) => t.replace(/\s(?:d|points)="[^"]*"/g, ' ');
  const forbidden = [
    { name: '170', re: /(?<![\d,.])170(?!\d)/ },
    { name: '70/70/30', re: /70\/70\/30/ },
    { name: '3 clouds', re: /3 clouds/i },
    { name: 'Contabo', re: /Contabo/i },
    { name: 'Oracle', re: /Oracle/i },
    { name: 'Azure', re: /Azure/i },
    { name: 'AWS', re: /\bAWS\b/ },
    { name: '77.216.164.85', re: /77\.216\.164\.85/ },
    { name: '92.5.113.25', re: /92\.5\.113\.25/ },
    { name: '247KB', re: /247\s?KB/i },
    { name: 'Faucet Sniper', re: /Faucet Sniper/i },
    { name: 'Voucher Spender', re: /Voucher Spender/i },
    { name: 'Gateway Enrollment', re: /Gateway Enrollment/i },
    { name: 'Scout', re: /\bScout\b/ },
    { name: 'em dash', re: /—/ },
    { name: 'buzzword', re: /\b(delve|unlock|seamless|cutting-edge|empower|revolutionize|tapestry|next-gen|mission-driven|trajectory|bespoke|rigor|craftsmanship)\b/i },
    { name: 'solo/alone', re: /\b(solo|alone|I build|inside knowledge)\b/i },
  ];
  const leaks = [];
  for (const f of files) {
    const text = stripGeometry(readFileSync(f, 'utf8'));
    for (const { name, re } of forbidden) {
      if (re.test(text)) leaks.push(`${f.replace(ROOT, '')}: ${name}`);
    }
  }
  assert(`zero infra leaks across ${files.length} built files + llms.txt`, leaks.length === 0, leaks.join(' | '));
}

// ---------- 0b. OG meta + og image dimensions ----------
console.log('== OG meta & banner ==');
{
  const ogP = await ctx.newPage();
  watch(ogP);
  await ogP.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  const meta = await ogP.evaluate(() => {
    const g = (sel) => document.querySelector(sel)?.getAttribute('content') ?? null;
    return {
      site: g('meta[property="og:site_name"]'),
      img: g('meta[property="og:image"]'),
      w: g('meta[property="og:image:width"]'),
      h: g('meta[property="og:image:height"]'),
      alt: g('meta[property="og:image:alt"]'),
      card: g('meta[name="twitter:card"]'),
      timg: g('meta[name="twitter:image"]'),
    };
  });
  assert('og:site_name = Creative Grace', meta.site === 'Creative Grace', meta.site);
  assert('og:image absolute URL', meta.img === 'https://creativegrace.tech/images/creative-grace-og.png', meta.img);
  assert('og:image:width=1200 + height=630', meta.w === '1200' && meta.h === '630', `${meta.w}x${meta.h}`);
  assert('twitter:card=summary_large_image', meta.card === 'summary_large_image', meta.card);
  assert('twitter:image set', meta.timg === 'https://creativegrace.tech/images/creative-grace-og.png', meta.timg);
  await ogP.close();
  const ogBuf = readFileSync(join(ROOT, 'dist/images/creative-grace-og.png'));
  assert('dist og PNG is exactly 1200x630', ogBuf.readUInt32BE(16) === 1200 && ogBuf.readUInt32BE(20) === 630,
    `${ogBuf.readUInt32BE(16)}x${ogBuf.readUInt32BE(20)}`);
}

// ---------- 0d. Brand assets, ecosystem tokens, registry, orphan images ----------
console.log('== Brand assets, tokens & registry ==');
{
  for (const f of [
    'public/brand/creative-grace-script.svg',
    'public/brand/creative-grace-studios.svg',
    'public/brand/cg-mark.svg',
    'public/favicon.svg',
  ]) {
    const p = join(ROOT, f);
    const ok = existsSync(p) && statSync(p).size < 50 * 1024 && readFileSync(p, 'utf8').includes('<svg');
    assert(`${f} exists, valid svg <50KB`, ok, existsSync(p) ? `${statSync(p).size}B` : 'missing');
  }
  for (const f of ['creative-grace-script.svg', 'creative-grace-studios.svg']) {
    const t = readFileSync(join(ROOT, 'public/brand', f), 'utf8');
    assert(`${f} uses currentColor + evenodd`, t.includes('fill="currentColor"') && t.includes('fill-rule="evenodd"'));
  }
  // every file in public/images must be referenced somewhere in dist
  const distText = [];
  const collect = (dir) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) collect(p);
      else if (/\.(html|css|js|mjs|txt|json|svg|xml)$/.test(f) || f === '_redirects' || f === '_headers') distText.push(readFileSync(p, 'utf8'));
    }
  };
  collect(join(ROOT, 'dist'));
  const corpus = distText.join('\n');
  const orphans = readdirSync(join(ROOT, 'public/images')).filter(
    (img) => !corpus.includes(`images/${img}`),
  );
  assert('zero orphaned files in public/images', orphans.length === 0, orphans.join(','));
}
{
  const tok = await fetch(`${BASE}/tokens/cg-tokens.css`);
  const tokText = await tok.text();
  assert('/tokens/cg-tokens.css returns HTTP 200', tok.status === 200, String(tok.status));
  for (const t of ['--r-shell', '--r-card', '--r-inner', '--cg-cobalt-500', '--cg-gold-300', 'tabular-nums']) {
    assert(`tokens css defines ${t}`, tokText.includes(t));
  }
  const reg = await fetch(`${BASE}/registry.json`);
  const regText = await reg.text();
  assert('/registry.json returns HTTP 200', reg.status === 200, String(reg.status));
  let regJson = null;
  try { regJson = JSON.parse(regText); } catch (e) {}
  assert('registry.json is valid JSON', regJson !== null);
  if (regJson) {
    assert('registry schemaVersion 1.0', regJson.schemaVersion === '1.0');
    assert('registry has 16 projects', regJson.projects?.length === 16, String(regJson.projects?.length));
    assert('registry has 6 categories', regJson.categories?.length === 6, String(regJson.categories?.length));
    assert('registry categories filterUrl use /work?cat=', regJson.categories?.every((c) => c.filterUrl === `https://creativegrace.tech/work?cat=${c.id}#projects`), JSON.stringify(regJson.categories?.map((c) => c.filterUrl)));
    assert('registry has 7 universe entries (hub + 6 services)', regJson.universe?.length === 7, String(regJson.universe?.length));
    const assets = regJson.brand?.assets ?? {};
    const badAssets = Object.entries(assets).filter(([, v]) => typeof v !== 'string' || !/^https:\/\/creativegrace\.tech\//.test(v));
    assert('registry asset URLs are valid absolute https', badAssets.length === 0, JSON.stringify(badAssets));
    assert('registry lists Hackathon Command Center', regJson.universe?.some((u) => u.id === 'hackathon' && u.url === 'https://hackathon.creativegrace.tech'));
    assert('registry has 4 universe groups', regJson.universeGroups?.length === 4, String(regJson.universeGroups?.length));
    const flat = (regJson.universeGroups ?? []).flatMap((g) => g.items.map((i) => i.url));
    for (const u of [
      'https://cgtrivia.creativegrace.tech',
      'https://jury.creativegrace.tech',
      'https://hackathon.creativegrace.tech',
      'https://hackathon.creativegrace.tech/concordium',
      'https://hackathon.creativegrace.tech/delphi',
      'https://hackathon.creativegrace.tech/runwayguard/',
      'https://hackathon.creativegrace.tech/holdshort-sol/',
      'https://aerospace.creativegrace.tech',
      'https://testnet.creativegrace.tech',
      'https://poa.creativegrace.tech',
      'https://creativegrace.tech/work',
      'https://creativegrace.tech/lab',
      'https://creativegrace.tech/systems',
      'https://creativegrace.tech/grants',
      'https://creativegrace.tech/contact',
      'https://creativegrace.tech/registry.json',
    ]) assert(`registry group item ${u}`, flat.includes(u));
  }
}

async function setTheme(p, theme) {
  await p.evaluate((t) => {
    const fn = (window).__cgSetTheme;
    if (typeof fn === 'function') fn(t);
    else {
      try { localStorage.setItem('cg-theme', t); } catch (e) {}
      document.documentElement.dataset.theme = t;
    }
  }, theme);
}

// Scroll through page so IntersectionObserver reveals all [data-reveal] before capture
async function settleScroll(p) {
  await p.evaluate(async () => {
    await new Promise((res) => {
      let y = 0;
      const step = () => {
        y += 600;
        window.scrollTo({ top: y, behavior: 'instant' });
        if (y < document.documentElement.scrollHeight) setTimeout(step, 50);
        else res();
      };
      step();
    });
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  await p.waitForTimeout(500);
}

// ---------- 1. Page loads, console & pageerror hygiene ----------
console.log('== Page loads: console & pageerror check ==');
for (const p of ['/', '/work', '/lab', '/systems', '/grants', '/contact', '/work/skypass', '/work/cg-trivia', '/work/concordium-trusted-agents']) {
  await page.goto(BASE + p, { waitUntil: 'networkidle' });
}
await page.goto(BASE + '/work/concordium-trusted-agents', { waitUntil: 'domcontentloaded' });
const concLink = await page.evaluate(() => ({
  live: !!document.querySelector('a[href="https://hackathon.creativegrace.tech/concordium"]'),
  title: document.querySelector('h1')?.textContent ?? '',
  terminal: (document.querySelector('.terminal, .card-slot-media, pre')?.textContent ?? '').includes('402'),
}));
assert('concordium case page links live console', concLink.live && /Concordium Trusted Agents/.test(concLink.title), JSON.stringify(concLink));
assert('concordium case page shows 402 terminal preview', concLink.terminal);
assert('zero pageerrors across all routes', pageErrors.length === 0, pageErrors.join(' | '));
assert(
  'zero unexpected console errors (only /api/telemetry 404 ignored)',
  consoleErrors.length === 0,
  consoleErrors.join(' | '),
);

// ---------- 2. Images ----------
console.log('== Images ==');
for (const imgRoute of ['/', '/work']) {
  await page.goto(BASE + imgRoute, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async () => {
    await new Promise((resolve) => {
      let y = 0;
      const step = () => {
        y += 700;
        window.scrollTo({ top: y, behavior: 'instant' });
        if (y < document.documentElement.scrollHeight) setTimeout(step, 60);
        else resolve();
      };
      step();
    });
  });
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(800);
  const brokenImgs = await page.$$eval('img', (imgs) =>
    imgs
      .filter((i) => !i.closest('[hidden]')) // lazy imgs inside hidden flagship-collapsed cards intentionally never fetch
      .filter((i) => !(i.complete && i.naturalWidth > 0))
      .map((i) => i.getAttribute('src')),
  );
  assert(`all visible <img> loaded on ${imgRoute} (complete && naturalWidth>0)`, brokenImgs.length === 0, brokenImgs.join(','));
}
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await setTheme(page, 'dark');
const brandBox = await page.evaluate(() => {
  const nav = document.querySelector('.brand .cg-brand')?.getBoundingClientRect();
  const foot = document.querySelector('.footer-wordmark')?.getBoundingClientRect();
  const studioHeading = document.querySelector('.cg-home .studio-copy h2')?.getBoundingClientRect();
  const color = getComputedStyle(document.querySelector('.brand .cg-brand')).color;
  return { nav, foot, studioHeading, color };
});
assert('nav calligraphy svg has non-zero box', brandBox.nav && brandBox.nav.width > 40 && brandBox.nav.height > 8, JSON.stringify(brandBox.nav));
assert('footer calligraphy svg has non-zero box', brandBox.foot && brandBox.foot.width > 100, JSON.stringify(brandBox.foot));
assert('home studio heading has non-zero box', brandBox.studioHeading && brandBox.studioHeading.width > 80, JSON.stringify(brandBox.studioHeading));
assert('nav calligraphy uses dark-theme ink color', /\(244, 241, 235\)/.test(brandBox.color), brandBox.color);

// ---------- 3. Overflow + svc-host geometry at 4 widths ----------
console.log('== Overflow & telemetry hostname geometry (375/768/1024/1440, dark+light) ==');
for (const w of [375, 768, 1024, 1440]) {
  const vp = await ctx.newPage();
  watch(vp);
  await vp.setViewportSize({ width: w, height: 844 });
  for (const theme of ['dark', 'light']) {
    await vp.goto(BASE + '/systems', { waitUntil: 'domcontentloaded' });
    await setTheme(vp, theme);
    const geo = await vp.evaluate(() => {
      const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
      const hosts = Array.from(document.querySelectorAll('.svc-host')).map((el) => ({
        clipped: el.scrollWidth > el.clientWidth + 1,
        wrapped: el.scrollHeight > el.clientHeight + 3,
        ws: getComputedStyle(el).whiteSpace,
        text: el.textContent.trim(),
      }));
      return { overflow, hosts };
    });
    assert(`no horizontal overflow @ ${w}px ${theme}`, !geo.overflow);
    const bad = geo.hosts.filter((h) => h.clipped || h.wrapped);
    assert(`all ${geo.hosts.length} .svc-host single-line & unclipped @ ${w}px ${theme}`, bad.length === 0, JSON.stringify(bad.map((b) => b.text)));
  }
  await vp.close();
}

// ---------- 3b. Homepage (/): accordion, lesson, studio toggle, lazy media, overflow, VT, no-JS ----------
console.log('== Homepage (/): interactive checks & screenshots ==');
{
  const hm = await ctx.newPage();
  watch(hm);
  await hm.setViewportSize({ width: 1440, height: 900 });
  await hm.goto(BASE + '/', { waitUntil: 'networkidle' });
  await hm.evaluate(() => document.fonts?.ready);

  // Compatibility IDs on /
  const compatIds = ['show', 'divisions', 'categories', 'work', 'projects', 'aerospace', 'lab', 'education', 'software', 'hackathons', 'testnets', 'studios', 'about', 'team', 'updates', 'writing', 'contact'];
  const missingIds = await hm.evaluate((ids) => ids.filter((id) => !document.getElementById(id)), compatIds);
  assert('all 17 compatibility IDs present on /', missingIds.length === 0, JSON.stringify(missingIds));

  // #show 3-panel accordion
  const showInit = await hm.evaluate(() => {
    const show = document.getElementById('show');
    const panels = Array.from(document.querySelectorAll('#show h1 a'));
    const learn = panels[0];
    const fly = panels[2];
    return {
      active: show?.getAttribute('data-active'),
      flyW: fly?.getBoundingClientRect().width ?? 0,
      learnW: learn?.getBoundingClientRect().width ?? 0,
      action: document.getElementById('action')?.textContent?.trim(),
    };
  });
  assert('#show initial data-active="2" (Fly) wider than Learn', showInit.active === '2' && showInit.flyW > showInit.learnW, JSON.stringify(showInit));
  assert('#action initially reads Open Aerospace Command ↗', /Open Aerospace Command ↗/.test(showInit.action ?? ''), showInit.action);
  const autoPlay = await hm.evaluate(() => {
    const pb = document.querySelector('[data-slide="play"]');
    return {
      pressed: pb?.getAttribute('aria-pressed'),
      label: pb?.getAttribute('aria-label'),
    };
  });
  assert('#show auto-starts playing (aria-pressed="true", Pause slideshow)', autoPlay.pressed === 'true' && autoPlay.label === 'Pause slideshow', JSON.stringify(autoPlay));

  await hm.click('[data-slide="next"]');
  await hm.waitForTimeout(200);
  const s0 = await hm.evaluate(() => ({
    active: document.getElementById('show')?.getAttribute('data-active'),
    action: document.getElementById('action')?.textContent?.trim(),
    pressed: document.querySelector('[data-slide="play"]')?.getAttribute('aria-pressed'),
  }));
  assert('#show Next -> data-active="0" (Try the lesson ↓) and pauses autoplay', s0.active === '0' && /Try the lesson ↓/.test(s0.action ?? '') && s0.pressed === 'false', JSON.stringify(s0));

  await hm.click('[data-slide="next"]');
  await hm.waitForTimeout(200);
  const s1 = await hm.evaluate(() => ({ active: document.getElementById('show')?.getAttribute('data-active'), action: document.getElementById('action')?.textContent?.trim() }));
  assert('#show Next -> data-active="1" (Explore projects →)', s1.active === '1' && /Explore projects →/.test(s1.action ?? ''), JSON.stringify(s1));

  await hm.click('[data-slide="previous"]');
  await hm.waitForTimeout(200);
  const sPrev = await hm.getAttribute('#show', 'data-active');
  assert('#show Previous -> data-active="0"', sPrev === '0', String(sPrev));

  await hm.click('[data-slide="play"]');
  await hm.waitForTimeout(150);
  assert('#show Play sets aria-pressed="true"', (await hm.getAttribute('[data-slide="play"]', 'aria-pressed')) === 'true');
  await hm.focus('h1 a');
  await hm.waitForTimeout(150);
  assert('focusing h1 a stops auto-play (aria-pressed="false")', (await hm.getAttribute('[data-slide="play"]', 'aria-pressed')) === 'false');
  await hm.click('[data-slide="play"]');
  await hm.waitForTimeout(150);
  assert('Play toggles on again', (await hm.getAttribute('[data-slide="play"]', 'aria-pressed')) === 'true');
  await hm.click('[data-slide="play"]');
  await hm.waitForTimeout(150);
  assert('Play toggles off cleanly', (await hm.getAttribute('[data-slide="play"]', 'aria-pressed')) === 'false');

  // #education Crosswind lesson
  await hm.evaluate(() => document.getElementById('education')?.scrollIntoView({ block: 'center' }));
  await hm.waitForTimeout(200);
  await hm.locator('#education button', { hasText: 'West of north' }).click();
  await hm.waitForTimeout(150);
  const cwOk = await hm.textContent('.cw-status');
  assert('Crosswind "West of north" -> Correct.', /Correct\./.test(cwOk ?? ''), cwOk);
  await hm.locator('#education button', { hasText: 'Due north' }).click();
  await hm.waitForTimeout(150);
  const cwBad = await hm.textContent('.cw-status');
  assert('Crosswind "Due north" -> Try again.', /Try again\./.test(cwBad ?? ''), cwBad);

  // #studios light study toggle
  await hm.evaluate(() => document.getElementById('studios')?.scrollIntoView({ block: 'center' }));
  await hm.waitForTimeout(200);
  const studyInitHidden = await hm.evaluate(() => {
    const el = document.querySelector('.studio-study');
    return !el || el.hidden === true || getComputedStyle(el).display === 'none';
  });
  assert('.studio-study hidden initially', studyInitHidden);
  await hm.click('#studio-toggle');
  await hm.waitForTimeout(200);
  const studyOpen = await hm.evaluate(() => {
    const btn = document.getElementById('studio-toggle');
    const svg = document.querySelector('.studio-study svg');
    return {
      pressed: btn?.getAttribute('aria-pressed'),
      label: btn?.textContent?.trim(),
      svgW: svg?.getBoundingClientRect().width ?? 0,
    };
  });
  assert('#studio-toggle opens light study SVG', studyOpen.pressed === 'true' && /Show render/.test(studyOpen.label ?? '') && studyOpen.svgW > 100, JSON.stringify(studyOpen));
  await hm.click('#studio-toggle');
  await hm.waitForTimeout(150);
  const studyClosed = await hm.evaluate(() => ({
    label: document.getElementById('studio-toggle')?.textContent?.trim(),
    hidden: document.querySelector('.studio-study')?.hidden === true,
  }));
  assert('#studio-toggle restores Show light study', /Show light study/.test(studyClosed.label ?? '') && studyClosed.hidden, JSON.stringify(studyClosed));

  // Lazy deferral on /
  await settleScroll(hm);
  await hm.waitForTimeout(400);
  const lazyMedia = await hm.evaluate(() => {
    const check = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return { exists: false };
      return {
        exists: true,
        inRange: el.classList.contains('in-range'),
        bg: getComputedStyle(el).backgroundImage,
      };
    };
    return { trivia: check('.trivia-image'), skyburn: check('.skyburn-visual') };
  });
  assert('.trivia-image gains .in-range + backgroundImage', lazyMedia.trivia.exists && lazyMedia.trivia.inRange && lazyMedia.trivia.bg && lazyMedia.trivia.bg !== 'none', JSON.stringify(lazyMedia.trivia));
  assert('.skyburn-visual gains .in-range + backgroundImage', lazyMedia.skyburn.exists && lazyMedia.skyburn.inRange && lazyMedia.skyburn.bg && lazyMedia.skyburn.bg !== 'none', JSON.stringify(lazyMedia.skyburn));

  // Desktop screenshots (light & dark)
  await setTheme(hm, 'light');
  await settleScroll(hm);
  await hm.screenshot({ path: `${SHOTS}/home-1440-light.png`, fullPage: true });
  await setTheme(hm, 'dark');
  await settleScroll(hm);
  await hm.screenshot({ path: `${SHOTS}/home-1440-dark.png`, fullPage: true });

  // Overflow sweep across 5 widths x 2 themes on /
  for (const w of [375, 768, 1024, 1440, 1728]) {
    await hm.setViewportSize({ width: w, height: 900 });
    for (const theme of ['dark', 'light']) {
      await setTheme(hm, theme);
      await hm.waitForTimeout(120);
      const ov = await hm.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      assert(`no horizontal overflow on / @ ${w}px ${theme}`, !ov);
    }
  }

  // Mobile 390x844 screenshots (light & dark)
  await hm.setViewportSize({ width: 390, height: 844 });
  await setTheme(hm, 'light');
  await settleScroll(hm);
  await hm.screenshot({ path: `${SHOTS}/home-390-light.png`, fullPage: true });
  await setTheme(hm, 'dark');
  await settleScroll(hm);
  await hm.screenshot({ path: `${SHOTS}/home-390-dark.png`, fullPage: true });

  // View Transitions round-trip: / -> /work -> /lab -> /systems -> /
  await hm.setViewportSize({ width: 1440, height: 900 });
  const vtErrStart = pageErrors.length + consoleErrors.length;
  await hm.goto(BASE + '/', { waitUntil: 'networkidle' });
  await hm.locator('main a[href="/work"]').first().click();
  await hm.waitForURL('**/work**', { timeout: 5000 });
  await hm.locator('main a[href="/lab"]').first().click();
  await hm.waitForURL('**/lab**', { timeout: 5000 });
  await hm.locator('.nav-links a[href="/systems"]').first().click();
  await hm.waitForURL('**/systems**', { timeout: 5000 });
  await hm.locator('a.brand[href="/"]').first().click();
  await hm.waitForURL(BASE + '/', { timeout: 5000 });
  await hm.waitForTimeout(300);
  await hm.click('[data-slide="next"]');
  await hm.waitForTimeout(150);
  const vtActive = await hm.getAttribute('#show', 'data-active');
  await hm.locator('#education button', { hasText: 'West of north' }).click();
  await hm.waitForTimeout(150);
  const vtCw = await hm.textContent('.cw-status');
  assert('VT round-trip keeps #show Next & Crosswind working', vtActive === '0' && /Correct\./.test(vtCw ?? ''), `active=${vtActive} cw=${vtCw}`);
  assert('VT round-trip produces zero new errors', pageErrors.length + consoleErrors.length === vtErrStart, `${pageErrors.length}/${consoleErrors.length}`);
  await hm.close();

  // Reduced motion on /
  const rctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', colorScheme: 'dark' });
  const rp = await rctx.newPage();
  watch(rp);
  await rp.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await rp.locator('[data-slide="next"]').waitFor({ state: 'visible', timeout: 3000 });
  const rmCheck = await rp.evaluate(() => {
    const play = document.querySelector('[data-slide="play"]');
    const panel = document.querySelector('#show h1 a');
    return {
      playHidden: !play || getComputedStyle(play).display === 'none' || play.hidden,
      transMs: panel ? parseFloat(getComputedStyle(panel).transitionDuration) : 0,
      pressed: play?.getAttribute('aria-pressed'),
      active: document.getElementById('show')?.getAttribute('data-active'),
    };
  });
  assert('reduced-motion hides Play, stays paused on data-active="2", disables transitions',
    rmCheck.playHidden && rmCheck.transMs <= 0.01 && rmCheck.pressed === 'false' && rmCheck.active === '2',
    JSON.stringify(rmCheck));
  await rctx.close();

  // No-JS check on /
  const nctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false });
  const np = await nctx.newPage();
  await np.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  const noJs = await np.evaluate(() => ({
    divLinks: document.querySelectorAll('#divisions a').length,
    actionHref: document.getElementById('action')?.getAttribute('href') ?? '',
    slideBtnsHidden: (() => {
      const el = document.querySelector('.slide-buttons');
      return !el || getComputedStyle(el).display === 'none' || el.hidden;
    })(),
    hasNoscript: !!document.querySelector('#education noscript'),
  }));
  assert('no-JS: 6 #divisions links, #action -> aerospace, .slide-buttons hidden, #education noscript',
    noJs.divLinks === 6 && noJs.actionHref.includes('aerospace.creativegrace.tech') && noJs.slideBtnsHidden && noJs.hasNoscript,
    JSON.stringify(noJs));
  await nctx.close();
}

// ---------- 3c. Subpage h1 sizing ----------
console.log('== Subpage <h1> sizing (page-title) ==');
{
  const hp = await ctx.newPage();
  watch(hp);
  await hp.setViewportSize({ width: 1440, height: 900 });
  for (const route of ['/work', '/lab', '/contact', '/grants', '/systems']) {
    await hp.goto(BASE + route, { waitUntil: 'domcontentloaded' });
    const fs = await hp.$eval('main .section h1', (el) => parseFloat(getComputedStyle(el).fontSize));
    assert(`h1 on ${route} >= 32px`, fs >= 32, `${fs}px`);
    const op = await hp.$eval('main .section h1', (el) => {
      let n = el;
      while (n && getComputedStyle(n).opacity === '1') n = n.parentElement;
      return n ? getComputedStyle(n).opacity : '1';
    });
    assert(`above-fold content on ${route} paints at opacity 1 immediately`, op === '1', `opacity=${op}`);
  }
  await hp.goto(BASE + '/contact', { waitUntil: 'domcontentloaded' });
  await hp.screenshot({ path: `${SHOTS}/v6-contact-h1.png` });
  await hp.close();
}

// ---------- 4. Mobile nav drawer ----------
console.log('== Mobile nav drawer ==');
const mNav = await ctx.newPage();
watch(mNav);
await mNav.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await mNav.evaluate(() => { try { localStorage.setItem('cg-theme', 'dark'); } catch (e) {} });
for (const w of [375, 768]) {
  await mNav.setViewportSize({ width: w, height: 844 });
  await mNav.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  const toggleVisible = await mNav.isVisible('[data-menu-toggle]');
  assert(`menu toggle visible @ ${w}px`, toggleVisible);
  const navLinksVisible = await mNav.isVisible('.nav-links');
  assert(`desktop nav-links hidden @ ${w}px`, !navLinksVisible);
  await mNav.click('[data-menu-toggle]');
  const expanded = await mNav.getAttribute('[data-menu-toggle]', 'aria-expanded');
  const drawerOpen = await mNav.isVisible('#mobile-nav-drawer');
  assert(`drawer opens @ ${w}px (aria-expanded + visible)`, expanded === 'true' && drawerOpen);
  const links = await mNav.$$eval('#mobile-nav-drawer a', (as) => as.map((a) => a.textContent.trim()));
  assert(
    `drawer lists all 7 links @ ${w}px`,
    ['Service status', 'Projects', 'Our story', 'Team', 'Project notes', 'Quick Pitch', 'Contact'].every((l) => links.includes(l)),
    JSON.stringify(links),
  );
  if (w === 375) await mNav.screenshot({ path: `${SHOTS}/mobile-375-nav.png` });
  await mNav.keyboard.press('Escape');
  await mNav.waitForTimeout(200);
  const closed = await mNav.evaluate(() => document.getElementById('mobile-nav-drawer').hidden);
  assert(`drawer closes on Escape @ ${w}px`, closed);
  // reopen + outside click (the grouped drawer can fill the viewport, so
  // dispatch the click on main, an element outside both drawer and toggle)
  await mNav.click('[data-menu-toggle]');
  await mNav.evaluate(() => {
    document.querySelector('main')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await mNav.waitForTimeout(200);
  const closed2 = await mNav.evaluate(() => document.getElementById('mobile-nav-drawer').hidden);
  assert(`drawer closes on outside click @ ${w}px`, closed2);
}
await mNav.setViewportSize({ width: 375, height: 844 });
await mNav.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await mNav.screenshot({ path: `${SHOTS}/mobile-375-dark.png` });
await mNav.close();

// 1024+: desktop nav visible, toggle hidden
const dt = await ctx.newPage();
watch(dt);
await dt.setViewportSize({ width: 1024, height: 844 });
await dt.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
assert('desktop nav-links visible @ 1024px', await dt.isVisible('.nav-links'));
assert('menu toggle hidden @ 1024px (>860 breakpoint)', !(await dt.isVisible('[data-menu-toggle]')));
await dt.close();

// ---------- 5. Card telemetry: unmocked fallback ----------
console.log('== Card telemetry graceful fallback (no Function on preview) ==');
await page.goto(BASE + '/work', { waitUntil: 'networkidle' });
await page.waitForTimeout(400);
const cardChips = await page.$$eval('.project-card .chip[data-telemetry-service]', (els) =>
  els.map((e) => `${e.dataset.telemetryService}:${e.dataset.probed}:${e.textContent.trim()}`));
console.log('    card chips:', JSON.stringify(cardChips));
const chipFor = (id) => cardChips.filter((c) => c.startsWith(`${id}:`));
assert(
  'probed cards (cgtrivia/jury/hackathon) keep "● Live" on 404',
  ['cgtrivia', 'jury', 'hackathon'].every((id) => chipFor(id).some((c) => c === `${id}:true:● Live`)),
  JSON.stringify(cardChips),
);
assert(
  'non-probed cards (poa/testnet) stay "● Live", no probe requests',
  chipFor('poa').every((c) => c === 'poa:false:● Live') &&
    chipFor('testnet').length === 2 &&
    chipFor('testnet').every((c) => c === 'testnet:false:● Live'),
  JSON.stringify(cardChips),
);
await page.goto(BASE + '/systems', { waitUntil: 'networkidle' });
await page.waitForTimeout(400);
const statuses = await page.$$eval('#telemetry .svc-card .svc-status-text', (els) => els.map((e) => e.textContent.trim()));
assert(
  'all 3 products show "Not checked here" without a probe on /systems',
  statuses.length === 3 && statuses.every((t) => t === 'Not checked here'),
  JSON.stringify(statuses),
);
const stamp = await page.textContent('#telemetry-stamp');
assert('stamp shows static fallback note', /Static preview|Checked/.test(stamp ?? ''), stamp);

// ---------- 6. Telemetry: mocked live + cache + refresh ----------
console.log('== Telemetry mocked live path ==');
const tPage = await ctx.newPage();
watch(tPage);
await tPage.setViewportSize({ width: 1440, height: 900 });
let fetchCount = 0;
await tPage.route('**/api/telemetry', (route) => {
  fetchCount++;
  route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      checkedAt: new Date().toISOString(),
      services: {
        cgtrivia: { status: 'live', latencyMs: 42 },
        jury: { status: 'live', latencyMs: 87 },
        hackathon: { status: 'degraded', detail: 'HTTP 502' },
        testnet: { status: 'live', latencyMs: 133 },
        poa: { status: 'static' },
      },
    }),
  });
});
await tPage.goto(BASE + '/work', { waitUntil: 'networkidle' });
await tPage.waitForTimeout(400);
const liveChips = await tPage.$$eval('.project-card .chip[data-telemetry-service]', (els) =>
  els.map((e) => `${e.dataset.telemetryService}:${e.textContent.trim()}`));
console.log('    mocked card badges:', JSON.stringify(liveChips));
assert('mocked: cgtrivia card live with latency', liveChips.some((s) => s === 'cgtrivia:● Live · 42ms'), JSON.stringify(liveChips));
assert('mocked: jury card live with latency', liveChips.some((s) => s === 'jury:● Live · 87ms'), JSON.stringify(liveChips));
assert('mocked: hackathon card degraded', liveChips.some((s) => s === 'hackathon:▲ Degraded'), JSON.stringify(liveChips));
assert('mocked: poa + testnet cards stay plain ● Live', liveChips.filter((s) => /poa|testnet/.test(s)).every((s) => s.endsWith('● Live')), JSON.stringify(liveChips));
const cached = await tPage.evaluate(() => sessionStorage.getItem('cg-telemetry-v1'));
assert('sessionStorage cache written', cached !== null && cached.includes('"savedAt"'));
await tPage.goto(BASE + '/systems', { waitUntil: 'networkidle' });
await tPage.waitForTimeout(400);
const liveStatuses = await tPage.$$eval('#telemetry .svc-card', (cards) =>
  cards.map((c) => `${c.dataset.serviceId}:${c.querySelector('.svc-status-text').textContent.trim()}`),
);
console.log('    mocked strip badges:', JSON.stringify(liveStatuses));
assert('strip shows exactly 3 product cards', liveStatuses.length === 3, JSON.stringify(liveStatuses));
assert('mocked: cgtrivia live with latency', liveStatuses.some((s) => s === 'cgtrivia:Live · 42 ms'), JSON.stringify(liveStatuses));
assert('mocked: jury live', liveStatuses.some((s) => s === 'jury:Live · 87 ms'));
assert('mocked: hackathon degraded with detail', liveStatuses.some((s) => s.includes('hackathon:Degraded')));
const stamp2 = await tPage.textContent('#telemetry-stamp');
assert('stamp shows Checked time', /Checked/.test(stamp2 ?? ''), stamp2);
const before = fetchCount;
await tPage.click('#telemetry-refresh');
await tPage.waitForTimeout(500);
assert('refresh button triggers new fetch (bypasses cache)', fetchCount > before, `fetches=${fetchCount}`);
assert('cache still populated after refresh', await tPage.evaluate(() => sessionStorage.getItem('cg-telemetry-v1') !== null));
await tPage.close();

// ---------- 6b. CategoryBrowse tiles -> ProjectGrid filter ----------
console.log('== CategoryBrowse tiles ==');
await page.goto(BASE + '/work', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(300);
const projData = JSON.parse(readFileSync(join(ROOT, 'src/data/projects.json'), 'utf8')).projects;
const tiles = await page.$$eval('[data-cat-tile]', (els) =>
  els.map((e) => ({
    id: e.dataset.catTile,
    tag: e.tagName,
    href: e.querySelector('.cat-tile-link')?.getAttribute('href'),
    label: e.querySelector('.cat-tile-link')?.textContent.trim(),
    stats: Array.from(e.querySelectorAll('.cat-stats .chip:not(.cat-hub-pill)')).map((c) => c.textContent.trim()),
    hub: e.querySelector('.cat-hub-pill')?.getAttribute('href'),
  })),
);
assert('exactly 6 category tiles', tiles.length === 6, `tiles=${tiles.length}`);
for (const tile of tiles) {
  const inCat = projData.filter((p) => p.categories.includes(tile.id));
  const live = inCat.filter((p) => p.status === 'live').length;
  const wantCount = `${inCat.length} project${inCat.length === 1 ? '' : 's'}`;
  assert(
    `tile ${tile.id} links /work?cat=${tile.id}#projects`,
    tile.tag === 'DIV' && tile.href === `/work?cat=${tile.id}#projects`,
    `${tile.tag} ${tile.href}`,
  );
  assert(
    `tile ${tile.id} count "${wantCount}"${live ? ` + ${live} live` : ''}`,
    tile.stats[0] === wantCount && (live === 0 || tile.stats[1] === `${live} live`),
    JSON.stringify(tile.stats),
  );
}
// verify /?cat=blockchain#projects redirects to /work?cat=blockchain#projects
await page.goto(BASE + '/?cat=blockchain#projects', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(400);
assert('/?cat=blockchain#projects redirects to /work?cat=blockchain#projects', page.url().includes('/work?cat=blockchain'), page.url());
const bcRedirVisible = await page.$$eval('#project-grid .project-card:not([hidden])', (els) => els.length);
const bcExpected = projData.filter((p) => p.categories.includes('blockchain')).length;
assert('redirected blockchain view filters grid', bcRedirVisible === bcExpected, `visible=${bcRedirVisible} expected=${bcExpected}`);
assert('redirected blockchain pill active',
  (await page.$eval('#project-filters [data-filter="blockchain"]', (e) => e.getAttribute('aria-pressed'))) === 'true');
await page.click('#project-filters [data-filter="all"]');
await page.waitForTimeout(200);
await page.click('.cat-guide-summary');
await page.click('[data-cat-tile="blockchain"] .cat-tile-link');
await page.waitForTimeout(300);
const bcVisible = await page.$$eval('#project-grid .project-card:not([hidden])', (els) => els.length);
assert('blockchain tile filters grid to its cards', bcVisible === bcExpected, `visible=${bcVisible} expected=${bcExpected}`);
assert('URL synced ?cat=blockchain', page.url().includes('cat=blockchain'), page.url());
assert('blockchain pill active after tile click',
  (await page.$eval('#project-filters [data-filter="blockchain"]', (e) => e.getAttribute('aria-pressed'))) === 'true');
const wantHubs = {
  'ai-agents': 'https://jury.creativegrace.tech',
  blockchain: 'https://testnet.creativegrace.tech',
  hackathons: 'https://hackathon.creativegrace.tech',
  aerospace: 'https://aerospace.creativegrace.tech',
};
for (const tile of tiles) {
  if (wantHubs[tile.id]) assert(`tile ${tile.id} hub pill -> ${wantHubs[tile.id]}`, tile.hub === wantHubs[tile.id], tile.hub);
}
// hub pill opens its target without filtering the grid
await page.click('#project-filters [data-filter="all"]');
await page.waitForTimeout(200);
const [hubPopup] = await Promise.all([
  page.waitForEvent('popup', { timeout: 5000 }),
  page.click('[data-cat-tile="blockchain"] .cat-hub-pill'),
]);
assert('hub pill opens testnet hub in new tab', hubPopup.url().includes('testnet.creativegrace.tech'), hubPopup.url());
await hubPopup.close();
const stillAll = await page.$eval('#project-filters [data-filter="all"]', (e) => e.getAttribute('aria-pressed'));
assert('hub pill did not filter the grid', stillAll === 'true', stillAll);
await page.click('#project-filters [data-filter="all"]');
await page.waitForTimeout(200);

// ---------- 7. Quick Pitch dialog (4 universal tracks) ----------
console.log('== Quick Pitch dialog: a11y, keyboard, copy buttons, scroll lock ==');
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
const grantBtnText = await page.textContent('.btn-grant .btn-grant-text');
assert('nav button reads Quick Pitch', /Quick Pitch/.test(grantBtnText ?? ''), grantBtnText);
await page.click('[data-open-grant]');
await page.waitForSelector('dialog#grant-brief[open]', { timeout: 3000 });
assert('dialog opens via Quick Pitch button', true);
const dlgTitle = await page.textContent('#grant-brief-title');
assert('dialog heading is Quick Pitch', /Quick Pitch/.test(dlgTitle ?? ''), dlgTitle);
const tabIds = await page.$$eval('dialog#grant-brief [data-grant-tab]', (t) => t.map((e) => e.dataset.grantTab));
assert(
  'all 4 universal tracks present',
  ['ai-grants', 'aerospace', 'hackathons', 'systems'].every((id) => tabIds.includes(id)),
  JSON.stringify(tabIds),
);
const bodyOverflow = await page.evaluate(() => getComputedStyle(document.body).overflow);
assert('body scroll locked while dialog open', bodyOverflow === 'hidden', bodyOverflow);

// cobalt fill on active tab
const activeBg = await page.$eval('dialog#grant-brief [data-grant-tab][aria-selected="true"]', (el) => getComputedStyle(el).backgroundColor);
assert('active tab has cobalt fill', /rgb\(53, ?87, ?183\)/.test(activeBg), activeBg);

// roving tabindex keyboard nav across 4 tracks
await page.click('dialog#grant-brief [data-grant-tab="ai-grants"]');
await page.focus('dialog#grant-brief [data-grant-tab="ai-grants"]');
await page.keyboard.press('ArrowRight');
let focused = await page.evaluate(() => document.activeElement?.dataset.grantTab);
let sel = await page.evaluate(() => document.querySelector('dialog#grant-brief [aria-selected="true"]')?.dataset.grantTab);
assert('ArrowRight moves focus+selection to aerospace', focused === 'aerospace' && sel === 'aerospace', `${focused}/${sel}`);
await page.keyboard.press('ArrowLeft');
focused = await page.evaluate(() => document.activeElement?.dataset.grantTab);
assert('ArrowLeft returns to ai-grants', focused === 'ai-grants', focused);
await page.keyboard.press('End');
sel = await page.evaluate(() => document.querySelector('dialog#grant-brief [aria-selected="true"]')?.dataset.grantTab);
assert('End selects last tab (systems)', sel === 'systems', sel);
await page.keyboard.press('Home');
sel = await page.evaluate(() => document.querySelector('dialog#grant-brief [aria-selected="true"]')?.dataset.grantTab);
assert('Home selects first tab (ai-grants)', sel === 'ai-grants', sel);
const roving = await page.$$eval('dialog#grant-brief [data-grant-tab]', (tabs) =>
  tabs.map((t) => `${t.dataset.grantTab}:${t.tabIndex}`),
);
assert('roving tabindex (active=0, rest=-1)', roving.includes('ai-grants:0') && roving.filter((r) => r.endsWith(':-1')).length === 3, JSON.stringify(roving));

// copy buttons: bio, custom intro (per active track), share link
await page.click('dialog#grant-brief [data-grant-tab="aerospace"]');
await page.click('dialog#grant-brief [data-copy-bio]');
await page.waitForTimeout(200);
assert('Copy Bio gives feedback', /copied/i.test((await page.textContent('dialog#grant-brief [data-copy-bio]')) ?? ''));
const bioClip = await page.evaluate(() => navigator.clipboard.readText());
assert('clipboard holds the bio', bioClip === await page.getAttribute('dialog#grant-brief [data-copy-bio]', 'data-bio') && bioClip.includes('Creative Grace') && !bioClip.includes('{{'), bioClip.slice(0, 80));
await page.click('dialog#grant-brief [data-copy-intro]');
await page.waitForTimeout(200);
assert('Copy Custom Intro gives feedback', /copied/i.test((await page.textContent('dialog#grant-brief [data-copy-intro]')) ?? ''));
const introClip = await page.evaluate(() => navigator.clipboard.readText());
assert('custom intro matches aerospace track', /Flight Dispatch|SkyPass/.test(introClip), introClip.slice(0, 80));
await page.click('dialog#grant-brief [data-grant-tab="hackathons"]');
await page.click('dialog#grant-brief [data-copy-intro]');
await page.waitForTimeout(250);
const introClip2 = await page.evaluate(() => navigator.clipboard.readText());
assert('custom intro swaps per track (hackathons)', /ships fast|Gensyn/.test(introClip2), introClip2.slice(0, 80));
await page.click('dialog#grant-brief [data-copy-share-link]');
await page.waitForTimeout(200);
const shareLabel = await page.textContent('dialog#grant-brief [data-copy-share-link]');
assert('share link gives "Link copied ✓" feedback', /copied/i.test(shareLabel ?? ''), shareLabel);
const clip = await page.evaluate(() => navigator.clipboard.readText());
assert('clipboard has /grants?track=hackathons', clip === `${BASE}/grants?track=hackathons`, clip);

// legacy track params map to ai-grants on /grants
const lg = await ctx.newPage();
watch(lg);
await lg.goto(BASE + '/grants?track=cognition', { waitUntil: 'domcontentloaded' });
await lg.waitForTimeout(250);
const legacySel = await lg.evaluate(() => document.querySelector('[data-grant-tab][aria-selected="true"]')?.dataset.grantTab);
assert('legacy ?track=cognition maps to ai-grants', legacySel === 'ai-grants', String(legacySel));
await lg.goto(BASE + '/grants?track=openai', { waitUntil: 'domcontentloaded' });
await lg.waitForTimeout(250);
const legacySel2 = await lg.evaluate(() => document.querySelector('[data-grant-tab][aria-selected="true"]')?.dataset.grantTab);
assert('legacy ?track=openai maps to ai-grants', legacySel2 === 'ai-grants', String(legacySel2));
await lg.goto(BASE + '/grants?track=systems', { waitUntil: 'domcontentloaded' });
await lg.waitForTimeout(250);
const systemsSel = await lg.evaluate(() => document.querySelector('[data-grant-tab][aria-selected="true"]')?.dataset.grantTab);
assert('?track=systems selects systems panel', systemsSel === 'systems', String(systemsSel));
await lg.close();

await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
await page.waitForTimeout(600);
await page.screenshot({ path: `${SHOTS}/v6-quick-pitch.png` });

// auto-close on navigation (click "Open /grants ↗" inside dialog)
await page.click('dialog#grant-brief a[href="/grants"]');
await page.waitForTimeout(700);
const stillOpen = await page.evaluate(() => document.querySelector('dialog#grant-brief')?.open ?? false);
assert('dialog auto-closes on View Transition navigation', !stillOpen);
assert('navigated to /grants', page.url().includes('/grants'), page.url());

// ---------- 8. ProjectGrid: flagship-6 default + expand + search ----------
console.log('== ProjectGrid flagship default, expand toggle, search ==');
await page.goto(BASE + '/work', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(350);
const visibleDefault = await page.$$eval('#project-grid .project-card:not([hidden])', (els) => els.length);
assert('default view shows exactly 6 flagship cards', visibleDefault === 6, `visible=${visibleDefault}`);
const count0 = await page.textContent('#project-count');
assert('count shows the six featured projects', /6 of 16 projects/.test(count0 ?? ''), count0);
const expandVisible = await page.isVisible('#grid-expand');
const expandLabel = await page.textContent('#grid-expand');
assert('expand button visible with "+10 more" label', expandVisible && /Show all 16 projects \(\+10 more\)/.test(expandLabel ?? ''), expandLabel);
await page.click('#grid-expand');
await page.waitForTimeout(200);
const visibleAll = await page.$$eval('#project-grid .project-card:not([hidden])', (els) => els.length);
assert('expand shows all 16 cards', visibleAll === 16, `visible=${visibleAll}`);
const countAll = await page.textContent('#project-count');
assert('count reads 16 of 16 after expand', /16 of 16 projects/.test(countAll ?? ''), countAll);
const collapseLabel = await page.textContent('#grid-expand');
assert('button toggles to "Show featured projects"', /Show featured projects/.test(collapseLabel ?? ''), collapseLabel);
await page.click('#grid-expand');
await page.waitForTimeout(200);
const visibleBack = await page.$$eval('#project-grid .project-card:not([hidden])', (els) => els.length);
assert('collapse returns to 6 flagships', visibleBack === 6, `visible=${visibleBack}`);

await page.fill('#project-search', 'skypass');
await page.waitForTimeout(150);
const count1 = await page.textContent('#project-count');
assert('search "skypass" narrows count (across all 16)', /1 of 16 projects/.test(count1 ?? ''), count1);
const expandHiddenWhileSearching = !(await page.isVisible('#grid-expand'));
assert('expand button hidden while searching', expandHiddenWhileSearching);
const urlQ = page.url();
assert('?q= synced to URL', urlQ.includes('q=skypass'), urlQ);
const clearVis = await page.isVisible('#project-search-clear');
assert('single custom clear button appears while searching', clearVis);
await page.fill('#project-search', 'zzzznonexistent');
await page.waitForTimeout(150);
const emptyShown = await page.isVisible('#project-empty');
assert('empty state appears on 0 matches', emptyShown);
await page.click('#project-reset');
await page.waitForTimeout(150);
const count2 = await page.textContent('#project-count');
assert('Reset filters restores flagship-6', /6 of 16 projects/.test(count2 ?? ''), count2);
// search reaches non-flagship cards too (chessmaster-ai is not flagship)
await page.fill('#project-search', 'chessmaster');
await page.waitForTimeout(150);
const countM = await page.textContent('#project-count');
assert('search reaches non-flagship cards', /1 of 16 projects/.test(countM ?? ''), countM);
await page.fill('#project-search', '');
// restore on load via /?q=metal redirect to /work?q=metal#projects
await page.goto(BASE + '/?q=metal', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(400);
assert('/?q=metal redirects to /work?q=metal#projects', page.url().includes('/work?q=metal'), page.url());
const count3 = await page.textContent('#project-count');
assert('?q=metal restores filtered state on load', /\d+ of 16 projects/.test(count3 ?? '') && !count3.includes('flagships'), count3);

// ---------- 9. Contact page ----------
console.log('== /contact page ==');
await page.goto(BASE + '/contact', { waitUntil: 'domcontentloaded' });
const socialCount = await page.$$eval('.social-grid .social-card', (els) => els.length);
assert('9 social cards (6 + 3 instagram)', socialCount === 9, `count=${socialCount}`);
await page.click('[data-copy-email]');
await page.waitForTimeout(200);
const copyEmailLabel = await page.textContent('[data-copy-email]');
assert('Copy Email gives Copied feedback', /Copied/.test(copyEmailLabel ?? ''), copyEmailLabel);
const clipEmail = await page.evaluate(() => navigator.clipboard.readText());
assert('clipboard has email', clipEmail === 'daniel@creativegrace.tech', clipEmail);

for (const topic of ['engineering', 'ai-hackathons', 'grants', 'studios']) {
  await page.click(`.topic-pills [data-topic="${topic}"]`);
  await page.waitForTimeout(120);
  const mailto = await page.getAttribute('#inquiry-mailto', 'href');
  const subj = await page.textContent('#inquiry-subject');
  const noteTxt = await page.textContent('#inquiry-note');
  assert(
    `topic "${topic}" updates mailto + preview`,
    mailto?.startsWith('mailto:daniel@creativegrace.tech?subject=') && !mailto?.includes('body=') && subj?.startsWith('Subject: ') && (noteTxt ?? '').length > 20,
    `${mailto} | ${subj}`,
  );
  assert(`topic "${topic}" note has zero {braces}`, !/[{}]/.test(noteTxt ?? '') && !/[{}]/.test(subj ?? ''), noteTxt?.slice(0, 60));
}
const contactHtml = await page.content();
assert('no robotic "A few questions" filler', !/A few questions/.test(contactHtml));
const leaders = await page.evaluate(() => ({
  names: Array.from(document.querySelectorAll('.leader-name')).map((e) => e.textContent.trim()),
  promise: !!document.querySelector('.leader a[href="https://www.linkedin.com/in/promisegrace/"]'),
  pitch: !!document.querySelector('.studio-hq-card a[href="/grants"]'),
}));
assert('contact renders Daniel CEO + Promise CFO', leaders.names.some((n) => n.includes('Daniel')) && leaders.names.some((n) => n.includes('Promise')), JSON.stringify(leaders.names));
assert('Promise LinkedIn + /grants link present', leaders.promise && leaders.pitch, JSON.stringify(leaders));
await page.click('#inquiry-copy');
await page.waitForTimeout(200);
const tplLabel = await page.textContent('#inquiry-copy');
assert('Copy Subject gives Copied feedback', /Copied/.test(tplLabel ?? ''), tplLabel);
const copyBtnCls = await page.getAttribute('#inquiry-copy', 'class');
assert('is-copied class applied', /is-copied/.test(copyBtnCls ?? ''), copyBtnCls);
const tplClip = await page.evaluate(() => navigator.clipboard.readText());
assert('subject copied to clipboard', /Creative Grace/.test(tplClip ?? '') && !/\n/.test(tplClip ?? ''), tplClip.slice(0, 60));
await settleScroll(page);
await page.screenshot({ path: `${SHOTS}/contact-dark.png`, fullPage: true });
await setTheme(page, 'light');
await settleScroll(page);
await page.screenshot({ path: `${SHOTS}/contact-light.png`, fullPage: true });
await setTheme(page, 'dark');

// ---------- 9b. Team section + open-source GitHub links ----------
console.log('== Team section & open-source repos ==');
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
const team = await page.evaluate(() => {
  const el = document.getElementById('team') ?? document.getElementById('about');
  const txt = el?.textContent ?? '';
  return {
    exists: !!el,
    hasDaniel: /Daniel Ayobamidele Grace/.test(txt),
    hasPromise: /Promise Oluwatosin Grace/.test(txt),
    hasPromiseSite: !!el?.querySelector('a[href="https://promise.creativegrace.tech/"]'),
  };
});
assert('#about / #team section present', team.exists);
assert('team lists Daniel + Promise', team.hasDaniel && team.hasPromise, JSON.stringify(team));
assert('Promise site link present', team.hasPromiseSite, JSON.stringify(team));
assert('Our story targets the founder story', await page.isVisible('.nav-links a[href="/#about"]'));
assert('Projects opens the full catalogue', await page.isVisible('.nav-links a[href="/work"]'));
assert('nav has Team anchor', await page.isVisible('.nav-links a[href="/contact#team"]'));
for (const [slug, repo] of [
  ['chessmaster-ai', 'https://github.com/DrDanielGrace/chessmaster-ai'],
  ['open-grammarly', 'https://github.com/DrDanielGrace/open-grammarly'],
]) {
  await page.goto(BASE + `/work/${slug}`, { waitUntil: 'domcontentloaded' });
  const ok = await page.$(`.case-links a[href="${repo}"]`);
  assert(`/work/${slug} links to ${repo}`, ok !== null);
}
await page.goto(BASE + '/work', { waitUntil: 'domcontentloaded' });
await setTheme(page, 'dark');
// cg-trivia card dark-mode bezel
const cgCard = await page.$('.project-card[href="/work/cg-trivia"]');
if (cgCard) {
  await cgCard.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await cgCard.screenshot({ path: `${SHOTS}/v6-cgtrivia-dark.png` });
}

// ---------- 9c. Theme cookie sync, container widths, subgrid alignment, universe switcher ----------
console.log('== Theme cookie, container, subgrid, universe ==');
{
  // theme cookie: nav toggle writes localStorage + cookie, persists across reload
  const tp = await ctx.newPage();
  watch(tp);
  await tp.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await tp.click('.theme-toggle');
  await tp.waitForTimeout(120);
  const after1 = await tp.evaluate(() => ({
    ls: localStorage.getItem('cg-theme'),
    cookie: document.cookie.includes('cg-theme='),
    theme: document.documentElement.dataset.theme,
  }));
  assert('nav toggle writes localStorage + cookie + dataset', after1.ls === 'light' && after1.cookie && after1.theme === 'light', JSON.stringify(after1));
  await tp.reload({ waitUntil: 'domcontentloaded' });
  await tp.waitForTimeout(120);
  const persisted = await tp.evaluate(() => document.documentElement.dataset.theme);
  assert('theme persists across reload', persisted === 'light', persisted);
  // command palette theme action also writes the cookie
  await tp.evaluate(() => localStorage.clear());
  await tp.evaluate(() => { document.cookie = 'cg-theme=dark; Path=/; Max-Age=0'; });
  await tp.reload({ waitUntil: 'domcontentloaded' });
  await setTheme(tp, 'dark');
  await tp.keyboard.press('Meta+k');
  await tp.waitForSelector('dialog#cmd-palette[open]');
  await tp.fill('#cmd-input', 'theme');
  await tp.waitForTimeout(150);
  await tp.click('#cmd-results .cp-item');
  await tp.waitForTimeout(120);
  const after2 = await tp.evaluate(() => ({
    cookie: document.cookie.includes('cg-theme=light'),
    theme: document.documentElement.dataset.theme,
  }));
  assert('palette theme action writes cookie + dataset', after2.cookie && after2.theme === 'light', JSON.stringify(after2));
  await tp.close();

  // container widths: 1440 -> ~1380, 1728 -> 1380
  for (const w of [1440, 1728]) {
    const cp = await ctx.newPage();
    watch(cp);
    await cp.setViewportSize({ width: w, height: 1000 });
    await cp.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    const cw = await cp.evaluate(() => document.querySelector('.container').getBoundingClientRect().width);
    assert(`.container @ ${w}px ~= 1380px`, Math.abs(cw - 1380) <= 4, `${cw}px`);
    await cp.close();
  }

  // subgrid alignment: row-1 card slots share tops; cat-grid stats aligned per row (on /work)
  for (const w of [1440, 1728]) {
    const sp = await ctx.newPage();
    watch(sp);
    await sp.setViewportSize({ width: w, height: 1000 });
    await sp.goto(BASE + '/work', { waitUntil: 'domcontentloaded' });
    await sp.evaluate(() => document.getElementById('projects')?.scrollIntoView());
    await sp.waitForTimeout(400);
    const tops = await sp.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('.project-card:not([hidden])')).slice(0, 3);
      const grab = (sel) => cards.map((c) => c.querySelector(sel)?.getBoundingClientRect().top ?? -1);
      return { title: grab('.card-title'), metrics: grab('.card-metrics'), footer: grab('.card-footer') };
    });
    for (const sel of ['title', 'metrics', 'footer']) {
      const arr = tops[sel];
      const spread = Math.max(...arr) - Math.min(...arr);
      assert(`subgrid .card-${sel} tops aligned @ ${w}px`, spread <= 2, JSON.stringify(arr));
    }
    await sp.click('.cat-guide-summary');
    await sp.waitForSelector('.cat-tile .cat-stats', { state: 'visible' });
    const catTops = await sp.evaluate(() =>
      Array.from(document.querySelectorAll('.cat-tile .cat-stats')).map((e) => e.getBoundingClientRect().top),
    );
    // group by row: compare within each 3-tile row
    const perRow = [];
    for (let i = 0; i < catTops.length; i += 3) {
      const row = catTops.slice(i, i + 3);
      perRow.push(Math.max(...row) - Math.min(...row));
    }
    assert(`subgrid .cat-stats tops aligned per row @ ${w}px`, perRow.every((s) => s <= 2), JSON.stringify({ catTops, perRow }));
    await sp.close();
  }

  // homepage divisions & software proof count
  const hp2 = await ctx.newPage();
  watch(hp2);
  await hp2.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  const homeProof = await hp2.evaluate(() => ({
    divLinks: document.querySelectorAll('#divisions a').length,
    matchCount: document.querySelector('#software .match-count')?.textContent?.trim() ?? '',
  }));
  assert('/ has 6 #divisions links', homeProof.divLinks === 6, String(homeProof.divLinks));
  assert('#software .match-count reads 216,361', /216,361/.test(homeProof.matchCount), homeProof.matchCount);
  await hp2.close();

  // universe switcher
  const up = await ctx.newPage();
  watch(up);
  await up.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await up.click('[data-universe-toggle]');
  const uOpen = await up.evaluate(() => ({
    expanded: document.querySelector('[data-universe-toggle]').getAttribute('aria-expanded'),
    hidden: document.getElementById('universe-menu').hidden,
    groups: Array.from(document.querySelectorAll('#universe-menu .universe-group-head')).map((e) => e.textContent.trim()),
    hrefs: Array.from(document.querySelectorAll('#universe-menu a')).map((a) => a.getAttribute('href')),
    hub: !!document.querySelector('#universe-menu .universe-item.is-current'),
  }));
  assert('universe opens with aria-expanded', uOpen.expanded === 'true' && !uOpen.hidden, JSON.stringify(uOpen));
  assert('universe has 4 groups', uOpen.groups.length === 4, JSON.stringify(uOpen.groups));
  for (const u of [
    'https://cgtrivia.creativegrace.tech',
    'https://jury.creativegrace.tech',
    'https://hackathon.creativegrace.tech',
    'https://hackathon.creativegrace.tech/concordium',
    'https://hackathon.creativegrace.tech/delphi',
    'https://hackathon.creativegrace.tech/runwayguard/',
    'https://hackathon.creativegrace.tech/holdshort-sol/',
    'https://aerospace.creativegrace.tech',
    'https://testnet.creativegrace.tech',
    'https://poa.creativegrace.tech',
    '/work',
    '/lab',
    '/systems',
    '/grants',
    '/contact',
    '/registry.json',
  ]) assert(`universe menu links ${u}`, uOpen.hrefs.includes(u));
  assert('universe hub item current', uOpen.hub);
  // keyboard navigation
  await up.keyboard.press('ArrowDown');
  const focus1 = await up.evaluate(() => document.activeElement?.textContent?.trim().split('\n')[0]);
  assert('ArrowDown moves focus to next item', /CG Trivia/.test(focus1 ?? ''), focus1);
  await up.keyboard.press('End');
  const focusEnd = await up.evaluate(() => document.activeElement?.textContent?.trim().split('\n')[0]);
  assert('End moves focus to last item', /Registry JSON/.test(focusEnd ?? ''), focusEnd);
  await up.keyboard.press('Home');
  const focusHome = await up.evaluate(() => document.activeElement?.textContent?.trim().split('\n')[0]);
  assert('Home moves focus to first item', /Creative Grace Hub/.test(focusHome ?? ''), focusHome);
  await up.screenshot({ path: `${SHOTS}/v7-universe-open.png` });
  await up.keyboard.press('Escape');
  const uEsc = await up.evaluate(() => document.getElementById('universe-menu').hidden);
  const escFocus = await up.evaluate(() => document.activeElement === document.querySelector('[data-universe-toggle]'));
  assert('universe closes on Escape + focus returns', uEsc === true && escFocus);
  // mobile drawer parity
  const drawerLinks = await up.evaluate(() => {
    document.querySelector('[data-menu-toggle]')?.click();
    const d = document.getElementById('mobile-nav-drawer');
    return {
      hidden: d?.hidden,
      hrefs: Array.from(d?.querySelectorAll('.drawer-universe a') ?? []).map((a) => a.getAttribute('href')),
      groups: Array.from(d?.querySelectorAll('.drawer-universe-label') ?? []).map((e) => e.textContent.trim()),
    };
  });
  assert('drawer universe has 4 groups', drawerLinks.groups.length === 4, JSON.stringify(drawerLinks.groups));
  for (const u of ['https://hackathon.creativegrace.tech', 'https://hackathon.creativegrace.tech/concordium', 'https://hackathon.creativegrace.tech/delphi', 'https://hackathon.creativegrace.tech/runwayguard/', 'https://hackathon.creativegrace.tech/holdshort-sol/', 'https://aerospace.creativegrace.tech', 'https://testnet.creativegrace.tech', 'https://poa.creativegrace.tech', '/work', '/lab', '/registry.json'])
    assert(`drawer links ${u}`, drawerLinks.hrefs.includes(u));
  await up.keyboard.press('Escape');
  await up.evaluate(() => { document.getElementById('mobile-nav-drawer').hidden = true; document.querySelector('[data-menu-toggle]')?.setAttribute('aria-expanded', 'false'); });
  await up.click('[data-universe-toggle]');
  await up.mouse.click(20, 500); // outside click
  const uOut = await up.evaluate(() => document.getElementById('universe-menu').hidden);
  assert('universe closes on outside click', uOut === true);
  for (const w of [375, 768, 1024, 1440, 1728]) {
    await up.setViewportSize({ width: w, height: 844 });
    await up.waitForTimeout(200);
    const ov = await up.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert(`no horizontal overflow @ ${w}px with universe`, !ov);
    if (w <= 768) {
      await up.click('[data-universe-toggle]');
      await up.waitForTimeout(150);
      const ov2 = await up.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      assert(`no horizontal overflow @ ${w}px with universe menu open`, !ov2);
      if (w === 375) {
        const geo = await up.evaluate(() => {
          const na = document.querySelector('.nav-actions')?.getBoundingClientRect();
          const ni = document.querySelector('.nav-inner')?.getBoundingClientRect();
          const um = document.getElementById('universe-menu')?.getBoundingClientRect();
          return {
            navGap: na && ni ? ni.right - na.right : null,
            menuLeft: um ? um.left : null,
            menuRight: um ? um.right : null,
          };
        });
        assert('mobile nav-actions flush to nav-inner right edge @ 375px', geo.navGap !== null && Math.abs(geo.navGap) <= 2, `navGap=${geo.navGap}`);
        assert('universe menu unclipped @ 375px', geo.menuLeft !== null && geo.menuLeft >= 8 && geo.menuRight <= 367, `left=${geo.menuLeft} right=${geo.menuRight}`);
      }
      await up.keyboard.press('Escape');
    }
  }
  await up.close();
}

// ---------- 10. Filters regression (category filters search all 16; 'all' returns to flagship-6) ----------
console.log('== Project filters (regression) ==');
await page.goto(BASE + '/work', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(300);
for (const cat of ['aerospace', 'systems', 'ai-agents', 'blockchain', 'hackathons', '3d-web']) {
  const expected = await page.$$eval('#project-grid .project-card', (cards, c) =>
    cards.filter((el) => (el.dataset.cats ?? '').split(' ').includes(c)).length, cat);
  await page.click(`#project-filters [data-filter="${cat}"]`);
  const visible = await page.$$eval('#project-grid .project-card:not([hidden])', (els) => els.length);
  assert(`filter "${cat}" shows ${expected} card(s) across all systems`, visible === expected, `visible=${visible}`);
  const expandHidden = !(await page.isVisible('#grid-expand'));
  assert(`expand button hidden while "${cat}" filter active`, expandHidden);
}
await page.click('#project-filters [data-filter="all"]');
const visibleAllBtn = await page.$$eval('#project-grid .project-card:not([hidden])', (els) => els.length);
assert('filter "all" returns to 6 flagships', visibleAllBtn === 6, `visible=${visibleAllBtn}`);

// ---------- 11. Screenshots ----------
console.log('== Screenshots ==');
// v7 sweep: /work, /contact and /grants at 375/768/1440 in dark + light (/ captured in 3b)
for (const route of ['/work', '/contact', '/grants']) {
  const name = route.slice(1);
  for (const w of [375, 768, 1440]) {
    for (const theme of ['dark', 'light']) {
      const sp = await ctx.newPage();
      watch(sp);
      await sp.setViewportSize({ width: w, height: w === 375 ? 844 : 900 });
      await sp.goto(BASE + route, { waitUntil: 'domcontentloaded' });
      await setTheme(sp, theme);
      await settleScroll(sp);
      await sp.screenshot({ path: `${SHOTS}/v7-${name}-${w}-${theme}.png` });
      await sp.close();
    }
  }
}
await page.setViewportSize({ width: 1728, height: 1000 });
await page.goto(BASE + '/', { waitUntil: 'networkidle' });
await setTheme(page, 'dark');
await settleScroll(page);
await page.screenshot({ path: `${SHOTS}/v6-desktop-1728-dark.png`, fullPage: true });
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(BASE + '/work', { waitUntil: 'domcontentloaded' });
const gridShot = await page.$('#project-grid');
if (gridShot) {
  await gridShot.scrollIntoViewIfNeeded();
  await setTheme(page, 'dark');
  await page.waitForTimeout(300);
  await gridShot.screenshot({ path: `${SHOTS}/v6-projects-subgrid-dark.png` });
}
await setTheme(page, 'dark');

// grant drawer light
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await setTheme(page, 'light');
await page.click('[data-open-grant]');
await page.waitForSelector('dialog#grant-brief[open]');
await page.waitForTimeout(800);
await page.screenshot({ path: `${SHOTS}/grant-drawer-light.png` });
await page.keyboard.press('Escape');
await setTheme(page, 'dark');

// tablet + laptop
const t768 = await ctx.newPage();
watch(t768);
await t768.setViewportSize({ width: 768, height: 1024 });
await t768.goto(BASE + '/', { waitUntil: 'networkidle' });
await t768.screenshot({ path: `${SHOTS}/tablet-768-dark.png` });
await t768.close();
const l1024 = await ctx.newPage();
watch(l1024);
await l1024.setViewportSize({ width: 1024, height: 768 });
await l1024.goto(BASE + '/', { waitUntil: 'networkidle' });
await l1024.screenshot({ path: `${SHOTS}/laptop-1024-dark.png` });
await l1024.close();

// ---------- 12. Command palette (adversarial) ----------
console.log('== Command palette ==');
const cp = await ctx.newPage();
watch(cp);
await cp.setViewportSize({ width: 1440, height: 900 });
await cp.goto(BASE + '/', { waitUntil: 'networkidle' });
await cp.keyboard.press('Control+k');
await cp.waitForSelector('dialog#cmd-palette[open]', { timeout: 3000 });
assert('palette opens via Ctrl+K', true);
const focusedId = await cp.evaluate(() => document.activeElement?.id);
assert('input focused on open', focusedId === 'cmd-input', focusedId);
const status0 = await cp.textContent('#cmd-status');
assert('aria-live shows all commands', /Showing \d+ commands/.test(status0 ?? ''), status0);
const allCmdLabels = await cp.$$eval('#cmd-results .cp-item .cp-label', (els) => els.map((e) => e.textContent));
assert('palette includes All 16 projects and Aviation & Orbital Lab',
  allCmdLabels.includes('All 16 projects') && allCmdLabels.includes('Aviation & Orbital Lab'),
  JSON.stringify(allCmdLabels.filter((l) => /Projects|Lab/i.test(l ?? ''))));

// typo tolerance
await cp.fill('#cmd-input', 'skypas');
await cp.waitForTimeout(150);
const skypasLabels = await cp.$$eval('#cmd-results .cp-item .cp-label', (els) => els.map((e) => e.textContent));
assert('"skypas" fuzzy-matches SkyPass', skypasLabels[0] === 'SkyPass' && skypasLabels.every(l => ['SkyPass', 'Aviation & Orbital Lab'].includes(l)), JSON.stringify(skypasLabels.slice(0, 3)));
const status1 = await cp.textContent('#cmd-status');
assert('aria-live count updates on query', /\d+ match/.test(status1 ?? ''), status1);
await cp.screenshot({ path: `${SHOTS}/cmd-palette-dark.png` });

await cp.fill('#cmd-input', 'trvia');
await cp.waitForTimeout(150);
const trviaLabels = await cp.$$eval('#cmd-results .cp-item .cp-label', (els) => els.map((e) => e.textContent));
assert('"trvia" typo-matches CG Trivia', trviaLabels.some((l) => /Trivia/i.test(l ?? '')), JSON.stringify(trviaLabels.slice(0, 3)));

// no-match state
await cp.fill('#cmd-input', 'zzqqxx');
await cp.waitForTimeout(150);
const statusNone = await cp.textContent('#cmd-status');
assert('empty state announces 0 matches', /No matches/.test(statusNone ?? ''), statusNone);

// arrow cycling + Enter navigates + closes
await cp.fill('#cmd-input', 'skypas');
await cp.waitForTimeout(150);
await cp.keyboard.press('ArrowDown');
await cp.keyboard.press('ArrowUp');
const activeIdx = await cp.evaluate(() => document.querySelector('#cmd-results .cp-item.is-active')?.id);
assert('ArrowDown/Up cycles active result', activeIdx === 'cmd-opt-0', activeIdx);
await cp.keyboard.press('Enter');
await cp.waitForTimeout(800);
assert('Enter navigates to /work/skypass', cp.url().includes('/work/skypass'), cp.url());
const palOpen = await cp.evaluate(() => document.getElementById('cmd-palette')?.open ?? false);
assert('palette auto-closed after navigation', !palOpen);

// actions: theme toggle + copy email
await cp.evaluate(() => { localStorage.setItem('cg-theme', 'dark'); document.documentElement.dataset.theme = 'dark'; });
await cp.keyboard.press('Control+k');
await cp.waitForSelector('dialog#cmd-palette[open]');
await cp.fill('#cmd-input', 'Toggle Dark');
await cp.waitForTimeout(150);
await cp.keyboard.press('Enter');
await cp.waitForTimeout(200);
const themeAfter = await cp.evaluate(() => document.documentElement.dataset.theme);
assert('"Toggle Dark" action flips theme', themeAfter === 'light', themeAfter);
const palStillOpen = await cp.evaluate(() => document.getElementById('cmd-palette')?.open);
assert('palette stays open for action feedback', palStillOpen === true);
await cp.fill('#cmd-input', 'Copy Email');
await cp.waitForTimeout(150);
await cp.keyboard.press('Enter');
await cp.waitForTimeout(250);
const clipEmail2 = await cp.evaluate(() => navigator.clipboard.readText());
assert('"Copy Email" action copies email', clipEmail2 === 'daniel@creativegrace.tech', clipEmail2);
const emailStatus = await cp.textContent('#cmd-status');
assert('email action shows confirmation', /Email copied/.test(emailStatus ?? ''), emailStatus);

// Escape closes & restores focus to trigger
await cp.keyboard.press('Escape');
await cp.waitForTimeout(300);
const afterEsc = await cp.evaluate(() => ({
  open: document.getElementById('cmd-palette')?.open ?? false,
  active: document.activeElement?.tagName + '.' + (document.activeElement?.className ?? ''),
}));
assert('Escape closes palette', !afterEsc.open);
assert('focus restored after Escape', /BUTTON|BODY/.test(afterEsc.active), afterEsc.active);

// open via nav trigger
await cp.click('[data-open-palette]');
await cp.waitForSelector('dialog#cmd-palette[open]');
assert('palette opens via nav trigger', true);
await cp.keyboard.press('Escape');

// Cmd-K while grant dialog open → grant closes first
await cp.click('[data-open-grant]');
await cp.waitForSelector('dialog#grant-brief[open]');
await cp.keyboard.press('Control+k');
await cp.waitForTimeout(300);
const gbOpen = await cp.evaluate(() => document.getElementById('grant-brief')?.open ?? false);
const cmdOpen = await cp.evaluate(() => document.getElementById('cmd-palette')?.open ?? false);
assert('⌘K closes grant brief before opening palette', !gbOpen && cmdOpen, `gb=${gbOpen} cmd=${cmdOpen}`);
await cp.keyboard.press('Escape');
await cp.close();

// palette at 375px — zero overflow with open dialog
const cpMob = await ctx.newPage();
watch(cpMob);
await cpMob.setViewportSize({ width: 375, height: 844 });
await cpMob.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await cpMob.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
await cpMob.keyboard.press('Control+k');
await cpMob.waitForSelector('dialog#cmd-palette[open]');
const ov = await cpMob.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
assert('no horizontal overflow @ 375px with palette open', ov);
await cpMob.screenshot({ path: `${SHOTS}/cmd-palette-mobile.png` });
await cpMob.close();

// ---------- 13. Aerospace mini-lab (on /lab) ----------
console.log('== Aerospace mini-lab ==');
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
const homeLabLinks = await page.evaluate(() => ({
  toLab: !!document.querySelector('#lab a[href="/lab"]'),
  toSkypass: !!document.querySelector('#lab a[href="/work/skypass"]'),
}));
assert('/ #lab links to /lab and /work/skypass', homeLabLinks.toLab && homeLabLinks.toSkypass, JSON.stringify(homeLabLinks));
await page.goto(BASE + '/lab', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(400);
const labVisible = await page.isVisible('.aero-lab');
assert('mini-lab renders on /lab', labVisible);

const total1 = await page.textContent('#fuel-total');
await page.click('[data-fuel-preset="los-lhr"]');
await page.waitForTimeout(200);
const total2 = await page.textContent('#fuel-total');
const noteLHR = await page.textContent('#fuel-preset-note');
assert('preset switch to Lagos→London updates preset note', /B767-300ER/.test(noteLHR ?? ''), noteLHR);
assert('preset switch updates total dispatch fuel', total1 !== total2 && /kg/.test(total2 ?? ''), `${total1} -> ${total2}`);
const gs2 = await page.textContent('#fuel-gs');
assert('ground speed computed (470-15=455 kt)', /455/.test(gs2 ?? ''), gs2);

// headwind slider 15 -> 80 should raise total fuel (slower gs = more burn)
const setRange = (sel, v) => page.evaluate(([s, val]) => {
  const inp = document.querySelector(s);
  inp.value = String(val);
  inp.dispatchEvent(new Event('input', { bubbles: true }));
}, [sel, v]);
await setRange('#fuel-wind', 80);
await page.waitForTimeout(150);
const total3 = await page.textContent('#fuel-total');
const num = (s) => Number((s ?? '').replace(/[^0-9.]/g, ''));
assert('headwind +80 increases dispatch fuel', num(total3) > num(total2), `${total2} -> ${total3}`);
const fuelStatus = await page.textContent('#fuel-status .txt');
assert('status describes fuel use as a percentage of capacity', /Estimated fuel use: [\d.]+% of usable capacity/.test(fuelStatus ?? ''), fuelStatus);
const barWidths = await page.$$eval('.fuel-bar .seg', (segs) => segs.map((s) => s.style.width));
assert('stacked fuel bar segments sized', barWidths.every((w) => w.endsWith('%')) && barWidths.some((w) => parseFloat(w) > 50), JSON.stringify(barWidths));
const labEl = await page.$('.aero-lab');
await labEl?.screenshot({ path: `${SHOTS}/aerospace-lab-fuel.png` });

// Tab 2 via keyboard
await page.focus('[data-lab-tab="fuel"]');
await page.keyboard.press('ArrowRight');
const skySel = await page.getAttribute('[data-lab-tab="sky"]', 'aria-selected');
const skyVisible = await page.isVisible('#lab-panel-sky');
assert('ArrowRight activates SkyPass tab', skySel === 'true' && skyVisible);
await page.keyboard.press('ArrowLeft');
const fuelSel = await page.getAttribute('[data-lab-tab="fuel"]', 'aria-selected');
assert('ArrowLeft returns to Fuel tab', fuelSel === 'true');
await page.click('[data-lab-tab="sky"]');

// sun slider status transitions: +5 daytime, -9 visible, -23 eclipsed (ISS 420km shadow ≈ -20.3°)
await setRange('#sky-sun', 5);
await page.waitForTimeout(120);
const st1 = await page.textContent('#sky-status .txt');
assert('sun +5° => Daytime / Glare', /Daytime.*Glare/i.test(st1 ?? ''), st1);
await setRange('#sky-sun', -9);
await page.waitForTimeout(120);
const st2 = await page.textContent('#sky-status .txt');
assert('sun -9° => could see it without a telescope', /could see it without a telescope/i.test(st2 ?? ''), st2);
await setRange('#sky-sun', -23);
await page.waitForTimeout(120);
const st3 = await page.textContent('#sky-status .txt');
assert('sun -23° => Eclipsed (420km ISS shadow)', /In Earth’s shadow/i.test(st3 ?? ''), st3);

// SVG updates with elevation
const satY1 = await page.$eval('#sky-sat', (e) => Number(e.getAttribute('cy')));
await setRange('#sky-el', 80);
await page.waitForTimeout(120);
const satY2 = await page.$eval('#sky-sat', (e) => Number(e.getAttribute('cy')));
assert('satellite dot moves on elevation change', satY2 < satY1, `${satY1} -> ${satY2}`);
const range80 = await page.textContent('#sky-range');
assert('slant range shrinks at high elevation', num(range80) < 1000, range80);
const shadowTick = await page.$eval('#sky-shadow-tick', (e) => e.getAttribute('y1'));
assert('shadow threshold tick positioned', shadowTick !== null && Number(shadowTick) > 50 && Number(shadowTick) < 104, shadowTick);
await setRange('#sky-sun', -9);
await setRange('#sky-el', 37);
await labEl?.screenshot({ path: `${SHOTS}/v6-skypass-lab.png` });

// lab at 375px
const labMob = await ctx.newPage();
watch(labMob);
await labMob.setViewportSize({ width: 375, height: 844 });
await labMob.goto(BASE + '/lab', { waitUntil: 'domcontentloaded' });
await labMob.waitForTimeout(500);
const labOv = await labMob.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
assert('no horizontal overflow @ 375px in mini-lab', labOv);
const labMobEl = await labMob.$('.aero-lab');
if (labMobEl) { await labMobEl.scrollIntoViewIfNeeded(); await labMobEl.screenshot({ path: `${SHOTS}/aerospace-lab-mobile.png` }); }
await labMob.close();

// ---------- 13c. Split testnet case studies + legacy redirect ----------
console.log('== trac/flop split + legacy redirect ==');
{
  const resp1 = await page.goto(BASE + '/work/trac-validator/', { waitUntil: 'domcontentloaded' });
  assert('/work/trac-validator/ returns 200', resp1?.status() === 200, String(resp1?.status()));
  const h1a = await page.textContent('h1');
  assert('/work/trac-validator/ renders title', /Trac Validator/.test(h1a ?? ''), h1a);
  const bodyA = await page.textContent('body');
  assert('/work/trac-validator/ has whitelist + monitor copy', /Issue #8/.test(bodyA ?? '') && /testnet\.creativegrace\.tech\/trac\//.test(bodyA ?? ''));

  const resp2 = await page.goto(BASE + '/work/flop-testnet/', { waitUntil: 'domcontentloaded' });
  assert('/work/flop-testnet/ returns 200', resp2?.status() === 200, String(resp2?.status()));
  const h1b = await page.textContent('h1');
  assert('/work/flop-testnet/ renders title', /FLOP Testnet Fleet/.test(h1b ?? ''), h1b);
  const bodyB = await page.textContent('body');
  assert('/work/flop-testnet/ has fleet monitor copy', /testnet\.creativegrace\.tech\/flop\//.test(bodyB ?? ''));
  assert(
    'no internal bot script names leak',
    !/Scout|Faucet Sniper|Voucher Spender|Gateway Enrollment/.test((bodyA ?? '') + (bodyB ?? '')),
  );

  // Legacy combined slug redirects client-side (meta refresh + JS replace).
  await page.goto(BASE + '/work/trac-flop-testnet/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  assert('/work/trac-flop-testnet/ redirects to trac-validator', page.url().includes('/work/trac-validator/'), page.url());
  await page.goto(BASE + '/work/trac-flop-testnet', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  assert('bare /work/trac-flop-testnet redirects too', page.url().includes('/work/trac-validator/'), page.url());

  assert(
    'dist/_redirects ships both 301 rules',
    existsSync(join(ROOT, 'dist/_redirects')) &&
      readFileSync(join(ROOT, 'dist/_redirects'), 'utf8').includes('/work/trac-flop-testnet /work/trac-validator/ 301') &&
      readFileSync(join(ROOT, 'dist/_redirects'), 'utf8').includes('/work/trac-flop-testnet/ /work/trac-validator/ 301'),
  );
}

// ---------- 14. llms.txt ----------
console.log('== llms.txt ==');
const llms = await fetch(`${BASE}/llms.txt`);
const llmsText = await llms.text();
assert('llms.txt returns HTTP 200', llms.status === 200, String(llms.status));
for (const sub of ['cgtrivia.creativegrace.tech', 'jury.creativegrace.tech', 'hackathon.creativegrace.tech', 'testnet.creativegrace.tech', 'poa.creativegrace.tech']) {
  assert(`llms.txt contains ${sub}`, llmsText.includes(sub));
}
for (const soc of ['github.com/DrDanielGrace', 'linkedin.com/in/danielayobamidelegrace', 'x.com/DrDanielGrace', 'x.com/aytosin2', 'youtube.com/@drdanielgrace', 'medium.com/@DrDanielGrace']) {
  assert(`llms.txt contains ${soc}`, llmsText.includes(soc));
}
for (const proof of ['216,361', '150+', 'SkyPass', 'Qt 6.12', 'Metal', 'CS50']) {
  assert(`llms.txt proof point "${proof}"`, llmsText.includes(proof));
}
assert('llms.txt has no secret patterns', !/sk-[a-zA-Z0-9]{8,}|api[_-]?key|password|bearer\s+[a-z0-9]/i.test(llmsText));
assert('llms.txt contains /work and /lab', llmsText.includes('/work') && llmsText.includes('/lab'));
assert('llms.txt contains email', llmsText.includes('daniel@creativegrace.tech'));

// ---------- 15. /grants print mode ----------
console.log('== /grants print export ==');
await page.goto(BASE + '/grants', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { (window).__printCalls = 0; window.print = () => { (window).__printCalls++; }; });
await page.click('[data-print-pdf]');
const printCalls = await page.evaluate(() => (window).__printCalls);
assert('Export button calls window.print()', printCalls === 1, String(printCalls));
await page.emulateMedia({ media: 'print' });
const printChecks = await page.evaluate(() => ({
  navHidden: getComputedStyle(document.querySelector('.site-nav')).display === 'none',
  footerHidden: getComputedStyle(document.querySelector('.site-footer')).display === 'none',
  btnHidden: Array.from(document.querySelectorAll('.no-print')).every((e) => getComputedStyle(e).display === 'none'),
  dossierShown: getComputedStyle(document.querySelector('.print-only')).display !== 'none',
  tabsHidden: getComputedStyle(document.querySelector('.grant-tabs')).display === 'none',
}));
assert('print: nav hidden', printChecks.navHidden);
assert('print: footer hidden', printChecks.footerHidden);
assert('print: export button hidden', printChecks.btnHidden);
assert('print: dossier header visible', printChecks.dossierShown);
assert('print: grant tabs hidden', printChecks.tabsHidden);
await page.screenshot({ path: `${SHOTS}/grants-print.png`, fullPage: true });
await page.emulateMedia({ media: 'screen' });

assert('zero pageerrors at end', pageErrors.length === 0, pageErrors.join(' | '));
assert('zero unexpected console errors at end', consoleErrors.length === 0, consoleErrors.join(' | '));

await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
