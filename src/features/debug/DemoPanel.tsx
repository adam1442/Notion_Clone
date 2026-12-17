import { useState } from 'react';
import { DapClient } from './dapClient';
import { FakeDebugAdapter } from './fakeAdapter';
import { configureSession } from './handshake';

/** A protocol fixture, not a .NET debugging interface. */
export default function DemoPanel() {
  const [text, setText] = useState('Run the scripted protocol preview to inspect DAP messages.');
  const [busy, setBusy] = useState(false);
  async function run(): Promise<void> {
    setBusy(true);
    const trace: string[] = [];
    const adapter = new FakeDebugAdapter();
    const client = new DapClient(adapter, (direction, line) => trace.push(`${direction}: ${line}`));
    try {
      await adapter.start({ serverId: 'demo-debug', command: '', args: [], cwd: '', env: {} });
      await client.initialize();
      await configureSession(client, 'launch', { program: 'demo-only' }, [{ path: 'C:/Demo/Program.cs', breakpoints: [{ line: 1 }] }]);
      await client.request('threads');
      await client.request('stackTrace', { threadId: 1, startFrame: 0, levels: 20 });
      await client.request('scopes', { frameId: 1 });
      await client.request('variables', { variablesReference: 1 });
      await client.request('disconnect');
      setText(trace.join('\n'));
    } catch (e) { setText(`${trace.join('\n')}\nError: ${String(e)}`); }
    finally { client.dispose(); await adapter.stop(); setBusy(false); }
  }
  return <div style={{ padding: 12, height: '100%', overflow: 'auto' }}>
    <strong>DAP protocol preview — simulated, not a debugger</strong>
    <p>This fixture does not launch a process or debug your files. Real .NET debugging is not yet integrated.</p>
    <button disabled={busy} onClick={() => void run()}>Run scripted preview</button>
    <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{text}</pre>
  </div>;
}
