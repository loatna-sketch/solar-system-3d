# ADR 0012: Statische Körper-Seiten für die Suche (M15.2)

Status: angenommen (2026-12-25)

## Kontext
Die App ist eine Single-Page-Anwendung; die Suche sieht nur die Startseite.

## Entscheidung
- **Umfang** (Wahl des Users): alle 65 Objekte mit eigenen Daten – Sonne, Planeten, Zwergplaneten, alle Monde, Kometen, Raumsonden, Satelliten. Keine Asteroiden und Exoplaneten.
- **Texte** werden aus den Repo-Daten erzeugt, die Werte kommen aus den Funktionen des Info-Panels (`src/pages/bodyPages.ts`). Zeitabhängige Werte (Entfernungen, Tempo) entfallen. Keine handgeschriebenen Fakten (die kommen mit M15.3).
- **Erzeugung** nach `vite build` durch `scripts/build-pages.mjs` (lädt das TS-Modul über Vites `runnerImport`, keine neue Abhängigkeit) nach `dist/k/<id>/index.html`; reines HTML ohne JavaScript.
- `sitemap.xml` wird aus derselben Liste erzeugt; `public/sitemap.xml` entfällt.

## Folgen
Ein neues Objekt in den Daten bekommt automatisch eine Seite. Im Dev-Server gibt es die Seiten nicht, nur im Build (`npx vite preview`).
