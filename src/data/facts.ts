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
