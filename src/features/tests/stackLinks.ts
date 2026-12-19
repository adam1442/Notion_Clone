/** Maps stack-trace frames (`at Ns.Class.Method() in C:\path\File.cs:line 42`, localised word allowed) to file:line. Pure. */
export interface FrameLink {
  file: string;
  line: number;
  /** Offsets inside the line where the `file:line` text starts/ends (for clickable spans). */
  start: number;
  end: number;
}

const EXT = '(?:cs|vb|fs|csx|cshtml|razor|xaml)';
const FRAME = new RegExp(`((?:[A-Za-z]:[\\\\/]|\\\\\\\\|/)[^\\r\\n]*?\\.${EXT}):(?:[^\\W\\d_]+\\s+)?(\\d+)`, 'iu');

export function frameLink(line: string): FrameLink | null {
  const m = FRAME.exec(line);
  if (!m) return null;
  return { file: m[1], line: Number(m[2]), start: m.index, end: m.index + m[0].length };
}

export interface StackLine {
  text: string;
  link: FrameLink | null;
}

export const splitStack = (stack: string, maxLines = 400): StackLine[] =>
  stack.split(/\r?\n/).slice(0, maxLines).map((text) => ({ text, link: frameLink(text) }));

/** First frame that points at a source file — the line shown as the inline failure marker. */
export function firstFrame(stack: string | undefined): FrameLink | null {
  if (!stack) return null;
  for (const l of stack.split(/\r?\n/)) {
    const f = frameLink(l);
    if (f) return f;
  }
  return null;
}

export function stackSelfChecks(): string[] {
  const bad: string[] = [];
  const a = frameLink('   at Shop.Tests.CalcTests.Add() in C:\\Dev\\My App\\Shop.Tests\\CalcTests.cs:line 42');
  if (!a || a.file !== 'C:\\Dev\\My App\\Shop.Tests\\CalcTests.cs' || a.line !== 42) bad.push(`windows frame: ${JSON.stringify(a)}`);
  const b = frameLink('   at X.Y() in /home/u/x/File.cs:line 7');
  if (!b || b.file !== '/home/u/x/File.cs' || b.line !== 7) bad.push(`posix frame: ${JSON.stringify(b)}`);
  const c = frameLink('   bei X.Y() in C:\\a\\B.cs:Zeile 12');
  if (!c || c.line !== 12) bad.push(`localised frame: ${JSON.stringify(c)}`);
  if (frameLink('   at System.Threading.Tasks.Task.Run()')) bad.push('no-file frame matched');
  const d = firstFrame('Boom\n   at System.X()\n   at A.B() in C:\\p\\T.cs:line 3\n   at A.C() in C:\\p\\U.cs:line 9');
  if (!d || d.line !== 3) bad.push('firstFrame');
  return bad;
}
