import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { showRemotesDialog } from '../dialogs/RemotesDialog';
import { create } from 'zustand';
import { platform } from '@/app/services';
import { Popup } from '@/ui/Popup';
import { UiIcon, type UiIconName } from '@/ui/icons/UiIcon';
import { showContextMenu, type MenuItem, menuSeparator } from '@/ui/contextMenu';
import {
  checkoutAndRebase, checkoutBranch, checkoutRevision, compareWithCurrent, currentBranchName, deleteBranch, diffWithWorkingTree, mergeIntoCurrent, newBranch,
  newTag, pushBranch, rebaseCurrentOnto, renameBranch,
} from '../branchActions';
import { gitEvents, useGit } from '../controller';
import { fetchAll, pullProject, pushCurrent } from '../ops';
import type { BranchInfo } from '../types';

interface PopupState {
  anchor: HTMLElement | null;
  open(el: HTMLElement): void;
  close(): void;
}
export const useBranchesPopup = create<PopupState>((set) => ({ anchor: null, open: (anchor) => set({ anchor }), close: () => set({ anchor: null }) }));
export const openBranchesPopup = (el?: HTMLElement | null): void => {
  const a = el ?? document.getElementById('git-vcs-widget');
  if (a) useBranchesPopup.getState().open(a);
};

/* recent branches (last 5 checked out), persisted through the platform KV store */
let recent: string[] = [];
let recentLoaded = false;
async function loadRecent(): Promise<void> {
  if (recentLoaded) return;
  recentLoaded = true;
  recent = (await platform().store.get<string[]>('git.recentBranches')) ?? [];
}
export function trackRecentBranch(): void {
  const b = currentBranchName();
  if (!b) return;
  void loadRecent().then(() => {
    if (recent[0] === b) return;
    recent = [b, ...recent.filter((x) => x !== b)].slice(0, 8);
    void platform().store.set('git.recentBranches', recent);
  });
}

function trackText(b: BranchInfo): string {
  if (b.gone) return '(gone)';
  return [b.ahead ? `↑${b.ahead}` : '', b.behind ? `↓${b.behind}` : ''].filter(Boolean).join(' ');
}

export function branchMenu(b: BranchInfo, cur: string | null): MenuItem[] {
  const c = cur ?? 'HEAD';
  const items: MenuItem[] = [];
  if (!b.current) items.push({ id: 'co', label: 'Checkout', icon: 'branch', run: () => void checkoutBranch(b) });
  items.push({ id: 'nb', label: `New Branch from '${b.name}'…`, run: () => void newBranch(b.name) });
  if (!b.current && cur) items.push({ id: 'cor', label: `Checkout and Rebase onto '${c}'`, run: () => void checkoutAndRebase(b) });
  if (!b.current) {
    items.push(
      menuSeparator('s1'),
      { id: 'cmp', label: `Compare with '${c}'`, run: () => compareWithCurrent(b.name) },
      { id: 'wt', label: 'Show Diff with Working Tree', run: () => diffWithWorkingTree(b.name) },
      menuSeparator('s2'),
      { id: 'rb', label: `Rebase '${c}' onto '${b.name}'`, run: () => void rebaseCurrentOnto(b.name) },
      { id: 'mg', label: `Merge '${b.name}' into '${c}'`, icon: 'git-merge', run: () => void mergeIntoCurrent(b.name) },
    );
  }
  items.push(menuSeparator('s3'));
  if (!b.isRemote) {
    items.push({ id: 'push', label: 'Push…', icon: 'upload', run: () => (b.current ? void pushCurrent() : void pushBranch(b)) });
    items.push({ id: 'ren', label: 'Rename…', icon: 'pencil', run: () => void renameBranch(b) });
  }
  if (b.current) items.push({ id: 'upd', label: 'Update (Pull)', icon: 'download', run: () => void pullProject() });
  else items.push({ id: 'del', label: 'Delete', icon: 'trash', danger: true, run: () => void deleteBranch(b) });
  return items;
}

