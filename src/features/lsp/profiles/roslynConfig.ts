import { useSettings } from '@/state/settings.store';
import { codeLensGate, getCodeLensSettings } from '@/features/codelens/settings';
import { getInlaySettings, inlayGate } from '@/features/inlay/settings';
import type { LspSettings } from '../settings';

/**
 * Roslyn LS configuration keys (ALL key strings live here).
 * Section names are `<csharp|visual_basic>|<group>.<option>` for per-language options (Roslyn generates them in
 * DidChangeConfigurationNotificationHandler.GenerateFullNameForOption: `{group}.{configName}`, prefixed with the language).
 * Verified against the Roslyn source (handler) and the documented csharp|inlay_hints keys (Zed docs / vscode-csharp mapping).
 * ⏭ `code_lens.*` keys follow the vscode-csharp mapping and are NOT verified against a running server — check the
 * “Configuration requests” table in Language Features diagnostics on the device.
 */
export function roslynOptions(s: LspSettings, loadsProjects = false): Record<string, unknown> {
  const i = getInlaySettings();
  const lens = getCodeLensSettings();
  const values = useSettings.getState().values;
  const hints = inlayGate(i, 0, values).on;
  const lensOn = codeLensGate(lens, 0, values).on;
  const param = hints && i.paramNames;
  const scope = s.analysisScope;
  return {
    'background_analysis.dotnet_analyzer_diagnostics_scope': s.analyzerDiagnostics ? scope : 'none',
    'background_analysis.dotnet_compiler_diagnostics_scope': scope,
    'completion.dotnet_show_name_completion_suggestions': true,
    'completion.dotnet_provide_regex_completions': true,
    'completion.dotnet_show_completion_items_from_unimported_namespaces': s.completionUnimportedTypes,
    'completion.dotnet_trigger_completion_in_argument_lists': true,
    'highlighting.dotnet_highlight_related_json_components': true,
    'highlighting.dotnet_highlight_related_regex_components': true,
    'inlay_hints.dotnet_enable_inlay_hints_for_parameters': param,
    'inlay_hints.dotnet_enable_inlay_hints_for_literal_parameters': param && i.paramLiterals,
    'inlay_hints.dotnet_enable_inlay_hints_for_indexer_parameters': param && i.paramIndexers,
    'inlay_hints.dotnet_enable_inlay_hints_for_object_creation_parameters': param && i.paramObjectCreation,
    'inlay_hints.dotnet_enable_inlay_hints_for_other_parameters': param && i.paramOther,
    'inlay_hints.dotnet_suppress_inlay_hints_for_parameters_that_differ_only_by_suffix': i.suppressSuffix,
    'inlay_hints.dotnet_suppress_inlay_hints_for_parameters_that_match_argument_name': i.suppressSameName,
    'inlay_hints.dotnet_suppress_inlay_hints_for_parameters_that_match_method_intent': i.suppressIntent,
    'inlay_hints.csharp_enable_inlay_hints_for_types': hints && (i.typeVar || i.typeLambda || i.typeImplicitNew || i.typeCollection),
    'inlay_hints.csharp_enable_inlay_hints_for_implicit_variable_types': hints && i.typeVar,
    'inlay_hints.csharp_enable_inlay_hints_for_lambda_parameter_types': hints && i.typeLambda,
    'inlay_hints.csharp_enable_inlay_hints_for_implicit_object_creation': hints && i.typeImplicitNew,
    'inlay_hints.csharp_enable_inlay_hints_for_collection_expressions': hints && i.typeCollection,
    'code_lens.dotnet_enable_references_code_lens': lensOn && lens.references,
    'code_lens.dotnet_enable_tests_code_lens': lensOn && lens.tests,
    'symbol_search.dotnet_search_reference_assemblies': true,
    'formatting.dotnet_organize_imports_on_format': s.organizeImportsOnFormat,
    'navigation.dotnet_navigate_to_decompiled_sources': useSettings.getState().values['decompile.serverFirst'] !== false,
    'auto_insert.dotnet_enable_auto_insert': true,
    'projects.dotnet_enable_automatic_restore': true,
    // With real projects loaded, a `.cs` file must not become its own file-based program (virtual project + extra restore).
    // Left unanswered (server default: on) otherwise, so loose / scratch files keep working in plain folders.
    ...(loadsProjects ? { 'projects.dotnet_enable_file_based_programs': false } : {}),
  };
}

/** `csharp|inlay_hints.x` / `dotnet|…` / plain `inlay_hints.x` → option key. */
export const stripLanguagePrefix = (section: string): string => section.replace(/^(csharp|dotnet|visual_basic)\|/, '');
