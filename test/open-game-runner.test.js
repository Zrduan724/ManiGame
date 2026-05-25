import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { loadNearestQwenEnv, parseEnvFile } from '../src/backend/runtime/open-game-runner.js';
import { OpenGameRunner } from '../src/backend/runtime/open-game-runner.js';

test('parseEnvFile reads OpenGame auth variables from .qwen env syntax', () => {
  const env = parseEnvFile(`
# comment
OPENAI_API_KEY="sk-placeholder"
OPENAI_BASE_URL=https://api.openai.com/v1
export OPENAI_MODEL="gpt-4o"
MANIGAME_OPENGAME_AUTH_TYPE="openai"
OPENGAME_REASONING_PROVIDER="openai-compat"
OPENGAME_REASONING_API_KEY="reasoning-key"
OPENGAME_IMAGE_PROVIDER="openai-compat"
OPENGAME_IMAGE_API_KEY="image-key"
`);

  assert.equal(env.OPENAI_API_KEY, 'sk-placeholder');
  assert.equal(env.OPENAI_BASE_URL, 'https://api.openai.com/v1');
  assert.equal(env.OPENAI_MODEL, 'gpt-4o');
  assert.equal(env.MANIGAME_OPENGAME_AUTH_TYPE, 'openai');
  assert.equal(env.OPENGAME_REASONING_API_KEY, 'reasoning-key');
  assert.equal(env.OPENGAME_IMAGE_API_KEY, 'image-key');
});

test('loadNearestQwenEnv finds project .qwen env from a nested session source directory', async () => {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-env-'));
  const sourceDir = path.join(rootDir, '.manigame', 'sessions', 'session-1', 'source');
  await fs.mkdir(path.join(rootDir, '.qwen'), { recursive: true });
  await fs.mkdir(sourceDir, { recursive: true });
  await fs.writeFile(
    path.join(rootDir, '.qwen', '.env'),
    'OPENAI_API_KEY="sk-from-project"\nMANIGAME_OPENGAME_AUTH_TYPE="openai"\n',
  );

  const env = await loadNearestQwenEnv(sourceDir);

  assert.equal(env.OPENAI_API_KEY, 'sk-from-project');
  assert.equal(env.MANIGAME_OPENGAME_AUTH_TYPE, 'openai');
});

test('process cwd .qwen env can be used when session workspace is outside the project', async () => {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-cwd-env-'));
  const originalCwd = process.cwd();
  await fs.mkdir(path.join(rootDir, '.qwen'), { recursive: true });
  await fs.writeFile(path.join(rootDir, '.qwen', '.env'), 'OPENAI_API_KEY="sk-from-cwd"\n');

  try {
    process.chdir(rootDir);
    const env = {
      ...(await loadNearestQwenEnv(process.cwd())),
      ...(await loadNearestQwenEnv(path.join(os.tmpdir(), 'outside-session-source'))),
    };
    assert.equal(env.OPENAI_API_KEY, 'sk-from-cwd');
  } finally {
    process.chdir(originalCwd);
  }
});

test('OpenGameRunner rejects embedded API error results even when SDK marks them success', async () => {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-api-error-'));
  const runtimePath = await fs.mkdtemp(path.join(os.tmpdir(), 'opengame-runtime-api-error-'));
  const sdkDir = path.join(runtimePath, 'packages', 'sdk-typescript', 'dist');
  await fs.mkdir(sdkDir, { recursive: true });
  await fs.mkdir(path.join(runtimePath, 'dist'), { recursive: true });
  await fs.writeFile(
    path.join(sdkDir, 'index.mjs'),
    `export async function* query() { yield { type: 'result', is_error: false, result: '[API Error: terminated]' }; }`,
  );
  await fs.writeFile(path.join(runtimePath, 'dist', 'cli.js'), '');
  const session = {
    id: 'session-api-error',
    workspace: {
      dirs: {
        base: rootDir,
        source: rootDir,
        artifacts: path.join(rootDir, 'artifacts'),
        preview: path.join(rootDir, 'preview'),
        logs: path.join(rootDir, 'logs'),
      },
    },
  };
  const eventBus = { emit() {} };
  const runner = new OpenGameRunner({ runtimePath, eventBus, env: {} });

  await assert.rejects(() => runner.run({ session, stage: 'generate-code', prompt: 'test' }), /API Error/);
});

