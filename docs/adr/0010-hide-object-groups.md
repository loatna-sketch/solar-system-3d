# ADR 0010: Objektgruppen ausblenden (M13)

**Status:** accepted (Plan 2026-12-23)

## Kernbefund

Stand `main` nach M12.5, aus dem Code gelesen (nicht gemessen).

- **Eine Stelle für Sichtbarkeit gibt es schon:** `applySandboxVisibility()` in `src/main.ts` schaltet Körper, Bahnlinien, Gürtel, Sonden und Spuren
  beim Sandbox-Wechsel. Die Gruppen brauchen dieselbe Stelle, sonst überschreiben sich beide Zustände.
- **`visible = false` reicht nicht:**
  - `THREE.Raycaster` beachtet `visible` nicht. `isPickable` prüft heute nur das Material, verborgene Kugeln blieben also klickbar.
  - Verborgene Kugeln und Ringe verdecken weiter Labels (`isOccluded`/`isOccludedByRing` rechnen mit Radien, nicht mit Sichtbarkeit).
  - `updateCraftModel` sucht die nächste Oberfläche über alle Körper mit Radius > 0, auch über verborgene.
- **Reihenfolge in `select()`:** Die Sonde wird per `updateSpacecraft()` vor dem Kameraflug positioniert. `updateCraft` kehrt bei inaktiver Sonde vor der
  Marker-Position zurück. Eine ausgeblendete, gerade gewählte Sonde muss daher vorher als sichtbar gelten.
- **Monde:** `MoonBody.visible` (Detailstufe) steuert Label und Bahnlinie gemeinsam.
- **Kosten:** Der Gürtel propagiert 5000 Bahnen je Frame auf der CPU. `belt.ts` vergleicht `jd` und Maßstab und holt nach einer Pause von selbst auf.
- **Taste `H`** ist frei; vergeben sind `0`/`Esc`, `S`, `1`–`9`, `,`, `.`, `/`, `M`, `N` und die Leertaste.

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Gruppen | Sieben globale Schalter: Monde, Zwergplaneten, Asteroidengürtel, Kometen, Raumsonden, Bahnlinien, Labels. Exosysteme: Bahnlinien, Labels, Habitable Zone, Vergleichsbahnen (User-Entscheidung). |
| Bedienung | Aufklappbarer Abschnitt „Anzeige“ im Körper-Panel zwischen Suche und Liste, beim Start zu; am Handy hinter `≡` (User-Entscheidung). |
| Standard | Alles an. Button „Ruhig“ und Taste `H` blenden Zwergplaneten, Gürtel, Kometen und Raumsonden aus (User-Entscheidung). |
| Speichern | Nur im Link, `hide=belt,comets`; kein `localStorage` (User-Entscheidung). |
| Auswahl | Ein gewähltes ausgeblendetes Objekt erscheint allein, solange es im Fokus ist. Die Gruppe bleibt aus. Einträge ausgeblendeter Gruppen sind in der Liste abgedunkelt, aber wählbar; die Suche bleibt vollständig (User-Entscheidung). |
| Finsternis | „Springe zu“ blendet den Erdmond bis zur nächsten Auswahl mit ein (User-Entscheidung). |
| Sandbox | Zwergplaneten, Bahnlinien (dort die Spuren) und Labels wirken mit, die übrigen Schalter sind gesperrt. Die Physik rechnet unverändert mit allen Körpern (User-Entscheidung). |
| Reihenfolge | Der Link kommt vor den Schaltern: Ab M13.2 ist die Verdrahtung per `?hide=…` im Browser prüfbar. |

## Regeln & Startwerte

