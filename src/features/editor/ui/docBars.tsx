import type { ComponentType } from 'react';
import { create } from 'zustand';
import { toDisposable } from '@/core/disposable';
import { track } from '@/core/registrationScope';
import type { Disposable } from '@/platform/types';

/** Extension point: small bars shown above the editor of a document (decompiled-source banner, scratch “Run” bar …). Each component returns null when it does not apply. */
const useBars = create<{ bars: { id: string; component: ComponentType<{ path: string }> }[] }>(() => ({ bars: [] }));

export function registerDocBar(id: string, component: ComponentType<{ path: string }>): Disposable {
  useBars.setState((s) => ({ bars: [...s.bars.filter((b) => b.id !== id), { id, component }] }));
  return track(
    toDisposable(() => {
      useBars.setState((s) => ({ bars: s.bars.filter((b) => b.id !== id || b.component !== component) }));
    }),
  );
}

export const listDocBarIds = (): string[] => useBars.getState().bars.map((b) => b.id);

export function DocBars({ path }: { path: string }) {
  const bars = useBars((s) => s.bars);
  return <>{bars.map((b) => <b.component key={b.id} path={path} />)}</>;
}
