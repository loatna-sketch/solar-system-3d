// Baut die Raumsonden- und Satelliten-Modelle aus den NASA-GLBs (ADR 0009, 0011): public/models/<datei>.glb.
// Die Werkzeuge stehen bewusst nicht in package.json, vorher einmalig installieren:
//   npm i --no-save @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.5.1 \
//     meshoptimizer@1.3.0 draco3dgltf@1.5.9 sharp@0.35.6
//   node scripts/build-models.mjs
// Cloud-Session: NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt davor setzen.
import { mkdir, writeFile } from 'node:fs/promises';
import { getBounds, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { center, dedup, flatten, join, prune, quantize, reorder, simplify, textureCompress, weld } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { BufferAttribute, BufferGeometry } from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const BASE = 'https://assets.science.nasa.gov/content/dam/science/';
const SOURCES = {
  voyager: 'psd/solar/2023/09/v/Voyager.glb',
  pioneer: 'cds/3d/resources/model/pioneer-10/Pioneer%2010.glb',
  'new-horizons': 'psd/solar/2023/09/n/New_Horizons.glb',
  cassini: 'psd/solar/2023/09/c/Cassini.glb',
  juno: 'psd/solar/2023/09/j/Juno.glb',
  jwst: 'cds/3d/resources/model/james-webb-space-telescope-(b)/James%20Webb%20Space%20Telescope%20(B).glb',
  hubble: 'cds/3d/resources/model/hubble-space-telescope-(a)/Hubble%20Space%20Telescope%20(A).glb',
  iss: 'cds/3d/resources/model/international-space-station-(iss)-(b)/International%20Space%20Station%20(ISS)%20(B).glb',
  chandra: 'cds/3d/resources/model/chandra-x-ray-observatory/Chandra%20X-ray%20Observatory.glb',
  tess: 'cds/3d/resources/model/transiting-exoplanet-survey-satellite-(tess)-(b)/Transiting%20Exoplanet%20Survey%20Satellite%20(TESS)%20(B).glb',
};
// Satelliten (M14.7): Ursprung in die Mitte, damit die Reichweite (= Fokusradius) klein bleibt.
const SATELLITES = new Set(['jwst', 'hubble', 'iss', 'chandra', 'tess']);
// Quellen ohne den transparenten Würfel der VTAD-Modelle
const WITHOUT_CUBE = new Set(['pioneer', 'jwst', 'hubble', 'iss', 'tess']);
const MAX_TRIANGLES = 60_000;
// ISS: sieben Scheiben schweben 18 Einheiten abseits der Station (verdoppeln fast die Reichweite), sie fallen weg.
const STRAY_NODES = { iss: ['bendedtru1', 'bendedtru2', 'bendedtru3', 'bendedtrus', 'pCylinder1', 'pCylinder2', 'pCylinder8'] };
// JWST und ISS: die Normalen der Quelle spalten fast jeden Punkt und bremsen `simplify` (JWST) bzw. ziehen dunkle Keile
// in die Segel (ISS). Sie fallen vorher weg und werden danach neu gerechnet: Kanten über `CREASE` bleiben hart.
const RENORMAL = new Set(['jwst', 'iss']);
const CREASE = Math.PI / 6;
// Ohne Environment-Map wären stärker metallische Flächen bis auf Glanzlichter schwarz.
const MAX_METALLIC = 0.3;
const MIN_ROUGHNESS = 0.4;
// Cassini: Teile der Huygens-Sonde bleiben eigene, benannte Knoten (M12.3 blendet sie aus).
// ISS: die vier Solarflügel bleiben eigene Knoten, die Szene führt sie der Sonne nach (M14.7).
const WINGS = ['solar_0', 'solar_1', 'solar_2', 'solar_3'];
const KEEP_NODES = {
  cassini: { foil_gold_h: 'huygens_foil', huygens_strip: 'huygens_strip' },
  iss: Object.fromEntries(WINGS.map((name) => [name, name])),
};
// Material der Segel in der Quelle, ihre Mitten auf dem Truss (Z) und die Farbe der US-Segel (linear).
const BLANKET_MATERIAL = 'lambert7SG.001';
const WING_Z = [-21.2, -14.7, 14.7, 21.2];
const BLANKET_COLOR = [0.42, 0.24, 0.08, 1];
// TESS: die Quelle hängt bei zwei Materialien die Normal-Map als Grundfarbe ein (violettblau); sie kommt an ihren
// Platz, die Fläche bekommt eine Farbe (linear).
const NORMAL_AS_COLOR = { tess: { foil_silver: [0.55, 0.55, 0.57, 1], reflector: [0.35, 0.35, 0.37, 1] } };
const MAX_FILE_BYTES = 700_000;
// Texturgröße je Modell: 1024², bei Überschreiten des Budgets 512² (Juno mit 1024²: 965 KB).
const TEXTURE_SIZE = { juno: 512 };

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
});

