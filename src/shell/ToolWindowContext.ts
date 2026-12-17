import { createContext, useContext } from 'react';
import type { ToolWindowDescriptor } from './toolWindows';

export const ToolWindowContext = createContext<ToolWindowDescriptor | null>(null);

/** Lets a tool window component read its own descriptor (title, anchor, …). */
export function useToolWindow(): ToolWindowDescriptor {
  const d = useContext(ToolWindowContext);
  if (!d) throw new Error('useToolWindow must be used inside a tool window');
  return d;
}
