import { describe, expect, it, vi } from 'vitest';
import { requestPersistentStorage } from '../src/platform/persistent-storage.ts';

const storage = (persisted: boolean, granted: boolean) => ({
  persisted: vi.fn(async () => persisted),
  persist: vi.fn(async () => granted),
});

describe('persistent storage', () => {
  it.each([
    [true, 'granted'],
    [false, 'refused'],
  ])('asks the browser, which answers %s', async (answer, expected) => {
    expect(await requestPersistentStorage(storage(false, answer))).toBe(expected);
  });

  it('does not ask again once granted', async () => {
    const granted = storage(true, false);
    expect(await requestPersistentStorage(granted)).toBe('granted');
    expect(granted.persist).not.toHaveBeenCalled();
  });

  it('counts an error or a missing browser feature as refused', async () => {
    const broken = { ...storage(false, true), persist: () => Promise.reject(new TypeError()) };
    expect(await requestPersistentStorage(broken)).toBe('refused');
    vi.stubGlobal('navigator', {});
    expect(await requestPersistentStorage()).toBe('refused');
    vi.unstubAllGlobals();
  });
});