### Zustand (`src/visibility.ts`, M13.1)
- Rein, ohne DOM und Three.js. Der Zustand ist ein `ReadonlySet<GroupId>` der **ausgeblendeten** Gruppen; leer = Standard.

  | `GroupId` (= Name im Link, feste Reihenfolge) | Schalter | Umfang | verfügbar |
  |---|---|---|---|
  | `moons` | Monde | alle Körper mit `parent` | Sonnensystem |
  | `dwarfs` | Zwergplaneten | `type: 'dwarf'` samt ihren Monden | Sonnensystem, Sandbox |
  | `belt` | Asteroidengürtel | Punktwolke (nicht der gewählte Asteroid) | Sonnensystem |
  | `comets` | Kometen | Kern und Schweif | Sonnensystem |
  | `crafts` | Raumsonden | Marker, Modell, Spuren | Sonnensystem |
  | `orbits` | Bahnlinien | Bahnen aller Körper, Sondenspuren, Sandbox-Spuren | immer |
  | `labels` | Labels | alle CSS-Labels, auch das des Fokusobjekts und der Vergleichsbahnen | immer |
  | `hz` | Habitable Zone | Ring | Exosystem |
  | `ghosts` | Vergleichsbahnen | Merkur- und Erdbahn, „→ Erde“ | Exosystem |

- Eine ausgeblendete Objektgruppe nimmt ihre Bahnen und Labels mit. Sonne, Planeten und Besucherstern haben keinen Schalter.
- `availableGroups(exo, sandbox)` liefert die verfügbaren Gruppen. `toggleGroup`, `toggleCalm`, `isCalm` und `hiddenCount` rechnen nur mit ihnen;
  ausgeblendete, gerade nicht verfügbare Gruppen bleiben unverändert im Zustand (Sandbox-Wechsel und Systemwechsel verlieren nichts).
- **„Ruhig“** = {`dwarfs`, `belt`, `comets`, `crafts`, `ghosts`} ∩ verfügbar. `isCalm`: Die verfügbaren ausgeblendeten Gruppen sind genau diese Menge.
  `toggleCalm`: ist es ruhig, alle verfügbaren Gruppen zeigen, sonst genau diese Menge setzen (auch aus einem gemischten Zustand).
- `isShown(body, hidden, reveal, parent?)`: wahr, wenn `reveal` die ID enthält; sonst entscheidet die Gruppe. Bei Monden muss zusätzlich der
  Elternkörper sichtbar sein (sonst schwebte Charon ohne Pluto).
- **`reveal`** = Fokus-ID + `focusedSystem` + Zusatz aus dem Ereignis-Sprung. `focusedSystem` ist bei Monden der Elternkörper und bei Sonden der
  Begegnungskörper: Charon zeigt Pluto mit, New Horizons zeigt Pluto während des Vorbeiflugs.
- `reveal` hebt nur Objektgruppen auf. Bahn und Label des gezeigten Objekts folgen weiter `orbits` und `labels`.

### Link (`src/ui/shareState.ts`, M13.1)
- `hide` = Komma-Liste der `GroupId`s in fester Reihenfolge, leer entfällt, das Komma bleibt lesbar (nicht `%2C`). `parseHide` ignoriert unbekannte Namen einzeln und
  entfernt Duplikate; `formatHide` ist die Umkehrung. `hide` kommt in `ShareState`, `MANAGED` und den Schlüssel `shareKeyNow()`.
- Beim Systemwechsel bleibt `hide` erhalten (`systemHref`). Über die Galaxiekarte geht es wie Fokus und Datum verloren (nur `quality` wird übernommen).
- Der Erdmond-Zusatz aus dem Ereignis-Sprung steht nicht im Link; nach einem Reload ist der Mond wieder ausgeblendet.

### Objektgruppen (M13.2)
- `applySandboxVisibility()` wird zu `applyVisibility()`: die einzige Stelle, die `root.visible`, Gürtel und Sonden aus Sandbox **und** Gruppen setzt.
  Aufruf bei Schalter, Auswahl, Wechsel des Begegnungskörpers (`updateCraftSystem`), Sandbox-Wechsel und nach dem Laden von Gürtel und Sonden.
- `select()`: Fokus-ID, `focusedSystem` (nach dem Klemmen auf die Abdeckung) und `applyVisibility()` stehen vor `updateSpacecraft()`. Jede Auswahl leert
  den Ereignis-Zusatz; der Ereignis-Sprung setzt ihn nach `select()`.
