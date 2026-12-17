import { Emitter } from '@/core/events';
import { uid } from '@/core/ids';
import { readText } from '../fsUtils';
import type { FileSystemService, PtyHandle, PtyOptions, PtyService, ShellProfile } from '../types';
import { runSimDotnet } from './simDotnet';
import { simRegistry, simState } from './simRegistry';

/**
 * SIMULATED shell for the browser preview (`PtyService` over `MemoryFs`). Nothing in the terminal feature depends on it:
 * the native PTY (agent 9) implements the same `PtyService`. Supports line editing (←/→/Home/End/Del/Backspace/↑/↓,
 * Ctrl+A/E/U/L/C), a few built-ins and canned `dotnet` / `git` output.
 */
const PROFILES: ShellProfile[] = [
  { id: 'pwsh', name: 'PowerShell 7 (simulated)', command: 'pwsh.exe', args: ['-NoLogo'] },
  { id: 'powershell', name: 'Windows PowerShell (simulated)', command: 'powershell.exe', args: ['-NoLogo'] },
  { id: 'cmd', name: 'Command Prompt (simulated)', command: 'cmd.exe', args: [] },
  { id: 'git-bash', name: 'Git Bash (simulated)', command: 'C:/Program Files/Git/bin/bash.exe', args: ['--login', '-i'] },
];

const BOLD_BLUE = '\u001b[1;34m';
const RESET = '\u001b[0m';
const HELP = ['help, ls|dir, cd, pwd, cat|type, echo, clear|cls, mkdir, rm|del [-r], exit',
  'dotnet --version | --list-sdks | --list-runtimes | --info | build | run | test | new | restore | clean',
  'dotnet build --simulate-error   (forces the demo CS1002 error)', 'git status'];

const abs = (p: string): boolean => /^([A-Za-z]:)?\//.test(p);

function normalizePath(cwd: string, input: string): string {
  const p = input.replace(/\\/g, '/');
  const parts = (abs(p) ? '' : cwd + '/' + p).split('/');
  if (abs(p)) parts.splice(0, parts.length, ...p.split('/'));
  const out: string[] = [];
  for (const seg of parts) {
    if (seg === '..') {
      if (out.length > 1) out.pop();
    } else if (seg !== '.' && seg !== '') out.push(seg);
  }
  const joined = out.join('/');
  return /^[A-Za-z]:$/.test(joined) ? `${joined}/` : joined;
}

