import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {
  boxFromElement,
  canDragElement,
  createPlacementEdit,
  upsertPlacementEdit,
} from '../src/frontend/preview-editor.js';
import { EDITABLE_ELEMENT_TYPES } from '../src/shared/contracts.js';

const spineElement = {
  id: 'hero_spine_001',
  type: EDITABLE_ELEMENT_TYPES.spine,
  coordinateSpace: 'viewport-css-px',
  sourceHint: 'source/index.html',
  transform: { x: 20, y: 30, width: 90, height: 120, scaleX: 1, scaleY: 1, rotation: 0 },
  constraints: { draggable: true },
};

test('frontend workspace includes session picker, conversation, and preview regions', async () => {
  const html = await fs.readFile(new URL('../src/frontend/index.html', import.meta.url), 'utf8');

  assert.match(html, /id="session-select"/);
  assert.match(html, /id="messages"/);
  assert.match(html, /id="preview-host"/);
  assert.match(html, /id="pause"/);
  assert.match(html, /id="resume"/);
});

test('frontend styles keep canvas as the larger desktop region', async () => {
  const css = await fs.readFile(new URL('../src/frontend/styles.css', import.meta.url), 'utf8');

  assert.match(css, /grid-template-columns:\s*minmax\(300px,\s*34vw\)\s*minmax\(520px,\s*1fr\)/);
  assert.match(css, /\.debug-overlay\.active/);
  assert.match(css, /\.editable-box/);
});

test('frontend groups runtime output behind stage toggles', async () => {
  const app = await fs.readFile(new URL('../src/frontend/app.js', import.meta.url), 'utf8');
  const css = await fs.readFile(new URL('../src/frontend/styles.css', import.meta.url), 'utf8');

  assert.match(app, /'create-design': '开始生成设计'/);
  assert.match(app, /'plan-assets': '正在规划资产'/);
  assert.match(app, /'generate-code': '正在生成代码'/);
  assert.match(app, /'build-preview': '正在构建预览'/);
  assert.match(app, /DETAIL_SUMMARY = '查看模型输出 \/ OpenGame 日志'/);
  assert.match(app, /document\.createElement\('details'\)/);
  assert.match(app, /runtimeEvent\.type === 'runtime\.progress'/);
  assert.match(app, /appendRuntimeDetail\(payload/);
  assert.match(app, /runtimeEvent\.type === 'stage\.failed' \|\| runtimeEvent\.type === 'runtime\.error'/);
  assert.match(css, /\.stage-details/);
  assert.match(css, /\.runtime-stage\.failed/);
});

test('preview editor only allows dragging while paused', () => {
  assert.equal(canDragElement({ paused: false, element: spineElement }), false);
  assert.equal(canDragElement({ paused: true, element: spineElement }), true);
  assert.equal(canDragElement({ paused: true, element: { ...spineElement, constraints: { draggable: false } } }), false);
});

test('preview editor creates placement edits from drag output', () => {
  const edit = createPlacementEdit({
    element: spineElement,
    from: { x: 20, y: 30 },
    to: { x: 44, y: 55 },
    viewport: { width: 800, height: 600 },
  });

  assert.equal(edit.elementId, 'hero_spine_001');
  assert.equal(edit.elementType, EDITABLE_ELEMENT_TYPES.spine);
  assert.equal(edit.from.x, 20);
  assert.equal(edit.to.y, 55);
  assert.deepEqual(boxFromElement(spineElement), { left: 20, top: 30, width: 90, height: 120 });
});

test('preview editor keeps one pending edit per element', () => {
  const first = createPlacementEdit({
    element: spineElement,
    from: { x: 20, y: 30 },
    to: { x: 44, y: 55 },
    viewport: { width: 800, height: 600 },
  });
  const second = createPlacementEdit({
    element: spineElement,
    from: { x: 44, y: 55 },
    to: { x: 60, y: 70 },
    viewport: { width: 800, height: 600 },
  });

  const edits = upsertPlacementEdit(upsertPlacementEdit([], first), second);

  assert.equal(edits.length, 1);
  assert.equal(edits[0].to.x, 60);
});
