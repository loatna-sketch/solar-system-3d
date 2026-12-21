import { defineConfig } from 'vite';

export default defineConfig({
  // Relative Pfade, damit der Build unter https://<user>.github.io/<repo>/ läuft
  base: './',
  build: {
    chunkSizeWarningLimit: 1000,
    rolldownOptions: {
      // Zwei Seiten (ADR 0008): Sonnensystem und Galaxiekarte teilen sich den three-Chunk
      input: { main: 'index.html', galaxy: 'galaxy.html' },
      output: {
        // Kein Code-Splitting (ADR 0007: gemessen ≈ 15 KB gzip), aber Three.js als eigener Vendor-Chunk:
        // Sein Hash bleibt bei App-Änderungen stabil, ein Wiederholungsbesuch lädt nur den App-Chunk.
        codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }] },
      },
    },
  },
});
