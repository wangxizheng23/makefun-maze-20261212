/**
 * Deterministic seeded PRNG utilities (Mulberry32) and URL query helpers
 * so ?seed=N and ?shot=... produce identical archive floors every time.
 */

export function normalizeSeed(rawSeed) {
  const parsed = Number.parseInt(String(rawSeed ?? '1'), 10);
  if (!Number.isFinite(parsed)) return 1;
  return (parsed >>> 0) || 1;
}

/**
 * Creates a deterministic Mulberry32 generator from a 32-bit seed.
 */
export function createSeededRng(seed) {
  let state = normalizeSeed(seed);
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    int(min, maxInclusive) {
      return min + Math.floor(this.next() * (maxInclusive - min + 1));
    },
    pick(list) {
      return list[Math.floor(this.next() * list.length)];
    },
    shuffle(list) {
      const copy = list.slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(this.next() * (i + 1));
        const tmp = copy[i];
        copy[i] = copy[j];
        copy[j] = tmp;
      }
      return copy;
    },
  };
}

/**
 * Parses ?seed=N, ?floor=N, and ?shot=cover|play|map|win from a query string.
 */
export function parseLaunchParams(search = '') {
  const params = new URLSearchParams(search);
  const seed = params.has('seed') ? normalizeSeed(params.get('seed')) : 1;
  const shot = params.get('shot') ? params.get('shot').toLowerCase().trim() : null;
  const floorRaw = Number.parseInt(params.get('floor') ?? '1', 10);
  const floor = Number.isFinite(floorRaw) && floorRaw >= 1 ? floorRaw : 1;
  return { seed, shot, floor };
}
