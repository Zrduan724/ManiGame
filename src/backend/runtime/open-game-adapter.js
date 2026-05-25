import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { EVENT_TYPES, RUNTIME_MODES, STAGES } from '../../shared/contracts.js';
import { validateOpenGameRuntime } from '../config.js';
import { readJsonFile, writeJsonFile, writeTextFile, readRuntimeArtifacts } from '../artifacts.js';
import { OpenGameRunner } from './open-game-runner.js';

const IGNORED_DIRS = new Set(['node_modules', '.git', '.manigame', 'logs', 'tmp']);
const PREVIEW_CANDIDATES = [
  ['preview', 'index.html'],
  ['source', 'index.html'],
  ['source', 'dist', 'index.html'],
  ['source', 'build', 'index.html'],
  ['source', 'public', 'index.html'],
];
const MANIGAME_COMPATIBILITY_CONTRACT = [
  'ManiGame compatibility contract:',
  '- Treat editable metadata as a platform requirement, not part of the user request.',
  '- Generated playable games must expose stable editable metadata for UI components, sprites, and dynamic assets such as Spine characters.',
  '- Prefer data-manigame-editable and data-manigame-type attributes for DOM-backed objects.',
  '- For canvas/WebGL/engine-backed objects, expose window.__MANIGAME_DEBUG__.getEditableElements().',
  '- Each editable element must include a stable id, element type, bounds or transform, coordinate space, source hint, layer when available, and draggable constraints.',
  '- Keep this metadata in sync when code, layout, assets, or placement edits change.',
  '- Do not start local HTTP servers, browser sessions, watchers, or background commands; finish after writing the requested files.',
];

export class OpenGameAdapter {
  constructor({ runtimePath, runtimeMode = RUNTIME_MODES.opengame, eventBus, previewBasePath, runner = null }) {
    this.runtimePath = runtimePath;
    this.runtimeMode = runtimeMode;
    this.eventBus = eventBus;
    this.previewBasePath = previewBasePath;
    this.runtimeInfo = validateOpenGameRuntime(runtimePath);
    this.runner = runner ?? new OpenGameRunner({ runtimePath, eventBus });
  }

  describe() {
    return { ...this.runtimeInfo, runtimeMode: this.runtimeMode };
  }

  assertReady() {
    if (!Object.values(RUNTIME_MODES).includes(this.runtimeMode)) {
      throw new Error(`Unsupported runtime mode: ${this.runtimeMode}`);
    }
    if (!this.runtimeInfo.ok) {
      throw new Error(this.runtimeInfo.reason);
    }
    if (this.runtimeMode === RUNTIME_MODES.opengame && !this.runtimeInfo.entrypoints.sdk) {
      throw new Error('OpenGame SDK entry point is required for production runtime mode');
    }
  }

  async runStage({ stage, session, input = {} }) {
    this.assertReady();
    if (!Object.values(STAGES).includes(stage)) {
      throw new Error(`Unknown stage: ${stage}`);
    }

    this.eventBus.emit(EVENT_TYPES.stageStarted, { sessionId: session.id, stage });
    const handlers =
      this.runtimeMode === RUNTIME_MODES.mock
        ? this.#mockHandlers(session, input)
        : this.#opengameHandlers(session, input);

    try {
      const result = await handlers[stage]();
      this.eventBus.emit(EVENT_TYPES.stageCompleted, { sessionId: session.id, stage, result });
      return result;
    } catch (error) {
      this.eventBus.emit(EVENT_TYPES.stageFailed, { sessionId: session.id, stage, error: error.message });
      throw error;
    }
  }

