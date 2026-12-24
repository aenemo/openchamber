import { closestCenter, pointerWithin, rectIntersection, type Active, type ClientRect, type CollisionDetection, type DroppableContainer, type Over, type UniqueIdentifier } from '@dnd-kit/core';

export const sessionFolderCollision: CollisionDetection = (args) => {
  const active = args.active.data.current;
  if (active?.type !== 'session') {
    const sortGroup = active?.sortGroup;
    return closestCenter(sortGroup === undefined ? args : {
      ...args,
      droppableContainers: args.droppableContainers.filter((container) => container.data.current?.sortGroup === sortGroup),
    });
  }
  const folderArgs = {
    ...args,
    droppableContainers: args.droppableContainers.filter((container) => container.data.current?.type === 'folder'),
  };
  return args.pointerCoordinates ? pointerWithin(folderArgs) : rectIntersection(folderArgs);
};

export const freshDroppableCollision = ({
  active,
  collisionRect,
  collisionDetection,
  droppableContainers,
  measure,
}: {
  active: Active;
  collisionRect: ClientRect;
  collisionDetection: CollisionDetection;
  droppableContainers: readonly DroppableContainer[];
  measure: (node: HTMLElement) => ClientRect;
}): Over | null => {
  const droppableRects = new Map<UniqueIdentifier, ClientRect>();
  for (const container of droppableContainers) {
    const node = container.node.current;
    if (node) droppableRects.set(container.id, measure(node));
  }
  const [first] = collisionDetection({
    active,
    collisionRect,
    droppableContainers: [...droppableContainers],
    droppableRects,
    pointerCoordinates: null,
  });
  if (!first) return null;
  const container = droppableContainers.find((entry) => entry.id === first.id);
  const rect = droppableRects.get(first.id);
  if (!container || !rect) return null;
  return { id: container.id, data: container.data, rect, disabled: container.disabled };
};
