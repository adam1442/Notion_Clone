import { describe, expect, it } from 'vitest';
import { buildDiagnostics, maskUserPaths, splitIssue } from '../diagnostics';
import { describeFeatures } from '../features';
import { badgesFor, formatBytes, hashString, initials, isLocked, permissionText, tileColor, TILE_LIGHTNESS, TILE_SATURATION } from '../presentation';
import { makeManifest, makeRecord } from './helpers';
import { PERMISSIONS } from '@/plugins/api/types';

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const sat = s / 100;
  const light = l / 100;
  const k = (n: number): number => (n + h / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const f = (n: number): number => light - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}
const luminance = ([r, g, b]: [number, number, number]): number => {
  const lin = (v: number): number => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};

describe('icon fallback tile', () => {
  it('builds initials from one or two words, Unicode-safe', () => {
    expect(initials('Hello World')).toBe('HW');
    expect(initials('glsl')).toBe('GL');
    expect(initials('kekenik.shader-tools')).toBe('KS');
    expect(initials('افزونه شیدر')).toBe('اش');
    expect(initials('   ')).toBe('?');
  });

  it('is deterministic per id and spreads ids over the hues', () => {
    expect(tileColor('acme.hello')).toEqual(tileColor('acme.hello'));
    const hues = new Set(Array.from({ length: 60 }, (_, i) => tileColor(`vendor.plugin${i}`).hue));
    expect(hues.size).toBeGreaterThan(30);
    expect(hashString('a')).not.toBe(hashString('b'));
  });

  it('keeps white text readable (≥ 4.5:1) for every possible hue', () => {
    for (let hue = 0; hue < 360; hue++) {
      const lum = luminance(hslToRgb(hue, TILE_SATURATION, TILE_LIGHTNESS));
      expect(1.05 / (lum + 0.05), `hue ${hue}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('badges', () => {
  it('shows the relevant ones in a stable order', () => {
    const p = makeRecord({ status: 'error', enabled: false, requiresReload: true, manifest: { preview: true } });
    expect(badgesFor(p, true).map((b) => b.id)).toEqual(['preview', 'update', 'error', 'reload', 'disabled']);
    expect(badgesFor(makeRecord({ manifest: { kind: 'builtin' } }), false).map((b) => b.id)).toEqual(['builtin']);
    expect(badgesFor(makeRecord({ status: 'incompatible', enabled: true }), false).map((b) => b.id)).toEqual(['incompatible']);
  });

  it('locks only core built-ins', () => {
    expect(isLocked(makeRecord({ manifest: { kind: 'builtin', core: true } }))).toBe(true);
    expect(isLocked(makeRecord({ manifest: { kind: 'builtin', core: false } }))).toBe(false);
    expect(isLocked(makeRecord())).toBe(false);
  });
});

describe('formatting and permissions', () => {
  it('formats sizes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(formatBytes(-1)).toBe('—');
  });

  it('describes every permission in plain language', () => {
    for (const p of PERMISSIONS) expect(permissionText(p).length).toBeGreaterThan(10);
  });
});

describe('features', () => {
  it('is generated from contributes', () => {
    const manifest = makeManifest({
      contributes: {
        languages: [{ id: 'glsl', label: 'GLSL', extensions: ['.glsl', '.vert'] }],
        commands: [{ id: 'acme.hello.say', title: 'Say Hello', category: 'Hello' }],
        keybindings: [{ command: 'acme.hello.say', key: 'Ctrl+Alt+H' }],
        configuration: { properties: { 'acme.hello.name': { type: 'string', default: '', description: 'Who to greet' } } },
        statusBarItems: [{ id: 's', text: 'Hi' }],
      },
    });
    const groups = describeFeatures(manifest);
    expect(groups.map((g) => g.id)).toEqual(['languages', 'commands', 'settings', 'statusBar']);
    expect(groups[0].items[0]).toEqual({ title: 'GLSL', detail: '.glsl, .vert' });
    expect(groups[1].items[0].detail).toBe('acme.hello.say  ·  Ctrl+Alt+H');
    expect(describeFeatures(makeManifest())).toEqual([]);
  });
});

describe('diagnostics', () => {
  it('masks user names in Windows, Linux and macOS paths', () => {
    expect(maskUserPaths('at C:\\Users\\Adam\\AppData\\x.js')).toBe('at C:\\Users\\<user>\\AppData\\x.js');
    expect(maskUserPaths('C:/Users/علی/data')).toBe('C:/Users/<user>/data');
    expect(maskUserPaths('/home/adam/x and /Users/bob/y')).toBe('/home/<user>/x and /Users/<user>/y');
    expect(maskUserPaths('D:\\Projects\\app')).toBe('D:\\Projects\\app');
  });

  it('builds a report without leaking paths', () => {
    const text = buildDiagnostics({ record: makeRecord({ lastError: 'failed in C:\\Users\\Adam\\x.js' }), appVersion: '1.2.3' });
    expect(text).toContain('App version: 1.2.3');
    expect(text).toContain('Plugin: acme.hello');
    expect(text).toContain('<user>');
    expect(text).not.toContain('Adam');
  });

  it('splits manifest issues into location and text', () => {
    expect(splitIssue('contributes.languages[0].id: must be lower-case')).toEqual({ where: 'contributes.languages[0].id', text: 'must be lower-case' });
    expect(splitIssue('plugin.json: unexpected token')).toEqual({ where: 'plugin.json', text: 'unexpected token' });
    expect(splitIssue('something broke')).toEqual({ text: 'something broke' });
  });
});
