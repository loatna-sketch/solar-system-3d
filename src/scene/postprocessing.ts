import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/** Bloom nur für HDR-helle Flächen (Sonne): Schwelle 1,0 – beleuchtete Planeten bleiben darunter */
export const BLOOM = { strength: 0.9, radius: 0.5, threshold: 1.0 };

export interface PostProcessing {
  render(): void;
  setSize(width: number, height: number): void;
  /** MSAA-Samples der Render-Targets (0 = aus); Qualitätsstufe 3 */
  setSamples(samples: number): void;
  /** Bloom-Pass an/aus; Qualitätsstufe 4 */
  setBloom(enabled: boolean): void;
}

/** Render → Bloom (intern ab halber Auflösung) → Output (sRGB-Konvertierung) */
export function createPostProcessing(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
): PostProcessing {
  // Eigenes Target mit MSAA: Der Composer rendert nicht mehr direkt auf den Canvas, `antialias: true` greift dort nicht.
  // HalfFloat, damit die HDR-Sonne (> 1,0) den Bloom-Schwellwert erreicht.
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  return {
    render: () => composer.render(),
    setSize(width, height) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(width, height);
    },
    setSamples(samples) {
      for (const t of [composer.renderTarget1, composer.renderTarget2]) {
        if (t.samples === samples) continue;
        t.samples = samples;
        t.dispose(); // Framebuffer wird mit neuer Sample-Zahl neu angelegt
      }
    },
    setBloom(enabled) {
      bloom.enabled = enabled;
    },
  };
}