  #opengameHandlers(session, input) {
    return {
      [STAGES.createDesign]: () => this.#runOpenGameStage(session, STAGES.createDesign, this.#createDesignPrompt(session)),
      [STAGES.planAssets]: () => this.#runOpenGameStage(session, STAGES.planAssets, this.#planAssetsPrompt(session)),
      [STAGES.generateCode]: () => this.#runOpenGameStage(session, STAGES.generateCode, this.#generateCodePrompt(session), { requireSourceChange: true }),
      [STAGES.buildPreview]: () => this.#buildRealPreview(session),
      [STAGES.repairBuild]: () => this.#runOpenGameStage(session, STAGES.repairBuild, this.#repairBuildPrompt(session), { requireOutput: false }),
      [STAGES.applyPlacementEdits]: () => this.#applyRealPlacementEdits(session, input),
    };
  }

  #mockHandlers(session, input) {
    return {
      [STAGES.createDesign]: () => this.#mockCreateDesign(session),
      [STAGES.planAssets]: () => this.#mockPlanAssets(session),
      [STAGES.generateCode]: () => this.#mockGenerateCode(session),
      [STAGES.buildPreview]: () => this.#mockBuildPreview(session),
      [STAGES.repairBuild]: () => this.#mockRepairBuild(session),
      [STAGES.applyPlacementEdits]: () => this.#mockApplyPlacementEdits(session, input),
    };
  }

  async #runOpenGameStage(session, stage, prompt, options = {}) {
    const beforeSource = await snapshotDirectory(session.workspace.dirs.source);
    const beforeWorkspace = await snapshotDirectory(session.workspace.dirs.base);
    const invocation = await this.runner.run({
      session,
      stage,
      prompt,
      cwd: session.workspace.dirs.source,
      extraEnv: { OPENGAME_ENABLE_GAME_SKILLS: '1' },
    });
    const afterSource = await snapshotDirectory(session.workspace.dirs.source);
    const afterWorkspace = await snapshotDirectory(session.workspace.dirs.base);
    const sourceChanged = !sameSnapshot(beforeSource, afterSource);
    const workspaceChanged = !sameSnapshot(beforeWorkspace, afterWorkspace);

    if (options.requireSourceChange && !sourceChanged) {
      throw new Error(`OpenGame did not modify generated source during ${stage}`);
    }
    if (options.requireOutput !== false && !workspaceChanged && invocation.messages.length === 0) {
      throw new Error(`OpenGame produced no real output during ${stage}`);
    }

    await this.#ensureRealArtifacts(session, stage, invocation);
    await emitFileChanges(this.eventBus, session.id, stage, beforeWorkspace, afterWorkspace);
    return { runtime: 'opengame', invocationId: invocation.invocationId, logFile: invocation.logFile, sourceChanged, workspaceChanged };
  }

  async #buildRealPreview(session) {
    const existingEntrypoint = await findPreviewEntrypoint(session.workspace);
    if (existingEntrypoint) {
      await validateHtmlEntrypoint(existingEntrypoint);
      await copyPreviewEntrypoint(session.workspace, existingEntrypoint);
      await this.#ensureRealArtifacts(
        session,
        STAGES.buildPreview,
        { invocationId: 'local-preview-detection', logFile: null, messages: [] },
        existingEntrypoint,
      );
      return readRuntimeArtifacts(session.workspace, this.previewBasePath);
    }

    const invocation = await this.runner.run({
      session,
      stage: STAGES.buildPreview,
      prompt: this.#buildPreviewPrompt(session),
      cwd: session.workspace.dirs.source,
      extraEnv: { OPENGAME_ENABLE_GAME_SKILLS: '1' },
    });
    const entrypoint = await findPreviewEntrypoint(session.workspace);
    if (!entrypoint) {
      throw new Error('OpenGame did not produce an HTML preview entrypoint');
    }
    await validateHtmlEntrypoint(entrypoint);
    await copyPreviewEntrypoint(session.workspace, entrypoint);
    await this.#ensureRealArtifacts(session, STAGES.buildPreview, invocation, entrypoint);
    return readRuntimeArtifacts(session.workspace, this.previewBasePath);
  }

  async #applyRealPlacementEdits(session, input) {
    const edits = input.placementEdits ?? [];
    const beforeSource = await snapshotDirectory(session.workspace.dirs.source);
    const invocation = await this.runner.run({
      session,
      stage: STAGES.applyPlacementEdits,
      prompt: this.#placementEditsPrompt(session, edits),
      cwd: session.workspace.dirs.source,
      extraEnv: { OPENGAME_ENABLE_GAME_SKILLS: '1' },
    });
    const afterSource = await snapshotDirectory(session.workspace.dirs.source);
    if (edits.length > 0 && sameSnapshot(beforeSource, afterSource)) {
      throw new Error('OpenGame did not modify source or configuration for placement edits');
    }
    const entrypoint = await findPreviewEntrypoint(session.workspace);
    if (!entrypoint) {
      throw new Error('Placement edit update did not leave a playable HTML preview');
    }
    await copyPreviewEntrypoint(session.workspace, entrypoint);
    await this.#ensureRealArtifacts(session, STAGES.applyPlacementEdits, invocation, entrypoint, { placementEdits: edits.length });
    return readRuntimeArtifacts(session.workspace, this.previewBasePath);
  }

  async #ensureRealArtifacts(session, stage, invocation, entrypoint = null, extra = {}) {
    if (!(await exists(session.workspace.artifacts.design))) {
      const transcript = extractAssistantText(invocation.messages);
      await writeTextFile(
        session.workspace.artifacts.design,
        ['# Game Design', '', transcript || `OpenGame completed ${stage} for prompt: ${session.prompt || 'Create a game.'}`, ''].join('\n'),
      );
    }
    if (!(await exists(session.workspace.artifacts.assets))) {
      await writeJsonFile(session.workspace.artifacts.assets, {
        version: 'v1',
        source: 'opengame-file-scan',
        assets: await scanAssets(session.workspace.dirs.source),
      });
    }
    if (!(await exists(session.workspace.artifacts.editableElements))) {
      await writeJsonFile(session.workspace.artifacts.editableElements, {
        version: 'v1',
        source: 'opengame-extraction',
        elements: await extractEditableElements(session.workspace.dirs.source),
      });
    }
    await writeJsonFile(session.workspace.artifacts.buildReport, {
      version: `v${Date.now()}`,
      ok: true,
      runtime: 'opengame',
      mock: false,
      stage,
      invocationId: invocation.invocationId,
      logFile: invocation.logFile,
      entrypoint: entrypoint ? path.relative(session.workspace.dirs.base, entrypoint) : null,
      ...extra,
    });
  }

  #createDesignPrompt(session) {
    return [
      'You are OpenGame running inside ManiGame. Use the Game Skill workflow.',
      `User request: ${session.prompt || 'Create a 2D HTML game.'}`,
      ...MANIGAME_COMPATIBILITY_CONTRACT,
      `Write the game design artifact to: ${session.workspace.artifacts.design}`,
      'The design must describe gameplay, screen layout, editable runtime objects, and preview expectations.',
    ].join('\n');
  }

  #planAssetsPrompt(session) {
    return [
      'Use the existing game design and OpenGame game/art asset skills to plan assets.',
      ...MANIGAME_COMPATIBILITY_CONTRACT,
      `Design path: ${session.workspace.artifacts.design}`,
      `Write JSON asset manifest to: ${session.workspace.artifacts.assets}`,
      'Include UI components, sprites, Spine/dynamic character instances, generated file paths, and status fields.',
    ].join('\n');
  }

  #generateCodePrompt(session) {
    return [
      'Generate the real playable HTML game project for ManiGame. Do not create a placeholder demo.',
      `Original user request: ${session.prompt || 'Create a game.'}`,
      ...MANIGAME_COMPATIBILITY_CONTRACT,
      `Source workspace cwd: ${session.workspace.dirs.source}`,
      `Design artifact: ${session.workspace.artifacts.design}`,
      `Asset manifest: ${session.workspace.artifacts.assets}`,
      'Create or update source files in the cwd. The preview must ultimately have an index.html entrypoint.',
    ].join('\n');
  }

  #buildPreviewPrompt(session) {
    return [
      'Prepare the generated game for static HTML preview in ManiGame.',
      ...MANIGAME_COMPATIBILITY_CONTRACT,
      `Source workspace cwd: ${session.workspace.dirs.source}`,
      `Preview directory: ${session.workspace.dirs.preview}`,
      `Editable elements JSON: ${session.workspace.artifacts.editableElements}`,
      `Build report JSON: ${session.workspace.artifacts.buildReport}`,
      'Build if needed, then ensure a playable index.html exists in either the preview directory or a standard build output.',
    ].join('\n');
  }

  #repairBuildPrompt(session) {
    return [
      'Repair the generated game build or preview using the current source and build report.',
      `Source workspace cwd: ${session.workspace.dirs.source}`,
      `Build report JSON: ${session.workspace.artifacts.buildReport}`,
      'Modify source files as needed and leave the project playable.',
    ].join('\n');
  }

  #placementEditsPrompt(session, edits) {
    return [
      'Apply these visual debug placement edits to the existing generated game project.',
      'Modify the real source/configuration, not just a log file. Preserve gameplay behavior.',
      ...MANIGAME_COMPATIBILITY_CONTRACT,
      `Source workspace cwd: ${session.workspace.dirs.source}`,
      `Editable elements JSON: ${session.workspace.artifacts.editableElements}`,
      `Placement edits JSON:\n${JSON.stringify(edits, null, 2)}`,
      'After editing, update source/config so the preview uses the new coordinates on reload.',
    ].join('\n');
  }

  async #mockCreateDesign(session) {
    const prompt = session.prompt || 'Create a 2D HTML game.';
    const body = [
      '# Game Design',
      '',
      `Source prompt: ${prompt}`,
      '',
      '## Runtime Strategy',
      '',
      'Generated by the ManiGame mock runtime. Enable MANIGAME_RUNTIME_MODE=opengame for real OpenGame output.',
      '',
    ].join('\n');
    await writeTextFile(session.workspace.artifacts.design, body);
    return { artifact: 'game-design.md', mock: true };
  }

  async #mockPlanAssets(session) {
    const manifest = {
      version: 'v1',
      mock: true,
      assets: [],
      notes: ['No generated assets in mock mode.'],
    };
    await writeJsonFile(session.workspace.artifacts.assets, manifest);
    return { artifact: 'asset-manifest.json', count: 0, mock: true };
  }

  async #mockGenerateCode(session) {
    const sourceIndex = path.join(session.workspace.dirs.source, 'index.html');
    const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>ManiGame Mock Preview</title>
    <style>
      html, body { margin: 0; height: 100%; background: #151821; color: white; font-family: system-ui, sans-serif; }
      #game { position: relative; width: 100vw; height: 100vh; overflow: hidden; background: linear-gradient(#232b3c, #10131a); }
      [data-manigame-editable] { position: absolute; cursor: grab; user-select: none; }
      #hero { left: 45%; top: 30%; width: 96px; height: 120px; border-radius: 48px 48px 32px 32px; background: #f6c85f; display: grid; place-items: center; color: #1a1a1a; font-weight: 700; }
      #bottom-ui { left: 5%; bottom: 5%; width: 90%; height: 28%; border: 1px solid rgba(255,255,255,.25); background: rgba(20,24,33,.86); display: grid; place-items: center; }
    </style>
  </head>
  <body>
    <main id="game">
      <div id="hero" data-manigame-editable="hero_spine_001" data-manigame-type="spine">Hero</div>
      <section id="bottom-ui" data-manigame-editable="bottom_ui_panel" data-manigame-type="ui">Idle Game Controls</section>
    </main>
  </body>
</html>
`;
    await writeTextFile(sourceIndex, html);
    return { artifact: 'source/index.html', mock: true };
  }

  async #mockBuildPreview(session) {
    await fs.cp(session.workspace.dirs.source, session.workspace.dirs.preview, { recursive: true });
    await writeJsonFile(session.workspace.artifacts.editableElements, {
      version: 'v1',
      mock: true,
      elements: [
        {
          id: 'hero_spine_001',
          type: 'spine',
          coordinateSpace: 'viewport-css-px',
          sourceHint: 'source/index.html',
          layer: 10,
          transform: { x: 432, y: 240, width: 96, height: 120, scaleX: 1, scaleY: 1, rotation: 0 },
          constraints: { draggable: true, axis: 'xy' },
        },
        {
          id: 'bottom_ui_panel',
          type: 'ui',
          coordinateSpace: 'viewport-css-px',
          sourceHint: 'source/index.html',
          layer: 20,
          transform: { x: 48, y: 536, width: 864, height: 168, scaleX: 1, scaleY: 1, rotation: 0 },
          constraints: { draggable: true, axis: 'xy' },
        },
      ],
    });
    await writeJsonFile(session.workspace.artifacts.buildReport, {
      version: `v${Date.now()}`,
      ok: true,
      runtime: 'mock',
      mock: true,
      notes: ['Preview built from mock source directory.'],
    });
    return readRuntimeArtifacts(session.workspace, this.previewBasePath);
  }

  async #mockRepairBuild(session) {
    await writeJsonFile(session.workspace.artifacts.buildReport, {
      version: `v${Date.now()}`,
      ok: true,
      runtime: 'mock',
      mock: true,
      repair: 'No repair needed in mock mode.',
    });
    return { artifact: 'build-report.json', mock: true };
  }

  async #mockApplyPlacementEdits(session, input) {
    const edits = input.placementEdits ?? [];
    const editLog = path.join(session.workspace.dirs.logs, 'placement-edits.json');
    await writeJsonFile(editLog, { appliedAt: new Date().toISOString(), edits, mock: true });
    await writeJsonFile(session.workspace.artifacts.buildReport, {
      version: `v${Date.now()}`,
      ok: true,
      runtime: 'mock',
      mock: true,
      placementEdits: edits.length,
      notes: ['Placement edits captured in mock mode only.'],
    });
    return readRuntimeArtifacts(session.workspace, this.previewBasePath);
  }
}

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function snapshotDirectory(dir) {
  const files = new Map();
  if (!(await exists(dir))) return files;
  await collectFiles(dir, dir, files);
  return files;
}

async function collectFiles(root, current, files) {
  const entries = await fs.readdir(current, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory() && IGNORED_DIRS.has(entry.name)) continue;
    const absolute = path.join(current, entry.name);
    if (entry.isDirectory()) {
      await collectFiles(root, absolute, files);
      continue;
    }
    if (!entry.isFile()) continue;
    const buffer = await fs.readFile(absolute);
    files.set(path.relative(root, absolute), crypto.createHash('sha1').update(buffer).digest('hex'));
  }
}

function sameSnapshot(left, right) {
  if (left.size !== right.size) return false;
  for (const [file, hash] of left) {
    if (right.get(file) !== hash) return false;
  }
  return true;
}

async function emitFileChanges(eventBus, sessionId, stage, before, after) {
  for (const [file, hash] of after) {
    if (before.get(file) !== hash) {
      eventBus.emit(EVENT_TYPES.fileChanged, { sessionId, stage, path: file });
    }
  }
}

async function findPreviewEntrypoint(workspace) {
  for (const parts of PREVIEW_CANDIDATES) {
    const candidate = path.join(workspace.dirs.base, ...parts);
    if (await exists(candidate)) return candidate;
  }
  return findFirstIndexHtml(workspace.dirs.source);
}

async function findFirstIndexHtml(dir) {
  if (!(await exists(dir))) return null;
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory() && IGNORED_DIRS.has(entry.name)) continue;
    const absolute = path.join(dir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === 'index.html') return absolute;
    if (entry.isDirectory()) {
      const found = await findFirstIndexHtml(absolute);
      if (found) return found;
    }
  }
  return null;
}

async function copyPreviewEntrypoint(workspace, entrypoint) {
  const sourceRoot = path.dirname(entrypoint);
  if (path.resolve(sourceRoot) !== path.resolve(workspace.dirs.preview)) {
    await fs.rm(workspace.dirs.preview, { recursive: true, force: true });
    await fs.mkdir(workspace.dirs.preview, { recursive: true });
    await fs.cp(sourceRoot, workspace.dirs.preview, { recursive: true });
  }
}

async function validateHtmlEntrypoint(entrypoint) {
  const html = await fs.readFile(entrypoint, 'utf8');
  const root = path.dirname(entrypoint);
  const missing = [];
  const refs = [
    ...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi),
    ...html.matchAll(/<link[^>]+href=["']([^"']+)["']/gi),
  ].map((match) => match[1]);
  for (const ref of refs) {
    if (/^(https?:)?\/\//i.test(ref) || ref.startsWith('data:') || ref.startsWith('#')) continue;
    const cleanRef = ref.split(/[?#]/)[0];
    if (!cleanRef) continue;
    const refPath = path.resolve(root, cleanRef);
    if (!(await exists(refPath))) missing.push(ref);
  }
  if (missing.length > 0) {
    throw new Error(`Generated preview is missing referenced files: ${missing.join(', ')}`);
  }
}

function extractAssistantText(messages) {
  return messages
    .filter((message) => message.type === 'assistant')
    .flatMap((message) => message.message?.content ?? [])
    .filter((block) => block.type === 'text' && block.text)
    .map((block) => block.text)
    .join('\n\n');
}

async function scanAssets(sourceDir) {
  const assets = [];
  await scanAssetDir(sourceDir, sourceDir, assets);
  return assets;
}

async function scanAssetDir(root, current, assets) {
  if (!(await exists(current))) return;
  const entries = await fs.readdir(current, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory() && IGNORED_DIRS.has(entry.name)) continue;
    const absolute = path.join(current, entry.name);
    if (entry.isDirectory()) {
      await scanAssetDir(root, absolute, assets);
      continue;
    }
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.json', '.atlas', '.skel', '.mp3', '.wav', '.ogg'].includes(ext)) {
      assets.push({ path: path.relative(root, absolute), type: ext.slice(1) });
    }
  }
}

async function extractEditableElements(sourceDir) {
  const index = await findFirstIndexHtml(sourceDir);
  if (!index) return [];
  const html = await fs.readFile(index, 'utf8');
  const elements = [];
  const tagRe = /<[^>]*data-manigame-editable=["'][^"']+["'][^>]*>/gi;
  for (const tagMatch of html.matchAll(tagRe)) {
    const tag = tagMatch[0];
    const rawId = tag.match(/data-manigame-editable=["']([^"']+)["']/i)?.[1];
    const elementId = tag.match(/\sid=["']([^"']+)["']/i)?.[1];
    const id = rawId && rawId !== 'true' ? rawId : elementId;
    if (!id) continue;
    const rawType = tag.match(/data-manigame-type=["']([^"']+)["']/i)?.[1] ?? inferEditableType(id);
    const type = normalizeEditableType(rawType);
    elements.push({
      id,
      type,
      coordinateSpace: 'viewport-css-px',
      sourceHint: path.relative(sourceDir, index),
      transform: { x: 0, y: 0, width: 1, height: 1, scaleX: 1, scaleY: 1, rotation: 0 },
    });
  }
  return elements;
}

function normalizeEditableType(rawType) {
  if (['ui', 'sprite', 'spine', 'other'].includes(rawType)) return rawType;
  return inferEditableType(rawType ?? '');
}

function inferEditableType(id) {
  const normalized = id.toLowerCase();
  if (normalized.includes('hero') || normalized.includes('enemy') || normalized.includes('character')) return 'sprite';
  if (
    normalized.includes('button') ||
    normalized.includes('ui') ||
    normalized.includes('label') ||
    normalized.includes('panel') ||
    normalized.includes('score') ||
    normalized.includes('text')
  ) {
    return 'ui';
  }
  return 'other';
}
