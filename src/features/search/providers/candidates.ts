import { MaskedPaths } from '../fuzzy';
import { fileIndex } from '@/features/project/fileIndex';

let cached: MaskedPaths | null = null;

/** Letter-bag masks for the current FileIndex snapshot (rebuilt only when the index array identity changes; filled lazily in chunks). */
export function maskedFiles(): MaskedPaths {
  const files = fileIndex.files();
  if (!cached || cached.paths !== files) cached = new MaskedPaths(files);
  return cached;
}

export const dropCandidateCache = (): void => void (cached = null);
