import type { UiIconName } from './icons/UiIcon';

/** Verb → icon fallback so every menu row gets an aligned, sensible icon from the shared set (explicit `icon`/`symbol` always wins). */
const RULES: readonly (readonly [RegExp, UiIconName])[] = [
  [/^(copy|duplicate|clone)\b/i, 'copy'],
  [/^cut\b/i, 'cut'],
  [/^paste\b/i, 'paste'],
  [/^(delete|remove|discard|clear|exclude|uninstall)\b/i, 'trash'],
  [/^(rename|edit|modify)\b/i, 'pencil'],
  [/^(new|add|create|insert|install)\b/i, 'plus'],
  [/^(open|browse|go to folder)\b/i, 'folder-open'],
  [/^(refresh|reload|restore|re-?check|rescan|retry|sync|update|rebuild|restart)\b/i, 'refresh'],
  [/^(run|start|resume|continue|execute|apply)\b/i, 'run'],
  [/^(stop|abort|cancel|terminate|detach|kill)\b/i, 'stop'],
  [/^(build|compile|publish|pack)\b/i, 'build'],
  [/^(find|search|filter)\b/i, 'search'],
  [/^(settings|options|preferences|properties|configure|edit configurations)\b/i, 'settings'],
  [/^(show|view|reveal|preview|inspect|toggle (preview|panel))\b/i, 'eye'],
  [/^(locate|select in|scroll to|go to|navigate|jump)\b/i, 'locate'],
  [/^collapse\b/i, 'collapse-all'],
  [/^expand\b/i, 'expand-all'],
  [/^(undo|revert|roll ?back|reset|undelete)\b/i, 'undo'],
  [/^(debug|attach|breakpoint)/i, 'bug'],
  [/^(commit|stage|unstage)\b/i, 'commit'],
  [/^(checkout|branch|switch)\b/i, 'branch'],
  [/^merge\b/i, 'git-merge'],
  [/^(history|recent|log|blame|annotate)\b/i, 'history'],
  [/^(pull|download|fetch|save|export)\b/i, 'download'],
  [/^(push|upload|import)\b/i, 'upload'],
  [/^(terminal|console|command)\b/i, 'terminal'],
  [/^(test|tests)\b/i, 'flask'],
  [/^tag\b/i, 'tag'],
  [/^(nuget|package|dependenc)/i, 'package'],
  [/^(close|dismiss|hide)\b/i, 'close'],
  [/^(about|info|help|details)\b/i, 'info'],
  [/^(link|copy (path|reference|url|uri))\b/i, 'link'],
  [/^(bookmark|favorite|pin|star)\b/i, 'star'],
  [/^(archive|zip|compress)\b/i, 'archive'],
  [/^(format|reformat|clean ?up|organi[sz]e|optimi[sz]e)\b/i, 'structure'],
];

export function guessIcon(label: string): UiIconName | undefined {
  const l = label.replace(/&(?=[^\s&])/g, '');
  for (const [re, icon] of RULES) if (re.test(l)) return icon;
  return undefined;
}
