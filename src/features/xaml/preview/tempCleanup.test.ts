import { describe, expect, it, vi } from 'vitest';
import { removeOldPreviewPngs } from './tempCleanup';

const removed: string[] = [];
const entry = (name: string, mtimeMs: number) => ({ name, path: `/tmp/p/${name}`, kind: 'file', size: 1, mtimeMs });
vi.mock('@/app/services', () => ({
  platform: () => ({
    fs: {
      readDir: async () => [entry('xaml-preview-1-2.png', 0), entry('xaml-preview-9-9.png', 1_000_000), entry('other.png', 0)],
      remove: async (p: string) => void removed.push(p),
    },
  }),
}));

describe('preview temp folder', () => {
  it('removes only old xaml-preview pictures', async () => {
    await removeOldPreviewPngs('/tmp/p', 1_000_000);
    expect(removed).toEqual(['/tmp/p/xaml-preview-1-2.png']);
  });
});
