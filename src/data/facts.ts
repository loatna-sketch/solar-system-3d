import raw from './facts.json';

/** „Wusstest du?“ (M15.3): ein belegtes Detail je Objekt */
export interface Fact {
  id: string;
  de: string;
  source: string;
}

export const facts: readonly Fact[] = raw;

const byId = new Map(facts.map((f) => [f.id, f]));

export const factFor = (id: string): Fact | undefined => byId.get(id);

/** Text zur Panel-ID; Sonden und Satelliten tragen ein Präfix. Sandbox (veränderte Welt) und Asteroiden haben bewusst keinen. */
export const factTextFor = (panelId: string | null): string | undefined => (panelId ? factFor(panelId.replace(/^(sat|craft):/, ''))?.de : undefined);
