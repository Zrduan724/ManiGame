import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { EventBus } from '../src/backend/event-stream.js';
import { OpenGameAdapter } from '../src/backend/runtime/open-game-adapter.js';
import { ensureSessionWorkspace } from '../src/backend/workspace.js';
import { readJsonFile } from '../src/backend/artifacts.js';
import { EDITABLE_ELEMENT_TYPES, RUNTIME_MODES, STAGES } from '../src/shared/contracts.js';

async function makeSdkRuntime() {
  const runtimePath = await fs.mkdtemp(path.join(os.tmpdir(), 'opengame-sdk-runtime-'));
  await fs.mkdir(path.join(runtimePath, 'packages', 'sdk-typescript', 'dist'), { recursive: true });
  await fs.mkdir(path.join(runtimePath, 'dist'), { recursive: true });
  await fs.writeFile(
    path.join(runtimePath, 'package.json'),
    JSON.stringify({ name: '@opengame/opengame', version: '0.0.0', bin: { opengame: 'dist/cli.js' } }),
  );
  await fs.writeFile(path.join(runtimePath, 'packages', 'sdk-typescript', 'dist', 'index.mjs'), 'export function query() {}');
  await fs.writeFile(path.join(runtimePath, 'dist', 'cli.js'), '');
  return runtimePath;
}

async function makeSession(rootDir, id = 'session-real') {
  const workspace = await ensureSessionWorkspace(rootDir, id);
  return { id, prompt: 'Create a 2D vertical idle game.', workspace };
}

function fakeRunner(handler) {
  return {
    async run(args) {
      await handler(args);
      return {
        invocationId: `${args.stage}-fake`,
        logFile: path.join(args.session.workspace.dirs.logs, `${args.stage}.jsonl`),
        messages: [
          {
            type: 'assistant',
            message: { content: [{ type: 'text', text: `OpenGame completed ${args.stage}` }] },
          },
          { type: 'result', is_error: false, subtype: 'success' },
        ],
      };
    },
  };
}

test('production adapter invokes OpenGame path and captures a real preview artifact', async () => {
  const runtimePath = await makeSdkRuntime();
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-real-'));
  const eventBus = new EventBus();
  const session = await makeSession(rootDir);
  const adapter = new OpenGameAdapter({
    runtimePath,
    runtimeMode: RUNTIME_MODES.opengame,
    eventBus,
    previewBasePath: '/previews',
    runner: fakeRunner(async ({ session: activeSession, stage }) => {
      if (stage === STAGES.generateCode) {
        await fs.writeFile(
          path.join(activeSession.workspace.dirs.source, 'index.html'),
          '<main data-manigame-editable="hero" data-manigame-type="spine">Hero</main>',
        );
      }
    }),
  });

  await adapter.runStage({ stage: STAGES.generateCode, session });
  const artifacts = await adapter.runStage({ stage: STAGES.buildPreview, session });

  assert.equal(artifacts.previewArtifact.sessionId, session.id);
  assert.match(artifacts.previewArtifact.url, /\/previews\/session-real\/index.html/);
  const report = await readJsonFile(session.workspace.artifacts.buildReport);
  assert.equal(report.runtime, RUNTIME_MODES.opengame);
  assert.equal(report.mock, false);
});

test('production adapter extracts editable ids from DOM id when data flag is true', async () => {
  const runtimePath = await makeSdkRuntime();
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-editable-true-'));
  const eventBus = new EventBus();
  const session = await makeSession(rootDir);
  await fs.writeFile(
    path.join(session.workspace.dirs.source, 'index.html'),
    '<span id="score-display" data-manigame-editable="true" data-manigame-type="score_text">0</span>',
  );
  const adapter = new OpenGameAdapter({
    runtimePath,
    runtimeMode: RUNTIME_MODES.opengame,
    eventBus,
    previewBasePath: '/previews',
    runner: fakeRunner(async () => {}),
  });

  const artifacts = await adapter.runStage({ stage: STAGES.buildPreview, session });

  assert.equal(artifacts.previewArtifact.editableElements[0].id, 'score-display');
  assert.equal(artifacts.previewArtifact.editableElements[0].type, EDITABLE_ELEMENT_TYPES.ui);
});

