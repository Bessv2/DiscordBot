import { describe, expect, it } from 'vitest';
import { pickRandom } from '../src/lib/random';

describe('pickRandom', () => {
  it('returns distinct items, never more than exist', () => {
    const picked = pickRandom(['a', 'b', 'c'], 10);
    expect(picked).toHaveLength(3);
    expect(new Set(picked).size).toBe(3);
  });

  it('is deterministic with an injected RNG and does not mutate the input', () => {
    const input = ['a', 'b', 'c', 'd'];
    expect(pickRandom(input, 2, () => 0)).toEqual(pickRandom(input, 2, () => 0));
    expect(input).toEqual(['a', 'b', 'c', 'd']);
  });

  it('handles a zero or negative count', () => {
    expect(pickRandom(['a'], 0)).toEqual([]);
    expect(pickRandom(['a'], -3)).toEqual([]);
  });
});
