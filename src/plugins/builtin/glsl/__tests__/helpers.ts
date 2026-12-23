// Shared helpers of the GLSL engine test suites.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze, inferStage } from '../engine';
import type { AnalysisResult, AnalyzeOptions, Diagnostic, IncludeResolver } from '../engine';

const here = path.dirname(fileURLToPath(import.meta.url));
export const FIXTURE_ROOT = path.resolve(here, '../__fixtures__');

export interface Fixture {
  name: string;
  file: string;
  text: string;
}

export function listFixtures(kind: 'valid' | 'invalid'): Fixture[] {
  const dir = path.join(FIXTURE_ROOT, kind);
  return fs
    .readdirSync(dir)
    .filter((name) => !name.startsWith('_') && fs.statSync(path.join(dir, name)).isFile())
    .sort()
    .map((name) => ({ name, file: path.join(dir, name), text: fs.readFileSync(path.join(dir, name), 'utf8') }));
}

/** Resolves includes from a folder; also accepts `foo.glsl` for a fixture called `NN-foo.glsl`. */
export function folderResolver(dir: string): IncludeResolver {
  return (requester, requested) => {
    const direct = path.join(dir, requested);
    let file: string | null = fs.existsSync(direct) && fs.statSync(direct).isFile() ? direct : null;
    if (file === null) {
      const match = fs.readdirSync(dir).find((name) => name.endsWith(`-${requested}`));
      file = match ? path.join(dir, match) : null;
    }
    if (file === null) {
      return null;
    }
    return { id: path.basename(file), text: fs.readFileSync(file, 'utf8') };
  };
}

export function optionsFor(fixture: Fixture, kind: 'valid' | 'invalid'): AnalyzeOptions {
  const stage = inferStage(fixture.name, fixture.text).stage;
  return {
    documentKey: fixture.name,
    target: { api: fixture.name.includes('-vk-') ? 'vulkan' : undefined, stage },
    resolver: folderResolver(path.join(FIXTURE_ROOT, kind)),
  };
}

export function errorsOf(result: { diagnostics: readonly Diagnostic[] }): Diagnostic[] {
  return result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error' || diagnostic.severity === 'warning');
}

export function formatDiagnostic(result: AnalysisResult, diagnostic: Diagnostic): string {
  const position = result.source.positionAt(diagnostic.range.start);
  return `${diagnostic.code}@${position.line + 1}:${position.column + 1}`;
}

/** Tiny deterministic PRNG (mulberry32) so fuzz failures can be replayed from the seed. */
export function prng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export { analyze };
