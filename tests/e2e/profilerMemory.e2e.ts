/**
 * The Memory page's data path against the REAL profiler host and REAL fixture apps with known answers:
 *   AllocCount       → snapshot → the types table model shows exactly 10 000 `LeakItem`
 *   StaticEventLeak  → snapshot → "Why alive?" returns a path that starts at the static event `Publisher.Changed`
 * Only the transport is Node's; HeapQueries / LeakQueries and the display models are the ones the panel uses.
 *
 * Needs: KK_PROFILER_HOST, KK_FIXTURE_ALLOCCOUNT (AllocCount.dll), KK_FIXTURE_STATICEVENTLEAK (StaticEventLeak.dll); see ci-check.yml.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { ProfilerHostClient } from '../../src/features/profiler/host/client';
import { HeapQueries } from '../../src/features/profiler/host/heapQueries';
import { LeakQueries } from '../../src/features/profiler/host/leakQueries';
import { LineDecoder, type HostTransport } from '../../src/features/profiler/host/transport';
import { buildChain, orderGroups, pathToText } from '../../src/features/profiler/memory/pathModel';
import { diffRowModel, typeRowModel } from '../../src/features/profiler/memory/memLogic';

vi.mock('@/app/services', () => ({ platform: () => ({ system: { info: async () => ({ appDataDir: os.tmpdir() }) }, fs: { stat: async () => null }, process: {}, search: {} }) }));

const hostPath = process.env.KK_PROFILER_HOST ?? '';
const allocDll = process.env.KK_FIXTURE_ALLOCCOUNT ?? '';
const leakDll = process.env.KK_FIXTURE_STATICEVENTLEAK ?? '';
const enabled = existsSync(hostPath) && existsSync(allocDll) && existsSync(leakDll);

function nodeTransport(): HostTransport {
  const isDll = /\.dll$/i.test(hostPath);
  const child = spawn(isDll ? 'dotnet' : hostPath, isDll ? [hostPath, 'serve'] : ['serve'], { stdio: ['pipe', 'pipe', 'pipe'] });
  const decoder = new LineDecoder();
  let onLine: (l: string) => void = () => undefined;
  child.stdout.on('data', (b: Buffer) => { for (const l of decoder.push(new Uint8Array(b))) onLine(l); });
  return {
    pid: child.pid, send: (json) => void child.stdin.write(`${json}\n`), onMessage: (cb) => { onLine = cb; }, onStderr: (cb) => void child.stderr.on('data', (b: Buffer) => cb(b.toString('utf8'))),
    onExit: (cb) => void child.on('exit', (code) => cb(code)), kill: async () => { child.kill(); },
  };
}

/** Starts a fixture (`dotnet <dll> --hold 120`) and resolves when it printed `DONE` (its work is finished and it idles). */
async function startFixture(dll: string, extra: string[] = []): Promise<ChildProcess> {
  const app = spawn('dotnet', [dll, '--hold', '120', ...extra], { stdio: ['pipe', 'pipe', 'inherit'] });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('fixture did not print DONE')), 60_000);
    let buf = '';
    app.stdout!.on('data', (b: Buffer) => { buf += b.toString('utf8'); if (buf.includes('DONE ')) { clearTimeout(timer); resolve(); } });
    app.on('exit', () => { clearTimeout(timer); reject(new Error('fixture exited early')); });
  });
  return app;
}

const tmp = mkdtempSync(path.join(os.tmpdir(), 'kk-prof-mem-e2e-'));
const client = new ProfilerHostClient({ isTrusted: () => true, isEnabled: () => true, idleMinutes: () => 3 });
client.setTransportFactory(async () => nodeTransport());
const apps: ChildProcess[] = [];
afterAll(async () => { apps.forEach((a) => a.kill()); await client.stop('test-end'); // Windows: the exiting host may still hold a file for a moment.
  rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); });

describe.skipIf(!enabled)('memory page data path against the real host', () => {
  const ref = { sessionsDir: tmp.replace(/\\/g, '/'), workspaceKey: 'e2e' };

  it('AllocCount: the types table shows exactly 10 000 LeakItem', async () => {
    const app = await startFixture(allocDll.replace(/\\/g, '/'));
    apps.push(app);
    const heap = new HeapQueries(client, ref);
    const snap = await heap.take(app.pid!, { collectFirst: true });
    const types = await heap.types(snap.snapshotId, { filter: 'LeakItem', limit: 20 });
    const row = types.rows.find((r) => r.type === 'LeakItem' || r.type.endsWith('.LeakItem'));
    expect(row).toBeDefined();
    const model = typeRowModel(row!);
    expect(model.count).toBe('10 000');
    expect(row!.count).toBe(10_000);
    expect(model.name).toBe('LeakItem');
    // A second snapshot of the same app: nothing changed, so LeakItem is absent from the comparison or has no change.
    const again = await heap.take(app.pid!, { collectFirst: true });
    const diff = await heap.diff(snap.snapshotId, again.snapshotId, { myCodeOnly: true, userModules: ['AllocCount'] });
    expect(diff.rows.filter((r) => r.type.endsWith('LeakItem')).every((r) => diffRowModel(r).deltaCount === '±0')).toBe(true);
  });

  it('StaticEventLeak: "Why alive?" starts at the static event', async () => {
    const app = await startFixture(leakDll.replace(/\\/g, '/'));
    apps.push(app);
    const heap = new HeapQueries(client, ref);
    const leak = new LeakQueries(client, ref);
    const snap = await heap.take(app.pid!, { collectFirst: true });
    const types = await heap.types(snap.snapshotId, { filter: 'Subscriber', limit: 20 });
    const row = types.rows.find((r) => r.type === 'Subscriber' || r.type.endsWith('.Subscriber'));
    expect(row?.count).toBe(500);
    const paths = await leak.paths(snap.snapshotId, { typeId: row!.typeId, maxPaths: 3 });
    const group = orderGroups(paths.groups)[0]!;
    expect(group).toBeDefined();
    expect(group.rootKind).toBe('static');
    const text = pathToText(row!.type, group);
    expect(text).toContain('Publisher');
    expect(text).toContain('Changed');
    expect(buildChain(group, false)[0]).toMatchObject({ kind: 'root', rootKind: 'static' });
  });
});
