import { useEffect, useState } from 'react';
import { platformReady, startServices } from '@/app/services';
import { SAMPLE_ROOT } from '@/demo/constants';
import { join } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { FileIcon } from '@/ui/icons/FileIcon';
import { EditorService } from '../service/EditorService';

const HINTS: [string, string][] = [
  ['Search Everywhere', 'Double Shift'],
  ['Go to File', 'Ctrl+Shift+N'],
  ['Recent Files', 'Ctrl+E'],
  ['Navigation Bar', 'Alt+Home'],
  ['Drop files here to open them', ''],
];

const SKIP_DIRS = new Set(['bin', 'obj', '.git', 'node_modules', '_generated']);

async function listDemoFiles(): Promise<string[]> {
  await startServices(); // platform is ready before the demo workspace is seeded
  const fs = (await platformReady).fs;
  const out: string[] = [];
  const walk = async (dir: string, depth: number): Promise<void> => {
    if (depth > 5 || out.length > 80) return;
    const entries = await fs.readDir(dir).catch(() => []);
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.kind === 'dir') {
        if (!SKIP_DIRS.has(e.name.toLowerCase())) await walk(e.path, depth + 1);
      } else out.push(e.path);
    }
  };
  await walk(SAMPLE_ROOT, 0);
  return out;
}

/** Generates a text file of ~`mb` MB in the in-memory FS (to exercise large-file mode) and opens it. */
async function generateLarge(mb: number): Promise<void> {
  const fs = (await platformReady).fs;
  const dir = join(SAMPLE_ROOT, '_generated');
  await fs.mkdir(dir, true);
  const line = 'public static int Compute_0000(int value) { return value * 31 + 17; } // generated line for large-file mode\n';
  const text = line.repeat(Math.ceil((mb * 1048576) / line.length));
  const path = join(dir, `Large${mb}MB.cs`);
  await fs.writeBytes(path, new TextEncoder().encode(text));
  notify({ kind: 'info', title: `Generated ${mb} MB file`, message: path, timeoutMs: 2500 });
  await EditorService.openFile(path);
}

/** Empty-editor state. The demo file list is TEMPORARY (agent 4's Explorer replaces it). */
export function Welcome() {
  const [files, setFiles] = useState<string[]>([]);
  useEffect(() => {
    void listDemoFiles().then(setFiles).catch(() => setFiles([]));
  }, []);
  return (
    <div className="kk-welcome">
      <div className="kk-hints">
        {HINTS.map(([label, keys]) => (
          <div key={label} className="hint-row">
            <span className="hint-label">{label}</span>
            <span className="hint-keys">{keys}</span>
          </div>
        ))}
      </div>
      {files.length > 0 && (
        <div className="kk-demo-files">
          <div className="kk-demo-title">Demo files (temporary list)</div>
          <div className="kk-demo-list">
            {files.map((f) => (
              <button key={f} onClick={() => void EditorService.openFile(f)} title={f}>
                <FileIcon name={f.slice(f.lastIndexOf('/') + 1)} size={14} />
                {f.slice(SAMPLE_ROOT.length + 1)}
              </button>
            ))}
          </div>
          <div className="kk-demo-actions">
            <button onClick={() => void generateLarge(5)}>Generate 5 MB file</button>
            <button onClick={() => void generateLarge(25)}>Generate 25 MB file</button>
          </div>
        </div>
      )}
    </div>
  );
}
