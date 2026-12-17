import { useEffect, useState } from 'react';
import { platform } from '@/app/services';
import { useWorkspace } from '@/state/workspace.store';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';
import { useFileIndexState } from '../fileIndex';
import { computeNamespace, type NamespaceInfo } from '../namespaceService';
import { missingTemplateTexts, TEMPLATES } from '../templates/library';
import { generateHugeWorkspace } from './hugeWorkspace';
import { runNamespaceTests, runTemplateTests, type TestResult } from './selfTests';
import { runParserTests } from './selfTestsParse';

/** Dev route #/dev/project — self-check suite, namespace playground, 100 000-file generator. */
export default function ProjectDev() {
  const [results, setResults] = useState<TestResult[]>([]);
  const [path, setPath] = useState('C:/Demo/SampleSolution/src/App/Services/Persian نمونه/X.cs');
  const [info, setInfo] = useState<NamespaceInfo | null>(null);
  const [progress, setProgress] = useState('');
  const index = useFileIndexState();

  const run = async (): Promise<void> => {
    const missing = missingTemplateTexts();
    const extra: TestResult[] = [
      { name: `templates: ${TEMPLATES.length} defined, all text files resolve`, ok: missing.length === 0, detail: missing.join(', ') },
    ];
    setResults([...runNamespaceTests(), ...runTemplateTests(), ...(await runParserTests()), ...extra]);
  };
  useEffect(() => void run(), []);
  const bad = results.filter((r) => !r.ok);

  return (
    <div style={{ padding: 20, height: '100vh', overflow: 'auto', background: 'var(--bg-canvas)', color: 'var(--text)', fontSize: 13 }}>
      <h2 style={{ marginTop: 0 }}>Project system — self-checks</h2>
      <p>{results.length - bad.length}/{results.length} passed <Button onClick={() => void run()}>Run again</Button></p>
      {bad.map((r) => <div key={r.name} style={{ color: 'var(--error)' }}>✗ {r.name} — {r.detail}</div>)}
      <details><summary>All results</summary>{results.map((r) => <div key={r.name} style={{ color: r.ok ? 'var(--ok)' : 'var(--error)' }}>{r.ok ? '✓' : '✗'} {r.name}</div>)}</details>

      <h3>Namespace playground (uses the open workspace)</h3>
      <div style={{ display: 'flex', gap: 8, maxWidth: 800 }}>
        <Input value={path} onChange={(e) => setPath(e.target.value)} dir="auto" />
        <Button onClick={() => void computeNamespace(path).then(setInfo)}>Compute</Button>
      </div>
      {info && <pre>{JSON.stringify({ namespace: info.namespace, style: info.style, project: info.project?.name, rootNamespace: info.rootNamespace, razorDefault: info.razorDefault }, null, 2)}</pre>}
      <p className="kk-dim">Workspace: {useWorkspace.getState().root ?? 'none'}</p>

      <h3>Large workspace</h3>
      <Button onClick={() => void generateHugeWorkspace(platform().fs, 100_000, (n) => setProgress(`${n} files…`)).then(async (root) => { setProgress('done'); await useWorkspace.getState().openWorkspace(root); location.hash = ''; })}>
        Generate 100 000 files (MemoryFs) and open
      </Button> {progress}
      <p>File index: {index.state} — {index.count} files</p>
    </div>
  );
}
