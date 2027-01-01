import { describe, expect, it } from 'vitest';
import { BackupRotation, SaveError, type SaveStorage, Simulation } from '../src/index.ts';
import { options, runTicks } from './fixture.ts';

class MemoryStorage implements SaveStorage {
  readonly entries = new Map<string, string>();
  /** When set, writes fail as a full disk would. */
  full = false;

  async list(): Promise<string[]> {
    return [...this.entries.keys()];
  }

  async read(key: string): Promise<string | null> {
    return this.entries.get(key) ?? null;
  }

  async write(key: string, text: string): Promise<void> {
    if (this.full) {
      throw new Error('Storage is full');
    }
    this.entries.set(key, text);
  }

  async remove(key: string): Promise<void> {
    this.entries.delete(key);
  }
}

/** Save text for successive ticks: saves[n] was taken at tick n. */
const saves = (() => {
  const simulation = new Simulation(options);
  return Array.from({ length: 13 }, () => {
    const save = simulation.exportSave();
    runTicks(simulation, 1);
    return save;
  });
})();

const save = (tick: number): string => saves[tick] ?? '';

async function filled(count: number, keep?: number): Promise<[BackupRotation, MemoryStorage]> {
  const storage = new MemoryStorage();
  const rotation = new BackupRotation(storage, keep);
  for (let tick = 0; tick < count; tick++) {
    await rotation.write(save(tick));
  }
  return [rotation, storage];
}

describe('rotating backups', () => {
  it('keeps the newest 5 by default', async () => {
    const [, storage] = await filled(8);
    expect([...storage.entries.values()]).toEqual(saves.slice(3, 8));
  });

  it('orders by number, not by text, past 10 backups', async () => {
    const [rotation, storage] = await filled(13, 2);
    expect([...storage.entries.values()]).toEqual(saves.slice(11, 13));
    expect((await rotation.readNewest()).save).toBe(save(12));
  });

  it('continues the same rotation after a restart', async () => {
    const [, storage] = await filled(4, 3);
    await new BackupRotation(storage, 3).write(save(4));
    expect([...storage.entries.values()]).toEqual(saves.slice(2, 5));
  });

  it('keeps both of two overlapping writes', async () => {
    const [rotation, storage] = await filled(0);
    await Promise.all([rotation.write(save(0)), rotation.write(save(1))]);
    expect([...storage.entries.values()]).toEqual([save(0), save(1)]);
  });

  it('leaves entries it does not own alone', async () => {
    const storage = new MemoryStorage();
    storage.entries.set('settings', 'dark');
    const rotation = new BackupRotation(storage, 1);
    await rotation.write(save(0));
    await rotation.write(save(1));
    expect([...storage.entries.values()]).toEqual(['dark', save(1)]);
  });

  it('refuses text that is not a loadable save and keeps the old backups', async () => {
    const [rotation, storage] = await filled(2, 2);
    await expect(rotation.write('{}')).rejects.toThrow(SaveError);
    expect([...storage.entries.values()]).toEqual([save(0), save(1)]);
  });

  it('removes nothing when a write fails, and works again afterwards', async () => {
    const [rotation, storage] = await filled(2, 2);
    storage.full = true;
    await expect(rotation.write(save(2))).rejects.toThrow('full');
    expect([...storage.entries.values()]).toEqual([save(0), save(1)]);
    storage.full = false;
    await rotation.write(save(3));
    expect([...storage.entries.values()]).toEqual([save(1), save(3)]);
  });

  it.each([0, -1, 1.5])('rejects keeping %s backups', (keep) => {
    expect(() => new BackupRotation(new MemoryStorage(), keep)).toThrow(RangeError);
  });
});

describe('reading the newest backup', () => {
  it('skips damaged ones and says which and why', async () => {
    const [rotation, storage] = await filled(3);
    const [, second, third] = [...storage.entries.keys()];
    storage.entries.set(third ?? '', save(2).slice(0, 50));
    storage.entries.set(second ?? '', save(1).replace('"tick":1', '"tick":9'));
    expect(await rotation.readNewest()).toEqual({
      save: save(0),
      skipped: [
        { key: third, reason: 'not-a-save' },
        { key: second, reason: 'checksum-mismatch' },
      ],
    });
  });

  it('tells no backups apart from only damaged ones', async () => {
    const [rotation, storage] = await filled(0);
    expect(await rotation.readNewest()).toEqual({ save: null, skipped: [] });
    await rotation.write(save(0));
    const [key = ''] = storage.entries.keys();
    storage.entries.set(key, '');
    expect(await rotation.readNewest()).toEqual({
      save: null,
      skipped: [{ key, reason: 'not-a-save' }],
    });
  });

  it('passes on a storage failure instead of hiding it', async () => {
    const [rotation, storage] = await filled(1);
    storage.read = () => Promise.reject(new Error('Disk unplugged'));
    await expect(rotation.readNewest()).rejects.toThrow('Disk unplugged');
  });
});
