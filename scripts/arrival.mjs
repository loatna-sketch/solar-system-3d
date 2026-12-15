// Ankunft eines Orbiters (ADR 0005, Nachtrag M8.9): erstes lokales Minimum des Planetenabstands im Begegnungsabschnitt
// (= Periapsis der Einschussbahn). Reine Funktionen, ohne Netz; genutzt von fetch-spacecraft.mjs, add-arrival.mjs und den Tests.

/** Begegnungen länger als dies (Tage) gelten als Orbiter-Abschnitt; kürzere sind Vorbeiflüge mit genau einem Minimum */
export const ORBITER_MIN_DAYS = 365;

const norm = (v) => Math.hypot(v[0], v[1], v[2]);

function hermite(t0, r0, v0, t1, r1, v1, t) {
  const h = t1 - t0;
  const s = (t - t0) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  return r0.map((_, k) => h00 * r0[k] + h10 * h * v0[k] + h01 * r1[k] + h11 * h * v1[k]);
}

/**
 * @param rows  [{t, r, v}] aufsteigend, r/v planetozentrisch (Vec3)
 * @param closestJd  größte Annäherung des Abschnitts (JD)
 * @returns JD der Ankunft: bei Vorbeiflügen (Abschnitt ≤ ORBITER_MIN_DAYS) und ohne inneres Minimum `closestJd`
 */
export function arrivalJd(rows, closestJd) {
  if (rows.length < 3 || rows[rows.length - 1].t - rows[0].t <= ORBITER_MIN_DAYS) return closestJd;
  const d = rows.map((p) => norm(p.r));
  let k = 1;
  while (k < rows.length - 1 && !(d[k] <= d[k - 1] && d[k] <= d[k + 1])) k++;
  if (k >= rows.length - 1) return closestJd;
  // Verfeinern: Ternärsuche je Nachbarintervall von k, das kleinere Minimum gewinnt
  const dist = (a, b, t) => norm(hermite(a.t, a.r, a.v, b.t, b.r, b.v, t));
  let best = { t: rows[k].t, d: d[k] };
  for (const [a, b] of [[rows[k - 1], rows[k]], [rows[k], rows[k + 1]]]) {
    let lo = a.t;
    let hi = b.t;
    for (let i = 0; i < 60; i++) {
      const m1 = lo + (hi - lo) / 3;
      const m2 = hi - (hi - lo) / 3;
      if (dist(a, b, m1) < dist(a, b, m2)) hi = m2;
      else lo = m1;
    }
    const t = (lo + hi) / 2;
    const dm = dist(a, b, t);
    if (dm < best.d) best = { t, d: dm };
  }
  return Number(best.t.toFixed(6));
}

/** Zeilen eines Begegnungsabschnitts der Bahn-Datei (`frame` = Körper, t/r/v flach) im Fenster [start, end] */
export function sectionRows(track, body, start, end) {
  const s = track.sections.find((x) => x.frame === body && x.t[0] >= start - 1e-6 && x.t[x.t.length - 1] <= end + 1e-6);
  if (!s) throw new Error(`kein Abschnitt ${body} ${start}–${end}`);
  return s.t.map((t, i) => ({ t, r: s.r.slice(3 * i, 3 * i + 3), v: s.v.slice(3 * i, 3 * i + 3) }));
}
