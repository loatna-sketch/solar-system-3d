import { describe, expect, it } from 'vitest';
import { bodies, comets } from '../data/bodies';
import craftIndex from '../../public/data/spacecraft/index.json';
import satelliteIndex from '../../public/data/satellites/index.json';
import { facts } from '../data/facts';
import { infoRows } from '../ui/infoPanel';
import { buildPages, buildSitemap, SITE } from './bodyPages';

const pages = buildPages();
const ids = [...bodies, ...comets, ...craftIndex.spacecraft, ...satelliteIndex.satellites].map((b) => b.id);
const page = (id: string) => pages.find((p) => p.id === id)!.html;

describe('statische Körper-Seiten (ADR 0012)', () => {
  it('je Objekt genau eine Seite', () => {
    expect(pages.map((p) => p.id)).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('Titel und Beschreibung sind eindeutig, Beschreibung ≤ 160 Zeichen', () => {
    expect(new Set(pages.map((p) => p.title)).size).toBe(pages.length);
    expect(new Set(pages.map((p) => p.description)).size).toBe(pages.length);
    for (const p of pages) expect(p.description.length, p.id).toBeLessThanOrEqual(160);
  });

  it('jede Seite: Sprache, canonical auf sich selbst, App-Link, ≤ 10 KB, kein Skript, keine Lücken', () => {
    for (const p of pages) {
      expect(p.html, p.id).toContain('<html lang="de">');
      expect(p.html).toContain(`<link rel="canonical" href="${SITE}k/${p.id}/">`);
      expect(p.html).toContain(`href="../../?focus=${p.id}"`);
      expect(new TextEncoder().encode(p.html).length).toBeLessThanOrEqual(10_000);
      expect(p.html).not.toMatch(/<script|undefined|NaN|\[object/);
      const sentences = p.html.match(/<\/h1>\n<p>(.*)<\/p>/)![1]!.replace(/<[^>]+>/g, '');
      expect(sentences.length, p.id).toBeGreaterThan(80);
    }
  });

  it('interne Links zeigen auf vorhandene Seiten', () => {
    for (const p of pages) for (const [, id] of p.html.matchAll(/href="\.\.\/([^./"]+)\/"/g)) expect(ids, `${p.id} → ${id}`).toContain(id);
  });

  it('Sitemap: Startseite und jede Seite', () => {
    const locs = [...buildSitemap(pages).matchAll(/<loc>(.*)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toEqual([SITE, ...ids.map((id) => `${SITE}k/${id}/`)]);
  });

  it('Werte wie im Info-Panel, ohne zeitabhängige Zeilen', () => {
    expect(page('mars')).toMatch(/3\s390 km/);
    expect(page('mars')).toContain('href="../phobos/"');
    expect(page('mars')).not.toContain('Entfernung Sonne');
    expect(page('voyager1')).toContain('05.09.1977');
    expect(page('iss')).not.toContain('Geschwindigkeit');
    expect(page('gaia')).toContain('abgeschaltet');
    expect(page('moon')).toContain('Der Mond ist der Mond der');
    expect(page('iss')).toContain('Die ISS umkreist');
  });

  it('„Wusstest du?“ mit demselben Text wie im Panel, nur bei vorhandenem Eintrag', () => {
    for (const f of facts) expect(page(f.id), f.id).toContain(f.de.replace(/"/g, '&quot;'));
    expect(page('phobos')).not.toContain('Wusstest du?');
  });

  it('kein Sterntag aus der Platzhalter-Rotation, „chaotisch“ für Hyperion, Nix, Hydra', () => {
    expect(page('dysnomia')).not.toContain('Sterntag');
    for (const id of ['hyperion', 'nix', 'hydra']) {
      expect(page(id), id).toContain('<dt>Sterntag</dt><dd>chaotisch</dd>');
      expect(page(id), id).toContain('Die Rotation ist chaotisch');
    }
    expect(page('mimas')).toContain('Sterntag');
    expect(page('mimas')).toContain('Inklination i (zur Ekliptik)');
  });

  it.each([
    ['himalia', 'Pilcher et al. 2012', 'Himalia_(moon)'],
    ['phoebe', 'Gomes-Júnior et al. 2020', 'Phoebe_(moon)'],
    ['nereid', 'Kiss et al. 2016', 'Nereid_(moon)'],
  ])('%s: Sterntag wie im Panel, Quelle im Fuß (M15.5)', (id, paper, article) => {
    const day = infoRows(bodies.find((b) => b.id === id)!, new Map(), bodies).find((r) => r.key === 'day')!.value;
    expect(page(id)).toContain(`<dt>Sterntag</dt><dd>${day}</dd>`);
    expect(page(id)).toContain(`Rotation: ${paper}, zitiert nach https://en.wikipedia.org/wiki/${article}.`);
  });
});
