import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bodies } from '../data/bodies';
import { COMPRESSED, REAL, sceneRadius, toScene } from '../scale';
import type { Vec3 } from '../sim/kepler';
import { heliocentricPositions } from '../sim/system';
import { spacecraftPosition, trackCoverage, type PlanetPosition, type SpacecraftTrack } from '../sim/spacecraft';
import {
  craftFocusSystem,
  createSpacecraftScene,
  displayEncounters,
  drawRangeIndex,
  encounterJumpJd,
  isDisplayEncounter,
  localRanges,
  markerScenePosition,
  subdivideSection,
  SUBDIVISIONS,
  type PlanetFrame,
  type SpacecraftContext,
} from './spacecraft';

const DIR = new URL('../../public/data/spacecraft/', import.meta.url);
const index = JSON.parse(readFileSync(new URL('index.json', DIR), 'utf8')) as { spacecraft: { id: string; name: string; encounters: { body: string; start: number; end: number; closestJd: number; arrivalJd: number; closestKm: number }[] }[] };
const tracks = new Map(index.spacecraft.map((s) => [s.id, JSON.parse(readFileSync(new URL(`${s.id}.json`, DIR), 'utf8')) as SpacecraftTrack]));
const planetAt: PlanetPosition = (id, jd) => heliocentricPositions(bodies, jd).get(id)!;
const jupiterJd = index.spacecraft.find((s) => s.id === 'voyager1')!.encounters.find((e) => e.body === 'jupiter')!.closestJd;
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const times = Array.from({ length: 201 }, (_, i) => i); // 1 Vertex je Tag, 0…200

describe('drawRangeIndex', () => {
  it('0 vor Beginn, alle nach Ende, genau am Vertex inklusive', () => {
    expect(drawRangeIndex(times, -1)).toBe(0);
    expect(drawRangeIndex(times, 0)).toBe(1);
    expect(drawRangeIndex(times, 50)).toBe(51);
    expect(drawRangeIndex(times, 50.5)).toBe(51);
    expect(drawRangeIndex(times, 200)).toBe(201);
    expect(drawRangeIndex(times, 1e9)).toBe(201);
  });
  it('ist monoton', () => {
    let last = 0;
    for (let jd = -5; jd < 210; jd += 0.37) {
      const c = drawRangeIndex(times, jd);
      expect(c).toBeGreaterThanOrEqual(last);
      last = c;
    }
  });
});

describe('localRanges (Fenster ±60 d)', () => {
  it('mitten im Abschnitt: Fenster 40…160, Vergangenheit und Zukunft teilen den Vertex bei jd', () => {
    const r = localRanges(times, 100, 60);
    expect(r).toEqual({ pastStart: 40, pastCount: 61, futureStart: 100, futureCount: 61 });
  });
  it('vor dem Abschnitt: nur Zukunft, im Fenster', () => {
    const r = localRanges(times, -30, 60);
    expect(r.pastCount).toBe(0);
    expect(r.futureStart).toBe(0);
    expect(r.futureCount).toBe(31); // 0…30
  });
  it('nach dem Abschnitt: nur Vergangenheit', () => {
    const r = localRanges(times, 250, 60);
    expect(r.pastStart).toBe(190);
    expect(r.pastCount).toBe(11); // 190…200
    expect(r.futureCount).toBeLessThanOrEqual(1); // höchstens der geteilte Endvertex, zeichnet nichts
  });
  it('weit außerhalb: leer', () => {
    expect(localRanges(times, 500, 60)).toEqual({ pastStart: 0, pastCount: 0, futureStart: 0, futureCount: 0 });
    expect(localRanges(times, -500, 60)).toEqual({ pastStart: 0, pastCount: 0, futureStart: 0, futureCount: 0 });
  });
  it('zeigt höchstens 2 · 60 d + 1 Vertex', () => {
    const r = localRanges(times, 100, 60);
    expect(r.pastCount + r.futureCount - 1).toBeLessThanOrEqual(121);
  });
});

