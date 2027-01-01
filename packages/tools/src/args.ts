export function toInteger(name: string, text: string, min = 0): number {
  const value = Number(text);
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(value) || value < min) {
    throw new RangeError(`--${name} must be an integer of at least ${min}, got "${text}"`);
  }
  return value;
}
