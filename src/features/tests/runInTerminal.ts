import { useLayout } from '@/state/layout.store';
import { terminals } from '@/features/terminal/terminalStore';

/** Opens a new terminal tab in `cwd` and types the command (no Enter is skipped — it is executed). */
export async function runInTerminal(command: string, cwd?: string): Promise<void> {
  const id = await terminals.create({ cwd });
  useLayout.getState().showToolWindow('terminal');
  if (!id) throw new Error('No terminal available');
  // The shell needs a moment to print its prompt; input typed before that is buffered by the pty.
  terminals.write(id, `${command}\r`);
}
