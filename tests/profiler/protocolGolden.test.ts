import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ERROR_HINTS, parseHostLine, PROTOCOL_KEYS, PROTOCOL_VERSION } from '@/features/profiler/host/protocol';

/** The same files are checked by tools/ProfilerHost.Tests/GoldenTests.cs. */
const DIR = path.join(__dirname, '../../tools/ProfilerHost.Tests/golden');
const load = (name: string): any => JSON.parse(fs.readFileSync(path.join(DIR, name), 'utf8'));
const sameKeys = (value: object, keys: string[]): void => expect(Object.keys(value).sort()).toEqual([...keys].sort());

describe('protocol golden files', () => {
  it('every request and response uses this protocol version and pairs up', () => {
    const files = fs.readdirSync(DIR);
    expect(files.filter((f) => f.endsWith('.request.json')).length).toBeGreaterThanOrEqual(6);
    for (const f of files.filter((x) => x.endsWith('.request.json'))) {
      const req = load(f);
      const res = load(f.replace('.request.', '.response.'));
      expect(req.v).toBe(PROTOCOL_VERSION);
      expect(req.type).toBe(f.replace('.request.json', ''));
      expect(res.id).toBe(req.id);
      const parsed = parseHostLine(JSON.stringify(res));
      expect(parsed).toMatchObject({ kind: 'response', ok: true, id: req.id });
    }
  });

  it('the error catalogue equals ERROR_HINTS', () => {
    expect(load('errors.json')).toEqual(ERROR_HINTS);
    const res = load('error.response.json');
    sameKeys(res.error, PROTOCOL_KEYS.error);
    expect(parseHostLine(JSON.stringify(res))).toMatchObject({ kind: 'response', ok: false, error: { code: 'E_NOT_IMPLEMENTED' } });
  });

  it('property names equal the TypeScript interfaces', () => {
    sameKeys(load('hello.request.json').params, PROTOCOL_KEYS.helloParams);
    sameKeys(load('hello.response.json').result, PROTOCOL_KEYS.helloResult);
    const env = load('env.check.response.json').result;
    sameKeys(env, PROTOCOL_KEYS.envCheckResult);
    sameKeys(env.ram, PROTOCOL_KEYS.ram);
    sameKeys(env.disk, PROTOCOL_KEYS.disk);
    sameKeys(env.runtimes[0], PROTOCOL_KEYS.runtime);
    sameKeys(env.warnings[0], PROTOCOL_KEYS.error);
    const list = load('listProcesses.response.json').result;
    sameKeys(list, PROTOCOL_KEYS.listProcessesResult);
    for (const p of list.processes) sameKeys(p, PROTOCOL_KEYS.processEntry);
    const lg = load('host.log.response.json').result;
    sameKeys(lg, PROTOCOL_KEYS.hostLogResult);
    sameKeys(lg.lines[0], PROTOCOL_KEYS.logLine);
  });

  it('session and live shapes equal the TypeScript interfaces', () => {
    const start = load('session.start.request.json').params;
    sameKeys(start, PROTOCOL_KEYS.sessionStartParams);
    sameKeys(start.settings, PROTOCOL_KEYS.recordingSettings);
    const session = load('session.stop.response.json').result.session;
    sameKeys(session, PROTOCOL_KEYS.session);
    sameKeys(session.target, PROTOCOL_KEYS.targetInfo);
    for (const [name, keys] of [['session.state', PROTOCOL_KEYS.sessionState], ['session.progress', PROTOCOL_KEYS.sessionProgress], ['live.sample', PROTOCOL_KEYS.liveSample], ['live.ended', PROTOCOL_KEYS.liveEnded]] as const) {
      const line = load(`${name}.event.json`);
      sameKeys(line.data, keys);
      expect(parseHostLine(JSON.stringify(line))).toMatchObject({ kind: 'event', event: name });
    }
  });
});
