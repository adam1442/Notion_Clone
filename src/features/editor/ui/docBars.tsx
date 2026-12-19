import type { ComponentType } from 'react';
import { create } from 'zustand';

/** Extension point: small bars shown above the editor of a document (decompiled-source banner, scratch “Run” bar …). Each component returns null when it does not apply. */
const useBars = create<{ bars: { id: string; component: ComponentType<{ path: string }> }[] }>(() => ({ bars: [] }));

export function registerDocBar(id: string, component: ComponentType<{ path: string }>): void {
  useBars.setState((s) => ({ bars: [...s.bars.filter((b) => b.id !== id), { id, component }] }));
}

export function DocBars({ path }: { path: string }) {
  const bars = useBars((s) => s.bars);
  return <>{bars.map((b) => <b.component key={b.id} path={path} />)}</>;
}
