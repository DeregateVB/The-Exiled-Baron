import { content } from '@exiled-baron/content';
import { BackupRotation, Simulation } from '@exiled-baron/sim';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexedDbStorage } from '../src/platform/indexeddb-storage.ts';

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
});

const open = (): Promise<IndexedDbStorage> => IndexedDbStorage.open('test');

describe('IndexedDB storage', () => {
  it('writes, lists, reads, replaces and removes', async () => {
    const storage = await open();
    expect(await storage.list()).toEqual([]);
    expect(await storage.read('a')).toBeNull();
    await storage.write('a', 'one');
    await storage.write('b', 'two');
    await storage.write('a', 'three');
    expect([...(await storage.list())].sort()).toEqual(['a', 'b']);
    expect(await storage.read('a')).toBe('three');
    await storage.remove('a');
    expect(await storage.list()).toEqual(['b']);
  });

  it('keeps its entries after closing and opening again', async () => {
    const first = await open();
    await first.write('a', 'one');
    first.close();
    expect(await (await open()).read('a')).toBe('one');
  });

  it('stops an earlier owner from changing anything once another has opened it', async () => {
    const frozen = await open();
    await frozen.write('a', 'old');
    const current = await open();
    await current.write('a', 'new');
    await expect(frozen.write('a', 'stale')).rejects.toThrow('Another tab has taken over');
    await expect(frozen.remove('a')).rejects.toThrow('Another tab has taken over');
    expect(await current.read('a')).toBe('new');
  });

  it('rejects instead of hanging once it is closed', async () => {
    const storage = await open();
    storage.close();
    await expect(storage.write('a', 'one')).rejects.toThrow();
    await expect(storage.list()).rejects.toThrow();
  });

  it('holds the newest 5 backups and falls back past a damaged one', async () => {
    const storage = await open();
    const rotation = new BackupRotation(storage);
    const simulation = new Simulation({ seed: 1, population: 3, content });
    const saves: string[] = [];
    for (let i = 0; i < 8; i++) {
      simulation.advance(100);
      const save = simulation.exportSave();
      saves.push(save);
      await rotation.write(save);
    }
    const keys = [...(await storage.list())].sort();
    expect(keys).toEqual(['backup-4', 'backup-5', 'backup-6', 'backup-7', 'backup-8']);
    await storage.write('backup-8', 'damaged');
    expect(await rotation.readNewest()).toEqual({
      save: saves[6],
      skipped: [{ key: 'backup-8', reason: 'not-a-save' }],
    });
  });
});
