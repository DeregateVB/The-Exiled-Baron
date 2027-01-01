import { hashWords } from './hash.ts';

/** Four unsigned 32-bit words of sfc32 state. Plain data, so it can be saved and hashed. */
export type RngState = [number, number, number, number];

const UINT32_RANGE = 0x1_0000_0000;
const WARM_UP_DRAWS = 12;

/**
 * Derives a stream from the world seed and the system's name only, so adding,
 * removing or reordering other streams never changes it.
 */
export function createRngStream(seed: number, name: string): RngState {
  const key = `${seed}/${name}`;
  const state: RngState = [...hashWords(key, 1), ...hashWords(key, 2)];
  for (let i = 0; i < WARM_UP_DRAWS; i++) {
    nextUint32(state);
  }
  return state;
}

/** Advances the stream and returns an integer from 0 to 2^32 - 1. */
export function nextUint32(state: RngState): number {
  const [a, b, c, counter] = state;
  const result = (a + b + counter) >>> 0;
  state[0] = (b ^ (b >>> 9)) >>> 0;
  state[1] = (c + (c << 3)) >>> 0;
  state[2] = (((c << 21) | (c >>> 11)) + result) >>> 0;
  state[3] = (counter + 1) >>> 0;
  return result;
}

/** Unbiased integer from min to max, both inclusive. */
export function nextInt(state: RngState, min: number, max: number): number {
  const range = max - min + 1;
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || range < 1 || range > UINT32_RANGE) {
    throw new RangeError(`Invalid random range ${min}..${max}`);
  }
  const limit = UINT32_RANGE - (UINT32_RANGE % range);
  let draw = nextUint32(state);
  while (draw >= limit) {
    draw = nextUint32(state);
  }
  return min + (draw % range);
}
