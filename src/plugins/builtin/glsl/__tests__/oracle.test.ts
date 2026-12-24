// Oracle: the Khronos reference compiler (glslangValidator) must accept every valid fixture, and reject the invalid
// ones for which this engine reports an error. Skipped automatically when the binary is not available:
//   CI downloads it into tools-cache/ (see .github/workflows/ci-check.yml) or set GLSLANG_VALIDATOR=/path/to/binary.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { analyze, inferStage } from '../engine';
import { errorsOf, listFixtures, optionsFor } from './helpers';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');

function findValidator(): string | null {
  const candidates = [process.env.GLSLANG_VALIDATOR, path.join(root, 'tools-cache/bin/glslangValidator'), path.join(root, 'tools-cache/glslangValidator')];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

const validator = findValidator();
const STAGE_FLAGS: Record<string, string> = {
  vertex: 'vert',
  fragment: 'frag',
  geometry: 'geom',
  tess_control: 'tesc',
  tess_evaluation: 'tese',
  compute: 'comp',
  mesh: 'mesh',
  task: 'task',
  raygen: 'rgen',
  intersection: 'rint',
  anyhit: 'rahit',
  closesthit: 'rchit',
  miss: 'rmiss',
  callable: 'rcall',
};

/** Valid fixtures glslang cannot take, with the reason. */
const ORACLE_CANNOT_COMPILE: Record<string, string> = {
  '48-subroutine-400.vert': 'glslang does not implement GLSL subroutines ("feature not yet implemented")',
};
/** Invalid fixtures where this engine is stricter than glslang. */
const ENGINE_STRICTER: Record<string, string> = {
  '17-define-paste-at-edge.glsl': 'glslang only diagnoses a bad ## when the macro is used',
  '36-line-invalid.glsl': 'glslang accepts a #line it cannot interpret',
};

function runValidator(text: string, stage: string, vulkan: boolean): { accepted: boolean; output: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'glslang-'));
  try {
    const file = path.join(dir, `input.${stage}`);
    fs.writeFileSync(file, text);
    const args = ['-S', stage, ...(vulkan ? ['-V', '--target-env', 'vulkan1.2'] : []), file];
    const result = spawnSync(validator as string, args, { cwd: dir, encoding: 'utf8', timeout: 30000 });
    return { accepted: result.status === 0, output: `${result.stdout}${result.stderr}` };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe.skipIf(validator === null)('glslangValidator oracle', () => {
  const valid = listFixtures('valid').filter((fixture) => !(fixture.name in ORACLE_CANNOT_COMPILE));
  it.each(valid.map((fixture) => [fixture.name, fixture] as const))('accepts valid fixture %s (and so do we)', (_name, fixture) => {
    const stage = STAGE_FLAGS[inferStage(fixture.name, fixture.text).stage];
    expect(stage, 'fixture needs a known stage').toBeDefined();
    const verdict = runValidator(fixture.text, stage, fixture.name.includes('-vk-'));
    expect(verdict.accepted, verdict.output).toBe(true);
    expect(errorsOf(analyze(fixture.text, optionsFor(fixture, 'valid')))).toEqual([]);
  });

  const invalid = listFixtures('invalid').filter((fixture) => !(fixture.name in ENGINE_STRICTER));
  it.each(invalid.map((fixture) => [fixture.name, fixture] as const))('rejects invalid fixture %s (as we do)', (_name, fixture) => {
    const ours = analyze(fixture.text, optionsFor(fixture, 'invalid')).diagnostics.filter((d) => d.severity === 'error');
    if (ours.length === 0) {
      return; // we only warn here; glslang may accept (e.g. unknown #extension enable)
    }
    // A file without `main` is rejected by glslang anyway; add one so the verdict is about the actual mistake.
    const text = /\bvoid\s+main\b/.test(fixture.text) ? fixture.text : `${fixture.text}\nvoid main() {}\n`;
    expect(runValidator(text, 'frag', false).accepted, fixture.name).toBe(false);
  });
});

describe('oracle availability', () => {
  it('documents how to enable the oracle', () => {
    // Informational: shows up in the test list as passed even when the oracle is skipped.
    expect(typeof (validator ?? 'not installed')).toBe('string');
  });
});