describe('Start bei der Erde ist keine Begegnung', () => {
  it('der erste Abschnitt jeder Datei (Erde) zählt nicht, alle späteren Begegnungen schon', () => {
    for (const [id, track] of tracks) {
      expect(track.sections[0].frame, id).toBe('earth');
      expect(isDisplayEncounter(track, 0), id).toBe(false);
      track.sections.forEach((sec, k) => {
        if (k > 0) expect(isDisplayEncounter(track, k), `${id}#${k}`).toBe(sec.frame !== 'sun');
      });
    }
    expect(tracks.get('voyager1')!.sections.some((_, k) => isDisplayEncounter(tracks.get('voyager1')!, k))).toBe(true);
  });
});

describe('subdivideSection', () => {
  it('8 Teilintervalle je Intervall, trifft die Stützpunkte exakt', () => {
    const sec = tracks.get('voyager1')!.sections[2]; // Jupiter
    const sub = subdivideSection(sec);
    const m = sec.t.length;
    expect(sub.t).toHaveLength(SUBDIVISIONS * (m - 1) + 1);
    for (let i = 0; i < m; i++) {
      expect(sub.t[i * SUBDIVISIONS]).toBe(sec.t[i]);
      expect(dist(sub.r[i * SUBDIVISIONS], [sec.r[3 * i], sec.r[3 * i + 1], sec.r[3 * i + 2]])).toBeLessThan(1e-15);
    }
    for (let i = 1; i < sub.t.length; i++) expect(sub.t[i]).toBeGreaterThan(sub.t[i - 1]);
  });
});

