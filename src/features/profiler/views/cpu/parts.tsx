import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { showContextMenu, type MenuItem } from '@/ui/menuStore';
import { barWidth, HEAT_WORD, heatLevel } from '../../cpu/heat';
import { friendlyName } from '../../cpu/names';
import { copyName, goToSource } from '../../cpu/sourceNav';
import { useCpuStore, type SelectedMethod } from '../../cpu/cpuStore';
import type { Method } from '../../host/protocol';
import { CPU } from '../../strings.cpu';
import { formatPercent } from '../../ui/kit/chartMath';
import { KpIcon } from '../../ui/kit/kit';
import './cpu.css';

/** Namespace dimmed, `Type.Method` in full weight. Names are data: `dir="auto"` keeps rare RTL names readable. */
export function MethodLabel({ method }: { method: Pick<Method, 'name' | 'namespace' | 'rawName' | 'isGenerated'> }) {
  const n = friendlyName(method);
  return (
    <span className="kp-m" dir="auto" data-tooltip={n.full}>
      {n.namespace && <span className="kp-m-ns">{n.namespace}</span>}
      <span className="kp-m-name">{n.name}</span>
    </span>
  );
}

/** "Your code" / "Framework". Text AND shape differ, never colour alone. */
export function CodeBadge({ user }: { user: boolean }) {
  return <span className="kp-code" data-user={user}>{user ? CPU.badges.user : CPU.badges.framework}</span>;
}

/** A thin bar whose colour level is also exposed as text for assistive tech. */
export function HeatBar({ percent, wide }: { percent: number; wide?: boolean }) {
  const level = heatLevel(percent);
  return (
    <span className="kp-heat" data-level={level} data-wide={wide || undefined} role="img" aria-label={`${formatPercent(percent)}, ${HEAT_WORD[level]}`}>
      <i style={{ width: `${barWidth(percent)}%` }} />
    </span>
  );
}

export function SortHead({ label, tip, active, desc, onClick, align }: { label: string; tip: string; active: boolean; desc: boolean; onClick(): void; align?: 'end' }) {
  return (
    <button type="button" className="kp-th" data-align={align} data-active={active || undefined} data-tooltip={tip} onClick={onClick} aria-sort={active ? (desc ? 'descending' : 'ascending') : undefined}>
      {label}{active && <span aria-hidden="true">{desc ? ' ▼' : ' ▲'}</span>}
    </button>
  );
}

export function PlainHead({ label, tip, align }: { label: string; tip: string; align?: 'end' }) {
  return <span className="kp-th" data-align={align} data-tooltip={tip}>{label}</span>;
}

/** The first time a view opens, a dismissible one-line hint (remembered). */
export function CoachMark({ id, text }: { id: 'hotspots' | 'calltree' | 'flame' | 'callers' | 'threads'; text: string }) {
  const seen = useCpuStore((s) => s.coachSeen[id]);
  const dismiss = useCpuStore((s) => s.dismissCoach);
  if (seen) return null;
  return (
    <div className="kp-coach" role="note">
      <KpIcon name="info" size={14} /><span>{text}</span>
      <button type="button" className="kp-link" onClick={() => dismiss(id)}>{CPU.coach.gotIt}</button>
    </div>
  );
}

export function RowSkeleton() {
  return <div className="kp-row-skel" aria-hidden="true"><span /><span /></div>;
}

export const toSelected = (method: Method, selfMs?: number, totalMs?: number): SelectedMethod => ({ methodId: method.methodId, method, selfMs, totalMs });

export interface MethodActions { extra?: MenuItem[] }

/** The same five actions in every view's context menu and action strip. */
export function openMethodMenu(e: ReactMouseEvent, sel: SelectedMethod, extra: MenuItem[] = []): void {
  const st = useCpuStore.getState();
  const items: MenuItem[] = [
    { id: 'src', label: CPU.menu.goToSource, run: () => void goToSource(sel.method) },
    { id: 'tree', label: CPU.menu.showInTree, run: () => st.showInTree(sel.methodId) },
    { id: 'callers', label: CPU.menu.showCallers, run: () => { st.navigate(sel); st.set({ tab: 'callers' }); } },
    { id: 'flame', label: CPU.menu.findInFlame, run: () => st.findInFlame(friendlyName(sel.method).name) },
    { id: 'copy', label: CPU.menu.copyName, run: () => void copyName(sel.method) },
    ...(extra.length ? [{ id: 'sep', label: '', separator: true as const }, ...extra] : []),
  ];
  showContextMenu(e, items, { dynamic: true });
}

export function ActionStrip({ sel, children }: { sel: SelectedMethod | null; children?: ReactNode }) {
  const st = useCpuStore.getState;
  if (!sel) return <div className="kp-strip kp-muted">{CPU.actions.selectOne}</div>;
  const n = friendlyName(sel.method);
  return (
    <div className="kp-strip" role="toolbar" aria-label={CPU.hot.selected}>
      <span className="kp-strip-name" dir="auto"><span className="kp-muted">{CPU.hot.selected}: </span><strong>{n.name}</strong></span>
      <button type="button" className="kp-act" onClick={() => void goToSource(sel.method)}>{CPU.actions.goToSource}</button>
      <button type="button" className="kp-act" onClick={() => st().showInTree(sel.methodId)}>{CPU.actions.showInTree}</button>
      <button type="button" className="kp-act" onClick={() => { st().navigate(sel); st().set({ tab: 'callers' }); }}>{CPU.actions.showCallers}</button>
      <button type="button" className="kp-act" onClick={() => st().findInFlame(n.name)}>{CPU.actions.findInFlame}</button>
      <button type="button" className="kp-act" onClick={() => void copyName(sel.method)}>{CPU.actions.copyName}</button>
      {children}
    </div>
  );
}
