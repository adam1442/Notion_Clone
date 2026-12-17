/** Browser-preview bookkeeping for simulated child processes: fake PIDs and a random-walk memory figure (feeds `SystemService.memory()`). */
interface SimProc { pid: number; label: string; base: number; current: number }

const procs = new Map<number, SimProc>();
let nextPid = 4120;

export const simRegistry = {
  register(label: string, baseBytes: number): number {
    const pid = (nextPid += 4);
    procs.set(pid, { pid, label, base: baseBytes, current: baseBytes });
    return pid;
  },
  /** Preview only: label of a simulated process. */
  label(pid: string | number): string | undefined {
    return procs.get(Number(pid))?.label;
  },
  /** Preview only: shrinks every simulated process (used by Free Memory so the saved MB are visible). */
  trim(factor: number): void {
    for (const p of procs.values()) p.current = Math.max(p.base * 0.7, p.current * factor);
  },
  unregister(pid: number | undefined): void {
    if (pid !== undefined) procs.delete(pid);
  },
  /** Advances the random walk and returns bytes per PID (string keys, as `SystemService.memory().childBytes`). */
  sample(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const p of procs.values()) {
      const drift = (Math.random() - 0.45) * p.base * 0.04;
      p.current = Math.max(p.base * 0.7, Math.min(p.base * 2.2, p.current + drift));
      out[String(p.pid)] = Math.round(p.current);
    }
    return out;
  },
};

/** Browser-demo switches (toggled by the “Simulate build error” action). */
export const simState = { forceBuildError: false };
