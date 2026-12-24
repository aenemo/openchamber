import React from 'react';
import { useDndContext, type CollisionDetection } from '@dnd-kit/core';
import { useDroppableMeasurementRefresh } from '@/hooks/useDroppableMeasurementRefresh';
import { useFreshDroppableCollisionResolver, type FreshDroppableCollisionResolver } from '@/hooks/useFreshDroppableCollisionResolver';

type DroppableMeasurementRefreshProps = {
  revision: string | null;
  collisionDetection: CollisionDetection;
  resolverRef: React.MutableRefObject<FreshDroppableCollisionResolver | null>;
};

export const DroppableMeasurementRefresh: React.FC<DroppableMeasurementRefreshProps> = ({
  revision,
  collisionDetection,
  resolverRef,
}) => {
  const { active, measureDroppableContainers } = useDndContext();
  const measure = React.useCallback(() => measureDroppableContainers([]), [measureDroppableContainers]);
  useDroppableMeasurementRefresh(revision, Boolean(active), measure);
  useFreshDroppableCollisionResolver(collisionDetection, resolverRef);
  return null;
};
