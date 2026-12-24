import { writeText } from '@/platform/fsUtils';
import type { FileSystemService } from '@/platform/types';

export const HUGE_ROOT = 'C:/Demo/Huge';

/** Generates ~`total` files in MemoryFs (100 × 10 folders × N files) to exercise lazy loading / virtualization. */
export async function generateHugeWorkspace(fs: FileSystemService, total = 100_000, onProgress?: (n: number) => void): Promise<string> {
  const perLeaf = Math.max(1, Math.round(total / 1000));
  await fs.mkdir(HUGE_ROOT, true);
  await writeText(fs, `${HUGE_ROOT}/Huge.csproj`, '<Project Sdk="Microsoft.NET.Sdk">\n  <PropertyGroup><TargetFramework>net11.0</TargetFramework></PropertyGroup>\n</Project>\n');
  let n = 0;
  for (let a = 0; a < 100; a++) {
    for (let b = 0; b < 10; b++) {
      const dir = `${HUGE_ROOT}/Module${String(a).padStart(3, '0')}/Part${b}`;
      await fs.mkdir(dir, true);
      for (let c = 0; c < perLeaf; c++) {
        await writeText(fs, `${dir}/File${c}.cs`, `namespace Huge.Module${a}.Part${b};\npublic class File${c} { }\n`);
        n++;
      }
    }
    onProgress?.(n);
    await new Promise((r) => setTimeout(r, 0));
  }
  return HUGE_ROOT;
}