- `Jump` in `ui/eventList.ts` bekommt `reveal: string[]`: `['moon']` bei Sonnen- und Mondfinsternis, sonst leer.
- `isPickable` verlangt `visible` entlang der ganzen Elternkette.
- Label-Verdeckung: Radius-Getter 0 und Ringscheibe nicht `solid`, wenn `root` unsichtbar ist. `updateCraftModel` übergeht unsichtbare Körper.
- `updateLabelVisibility` verlangt `root.visible`. Damit sind Label, Declutter-Platz und Bildschirm-Toleranz beim Picking gemeinsam aus.
- Monde: `m.visible` zusätzlich nur, wenn `root.visible`. Kometenschweife folgen schon `root.visible`.
- `SpacecraftContext` bekommt `shown(id)`; `obj.active` = Abdeckung **und** `shown`. Verborgene Sonden kehren in `updateCraft` früh zurück.
- `belt.update` wird bei ausgeblendetem Gürtel übersprungen. Positionen von Planeten, Monden und Kometen laufen weiter (billig, andere Teile lesen sie).
- Übersichtsradius, Kamera und Zoomgrenzen hängen nicht von den Gruppen ab.

### Überlagerungen (M13.3)
- `orbits`: `line.visible` der Körper und des Fokus-Asteroiden, Mondlinien = `m.visible` und `orbits` an, `SpacecraftContext.tracks` für alle Sondenspuren
  (der Marker bleibt), Sandbox-Spuren.
- Bahnlinie eines Körpers = `orbits` an **und** Körper sichtbar. Sandbox-Spuren ebenso je Körper: `TrailSet.setVisible` bekommt dafür eine Funktion
  `(id) => boolean`. Verborgene Spuren zeichnen weiter auf, beim Einblenden fehlt nichts.
- `labels`: **nach** dem Declutter `label.visible = false` für alle, `rect.visible` bleibt. So sind die Körper weiter per Raycast und Toleranz wählbar.
- `GhostOrbits` bekommt `setVisible(lines, labels)`; „→ Erde“ zählt zu `ghosts`. `extent` (Zoomgrenze) bleibt unverändert. Der Ring der habitablen Zone
  schaltet über `mesh.visible`.

### Bedienung (`src/ui/visibilityPanel.ts`, M13.4)
- Kopf „▸ Anzeige“ (`aria-expanded`), mit ausgeblendeten Gruppen „▸ Anzeige · 4 aus“. Der Zustand ist damit auch zugeklappt zu sehen.
- Darunter eine Checkbox je Gruppe (angehakt = sichtbar) und der Button „Ruhig“ (`aria-pressed`). Exosysteme zeigen nur ihre vier Gruppen; in der Sandbox sind
  nicht verfügbare Checkboxen `disabled`.
- Taste `H` = „Ruhig“, nach dem Muster von `isSandboxKey` (kein Modifikator, keine Wiederholung, nicht im Formularfeld).
- Schalten schließt das Handy-Panel nicht. Auf dem Handy braucht der Abschnitt `pointer-events: auto` (das Panel selbst ist durchlässig).
- Liste: Einträge, die gerade nicht sichtbar sind, und Gruppenzeilen ausgeblendeter Gruppen bekommen die Klasse `dimmed` (Deckkraft 50 %) und den Titelzusatz
  „ausgeblendet“. Das Fokusobjekt ist nie abgedunkelt.
- Look-Card mit Screenshots „alles an“ gegen „Ruhig“, Desktop und Handy. Ohne neuen Plan änderbar: Gruppen in „Ruhig“, Deckkraft 30–70 %, Texte, Abstände.

### Zurücksetzen und „Home“ (M13.6)
- „Alle einblenden“ (Button neben „Ruhig“, `Shift+H`) leert `hide` vollständig, auch gerade nicht verfügbare Gruppen.
- „Home“ (Taste `Home`/`Pos1`, Button im Abschnitt „Anzeige“) = „Alle einblenden“ + `select(null)`: Übersicht, `reveal` zurückgesetzt, `hide` leer; Zeit und Maßstab bleiben
  (User-Entscheidung per Card, gegen den Vorschlag „nur Kamera“). `Esc`/`0`/„Übersicht“ lassen die Gruppen unverändert.
- Anders als `Esc`/`0` wirkt die Taste auch, wenn ein Button oder (seit M13.7) eine Auswahlliste den Fokus hat; Eingabefelder behalten sie.

