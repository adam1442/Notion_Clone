// Front-end + checker: the model every language-service feature works on.
import { check, applySeverity } from './checker/check';
import type { CheckOptions } from './checker/check';
import type { CheckContext } from './checker/context';
import { sortDiagnostics } from './diagnostics';
import type { Diagnostic } from './diagnostics';
import { analyze } from './index';
import type { AnalysisResult, AnalyzeOptions } from './index';
import { inferStage } from './stage';

export interface SemanticOptions extends AnalyzeOptions, CheckOptions {}

export interface SemanticModel {
  text: string;
  analysis: AnalysisResult;
  semantic: CheckContext;
  /** Front-end and semantic diagnostics with the configured severities applied. */
  diagnostics: Diagnostic[];
}

/** Analyses a document. The stage comes from the options, else from the file name, `#pragma` or content. */
export function analyzeSemantics(text: string, options: SemanticOptions = {}): SemanticModel {
  const stage = options.target?.stage ?? inferStage(options.documentKey ?? '', text).stage;
  const analysis = analyze(text, { ...options, target: { ...options.target, stage } });
  const semantic = check(analysis, analysis.target, options);
  const all = sortDiagnostics([...analysis.diagnostics, ...semantic.diagnostics]);
  return { text, analysis, semantic, diagnostics: applySeverity(withoutShaderToyInputs(text, all), options.severity) };
}

/** Uniforms that ShaderToy (and the live preview's wrapper) declare on the shader's behalf. */
const SHADERTOY_INPUT = /'i(Resolution|Time|TimeDelta|Frame|FrameRate|Mouse|Date|SampleRate|ChannelTime|ChannelResolution|Channel[0-3])'/;

/** A `mainImage` file without `main` is a ShaderToy shader: its implicit inputs are not mistakes. */
function withoutShaderToyInputs<T extends { code: string; message: string }>(text: string, diagnostics: T[]): T[] {
  if (!/\bvoid\s+mainImage\s*\(/.test(text) || /\bvoid\s+main\s*\(/.test(text)) return diagnostics;
  return diagnostics.filter((d) => !(d.code === 'GLSL2020' && SHADERTOY_INPUT.test(d.message)));
}
