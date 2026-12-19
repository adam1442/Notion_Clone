/**
 * Planner for the helper “Enable WPF binding error output”. Pure text → edits, so it can be previewed and self-checked.
 * WPF writes binding traces to the debugger by default; a ConsoleTraceListener sends them to stdout, which the Run console reads.
 */
export interface TextEdit {
  start: number;
  end: number;
  text: string;
}

export interface EnablePlan {
  already: boolean;
  edits: TextEdit[];
  /** Human-readable summary lines for the preview. */
  summary: string[];
  /** The inserted block (for the preview). */
  block: string;
}

export const GUARD_BODY = [
  'PresentationTraceSources.Refresh();',
  'PresentationTraceSources.DataBindingSource.Listeners.Add(new ConsoleTraceListener());',
  'PresentationTraceSources.DataBindingSource.Switch.Level = SourceLevels.Warning | SourceLevels.Error;',
] as const;

const CLASS_RE = /\bclass\s+App\b[^{;]*\{/;
const ON_STARTUP_RE = /\boverride\s+void\s+OnStartup\s*\(\s*StartupEventArgs\s+\w+\s*\)\s*\{/;

export const isEnabled = (text: string): boolean => /\bDataBindingSource\b/.test(text);

const indentOfLineAt = (text: string, offset: number): string => {
  const ls = text.lastIndexOf('\n', offset - 1) + 1;
  return /^[ \t]*/.exec(text.slice(ls))?.[0] ?? '';
};

/** Returns null when no `App` class is found. */
export function planEnableBindingOutput(text: string): EnablePlan | null {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const cls = CLASS_RE.exec(text);
  if (!cls) return null;
  if (isEnabled(text)) return { already: true, edits: [], summary: ['Binding error output is already enabled in this file.'], block: '' };

  const unit = text.includes('\n\t') && !text.includes('\n  ') ? '\t' : '    ';
  const edits: TextEdit[] = [];
  const summary: string[] = [];
  const bodyOpen = cls.index + cls[0].length;
  const classIndent = indentOfLineAt(text, cls.index);
  const member = classIndent + unit;
  const startup = ON_STARTUP_RE.exec(text);

  let block: string;
  if (startup) {
    const inner = indentOfLineAt(text, startup.index) + unit;
    block = [`#if DEBUG`, ...GUARD_BODY.map((l) => inner + l), `#endif`].map((l, i) => (i === 0 || i === GUARD_BODY.length + 1 ? inner + l : l)).join(eol);
    edits.push({ start: startup.index + startup[0].length, end: startup.index + startup[0].length, text: eol + block });
    summary.push('Insert a guarded (#if DEBUG) block at the start of the existing OnStartup override.');
  } else {
    const inner = member + unit;
    const lines = [
      `${member}protected override void OnStartup(StartupEventArgs e)`,
      `${member}{`,
      `${inner}#if DEBUG`,
      ...GUARD_BODY.map((l) => inner + l),
      `${inner}#endif`,
      `${inner}base.OnStartup(e);`,
      `${member}}`,
    ];
    block = lines.join(eol);
    edits.push({ start: bodyOpen, end: bodyOpen, text: eol + block + eol });
    summary.push('Add an OnStartup override with a guarded (#if DEBUG) block, then base.OnStartup(e).');
  }

  const needUsing = (ns: string): boolean => !new RegExp(`^\\s*(?:global\\s+)?using\\s+${ns.replace(/\./g, '\\.')}\\s*;`, 'm').test(text);
  const wanted = ['System.Diagnostics', ...(startup ? [] : ['System.Windows'])].filter(needUsing);
  if (wanted.length) {
    const usingRe = /^[ \t]*(?:global\s+)?using\s+[\w.]+\s*;[ \t]*\r?$/gm;
    let last: RegExpExecArray | null = null;
    for (let m = usingRe.exec(text); m; m = usingRe.exec(text)) last = m;
    const add = wanted.map((n) => `using ${n};`).join(eol);
    if (last) {
      const at = last.index + last[0].replace(/\r$/, '').length;
      edits.push({ start: at, end: at, text: eol + add });
    } else {
      edits.push({ start: 0, end: 0, text: add + eol + eol });
    }
    summary.push(`Add ${wanted.map((n) => `using ${n};`).join(' ')}`);
  }
  edits.sort((a, b) => a.start - b.start);
  return { already: false, edits, summary, block };
}

/** Applies non-overlapping edits to text (used by the self-checks and by file-based application). */
export function applyEdits(text: string, edits: readonly TextEdit[]): string {
  let out = text;
  for (const e of [...edits].sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}

export function runEnableOutputChecks(): { passed: number; failed: string[] } {
  const failed: string[] = [];
  let passed = 0;
  const ok = (n: string, c: boolean): void => void (c ? passed++ : failed.push(n));
  const plain = ['using System.Windows;', '', 'namespace Demo', '{', '    public partial class App : Application', '    {', '    }', '}', ''].join('\n');
  const p1 = planEnableBindingOutput(plain);
  const t1 = p1 ? applyEdits(plain, p1.edits) : '';
  ok('creates OnStartup', t1.includes('protected override void OnStartup(StartupEventArgs e)'));
  ok('guarded by #if DEBUG', /#if DEBUG[\s\S]*ConsoleTraceListener[\s\S]*#endif/.test(t1));
  ok('adds System.Diagnostics using', t1.includes('using System.Diagnostics;'));
  ok('does not duplicate System.Windows', t1.split('using System.Windows;').length === 2);
  ok('calls base', t1.includes('base.OnStartup(e);'));
  ok('level flags', t1.includes('SourceLevels.Warning | SourceLevels.Error'));
  const p2 = planEnableBindingOutput(t1);
  ok('idempotent', !!p2 && p2.already && p2.edits.length === 0);
  const withStartup = plain.replace('    {\n    }', '    {\n        protected override void OnStartup(StartupEventArgs e)\n        {\n            base.OnStartup(e);\n        }\n    }');
  const p3 = planEnableBindingOutput(withStartup);
  const t3 = p3 ? applyEdits(withStartup, p3.edits) : '';
  ok('existing OnStartup is reused', t3.split('OnStartup(StartupEventArgs').length === 2 && t3.indexOf('PresentationTraceSources.Refresh') < t3.indexOf('base.OnStartup'));
  const crlf = plain.replace(/\n/g, '\r\n');
  const p4 = planEnableBindingOutput(crlf);
  ok('CRLF kept', !!p4 && !/[^\r]\n/.test(applyEdits(crlf, p4.edits)));
  ok('no App class', planEnableBindingOutput('class Foo {}') === null);
  return { passed, failed };
}
