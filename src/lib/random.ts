/** Picks `count` distinct items (Fisher–Yates on a copy). `rng` is injectable for tests. */
export function pickRandom<T>(
  items: readonly T[],
  count: number,
  rng: () => number = Math.random,
): T[] {
  const copy = [...items];
  const n = Math.min(Math.max(count, 0), copy.length);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy.slice(0, n);
}
