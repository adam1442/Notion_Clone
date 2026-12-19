import { maker, type OptDef } from './catalogTypes';

const m = maker('dotnetStyle');
const sev = { sev: true } as const;
const PAREN = ['always_for_clarity', 'never_if_unnecessary'];

/** Language-neutral .NET code-style options (“dotnet_style_*”, “dotnet_*”). */
export const DOTNET_OPTIONS: OptDef[] = [
  // ── this./Me. qualification
  m.bool('dotnet_style_qualification_for_field', 'Qualification', 'Qualify field access with “this.”', 'Prefer this._x over _x.', { ...sev, def: 'false', pv: { true: 'this.count = 1;', false: 'count = 1;' } }),
  m.bool('dotnet_style_qualification_for_property', 'Qualification', 'Qualify property access with “this.”', 'Prefer this.Name over Name.', { ...sev, def: 'false', pv: { true: 'this.Name = "a";', false: 'Name = "a";' } }),
  m.bool('dotnet_style_qualification_for_method', 'Qualification', 'Qualify method access with “this.”', 'Prefer this.Run() over Run().', { ...sev, def: 'false', pv: { true: 'this.Run();', false: 'Run();' } }),
  m.bool('dotnet_style_qualification_for_event', 'Qualification', 'Qualify event access with “this.”', 'Prefer this.Changed over Changed.', { ...sev, def: 'false' }),
  // ── predefined types
  m.bool('dotnet_style_predefined_type_for_locals_parameters_members', 'Predefined types', 'int instead of Int32 (declarations)', 'Use language keywords for locals, parameters and members.', { ...sev, def: 'true', pv: { true: 'int count;', false: 'Int32 count;' } }),
  m.bool('dotnet_style_predefined_type_for_member_access', 'Predefined types', 'int.MaxValue instead of Int32.MaxValue', 'Use language keywords for member access.', { ...sev, def: 'true', pv: { true: 'var m = int.MaxValue;', false: 'var m = Int32.MaxValue;' } }),
  // ── usings
  m.bool('dotnet_sort_system_directives_first', 'Using directives', 'System directives first', 'Sort “using System…” before other namespaces.', { def: 'true', pv: { true: 'using System;\nusing Acme;', false: 'using Acme;\nusing System;' } }),
  m.bool('dotnet_separate_import_directive_groups', 'Using directives', 'Separate directive groups', 'Blank line between using groups.', { def: 'false', pv: { true: 'using System;\n\nusing Acme;', false: 'using System;\nusing Acme;' } }),
  // ── modifiers
  m.en('dotnet_style_require_accessibility_modifiers', 'Modifiers', 'Require accessibility modifiers', 'Always write private/public/… explicitly.', ['always', 'for_non_interface_members', 'never', 'omit_if_default'], { ...sev, def: 'for_non_interface_members' }),
  m.bool('dotnet_style_readonly_field', 'Modifiers', 'Make fields readonly', 'Suggest readonly for fields assigned only in the constructor.', { ...sev, def: 'true', pv: { true: 'private readonly int _id;', false: 'private int _id;' } }),
  // ── parentheses
  m.en('dotnet_style_parentheses_in_arithmetic_binary_operators', 'Parentheses', 'Arithmetic operators', 'Parentheses around * / + - % …', PAREN, { ...sev, def: 'always_for_clarity', pv: { always_for_clarity: 'var x = a + (b * c);', never_if_unnecessary: 'var x = a + b * c;' } }),
  m.en('dotnet_style_parentheses_in_relational_binary_operators', 'Parentheses', 'Relational operators', 'Parentheses around < > <= >= …', PAREN, { ...sev, def: 'always_for_clarity' }),
  m.en('dotnet_style_parentheses_in_other_binary_operators', 'Parentheses', 'Other binary operators', 'Parentheses around && || ?? …', PAREN, { ...sev, def: 'always_for_clarity', pv: { always_for_clarity: 'var x = a || (b && c);', never_if_unnecessary: 'var x = a || b && c;' } }),
  m.en('dotnet_style_parentheses_in_other_operators', 'Parentheses', 'Other operators', 'Parentheses in other (non-binary) operator expressions.', ['always_for_clarity', 'never_if_unnecessary'], { ...sev, def: 'never_if_unnecessary' }),
  // ── expression-level
  m.bool('dotnet_style_object_initializer', 'Expression-level', 'Object initializers', 'new A { X = 1 } instead of assignments after new.', { ...sev, def: 'true', pv: { true: 'var a = new A { X = 1 };', false: 'var a = new A();\na.X = 1;' } }),
  m.bool('dotnet_style_collection_initializer', 'Expression-level', 'Collection initializers', 'new List<int> { 1, 2 } instead of Add calls.', { ...sev, def: 'true', pv: { true: 'var l = new List<int> { 1, 2 };', false: 'var l = new List<int>();\nl.Add(1);\nl.Add(2);' } }),
  m.bool('dotnet_style_prefer_auto_properties', 'Expression-level', 'Auto-properties', 'Prefer auto-properties over trivial backing fields.', { ...sev, def: 'true' }),
  m.bool('dotnet_style_coalesce_expression', 'Expression-level', 'Null-coalescing expression', 'a ?? b instead of a != null ? a : b.', { ...sev, def: 'true', pv: { true: 'var v = a ?? b;', false: 'var v = a != null ? a : b;' } }),
  m.bool('dotnet_style_null_propagation', 'Expression-level', 'Null propagation', 'a?.B instead of a == null ? null : a.B.', { ...sev, def: 'true', pv: { true: 'var v = a?.B;', false: 'var v = a == null ? null : a.B;' } }),
  m.bool('dotnet_style_prefer_is_null_check_over_reference_equality_method', 'Expression-level', '“is null” over ReferenceEquals', 'x is null instead of object.ReferenceEquals(x, null).', { ...sev, def: 'true' }),
  m.bool('dotnet_style_prefer_conditional_expression_over_assignment', 'Expression-level', 'Conditional expression (assignment)', 'x = c ? a : b instead of if/else assignments.', { ...sev, def: 'true' }),
  m.bool('dotnet_style_prefer_conditional_expression_over_return', 'Expression-level', 'Conditional expression (return)', 'return c ? a : b instead of if/else returns.', { ...sev, def: 'true' }),
  m.bool('dotnet_style_prefer_compound_assignment', 'Expression-level', 'Compound assignment', 'x += 1 instead of x = x + 1.', { ...sev, def: 'true', pv: { true: 'x += 1;', false: 'x = x + 1;' } }),
  m.bool('dotnet_style_prefer_simplified_interpolation', 'Expression-level', 'Simplified interpolation', '$"{a}" instead of $"{a.ToString()}".', { ...sev, def: 'true' }),
  m.bool('dotnet_style_prefer_simplified_boolean_expressions', 'Expression-level', 'Simplified boolean expressions', 'Simplify “a ? true : b” style expressions.', { ...sev, def: 'true' }),
  m.bool('dotnet_style_prefer_inferred_tuple_names', 'Expression-level', 'Inferred tuple names', '(a, b) instead of (a: a, b: b).', { ...sev, def: 'true' }),
  m.bool('dotnet_style_prefer_inferred_anonymous_type_member_names', 'Expression-level', 'Inferred anonymous member names', 'new { a } instead of new { a = a }.', { ...sev, def: 'true' }),
  m.bool('dotnet_style_explicit_tuple_names', 'Expression-level', 'Explicit tuple names', 'Use t.Name instead of t.Item1.', { ...sev, def: 'true' }),
  m.en('dotnet_style_operator_placement_when_wrapping', 'Expression-level', 'Operator placement when wrapping', 'Where a wrapped binary operator goes.', ['beginning_of_line', 'end_of_line'], { def: 'beginning_of_line', pv: { beginning_of_line: 'var x = a\n    + b;', end_of_line: 'var x = a +\n    b;' } }),
  // ── other
  m.bool('dotnet_style_namespace_match_folder', 'Other', 'Namespace matches folder', 'Warn when a namespace differs from its folder structure.', { ...sev, def: 'true' }),
  m.bool('dotnet_style_allow_multiple_blank_lines_experimental', 'Other', 'Allow multiple blank lines', 'Experimental: allow more than one blank line in a row.', { ...sev, def: 'true' }),
  m.bool('dotnet_style_allow_statement_immediately_after_block_experimental', 'Other', 'Statement right after a block', 'Experimental: allow a statement directly after “}”.', { ...sev, def: 'true' }),
  m.en('dotnet_code_quality_unused_parameters', 'Other', 'Unused parameters', 'Which unused parameters are reported.', ['all', 'non_public'], { ...sev, def: 'all' }),
];