test('production adapter injects ManiGame editable metadata contract without changing the user prompt', async () => {
  const runtimePath = await makeSdkRuntime();
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-contract-'));
  const eventBus = new EventBus();
  const session = await makeSession(rootDir);
  const prompts = [];
  const adapter = new OpenGameAdapter({
    runtimePath,
    runtimeMode: RUNTIME_MODES.opengame,
    eventBus,
    previewBasePath: '/previews',
    runner: fakeRunner(async ({ session: activeSession, stage, prompt }) => {
      prompts.push({ stage, prompt });
      if (stage === STAGES.generateCode) {
        await fs.writeFile(
          path.join(activeSession.workspace.dirs.source, 'index.html'),
          '<main data-manigame-editable="hero" data-manigame-type="spine">Hero</main>',
        );
      }
    }),
  });

  await adapter.runStage({ stage: STAGES.createDesign, session });
  await adapter.runStage({ stage: STAGES.planAssets, session });
  await adapter.runStage({ stage: STAGES.generateCode, session });

  assert.equal(session.prompt, 'Create a 2D vertical idle game.');
  assert.equal(prompts.length, 3);
  for (const { prompt } of prompts) {
    assert.match(prompt, /ManiGame compatibility contract:/);
    assert.match(prompt, /Generated playable games must expose stable editable metadata/);
    assert.match(prompt, /window\.__MANIGAME_DEBUG__\.getEditableElements\(\)/);
  }
});

test('production adapter rejects stage success when OpenGame does not change generated source', async () => {
  const runtimePath = await makeSdkRuntime();
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-no-output-'));
  const eventBus = new EventBus();
  const session = await makeSession(rootDir);
  const adapter = new OpenGameAdapter({
    runtimePath,
    runtimeMode: RUNTIME_MODES.opengame,
    eventBus,
    previewBasePath: '/previews',
    runner: fakeRunner(async () => {}),
  });

  await assert.rejects(() => adapter.runStage({ stage: STAGES.generateCode, session }), /did not modify generated source/);
});

test('production adapter accepts incomplete OpenGame turn when source artifacts were produced', async () => {
  const runtimePath = await makeSdkRuntime();
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-incomplete-output-'));
  const eventBus = new EventBus();
  const session = await makeSession(rootDir);
  const adapter = new OpenGameAdapter({
    runtimePath,
    runtimeMode: RUNTIME_MODES.opengame,
    eventBus,
    previewBasePath: '/previews',
    runner: {
      async run({ session: activeSession, stage }) {
        await fs.writeFile(
          path.join(activeSession.workspace.dirs.source, 'index.html'),
          '<main data-manigame-editable="hero" data-manigame-type="spine">Hero</main>',
        );
        return {
          invocationId: `${stage}-incomplete`,
          logFile: path.join(activeSession.workspace.dirs.logs, `${stage}.jsonl`),
          messages: [{ type: 'assistant', message: { content: [{ type: 'text', text: 'Playable files were written.' }] } }],
          incomplete: true,
        };
      },
    },
  });

  const result = await adapter.runStage({ stage: STAGES.generateCode, session });

  assert.equal(result.sourceChanged, true);
});

test('production adapter verifies placement edits modify real source', async () => {
  const runtimePath = await makeSdkRuntime();
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-placement-'));
  const eventBus = new EventBus();
  const session = await makeSession(rootDir);
  await fs.writeFile(path.join(session.workspace.dirs.source, 'index.html'), '<main data-manigame-editable="hero" data-manigame-type="spine">Hero</main>');
  const adapter = new OpenGameAdapter({
    runtimePath,
    runtimeMode: RUNTIME_MODES.opengame,
    eventBus,
    previewBasePath: '/previews',
    runner: fakeRunner(async () => {}),
  });

  await assert.rejects(
    () =>
      adapter.runStage({
        stage: STAGES.applyPlacementEdits,
        session,
        input: {
          placementEdits: [
            {
              elementId: 'hero',
              elementType: EDITABLE_ELEMENT_TYPES.spine,
              coordinateSpace: 'viewport-css-px',
              from: { x: 0, y: 0 },
              to: { x: 100, y: 120 },
            },
          ],
        },
      }),
    /did not modify source or configuration/,
  );
});

test('production adapter reports OpenGame runtime failures', async () => {
  const runtimePath = await makeSdkRuntime();
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-runtime-fail-'));
  const eventBus = new EventBus();
  const session = await makeSession(rootDir);
  const adapter = new OpenGameAdapter({
    runtimePath,
    runtimeMode: RUNTIME_MODES.opengame,
    eventBus,
    previewBasePath: '/previews',
    runner: {
      async run() {
        throw new Error('missing OpenGame credentials');
      },
    },
  });

  await assert.rejects(() => adapter.runStage({ stage: STAGES.createDesign, session }), /missing OpenGame credentials/);
});

test('production adapter rejects generated previews with missing local script references', async () => {
  const runtimePath = await makeSdkRuntime();
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-missing-script-'));
  const eventBus = new EventBus();
  const session = await makeSession(rootDir);
  await fs.writeFile(path.join(session.workspace.dirs.source, 'index.html'), '<script src="game.js"></script>');
  const adapter = new OpenGameAdapter({
    runtimePath,
    runtimeMode: RUNTIME_MODES.opengame,
    eventBus,
    previewBasePath: '/previews',
    runner: fakeRunner(async () => {}),
  });

  await assert.rejects(() => adapter.runStage({ stage: STAGES.buildPreview, session }), /missing referenced files: game.js/);
});
