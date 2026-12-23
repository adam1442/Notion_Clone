// The editor-neutral language service. Every function takes a `SemanticModel` (see ../semantic.ts) and returns
// plain data; documented in docs/plugins/glsl/SERVICE.md.
export { analyzeSemantics } from '../semantic';
export type { SemanticModel, SemanticOptions } from '../semantic';
export { explain, diagnosticCatalog } from '../checker/catalog';
export type { DiagnosticInfo, SeveritySetting } from '../checker/catalog';
export { applyEdits } from './common';
export type { Range, TextEdit } from './common';
export { completionsAt, nextBinding, nextLocation } from './completion';
export type { CompletionItem, CompletionKind, CompletionOptions, CompletionResult } from './completion';
export { hoverAt, signatureAt } from './hover';
export type { Hover, SignatureHelp, SignatureInformation } from './hover';
export * from './navigation';
export { semanticTokens, TOKEN_MODIFIERS, TOKEN_TYPES } from './semanticTokens';
export type { SemanticToken, SemanticTokens, TokenModifier, TokenType } from './semanticTokens';
export { colorPresentations, colors, inlayHints } from './hints';
export type { ColorDecorator, InlayHint, InlayOptions } from './hints';
export { codeActions, convertToModern, portFromEs, portToEs, portToVulkan, renumberLocations, sortUniforms } from './actions';
export type { CodeAction } from './actions';
export { quickFixes } from './fixes';
export { DEFAULT_FORMAT, format, formatEdits, formatOnType, formatRange, optionsFromEditorConfig } from './format';
export type { FormatOptions } from './format';
export { analyzeProgram } from './program';
export type { ProgramDiagnostic } from './program';
