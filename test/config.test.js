import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, validateOpenGameRuntime } from '../src/backend/config.js';
import { RUNTIME_MODES } from '../src/shared/contracts.js';

async function makeTempDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'manigame-test-'));
}

test('runtime validation reports missing runtime path', () => {
  const result = validateOpenGameRuntime(path.join(os.tmpdir(), 'does-not-exist-for-manigame'));
  assert.equal(result.ok, false);
  assert.match(result.reason, /does not exist/);
});

test('runtime validation detects cli fallback from package bin', async () => {
  const dir = await makeTempDir();
  await fs.writeFile(
    path.join(dir, 'package.json'),
    JSON.stringify({ name: '@opengame/opengame', version: '0.0.0', bin: { opengame: 'dist/cli.js' } }),
  );
  const result = validateOpenGameRuntime(dir);
  assert.equal(result.ok, true);
  assert.equal(result.entrypoints.cli, true);
  assert.equal(result.preferredEntrypoint, 'cli');
});

test('runtime mode defaults to production OpenGame and can be set to mock', () => {
  const production = loadConfig({ OPENGAME_RUNTIME_PATH: 'C:\\Code\\personal\\OpenGame-main' });
  assert.equal(production.runtimeMode, RUNTIME_MODES.opengame);

  const mock = loadConfig({
    OPENGAME_RUNTIME_PATH: 'C:\\Code\\personal\\OpenGame-main',
    MANIGAME_RUNTIME_MODE: RUNTIME_MODES.mock,
  });
  assert.equal(mock.runtimeMode, RUNTIME_MODES.mock);
});
