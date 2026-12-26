import { useReducer, useRef } from 'react';
import { Button } from '@/ui/Button';
import { isCancelled } from '../../cpu/asyncUtil';
import { candidateDisplay, findingDisplay } from '../../insights/retentionFormat';
import { goToDeclaration } from '../../memory/codeNav';
import { useHeapCtx } from '../../memory/HeapProvider';
import { initialLeak, leakIds, leakReducer, stepNumber, type LeakState } from '../../memory/leakAssistant';
import { snapshotName, useMem } from '../../memory/memStore';
import { takeSnapshot } from '../../memory/snapshotService';
import { describeError } from '../../model/errors';
import { MEM } from '../../strings.mem';
import { Badge, EmptyState, InlineAlert, KpIcon, SectionCard } from '../../ui/kit/kit';
import { useSnapshotTarget } from './SnapshotBar';
import type { HeapFinding, LeakCandidate } from '../../host/protocol';

const L = MEM.leak;

function Steps({ state }: { state: LeakState }) {
  const now = stepNumber(state.step);
  return (
    <ol className="kp-wizard" aria-label={L.title}>
      {L.steps.map((label, i) => (
        <li key={label} data-state={i + 1 < now ? 'done' : i + 1 === now ? 'now' : 'todo'} aria-current={i + 1 === now ? 'step' : undefined}>
          <span className="kp-wizard-n" aria-hidden="true">{i + 1 < now ? '✓' : i + 1}</span><span>{label}</span><span className="kp-sr">{i + 1 < now ? L.done : i + 1 === now ? L.current : ''}</span>
        </li>
      ))}
    </ol>
  );
}

