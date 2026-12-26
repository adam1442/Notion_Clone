// @vitest-environment jsdom
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Finding } from '@/features/profiler/host/insightsQueries';
import { articleFor, groupFindings } from '@/features/profiler/insights/insightsModel';
import { ARTICLES, loadArticle } from '@/features/profiler/learn/articles';
import { pickTip, TIPS } from '@/features/profiler/onboarding/tips';
import { Tour } from '@/features/profiler/onboarding/Tour';
import { TOUR_KEY, TOUR_LENGTH, useTour } from '@/features/profiler/onboarding/tourStore';
import { createPlayground, frameworkFor, playgroundFiles } from '@/features/profiler/playground/playground';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => { localStorage.clear(); useTour.setState({ step: null }); });

describe('first-run tour', () => {
  it('has at most 4 steps, shows once and can be re-opened', () => {
    expect(TOUR_LENGTH).toBeLessThanOrEqual(4);
    const t = useTour.getState;
    t().startIfFirstRun();
    expect(t().step).toBe(0);
    t().back();
    expect(t().step).toBe(0);
    for (let i = 0; i < TOUR_LENGTH; i++) t().next();
    expect(t().step).toBeNull();
    expect(localStorage.getItem(TOUR_KEY)).toBe('seen');
    t().startIfFirstRun();
    expect(t().step).toBeNull();
    t().start();
    expect(t().step).toBe(0);
  });

  describe('card', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    afterEach(() => act(() => root.render(null)));
    it('is a named dialog with Next and Skip buttons; Skip closes it', () => {
      act(() => { useTour.getState().start(); root.render(createElement(Tour)); });
      expect(host.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBeTruthy();
      const buttons = [...host.querySelectorAll('button')];
      expect(buttons.map((b) => b.textContent)).toEqual(['Next', 'Skip tour']);
      act(() => buttons[1].click());
      expect(host.querySelector('[role="dialog"]')).toBeNull();
    });
  });
});

describe('tips', () => {
  it('has at least 20 unique short tips', () => {
    expect(TIPS.length).toBeGreaterThanOrEqual(20);
    expect(new Set(TIPS.map((t) => t.id)).size).toBe(TIPS.length);
    for (const t of TIPS) expect(t.text.length, t.id).toBeLessThan(90);
  });
  it('rotates, wraps and skips dismissed tips', () => {
    expect(pickTip({ index: 0, dismissed: [] })?.tip.id).toBe(TIPS[0].id);
    expect(pickTip({ index: TIPS.length, dismissed: [] })?.index).toBe(0);
    expect(pickTip({ index: 0, dismissed: [TIPS[0].id] })?.tip.id).toBe(TIPS[1].id);
    expect(pickTip({ index: 0, dismissed: TIPS.map((t) => t.id) })).toBeNull();
  });
});

describe('insights page model', () => {
  const f = (id: string, severity: Finding['severity'], impactScore: number, groupLeadId: string | null = null) => ({ id, severity, impactScore, groupLeadId }) as Finding;
  it('groups by severity, orders by impact and folds grouped findings', () => {
    const g = groupFindings([f('w', 'warning', 10), f('a', 'critical', 50), f('b', 'critical', 90), f('c', 'warning', 80, 'a'), f('h', 'good', 0)]);
    expect(g.problems.map((x) => x.id)).toEqual(['b', 'a']);
    expect(g.warnings.map((x) => x.id)).toEqual(['w']);
    expect(g.healthy.map((x) => x.id)).toEqual(['h']);
  });
  it('maps every learn key to an existing article', () => {
    for (const k of ['leak', 'ui-thread', 'gc', 'alloc', 'cpu', 'other']) expect(ARTICLES.map((a) => a.id)).toContain(articleFor(k));
  });
});

describe('learn articles', () => {
  it('all load, stay under 120 KB together and only use bundled images and small SVGs', async () => {
    let bytes = 0;
    for (const a of ARTICLES) {
      const { text, images } = await loadArticle(a.id);
      expect(text.startsWith(`# ${a.title}`), a.id).toBe(true);
      bytes += text.length + Object.values(images).join('').length;
      for (const url of Object.values(images)) {
        expect(url.length).toBeLessThan(2 * 1024);
      }
      for (const [, p] of text.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) expect(images[p], p).toBeTruthy();
    }
    expect(bytes).toBeLessThan(120 * 1024);
  });
});

describe('playground', () => {
  it('writes a complete solution, never over an existing folder, with the chosen framework', async () => {
    const written = new Map<string, Uint8Array>();
    let exists = false;
    const fsx = { stat: async () => (exists ? {} : null), mkdir: async () => undefined, writeBytes: async (p: string, b: Uint8Array) => void written.set(p, b) };
    const made = await createPlayground('C:\\پروژه\\', 'net10.0', fsx);
    expect(made.solution).toBe('C:/پروژه/ProfilerPlayground/ProfilerPlayground.slnx');
    expect(written.has(made.solution)).toBe(true);
    const csproj = new TextDecoder().decode(written.get(`${made.dir}/ProfilerPlayground.csproj`));
    expect(csproj).toContain('net10.0-windows');
    expect(csproj).not.toContain('PackageReference');
    for (const b of written.values()) expect(b[0]).not.toBe(0xef); // no BOM
    exists = true;
    await expect(createPlayground('C:/x', 'net8.0', fsx)).rejects.toMatchObject({ code: 'E_EXISTS' });
  });
  it('ships every file of the template and every scenario is planted, listed and has a fix', async () => {
    const files = await playgroundFiles('net8.0');
    const dir = path.join(process.cwd(), 'templates/profiler-playground');
    const onDisk = fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((p) => fs.statSync(path.join(dir, p)).isFile() && !/^(bin|obj)/.test(p)).map((p) => p.replace(/\\/g, '/'));
    expect(files.map((f) => f.path).filter((p) => p !== '.gitignore').sort()).toEqual(onDisk.sort());
    const list = files.find((f) => f.path === 'Scenarios/ScenarioList.cs')!.text;
    const readme = files.find((f) => f.path === 'Scenarios/README.md')!.text;
    const ids = [...list.matchAll(/new\("([a-z-]+)"/g)].map((m) => m[1]);
    expect(ids).toHaveLength(7);
    for (const id of ids) expect(readme).toContain(`| \`${id}\` |`);
    const planted = files.filter((f) => f.text.includes('// PLANTED PROBLEM:'));
    expect(planted).toHaveLength(6);
    for (const f of planted) expect(f.text, f.path).toContain('FIX');
  });
  it('picks net10 only when an SDK for it is installed', () => {
    expect(frameworkFor(['net8.0'])).toBe('net8.0');
    expect(frameworkFor(['net8.0', 'net10.0'])).toBe('net10.0');
  });
});

describe('contrast', () => {
  it('every --prof-* role passes in the built-in themes', () => {
    const out = execFileSync(process.execPath, ['scripts/contrast-audit.mjs'], { encoding: 'utf8' });
    expect(out).toContain('PROFILER ALL PASS');
  });
});