/** Transparenter 1-m-Würfel der NASA/VTAD-Modelle: das Netz am Wurzelknoten `_root`. */
function removeHelperCube(root, expected) {
  let removed = 0;
  for (const node of root.listNodes()) {
    if (node.getName() !== '_root' || !node.getMesh()) continue;
    const mesh = node.getMesh();
    node.setMesh(null);
    mesh.dispose();
    removed += 1;
  }
  if (removed !== expected) throw new Error(`Hilfswürfel: ${removed} entfernt, ${expected} erwartet`);
}

/** Alle Namen weg, damit `join` verbinden darf; die benannten Ausnahmen bleiben (umbenannt). */
function renameNodes(root, keep) {
  const found = new Set();
  for (const mesh of root.listMeshes()) mesh.setName('');
  for (const node of root.listNodes()) {
    const name = keep[node.getName()];
    if (name) found.add(name);
    node.setName(name ?? '');
  }
  const missing = Object.values(keep).filter((name) => !found.has(name));
  if (missing.length) throw new Error(`Knoten fehlen in der Quelle: ${missing.join(', ')}`);
}

function countTriangles(root) {
  return root
    .listMeshes()
    .flatMap((mesh) => mesh.listPrimitives())
    .reduce((sum, prim) => sum + (prim.getIndices() ?? prim.getAttribute('POSITION')).getCount() / 3, 0);
}

/** Segel aus ihrem Netz lösen: je Flügel ein Netz in Weltkoordinaten an der Szenenwurzel. */
function splitWings(document) {
  const root = document.getRoot();
  const material = root.listMaterials().find((m) => m.getName() === BLANKET_MATERIAL);
  material.setBaseColorFactor(BLANKET_COLOR);
  const wings = WING_Z.map(() => []);
  for (const node of root.listNodes()) {
    for (const prim of node.getMesh()?.listPrimitives() ?? []) {
      if (prim.getMaterial() !== material) continue;
      const [position, indices, m] = [prim.getAttribute('POSITION'), prim.getIndices(), node.getWorldMatrix()];
      for (let i = 0; i < indices.getCount(); i += 3) {
        const triangle = [0, 1, 2].map((k) => {
          const [x, y, z] = position.getElement(indices.getScalar(i + k), []);
          return [0, 1, 2].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);
        });
        const z = (triangle[0][2] + triangle[1][2] + triangle[2][2]) / 3;
        const wing = WING_Z.findIndex((center) => Math.abs(z - center) < 2);
        if (wing < 0) throw new Error(`Segel außerhalb der Flügel bei z = ${z}`);
        wings[wing].push(...triangle.flat());
      }
      prim.dispose();
    }
  }
  wings.forEach((points, i) => {
    const position = document.createAccessor().setType('VEC3').setArray(new Float32Array(points)).setBuffer(root.listBuffers()[0]);
    const prim = document.createPrimitive().setAttribute('POSITION', position).setMaterial(material);
    const node = document.createNode(WINGS[i]).setMesh(document.createMesh().addPrimitive(prim));
    root.listScenes()[0].addChild(node);
  });
}

/** Normalen mit harten Kanten ab `CREASE`; `weld` fasst die dabei getrennten Punkte wieder zusammen. */
function creaseNormals(document) {
  const root = document.getRoot();
  for (const prim of root.listMeshes().flatMap((mesh) => mesh.listPrimitives())) {
    const [position, indices] = [prim.getAttribute('POSITION'), prim.getIndices()];
    const count = indices ? indices.getCount() : position.getCount();
    const points = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) points.set(position.getElement(indices ? indices.getScalar(i) : i, []), i * 3);
    const geometry = toCreasedNormals(new BufferGeometry().setAttribute('position', new BufferAttribute(points, 3)), CREASE);
    for (const [semantic, name] of [['POSITION', 'position'], ['NORMAL', 'normal']]) {
      const array = new Float32Array(geometry.getAttribute(name).array);
      prim.setAttribute(semantic, document.createAccessor().setType('VEC3').setArray(array).setBuffer(root.listBuffers()[0]));
    }
    prim.setIndices(null);
  }
}

