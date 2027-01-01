import { describe, expect, it } from 'vitest';
import { canonicalize, hashState } from '../src/hash.ts';
import { createRngStream, nextInt, nextUint32 } from '../src/rng.ts';

const draw = (state: ReturnType<typeof createRngStream>, count: number): number[] =>
  Array.from({ length: count }, () => nextUint32(state));

describe('random streams', () => {
  it('repeats for the same seed and name, and differs when either changes', () => {
    const reference = draw(createRngStream(1, 'activity'), 20);
    expect(draw(createRngStream(1, 'activity'), 20)).toEqual(reference);
    expect(draw(createRngStream(2, 'activity'), 20)).not.toEqual(reference);
    expect(draw(createRngStream(1, 'weather'), 20)).not.toEqual(reference);
  });

  it('is unaffected by draws from another stream', () => {
    const reference = draw(createRngStream(1, 'activity'), 20);
    const activity = createRngStream(1, 'activity');
    const weather = createRngStream(1, 'weather');
    const interleaved = Array.from({ length: 20 }, () => {
      draw(weather, 3);
      return nextUint32(activity);
    });
    expect(interleaved).toEqual(reference);
  });

  it('continues identically from a copied state', () => {
    const original = createRngStream(1, 'activity');
    draw(original, 7);
    const copy: typeof original = [...original];
    expect(draw(copy, 10)).toEqual(draw(original, 10));
  });

  it('nextInt covers both ends of its range and stays inside it', () => {
    const state = createRngStream(1, 'dice');
    const rolls = Array.from({ length: 1000 }, () => nextInt(state, 1, 6));
    expect([...new Set(rolls)].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('nextInt rejects an empty or fractional range', () => {
    const state = createRngStream(1, 'dice');
    expect(() => nextInt(state, 2, 1)).toThrow(RangeError);
    expect(() => nextInt(state, 0.5, 3)).toThrow(RangeError);
  });
});

describe('state hash', () => {
  it('ignores property order but not array order or values', () => {
    expect(hashState({ a: 1, b: [1, 2] })).toBe(hashState({ b: [1, 2], a: 1 }));
    expect(hashState({ a: 1, b: [1, 2] })).not.toBe(hashState({ a: 1, b: [2, 1] }));
    expect(hashState({ a: 1 })).not.toBe(hashState({ a: '1' }));
  });

  it.each([[0.5], [Number.NaN], [undefined], [new Map()]])('rejects %s in state', (value) => {
    expect(() => canonicalize({ value })).toThrow(TypeError);
  });
});
