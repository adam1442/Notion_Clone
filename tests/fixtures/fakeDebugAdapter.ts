import type { LanguageServerLaunch, LspTransport, Unsubscribe } from '@/platform/types';
import type { DapMessage } from '@/features/debug/dapClient';

interface Node { name: string; value: string; type?: string; ref?: number; raw?: number }
/** Fixed object graph of the simulated program. */
const GRAPH: Record<number, Node[]> = {
  1: [{ name: 'message', value: '"Hello from the demo"', type: 'string' }, { name: 'count', value: '42', type: 'int', raw: 42 }, { name: 'ok', value: 'true', type: 'bool' },
    { name: 'person', value: 'Person', type: 'Demo.Person', ref: 2 }, { name: 'items', value: 'int[3]', type: 'int[]', ref: 3 }, { name: 'نام', value: '"کیکنیک"', type: 'string' }],
  2: [{ name: 'Name', value: '"Ali"', type: 'string' }, { name: 'Age', value: '30', type: 'int', raw: 30 }, { name: 'Address', value: 'Address', type: 'Demo.Address', ref: 4 }],
  3: [{ name: '[0]', value: '1', type: 'int', raw: 1 }, { name: '[1]', value: '2', type: 'int', raw: 2 }, { name: '[2]', value: '3', type: 'int', raw: 3 }],
  4: [{ name: 'City', value: '"Tehran"', type: 'string' }, { name: 'Zip', value: '"1234"', type: 'string' }],
  10: [{ name: 'x', value: '7', type: 'int', raw: 7 }],
};
/** Capabilities of the simulated adapter (richer than netcoredbg so the whole UI can be exercised in the browser preview). */
export const FAKE_CAPS: Record<string, unknown> = { supportsConfigurationDoneRequest: true, supportsConditionalBreakpoints: true, supportsHitConditionalBreakpoints: true, supportsLogPoints: true, supportsFunctionBreakpoints: true, supportsEvaluateForHovers: true, supportsSetVariable: true, supportsExceptionInfoRequest: true, supportsValueFormattingOptions: true, supportsExceptionFilterOptions: true, exceptionBreakpointFilters: [{ filter: 'all', label: 'All Exceptions', supportsCondition: true }, { filter: 'user-unhandled', label: 'User-Unhandled Exceptions', description: 'Only exceptions not handled by user code', supportsCondition: true }] };
type Bp = { line: number; logMessage?: string };