/** Je Flügel ein Elternknoten auf der Drehachse (Mitte der Segel), damit die Szene ihn um sie drehen kann. */
function pivotWings(document) {
  const root = document.getRoot();
  for (const node of root.listNodes().filter((n) => WINGS.includes(n.getName()))) {
    const parent = node.getParentNode();
    const offset = parent?.getTranslation() ?? [0, 0, 0];
    const { min, max } = getBounds(node);
    const pivot = [0, 1, 2].map((i) => (min[i] + max[i]) / 2 - offset[i]);
    const wrapper = document.createNode(node.getName()).setTranslation(pivot).addChild(node);
    node.setName('').setTranslation(node.getTranslation().map((v, i) => v - pivot[i]));
    if (parent) parent.addChild(wrapper);
    else root.listScenes()[0].addChild(wrapper);
  }
}

await mkdir('public/models', { recursive: true });
let total = 0;
for (const [file, path] of Object.entries(SOURCES)) {
  const response = await fetch(BASE + path);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  const document = await io.readBinary(new Uint8Array(await response.arrayBuffer()));
  const root = document.getRoot();

  removeHelperCube(root, WITHOUT_CUBE.has(file) ? 0 : 1);
  // Die ISS bringt Animationen mit (Ausklappen der Paneele); gezeigt wird die Ruhelage.
  for (const animation of root.listAnimations()) animation.dispose();
  for (const name of STRAY_NODES[file] ?? []) {
    const node = root.listNodes().find((n) => n.getName() === name);
    if (!node) throw new Error(`Knoten fehlt in der Quelle: ${name}`);
    node.dispose();
  }
  if (file === 'iss') splitWings(document);
  renameNodes(root, KEEP_NODES[file] ?? {});
  for (const [name, color] of Object.entries(NORMAL_AS_COLOR[file] ?? {})) {
    const material = root.listMaterials().find((m) => m.getName() === name);
    if (!material?.getBaseColorTexture()) throw new Error(`Material ohne Textur in der Quelle: ${name}`);
    material.setNormalTexture(material.getBaseColorTexture()).setBaseColorTexture(null).setBaseColorFactor(color);
  }
  for (const material of root.listMaterials()) {
    material.setMetallicFactor(Math.min(material.getMetallicFactor(), MAX_METALLIC));
    material.setRoughnessFactor(Math.max(material.getRoughnessFactor(), MIN_ROUGHNESS));
  }
  for (const extension of root.listExtensionsUsed()) {
    if (extension.extensionName === 'KHR_draco_mesh_compression') extension.dispose();
  }

  if (RENORMAL.has(file)) {
    for (const prim of root.listMeshes().flatMap((mesh) => mesh.listPrimitives())) prim.setAttribute('NORMAL', null);
  }

  const size = TEXTURE_SIZE[file] ?? 1024;
  const texture = { encoder: sharp, targetFormat: 'webp', resize: [size, size] };
  await document.transform(
    dedup(),
    prune(),
    flatten(),
    join({ keepNamed: true }),
    weld(),
    // Fehlergrenze großzügig: die Zahl der Dreiecke zählt, das Modell ist nur wenige Hundert Pixel groß.
    ...(countTriangles(root) > MAX_TRIANGLES
      ? [simplify({ simplifier: MeshoptSimplifier, ratio: (0.98 * MAX_TRIANGLES) / countTriangles(root), error: 0.02 })]
      : []),
    ...(SATELLITES.has(file) ? [center({ pivot: 'center' })] : []),
  );
  if (RENORMAL.has(file)) creaseNormals(document);
  await document.transform(
    weld(),
    reorder({ encoder: MeshoptEncoder }),
    quantize(RENORMAL.has(file) ? { quantizeNormal: 8 } : {}),
    textureCompress({ ...texture, slots: /^(?!normalTexture).*$/, quality: 82 }),
    textureCompress({ ...texture, slots: /^normalTexture$/, quality: 90 }),
    prune(),
  );
  if (file === 'iss') pivotWings(document);
  document
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });

  const glb = await io.writeBinary(document);
  await writeFile(`public/models/${file}.glb`, glb);
  total += glb.byteLength;
  const triangles = countTriangles(root);
  const warn = glb.byteLength > MAX_FILE_BYTES ? '  > Budget, TEXTURE_SIZE auf 512 setzen' : '';
  console.log(`${file}.glb  ${glb.byteLength} B  ${triangles} Dreiecke  Texturen ≤ ${size}²${warn}`);
}
console.log(`zusammen ${total} B`);
