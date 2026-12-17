import { useEffect, useState } from 'react';
import { setVisibleInterval } from '@/core/async';
import { platformReady } from '@/app/services';
import { StatusText } from '@/shell/StatusBar';

// Agent 3 replaces the language server cell.
export const LspWidget = () => (
  <StatusText tooltip="C# language server">
    <span className="dot dot-idle" /> C#: idle
  </StatusText>
);

const MB = 1024 * 1024;

/** Heap usage; the timer is paused while the window is hidden. */
export function MemoryWidget() {
  const [mb, setMb] = useState<number | null>(null);
  useEffect(() => {
    let off: (() => void) | undefined;
    let cancelled = false;
    void platformReady.then((p) => {
      if (cancelled) return;
      const read = (): void => void p.system.memory().then((m) => setMb(m.appBytes > 0 ? Math.round(m.appBytes / MB) : null));
      read();
      off = setVisibleInterval(read, 5000);
    });
    return () => {
      cancelled = true;
      off?.();
    };
  }, []);
  return <StatusText tooltip="Memory used by the application">{mb === null ? '— MB' : `${mb} MB`}</StatusText>;
}
