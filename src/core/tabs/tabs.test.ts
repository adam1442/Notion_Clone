import { describe, expect, it } from 'vitest';
import {
  activate,
  activeTab,
  back,
  canGoBack,
  canGoForward,
  closeTab,
  createTabs,
  currentPath,
  cycle,
  forward,
  moveTab,
  openTab,
  pageIdOfPath,
  parseTabs,
  pruneMissing,
  setPinned,
  setSplit,
  visit,
} from './tabs';

describe('tabs model', () => {
  it('keeps an independent back/forward history per tab', () => {
    let s = createTabs('/p/a', 'one');
    s = visit(s, '/p/b');
    s = openTab(s, '/p/x', { id: 'two' });
    s = visit(s, '/p/y');
    expect(currentPath(activeTab(s))).toBe('/p/y');
    s = back(s);
    expect(currentPath(activeTab(s))).toBe('/p/x');
    s = activate(s, 'one');
    expect(currentPath(activeTab(s))).toBe('/p/b');
    s = back(s);
    expect(currentPath(activeTab(s))).toBe('/p/a');
    expect(canGoBack(activeTab(s))).toBe(false);
    expect(canGoForward(activeTab(s))).toBe(true);
    s = forward(s);
    expect(currentPath(activeTab(s))).toBe('/p/b');
  });

  it('visiting truncates forward history and ignores the current entry', () => {
    let s = createTabs('/p/a');
    s = visit(visit(s, '/p/b'), '/p/c');
    s = back(back(s));
    expect(visit(s, '/p/a')).toEqual(s);
    s = visit(s, '/p/z');
    expect(activeTab(s).entries).toEqual(['/p/a', '/p/z']);
  });

  it('closing the active tab activates a neighbour; the last tab resets to Home', () => {
    let s = createTabs('/p/a', 'a');
    s = openTab(s, '/p/b', { id: 'b' });
    s = openTab(s, '/p/c', { id: 'c' });
    s = closeTab(s, 'c');
    expect(s.activeId).toBe('b');
    s = closeTab(closeTab(s, 'b'), 'a');
    expect(s.tabs).toHaveLength(1);
    expect(currentPath(activeTab(s))).toBe('/');
  });

  it('pinned tabs stay first, also when moving', () => {
    let s = createTabs('/p/a', 'a');
    s = openTab(s, '/p/b', { id: 'b' });
    s = openTab(s, '/p/c', { id: 'c' });
    s = setPinned(s, 'c', true);
    expect(s.tabs.map((t) => t.id)).toEqual(['c', 'a', 'b']);
    s = moveTab(s, 0, 2);
    expect(s.tabs.map((t) => t.id)).toEqual(['c', 'a', 'b']);
    s = moveTab(s, 2, 1);
    expect(s.tabs.map((t) => t.id)).toEqual(['c', 'b', 'a']);
  });

  it('cycles with wrap-around in both directions', () => {
    let s = createTabs('/a', 'a');
    s = openTab(s, '/b', { id: 'b' });
    expect(cycle(s, 1).activeId).toBe('a');
    expect(cycle(s, -1).activeId).toBe('a');
    expect(cycle(cycle(s, -1), -1).activeId).toBe('b');
  });

  it('prunes entries and split panes whose page is gone', () => {
    let s = createTabs('/p/a', 'a');
    s = visit(visit(s, '/p/gone'), '/p/b');
    s = setSplit(s, 'a', '/p/gone');
    const pruned = pruneMissing(s, (path) => path !== '/p/gone');
    expect(activeTab(pruned).entries).toEqual(['/p/a', '/p/b']);
    expect(currentPath(activeTab(pruned))).toBe('/p/b');
    expect(activeTab(pruned).split).toBeNull();
  });

  it('parses persisted state defensively', () => {
    expect(parseTabs('nonsense', '/p/z').tabs).toHaveLength(1);
    const parsed = parseTabs(
      { tabs: [{ id: 't', entries: ['/p/a', 5, 'x'], index: 99, pinned: true }], activeId: 'missing' },
      '/',
    );
    expect(parsed.tabs[0]?.entries).toEqual(['/p/a']);
    expect(parsed.tabs[0]?.index).toBe(0);
    expect(parsed.activeId).toBe('t');
  });

  it('extracts page ids from paths', () => {
    expect(pageIdOfPath('/p/abc')).toBe('abc');
    expect(pageIdOfPath('/my-day')).toBeNull();
  });
});