function tokenize(line: string): string[] {
  const out: string[] = [];
  const re = /"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

const colorize = (s: string): string =>
  s
    .replace(/(: error [A-Za-z]+\d+:.*)$/, '\u001b[31m$1\u001b[0m')
    .replace(/(: warning [A-Za-z]+\d+:.*)$/, '\u001b[33m$1\u001b[0m')
    .replace(/^(Build succeeded\.)$/, '\u001b[32m$1\u001b[0m')
    .replace(/^(Build FAILED\.)$/, '\u001b[31m$1\u001b[0m')
    .replace(/^(error: .*)$/, '\u001b[31m$1\u001b[0m');

class SimShell implements PtyHandle {
  readonly id = uid('pty');
  readonly pid: number;
  private readonly data = new Emitter<string>();
  private readonly exit = new Emitter<number | null>();
  readonly onData = this.data.event;
  readonly onExit = this.exit.event;
  private cwd: string;
  private buf = '';
  private cur = 0;
  private readonly history: string[] = [];
  private hIdx = -1;
  private running = false;
  private cancel = false;
  private dead = false;
  private readonly style: 'pwsh' | 'cmd' | 'bash';

  constructor(private readonly fs: FileSystemService, private readonly o: PtyOptions, profile: ShellProfile | undefined) {
    this.cwd = (o.cwd ?? 'C:/Demo/SampleSolution').replace(/\\/g, '/');
    this.style = profile?.id === 'cmd' ? 'cmd' : profile?.id === 'git-bash' ? 'bash' : 'pwsh';
    this.pid = simRegistry.register(this.o.shell, 38 * 1024 * 1024);
    setTimeout(() => {
      this.write0(`\u001b[2m\u001b[33mSimulated shell (browser preview)\u001b[0m\u001b[2m — type "help". The real PTY arrives with the desktop build.\u001b[0m\r\n`);
      this.prompt();
    }, 0);
  }

  private write0(s: string): void {
    if (!this.dead) this.data.fire(s);
  }

  private shownCwd(): string {
    if (this.style === 'bash') return this.cwd.replace(/^([A-Za-z]):/, (_m, d: string) => `/${d.toLowerCase()}`);
    return this.cwd.replace(/\//g, '\\');
  }

  private promptText(): { plain: string; styled: string } {
    const cwd = this.shownCwd();
    if (this.style === 'cmd') return { plain: `${cwd}>`, styled: `${cwd}>` };
    if (this.style === 'bash') return { plain: `user@kekenik MINGW64 ${cwd}\n$ `.split('\n')[1], styled: `\u001b[32muser@kekenik \u001b[35mMINGW64 \u001b[33m${cwd}\u001b[0m\r\n$ ` };
    return { plain: `PS ${cwd}> `, styled: `\u001b[32mPS \u001b[0m${cwd}\u001b[32m> \u001b[0m` };
  }

  private prompt(): void {
    this.buf = '';
    this.cur = 0;
    this.hIdx = -1;
    this.write0((this.style === 'cmd' ? '\r\n' : '\r\n') + this.promptText().styled);
  }

  private redraw(): void {
    const back = this.buf.length - this.cur;
    const p = this.promptText();
    const lastLine = p.styled.slice(p.styled.lastIndexOf('\r\n') + (p.styled.includes('\r\n') ? 2 : 0));
    this.write0(`\r\u001b[2K${lastLine}${this.buf}${back > 0 ? `\u001b[${back}D` : ''}`);
  }

  write(input: string): void {
    if (this.dead) return;
    let i = 0;
    while (i < input.length) {
      const ch = input[i];
      if (ch === '\u001b') {
        const m = /^\u001b(?:\[([0-9;]*)([A-Za-z~])|O([A-Z]))/.exec(input.slice(i));
        if (m) {
          i += m[0].length;
          this.key(m[3] ?? `${m[1] ?? ''}${m[2]}`);
          continue;
        }
        i++;
        continue;
      }
      i++;
      if (this.running) {
        if (ch === '\u0003') {
          this.cancel = true;
          this.write0('^C');
        }
        continue;
      }
      if (ch === '\r' || ch === '\n') {
        if (ch === '\n' && input[i - 2] === '\r') continue;
        this.write0('\r\n');
        void this.submit(this.buf);
      } else if (ch === '\u007f' || ch === '\b') {
        if (this.cur > 0) {
          this.buf = this.buf.slice(0, this.cur - 1) + this.buf.slice(this.cur);
          this.cur--;
          this.redraw();
        }
      } else if (ch === '\u0003') {
        this.write0('^C');
        this.prompt();
      } else if (ch === '\u000c') {
        this.write0('\u001b[2J\u001b[H');
        this.prompt();
      } else if (ch === '\u0015') {
        this.buf = this.buf.slice(this.cur);
        this.cur = 0;
        this.redraw();
      } else if (ch === '\u0001') this.key('H');
      else if (ch === '\u0005') this.key('F');
      else if (ch === '\u0004' && !this.buf) {
        this.write0('exit\r\n');
        this.kill();
      } else if (ch >= ' ') {
        this.buf = this.buf.slice(0, this.cur) + ch + this.buf.slice(this.cur);
        this.cur++;
        if (this.cur === this.buf.length) this.write0(ch);
        else this.redraw();
      }
    }
  }

  private key(k: string): void {
    if (this.running) return;
    if (k === 'A' || k === 'B') {
      if (!this.history.length) return;
      this.hIdx = k === 'A' ? Math.min(this.history.length - 1, this.hIdx + 1) : this.hIdx - 1;
      this.buf = this.hIdx >= 0 ? this.history[this.history.length - 1 - this.hIdx] : '';
      this.cur = this.buf.length;
    } else if (k === 'C') this.cur = Math.min(this.buf.length, this.cur + 1);
    else if (k === 'D') this.cur = Math.max(0, this.cur - 1);
    else if (k === 'H' || k === '1~') this.cur = 0;
    else if (k === 'F' || k === '4~') this.cur = this.buf.length;
    else if (k === '3~') this.buf = this.buf.slice(0, this.cur) + this.buf.slice(this.cur + 1);
    else return;
    this.redraw();
  }

  private println(s = ''): void {
    this.write0(`${s}\r\n`);
  }

  private async submit(line: string): Promise<void> {
    const text = line.trim();
    if (!text) return this.prompt();
    if (this.history[this.history.length - 1] !== text) this.history.push(text);
    this.running = true;
    this.cancel = false;
    try {
      await this.exec(text);
    } catch (err) {
      this.println(`\u001b[31m${err instanceof Error ? err.message : String(err)}\u001b[0m`);
    }
    this.running = false;
    if (this.cancel) this.println();
    if (!this.dead) this.prompt();
  }

  private async exec(line: string): Promise<void> {
    const [cmd0, ...args] = tokenize(line);
    const cmd = cmd0.toLowerCase();
    const p = (x: string): string => normalizePath(this.cwd, x);
    switch (cmd) {
      case 'help':
      case '?':
        HELP.forEach((l) => this.println(l));
        return;
      case 'clear':
      case 'cls':
        this.write0('\u001b[2J\u001b[3J\u001b[H');
        return;
      case 'pwd':
        return this.println(this.shownCwd());
      case 'echo':
        return this.println(args.join(' '));
      case 'whoami':
        return this.println('kekenik\\user');
      case 'exit':
        this.kill();
        return;
      case 'cd':
      case 'chdir':
      case 'set-location': {
        if (!args[0]) return this.println(this.shownCwd());
        const t = p(args.join(' '));
        const st = await this.fs.stat(t);
        if (!st || st.kind !== 'dir') return this.println(`\u001b[31mcd: cannot find path '${args.join(' ')}' because it does not exist.\u001b[0m`);
        this.cwd = t;
        return;
      }
      case 'ls':
      case 'dir':
      case 'get-childitem': {
        const t = p(args.find((a) => !a.startsWith('-') && !a.startsWith('/')) ?? '.');
        const entries = await this.fs.readDir(t).catch(() => null);
        if (!entries) return this.println(`\u001b[31m${cmd}: cannot access '${t}': No such file or directory\u001b[0m`);
        const sorted = [...entries].sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'dir' ? -1 : 1));
        if (cmd === 'ls') this.println(sorted.map((e) => (e.kind === 'dir' ? `${BOLD_BLUE}${e.name}/${RESET}` : e.name)).join('  '));
        else sorted.forEach((e) => this.println(`${e.kind === 'dir' ? '<DIR>' : String(e.size).padStart(9)}  ${e.kind === 'dir' ? BOLD_BLUE + e.name + RESET : e.name}`));
        return;
      }
      case 'cat':
      case 'type':
      case 'get-content': {
        if (!args[0]) return this.println('cat: missing file operand');
        const text = await readText(this.fs, p(args[0])).catch(() => null);
        if (text === null) return this.println(`\u001b[31m${cmd}: ${args[0]}: No such file or directory\u001b[0m`);
        return text.split(/\r?\n/).forEach((l) => this.println(l));
      }
      case 'mkdir':
      case 'md':
        if (!args[0]) return this.println('mkdir: missing operand');
        await this.fs.mkdir(p(args[args.length - 1]), true);
        return;
      case 'rm':
      case 'del':
      case 'rmdir':
      case 'remove-item': {
        const files = args.filter((a) => !a.startsWith('-') && !a.startsWith('/'));
        if (!files.length) return this.println(`${cmd}: missing operand`);
        for (const f of files) await this.fs.remove(p(f), { recursive: args.some((a) => /^-r|^-recurse|^\/s/i.test(a)) }).catch((e: Error) => this.println(`\u001b[31m${cmd}: ${f}: ${e.message}\u001b[0m`));
        return;
      }
      case 'git':
        if (args[0] === 'status') {
          this.println('On branch main\r\nYour branch is up to date with \'origin/main\'.\r\n');
          this.println('Changes not staged for commit:\r\n  \u001b[31mmodified:   src/App/Program.cs\u001b[0m\r\n');
          return this.println('Untracked files:\r\n  \u001b[31mdocs/notes.md\u001b[0m\r\n\r\nno changes added to commit (simulated output)');
        }
        return this.println(args[0] === '--version' ? 'git version 2.47.1.windows.1 (simulated)' : `git: '${args[0] ?? ''}' is not simulated in the browser preview.`);
      case 'dotnet': {
        const forceErr = args.includes('--simulate-error');
        const prev = simState.forceBuildError;
        if (forceErr) simState.forceBuildError = true;
        let pending = '';
        const code = await runSimDotnet(args.filter((a) => a !== '--simulate-error'), this.cwd, this.fs, {
          out: (s) => {
            pending += s;
            const parts = pending.split('\r\n');
            pending = parts.pop() ?? '';
            for (const l of parts) this.println(colorize(l));
          },
          cancelled: () => this.cancel || this.dead,
          sleep: (ms) => new Promise((r) => { const t = setTimeout(r, ms); const iv = setInterval(() => { if (this.cancel || this.dead) { clearTimeout(t); clearInterval(iv); r(); } }, 50); setTimeout(() => clearInterval(iv), ms + 10); }),
        });
        simState.forceBuildError = prev;
        if (pending) this.println(pending);
        if (code && !this.cancel) this.println(`\u001b[2mExit code: ${code}\u001b[0m`);
        return;
      }
      default:
        this.println(this.style === 'cmd' ? `'${cmd0}' is not recognized as an internal or external command,\r\noperable program or batch file.` : this.style === 'bash' ? `bash: ${cmd0}: command not found` : `\u001b[31m${cmd0}: The term '${cmd0}' is not recognized as a name of a cmdlet, function, script file, or executable program.\u001b[0m`);
    }
  }

  resize(): void {}

  kill(): void {
    if (this.dead) return;
    this.cancel = true;
    this.dead = true;
    simRegistry.unregister(this.pid);
    this.exit.fire(0);
  }
}

export class SimulatedShell implements PtyService {
  constructor(private readonly fs: FileSystemService) {}

  async create(o: PtyOptions): Promise<PtyHandle> {
    const profile = PROFILES.find((p) => p.command === o.shell);
    return new SimShell(this.fs, o, profile);
  }

  async detectShells(): Promise<ShellProfile[]> {
    return PROFILES.map((p) => ({ ...p }));
  }
}
