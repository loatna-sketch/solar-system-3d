// Einmalig ausführen: node scripts/fetch-belt.mjs   (hinter einem HTTP-Proxy: NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=<ca-bundle> voranstellen)
// Liest JPL ssd.jpl.nasa.gov/dat/ELEMENTS.NUMBR (Zeilen nach Nummer sortiert, oskulierende Elemente) als Stream,
// behält 2,06 < a < 3,28 AU ohne (1) Ceres, bricht nach N Treffern ab und schreibt public/data/belt.json (ADR 0003, „Gürtel“).
// Format: flache Arrays, Winkel in Grad, a in AU, alle Elemente auf die gemeinsame Epoche `epochJd` gebracht (L fortgeschrieben mit n).
// Die CI nutzt nur die committete Datei.
import { writeFileSync } from 'node:fs';

const URL_ = 'https://ssd.jpl.nasa.gov/dat/ELEMENTS.NUMBR';
const OUT = new URL('../public/data/belt.json', import.meta.url);
const COUNT = 5000;
const A_MIN = 2.06;
const A_MAX = 3.28;
const MJD_TO_JD = 2400000.5;
/** Gaußsche Gravitationskonstante in Grad/Tag: mittlere Bewegung n = K / a^1.5 */
const K_DEG = (0.01720209895 * 180) / Math.PI;

const round = (v, d) => Number(v.toFixed(d));
const norm360 = (x) => ((x % 360) + 360) % 360;

/** Spalten: Num(6) Name(ab 7, 17 Zeichen) Epoch a e i w Node M H G Ref – Name per Feldbreite, Rest per Whitespace */
export function parseLine(line) {
  const num = Number(line.slice(0, 6));
  if (!Number.isInteger(num) || num <= 0) return null;
  const name = line.slice(7, 24).trim();
  const f = line.slice(24).trim().split(/\s+/).map(Number);
  const [epochMjd, a, e, I, w, node, M, H] = f;
  if ([epochMjd, a, e, I, w, node, M, H].some((v) => !Number.isFinite(v))) return null;
  return { num, name, epochMjd, a, e, I, w, node, M, H };
}

/** Provisorische Bezeichnungen („2000 AB1“, „A899 OF“) zählen nicht als Name */
const isProvisional = (name) => name === '' || /^(\d{4} [A-Z]{2}\d*|[AB]\d{3} [A-Z]{2})$/.test(name);

const EPOCH_JD = 2461200.5; // MJD 61200 (die Datei nutzt eine gemeinsame Epoche; abweichende Zeilen werden fortgeschrieben)

export function toRecord(p) {
  const n = K_DEG / p.a ** 1.5;
  const longPeri = norm360(p.w + p.node);
  const L = norm360(p.M + longPeri + n * (EPOCH_JD - (p.epochMjd + MJD_TO_JD)));
  return { num: p.num, name: isProvisional(p.name) ? '' : p.name, H: p.H, a: round(p.a, 7), e: round(p.e, 7), I: round(p.I, 5), node: round(p.node, 5), longPeri: round(longPeri, 5), L: round(L, 5), n: round(n, 7) };
}

async function main() {
  const res = await fetch(URL_);
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const rows = [];
  let buffer = '';
  const decoder = new TextDecoder();
  outer: for await (const chunk of res.body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      const p = parseLine(line);
      if (!p || p.num === 1 || !(p.a > A_MIN && p.a < A_MAX) || p.e >= 1) continue;
      rows.push(toRecord(p));
      if (rows.length >= COUNT) break outer;
    }
  }
  if (rows.length < COUNT) throw new Error(`nur ${rows.length} Treffer`);
  const col = (k) => rows.map((r) => r[k]);
  const belt = {
    source: 'JPL SSD, ELEMENTS.NUMBR (oskulierende Elemente, ekliptikal J2000)',
    epochJd: EPOCH_JD,
    count: rows.length,
    num: col('num'),
    name: col('name'),
    H: col('H'),
    a: col('a'),
    e: col('e'),
    I: col('I'),
    node: col('node'),
    longPeri: col('longPeri'),
    L: col('L'),
    n: col('n'),
  };
  writeFileSync(OUT, JSON.stringify(belt));
  console.log(`belt.json: ${rows.length} Asteroiden, letzte Nummer ${rows.at(-1).num}`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
