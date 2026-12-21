/// <reference types="node" />
import { build, type Rolldown } from 'vite';
import { describe, expect, it } from 'vitest';

/** Baut ohne Schreiben; `touch` hängt der App-Datei main.ts Code an (simulierte App-Änderung) */
async function threeChunkName(touch: boolean): Promise<string> {
  const result = (await build({
    logLevel: 'silent',
    build: { write: false, minify: false },
    plugins: [
      {
        name: 'touch-main',
        transform(code, id) {
          if (touch && id.endsWith('/src/main.ts')) return `${code}\nconsole.log('app-change');`;
        },
      },
    ],
  })) as Rolldown.RolldownOutput | Rolldown.RolldownOutput[];
  const outputs = Array.isArray(result) ? result : [result];
  const names = outputs.flatMap((o) => o.output.map((c) => c.fileName)).filter((f) => /three-.*\.js$/.test(f));
  expect(names).toHaveLength(1);
  return names[0];
}

describe('Vendor-Chunk (M10.2)', () => {
  it('der Hash des three-Chunks bleibt bei einer App-Änderung gleich', async () => {
    const a = await threeChunkName(false);
    const b = await threeChunkName(true);
    expect(b).toBe(a);
  }, 60_000);
});

describe('Modell-Loader (M12.2)', () => {
  it('GLTFLoader und Meshopt-Decoder liegen außerhalb des Start-Chunks und werden nicht statisch importiert', async () => {
    const result = (await build({ logLevel: 'silent', build: { write: false, minify: false } })) as Rolldown.RolldownOutput | Rolldown.RolldownOutput[];
    const chunks = (Array.isArray(result) ? result : [result]).flatMap((o) => o.output).filter((c) => c.type === 'chunk');
    // Start-Chunks: beide Einstiege samt allem, was sie statisch importieren
    const start = new Set<string>();
    const visit = (name: string) => {
      if (start.has(name)) return;
      start.add(name);
      chunks.find((c) => c.fileName === name)!.imports.forEach(visit);
    };
    chunks.filter((c) => c.isEntry).forEach((c) => visit(c.fileName));
    for (const module of ['loaders/GLTFLoader.js', 'libs/meshopt_decoder.module.js']) {
      const holder = chunks.filter((c) => c.moduleIds.some((id) => id.endsWith(module)));
      expect(holder, module).toHaveLength(1);
      expect(start.has(holder[0].fileName), module).toBe(false);
    }
  }, 60_000);
});
