export function canDragElement({ paused, element }) {
  return Boolean(paused && element?.constraints?.draggable !== false);
}

export function boxFromElement(element) {
  const { transform } = element;
  return {
    left: transform.x,
    top: transform.y,
    width: transform.width ?? 80,
    height: transform.height ?? 80,
  };
}

export function createPlacementEdit({ element, from, to, viewport }) {
  return {
    elementId: element.id,
    elementType: element.type,
    coordinateSpace: element.coordinateSpace,
    sourceHint: element.sourceHint,
    viewport,
    from: {
      ...element.transform,
      x: from.x,
      y: from.y,
    },
    to: {
      ...element.transform,
      x: to.x,
      y: to.y,
    },
  };
}

export function upsertPlacementEdit(edits, nextEdit) {
  const filtered = edits.filter((edit) => edit.elementId !== nextEdit.elementId);
  return [...filtered, nextEdit];
}
