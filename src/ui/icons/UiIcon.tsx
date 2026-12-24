import {
  Bell, ChevronDown, ChevronRight, CircleCheck, Crosshair, Database, Ellipsis, GitBranch,
  GitCommitHorizontal, GitPullRequest, Hammer, ListTree, Menu, Minus, Moon, Square, SquareTerminal, Sun,
  Columns2, Scissors, ChevronUp, Wrench, Code, Link, Undo2, GitMerge, Tag, History, Archive, Star, CircleAlert, Copy, Puzzle, Lock,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { memo } from 'react';
import { hasIcon, iconSymbolId } from './iconRegistry';

/**
 * Generic UI glyphs. Names that exist in the JetBrains icon set (`RIDER`) are drawn from it (theme-aware light / dark
 * variants, see `iconRegistry.ts`); the few without a JetBrains counterpart fall back to lucide line icons (ISC).
 */
const RIDER = {
  back: 'Common/Left', forward: 'Common/Right', bug: 'Common/Debug', check: 'Common/MenuItemCheck',
  'collapse-all': 'Common/CollapseAll', 'expand-all': 'Common/ExpandAll', error: 'Common/Error', copy: 'Common/Copy16x16',
  'more-v': 'Common/More', eye: 'Common/View', folder: 'ProjectModel/Folder', 'folder-open': 'Ide/FolderOpened',
  info: 'Common/Info', package: 'ProjectModel/NuGet', pencil: 'Common/Edit', run: 'custom/Run', plus: 'Common/Create',
  search: 'Common/FindWindow', settings: 'Common/Properties', stop: 'custom/Stop', trash: 'Common/Delete',
  warning: 'Common/Warning', close: 'Common/Close', refresh: 'Common/Refresh', undo: 'Common/Undo',
  'arrow-up': 'Common/Up', 'arrow-down': 'Common/Down', flask: 'UnitTesting/TestFixtureToolWindow',
  todo: 'TodoItems/ToDoItemsPage', palette: 'Common/Appearance', paste: 'Common/Paste16x16', download: 'Common/Inline',
  upload: 'Common/Export', filter: 'Common/Filter', save: 'Common/Save', pin: 'Common/Pin', hourglass: 'Common/Hourglass',
  // debugger
  'debug-resume': 'custom/Resume', 'debug-pause': 'custom/Pause', 'debug-stop': 'custom/Stop', 'debug-rerun': 'custom/Rerun',
  'debug-step-over': 'custom/StepOver', 'debug-step-into': 'custom/StepInto', 'debug-step-out': 'custom/StepOut',
  'debug-run-to-cursor': 'custom/RunToCursor', 'debug-evaluate': 'Databases/Expression', 'debug-breakpoint': 'custom/Breakpoint',
  'debug-breakpoints': 'custom/Breakpoints', 'debug-mute': 'custom/MuteBreakpoints', 'debug-detach': 'custom/Detach',
  'debug-threads': 'custom/Threads', 'debug-frames': 'Common/CompositeElement',
} as const satisfies Record<string, string>;

const LUCIDE = {
  bell: Bell, 'chevron-down': ChevronDown, 'chevron-right': ChevronRight, 'chevron-up': ChevronUp, problems: CircleAlert,
  success: CircleCheck, locate: Crosshair, database: Database, 'more-h': Ellipsis, branch: GitBranch, commit: GitCommitHorizontal,
  'pull-request': GitPullRequest, build: Hammer, structure: ListTree, menu: Menu, minus: Minus, moon: Moon, sun: Sun,
  terminal: SquareTerminal, maximize: Square, restore: Copy, columns: Columns2, 'git-merge': GitMerge, tag: Tag, history: History,
  archive: Archive, puzzle: Puzzle, lock: Lock, star: Star, cut: Scissors, wrench: Wrench, code: Code, link: Link,
} as const satisfies Record<string, LucideIcon>;

export type UiIconName = keyof typeof RIDER | keyof typeof LUCIDE;

export interface UiIconProps {
  name: UiIconName;
  size?: number;
  strokeWidth?: number;
  className?: string;
  /** Kept for API compatibility: JetBrains icons carry their own fill. */
  filled?: boolean;
}

export const UiIcon = memo(function UiIcon({ name, size = 16, strokeWidth = 1.5, className, filled }: UiIconProps) {
  const rider = (RIDER as Record<string, string>)[name];
  if (rider && hasIcon(rider)) {
    return (
      <svg className={`ki${className ? ` ${className}` : ''}`} width={size} height={size} viewBox="0 0 16 16" aria-hidden focusable="false">
        <use href={`#${iconSymbolId(rider)}`} />
      </svg>
    );
  }
  const Icon = (LUCIDE as Record<string, LucideIcon>)[name] ?? Undo2;
  return <Icon size={size} strokeWidth={strokeWidth} absoluteStrokeWidth className={className} aria-hidden fill={filled ? 'currentColor' : 'none'} />;
});
