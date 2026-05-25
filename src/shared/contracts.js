export const DEFAULT_OPENGAME_RUNTIME_PATH = 'C:\\Code\\personal\\OpenGame-main';

export const RUNTIME_MODES = Object.freeze({
  opengame: 'opengame',
  mock: 'mock',
});

export const STAGES = Object.freeze({
  createDesign: 'create-design',
  planAssets: 'plan-assets',
  generateCode: 'generate-code',
  buildPreview: 'build-preview',
  repairBuild: 'repair-build',
  applyPlacementEdits: 'apply-placement-edits',
});

export const SESSION_STATUS = Object.freeze({
  idle: 'idle',
  running: 'running',
  paused: 'paused',
  applying: 'applying',
  ready: 'ready',
  failed: 'failed',
  ended: 'ended',
});

export const EVENT_TYPES = Object.freeze({
  sessionCreated: 'session.created',
  userMessage: 'message.user',
  agentMessage: 'message.agent',
  runtimeProgress: 'runtime.progress',
  fileChanged: 'runtime.file-changed',
  stageStarted: 'stage.started',
  stageCompleted: 'stage.completed',
  stageFailed: 'stage.failed',
  previewUpdated: 'preview.updated',
  editableElementsUpdated: 'editable-elements.updated',
  runtimeError: 'runtime.error',
  sessionStatus: 'session.status',
  sessionEnded: 'session.ended',
});

export const EDITABLE_ELEMENT_TYPES = Object.freeze({
  ui: 'ui',
  sprite: 'sprite',
  spine: 'spine',
  other: 'other',
});

export const ARTIFACT_FILES = Object.freeze({
  design: 'game-design.md',
  assets: 'asset-manifest.json',
  editableElements: 'editable-elements.json',
  buildReport: 'build-report.json',
});

export const WORKSPACE_DIRS = Object.freeze({
  source: 'source',
  artifacts: 'artifacts',
  preview: 'preview',
  logs: 'logs',
  tmp: 'tmp',
});

export function createSessionId(now = new Date()) {
  const stamp = now.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const random = Math.random().toString(36).slice(2, 8);
  return `session-${stamp}-${random}`;
}

export function createRuntimeEvent(type, payload = {}, now = new Date()) {
  if (!Object.values(EVENT_TYPES).includes(type)) {
    throw new Error(`Unknown runtime event type: ${type}`);
  }
  return {
    id: `${now.getTime()}-${Math.random().toString(36).slice(2, 10)}`,
    type,
    timestamp: now.toISOString(),
    payload,
  };
}

export function validateTransform(transform, label = 'transform') {
  if (!transform || typeof transform !== 'object') {
    throw new Error(`${label} must be an object`);
  }
  for (const key of ['x', 'y']) {
    if (typeof transform[key] !== 'number' || Number.isNaN(transform[key])) {
      throw new Error(`${label}.${key} must be a number`);
    }
  }
  for (const key of ['scaleX', 'scaleY', 'rotation', 'width', 'height']) {
    if (transform[key] !== undefined && (typeof transform[key] !== 'number' || Number.isNaN(transform[key]))) {
      throw new Error(`${label}.${key} must be a number when provided`);
    }
  }
}

export function validateEditableElement(element) {
  if (!element || typeof element !== 'object') {
    throw new Error('editable element must be an object');
  }
  if (!element.id || typeof element.id !== 'string') {
    throw new Error('editable element id is required');
  }
  if (!Object.values(EDITABLE_ELEMENT_TYPES).includes(element.type)) {
    throw new Error(`editable element ${element.id} has unsupported type`);
  }
  if (!element.coordinateSpace || typeof element.coordinateSpace !== 'string') {
    throw new Error(`editable element ${element.id} needs a coordinateSpace`);
  }
  validateTransform(element.transform, `editable element ${element.id}.transform`);
}

export function validatePlacementEdit(edit) {
  if (!edit || typeof edit !== 'object') {
    throw new Error('placement edit must be an object');
  }
  if (!edit.elementId || typeof edit.elementId !== 'string') {
    throw new Error('placement edit elementId is required');
  }
  if (!Object.values(EDITABLE_ELEMENT_TYPES).includes(edit.elementType)) {
    throw new Error(`placement edit ${edit.elementId} has unsupported elementType`);
  }
  if (!edit.coordinateSpace || typeof edit.coordinateSpace !== 'string') {
    throw new Error(`placement edit ${edit.elementId} needs a coordinateSpace`);
  }
  validateTransform(edit.from, `placement edit ${edit.elementId}.from`);
  validateTransform(edit.to, `placement edit ${edit.elementId}.to`);
}

export function createPreviewArtifact({ sessionId, version, url, editableElements = [] }) {
  if (!sessionId || !version || !url) {
    throw new Error('preview artifact requires sessionId, version, and url');
  }
  editableElements.forEach(validateEditableElement);
  return {
    sessionId,
    version,
    url,
    editableElements,
  };
}
