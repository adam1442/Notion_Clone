import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '@/ui/Button';
import { notify } from '@/state/notifications.store';
import { copyText } from '../../cpu/sourceNav';
import { isCancelled } from '../../cpu/asyncUtil';
import type { HeapPathsResult, PathGroup } from '../../host/protocol';
import { goToDeclaration } from '../../memory/codeNav';
import { useHeapCtx } from '../../memory/HeapProvider';
import { spaced, splitType } from '../../memory/memLogic';
import { useMem, type TypeTarget } from '../../memory/memStore';
import { buildChain, codeTargets, orderGroups, pathToText, ROOT_ICON, tabLabel, type ChainNode } from '../../memory/pathModel';
import { describeError, type FriendlyError } from '../../model/errors';
import { MEM } from '../../strings.mem';
import { Delayed, EmptyState, InlineAlert, KpIcon, Segmented, Skeleton } from '../../ui/kit/kit';
import { useMode } from '../useMode';
import { ErrorBlock } from './memParts';

const P = MEM.path;
const base = (type: string): string => splitType(type).name.replace(/[<`[].*$/, '');

/** Where Enter / "Go to code" leads for the node at `i`. */
export function nodeTarget(nodes: readonly ChainNode[], i: number, group: PathGroup): { type: string; field: string | null } | null {
  const n = nodes[i];
  if (!n) return null;
  if (n.kind === 'root') return codeTargets(group)[0] ?? null;
  if (n.kind === 'collapsed') return null;
  const prev = nodes[i - 1];
  if (n.hop.field && prev && prev.kind === 'hop') return { type: base(prev.hop.type), field: n.hop.field };
  return { type: base(n.hop.type), field: null };
}

function Node({ node, index, onOpen, advanced }: { node: ChainNode; index: number; onOpen(i: number): void; advanced: boolean }) {
  if (node.kind === 'collapsed') return <li className="kp-chain-fold" role="listitem" tabIndex={0} data-node={index} aria-label={P.hiddenInner(node.hidden)}>{P.hiddenInner(node.hidden)}</li>;
  const root = node.kind === 'root';
  return (
    <li role="listitem" className="kp-chain-item">
      <div className="kp-node" data-kind={root ? 'root' : node.last ? 'last' : 'hop'} role="button" tabIndex={0} data-node={index} onClick={() => onOpen(index)} title={P.gotoTip}
        aria-label={root ? `${node.title}: ${node.detail}` : `${node.name}${node.link ? ` ${node.link}` : ''}, ${P.size(node.size)}${node.keeps ? `, ${P.keeps(node.keeps)}` : ''}`}>
        {root ? (
          <>
            <span className="kp-node-ico" aria-hidden="true">{ROOT_ICON[node.rootKind]}</span>
            <span className="kp-node-main"><strong>{node.title}</strong><span className="kp-muted" dir="auto"> {node.detail}</span></span>
          </>
        ) : (
          <>
            <span className="kp-node-ico" aria-hidden="true">{node.last ? '🎯' : '▣'}</span>
            <span className="kp-node-main">
              {node.link && <code className="kp-code kp-node-link">{node.link}</code>}
              <strong dir="auto">{node.name}</strong>
              {advanced && node.namespace && <span className="kp-muted" dir="auto"> {node.namespace}</span>}
              {node.repeat > 1 && <span className="kp-muted"> ×{spaced(node.repeat)}</span>}
              <span className="kp-node-sub kp-muted">{P.size(node.size)}{node.keeps ? ` · ${P.keeps(node.keeps)}` : ''}{advanced ? ` · ${P.address} ${node.hop.address}` : ''}</span>
            </span>
          </>
        )}
      </div>
    </li>
  );
}

function Chain({ group, advanced, type }: { group: PathGroup; advanced: boolean; type: string }) {
  const nodes = useMemo(() => buildChain(group, advanced), [group, advanced]);
  const ref = useRef<HTMLOListElement>(null);
  const open = (i: number): void => {
    const t = nodeTarget(nodes, i, group);
    if (t) void goToDeclaration(t.type, t.field);
  };
  const onKey = (e: KeyboardEvent<HTMLOListElement>): void => {
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>('[data-node]') ?? []);
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number): void => { e.preventDefault(); items[Math.max(0, Math.min(items.length - 1, i))]?.focus(); };
    if (e.key === 'ArrowDown') go(at + 1);
    else if (e.key === 'ArrowUp') go(at - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(items.length - 1);
    else if (e.key === 'Enter' && at >= 0 && items[at]!.getAttribute('role') === 'button') { e.preventDefault(); open(Number(items[at]!.dataset.node)); }
  };
  return (
    <>
      <p className="kp-sub" id="kp-chain-help">{P.nodeHelp}</p>
      <ol className="kp-chain" ref={ref} aria-label={`${P.chainAria}: ${type}`} aria-describedby="kp-chain-help" onKeyDown={onKey}>
        {nodes.map((n, i) => <Node key={n.key} node={n} index={i} onOpen={open} advanced={advanced} />)}
      </ol>
    </>
  );
}

/** "Why is it still alive?": the chain from a GC root to the object, in plain words (Simple) or with every field (Details). */
export default function RetentionViewer({ target }: { target: TypeTarget & { address?: string } }) {
  const { heap, leak } = useHeapCtx();
  const set = useMem((s) => s.set);
  const mode = useMode();
  const [advanced, setAdvanced] = useState(mode === 'advanced');
  const [result, setResult] = useState<HeapPathsResult | null>(null);
  const [error, setError] = useState<FriendlyError | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [tab, setTab] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const ctl = useRef<AbortController | null>(null);

  useEffect(() => {
    const c = new AbortController();
    ctl.current = c;
    setResult(null); setError(null); setProgress(null); setTab(0);
    void (async () => {
      try {
        let typeId = target.typeId;
        if (!target.address && typeId < 0) {
          const found = await heap.types(target.snapshotId, { filter: target.type, limit: 20 }, c.signal);
          typeId = found.rows.find((r) => r.type === target.type)?.typeId ?? -1;
          if (typeId < 0) { setResult({ typeId, type: target.type, instances: 0, sampled: 0, unreached: 0, groups: [], partial: false, notes: [] }); return; }
        }
        const r = await leak.paths(target.snapshotId, target.address ? { address: target.address, maxPaths: 5 } : { typeId, maxPaths: 5 }, { signal: c.signal, onProgress: (p) => setProgress(p.percent) });
        if (!c.signal.aborted) setResult(r);
      } catch (e) {
        if (!isCancelled(e) && !c.signal.aborted) setError(describeError(e));
      }
    })();
    return () => c.abort();
  }, [heap, leak, target.snapshotId, target.typeId, target.type, target.address, attempt]);

  const groups = useMemo(() => orderGroups(result?.groups ?? []), [result]);
  const group = groups[Math.min(tab, Math.max(0, groups.length - 1))];
  const name = splitType(target.type).name;
  const copy = (): void => { if (group) { void copyText(pathToText(target.type, group)); notify({ kind: 'info', title: P.copied, timeoutMs: 1500 }); } };
  const goto = (): void => { const t = group ? codeTargets(group)[0] : null; void goToDeclaration(t?.type ?? base(target.type), t?.field ?? null); };

  return (
    <div className="kp-side-body" aria-busy={!result && !error}>
      <div className="kp-side-head">
        <h3 className="kp-card-title">{P.title} <span className="kp-muted" dir="auto">{name}</span></h3>
        <Button size="sm" variant="ghost" onClick={() => set({ why: null })} aria-label={MEM.instances.close}><KpIcon name="cross" size={13} /></Button>
      </div>
      <div className="kp-row">
        <Segmented label="View" size="sm" value={advanced ? 'adv' : 'simple'} onChange={(v) => setAdvanced(v === 'adv')} options={[{ value: 'simple', label: P.simple }, { value: 'adv', label: P.advanced }]} />
        <Button size="sm" onClick={copy} disabled={!group}>{P.copy}</Button>
        <Button size="sm" onClick={goto} disabled={!group}>{P.goto}</Button>
      </div>
      {error ? <ErrorBlock error={error} reload={() => setAttempt((a) => a + 1)} /> : !result ? (
        <Delayed><div role="status"><p className="kp-muted">{P.loading}{progress !== null ? ` ${Math.round(progress)} %` : ''}</p><Skeleton rows={4} height={30} /><Button size="sm" onClick={() => ctl.current?.abort()}>{MEM.snap.cancel}</Button></div></Delayed>
      ) : !group ? <EmptyState icon="info" title={P.none} text={P.noneText} /> : (
        <>
          {groups.length > 1 && <Segmented label="Paths" size="sm" value={String(Math.min(tab, groups.length - 1))} onChange={(v) => setTab(Number(v))} options={groups.map((g, i) => ({ value: String(i), label: tabLabel(g, i) }))} />}
          <p className="kp-sub">{P.sampled(spaced(result.sampled), spaced(result.instances))}{result.unreached > 0 ? ` · ${P.unreached(spaced(result.unreached))}` : ''}</p>
          {(group.mayBeConservative || result.partial || group.truncated) && <InlineAlert tone="warn">{group.mayBeConservative ? P.conservative : P.partial}</InlineAlert>}
          <Chain group={group} advanced={advanced} type={target.type} />
          {!advanced && group.friendlySteps.length > 0 && <ol className="kp-steps">{group.friendlySteps.map((s, i) => <li key={i} dir="auto">{s}</li>)}</ol>}
          {result.notes.map((n) => <p key={n} className="kp-muted">{n}</p>)}
        </>
      )}
    </div>
  );
}
