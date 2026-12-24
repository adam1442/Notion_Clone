// The checker against glslangValidator (see ../oracle.test.ts for how to provide the binary; CI downloads it):
// no accepted program may be flagged, no rejected case may pass, and every catalogued overload must exist.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { diagnosticCatalog } from '../../engine/checker/catalog';
import { analyzeSemantics } from '../../engine/semantic';
import { listFixtures, optionsFor } from '../helpers';
import { NEGATIVE, POSITIVE } from './cases';
import { oracleShaders } from './oracleShaders';
import { build, problems } from './support';
import type { Setup } from './support';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../../..');
const validator = [process.env.GLSLANG_VALIDATOR, path.join(root, 'tools-cache/bin/glslangValidator')].find((file) => file && fs.existsSync(file)) ?? null;

const FLAGS: Record<string, string> = { vertex: 'vert', fragment: 'frag', compute: 'comp', geometry: 'geom', raygen: 'rgen' };

function compile(text: string, stage: string, vulkan: boolean): { accepted: boolean; output: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'glslang-'));
  try {
    const file = path.join(dir, `input.${stage}`);
    fs.writeFileSync(file, text);
    const args = ['-S', stage, ...(vulkan ? ['-V', '--target-env', 'vulkan1.2'] : []), file];
    const result = spawnSync(validator as string, args, { cwd: dir, encoding: 'utf8', timeout: 60000 });
    return { accepted: result.status === 0, output: `${result.stdout}${result.stderr}` };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const source = (text: string, setup: Setup | undefined) => compile(build(text.replace('§', ''), setup).text, FLAGS[setup?.stage ?? 'fragment'], setup?.api === 'vulkan');

describe.each(listFixtures('valid'))('semantic check of valid fixture $name', (fixture) => {
  it('has no errors', () => {
    const model = analyzeSemantics(fixture.text, optionsFor(fixture, 'valid'));
    expect(problems(model)).toEqual([]);
  });
});

/** Cases where this engine is deliberately stricter than, or different from, glslang. */
const DIFFERENT: Record<string, string> = {
  'missing main': 'glslang reports a missing entry point only when linking',
  'matrix covers several locations': 'OpenGL lets vertex attributes alias; this engine only warns there',
  'uniform block too large': 'a warning about guaranteed limits',
  'direct recursion': 'glslang detects recursion only when linking',
  'gl_FragColor mixed with out': 'glslang detects the mix only when linking',
};

describe.skipIf(validator === null)('glslang agrees with the checker', () => {
  const rejected = NEGATIVE.filter(([name, code]) => diagnosticCatalog().get(code)?.severity === 'error' && !(name in DIFFERENT));

  it.each(rejected)('rejects: %s (%s)', (_name, _code, text, setup) => {
    expect(source(text, setup).accepted).toBe(false);
  });

  // An include fragment is not a complete shader.
  it.each(POSITIVE.filter(([name]) => !name.startsWith('include fragment')))('accepts: %s', (_name, text, setup) => {
    const whole = /void\s+main\b/.test(text) ? text : `${text}void main() {}\n`;
    const verdict = source(whole, setup);
    expect(verdict.accepted, verdict.output).toBe(true);
  });

  it.each(oracleShaders().map((s) => [s.name, s] as const))('has every %s overload of the catalog', (_name, shader) => {
    const verdict = compile(shader.text, shader.stage, shader.vulkan);
    const bad = [...verdict.output.matchAll(/ERROR: \S*?:(\d+): (.*)/g)].map((m) => `${shader.lines.get(Number(m[1])) ?? `line ${m[1]}`} — ${m[2]}`);
    expect(bad.slice(0, 25)).toEqual([]);
    expect(verdict.accepted, verdict.output.slice(0, 2000)).toBe(true);
  });
});
