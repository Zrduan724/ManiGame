import { boxFromElement, canDragElement, createPlacementEdit, upsertPlacementEdit } from './preview-editor.js';

const state = {
  sessionId: null,
  sessions: [],
  preview: null,
  paused: false,
  placementEdits: [],
  messagesBySession: new Map(),
  runtimeGroupsBySession: new Map(),
};

const STAGE_LABELS = Object.freeze({
  'create-design': '开始生成设计',
  'plan-assets': '正在规划资产',
  'generate-code': '正在生成代码',
  'build-preview': '正在构建预览',
  'repair-build': '正在修复预览',
  'apply-placement-edits': '正在应用画布调整',
});

const DETAIL_SUMMARY = '查看模型输出 / OpenGame 日志';

const messages = document.querySelector('#messages');
const promptForm = document.querySelector('#prompt-form');
const promptInput = document.querySelector('#prompt');
const previewHost = document.querySelector('#preview-host');
const pauseButton = document.querySelector('#pause');
const resumeButton = document.querySelector('#resume');
const runtimeStatus = document.querySelector('#runtime-status');
const sessionStatus = document.querySelector('#session-status');
const sessionSelect = document.querySelector('#session-select');

async function request(path, options = {}) {
  const response = await fetch(path, {
    headers: { 'content-type': 'application/json' },
    ...options,
  });
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return response.json();
}

function appendMessage(role, content) {
  messages.append(createMessageNode(role, content));
  messages.scrollTop = messages.scrollHeight;
}

function createMessageNode(role, content) {
  const node = document.createElement('div');
  node.className = `message ${role}`;
  node.textContent = `${role}: ${content}`;
  return node;
}

function stageLabel(stage) {
  return STAGE_LABELS[stage] ?? stage ?? '运行中';
}

function getRuntimeGroups(sessionId) {
  if (!state.runtimeGroupsBySession.has(sessionId)) {
    state.runtimeGroupsBySession.set(sessionId, []);
  }
  return state.runtimeGroupsBySession.get(sessionId);
}

function findRuntimeGroup(sessionId, stage) {
  return getRuntimeGroups(sessionId).find((group) => group.stage === stage);
}

function ensureRuntimeGroup({ sessionId = state.sessionId, stage = 'runtime', invocationId }) {
  if (!sessionId) return null;
  const groups = getRuntimeGroups(sessionId);
  let group = findRuntimeGroup(sessionId, stage);
  if (!group) {
    group = {
      sessionId,
      stage,
      invocationId,
      label: stageLabel(stage),
      status: 'running',
      visibleNote: '',
      details: [],
    };
    groups.push(group);
  }
  if (invocationId && !group.invocationId) group.invocationId = invocationId;
  return group;
}

function appendRuntimeDetail(payload, label, value) {
  const group = ensureRuntimeGroup(payload ?? {});
  if (!group) return;
  const text = formatRuntimeValue(value);
  if (text) group.details.push(`[${label}] ${text}`);
  renderMessages();
}

function updateRuntimeGroup(payload, update) {
  const group = ensureRuntimeGroup(payload ?? {});
  if (!group) return;
  Object.assign(group, update);
  renderMessages();
}

function formatRuntimeValue(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value.content === 'string') return value.content;
  if (typeof value.text === 'string') return value.text;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function createRuntimeGroupNode(group) {
  const node = document.createElement('div');
  node.className = `message runtime-stage ${group.status}`;

  const summary = document.createElement('div');
  summary.className = 'stage-summary';

  const dot = document.createElement('span');
  dot.className = 'stage-dot';
  dot.setAttribute('aria-hidden', 'true');

  const label = document.createElement('span');
  label.className = 'stage-label';
  label.textContent = group.status === 'failed' && group.visibleNote
    ? `失败原因：${group.visibleNote}`
    : group.label;

  const stateLabel = document.createElement('span');
  stateLabel.className = 'stage-state';
  stateLabel.textContent = group.status === 'done' ? '完成' : group.status === 'failed' ? '失败' : '进行中';

  summary.append(dot, label, stateLabel);
  node.append(summary);

  if (group.details.length > 0) {
    const details = document.createElement('details');
    details.className = 'stage-details';
    const detailsSummary = document.createElement('summary');
    detailsSummary.textContent = DETAIL_SUMMARY;
    const output = document.createElement('pre');
    output.textContent = group.details.join('\n');
    details.append(detailsSummary, output);
    node.append(details);
  }

  return node;
}

