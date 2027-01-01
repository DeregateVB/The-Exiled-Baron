import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint({ cwd: fileURLToPath(new URL('../../../', import.meta.url)) });

async function brokenRules(filePath: string, code: string): Promise<(string | null)[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((message) => message.ruleId);
}

const IMPORTS = '@typescript-eslint/no-restricted-imports';
const SIM = 'packages/sim/src/example.ts';
const CONTENT = 'packages/content/src/example.ts';

describe('package boundaries', () => {
  it.each([
    [SIM, "import '@exiled-baron/app';", IMPORTS],
    [SIM, "export * from '@exiled-baron/app';", IMPORTS],
    [SIM, "import type { X } from '@exiled-baron/app';\nexport type Y = X;", IMPORTS],
    [SIM, "import '../../app/src/main.ts';", IMPORTS],
    [SIM, "await import('@exiled-baron/app');", 'no-restricted-syntax'],
    [SIM, "import '@exiled-baron/tools';", IMPORTS],
    [SIM, "import 'node:fs';", IMPORTS],
    [SIM, "import { content } from '@exiled-baron/content';\nexport const x = content;", IMPORTS],
    ['packages/sim/test/example.test.ts', "import '@exiled-baron/app';", IMPORTS],
    [CONTENT, "import '@exiled-baron/sim';", IMPORTS],
    [CONTENT, "import '../../sim/src/index.ts';", IMPORTS],
    [SIM, 'export const x = Math.random();', 'no-restricted-properties'],
    [SIM, 'export const x = Date.now();', 'no-restricted-globals'],
    [SIM, 'export const x = indexedDB;', 'no-restricted-globals'],
    [SIM, 'export const x = localStorage;', 'no-restricted-globals'],
  ])('%s rejects %s', async (filePath, code, rule) => {
    expect(await brokenRules(filePath, code)).toContain(rule);
  });

  it.each([
    [SIM, "import type { ContentPack } from '@exiled-baron/content';\nexport type X = ContentPack;"],
    [SIM, "import './world.ts';"],
    ['packages/app/src/example.ts', "import '@exiled-baron/sim';\nimport '@exiled-baron/content';"],
  ])('%s allows %s', async (filePath, code) => {
    expect(await brokenRules(filePath, code)).toEqual([]);
  });
});
