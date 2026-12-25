// Schreibt nach `vite build` die statischen Körper-Seiten und die Sitemap nach dist/ (ADR 0012, M15.2).
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const { module } = await runnerImport('/src/pages/bodyPages.ts', { root, configFile: false, logLevel: 'warn' });
const pages = module.buildPages();
for (const page of pages) {
  await mkdir(`${root}dist/${page.path}`, { recursive: true });
  await writeFile(`${root}dist/${page.path}index.html`, page.html);
}
await writeFile(`${root}dist/sitemap.xml`, module.buildSitemap(pages));
const sizes = pages.map((p) => Buffer.byteLength(p.html));
console.log(`${pages.length} Körper-Seiten, ${Math.min(...sizes)}–${Math.max(...sizes)} Bytes`);
