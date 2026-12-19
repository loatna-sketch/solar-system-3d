import type { BodyData } from '../data/bodies';
import { heliocentricPosition, type Vec3 } from './kepler';
import { moonGeocentric } from './moon';

/** Zwischenspeicher für die Mondvektoren relativ zum Elternkörper (wiederverwendet; Einträge werden überschrieben) */
const relative = new Map<string, Vec3>();

function store(map: Map<string, Vec3>, id: string, x: number, y: number, z: number): Vec3 {
  const v = map.get(id);
  if (v) {
    v[0] = x;
    v[1] = y;
    v[2] = z;
    return v;
  }
  const created: Vec3 = [x, y, z];
  map.set(id, created);
  return created;
}

/**
 * Heliozentrische Positionen (ekliptikal J2000, AU) aller Körper (ADR 0003).
 * - Ohne `parent`: Kepler-Bahn um die Sonne (Sonne = Ursprung).
 * - Mit `massRatio` an einem Mond (Erdmond, Charon): Die Bahn des Elternkörpers ist das Systembaryzentrum,
 *   Elternkörper = Baryzentrum − μ/(1+μ)·r_Mond. Übrige Planeten: Baryzentrum ≈ Körper (Versatz < 1e-2 R).
 * - Mond = Elternkörper + r_Mond (r_Mond = planetozentrische Kepler-Bahn; Erdmond mit `lunarTheory`: Mondtheorie Meeus 47, `sim/moon.ts`).
 *
 * `out` wird wiederverwendet (pro Frame aufrufen, ohne neue Map/Vec3 für bekannte Körper): Einträge werden in-place überschrieben
 * (übrig bleibt nur der Rückgabevektor von `heliocentricPosition`). Die zurückgegebenen Vektoren gehören dem Aufrufer, solange er `out` weiterreicht; ein späterer Aufruf überschreibt sie.
 */
export function heliocentricPositions(bodies: readonly BodyData[], jd: number, out: Map<string, Vec3> = new Map()): Map<string, Vec3> {
  for (const b of bodies) {
    const [x, y, z] = b.lunarTheory ? moonGeocentric(jd) : b.orbit ? heliocentricPosition(b.orbit, jd) : [0, 0, 0];
    store(b.parent ? relative : out, b.id, x, y, z);
  }
  for (const m of bodies) {
    if (!m.parent || !m.massRatio) continue;
    const p = out.get(m.parent)!;
    const r = relative.get(m.id)!;
    const k = m.massRatio / (1 + m.massRatio);
    p[0] -= k * r[0];
    p[1] -= k * r[1];
    p[2] -= k * r[2];
  }
  for (const m of bodies) {
    if (!m.parent) continue;
    const p = out.get(m.parent)!;
    const r = relative.get(m.id)!;
    store(out, m.id, p[0] + r[0], p[1] + r[1], p[2] + r[2]);
  }
  return out;
}
