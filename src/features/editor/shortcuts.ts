import type { MessageKey } from '@/i18n';

/**
 * Single source for the Shortcuts dialog. `Mod` is Ctrl on Windows/Linux and ⌘ on macOS;
 * the dialog renders tokens per platform. Keep in sync with extensions/keys.ts and the
 * TipTap defaults listed here.
 */
export interface ShortcutDef {
  keys: readonly string[];
  label: MessageKey;
}

export interface ShortcutGroup {
  title: MessageKey;
  items: readonly ShortcutDef[];
}

export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  {
    title: 'sc.group.app',
    items: [
      { keys: ['Mod', 'K'], label: 'sc.palette' },
      { keys: ['Mod', '\\'], label: 'sc.sidebar' },
      { keys: ['Mod', '/'], label: 'sc.shortcuts' },
      { keys: ['Mod', 'Shift', 'F'], label: 'sc.focus' },
    ],
  },
  {
    title: 'sc.group.workflow',
    items: [
      { keys: ['Mod', 'T'], label: 'sc.tabs.new' },
      { keys: ['Alt', 'N'], label: 'sc.tabs.altNew' },
      { keys: ['Mod', 'W'], label: 'sc.tabs.close' },
      { keys: ['Alt', 'W'], label: 'sc.tabs.altClose' },
      { keys: ['Ctrl', 'Tab'], label: 'sc.tabs.next' },
      { keys: ['Alt', ']'], label: 'sc.tabs.altNext' },
      { keys: ['Alt', '['], label: 'sc.tabs.altPrev' },
      { keys: ['Alt', '←'], label: 'sc.nav.back' },
      { keys: ['Alt', '→'], label: 'sc.nav.forward' },
      { keys: ['Mod', '['], label: 'sc.nav.back' },
      { keys: ['Mod', ']'], label: 'sc.nav.forward' },
      { keys: ['Mod', 'Shift', '\\'], label: 'sc.split.toggle' },
      { keys: ['F6'], label: 'sc.split.focus' },
      { keys: ['Mod', 'Shift', 'O'], label: 'sc.switcher' },
      { keys: ['Mod', 'Shift', 'N'], label: 'sc.capture' },
      { keys: ['Alt', 'Shift', 'N'], label: 'sc.capture' },
      { keys: ['Alt', 'Shift', 'T'], label: 'sc.writing.typewriter' },
      { keys: ['Alt', 'Shift', 'D'], label: 'sc.writing.dim' },
      { keys: ['Alt', 'Shift', 'G'], label: 'sc.writing.goal' },
    ],
  },
  {
    title: 'ed.sc.group.format',
    items: [
      { keys: ['Mod', 'B'], label: 'ed.mark.bold' },
      { keys: ['Mod', 'I'], label: 'ed.mark.italic' },
      { keys: ['Mod', 'U'], label: 'ed.mark.underline' },
      { keys: ['Mod', 'Shift', 'S'], label: 'ed.mark.strike' },
      { keys: ['Mod', 'E'], label: 'ed.mark.code' },
      { keys: ['Mod', 'Shift', 'H'], label: 'ed.mark.highlight' },
      { keys: ['Mod', 'Shift', 'L'], label: 'ed.sc.link' },
      { keys: ['Shift', 'Space'], label: 'ed.sc.zwnj' },
      { keys: ['Shift', 'Enter'], label: 'ed.sc.softBreak' },
      { keys: ['Mod', 'Z'], label: 'ed.sc.undo' },
      { keys: ['Mod', 'Shift', 'Z'], label: 'ed.sc.redo' },
    ],
  },
  {
    title: 'ed.sc.group.blocks',
    items: [
      { keys: ['Alt', '↑'], label: 'ed.sc.moveBlock' },
      { keys: ['Alt', '↓'], label: 'ed.sc.moveBlock' },
      { keys: ['Mod', 'D'], label: 'ed.sc.duplicate' },
      { keys: ['Mod', '.'], label: 'ed.sc.blockMenu' },
      { keys: ['Mod', 'Shift', '/'], label: 'ed.sc.bubble' },
      { keys: ['Mod', 'Enter'], label: 'ed.sc.toggleOpen' },
      { keys: ['Tab'], label: 'ed.sc.indent' },
      { keys: ['Esc'], label: 'ed.sc.escape' },
    ],
  },
  {
    title: 'ed.sc.group.insert',
    items: [
      { keys: ['/'], label: 'ed.sc.slash' },
      { keys: ['@'], label: 'ed.sc.mention' },
      { keys: ['[['], label: 'ed.sc.mention' },
      { keys: ['Mod', '/'], label: 'ed.sc.shortcuts' },
      { keys: ['?'], label: 'ed.sc.shortcuts' },
    ],
  },
  {
    title: 'ed.sc.group.markdown',
    items: [
      { keys: ['#', 'Space'], label: 'ed.block.heading1' },
      { keys: ['##', 'Space'], label: 'ed.block.heading2' },
      { keys: ['###', 'Space'], label: 'ed.block.heading3' },
      { keys: ['-', 'Space'], label: 'ed.block.bulletList' },
      { keys: ['1.', 'Space'], label: 'ed.block.orderedList' },
      { keys: ['[]', 'Space'], label: 'ed.block.taskList' },
      { keys: ['>', 'Space'], label: 'ed.block.blockquote' },
      { keys: ['```'], label: 'ed.block.codeBlock' },
      { keys: ['---'], label: 'ed.block.divider' },
      { keys: ['**text**'], label: 'ed.mark.bold' },
      { keys: ['*text*'], label: 'ed.mark.italic' },
      { keys: ['~~text~~'], label: 'ed.mark.strike' },
      { keys: ['`text`'], label: 'ed.mark.code' },
    ],
  },
];