test('OpenGameRunner suppresses token-level thinking stream events', async () => {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-stream-events-'));
  const runtimePath = await fs.mkdtemp(path.join(os.tmpdir(), 'opengame-runtime-stream-events-'));
  const sdkDir = path.join(runtimePath, 'packages', 'sdk-typescript', 'dist');
  await fs.mkdir(sdkDir, { recursive: true });
  await fs.mkdir(path.join(runtimePath, 'dist'), { recursive: true });
  await fs.writeFile(
    path.join(sdkDir, 'index.mjs'),
    `export async function* query() {
      yield { type: 'stream_event', event: { type: 'message_start' } };
      yield { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'The' } } };
      yield { type: 'assistant', message: { content: [{ type: 'text', text: 'Done' }] } };
      yield { type: 'result', is_error: false, subtype: 'success' };
    }`,
  );
  await fs.writeFile(path.join(runtimePath, 'dist', 'cli.js'), '');
  const session = {
    id: 'session-stream-events',
    workspace: {
      dirs: {
        base: rootDir,
        source: rootDir,
        artifacts: path.join(rootDir, 'artifacts'),
        preview: path.join(rootDir, 'preview'),
        logs: path.join(rootDir, 'logs'),
      },
    },
  };
  const events = [];
  const runner = new OpenGameRunner({ runtimePath, eventBus: { emit: (type, payload) => events.push({ type, payload }) }, env: {} });

  await runner.run({ session, stage: 'create-design', prompt: 'test' });

  assert.equal(events.some((event) => event.type === 'runtime.progress' && /thinking_delta|message_start|The/.test(event.payload.message)), false);
  assert.equal(events.some((event) => event.type === 'message.agent' && event.payload.message.content === 'Done'), true);
});

test('OpenGameRunner returns incomplete output after idle abort instead of hanging forever', async () => {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-idle-abort-'));
  const runtimePath = await fs.mkdtemp(path.join(os.tmpdir(), 'opengame-runtime-idle-abort-'));
  const sdkDir = path.join(runtimePath, 'packages', 'sdk-typescript', 'dist');
  await fs.mkdir(sdkDir, { recursive: true });
  await fs.mkdir(path.join(runtimePath, 'dist'), { recursive: true });
  await fs.writeFile(
    path.join(sdkDir, 'index.mjs'),
    `export async function* query({ options }) {
      yield { type: 'assistant', message: { content: [{ type: 'text', text: 'Files written' }] } };
      await new Promise((resolve, reject) => {
        options.abortController.signal.addEventListener('abort', () => {
          const error = new Error('aborted by idle timeout');
          error.name = 'AbortError';
          reject(error);
        });
      });
    }`,
  );
  await fs.writeFile(path.join(runtimePath, 'dist', 'cli.js'), '');
  const session = {
    id: 'session-idle-abort',
    workspace: {
      dirs: {
        base: rootDir,
        source: rootDir,
        artifacts: path.join(rootDir, 'artifacts'),
        preview: path.join(rootDir, 'preview'),
        logs: path.join(rootDir, 'logs'),
      },
    },
  };
  const runner = new OpenGameRunner({
    runtimePath,
    eventBus: { emit() {} },
    env: { MANIGAME_OPENGAME_IDLE_TIMEOUT_MS: '5' },
  });

  const result = await runner.run({ session, stage: 'create-design', prompt: 'test' });

  assert.equal(result.incomplete, true);
  assert.equal(result.messages.length, 1);
});
