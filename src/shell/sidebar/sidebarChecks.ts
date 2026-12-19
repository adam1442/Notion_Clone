import {
  SIDEBAR_VERSION, computeShown, legacyConfig, migrateSidebar, moveInConfig, placementForDrop, presetSet, resolveAll, sanitizeConfig, slotMembers,
  splitOverflow, stepInConfig, stripeCapacity, type StripeConfig,
} from '@/state/sidebar';
import { filterMenuItems } from '@/ui/menuFilter';
import type { MenuItem } from '@/ui/menuStore';
import type { Anchor, ToolWindowDescriptor } from '@/shell/toolWindows';

const fake = (id: string, anchor: Anchor, group: 'top' | 'bottom', defaultVisible?: boolean): ToolWindowDescriptor =>
  ({ id, title: id, icon: 'folder', anchor, stripeGroup: group, defaultSize: 200, category: 'Other', defaultVisible, component: () => Promise.reject(new Error('unused')) });

export interface CheckResult { passed: number; failed: string[] }

/** Pure self-checks (runnable under node: `node scripts/run-ts-check.mjs scripts/agent31-checks.ts`, or by the action “Sidebar: Run Self-Checks”). */
export function runSidebarChecks(): CheckResult {
  const failed: string[] = [];
  let passed = 0;
  const ok = (name: string, cond: boolean): void => { if (cond) passed++; else failed.push(name); };
  const D = [fake('a', 'left', 'top', true), fake('b', 'left', 'top'), fake('c', 'bottom', 'bottom', true), fake('d', 'bottom', 'bottom'), fake('e', 'right', 'top', true), fake('f', 'right', 'bottom')];
  const ids = (c: StripeConfig, side: 'left' | 'right', g: 'top' | 'bottom'): string => slotMembers(resolveAll(D, c), side, g).map((r) => r.d.id).join('');

  ok('default visibility follows defaultVisible', [...computeShown(D, {}, null)].sort().join('') === 'ace');
  ok('left lower group holds bottom-anchored windows', ids({}, 'left', 'bottom') === 'cd');
  ok('workspace override wins', [...computeShown(D, {}, ['b'])].join('') === 'b');

  const m1 = moveInConfig(D, {}, 'd', { anchor: 'bottom', group: 'bottom', beforeId: 'c' });
  ok('move before sibling', ids(m1, 'left', 'bottom') === 'dc');
  const m2 = moveInConfig(D, {}, 'a', { anchor: 'right', group: 'top', beforeId: null });
  ok('move between stripes appends', ids(m2, 'right', 'top') === 'ea' && ids(m2, 'left', 'top') === 'b');
  ok('move keeps visibility', m2.a.visible === true && m2.e.visible === true);
  ok('bottom anchor is normalised to the lower group', moveInConfig(D, {}, 'b', { anchor: 'bottom', group: 'top' }).b.group === 'bottom');
  ok('unknown id is a no-op', moveInConfig(D, {}, 'zzz', { anchor: 'left', group: 'top' }) !== undefined);
  ok('drop rules', placementForDrop('left', 'bottom', 'left').anchor === 'left' && placementForDrop('left', 'bottom', 'right').anchor === 'bottom' && placementForDrop('right', 'top', 'bottom').anchor === 'right');

  const st = stepInConfig(D, {}, 'c', 1, () => true);
  ok('step down swaps', ids(st, 'left', 'bottom') === 'dc');
  ok('step at the end is a no-op', ids(stepInConfig(D, {}, 'd', 1, () => true), 'left', 'bottom') === 'cd');
  const D2 = [...D, fake('g', 'bottom', 'bottom')];
  const skipped = stepInConfig(D2, {}, 'c', 1, (id) => id !== 'd');
  ok('step skips hidden neighbours', slotMembers(resolveAll(D2, skipped), 'left', 'bottom').map((r) => r.d.id).join('') === 'dgc');

  const legacy = legacyConfig(D, { 'left:bottom': ['d', 'c'] });
  ok('legacy config shows everything', D.every((d) => legacy[d.id].visible));
  ok('legacy order is preserved', ids(legacy, 'left', 'bottom') === 'dc');
  const mig = migrateSidebar({ stripeOrder: {} }, D);
  ok('old layout → pending, nothing hidden', mig.pending && mig.version === 0 && computeShown(D, mig.config, null).size === D.length);
  const cur = migrateSidebar({ stripeConfig: { a: { visible: false, anchor: 'left', group: 'top', order: 0 } }, sidebar: { version: SIDEBAR_VERSION } }, D);
  ok('current layout is not pending and is kept', !cur.pending && cur.config.a.visible === false);
  ok('unpersisted new window is hidden by default', !computeShown(D, cur.config, null).has('b'));
  ok('sanitize drops garbage', Object.keys(sanitizeConfig({ x: 1, y: { visible: 'no' }, z: { visible: true, anchor: 'left', group: 'top', order: 3 } })).join('') === 'z');
  ok('presets only contain registered ids', presetSet('wpf', D).size === 0 && presetSet('all', D).size === D.length);

  const items = Array.from({ length: 5 }, (_, i) => ({ id: `i${i}`, active: i === 4 }));
  const sp = splitOverflow(items, 3);
  ok('overflow keeps order and the active item', sp.kept.map((i) => i.id).join() === 'i0,i1,i4' && sp.overflow.length === 2);
  ok('no overflow when it fits', splitOverflow(items, Infinity).overflow.length === 0);
  ok('capacity: everything fits', stripeCapacity(800, 38, 48, 10) === Infinity);
  ok('capacity: reserves the overflow slot', stripeCapacity(300, 38, 48, 20) === Math.floor(252 / 38) - 1);

  const menu: MenuItem[] = [
    { id: 'h1', label: 'Code', header: true }, { id: 'x', label: 'Structure' }, { id: 'y', label: 'Problems' },
    { id: 'h2', label: 'Tools', header: true }, { id: 'z', label: 'Terminal' },
    { id: 'foot', label: 'Show All', pinned: true, sticky: 'bottom' },
  ];
  const f = filterMenuItems(menu, 'term').map((i) => i.id).join();
  ok('filter drops empty sections, keeps pinned footer', f === 'h2,z,foot');
  ok('empty filter keeps everything', filterMenuItems(menu, ' ').length === menu.length);
  return { passed, failed };
}
