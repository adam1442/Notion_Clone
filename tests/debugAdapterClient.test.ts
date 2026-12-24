// DAP client + handshake against a scripted adapter (tests/fixtures), including Persian and extended-length paths.
import assert from 'node:assert/strict';
import { it } from 'vitest';
import { DapClient } from '@/features/debug/dapClient';
import { configureSession } from '@/features/debug/handshake';
import { debugPathKey, fromAdapterPath, toAdapterPath } from '@/features/debug/paths';
import { FakeDebugAdapter } from './fixtures/fakeDebugAdapter';

it('performs the handshake, reports request errors, cancels and maps paths', async () => {
    const adapter = new FakeDebugAdapter();
    const sent: string[] = [];
    const client = new DapClient(adapter, (dir, text) => { if (dir === 'send') sent.push(JSON.parse(text).command); });
    await adapter.start({serverId: 'debug-adapter', command: '', args: [], cwd: '', env: {}});
    await client.initialize();
    const results = await configureSession(client, 'launch', {}, [{path:'C:/کار/فایل.cs',breakpoints:[{line:4}]}]);
    assert.equal((results[0] as { breakpoints: { verified: boolean }[] }).breakpoints[0]!.verified, false); // the adapter verifies later, through `breakpoint` events, like netcoredbg
    assert.deepEqual(sent.slice(0,6), ['initialize','launch','setBreakpoints','setFunctionBreakpoints','setExceptionBreakpoints','configurationDone']);
    // 15B: evaluate round trips against the scripted fixture (nested path, arithmetic, hex format, error).
    const ev = (expression: string, extra: object = {}) => client.request<{ result: string; variablesReference: number }>('evaluate', { expression, frameId: 1, context: 'watch', ...extra });
    assert.equal((await ev('person.Address.City')).result, '"Tehran"');
    assert.equal((await ev('count + 1')).result, '43');
    assert.equal((await ev('count', { format: { hex: true } })).result, '0x2a');
    assert.ok((await ev('person')).variablesReference > 0);
    await assert.rejects(() => ev('nope'), /does not exist/);
    assert.equal((await client.request<{ threads: { id: number }[] }>('threads')).threads[0]!.id, 1);
    await assert.rejects(client.request('notImplemented'), /Demo does not implement/);
    assert.equal(fromAdapterPath('\\\\?\\C:\\کار\\فایل.cs'), 'C:/کار/فایل.cs');
    assert.equal(fromAdapterPath('\\\\?\\UNC\\server\\share\\x.cs'), '//server/share/x.cs');
    assert.equal(toAdapterPath('C:/کار/فایل.cs'), 'C:\\کار\\فایل.cs');
    assert.equal(debugPathKey('c:\\کار\\فایل.cs'), debugPathKey('C:/کار/فایل.cs'));
    const controller = new AbortController(); controller.abort();
    await assert.rejects(client.request('threads', {}, {signal: controller.signal}), /cancelled/);
    client.dispose(); await adapter.stop();
});