const hintTarget = (hint: string): { type: string; field: string | null } => {
  const parts = hint.replace(/\(.*$/, '').split('.').filter(Boolean);
  return parts.length >= 2 ? { type: parts[parts.length - 2]!, field: parts[parts.length - 1]! } : { type: parts[0] ?? hint, field: null };
};

function Candidate({ c }: { c: LeakCandidate }) {
  const d = candidateDisplay(c);
  const set = useMem((s) => s.set);
  const b = useMem((s) => s.b);
  return (
    <SectionCard title={<span dir="auto">{d.type}</span>} actions={<Badge kind="suspected">{d.badge.replace('Suspected', 'Suspected')}</Badge>}>
      <p><strong>{d.growth}</strong></p>
      <p className="kp-muted">{d.why}</p>
      {d.path && <ol className="kp-steps">{d.path.steps.map((s) => <li key={s.number} dir="auto">{s.text}</li>)}</ol>}
      <div className="kp-row">
        <Button size="sm" variant="primary" onClick={() => { if (b) set({ why: { snapshotId: b, typeId: c.typeId, type: c.type }, instances: null }); }}>{L.whyAlive}</Button>
        <Button size="sm" onClick={() => void goToDeclaration(c.type.replace(/^.*\./, '').replace(/[<`[].*$/, ''), null)}>{L.goto}</Button>
      </div>
    </SectionCard>
  );
}

function Finding({ f }: { f: HeapFinding }) {
  const d = findingDisplay(f);
  return (
    <SectionCard title={d.title} actions={<Badge kind="suspected">{d.badge}</Badge>} className="kp-finding">
      <h4>{L.what}</h4><p>{d.what}</p>
      <h4>{L.whyMatters}</h4><p>{d.why}</p>
      <h4>{L.fix}</h4><p>{d.fix}</p>
      {d.code && (<><h4>{L.example}</h4><pre className="kp-pre"><code>{d.code}</code></pre></>)}
      {d.evidence.length > 0 && (
        <><h4>{L.evidence}</h4><ul className="kp-list">{d.evidence.map((e, i) => <li key={i}><div>{e.summary}</div>{e.detail && <div className="kp-muted">{e.detail}</div>}{e.steps.length > 0 && <ol className="kp-steps">{e.steps.map((s, j) => <li key={j} dir="auto">{s}</li>)}</ol>}</li>)}</ul></>
      )}
      <p className="kp-muted"><strong>{L.falsePos}:</strong> {d.falsePositives}</p>
      {d.sourceHint && <Button size="sm" onClick={() => { const t = hintTarget(d.sourceHint!); void goToDeclaration(t.type, t.field); }}>{L.goto}</Button>}
    </SectionCard>
  );
}

/** The guided flow: snapshot A → do the thing → snapshot B → results. State lives in a pure reducer (memory/leakAssistant.ts). */
export default function LeakAssistant() {
  const { heap, leak } = useHeapCtx();
  const { pid, sessionId } = useSnapshotTarget();
  const [s, dispatch] = useReducer(leakReducer, initialLeak);
  const ctl = useRef<AbortController | null>(null);

  const analyze = async (ids: string[]): Promise<void> => {
    const c = new AbortController();
    ctl.current = c;
    try {
      const [cand, fin] = await Promise.all([
        leak.candidates(ids, {}, { signal: c.signal }),
        leak.findings(ids[ids.length - 1]!, ids[0], {}, { signal: c.signal }).catch((e: unknown) => { if (isCancelled(e)) throw e; return null; }),
      ]);
      if (c.signal.aborted) return;
      dispatch({ type: 'analyzed', candidates: cand.rows, findings: fin?.findings ?? [], partial: cand.partial || !!fin?.partial, notes: [...cand.notes, ...(fin?.notes ?? [])] });
    } catch (e) {
      if (isCancelled(e) || c.signal.aborted) dispatch({ type: 'cancel' });
      else { const f = describeError(e); dispatch({ type: 'failed', error: `${f.message} ${f.hint}`.trim() }); }
    }
  };

  const take = async (which: 'a' | 'b' | 'c'): Promise<void> => {
    if (!pid) return;
    dispatch({ type: 'take', which });
    const info = await takeSnapshot(heap, pid, { sessionId, name: which === 'a' ? 'Leak check: A (before)' : which === 'b' ? 'Leak check: B (after)' : 'Leak check: C (again)' });
    if (!info) {
      const err = useMem.getState().takeError;
      dispatch(err ? { type: 'failed', error: err } : { type: 'cancel' });
      return;
    }
    dispatch({ type: 'taken', which, snapshot: info });
    if (which !== 'a') {
      const ids = leakIds({ ...s, [which]: info } as LeakState);
      useMem.getState().set({ a: ids[0] ?? null, b: ids[ids.length - 1] ?? null });
      await analyze(ids);
    }
  };

  const busy = s.busy !== null;
  const needApp = !pid;
  const takeButton = (which: 'a' | 'b' | 'c', label: string) => (
    <Button variant="primary" loading={s.busy === which} disabled={busy || needApp} onClick={() => void take(which)} data-tooltip={needApp ? L.needApp : undefined}><KpIcon name="snapshot" size={13} /> {label}</Button>
  );
  const ids = leakIds(s);

  return (
    <div className="kp-mem-pane kp-leak">
      <h3 className="kp-card-title">{L.title}</h3>
      <p className="kp-sub">{L.intro}</p>
      <Steps state={s} />
      <p className="kp-sub" aria-live="polite">{L.stepOf(stepNumber(s.step))}</p>
      {s.error && <InlineAlert tone="bad" live>{s.error}</InlineAlert>}
      {needApp && s.step !== 'results' && <InlineAlert tone="info">{L.needApp}</InlineAlert>}

      {s.step === 'takeA' && <SectionCard title={L.steps[0]}><p>{L.s1}</p><div className="kp-row">{takeButton('a', L.takeA)}</div></SectionCard>}
      {s.step === 'act' && (
        <SectionCard title={L.steps[1]}>
          <p>{L.s2}</p>
          {s.a && <p className="kp-muted">{L.snapshotTaken(snapshotName(s.a))}</p>}
          <div className="kp-row"><Button variant="primary" onClick={() => dispatch({ type: 'done-acting' })}>{L.s2done}</Button><Button variant="ghost" onClick={() => dispatch({ type: 'back' })}>{L.back}</Button></div>
        </SectionCard>
      )}
      {s.step === 'takeB' && (
        <SectionCard title={L.steps[2]}>
          <p>{L.s3}</p>
          <div className="kp-row">{takeButton('b', L.takeB)}<Button variant="ghost" disabled={busy} onClick={() => dispatch({ type: 'back' })}>{L.back}</Button></div>
        </SectionCard>
      )}
      {s.step === 'results' && (
        <>
          <p className="kp-sub">{L.s4}</p>
          {s.busy === 'analyzing' && (
            <div className="kp-card" role="status" aria-live="polite">
              <p>{L.analyzing}</p>
              <div className="kp-progress" role="progressbar" aria-label={L.analyzing}><span style={{ width: '40%' }} /></div>
              <Button size="sm" onClick={() => ctl.current?.abort()}>{MEM.snap.cancel}</Button>
            </div>
          )}
          {s.busy === null && (
            <>
              {s.partial && <InlineAlert tone="warn">{MEM.quality.partial}</InlineAlert>}
              {ids.length === 2 && <InlineAlert tone="info">{L.onlyTwo}</InlineAlert>}
              {s.findings.length === 0 && s.candidates.length === 0 ? (
                <EmptyState icon="check" title={L.none} text={L.noneText} />
              ) : (
                <>
                  {s.findings.length > 0 && <><h4 className="kp-card-title">{L.findings}</h4>{s.findings.map((f) => <Finding key={`${f.ruleId}:${f.sourceHint ?? ''}`} f={f} />)}</>}
                  {s.candidates.length > 0 && <><h4 className="kp-card-title">{L.candidates}</h4>{s.candidates.slice(0, 20).map((c) => <Candidate key={c.typeId} c={c} />)}</>}
                </>
              )}
              <div className="kp-row">
                {!s.c && takeButton('c', L.takeC)}
                <Button variant="ghost" disabled={busy || ids.length < 2} onClick={() => void analyze(ids)}>Compare again</Button>
                <Button variant="ghost" onClick={() => dispatch({ type: 'reset' })}>{L.restart}</Button>
              </div>
              {!s.c && <p className="kp-muted">{L.third}</p>}
            </>
          )}
        </>
      )}
    </div>
  );
}