function Row({ b, cur, close, active }: { b: BranchInfo; cur: string | null; close(): void; active: boolean }) {
  return (
    <div
      className="git-bp-row"
      role="menuitem"
      data-active={active || undefined}
      onClick={(e) => showContextMenu(e, branchMenu(b, cur))}
      onDoubleClick={() => {
        close();
        void checkoutBranch(b);
      }}
      title={`${b.name}${b.upstream ? ` → ${b.upstream}` : ''}\n${b.subject}`}
    >
      <UiIcon name={b.current ? 'star' : 'branch'} size={14} />
      <span className="git-bp-name" dir="auto">{b.name}</span>
      <span className="git-dim git-bp-track">{trackText(b)}</span>
    </div>
  );
}

const CAP = 150;

function Content({ close }: { close(): void }) {
  const refs = useGit((s) => s.refs);
  const head = useGit((s) => s.status?.branch.head ?? null);
  const [q, setQ] = useState('');
  const [rec, setRec] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    void loadRecent().then(() => setRec(recent));
    input.current?.focus();
  }, []);
  const all = refs?.branches ?? [];
  const f = q.trim().toLowerCase();
  const match = (b: BranchInfo): boolean => !f || b.name.toLowerCase().includes(f);
  const local = useMemo(() => all.filter((b) => !b.isRemote && match(b)), [all, f]); // eslint-disable-line react-hooks/exhaustive-deps
  const remote = useMemo(() => all.filter((b) => b.isRemote && match(b)), [all, f]); // eslint-disable-line react-hooks/exhaustive-deps
  const recentList = rec.map((n) => all.find((b) => !b.isRemote && b.name === n)).filter((b): b is BranchInfo => !!b && !b.current && match(b)).slice(0, 5);

  const act = (id: string, label: string, icon: UiIconName, run: () => void, hint?: string): ReactNode => (
    <div key={id} className="git-bp-row action" role="menuitem" onClick={() => { close(); run(); }}>
      <UiIcon name={icon} size={14} /><span className="git-bp-name">{label}</span><span className="git-dim">{hint}</span>
    </div>
  );
  const section = (title: string, list: BranchInfo[]): ReactNode =>
    list.length === 0 ? null : (
      <>
        <div className="git-bp-title">{title}</div>
        {list.slice(0, CAP).map((b) => <Row key={`${title}:${b.name}`} b={b} cur={head} close={close} active={false} />)}
        {list.length > CAP && <div className="git-dim pad">… {list.length - CAP} more — refine the search</div>}
      </>
    );

  return (
    <div className="git-bp" onKeyDown={(e) => e.key === 'Escape' && close()}>
      <input ref={input} className="git-bp-search" value={q} placeholder="Search branches, tags…" aria-label="Search branches" onChange={(e) => setQ(e.target.value)} dir="auto" />
      <div className="git-bp-scroll">
        {!f && (
          <>
            {act('new', 'New Branch…', 'plus', () => void newBranch(), 'Ctrl+Alt+N')}
            {act('rev', 'Checkout Tag or Revision…', 'tag', () => void checkoutRevision())}
            {act('upd', 'Update Project', 'download', () => void pullProject(), 'Ctrl+T')}
            {act('push', 'Push…', 'upload', () => void pushCurrent(), 'Ctrl+Shift+K')}
            {act('fetch', 'Fetch', 'refresh', () => void fetchAll())}
            {head && act('tag', `New Tag at HEAD…`, 'tag', () => void newTag('HEAD'))}
            {act('remotes', 'Manage Remotes…', 'branch', () => showRemotesDialog())}
          </>
        )}
        {!refs && <div className="git-dim pad">Loading branches…</div>}
        {!f && section('Recent', recentList)}
        {section('Local', local)}
        {section('Remote', remote)}
        {f && local.length + remote.length === 0 && <div className="git-dim pad">No matching branches</div>}
      </div>
    </div>
  );
}

/** Mounted once (GitHost). Opened by the toolbar widget, the status-bar widget and Ctrl+Shift+`. */
export function BranchesPopupHost() {
  const anchor = useBranchesPopup((s) => s.anchor);
  const close = useBranchesPopup((s) => s.close);
  useEffect(() => gitEvents.head.event(trackRecentBranch), []);
  return (
    <Popup open={!!anchor} anchor={anchor} onClose={close} className="git-bp-popup">
      <Content close={close} />
    </Popup>
  );
}
