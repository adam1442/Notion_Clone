import { ALL_OPTIONS } from './catalog';
import { addSection, parseEc, setKey, setRoot } from './ecModel';
import { STARTER_RULES, renderRule } from './ecNaming';

export interface PresetSection { glob: string; entries: [string, string][] }
export interface Preset { id: string; title: string; description: string; root: boolean; sections: PresetSection[] }

const CS = '*.cs';
const DOTNET = '*.{cs,vb}';

function documentedDefaults(): PresetSection[] {
  const general: [string, string][] = [['indent_style', 'space'], ['indent_size', '4'], ['insert_final_newline', 'true'], ['trim_trailing_whitespace', 'true']];
  const dn: [string, string][] = [];
  const cs: [string, string][] = [];
  for (const o of ALL_OPTIONS) {
    if (!o.def || o.page === 'general') continue;
    const v = o.sev ? `${o.def}:silent` : o.def;
    (o.key.startsWith('csharp_') ? cs : dn).push([o.key, v]);
  }
  return [{ glob: '*', entries: general }, { glob: DOTNET, entries: dn }, { glob: CS, entries: cs }];
}

const namingEntries = (): [string, string][] =>
  STARTER_RULES.flatMap((r) => renderRule(r.rule, r.symbols, r.style).split('\n').map((l): [string, string] => { const i = l.indexOf(' = '); return [l.slice(0, i), l.slice(i + 3)]; }));

export const PRESETS: Preset[] = [
  {
    id: 'microsoft', title: 'Microsoft defaults', root: true,
    description: 'Every option of the catalog that has a documented IDE default, written with “silent” severity (documented defaults – nothing is enforced).',
    sections: documentedDefaults(),
  },
  {
    id: 'strict', title: 'Strict', root: true,
    description: 'Warnings for style rules: file-scoped namespaces, braces, usings outside, readonly fields, explicit accessibility, no unused parameters; UTF-8, LF, final newline.',
    sections: [
      { glob: '*', entries: [['charset', 'utf-8'], ['end_of_line', 'lf'], ['indent_style', 'space'], ['indent_size', '4'], ['insert_final_newline', 'true'], ['trim_trailing_whitespace', 'true']] },
      { glob: DOTNET, entries: [['dotnet_sort_system_directives_first', 'true'], ['dotnet_style_qualification_for_field', 'false:warning'], ['dotnet_style_qualification_for_property', 'false:warning'], ['dotnet_style_qualification_for_method', 'false:warning'], ['dotnet_style_qualification_for_event', 'false:warning'], ['dotnet_style_predefined_type_for_locals_parameters_members', 'true:warning'], ['dotnet_style_predefined_type_for_member_access', 'true:warning'], ['dotnet_style_require_accessibility_modifiers', 'always:warning'], ['dotnet_style_readonly_field', 'true:warning'], ['dotnet_style_coalesce_expression', 'true:warning'], ['dotnet_style_null_propagation', 'true:warning'], ['dotnet_style_object_initializer', 'true:suggestion'], ['dotnet_style_collection_initializer', 'true:suggestion'], ['dotnet_code_quality_unused_parameters', 'all:warning']] },
      { glob: CS, entries: [['csharp_style_namespace_declarations', 'file_scoped:warning'], ['csharp_using_directive_placement', 'outside_namespace:warning'], ['csharp_prefer_braces', 'true:warning'], ['csharp_style_var_for_built_in_types', 'false:warning'], ['csharp_style_var_when_type_is_apparent', 'true:warning'], ['csharp_style_var_elsewhere', 'false:warning'], ['csharp_style_pattern_matching_over_is_with_cast_check', 'true:warning'], ['csharp_style_pattern_matching_over_as_with_null_check', 'true:warning'], ['csharp_style_throw_expression', 'true:suggestion'], ['csharp_style_prefer_switch_expression', 'true:suggestion'], ['csharp_new_line_before_open_brace', 'all'], ['csharp_new_line_before_else', 'true'], ['csharp_new_line_before_catch', 'true'], ['csharp_new_line_before_finally', 'true']] },
    ],
  },
  {
    id: 'minimal', title: 'Minimal', root: true,
    description: 'Only the universal EditorConfig properties: indentation, charset, line endings, whitespace. No analyzer or style rules.',
    sections: [{ glob: '*', entries: [['charset', 'utf-8'], ['indent_style', 'space'], ['indent_size', '4'], ['insert_final_newline', 'true'], ['trim_trailing_whitespace', 'true']] }],
  },
  {
    id: 'wpf', title: 'WPF / MVVM friendly', root: true,
    description: 'Suggestion-level C# style, 2-space XAML, _camelCase private fields, “I” interfaces. CA2007 (ConfigureAwait) is turned off because UI code must resume on the UI thread; CS1591 is silenced.',
    sections: [
      { glob: '*', entries: [['charset', 'utf-8'], ['indent_style', 'space'], ['indent_size', '4'], ['insert_final_newline', 'true'], ['trim_trailing_whitespace', 'true']] },
      { glob: '*.{xaml,axaml}', entries: [['indent_size', '2']] },
      { glob: '*.{csproj,props,targets,resx}', entries: [['indent_size', '2']] },
      { glob: CS, entries: [['csharp_style_namespace_declarations', 'file_scoped:suggestion'], ['csharp_using_directive_placement', 'outside_namespace:suggestion'], ['csharp_style_expression_bodied_properties', 'true:suggestion'], ['csharp_style_expression_bodied_accessors', 'true:suggestion'], ['csharp_style_expression_bodied_methods', 'when_on_single_line:silent'], ['csharp_style_var_for_built_in_types', 'true:suggestion'], ['csharp_style_var_when_type_is_apparent', 'true:suggestion'], ['csharp_style_var_elsewhere', 'false:suggestion'], ['csharp_style_conditional_delegate_call', 'true:suggestion'], ['csharp_style_prefer_primary_constructors', 'true:silent'], ['csharp_prefer_braces', 'true:suggestion'], ['dotnet_diagnostic.CA2007.severity', 'none'], ['dotnet_diagnostic.CS1591.severity', 'none'], ...namingEntries()] },
    ],
  },
];

export function presetEditCount(p: Preset): { keys: number; sections: number } {
  return { keys: p.sections.reduce((n, s) => n + s.entries.length, 0), sections: p.sections.length };
}

/** Applies a preset by minimal edits: existing keys are overwritten, everything else stays untouched. */
export function applyPreset(text: string, p: Preset): string {
  let t = text;
  if (p.root) t = setRoot(t, true);
  for (const s of p.sections) {
    if (!parseEc(t).sections.some((x) => x.glob === s.glob)) t = addSection(t, s.glob);
    for (const [k, v] of s.entries) t = setKey(t, s.glob, k, v);
  }
  return t;
}

/** Full text of a new file for the preset (used by “Create .editorconfig for this solution”). */
export const newFileFromPreset = (p: Preset): string => applyPreset('', p);
