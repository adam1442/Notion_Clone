// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { InspectedPackage } from '@/plugins';
import { makeManifest } from './helpers';

vi.mock('@/plugins', () => ({ PERMISSIONS: ['workspace.read', 'workspace.write', 'process.spawn', 'network.registry', 'ui.statusBar', 'editor.language', 'editor.commands'] }));

import { DialogHost } from '@/features/project/dialogs';
import { showInstallReview, type ReviewDecision } from '../dialogs';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
const qa = (sel: string): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>(sel));
const flush = (): Promise<void> => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const click = (el: Element | null | undefined): Promise<void> => act(async () => { el?.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
const button = (label: string): HTMLButtonElement | undefined => qa('.dialog-footer button').find((b) => b.textContent?.startsWith(label)) as HTMLButtonElement | undefined;

function pkg(patch: Parameters<typeof makeManifest>[0] = {}, readme = '# Readme\n\nHello'): InspectedPackage {
  const manifest = makeManifest({ id: 'acme.demo', displayName: 'Demo Plugin', version: '2.0.0', ...patch });
  return { manifest, files: new Map([['README.md', new TextEncoder().encode(readme)]]), sha256: 'x', warnings: [] };
}

async function open(p: InspectedPackage, over: { existing?: Parameters<typeof showInstallReview>[0]['existing']; allowed?: boolean; run?: (d: ReviewDecision) => Promise<void> } = {}): Promise<{ run: ReturnType<typeof vi.fn>; done: Promise<void> }> {
  const run = vi.fn(over.run ?? (async () => undefined));
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root?.render(createElement(DialogHost)));
  let done!: Promise<void>;
  await act(async () => {
    done = showInstallReview({ pkg: p, existing: over.existing, codePluginsAllowed: over.allowed ?? false, compare: (a, b) => a.localeCompare(b), run });
  });
  return { run, done };
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  URL.createObjectURL = () => 'blob:x';
});

describe('install review dialog', () => {
  it('shows name, publisher, version, tier, the unsigned warning and README, then installs a Tier B package at once', async () => {
    const { run, done } = await open(pkg({ permissions: [] }));
    const text = document.querySelector('.pm-review')?.textContent ?? '';
    expect(text).toContain('Demo Plugin');
    expect(text).toContain('acme');
    expect(text).toContain('v2.0.0');
    expect(text).toContain('Declarative (Tier B)');
    expect(text).toContain('not signed');
    expect(text).toContain('asks for no special permissions');
    expect(document.querySelector('.md h1')?.textContent).toBe('Readme');
    await click(button('Install'));
    await flush();
    expect(run).toHaveBeenCalledWith({ consent: [], enableCodePlugins: false });
    await done;
    expect(document.querySelector('[role=dialog]')).toBeNull();
  });

  it('notes the version it replaces', async () => {
    await open(pkg(), { existing: { version: '1.0.0' } as never });
    expect(document.querySelector('.pm-review')?.textContent).toContain('Replaces the installed version 1.0.0 with 2.0.0.');
    expect(button('Replace and install')).toBeDefined();
  });

  it('Tier C needs consent, and offers (never silently applies) “Allow code plugins”', async () => {
    const { run } = await open(pkg({ kind: 'code', main: 'main.js', permissions: ['workspace.read', 'editor.language'] }), { allowed: false });
    expect(document.querySelector('.pm-perms')?.textContent).toContain('Read files in the open workspace');
    expect(button('Install')?.disabled).toBe(true);
    const boxes = qa('.pm-consent input[type=checkbox]') as HTMLInputElement[];
    expect(boxes).toHaveLength(2);
    await click(boxes[0]);
    expect(button('Install')?.disabled).toBe(true);
    await click(boxes[1]);
    expect(button('Install')?.disabled).toBe(false);
    await click(button('Install'));
    await flush();
    expect(run).toHaveBeenCalledWith({ consent: ['workspace.read', 'editor.language'], enableCodePlugins: true });
  });

  it('stays open and shows an actionable error when the install fails', async () => {
    await open(pkg(), { run: async () => { throw new Error('contributes.languages[0].id: duplicate id'); } });
    await click(button('Install'));
    await flush();
    const error = document.querySelector('.pm-error');
    expect(error?.textContent).toContain('contributes.languages[0].id');
    expect(error?.textContent).toContain('duplicate id');
    expect(error?.textContent).toContain('Copy diagnostics');
    expect(document.querySelector('[role=dialog]')).not.toBeNull();
  });
});
