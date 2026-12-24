import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { sceneDistance, toScene, toSceneDirection, type ScaleConfig } from '../scale';
import type { Vec3 } from '../sim/kepler';

const SEGMENTS = 256;

/** Referenzbahn des Sonnensystems (a in AU, e zu J2000) */
export interface GhostOrbitDef {
  id: string;
  name: string;
  aAu: number;
  e: number;
}

/**
 * Punkte der Geisterbahn in Szenen-Einheiten: Ellipse in der Bezugsebene (ϖ = Ω = I = 0), gleichmäßig in E,
 * der Abstand läuft durch den Systemmaßstab (`sceneDistance`). Punkt 0 = Perihel auf +x.
 */
export function ghostOrbitPoints(aAu: number, e: number, cfg: ScaleConfig, segments = SEGMENTS): Vec3[] {
  return Array.from({ length: segments }, (_, i) => {
    const E = (i / segments) * 2 * Math.PI;
    return toScene([aAu * (Math.cos(E) - e), aAu * Math.sqrt(1 - e * e) * Math.sin(E), 0], cfg);
  });
}

/** Größter Abstand der Bahn zur Sonne in Szenen-Einheiten (Aphel) */
export function ghostOrbitExtent(def: GhostOrbitDef, cfg: ScaleConfig): number {
  return sceneDistance(def.aAu * (1 + def.e), cfg);
}

function makeLabel(text: string): CSS2DObject {
  const div = document.createElement('div');
  div.className = 'label label-ghost';
  div.textContent = text;
  return new CSS2DObject(div);
}

export interface GhostOrbits {
  /** Maßstab oder Übersichtsradius geändert: Linien, Labels und „→ Erde“ neu setzen */
  update(cfg: ScaleConfig, overviewRadius: number): void;
  /** Größter Aphelabstand aller Geisterbahnen (Szenen-Einheiten) für die Zoomgrenze */
  extent(cfg: ScaleConfig): number;
  /** `lines`: Bahnen; `labels`: Bahnnamen und „→ Erde“. Ein Bahnname erscheint nur mit seiner Linie (Kindobjekt) */
  setVisible(lines: boolean, labels: boolean): void;
}

/**
 * Geisterbahnen (Größenvergleich, ADR 0006): gestrichelt, `#8899aa` 0,35, mit Label, nicht wählbar.
 * `earthLabel` steht in Richtung `earthDir` (Systemrahmen, ekliptikale Achsen) auf Höhe der Übersicht.
 */
export function createGhostOrbits(scene: THREE.Scene, defs: readonly GhostOrbitDef[], earthDir: Vec3, earthLabel: string, cfg: ScaleConfig, overviewRadius: number): GhostOrbits {
  const newMaterial = () => new THREE.LineDashedMaterial({ color: '#8899aa', transparent: true, opacity: 0.35, dashSize: 1, gapSize: 1 });
  const lines = defs.map((def) => {
    const line = new THREE.Line(new THREE.BufferGeometry(), newMaterial());
    line.name = `ghost-${def.id}`;
    line.raycast = () => {}; // nicht wählbar
    line.frustumCulled = false;
    const label = makeLabel(def.name);
    line.add(label);
    scene.add(line);
    return { def, line, label };
  });
  const dirLabel = makeLabel(earthLabel);
  scene.add(dirLabel);
  const dir = toSceneDirection(earthDir);

  const update = (c: ScaleConfig, overview: number) => {
    for (const { def, line, label } of lines) {
      const pts = ghostOrbitPoints(def.aAu, def.e, c);
      line.geometry.dispose();
      line.geometry = new THREE.BufferGeometry().setFromPoints([...pts, pts[0]].map((p) => new THREE.Vector3(...p)));
      line.computeLineDistances();
      const m = line.material as THREE.LineDashedMaterial;
      const len = 2 * Math.PI * sceneDistance(def.aAu, c);
      m.dashSize = len / 180; // 90 Striche je Umlauf, unabhängig vom Maßstab
      m.gapSize = len / 180;
      label.position.set(...pts[0]);
    }
    dirLabel.position.set(dir[0] * overview, dir[1] * overview, dir[2] * overview);
  };
  update(cfg, overviewRadius);
  return {
    update,
    extent: (c) => defs.reduce((m, d) => Math.max(m, ghostOrbitExtent(d, c)), 0),
    setVisible(showLines, showLabels) {
      for (const { line, label } of lines) {
        line.visible = showLines;
        label.visible = showLabels;
      }
      dirLabel.visible = showLabels;
    },
  };
}
