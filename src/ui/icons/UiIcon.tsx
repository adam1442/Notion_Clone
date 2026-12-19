import {
  ArrowLeft, ArrowRight, Bell, Bug, Check, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, CircleAlert,
  CircleCheck, CircleX, Copy, Crosshair, Database, Ellipsis, EllipsisVertical, Eye, Folder, FolderOpen, GitBranch,
  GitCommitHorizontal, GitPullRequest, Hammer, Info, ListTree, Menu, Minus, Moon, Package, Pencil, Play, Plus, Search,
  Settings, Square, SquareTerminal, Sun, Trash2, TriangleAlert, X, FlaskConical, ListChecks, Palette,
  RefreshCw, Columns2, Scissors, ClipboardPaste, ChevronUp, Wrench, Code, Link, Undo2, GitMerge, Tag, Download, Upload, History, ArrowUp, ArrowDown, Archive, Star,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { memo } from 'react';

/** Generic UI glyphs (lucide, ISC). File/project/type icons live in the hand-drawn sprite (FileIcon). */
const ICONS = {
  back: ArrowLeft, forward: ArrowRight, bell: Bell, bug: Bug, check: Check, 'chevron-down': ChevronDown,
  'chevron-right': ChevronRight, 'collapse-all': ChevronsDownUp, 'expand-all': ChevronsUpDown, problems: CircleAlert,
  success: CircleCheck, error: CircleX, copy: Copy, locate: Crosshair, database: Database, 'more-h': Ellipsis,
  'more-v': EllipsisVertical, eye: Eye, folder: Folder, 'folder-open': FolderOpen, branch: GitBranch,
  commit: GitCommitHorizontal, 'pull-request': GitPullRequest, build: Hammer, info: Info, structure: ListTree,
  menu: Menu, minus: Minus, moon: Moon, package: Package, pencil: Pencil, run: Play, plus: Plus, search: Search,
  settings: Settings, stop: Square, terminal: SquareTerminal, sun: Sun, trash: Trash2, warning: TriangleAlert,
  close: X, maximize: Square, restore: Copy,
  columns: Columns2, refresh: RefreshCw, undo: Undo2, 'git-merge': GitMerge, tag: Tag, download: Download, upload: Upload, history: History,
  'arrow-up': ArrowUp, 'arrow-down': ArrowDown, archive: Archive, star: Star, flask: FlaskConical, todo: ListChecks, palette: Palette,
  cut: Scissors, paste: ClipboardPaste, 'chevron-up': ChevronUp, wrench: Wrench, code: Code, link: Link,
} as const satisfies Record<string, LucideIcon>;

export type UiIconName = keyof typeof ICONS;

export interface UiIconProps {
  name: UiIconName;
  size?: number;
  strokeWidth?: number;
  className?: string;
  /** Fill the glyph (used by the Run/Stop buttons). */
  filled?: boolean;
}

export const UiIcon = memo(function UiIcon({ name, size = 16, strokeWidth = 1.5, className, filled }: UiIconProps) {
  const Icon = ICONS[name];
  return <Icon size={size} strokeWidth={strokeWidth} absoluteStrokeWidth className={className} aria-hidden fill={filled ? 'currentColor' : 'none'} />;
});
