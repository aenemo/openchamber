import { MachineIcon } from '@/components/icon/MachineIcon';
import React from 'react';
import { Icon } from '@/components/icon/Icon';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { getIntlLocale, useI18n } from '@/lib/i18n';
import type { SessionSidebarActivityKey } from './sessionSidebarRowModel';
import { ACTIVITY_TITLE_KEY, isBuiltinActivityKey } from './sessionSidebarActivityLabels';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { TooltipLabelWithShortcut } from '@/components/ui/action-toolbar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatShortcutForDisplay, getEffectiveShortcutCombo } from '@/lib/shortcuts';
import { sessionEvents } from '@/lib/sessionEvents';
import { useUIStore } from '@/stores/useUIStore';
import { ProjectCaptionMenuItemContent } from './projects/projectCaptionMenuItems';
import { useProjectCaptionMenuItems } from './projects/projectCaptionMenuItemsModel';
import { formatTimelineDate, type TimelineDay } from './timelineDates';
import { MachineStatusMark } from './works/MachineStatus';

const ADD_BUTTON_CLASS_NAME = 'absolute inset-e-0.5 top-1/2 z-10 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50';

const stopPropagation = (event: React.SyntheticEvent) => { event.stopPropagation(); };

const AddProjectButton: React.FC<{ allowFolderCreate?: boolean }> = ({ allowFolderCreate = false }) => {
  const { t } = useI18n();
  const shortcutOverrides = useUIStore((state) => state.shortcutOverrides);
  const onNewFolder = React.useCallback(() => { sessionEvents.requestDirectoryDialog({ mode: 'group-folder' }); }, []);
  const menuItems = useProjectCaptionMenuItems({
    onAddProject: () => sessionEvents.requestDirectoryDialog(),
    onNewFolder: allowFolderCreate ? onNewFolder : undefined,
  });
  const label = t('sessions.sidebar.header.actions.addProject');
  return <>
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              onPointerDown={stopPropagation}
              onMouseDown={stopPropagation}
              onClick={stopPropagation}
              className={ADD_BUTTON_CLASS_NAME}
              aria-label={label}
            >
              <Icon name="add" className="h-4 w-4" />
            </button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="top">
          <TooltipLabelWithShortcut label={label} shortcut={formatShortcutForDisplay(getEffectiveShortcutCombo('add_project', shortcutOverrides), '')} />
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" side="bottom" className="min-w-[200px]">
        {menuItems.map((item) => (
          <React.Fragment key={item.key}>
            {item.separatorBefore ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem onClick={item.onSelect}>
              <ProjectCaptionMenuItemContent item={item} />
            </DropdownMenuItem>
          </React.Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  </>;
};

const PreviewMark: React.FC = () => {
  const { t } = useI18n();
  return <span className="ms-1 rounded-full bg-interactive-selection px-1.5 typography-micro text-interactive-selection-foreground">
    {t('sessions.sidebar.sections.previewMark')}
  </span>;
};


export const SessionSidebarActivityHeader: React.FC<{
  activityKey: SessionSidebarActivityKey;
  label?: string;
  preview?: boolean;
  loading?: boolean;
  collapsed: boolean;
  alwaysShowActions: boolean;
  statusIndicator?: React.ReactNode;
  onToggle: () => void;
  onNewChat: () => void;
}> = ({ activityKey, label, preview = false, loading = false, collapsed, alwaysShowActions, statusIndicator = null, onToggle, onNewChat }) => {
  const { t } = useI18n();
  const chats = activityKey === 'chats';
  const timeline = activityKey === 'timeline';
  const pagesAction = activityKey === 'pages'
    ? t(collapsed ? 'sessions.sidebar.pages.expand' : 'sessions.sidebar.pages.collapse')
    : undefined;
  const toggle = (
    <button
      type="button"
      onClick={onToggle}
      data-row-drag=""
      className={cn('group flex w-full items-center gap-1 py-1 ps-4 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50', chats || timeline ? 'pe-10' : 'pe-3.5')}
      aria-expanded={!collapsed}
      aria-label={pagesAction}
    >
      <span className="min-w-0 truncate typography-ui-label font-medium text-muted-foreground" dir="auto">
        {label ?? (isBuiltinActivityKey(activityKey) ? t(ACTIVITY_TITLE_KEY[activityKey]) : '')}
      </span>
      {preview ? <PreviewMark /> : null}
      <Icon
        name={collapsed ? 'arrow-right-s' : 'arrow-down-s'}
        className={cn(
          'h-3.5 w-3.5 text-muted-foreground',
          collapsed || alwaysShowActions ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
        )}
      />
      {statusIndicator ? <span className="ms-0.5 inline-flex shrink-0 items-center">{statusIndicator}</span> : null}
      {loading ? <Spinner className="size-3 text-muted-foreground" aria-label={t('sessions.sidebar.group.empty.loadingSessions')} /> : null}
    </button>
  );
  return <div className="relative group/chats -ms-2.5 -me-2">
    {pagesAction ? <Tooltip>
      <TooltipTrigger asChild>{toggle}</TooltipTrigger>
      <TooltipContent side="top">{pagesAction}</TooltipContent>
    </Tooltip> : toggle}
    {chats ? <button
      type="button"
      onClick={(event) => { event.stopPropagation(); onNewChat(); }}
      className={cn('absolute inset-e-0.5 top-1/2 z-10 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50', alwaysShowActions ? 'opacity-100' : 'opacity-0 pointer-events-none group-hover/chats:opacity-100 group-hover/chats:pointer-events-auto group-has-[:focus-visible]/chats:opacity-100 group-has-[:focus-visible]/chats:pointer-events-auto')}
      aria-label={t('sessions.sidebar.header.actions.newSession')}
    >
      <Icon name="add" className="h-4 w-4" />
    </button> : null}
    {timeline ? <AddProjectButton /> : null}
  </div>;
};

export const SessionSidebarCaption: React.FC<{
  label?: string;
  preview?: boolean;
  collapsed: boolean;
  alwaysShowActions: boolean;
  addsProjects: boolean;
  statusIndicator?: React.ReactNode;
  onToggle: () => void;
  sortLabel?: string | null;
}> = ({ label, preview = false, collapsed, alwaysShowActions, addsProjects, statusIndicator = null, onToggle, sortLabel }) => {
  const { t } = useI18n();
  return <div className="relative -ms-2.5 -me-2">
    <button
      type="button"
      onClick={onToggle}
      data-row-drag=""
      className={cn('group flex w-full items-center gap-1 py-1 ps-4 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50', addsProjects ? 'pe-10' : 'pe-3.5')}
      aria-expanded={!collapsed}
    >
      <span className="min-w-0 truncate typography-ui-label font-medium text-muted-foreground" dir="auto">
        {label ?? t('sessions.sidebar.activity.projectsTitle')}
      </span>
      {preview ? <PreviewMark /> : null}
      <Icon
        name={collapsed ? 'arrow-right-s' : 'arrow-down-s'}
        className={cn(
          'h-3.5 w-3.5 shrink-0 text-muted-foreground',
          collapsed || alwaysShowActions ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
        )}
      />
      {statusIndicator ? <span className="ms-0.5 inline-flex shrink-0 items-center">{statusIndicator}</span> : null}
      {sortLabel ? <span className="min-w-0 truncate typography-micro text-muted-foreground">{sortLabel}</span> : null}
    </button>
    {addsProjects ? <AddProjectButton allowFolderCreate /> : null}
  </div>;
};

export const SessionSidebarComputerHeading: React.FC<{
  nodeId: string | null;
  label: string | undefined;
  collapsed: boolean;
  alwaysShowActions: boolean;
  statusIndicator?: React.ReactNode;
  onToggle: () => void;
}> = ({ nodeId, label, collapsed, alwaysShowActions, statusIndicator = null, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    className="group -ms-2.5 -me-2 flex w-[calc(100%+1.125rem)] items-center gap-1.5 py-1 ps-4 pe-3.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
    aria-expanded={!collapsed}
  >
    <MachineIcon nodeId={nodeId} className="size-4 shrink-0 text-muted-foreground" />
    <span className="min-w-0 truncate typography-ui-label font-semibold text-foreground" dir="auto">{label}</span>
    {nodeId ? <MachineStatusMark nodeId={nodeId} /> : null}
    <Icon
      name={collapsed ? 'arrow-right-s' : 'arrow-down-s'}
      className={cn(
        'h-3.5 w-3.5 shrink-0 text-muted-foreground',
        collapsed || alwaysShowActions ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
      )}
    />
    {statusIndicator ? <span className="inline-flex shrink-0 items-center">{statusIndicator}</span> : null}
  </button>
);

export const SessionSidebarDateHeading: React.FC<{
  day: TimelineDay | null;
  inset: string | number;
  className?: string;
}> = ({ day, inset, className }) => {
  const { t, locale } = useI18n();
  let label: string;
  if (day === null) label = t('sessions.sidebar.timeline.noSessionsYet');
  else if (day.relation === 'today') label = t('common.date.today');
  else if (day.relation === 'yesterday') label = t('common.date.yesterday');
  else label = formatTimelineDate(day, getIntlLocale(locale));
  return <div className={cn('truncate pe-2 typography-micro font-medium text-muted-foreground', className)} style={{ paddingInlineStart: inset }}>
    {label}
  </div>;
};
