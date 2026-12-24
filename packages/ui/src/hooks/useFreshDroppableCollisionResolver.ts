import { useLayoutEffect, type MutableRefObject } from 'react';
import { useDndContext, type Active, type ClientRect, type CollisionDetection, type Over } from '@dnd-kit/core';
import { freshDroppableCollision } from '@/components/session/sidebar/folders/sessionFolderCollision';

export type FreshDroppableCollisionResolver = (active: Active, collisionRect: ClientRect) => Over | null;

export const useFreshDroppableCollisionResolver = (
  collisionDetection: CollisionDetection,
  resolverRef: MutableRefObject<FreshDroppableCollisionResolver | null>,
): void => {
  const { droppableContainers, measuringConfiguration } = useDndContext();
  const measure = measuringConfiguration.droppable.measure;
  useLayoutEffect(() => {
    resolverRef.current = (active, collisionRect) => freshDroppableCollision({
      active,
      collisionRect,
      collisionDetection,
      droppableContainers: droppableContainers.getEnabled(),
      measure,
    });
    return () => { resolverRef.current = null; };
  }, [collisionDetection, droppableContainers, measure, resolverRef]);
};