describe('markerScenePosition', () => {
  const jupiterFrame = (cfg: typeof COMPRESSED, detail: boolean) => (id: string): PlanetFrame | undefined =>
    id === 'jupiter'
      ? { position: toScene(planetAt('jupiter', jupiterJd), cfg), radiusKm: bodies.find((b) => b.id === 'jupiter')!.radiusKm, detail }
      : undefined;

  it('REAL, Kreuzflug 2025: Marker = toScene(spacecraftPosition) (< 1e-9)', () => {
    const track = tracks.get('voyager1')!;
    const jd = 2460676.5;
    const p = markerScenePosition(track, jd, REAL, planetAt, () => undefined)!;
    expect(dist(p, toScene(spacecraftPosition(track, jd, planetAt)!, REAL))).toBeLessThan(1e-9);
  });
  it('REAL, Jupiter-Vorbeiflug: lokal = heliozentrisch (< 1e-6 Einheiten)', () => {
    const track = tracks.get('voyager1')!;
    const local = markerScenePosition(track, jupiterJd, REAL, planetAt, jupiterFrame(REAL, true))!;
    const helio = markerScenePosition(track, jupiterJd, REAL, planetAt, jupiterFrame(REAL, false))!;
    expect(dist(local, helio)).toBeLessThan(1e-6);
  });
  it('komprimiert, außerhalb der Kugel: lokal nur bei sichtbarer Detailstufe', () => {
    const track = tracks.get('voyager1')!;
    const jd = 2460676.5; // Kreuzflug 2025
    const p = markerScenePosition(track, jd, COMPRESSED, planetAt, jupiterFrame(COMPRESSED, true))!;
    expect(dist(p, toScene(spacecraftPosition(track, jd, planetAt)!, COMPRESSED))).toBeLessThan(1e-9);
  });
  it('komprimiert: heliozentrisch in der Kugel → Mondgesetz außerhalb, mit und ohne Detailstufe (M12.5)', () => {
    const track = tracks.get('voyager1')!;
    const helio = markerScenePosition(track, jupiterJd, COMPRESSED, planetAt, jupiterFrame(COMPRESSED, false))!;
    const local = markerScenePosition(track, jupiterJd, COMPRESSED, planetAt, jupiterFrame(COMPRESSED, true))!;
    const jupiter = toScene(planetAt('jupiter', jupiterJd), COMPRESSED);
    const heliocentric = toScene(spacecraftPosition(track, jupiterJd, planetAt)!, COMPRESSED);
    expect(dist(heliocentric, jupiter)).toBeLessThan(0.05); // heliozentrisch fast in der Mitte (R ≈ 0,87)
    expect(dist(local, jupiter)).toBeGreaterThan(sceneRadius(69911, COMPRESSED)); // Mondgesetz: ≈ 349 000 km → mehrere Radien
    expect(dist(helio, local)).toBeLessThan(1e-6);
  });
  it('komprimiert, Cassini um Venus 1998 (M12.5): nie in der Kugel, kein Sprung', () => {
    const track = tracks.get('cassini')!;
    const R = sceneRadius(bodies.find((b) => b.id === 'venus')!.radiusKm, COMPRESSED);
    let previous: Vec3 | null = null;
    let jumps = 0;
    // 1998-04-16 bis 05-06 in 6-min-Schritten (Periapsis bewegt sich schnell): Eintritt in die Kugel, Begegnung, Austritt
    for (let jd = 2450919.5; jd <= 2450939.5; jd += 1 / 240) {
      const venus = toScene(planetAt('venus', jd), COMPRESSED);
      const frame = (id: string): PlanetFrame | undefined => (id === 'venus' ? { position: venus, radiusKm: 6052, detail: false } : undefined);
      const p = markerScenePosition(track, jd, COMPRESSED, planetAt, frame)!;
      const rel: Vec3 = [p[0] - venus[0], p[1] - venus[1], p[2] - venus[2]];
      expect(Math.hypot(...rel)).toBeGreaterThan(R * (1 - 1e-3));
      if (previous && dist(rel, previous) > R) jumps++;
      previous = rel;
    }
    expect(jumps).toBe(0);
  });
  it.each([
    ['cassini', 'venus', 2450930],
    ['pioneer10', 'jupiter', 2442000],
    ['voyager2', 'jupiter', 2444063],
  ])('komprimiert, %s/%s: kein Sprung am Kugelrand (M12.5)', (craft, bodyId, around) => {
    const track = tracks.get(craft)!;
    const radiusKm = bodies.find((b) => b.id === bodyId)!.radiusKm;
    const R = sceneRadius(radiusKm, COMPRESSED);
    const marker = (jd: number) => {
      const position = toScene(planetAt(bodyId, jd), COMPRESSED);
      const p = markerScenePosition(track, jd, COMPRESSED, planetAt, (id) => (id === bodyId ? { position, radiusKm, detail: false } : undefined))!;
      const inside = dist(toScene(spacecraftPosition(track, jd, planetAt)!, COMPRESSED), position) < R;
      return { inside, rel: [p[0] - position[0], p[1] - position[1], p[2] - position[2]] as Vec3 };
    };
    let edges = 0;
    const [start, end] = trackCoverage(track);
    for (let jd = Math.max(start, around - 200); jd + 1 < Math.min(end, around + 200); jd += 1) {
      if (marker(jd).inside === marker(jd + 1).inside) continue;
      let [a, b] = [jd, jd + 1];
      for (let i = 0; i < 40; i++) {
        const m = (a + b) / 2;
        if (marker(m).inside === marker(a).inside) a = m;
        else b = m;
      }
      expect(dist(marker(a).rel, marker(b).rel)).toBeLessThan(0.01 * R);
      edges++;
    }
    expect(edges).toBeGreaterThan(0);
  });
  it('Start bei der Erde wird nie lokal dargestellt', () => {
    const track = tracks.get('voyager1')!;
    const jd = track.sections[0].t[1];
    const earth = (id: string): PlanetFrame | undefined => (id === 'earth' ? { position: [0, 0, 0], radiusKm: 6371, detail: true } : undefined);
    const p = markerScenePosition(track, jd, COMPRESSED, planetAt, earth)!;
    expect(dist(p, toScene(spacecraftPosition(track, jd, planetAt)!, COMPRESSED))).toBeLessThan(1e-9);
  });
  it('null außerhalb der Abdeckung', () => {
    expect(markerScenePosition(tracks.get('voyager1')!, 2400000, COMPRESSED, planetAt, () => undefined)).toBeNull();
  });
});

