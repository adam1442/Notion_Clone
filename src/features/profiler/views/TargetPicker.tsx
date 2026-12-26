import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/ui/Button';
import { Select } from '@/ui/Select';
import { useRunConfigs, mergedConfigs, selectedConfig } from '@/features/run/configStore';
import { useRunTargets, useManualPid } from '../targets';
import { buildTargetOptions, defaultTargetKey, type TargetOption } from '../model/targetList';
import type { ProfileTarget } from '../model/targets';
import { useProfilerUi } from '../store/uiStore';
import { UI } from '../strings.ui';

const MANUAL = '__manual__';

/** All things that can be profiled right now, and the one the user picked (remembered per workspace). */
export function useTargets(): { options: TargetOption[]; key: string | null; target: ProfileTarget | null } {
  const user = useRunConfigs((s) => s.user);
  const auto = useRunConfigs((s) => s.auto);
  const runs = useRunTargets();
  const manualPid = useProfilerUi((s) => s.manualPid);
  const remembered = useProfilerUi((s) => s.targetKey);
  return useMemo(() => {
    const seen = new Set<string>();
    const projects = mergedConfigs(user, auto)
      .filter((c) => c.projectPath && !c.disabledReason && (c.type === 'dotnet-project' || c.type === 'launch-profile'))
      .filter((c) => !seen.has(c.projectPath!) && !!seen.add(c.projectPath!))
      .map((c) => ({ path: c.projectPath!, name: c.name, framework: c.framework || undefined }));
    const options = buildTargetOptions({ projects, runs: runs.map((r) => ({ pid: r.pid, label: r.label })), manualPid });
    const key = defaultTargetKey(options, remembered, selectedConfig()?.projectPath);
    return { options, key, target: options.find((o) => o.key === key)?.target ?? null };
  }, [user, auto, runs, manualPid, remembered]);
}

/** Target drop-down: running apps, projects to launch, or a process id typed by hand. */
export function TargetPicker({ disabled }: { disabled?: boolean }) {
  const { options, key } = useTargets();
  const setTarget = useProfilerUi((s) => s.setTarget);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const setManual = useManualPid.setState;
  useEffect(() => { if (typing) document.getElementById('kp-pid-input')?.focus(); }, [typing]);

  const items = useMemo(() => [
    ...options.map((o) => ({ value: o.key, label: o.group === 'running' ? `● ${o.label}` : o.label })),
    { value: MANUAL, label: UI.header.manualPid },
  ], [options]);

  const commit = (): void => {
    const pid = Number.parseInt(text, 10);
    if (!Number.isInteger(pid) || pid <= 0) return;
    setManual({ pid });
    setTarget(`pid:${pid}`, pid);
    setTyping(false);
  };

  if (typing) {
    return (
      <span className="kp-pid">
        <input id="kp-pid-input" className="input" inputMode="numeric" aria-label={UI.header.enterPid} placeholder={UI.header.enterPid} value={text} onChange={(e) => setText(e.target.value.replace(/\D/g, ''))}
          onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') { e.stopPropagation(); setTyping(false); } }} />
        <Button size="sm" variant="primary" onClick={commit} disabled={!text}>{UI.header.attachBtn}</Button>
      </span>
    );
  }
  return (
    <Select
      className="kp-target" dir="auto" aria-label={UI.header.target} disabled={disabled} options={items} value={key ?? ''} placeholder={options.length ? UI.header.pickTarget : UI.header.noTargets}
      onChange={(v) => { if (v === MANUAL) { setText(''); setTyping(true); } else setTarget(v); }}
    />
  );
}
