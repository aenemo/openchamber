import type { Active, DragEndEvent } from '@dnd-kit/core';
import { arrayMove } from '@dnd-kit/sortable';

import type { FreshDroppableCollisionResolver } from '@/hooks/useFreshDroppableCollisionResolver';
import { useSessionDisplayStore } from '@/stores/useSessionDisplayStore';
import { useSessionFoldersStore } from '@/stores/useSessionFoldersStore';
import type { ProjectSortOrder } from '@/stores/useSessionDisplayStore';
import type { SessionSidebarRowModel } from '../sessionSidebarRowModel';
import type { ProjectSection } from './sessionProjectRender';
import { resolveProjectDropAction } from './projectDropAction';
import { saveSidebarSections } from '../sections/sectionActions';
import { applySessionFolderDrop, resolveCurrentSessionFolderDropSource, resolveCurrentSessionFolderDropTarget } from '../folders/sessionFolderDrop';

export const PROJECTS_SORT_GROUP = 'projects';

type SidebarDragData = {
  type?: 'session' | 'project' | 'section';
  sessionId?: string;
  rowKey?: string;
  sortGroup?: string;
  sectionId?: string;
};

// SAFETY: every drag payload in the sidebar comes from its own rows:
// DraggableSessionRow, SortableProjectItem and SortableSidebarSection.
export const readDragData = (active: Active): SidebarDragData => (active.data.current ?? {}) as SidebarDragData;

type ScrollerDropModel = {
  rowModel: SessionSidebarRowModel;
  sectionsForRender: readonly ProjectSection[];
  state: { editingId: string | null };
};

type ScrollerDropContext = {
  active: Active;
  over: DragEndEvent['over'];
  activeData: SidebarDragData;
  resolveFreshCollision?: FreshDroppableCollisionResolver | null;
  endBlockDrag: (active: Active, top: number | undefined) => void;
  model: ScrollerDropModel;
  hasSessionSearchQuery: boolean;
  projectSortOrder: ProjectSortOrder;
  reorderProjects: (from: number, to: number) => void;
  addSessionToFolder: ReturnType<typeof useSessionFoldersStore.getState>['addSessionToFolder'];
  moveProjectWithConfirm: (projectId: string, folderId: string | null) => void;
  projectFolderIdById: ReadonlyMap<string, string | null>;
};

export const resolveSessionProjectScrollerDrop = (event: DragEndEvent, context: ScrollerDropContext): void => {
  const { active, activeData } = context;
  let over = context.over;
  if (activeData.type === 'project' || activeData.type === 'section') {
    const collisionRect = active.rect.current.translated ?? active.rect.current.initial;
    if (collisionRect && context.resolveFreshCollision) over = context.resolveFreshCollision(active, collisionRect);
  }
  const moved = over !== null && over.id !== active.id;
  context.endBlockDrag(active, moved ? active.rect.current.translated?.top : active.rect.current.initial?.top);
  if (!over) return;
  // SAFETY: folder payloads are created by the sidebar's droppable folder rows.
  const overData = over.data.current as { type?: string; folderId?: string; scopeKey?: string; sectionId?: string } | undefined;
  const { model, activeData: data } = context;
  if (data.type === 'session' && data.sessionId && overData?.type === 'folder' && overData.folderId && overData.scopeKey) {
    const source = resolveCurrentSessionFolderDropSource(model.rowModel.rows, String(active.id), data.sessionId);
    if (!source) return;
    const dropTarget = resolveCurrentSessionFolderDropTarget(model.rowModel.folderDropTargets, String(over.id), overData.scopeKey, overData.folderId);
    const authority = model.rowModel.folderAuthorityByOwner.get(source.ownerKey);
    const store = useSessionFoldersStore.getState();
    applySessionFolderDrop({
      sessionId: source.sessionId,
      sessionOwnerKey: source.ownerKey,
      target: dropTarget,
      authority,
      filedScopeKeys: Object.keys(store.foldersMap).filter((scopeKey) => store.foldersMap[scopeKey]?.some((folder) => folder.sessionIds.includes(source.sessionId))),
      removeSessionFromFolder: store.removeSessionFromFolder,
      addSessionToFolder: context.addSessionToFolder,
    });
    return;
  }
  if (data.type === 'project' && overData?.type === 'project-folder' && overData.folderId) {
    const activeId = String(active.id);
    if (!context.hasSessionSearchQuery && model.state.editingId === null) {
      context.moveProjectWithConfirm(activeId, overData.folderId);
    }
    return;
  }
  if (context.hasSessionSearchQuery || model.state.editingId !== null || active.id === over.id) return;
  if (data.type === 'section' && data.sectionId && overData?.sectionId) {
    const sections = useSessionDisplayStore.getState().sections;
    const from = sections.findIndex((entry) => entry.id === data.sectionId);
    const to = sections.findIndex((entry) => entry.id === overData.sectionId);
    if (from >= 0 && to >= 0) saveSidebarSections(arrayMove(sections, from, to));
    return;
  }
  if (data.type !== 'project') return;
  const activeId = String(active.id);
  const overId = String(over.id);
  if (data.sortGroup && data.sortGroup !== PROJECTS_SORT_GROUP) {
    const groupId = data.sortGroup.slice('section:'.length);
    const sections = useSessionDisplayStore.getState().sections;
    saveSidebarSections(sections.map((entry) => {
      if (entry.kind !== 'custom' || entry.id !== groupId) return entry;
      const ids = entry.filter.projectIds;
      const from = ids.indexOf(activeId);
      const to = ids.indexOf(overId);
      return from >= 0 && to >= 0 ? { ...entry, filter: { ...entry.filter, projectIds: arrayMove([...ids], from, to) } } : entry;
    }));
    return;
  }
  const projectIds = model.sectionsForRender.map((section) => section.project.id);
  const action = resolveProjectDropAction({
    activeId,
    overId,
    projectIds,
    folderIdByProjectId: context.projectFolderIdById,
    folderRowsPresent: model.rowModel.rows.some((row) => row.kind === 'project-folder-header'),
    sortOrder: context.projectSortOrder,
  });
  if (action?.kind === 'move-to-folder') {
    context.moveProjectWithConfirm(activeId, action.folderId);
    return;
  }
  if (action?.kind === 'reorder') context.reorderProjects(action.from, action.to);
};
