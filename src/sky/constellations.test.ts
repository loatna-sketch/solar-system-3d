import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../sim/kepler';
import { equatorialToHorizon } from '../sim/sky';
import { dateToJd } from '../sim/time';
import type { LabelRect } from '../scene/labelLayout';
import {
  aboveHorizon,
  declutterSkyLabels,
  lineSegments,
  skyLabelPriority,
  skyLabelShown,
  type ConstellationCatalog,
  type SkyLabelSwitches,
} from './constellations';
import { equatorialDirection, type StarCatalog } from './stars';

const read = <T>(name: string) => JSON.parse(readFileSync(new URL(`../../public/data/sky/${name}.json`, import.meta.url), 'utf8')) as T;
const catalog = read<ConstellationCatalog>('constellations');
const { stars } = read<StarCatalog>('stars');
const DEG = Math.PI / 180;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

describe('constellations.json', () => {
  it('88 Sternbilder an 89 Label-Orten, die Schlange zweimal', () => {
    const names = catalog.labels.map(([, , name]) => name);
    expect(names.length).toBe(89);
    expect(new Set(names).size).toBe(88);
    expect(names.filter((n) => n === 'Schlange').length).toBe(2);
  });
  it('deutsche Namen', () => {
    const names = catalog.labels.map(([, , name]) => name);
    expect(names).toEqual(expect.arrayContaining(['Großer Bär', 'Kassiopeia', 'Orion', 'Schwan', 'Leier', 'Löwe', 'Stier', 'Fuhrmann']));
    for (const latin of ['Ursa Major', 'Cassiopeia', 'Cygnus', 'Lyra', 'Leo', 'Taurus']) expect(names).not.toContain(latin);
  });
  it('≥ 99 % der Linienpunkte liegen an einem Katalogstern (< 0,1°)', () => {
    const directions = Array.from({ length: stars.length / 4 }, (_, i) => equatorialDirection(stars[4 * i], stars[4 * i + 1]));
    const points = catalog.lines.flatMap((line) => Array.from({ length: line.length / 2 }, (_, i) => equatorialDirection(line[2 * i], line[2 * i + 1])));
    const near = points.filter((p) => directions.some((s) => dot(p, s) > Math.cos(0.1 * DEG)));
    expect(points.length).toBeGreaterThan(700);
    expect(near.length / points.length).toBeGreaterThanOrEqual(0.99);
  });
  it('lineSegments: je Linienzug eine Strecke weniger als Punkte, Einheitsvektoren', () => {
    const position = lineSegments({ lines: [[0, 0, 90, 0, 180, 0]], labels: [] });
    expect(position.length).toBe(2 * 2 * 3);
    expect([...position].map((c) => Math.round(c))).toEqual([1, 0, 0, 0, 1, 0, 0, 1, 0, -1, 0, 0]);
    const strokes = catalog.lines.reduce((sum, line) => sum + line.length / 2 - 1, 0);
    expect(lineSegments(catalog).length).toBe(strokes * 6);
  });
});

const rect = (priority: number, x = 100, y = 100): LabelRect => ({ x, y, w: 40, h: 14, priority, visible: true });

describe('Labels', () => {
  it('Rang: Körper > Himmelsrichtungen > Polarstern > Sterne nach Helligkeit > Deep-Sky > Ekliptik > Sternbilder', () => {
    const order = [
      skyLabelPriority('body'),
      skyLabelPriority('compass'),
      skyLabelPriority('polaris', 2),
      skyLabelPriority('star', -1.44),
      skyLabelPriority('star', 2.5),
      skyLabelPriority('dso'),
      skyLabelPriority('ecliptic'),
      skyLabelPriority('constellation'),
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(order.length);
  });
  it('bei Überlappung bleibt der höhere Rang', () => {
    const labels = [rect(skyLabelPriority('constellation')), rect(skyLabelPriority('star', 1)), rect(skyLabelPriority('body'))];
    expect(declutterSkyLabels(labels, [])).toEqual([false, false, true]);
    expect(declutterSkyLabels(labels.slice(0, 2), [])).toEqual([false, true]);
  });
  it('unter Bedienelementen steht kein Label, auch wenn diese einander überlappen', () => {
    const blocked = [
      { x: 100, y: 100, w: 200, h: 100 },
      { x: 180, y: 100, w: 200, h: 100 },
    ];
    const labels = [rect(0, 100, 100), rect(0, 260, 100), rect(0, 500, 100)];
    expect(declutterSkyLabels(labels, blocked)).toEqual([false, false, true]);
  });
  it('unter dem Horizont kein Label; jeder Schalter betrifft nur seine Art', () => {
    const on: SkyLabelSwitches = { constellations: true, ecliptic: true, deepSky: true, polaris: true };
    const kinds = ['body', 'compass', 'polaris', 'star', 'dso', 'ecliptic', 'constellation'] as const;
    for (const kind of kinds) {
      expect(skyLabelShown(kind, false, on), kind).toBe(false);
      expect(skyLabelShown(kind, true, on), kind).toBe(true);
    }
    const hidden = (key: keyof SkyLabelSwitches) => kinds.filter((kind) => !skyLabelShown(kind, true, { ...on, [key]: false }));
    expect(hidden('constellations')).toEqual(['constellation']);
    expect(hidden('ecliptic')).toEqual(['ecliptic']);
    expect(hidden('deepSky')).toEqual(['dso']);
    expect(hidden('polaris')).toEqual(['polaris']);
  });
  it('aboveHorizon über Wien: Polarstern oben, Südpolgegend unten', () => {
    const up = equatorialToHorizon(dateToJd(new Date(Date.UTC(2026, 11, 27, 21))), { lat: 48.21, lon: 16.37 })[1];
    expect(aboveHorizon(equatorialDirection(37.95, 89.26), up)).toBe(true);
    expect(aboveHorizon(equatorialDirection(0, -89), up)).toBe(false);
  });
});
