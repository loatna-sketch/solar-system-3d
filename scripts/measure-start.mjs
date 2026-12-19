// Misst den Start (ADR 0007, M10.2): übertragene Bytes je Kategorie bis zur Netz-Ruhe, Zeit bis zum ersten Frame
// und bis zur Netz-Ruhe; Median aus 3 Läufen. Cache aus, SwiftShader (CLAUDE.md), 1280×720.
// Aufruf: npm run build && npx vite preview --port 4173 &  node scripts/measure-start.mjs [url] [läufe]
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('/opt/node-tools/node_modules/playwright'));
}

const url = process.argv[2] ?? 'http://localhost:4173/';
const runs = Number(process.argv[3] ?? 3);
const QUIET_MS = 2500;
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

function category(u) {
  const path = new URL(u).pathname;
  if (/\/textures\//.test(path)) return 'textures';
  if (/\.(js|css|html)$/.test(path) || path.endsWith('/')) return 'js/css';
  return 'data';
}

async function once(browser) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  const urls = new Map();
  const bytes = { 'js/css': 0, textures: 0, data: 0 };
  let open = 0;
  cdp.on('Network.requestWillBeSent', (e) => {
    if (!urls.has(e.requestId)) open++;
    urls.set(e.requestId, e.request.url);
  });
  cdp.on('Network.loadingFailed', () => open--);
  cdp.on('Network.loadingFinished', (e) => {
    open--;
    const u = urls.get(e.requestId);
    if (u?.startsWith('http')) bytes[category(u)] += e.encodedDataLength;
  });
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'commit' });
  await page.waitForFunction(() => performance.getEntriesByName('first-frame').length > 0, null, { timeout: 60000 });
  const firstFrame = await page.evaluate(() => performance.getEntriesByName('first-frame')[0].startTime);
  // Netz-Ruhe: 2,5 s ohne neue Antwort (fängt das verzögerte Nachladen von Gürtel und Sonden ein)
  let last = JSON.stringify(bytes);
  let quietSince = Date.now();
  while (Date.now() - quietSince < QUIET_MS) {
    await page.waitForTimeout(100);
    const now = JSON.stringify(bytes);
    if (now !== last || open > 0) {
      last = now;
      quietSince = Date.now();
    }
  }
  const idle = Date.now() - t0 - QUIET_MS;
  await page.context().close();
  return { bytes: { ...bytes }, firstFrame, idle };
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const results = [];
for (let i = 0; i < runs; i++) results.push(await once(browser));
await browser.close();

const med = {
  'js/css KB': median(results.map((r) => r.bytes['js/css'])) / 1024,
  'textures KB': median(results.map((r) => r.bytes.textures)) / 1024,
  'data KB': median(results.map((r) => r.bytes.data)) / 1024,
  'first-frame ms': median(results.map((r) => r.firstFrame)),
  'network-idle ms': median(results.map((r) => r.idle)),
};
med['total KB'] = med['js/css KB'] + med['textures KB'] + med['data KB'];
for (const [k, v] of Object.entries(med)) console.log(`${k.padEnd(16)} ${v.toFixed(k.includes('ms') ? 0 : 1)}`);
