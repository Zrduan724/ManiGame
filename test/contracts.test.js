import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EDITABLE_ELEMENT_TYPES,
  EVENT_TYPES,
  createPreviewArtifact,
  createRuntimeEvent,
  validatePlacementEdit,
} from '../src/shared/contracts.js';

test('runtime events reject unknown event types', () => {
  assert.throws(() => createRuntimeEvent('nope'), /Unknown runtime event type/);
  assert.equal(createRuntimeEvent(EVENT_TYPES.stageStarted).type, EVENT_TYPES.stageStarted);
});

test('placement edits validate element type and transforms', () => {
  assert.doesNotThrow(() =>
    validatePlacementEdit({
      elementId: 'hero',
      elementType: EDITABLE_ELEMENT_TYPES.spine,
      coordinateSpace: 'viewport-css-px',
      from: { x: 1, y: 2 },
      to: { x: 3, y: 4, scaleX: 1, scaleY: 1, rotation: 0 },
    }),
  );
  assert.throws(
    () =>
      validatePlacementEdit({
        elementId: 'hero',
        elementType: 'unknown',
        coordinateSpace: 'viewport-css-px',
        from: { x: 1, y: 2 },
        to: { x: 3, y: 4 },
      }),
    /unsupported elementType/,
  );
});

test('preview artifacts require valid editable element metadata', () => {
  const artifact = createPreviewArtifact({
    sessionId: 's1',
    version: 'v1',
    url: '/previews/s1/index.html',
    editableElements: [
      {
        id: 'panel',
        type: EDITABLE_ELEMENT_TYPES.ui,
        coordinateSpace: 'viewport-css-px',
        transform: { x: 0, y: 0, width: 100, height: 60 },
      },
    ],
  });
  assert.equal(artifact.editableElements[0].id, 'panel');
});