describe('Szene', () => {
  afterEach(() => vi.unstubAllGlobals());
  const stubDom = () => vi.stubGlobal('document', { createElement: () => ({ style: {}, dataset: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {} }) });
  const craftScene = () => {
    stubDom();
    const entries = index.spacecraft.map((s) => ({ id: s.id, name: s.name }));
    return createSpacecraftScene(entries, entries.map((e) => tracks.get(e.id)!), planetAt);
  };
  const jupiterDetail = (detail: boolean): SpacecraftContext => ({
    jd: jupiterJd,
    cfg: COMPRESSED,
    scaleStamp: 1,
    anchor: [0, 0, 0],
    planetAt,
    shown: () => true,
    tracks: true,
    planet: (id) => (id === 'jupiter' ? { position: toScene(planetAt('jupiter', jupiterJd), COMPRESSED), radiusKm: 69911, detail } : undefined),
  });

  it('Marker und Spuren nur in der Abdeckung', () => {
    const scene = craftScene();
    scene.update({ ...jupiterDetail(false), jd: 2400000 });
    expect(scene.crafts.every((c) => !c.active && !c.root.visible)).toBe(true);
    scene.update(jupiterDetail(false));
    const v1 = scene.crafts.find((c) => c.id === 'voyager1')!;
    expect(v1.active).toBe(true);
    expect(v1.root.visible).toBe(true);
    expect(v1.label.element.textContent).toBe('Voyager 1');
  });

  it('verborgene Sonde: kein Marker, keine Spuren; beim Einblenden im selben update am richtigen Ort (ADR 0010)', () => {
    const scene = craftScene();
    const v1 = scene.crafts.find((c) => c.id === 'voyager1')!;
    const visibleLines = () => scene.group.children.filter((c) => c.type !== 'Points' && c.visible);
    scene.update({ ...jupiterDetail(true), shown: () => false });
    expect(scene.crafts.every((c) => !c.active && !c.root.visible)).toBe(true);
    expect(visibleLines()).toHaveLength(0);
    // nur die gewählte Sonde zeigen
    scene.update({ ...jupiterDetail(true), shown: (id) => id === 'voyager1' });
    expect(scene.crafts.filter((c) => c.active).map((c) => c.id)).toEqual(['voyager1']);
    expect(visibleLines().length).toBeGreaterThan(0);
    const ctx = jupiterDetail(true);
    const expected = markerScenePosition(tracks.get('voyager1')!, jupiterJd, ctx.cfg, planetAt, ctx.planet)!;
    expect(dist(v1.root.position.toArray(), expected)).toBeLessThan(1e-12);
  });

  it('tracks aus: keine Spuren (auch keine lokalen), Marker bleibt; danach wieder da (ADR 0010)', () => {
    const scene = craftScene();
    const v1 = scene.crafts.find((c) => c.id === 'voyager1')!;
    const visibleLines = () => scene.group.children.filter((c) => c.type !== 'Points' && c.visible);
    scene.update(jupiterDetail(true));
    const before = visibleLines().length;
    scene.update({ ...jupiterDetail(true), tracks: false });
    expect(visibleLines()).toHaveLength(0);
    expect(v1.active).toBe(true);
    expect(v1.root.visible).toBe(true);
    scene.update(jupiterDetail(true));
    expect(visibleLines()).toHaveLength(before);
  });

  it('Vergangenheit/Zukunft: Draw-Ranges decken die Segmente lückenlos ab', () => {
    const scene = craftScene();
    scene.update(jupiterDetail(false));
    const lines = scene.group.children.filter((c): c is import('three').LineSegments => c.type === 'LineSegments');
    const [past, future] = [lines[0], lines[1]]; // erste Sonde = Voyager 1
    const n = past.geometry.index!.count;
    expect(past.geometry.drawRange.count + future.geometry.drawRange.count).toBe(n);
    expect(future.geometry.drawRange.start).toBe(past.geometry.drawRange.count);
    expect(past.geometry.drawRange.count).toBeGreaterThan(0);
    expect(future.geometry.drawRange.count).toBeGreaterThan(0);
  });

  it('lokale Spur nur bei Detailstufe; dann fehlt der Begegnungsabschnitt in der heliozentrischen Spur', () => {
    const scene = craftScene();
    const localLines = () => scene.group.children.filter((c): c is import('three').Line => c.type === 'Line' && c.visible);
    const helioSegments = () => (scene.group.children.find((c) => c.type === 'LineSegments') as import('three').LineSegments).geometry.index!.count;
    scene.update(jupiterDetail(false));
    expect(localLines()).toHaveLength(0);
    const full = helioSegments();
    scene.update(jupiterDetail(true));
    expect(localLines().length).toBeGreaterThanOrEqual(1);
    expect(helioSegments()).toBeLessThan(full);
    scene.update(jupiterDetail(false));
    expect(localLines()).toHaveLength(0);
    expect(helioSegments()).toBe(full);
  });

  it('Draw-Ranges bleiben mit ausgeblendetem Begegnungsabschnitt lückenlos (vor, in und nach der Begegnung)', () => {
    const scene = craftScene(); // einmal bauen (teuer: Spuren unterteilen, Planetenpositionen je Vertex), wie zur Laufzeit nur aktualisieren
    for (const jd of [jupiterJd - 100, jupiterJd, jupiterJd + 100]) {
      scene.update({ ...jupiterDetail(true), jd });
      const [past, future] = scene.group.children.filter((c): c is import('three').LineSegments => c.type === 'LineSegments');
      expect(past.geometry.drawRange.count + future.geometry.drawRange.count).toBe(past.geometry.index!.count);
      expect(future.geometry.drawRange.start).toBe(past.geometry.drawRange.count);
    }
  });

  it('lokale Spur zeigt höchstens ±60 d', () => {
    const scene = craftScene();
    scene.update(jupiterDetail(true));
    const lines = scene.group.children.filter((c): c is import('three').Line => c.type === 'Line' && c.visible);
    const sec = tracks.get('voyager1')!.sections[2];
    const sub = subdivideSection(sec);
    for (const line of lines) {
      const { start, count } = line.geometry.drawRange;
      expect(sub.t[start + count - 1] - sub.t[start]).toBeLessThanOrEqual(120 + 1e-6);
    }
  });
});

