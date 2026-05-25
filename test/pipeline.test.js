import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { EventBus } from '../src/backend/event-stream.js';
import { SessionStore } from '../src/backend/session-store.js';
import { OpenGameAdapter } from '../src/backend/runtime/open-game-adapter.js';
import { GenerationPipeline } from '../src/backend/pipeline.js';
import { readRuntimeArtifacts } from '../src/backend/artifacts.js';
import { ensureSessionWorkspace } from '../src/backend/workspace.js';
import { EDITABLE_ELEMENT_TYPES, RUNTIME_MODES, SESSION_STATUS } from '../src/shared/contracts.js';

async function makeRuntime() {
  const runtimePath = await fs.mkdtemp(path.join(os.tmpdir(), 'opengame-runtime-'));
  await fs.writeFile(
    path.join(runtimePath, 'package.json'),
    JSON.stringify({ name: '@opengame/opengame', version: '0.0.0', bin: { opengame: 'dist/cli.js' } }),
  );
  return runtimePath;
}

test('pipeline generates stable artifacts and preview metadata', async () => {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-root-'));
  const runtimePath = await makeRuntime();
  const eventBus = new EventBus();
  const sessions = new SessionStore({ rootDir, eventBus });
  const adapter = new OpenGameAdapter({ runtimePath, runtimeMode: RUNTIME_MODES.mock, eventBus, previewBasePath: '/previews' });
  const pipeline = new GenerationPipeline({ adapter, sessions });

  const session = await sessions.createSession({ prompt: 'Create a vertical idle game.' });
  const result = await pipeline.generate(session.id);

  assert.equal(result.status, SESSION_STATUS.ready);
  assert.equal(result.latestPreview.sessionId, session.id);
  assert.equal(result.latestPreview.editableElements.length, 2);
  assert.equal(result.latestPreview.editableElements[0].type, EDITABLE_ELEMENT_TYPES.spine);

  const previewIndex = path.join(rootDir, 'sessions', session.id, 'preview', 'index.html');
  await assert.doesNotReject(() => fs.access(previewIndex));
});

test('pipeline applies placement edits while resuming', async () => {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-root-'));
  const runtimePath = await makeRuntime();
  const eventBus = new EventBus();
  const sessions = new SessionStore({ rootDir, eventBus });
  const adapter = new OpenGameAdapter({ runtimePath, runtimeMode: RUNTIME_MODES.mock, eventBus, previewBasePath: '/previews' });
  const pipeline = new GenerationPipeline({ adapter, sessions });
  const session = await sessions.createSession({ prompt: 'Create a game.' });
  await pipeline.generate(session.id);
  pipeline.pause(session.id);
  const resumed = await pipeline.resume(session.id, [
    {
      elementId: 'hero_spine_001',
      elementType: EDITABLE_ELEMENT_TYPES.spine,
      coordinateSpace: 'viewport-css-px',
      from: { x: 432, y: 240 },
      to: { x: 460, y: 260 },
    },
  ]);

  assert.equal(resumed.status, SESSION_STATUS.ready);
  const editLog = path.join(rootDir, 'sessions', session.id, 'logs', 'placement-edits.json');
  const editPayload = JSON.parse(await fs.readFile(editLog, 'utf8'));
  assert.equal(editPayload.edits.length, 1);
});

test('session store can end sessions and release them from active list', async () => {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-root-'));
  const eventBus = new EventBus();
  const sessions = new SessionStore({ rootDir, eventBus });
  const session = await sessions.createSession({ prompt: 'Create a game.' });

  const ended = sessions.endSession(session.id);

  assert.equal(ended.status, SESSION_STATUS.ended);
  assert.equal(sessions.listSessions().length, 0);
});

test('artifact reader reports required missing artifacts', async () => {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-root-'));
  const workspace = await ensureSessionWorkspace(rootDir, 'missing-artifacts');

  const result = await readRuntimeArtifacts(workspace);

  assert.ok(result.missing.includes('game-design.md'));
  assert.ok(result.missing.includes('build-report.json'));
  assert.ok(result.missing.includes('preview/index.html'));
  assert.equal(result.previewArtifact, null);
});

test('pipeline rejects invalid placement edits before applying', async () => {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-root-'));
  const runtimePath = await makeRuntime();
  const eventBus = new EventBus();
  const sessions = new SessionStore({ rootDir, eventBus });
  const adapter = new OpenGameAdapter({ runtimePath, runtimeMode: RUNTIME_MODES.mock, eventBus, previewBasePath: '/previews' });
  const pipeline = new GenerationPipeline({ adapter, sessions });
  const session = await sessions.createSession({ prompt: 'Create a game.' });
  await pipeline.generate(session.id);

  await assert.rejects(
    () =>
      pipeline.resume(session.id, [
        {
          elementId: 'hero_spine_001',
          elementType: 'not-supported',
          coordinateSpace: 'viewport-css-px',
          from: { x: 0, y: 0 },
          to: { x: 1, y: 1 },
        },
      ]),
    /unsupported elementType/,
  );
});
