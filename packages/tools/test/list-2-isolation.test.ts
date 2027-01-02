import { readdirSync, readFileSync } from 'node:fs';
import { content } from '@exiled-baron/content';
import { list2 } from '@exiled-baron/content/list-2';
import { Simulation } from '@exiled-baron/sim';
import { describe, expect, it } from 'vitest';

const ids = Object.values(list2).flatMap((list: readonly { readonly id: string }[]) => list.map(({ id }) => id));

describe('List 2 stays out of the game', () => {
  it('is not in the content that the simulation and the page get', () => {
    const pack = JSON.stringify(content);
    expect(ids.filter((id) => pack.includes(id))).toEqual([]);
  });

  it.each(['sim', 'app'])('is named nowhere in the code of %s', (name) => {
    const root = new URL(`../../${name}/src/`, import.meta.url);
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      const code = readFileSync(new URL(file, root), 'utf8');
      expect(code, file).not.toContain('list-2');
      expect(ids.filter((id) => code.includes(id)), file).toEqual([]);
    }
  });

  it('has no dungeon that takes a bounty', () => {
    const simulation = new Simulation({ seed: 1, population: 10, content, treasury: 1000 });
    for (const { id } of list2.dungeons) {
      const post = (): void => {
        simulation.enqueue({ type: 'postBounty', dungeonId: id, reward: 10, minPartySize: 1 });
      };
      expect(post, id).toThrow(`There is no ${id}`);
    }
  });
});
