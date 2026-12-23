// Shared helpers of the semantic and service test suites.
import { analyzeSemantics } from '../../engine/semantic';
import type { SemanticModel, SemanticOptions } from '../../engine/semantic';
import type { ShaderApi, ShaderStage } from '../../engine';

export interface Setup {
  stage?: ShaderStage;
  api?: ShaderApi;
  /** `#version` line added in front; `''` adds nothing. */
  version?: string;
  options?: SemanticOptions;
}

export function build(source: string, setup: Setup = {}): { model: SemanticModel; text: string; shift: number } {
  const version = setup.version ?? (setup.api === 'vulkan' ? '450' : '460 core');
  const header = version ? `#version ${version}\n` : '';
  const text = header + source;
  const model = analyzeSemantics(text, { documentKey: 'test.glsl', ...setup.options, target: { api: setup.api, stage: setup.stage ?? 'fragment' } });
  return { model, text, shift: header.length };
}

/** Removes the `$|$` cursor marker and analyses the rest. */
export function atCursor(source: string, setup: Setup = {}): { model: SemanticModel; text: string; offset: number } {
  const index = source.indexOf('$|$');
  if (index < 0) {
    throw new Error('missing $|$ marker');
  }
  const { model, text, shift } = build(source.slice(0, index) + source.slice(index + 3), setup);
  return { model, text, offset: index + shift };
}

export const problems = (model: SemanticModel): string[] =>
  model.diagnostics.filter((d) => d.severity === 'error' || d.severity === 'warning').map((d) => `${d.code} ${d.message}`);

export const main = (body: string): string => `void main() {\n${body}\n}\n`;
