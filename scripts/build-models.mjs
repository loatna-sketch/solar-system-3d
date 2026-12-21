// Baut die Raumsonden-Modelle aus den NASA-GLBs (ADR 0009): public/models/<datei>.glb.
// Die Werkzeuge stehen bewusst nicht in package.json, vorher einmalig installieren:
//   npm i --no-save @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.5.1 \
//     meshoptimizer@1.3.0 draco3dgltf@1.5.9 sharp@0.35.6
//   node scripts/build-models.mjs
// Cloud-Session: NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt davor setzen.
import { mkdir, writeFile } from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, flatten, join, prune, quantize, reorder, textureCompress, weld } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const BASE = 'https://assets.science.nasa.gov/content/dam/science/';
const SOURCES = {
  voyager: 'psd/solar/2023/09/v/Voyager.glb',
  pioneer: 'cds/3d/resources/model/pioneer-10/Pioneer%2010.glb',
  'new-horizons': 'psd/solar/2023/09/n/New_Horizons.glb',
  cassini: 'psd/solar/2023/09/c/Cassini.glb',
  juno: 'psd/solar/2023/09/j/Juno.glb',
};
// Ohne Environment-Map wären stärker metallische Flächen bis auf Glanzlichter schwarz.
const MAX_METALLIC = 0.3;
const MIN_ROUGHNESS = 0.4;
// Cassini: Teile der Huygens-Sonde bleiben eigene, benannte Knoten (M12.3 blendet sie aus).
const KEEP_NODES = { cassini: { foil_gold_h: 'huygens_foil', huygens_strip: 'huygens_strip' } };
const MAX_FILE_BYTES = 700_000;
// Texturgröße je Modell: 1024², bei Überschreiten des Budgets 512² (Juno mit 1024²: 965 KB).
const TEXTURE_SIZE = { juno: 512 };

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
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

await mkdir('public/models', { recursive: true });
let total = 0;
for (const [file, path] of Object.entries(SOURCES)) {
  const response = await fetch(BASE + path);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  const document = await io.readBinary(new Uint8Array(await response.arrayBuffer()));
  const root = document.getRoot();

  removeHelperCube(root, file === 'pioneer' ? 0 : 1);
  renameNodes(root, KEEP_NODES[file] ?? {});
  for (const material of root.listMaterials()) {
    material.setMetallicFactor(Math.min(material.getMetallicFactor(), MAX_METALLIC));
    material.setRoughnessFactor(Math.max(material.getRoughnessFactor(), MIN_ROUGHNESS));
  }
  for (const extension of root.listExtensionsUsed()) {
    if (extension.extensionName === 'KHR_draco_mesh_compression') extension.dispose();
  }

  const size = TEXTURE_SIZE[file] ?? 1024;
  const texture = { encoder: sharp, targetFormat: 'webp', resize: [size, size] };
  await document.transform(
    dedup(),
    prune(),
    flatten(),
    join({ keepNamed: true }),
    weld(),
    reorder({ encoder: MeshoptEncoder }),
    quantize(),
    textureCompress({ ...texture, slots: /^(?!normalTexture).*$/, quality: 82 }),
    textureCompress({ ...texture, slots: /^normalTexture$/, quality: 90 }),
    prune(),
  );
  document
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });

  const glb = await io.writeBinary(document);
  await writeFile(`public/models/${file}.glb`, glb);
  total += glb.byteLength;
  const triangles = root
    .listMeshes()
    .flatMap((mesh) => mesh.listPrimitives())
    .reduce((sum, prim) => sum + (prim.getIndices() ?? prim.getAttribute('POSITION')).getCount() / 3, 0);
  const warn = glb.byteLength > MAX_FILE_BYTES ? '  > Budget, TEXTURE_SIZE auf 512 setzen' : '';
  console.log(`${file}.glb  ${glb.byteLength} B  ${triangles} Dreiecke  Texturen ≤ ${size}²${warn}`);
}
console.log(`zusammen ${total} B`);