**Geändert in M13.7** (Wunsch 2026-12-24): „Home“ setzt alles Wählbare auf den Stand beim Laden ohne Link (`src/ui/home.ts`, `initialState()` aus den
Standardwerten des Teilen-Links): zusätzlich Zeit („jetzt“, weil auch der Start `clock.jd` aus „jetzt“ bildet), Geschwindigkeit, Richtung, Pause, Maßstab,
Sandbox, Suche, aufgeklappte Gruppen/Abschnitte und Handy-Panels. System (`?system=`), Galaxiekarte und Qualitätsstufe bleiben. „Alle einblenden“ ist unverändert.

## Inkremente

| # | Neues Konzept | Plan |
|---|---|---|
| M13.1 | Zustand der Gruppen und `hide=` im Link (noch ohne Wirkung) | auto |
| M13.2 | Objektgruppen wirken, mit Fokus-Ausnahme | auto |
| M13.3 | Überlagerungen wirken: Bahnlinien, Labels, Habitable Zone, Vergleichsbahnen | auto |
| M13.4 | Bedienung: „Anzeige“, „Ruhig“, `H`, abgedunkelte Einträge | auto + card (Look) |

Die Reihenfolge ist fest. Die Seite bleibt nach jedem Schritt benutzbar: Ohne `hide=` sieht sie bis M13.3 aus wie heute.

## Testgrenzen (Startwerte)

| Inkrement | Test |
|---|---|
| M13.1 | `availableGroups`: Sonnensystem 7, Sandbox `dwarfs`/`orbits`/`labels`, Exosystem `orbits`/`labels`/`hz`/`ghosts` |
| M13.1 | „Ruhig“ aus leerem, ruhigem und gemischtem Zustand; nicht verfügbare Gruppen bleiben erhalten und zählen nicht in `hiddenCount` |
| M13.1 | `isShown`: Planeten und Sonne immer; Halley nur im Fokus; Charon im Fokus zeigt Pluto; Charon aus, wenn nur `dwarfs` aus ist; Pluto bei Begegnung (`focusedSystem`) |
| M13.1 | `hide`: Roundtrip, Unbekanntes und Duplikate, feste Reihenfolge, leer → kein Parameter, `quality`/`system` bleiben, kein `%2C` |
| M13.2 | `isPickable`: unsichtbarer Vorfahre → nicht pickbar |
| M13.2 | Verborgene Sonde: Marker inaktiv, alle Spuren aus; wird sie sichtbar, steht der Marker nach demselben `update` an der richtigen Stelle |
| M13.2 | `jumpFor`: `reveal` = `['moon']` nur bei Finsternissen |
| M13.3 | `tracks` aus: Spuren aus, Marker aktiv; Sandbox-Spur je Körper aus und nach dem Einblenden vollständig (gleiche Punktzahl wie ohne Ausblenden) |
| M13.3 | Vergleichsbahnen: Linien und Labels getrennt schaltbar, `extent` unverändert |
| M13.4 | Kopftext mit und ohne Anzahl; Tastenregel `H`; `disabled` in der Sandbox; Einträge richtig als ausgeblendet markiert, Fokusobjekt nicht |

Browser-Check ab M13.2 ohne Konsolenfehler: `?hide=moons,dwarfs,belt,comets,crafts` allein und mit `&focus=halley` (nur Halley erscheint), `&focus=charon`,
`&focus=cassini` und `&sandbox=1`; ab M13.3 zusätzlich `?hide=orbits,labels` (Klick auf einen Planeten wählt ihn) und `?system=trappist-1&hide=hz,ghosts`.

## Verworfen

- **Bahn und Label je Gruppe schaltbar:** rund 15 Schalter, am Handy unübersichtlich.
- **Augen-Symbole in der Liste:** Monde, Gürtel, Bahnlinien und Labels haben dort keine Gruppenzeile.
- **Schalter im Zeitpanel:** Es ist schon voll, am Handy ≈ 190 px hoch.
- **Start in „Ruhig“:** Sonden, Kometen und Gürtel würde man nicht entdecken.
- **`localStorage`:** zweite Quelle neben dem Link; ein Link ohne `hide=` sähe bei jedem anders aus.
- **Auswahl schaltet die Gruppe ein / Ausgeblendetes ist nicht wählbar:** Die Szene würde wieder voll bzw. man verliert Dinge.
- **Sanftes Ausblenden, eigene Taste je Gruppe:** YAGNI.
