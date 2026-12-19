// Secret Santa draw (docs/02 §2). Pure apart from the injectable RNG.

export class SantaImpossible extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SantaImpossible";
  }
}

/** Returns a float in [0, 1). */
export type Rng = () => number;

export const MAX_ATTEMPTS = 1000;

/** Production RNG: crypto.getRandomValues, available in the Convex runtime. */
export const cryptoRng: Rng = () => {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] / 2 ** 32;
};

function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const pairKey = (a: string, b: string) => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`);

/**
 * Assigns each giver a receiver: nobody draws themselves and no excluded pair
 * is matched. Exclusions are unordered: [a, b] stops a→b and b→a (couples).
 * Tries up to 1000 random permutations, then throws SantaImpossible.
 */
export function drawDerangement<Id extends string>(
  ids: readonly Id[],
  exclusions: ReadonlyArray<readonly [Id, Id]>,
  rng: Rng,
): Map<Id, Id> {
  if (new Set(ids).size !== ids.length) throw new Error("participant ids must be unique");
  if (ids.length < 2) throw new SantaImpossible("Secret Santa needs at least 2 people");

  const banned = new Set(exclusions.map(([a, b]) => pairKey(a, b)));
  const allowed = (giver: Id, receiver: Id) => giver !== receiver && !banned.has(pairKey(giver, receiver));

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const receivers = shuffle(ids, rng);
    if (ids.every((giver, i) => allowed(giver, receivers[i]))) {
      return new Map(ids.map((giver, i) => [giver, receivers[i]]));
    }
  }
  throw new SantaImpossible(`no valid draw found in ${MAX_ATTEMPTS} attempts; try fewer exclusions`);
}
