/** Text-preserving "Remove from Solution" edits for .sln / .slnx (EOL and BOM kept; the caller shows the removed lines first). */
import { extname, relative, dirname, join, normalize } from '@/platform/path';

export function removeProjectFromSolutionText(text: string, solutionPath: string, projectPath: string, guid?: string): { text: string; removed: string[] } {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const removed: string[] = [];
  const out: string[] = [];
  const ext = extname(solutionPath).toLowerCase();
  if (ext === '.slnx') {
    const want = relative(dirname(solutionPath), projectPath).toLowerCase();
    for (let i = 0; i < lines.length; i++) {
      const m = /<Project\s[^>]*Path="([^"]*)"/.exec(lines[i]);
      const isIt = m && normalize(join(dirname(solutionPath), m[1].replaceAll('\\', '/'))).toLowerCase() === normalize(projectPath).toLowerCase() || (m && m[1].replaceAll('\\', '/').toLowerCase() === want);
      if (!isIt) { out.push(lines[i]); continue; }
      removed.push(lines[i]);
      if (!/\/>\s*$/.test(lines[i])) {
        while (i + 1 < lines.length && !/<\/Project>/.test(lines[i])) { i++; removed.push(lines[i]); }
      }
    }
    return { text: out.join(eol), removed };
  }
  const g = (guid ?? '').toLowerCase();
  if (!g) return { text, removed };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*Project\(/.test(l) && l.toLowerCase().includes(`"{${g}}"`)) {
      removed.push(l);
      while (i + 1 < lines.length && !/^\s*EndProject\b/.test(lines[i])) { i++; removed.push(lines[i]); }
      continue;
    }
    if (l.toLowerCase().includes(`{${g}}`) && /^\s*\{/.test(l)) { removed.push(l); continue; }
    out.push(l);
  }
  return { text: out.join(eol), removed };
}
