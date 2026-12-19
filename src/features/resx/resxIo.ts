import { platform } from '@/app/services';
import { getSetting } from '@/features/settings/api';
import { notify } from '@/state/notifications.store';
import { delimiterOf, encodeCsv, parseDelimited, sniffDelimiter, toDelimited } from './csv';
import { isCultureName } from './keys';
import type { Row } from './useResxGroup';

export const csvDelimiter = (): string => delimiterOf(getSetting<string>('resx.csvDelimiter'));

export function rowsToTable(rows: readonly Row[], cultures: readonly string[]): string[][] {
  const out: string[][] = [['Name', ...cultures.map((c) => c || 'neutral'), 'Comment']];
  for (const r of rows) if (!r.readOnly) out.push([r.name, ...cultures.map((c) => r.values[c] ?? ''), r.comment]);
  return out;
}

export async function exportCsv(defaultPath: string, rows: readonly Row[], cultures: readonly string[]): Promise<void> {
  const target = await platform().dialog.saveAs({ defaultPath });
  if (!target) return;
  const bytes = encodeCsv(toDelimited(rowsToTable(rows, cultures), csvDelimiter()), getSetting<boolean>('resx.csvBom'));
  await platform().fs.writeBytes(target, bytes);
  notify({ kind: 'success', title: 'CSV exported', message: `${rows.filter((r) => !r.readOnly).length} entries → ${target}`, timeoutMs: 4000 });
}

export interface ImportRow { name: string; values: Record<string, string>; comment?: string }

/** Parses CSV/TSV text; `known` are the cultures present in the group ('' = neutral). */
export function tableToImport(table: string[][], known: readonly string[]): { rows: ImportRow[]; ignoredColumns: string[] } {
  if (!table.length) return { rows: [], ignoredColumns: [] };
  const head = table[0].map((h) => h.trim());
  const hasHeader = head[0]?.toLowerCase() === 'name' || head[0]?.toLowerCase() === 'key';
  const map: ({ kind: 'name' } | { kind: 'comment' } | { kind: 'value'; culture: string } | { kind: 'skip' })[] = [];
  const ignored: string[] = [];
  if (hasHeader) {
    head.forEach((h, i) => {
      const l = h.toLowerCase();
      if (i === 0) map.push({ kind: 'name' });
      else if (l === 'comment' || l === 'comments') map.push({ kind: 'comment' });
      else if (l === 'neutral' || l === 'value' || l === '') map.push({ kind: 'value', culture: '' });
      else {
        const c = known.find((k) => k.toLowerCase() === l.replace(/^value\s*[·:-]\s*/, ''));
        if (c !== undefined) map.push({ kind: 'value', culture: c });
        else { map.push({ kind: 'skip' }); ignored.push(isCultureName(h) ? `${h} (add the culture first)` : h); }
      }
    });
  } else {
    map.push({ kind: 'name' });
    known.forEach((c) => map.push({ kind: 'value', culture: c }));
    map.push({ kind: 'comment' });
  }
  const rows: ImportRow[] = [];
  for (const r of hasHeader ? table.slice(1) : table) {
    const name = (r[0] ?? '').trim();
    if (!name) continue;
    const row: ImportRow = { name, values: {} };
    r.forEach((cell, i) => {
      const m = map[i];
      if (!m || m.kind === 'skip' || m.kind === 'name') return;
      if (m.kind === 'comment') row.comment = cell;
      else row.values[m.culture] = cell;
    });
    rows.push(row);
  }
  return { rows, ignoredColumns: ignored };
}

export function decodeTextFile(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  return new TextDecoder('utf-8').decode(bytes);
}

export async function pickAndParseCsv(known: readonly string[]): Promise<{ rows: ImportRow[]; ignoredColumns: string[]; path: string } | null> {
  const path = await platform().dialog.pickFile({ title: 'Import translations', filters: [{ name: 'CSV / TSV', extensions: ['csv', 'tsv', 'txt'] }] });
  if (!path) return null;
  const text = decodeTextFile(await platform().fs.readBytes(path));
  const t = parseDelimited(text, sniffDelimiter(text.replace(/^\uFEFF/, '')));
  return { ...tableToImport(t, known), path };
}

export const parseClipboardTable = (text: string): string[][] => parseDelimited(text, '\t');
