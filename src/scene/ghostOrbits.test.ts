import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bodies } from '../data/bodies';
import { exoSystems } from '../data/exoplanets';
import { sceneDistance, systemLambdaOf, systemScales } from '../scale';
import { toBodyData } from '../sim/exoplanet';
import { createGhostOrbits, ghostOrbitExtent, ghostOrbitPoints } from './ghostOrbits';

const trappist = exoSystems.find((s) => s.id === 'trappist-1')!;
const scales = systemScales(systemLambdaOf(toBodyData(trappist)));
const mercury = bodies.find((b) => b.id === 'mercury')!.orbit!;
const earth = bodies.find((b) => b.id === 'earth')!.orbit!;

describe('Geisterbahnen', () => {
  it('Kreisbahn: Radius = sceneDistance(a) im Systemmaßstab (< 1e-9)', () => {
    for (const cfg of [scales.compressed, scales.real]) {
      for (const a of [mercury.a[0], earth.a[0]]) {
        for (const p of ghostOrbitPoints(a, 0, cfg)) expect(Math.abs(Math.hypot(...p) - sceneDistance(a, cfg))).toBeLessThan(1e-9);
      }
    }
  });
  it('Ellipse: Perihel auf +x bei a(1−e), Aphel bei a(1+e); Bahn liegt in der Ebene (y = 0)', () => {
    const cfg = scales.compressed;
    const pts = ghostOrbitPoints(mercury.a[0], mercury.e[0], cfg, 256);
    expect(Math.abs(pts[0][0] - sceneDistance(mercury.a[0] * (1 - mercury.e[0]), cfg))).toBeLessThan(1e-9);
    expect(Math.abs(-pts[128][0] - sceneDistance(mercury.a[0] * (1 + mercury.e[0]), cfg))).toBeLessThan(1e-9);
    for (const p of pts) expect(p[1]).toBe(0);
  });
  it('TRAPPIST-1 komprimiert: Merkur ≈ 110, Erde ≈ 176 Einheiten (ADR)', () => {
    const cfg = scales.compressed;
    expect(sceneDistance(mercury.a[0], cfg)).toBeCloseTo(110, -1);
    expect(sceneDistance(earth.a[0], cfg)).toBeCloseTo(176, -1);
    expect(ghostOrbitExtent({ id: 'earth', name: 'Erdbahn', aAu: earth.a[0], e: earth.e[0] }, cfg)).toBeGreaterThan(176);
  });
});

describe('Geisterbahnen: Sichtbarkeit (ADR 0010, M13.3)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('Linien und Labels getrennt schaltbar, extent unverändert', () => {
    vi.stubGlobal('document', { createElement: () => ({ style: {}, setAttribute() {} }) });
    const scene = new THREE.Scene();
    const cfg = scales.compressed;
    const ghosts = createGhostOrbits(scene, [{ id: 'earth', name: 'Erdbahn', aAu: earth.a[0], e: earth.e[0] }], [1, 0, 0], '→ Erde', cfg, 100);
    const line = scene.getObjectByName('ghost-earth')!;
    const [name] = line.children;
    const toEarth = scene.children.find((c) => c !== line)!;
    const visible = () => [line.visible, name.visible, toEarth.visible];
    const extent = ghosts.extent(cfg);
    ghosts.setVisible(true, false);
    expect(visible()).toEqual([true, false, false]);
    ghosts.setVisible(false, true);
    expect(visible()).toEqual([false, true, true]);
    ghosts.setVisible(false, false);
    expect(visible()).toEqual([false, false, false]);
    expect(ghosts.extent(cfg)).toBe(extent);
  });
});
