import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { EventBus } from '../src/backend/event-stream.js';
import { SessionStore } from '../src/backend/session-store.js';
import { OpenGameAdapter } from '../src/backend/runtime/open-game-adapter.js';
import { GenerationPipeline } from '../src/backend/pipeline.js';
import { loadConfig } from '../src/backend/config.js';
import { RUNTIME_MODES } from '../src/shared/contracts.js';

const prompt =
  process.argv.slice(2).join(' ') ||
  'Create a 2D vertical idle game. The lower half of the screen is UI, and the upper half has one animated hero placeholder.';

if (process.env.RUN_OPENGAME_SMOKE !== '1') {
  console.log('OpenGame smoke skipped. Set RUN_OPENGAME_SMOKE=1 to run the real runtime integration.');
  process.exit(0);
}

const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manigame-opengame-smoke-'));
const config = loadConfig({ ...process.env, MANIGAME_WORKSPACE_ROOT: rootDir, MANIGAME_RUNTIME_MODE: RUNTIME_MODES.opengame });
const eventBus = new EventBus();
eventBus.subscribe((event) => {
  if (['runtime.progress', 'stage.started', 'stage.completed', 'stage.failed', 'runtime.error'].includes(event.type)) {
    console.log(`${event.type}: ${JSON.stringify(event.payload)}`);
  }
});

const sessions = new SessionStore({ rootDir: config.rootDir, eventBus });
const adapter = new OpenGameAdapter({
  runtimePath: config.runtimePath,
  runtimeMode: config.runtimeMode,
  eventBus,
  previewBasePath: config.previewBasePath,
});
const pipeline = new GenerationPipeline({ adapter, sessions });
const session = await sessions.createSession({ prompt });
const result = await pipeline.generate(session.id);

if (!result.latestPreview?.url) {
  throw new Error('Smoke failed: no playable preview artifact was produced.');
}

const previewIndex = path.join(result.workspace.dirs.preview, 'index.html');
await fs.access(previewIndex);
console.log(`OpenGame smoke passed: ${result.latestPreview.url}`);
console.log(`Workspace: ${result.workspace.dirs.base}`);
