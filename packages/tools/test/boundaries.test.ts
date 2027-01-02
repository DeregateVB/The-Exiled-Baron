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
const PAGE = 'packages/app/src/ui/example.ts';
const WORKER = 'packages/app/src/worker/example.ts';
const PLATFORM = 'packages/app/src/platform/example.ts';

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
    [SIM, "import type { List2 } from '@exiled-baron/content/list-2';\nexport type X = List2;", IMPORTS],
    [SIM, "import '../../content/src/list-2/index.ts';", IMPORTS],
    ['packages/sim/test/example.test.ts', "import '@exiled-baron/content/list-2';", IMPORTS],
    [PAGE, "import '@exiled-baron/content/list-2';", IMPORTS],
    [WORKER, "import '@exiled-baron/content/list-2';", IMPORTS],
    [PLATFORM, "import '@exiled-baron/content/list-2';", IMPORTS],
    ['packages/sim/test/example.test.ts', "import '@exiled-baron/app';", IMPORTS],
    [CONTENT, "import '@exiled-baron/sim';", IMPORTS],
    [CONTENT, "import '../../sim/src/index.ts';", IMPORTS],
    [SIM, 'export const x = Math.random();', 'no-restricted-properties'],
    [SIM, 'export const x = Date.now();', 'no-restricted-globals'],
    [SIM, 'export const x = indexedDB;', 'no-restricted-globals'],
    [SIM, 'export const x = localStorage;', 'no-restricted-globals'],
    [PAGE, "import { Simulation } from '@exiled-baron/sim';\nexport const x = Simulation;", IMPORTS],
    [PAGE, "import '../worker/sim-host.ts';", IMPORTS],
    [PAGE, "import '../../../sim/src/simulation.ts';", IMPORTS],
    [PAGE, "await import('@exiled-baron/sim');", 'no-restricted-syntax'],
    ['packages/app/src/main.ts', "import './worker/sim-host.ts';", IMPORTS],
    [WORKER, "import '../ui/desk.ts';", IMPORTS],
    [PLATFORM, "import { BackupRotation } from '@exiled-baron/sim';\nexport const x = BackupRotation;", IMPORTS],
    [PLATFORM, "import '../worker/sim-host.ts';", IMPORTS],
    [PLATFORM, "import '../ui/desk.ts';", IMPORTS],
  ])('%s rejects %s', async (filePath, code, rule) => {
    expect(await brokenRules(filePath, code)).toContain(rule);
  });

  it.each([
    [SIM, "import type { ContentPack } from '@exiled-baron/content';\nexport type X = ContentPack;"],
    [SIM, "import './world.ts';"],
    [PAGE, "import type { Command } from '@exiled-baron/sim';\nexport type X = Command;"],
    [PAGE, "import '@exiled-baron/content';\nimport '../protocol.ts';"],
    [PLATFORM, "import type { SaveStorage } from '@exiled-baron/sim';\nexport type X = SaveStorage;"],
    [WORKER, "import '../platform/tab-lock.ts';"],
    [WORKER, "import '@exiled-baron/sim';\nimport '@exiled-baron/content';\nimport '../protocol.ts';"],
  ])('%s allows %s', async (filePath, code) => {
    expect(await brokenRules(filePath, code)).toEqual([]);
  });
});