/** Scripted browser-only protocol fixture. It does not run or debug a .NET program; it exists to exercise the debugger UI. */
export class FakeDebugAdapter implements LspTransport {
  private messages = new Set<(json: string) => void>();
  private exits = new Set<(code: number | null) => void>();
  private seq = 1; private running = false; private ids = 100;
  private source: string | undefined; private line = 1;
  private bps: Bp[] = []; private filters: string[] = [];
  async start(_launch: LanguageServerLaunch): Promise<void> { this.running = true; }
  private find(expr: string, frameId: number): Node | undefined {
    const parts = expr.replace(/\?\./g, '.').replace(/\[(\d+)\]/g, '.[$1]').split('.').map((s) => s.trim()).filter(Boolean);
    let list = GRAPH[frameId === 2 ? 10 : 1]!; let node: Node | undefined;
    for (const part of parts) {
      node = list.find((n) => n.name === part);
      if (!node && part === 'Count' && list === GRAPH[3]) node = { name: 'Count', value: '3', type: 'int', raw: 3 };
      if (!node) return undefined;
      list = node.ref ? GRAPH[node.ref]! : [];
    }
    return node;
  }
  private show(n: Node, hex: boolean): string { return hex && n.raw !== undefined ? `0x${n.raw.toString(16)}` : n.value; }
  private evaluate(expr: string, frameId: number, hex: boolean): { result: string; type?: string; variablesReference: number } {
    const arithmetic = /^\s*([\w.[\]]+)\s*([+\-*])\s*(\d+)\s*$/.exec(expr);
    if (arithmetic) {
      const left = this.find(arithmetic[1]!, frameId);
      if (left?.raw === undefined) throw new Error(`The name '${arithmetic[1]}' does not exist in the current context`);
      const r = arithmetic[2] === '+' ? left.raw + Number(arithmetic[3]) : arithmetic[2] === '-' ? left.raw - Number(arithmetic[3]) : left.raw * Number(arithmetic[3]);
      return { result: hex ? `0x${r.toString(16)}` : String(r), type: 'int', variablesReference: 0 };
    }
    if (/^\s*throw\b/.test(expr)) throw new Error('System.InvalidOperationException: Demo evaluation failed');
    const n = this.find(expr, frameId);
    if (!n) throw new Error(`The name '${expr.trim()}' does not exist in the current context`);
    return { result: this.show(n, hex), type: n.type, variablesReference: n.ref ?? 0 };
  }
  send(json: string): void {
    if (!this.running) return;
    const req = JSON.parse(json) as DapMessage;
    if (req.type !== 'request' || !req.command) return;
    const a = (req.arguments ?? {}) as Record<string, unknown>;
    const response = (body: unknown = {}): void => this.emit({ seq: this.seq++, type: 'response', request_seq: req.seq, command: req.command, success: true, body });
    const fail = (message: string): void => this.emit({ seq: this.seq++, type: 'response', request_seq: req.seq, command: req.command, success: false, message });
    const event = (name: string, body: unknown = {}): void => this.emit({ seq: this.seq++, type: 'event', event: name, body });
    const hex = (a.format as { hex?: boolean } | undefined)?.hex === true;
    queueMicrotask(() => {
      if (!this.running) return;
      switch (req.command) {
        case 'initialize': response(FAKE_CAPS); event('initialized'); break;
        case 'launch': case 'attach': response(); break;
        case 'setBreakpoints': {
          const list = (a.breakpoints as Bp[] | undefined) ?? [];
          this.source = (a.source as { path?: string } | undefined)?.path ?? this.source; this.bps = list; this.line = list[0]?.line ?? this.line;
          const ids = list.map(() => this.ids++); const src = String(this.source ?? '');
          response({ breakpoints: ids.map((id, i) => ({ id, verified: false, line: list[i]!.line })) });
          // DEMO ONLY: like netcoredbg binding after the module loads — verification arrives later as `breakpoint` events (alternately matched by id and by path + line).
          setTimeout(() => { if (this.running) ids.forEach((id, i) => event('breakpoint', { reason: 'changed', breakpoint: i % 2 === 0 ? { id, verified: true, line: list[i]!.line } : { verified: true, line: list[i]!.line, source: { path: /^[a-z]:/i.test(src) ? src.replace(/\//g, '\\') : src } } })); }, 120);
          break;
        }
        case 'setFunctionBreakpoints': response({ breakpoints: ((a.breakpoints as unknown[]) ?? []).map(() => ({ id: this.ids++, verified: true })) }); break;
        case 'setExceptionBreakpoints': this.filters = [...((a.filters as string[]) ?? []), ...((a.filterOptions as { filterId: string }[] | undefined) ?? []).map((f) => f.filterId)]; response(); break;
        case 'configurationDone': response(); event('output', { category: 'console', output: "Loaded 'Demo.dll' (simulated)\n" }); event('stopped', { reason: 'breakpoint', threadId: 1, allThreadsStopped: true }); break;
        case 'threads': response({ threads: [{ id: 1, name: 'Main Thread' }, { id: 2, name: 'Worker (demo)' }] }); break;
        case 'stackTrace': { const src = this.source ? { source: { path: this.source, name: this.source.split(/[\\/]/).pop() } } : {}; response({ stackFrames: [{ id: 1, name: 'Demo.Program.Main', ...src, line: this.line, column: 1 }, { id: 2, name: 'Demo.Program.Run', ...src, line: this.line + 12, column: 1 }], totalFrames: 2 }); break; }
        case 'scopes': response({ scopes: [{ name: 'Locals', variablesReference: a.frameId === 2 ? 10 : 1, expensive: false }] }); break;
        case 'variables': response({ variables: (GRAPH[a.variablesReference as number] ?? []).map((n) => ({ name: n.name, value: this.show(n, hex), type: n.type, variablesReference: n.ref ?? 0, evaluateName: n.name.startsWith('[') ? undefined : n.name })) }); break;
        case 'evaluate': try { response(this.evaluate(String(a.expression ?? ''), Number(a.frameId ?? 1), hex)); } catch (e) { fail(e instanceof Error ? e.message : String(e)); } break;
        case 'setVariable': response({ value: String(a.value ?? '') }); break;
        case 'exceptionInfo': response({ exceptionId: 'System.InvalidOperationException', description: 'Demo exception', breakMode: 'always', details: { message: 'Sequence contains no elements (simulated)', typeName: 'InvalidOperationException', fullTypeName: 'System.InvalidOperationException', stackTrace: '   at Demo.Program.Main() in demo.cs:line ' + this.line, innerException: [{ typeName: 'ArgumentException', message: 'inner demo' }] } }); break;
        case 'pause': response(); event('stopped', { reason: 'pause', threadId: 1 }); break;
        case 'continue': case 'next': case 'stepIn': case 'stepOut': {
          response(); event('continued', { threadId: 1 });
          for (const b of this.bps) if (b.logMessage) event('output', { category: 'console', output: `Log point: ${b.logMessage}\n` });
          if (req.command !== 'continue') this.line += 1;
          if (req.command === 'continue' && this.filters.length) event('stopped', { reason: 'exception', description: 'System.InvalidOperationException', threadId: 1 });
          else event('stopped', { reason: req.command === 'continue' ? 'breakpoint' : 'step', threadId: 1 });
          break;
        }
        case 'disconnect': response(); event('terminated'); break;
        default: fail(`Demo does not implement ${req.command}`);
      }
    });
  }
  private emit(m: DapMessage): void { for (const cb of this.messages) cb(JSON.stringify(m)); }
  onMessage(cb: (json: string) => void): Unsubscribe { this.messages.add(cb); return () => void this.messages.delete(cb); }
  onLog(_cb: (line: string, stream: 'stderr' | 'info') => void): Unsubscribe { return () => undefined; }
  onExit(cb: (code: number | null) => void): Unsubscribe { this.exits.add(cb); return () => void this.exits.delete(cb); }
  async stop(): Promise<void> { this.running = false; for (const cb of this.exits) cb(0); }
  pid(): undefined { return undefined; }
}