function renderMessages(session = null) {
  messages.replaceChildren();
  const entries = session?.messages ?? state.messagesBySession.get(state.sessionId) ?? [];
  for (const message of entries) {
    messages.append(createMessageNode(message.role ?? 'runtime', message.content ?? ''));
  }
  const runtimeGroups = state.runtimeGroupsBySession.get(state.sessionId) ?? [];
  for (const group of runtimeGroups) {
    messages.append(createRuntimeGroupNode(group));
  }
  messages.scrollTop = messages.scrollHeight;
}

function renderSessionOptions() {
  sessionSelect.replaceChildren(new Option('No active session', ''));
  for (const session of state.sessions) {
    const label = `${session.id} (${session.status})`;
    sessionSelect.append(new Option(label, session.id, false, session.id === state.sessionId));
  }
}

async function refreshSessions() {
  const { sessions } = await request('/api/sessions');
  state.sessions = sessions;
  renderSessionOptions();
}

async function selectSession(sessionId) {
  if (!sessionId) return;
  const { session } = await request(`/api/sessions/${sessionId}`);
  state.sessionId = session.id;
  state.paused = session.status === 'paused';
  state.preview = session.latestPreview;
  state.placementEdits = [];
  state.messagesBySession.set(session.id, session.messages ?? []);
  sessionStatus.textContent = `${session.id}: ${session.status}`;
  renderSessionOptions();
  renderMessages(session);
  if (session.latestPreview) {
    setPreview(session.latestPreview);
  } else {
    setEmptyPreview('Generated preview will appear here.');
  }
  pauseButton.disabled = !session.latestPreview || state.paused;
  resumeButton.disabled = !state.paused;
}

function setPreview(preview) {
  state.preview = preview;
  state.placementEdits = [];
  previewHost.replaceChildren();
  const iframe = document.createElement('iframe');
  iframe.src = preview.url;
  iframe.title = 'Generated game preview';
  previewHost.append(iframe);
  const overlay = document.createElement('div');
  overlay.className = `debug-overlay${state.paused ? ' active' : ''}`;
  previewHost.append(overlay);
  renderDebugOverlay();
  pauseButton.disabled = state.paused;
  resumeButton.disabled = !state.paused;
}

function setEmptyPreview(text) {
  previewHost.replaceChildren();
  const empty = document.createElement('div');
  empty.className = 'empty-state';
  empty.textContent = text;
  previewHost.append(empty);
  pauseButton.disabled = true;
  resumeButton.disabled = true;
}

function renderDebugOverlay() {
  const overlay = previewHost.querySelector('.debug-overlay');
  if (!overlay) return;
  overlay.className = `debug-overlay${state.paused ? ' active' : ''}`;
  overlay.replaceChildren();
  if (!state.paused || !state.preview?.editableElements) return;
  for (const element of state.preview.editableElements) {
    const box = boxFromElement(element);
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'editable-box';
    node.dataset.elementId = element.id;
    node.textContent = `${element.type}:${element.id}`;
    Object.assign(node.style, {
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
    });
    bindDrag(node, element);
    overlay.append(node);
  }
}

function bindDrag(node, element) {
  let drag = null;
  node.addEventListener('pointerdown', (event) => {
    if (!canDragElement({ paused: state.paused, element })) return;
    node.setPointerCapture(event.pointerId);
    const box = boxFromElement(element);
    drag = {
      pointerId: event.pointerId,
      startPointer: { x: event.clientX, y: event.clientY },
      from: { x: box.left, y: box.top },
    };
    node.classList.add('dragging');
  });
  node.addEventListener('pointermove', (event) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const x = drag.from.x + event.clientX - drag.startPointer.x;
    const y = drag.from.y + event.clientY - drag.startPointer.y;
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
  });
  node.addEventListener('pointerup', (event) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const to = {
      x: Number.parseFloat(node.style.left),
      y: Number.parseFloat(node.style.top),
    };
    const viewport = {
      width: previewHost.clientWidth,
      height: previewHost.clientHeight,
    };
    const edit = createPlacementEdit({ element, from: drag.from, to, viewport });
    state.placementEdits = upsertPlacementEdit(state.placementEdits, edit);
    drag = null;
    node.classList.remove('dragging');
  });
}

promptForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const prompt = promptInput.value.trim();
  if (!prompt) return;
  appendMessage('user', prompt);
  const { session } = await request('/api/sessions', {
    method: 'POST',
    body: JSON.stringify({ prompt }),
  });
  state.sessionId = session.id;
  await refreshSessions();
  await selectSession(session.id);
  sessionStatus.textContent = `Session ${session.id}`;
});

pauseButton.addEventListener('click', async () => {
  if (!state.sessionId) return;
  await request(`/api/sessions/${state.sessionId}/pause`, { method: 'POST' });
  state.paused = true;
  pauseButton.disabled = true;
  resumeButton.disabled = false;
  renderDebugOverlay();
});

resumeButton.addEventListener('click', async () => {
  if (!state.sessionId) return;
  sessionStatus.textContent = `${state.sessionId}: applying edits`;
  try {
    const { session } = await request(`/api/sessions/${state.sessionId}/resume`, {
      method: 'POST',
      body: JSON.stringify({ placementEdits: state.placementEdits }),
    });
    state.paused = false;
    pauseButton.disabled = false;
    resumeButton.disabled = true;
    if (session.latestPreview) setPreview(session.latestPreview);
  } catch (error) {
    sessionStatus.textContent = `${state.sessionId}: edit rejected`;
    state.paused = true;
    renderDebugOverlay();
    appendMessage('runtime', error.message);
  }
});

sessionSelect.addEventListener('change', () => {
  void selectSession(sessionSelect.value);
});

new EventSource('/api/events').addEventListener('message', (event) => {
  const runtimeEvent = JSON.parse(event.data);
  const { payload } = runtimeEvent;
  if (payload?.sessionId && !state.sessionId) state.sessionId = payload.sessionId;
  if (runtimeEvent.type === 'stage.started') {
    updateRuntimeGroup(payload, { status: 'running', visibleNote: '' });
  }
  if (runtimeEvent.type === 'runtime.progress') {
    appendRuntimeDetail(payload, payload.source ?? 'runtime', payload.message);
  }
  if (runtimeEvent.type === 'message.agent') {
    appendRuntimeDetail(payload, 'model', payload.message);
  }
  if (runtimeEvent.type === 'file.changed') {
    appendRuntimeDetail(payload, 'file', payload.path);
  }
  if (runtimeEvent.type === 'stage.completed') {
    updateRuntimeGroup(payload, { status: 'done' });
  }
  if (runtimeEvent.type === 'stage.failed' || runtimeEvent.type === 'runtime.error') {
    const reason = payload?.error?.message ?? payload?.message ?? '生成失败';
    updateRuntimeGroup(payload, { status: 'failed', visibleNote: reason });
  }
  if (runtimeEvent.type === 'preview.updated') {
    state.sessionId = runtimeEvent.payload.sessionId;
    setPreview(runtimeEvent.payload.preview);
    updateRuntimeGroup({ sessionId: runtimeEvent.payload.sessionId, stage: 'build-preview' }, { status: 'done' });
    void refreshSessions();
  }
  if (runtimeEvent.type === 'session.status') {
    sessionStatus.textContent = `${runtimeEvent.payload.sessionId}: ${runtimeEvent.payload.status}`;
  }
});

request('/api/runtime')
  .then((runtime) => {
    runtimeStatus.textContent = runtime.ok ? `OpenGame ${runtime.preferredEntrypoint}` : runtime.reason;
  })
  .catch((error) => {
    runtimeStatus.textContent = error.message;
  });

void refreshSessions();
