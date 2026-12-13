import { unzipSync, zipSync, strToU8 } from 'fflate';
import type { VirtualFile } from '@/core/io/importer';
import type { ExportFile } from '@/core/io/mdExport';

export { downloadBlob } from './download';

/** Zip-bomb guard: an archive may not expand beyond this many bytes in total (or per file). */
const MAX_TOTAL_BYTES = 512 * 1024 * 1024;
const MAX_FILE_BYTES = 128 * 1024 * 1024;

export function zipFiles(files: readonly ExportFile[]): Blob {
  const tree: Record<string, Uint8Array> = {};
  for (const file of files) tree[file.path] = typeof file.data === 'string' ? strToU8(file.data) : file.data;
  return new Blob([zipSync(tree, { level: 6 }) as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
}

function unzip(data: Uint8Array): VirtualFile[] {
  let total = 0;
  const entries = unzipSync(data, {
    filter: (file) => {
      total += file.originalSize;
      if (file.originalSize > MAX_FILE_BYTES || total > MAX_TOTAL_BYTES) {
        throw new Error('archive too large');
      }
      return true;
    },
  });
  return Object.entries(entries).map(([path, bytes]) => ({ path, data: bytes }));
}

/** Turns picked files/folders into virtual files, expanding `.zip` archives (e.g. a Notion export). */
export async function readFileList(files: readonly File[]): Promise<VirtualFile[]> {
  const out: VirtualFile[] = [];
  for (const file of files) {
    const data = new Uint8Array(await file.arrayBuffer());
    if (/\.zip$/i.test(file.name)) {
      out.push(...unzip(data));
      continue;
    }
    // Folder pickers expose the relative path; single files only have a name.
    const path = file.webkitRelativePath !== '' ? file.webkitRelativePath : file.name;
    out.push({ path, data });
  }
  return out;
}