describe('Fokus-System einer Sonde (M8.3)', () => {
  const v1 = tracks.get('voyager1')!;
  it('in einer Begegnung der Begegnungskörper, im Kreuzflug und beim Start null', () => {
    expect(craftFocusSystem(v1, jupiterJd)).toBe('jupiter');
    expect(craftFocusSystem(v1, jupiterJd - 200)).toBeNull();
    expect(craftFocusSystem(v1, v1.sections[0].t[0] + 0.1)).toBeNull(); // Start bei der Erde ist keine Begegnung
    expect(craftFocusSystem(v1, 0)).toBeNull(); // außerhalb der Abdeckung
  });
  it('Begegnungsliste ohne den Erdstart', () => {
    const e = index.spacecraft.find((s) => s.id === 'voyager1')!;
    const list = displayEncounters(e as Parameters<typeof displayEncounters>[0]);
    expect(list.map((x) => x.body)).toEqual(['jupiter', 'saturn']);
  });
});

describe('Ankunft und Sprungziel (M8.9)', () => {
  const jdOfDate = (iso: string) => Date.parse(iso) / 86_400_000 + 2440587.5;
  const enc = (id: string, body: string) => index.spacecraft.find((s) => s.id === id)!.encounters.find((e) => e.body === body)!;
  it('Cassini/Saturn 2004-07-01 ± 1 d, Juno/Jupiter 2016-07-05 ± 1 d (nicht das Missionsende)', () => {
    expect(Math.abs(enc('cassini', 'saturn').arrivalJd - jdOfDate('2004-07-01T00:00:00Z'))).toBeLessThan(1);
    expect(Math.abs(enc('juno', 'jupiter').arrivalJd - jdOfDate('2016-07-05T00:00:00Z'))).toBeLessThan(1);
    expect(enc('cassini', 'saturn').closestJd - enc('cassini', 'saturn').arrivalJd).toBeGreaterThan(1000);
  });
  it('Vorbeiflüge: arrivalJd = closestJd (Voyager 2/Neptun 1989-08-25 ± 1 d)', () => {
    const n = enc('voyager2', 'neptune');
    expect(n.arrivalJd).toBe(n.closestJd);
    expect(Math.abs(n.arrivalJd - jdOfDate('1989-08-25T12:00:00Z'))).toBeLessThan(1);
    for (const s of index.spacecraft) for (const e of s.encounters) if (e.end - e.start <= 365) expect(e.arrivalJd).toBe(e.closestJd);
    for (const s of index.spacecraft) for (const e of s.encounters) expect(e.arrivalJd >= e.start && e.arrivalJd <= e.end).toBe(true);
  });
  it('Button springt auf arrivalJd − 2 d (innerhalb der Abdeckung)', () => {
    const e = enc('cassini', 'saturn');
    const cov = trackCoverage(tracks.get('cassini')!);
    expect(encounterJumpJd(e, cov)).toBeCloseTo(e.arrivalJd - 2, 9);
    expect(encounterJumpJd(e, [e.arrivalJd, e.arrivalJd + 10])).toBe(e.arrivalJd + 1);
  });
});
