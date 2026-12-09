import type { BodyData } from '../data/bodies';
import { heliocentricPosition, type Vec3 } from './kepler';

/**
 * Heliozentrische Positionen (ekliptikal J2000, AU) aller Körper (ADR 0003).
 * - Ohne `parent`: Kepler-Bahn um die Sonne (Sonne = Ursprung).
 * - Mit `massRatio` an einem Mond (Erdmond, Charon): Die Bahn des Elternkörpers ist das Systembaryzentrum,
 *   Elternkörper = Baryzentrum − μ/(1+μ)·r_Mond. Übrige Planeten: Baryzentrum ≈ Körper (Versatz < 1e-3 R).
 * - Mond = Elternkörper + r_Mond (r_Mond = planetozentrische Kepler-Bahn).
 */
export function heliocentricPositions(bodies: readonly BodyData[], jd: number): Map<string, Vec3> {
  const positions = new Map<string, Vec3>();
  const relative = new Map<string, Vec3>();
  for (const b of bodies) {
    if (b.parent) relative.set(b.id, heliocentricPosition(b.orbit!, jd));
    else positions.set(b.id, b.orbit ? heliocentricPosition(b.orbit, jd) : [0, 0, 0]);
  }
  for (const m of bodies) {
    if (!m.parent || !m.massRatio) continue;
    const p = positions.get(m.parent)!;
    const r = relative.get(m.id)!;
    const k = m.massRatio / (1 + m.massRatio);
    positions.set(m.parent, [p[0] - k * r[0], p[1] - k * r[1], p[2] - k * r[2]]);
  }
  for (const m of bodies) {
    if (!m.parent) continue;
    const p = positions.get(m.parent)!;
    const r = relative.get(m.id)!;
    positions.set(m.id, [p[0] + r[0], p[1] + r[1], p[2] + r[2]]);
  }
  return positions;
}
