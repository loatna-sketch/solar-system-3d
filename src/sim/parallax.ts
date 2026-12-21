/** Parallaxe → Entfernung (ADR 0008, M11.6); rein */

/** ab diesem relativen Parallaxenfehler gilt die Entfernung als unsicher („≈“) */
export const UNCERTAIN_PARALLAX_RATIO = 0.1;

/** d [pc] = 1000 / plx [mas]; null bei fehlender oder nicht positiver Parallaxe bzw. fehlendem Fehler */
export function fromParallax(plxMas: number | null, errMas: number | null): { distancePc: number; uncertain: boolean } | null {
  if (plxMas == null || errMas == null || !(plxMas > 0) || !(errMas >= 0)) return null;
  return { distancePc: 1000 / plxMas, uncertain: errMas / plxMas > UNCERTAIN_PARALLAX_RATIO };
}
