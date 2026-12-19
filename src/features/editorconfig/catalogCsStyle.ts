import { maker, type OptDef } from './catalogTypes';

const m = maker('csStyle');
const EXPR = ['true', 'false', 'when_on_single_line', 'when_not_on_single_line'];
const sev = { sev: true } as const;

/** C# code-style preferences (documented “csharp_style_*” / “csharp_prefer_*” options; all accept a severity suffix). */
export const CS_STYLE_OPTIONS: OptDef[] = [
  // ── var
  m.bool('csharp_style_var_for_built_in_types', '“var” preferences', 'var for built-in types', 'Prefer var over int/string/bool… in declarations.', { ...sev, def: 'false', pv: { true: 'var n = GetCount();', false: 'int n = GetCount();' } }),
  m.bool('csharp_style_var_when_type_is_apparent', '“var” preferences', 'var when the type is apparent', 'Prefer var when the right side shows the type (new …, cast).', { ...sev, def: 'false', pv: { true: 'var p = new Person();', false: 'Person p = new Person();' } }),
  m.bool('csharp_style_var_elsewhere', '“var” preferences', 'var elsewhere', 'Prefer var when the type is not obvious.', { ...sev, def: 'false', pv: { true: 'var p = GetPerson();', false: 'Person p = GetPerson();' } }),
  m.bool('csharp_style_implicit_object_creation_when_type_is_apparent', '“var” preferences', 'Target-typed new()', 'Prefer new() when the type is apparent from the declaration.', { ...sev, pv: { true: 'Person p = new();', false: 'Person p = new Person();' } }),
  // ── namespaces / usings / braces
  m.en('csharp_style_namespace_declarations', 'Namespaces, usings & braces', 'Namespace declarations', 'File-scoped (C# 10) or block-scoped namespaces.', ['block_scoped', 'file_scoped'], { ...sev, def: 'block_scoped', pv: { block_scoped: 'namespace App\n{\n    class A { }\n}', file_scoped: 'namespace App;\n\nclass A { }' } }),
  m.en('csharp_using_directive_placement', 'Namespaces, usings & braces', 'Using directive placement', 'Put using directives outside or inside the namespace.', ['outside_namespace', 'inside_namespace'], { ...sev, def: 'outside_namespace', pv: { outside_namespace: 'using System;\nnamespace App { }', inside_namespace: 'namespace App\n{\n    using System;\n}' } }),
  m.en('csharp_prefer_braces', 'Namespaces, usings & braces', 'Braces', 'Require braces around single-statement bodies.', ['true', 'false', 'when_multiline'], { ...sev, def: 'true', pv: { true: 'if (x)\n{\n    Run();\n}', false: 'if (x)\n    Run();', when_multiline: 'if (x) Run();   // ok\nif (x)\n{\n    A();\n    B();\n}' } }),
  m.bool('csharp_style_prefer_top_level_statements', 'Namespaces, usings & braces', 'Top-level statements', 'Prefer top-level statements in Program.cs.', { ...sev, pv: { true: 'Console.WriteLine("Hi");', false: 'class Program\n{\n    static void Main() { }\n}' } }),
  // ── expression bodies
  m.en('csharp_style_expression_bodied_methods', 'Expression-bodied members', 'Methods', 'Use => for methods.', EXPR, { ...sev, def: 'false', pv: { true: 'int Twice(int x) => x * 2;', false: 'int Twice(int x)\n{\n    return x * 2;\n}' } }),
  m.en('csharp_style_expression_bodied_constructors', 'Expression-bodied members', 'Constructors', 'Use => for constructors.', EXPR, { ...sev, def: 'false', pv: { true: 'public A(int x) => _x = x;', false: 'public A(int x)\n{\n    _x = x;\n}' } }),
  m.en('csharp_style_expression_bodied_operators', 'Expression-bodied members', 'Operators', 'Use => for operators.', EXPR, { ...sev, def: 'false' }),
  m.en('csharp_style_expression_bodied_properties', 'Expression-bodied members', 'Properties', 'Use => for read-only properties.', EXPR, { ...sev, def: 'true', pv: { true: 'public int Id => _id;', false: 'public int Id\n{\n    get { return _id; }\n}' } }),
  m.en('csharp_style_expression_bodied_indexers', 'Expression-bodied members', 'Indexers', 'Use => for indexers.', EXPR, { ...sev, def: 'true' }),
  m.en('csharp_style_expression_bodied_accessors', 'Expression-bodied members', 'Accessors', 'Use => for get/set accessors.', EXPR, { ...sev, def: 'true', pv: { true: 'public int Id { get => _id; set => _id = value; }', false: 'public int Id\n{\n    get { return _id; }\n    set { _id = value; }\n}' } }),
  m.en('csharp_style_expression_bodied_lambdas', 'Expression-bodied members', 'Lambdas', 'Use => bodies for lambdas.', EXPR, { ...sev, def: 'true' }),
  m.en('csharp_style_expression_bodied_local_functions', 'Expression-bodied members', 'Local functions', 'Use => for local functions.', EXPR, { ...sev, def: 'false' }),
  // ── pattern matching / switch
  m.bool('csharp_style_pattern_matching_over_is_with_cast_check', 'Pattern matching', 'Pattern matching over “is” + cast', 'Use “is T t” instead of is-check followed by a cast.', { ...sev, def: 'true', pv: { true: 'if (o is string s)\n    Use(s);', false: 'if (o is string)\n    Use((string)o);' } }),
  m.bool('csharp_style_pattern_matching_over_as_with_null_check', 'Pattern matching', 'Pattern matching over “as” + null check', 'Use “is T t” instead of as + null check.', { ...sev, def: 'true', pv: { true: 'if (o is string s)', false: 'var s = o as string;\nif (s != null)' } }),
  m.bool('csharp_style_prefer_switch_expression', 'Pattern matching', 'Switch expressions', 'Prefer switch expressions over switch statements.', { ...sev, def: 'true', pv: { true: 'var r = x switch { 1 => "a", _ => "b" };', false: 'string r;\nswitch (x)\n{\n    case 1: r = "a"; break;\n    default: r = "b"; break;\n}' } }),
  m.bool('csharp_style_prefer_pattern_matching', 'Pattern matching', 'Pattern matching (general)', 'Prefer pattern-matching constructs over alternatives.', { ...sev, def: 'true' }),
  m.bool('csharp_style_prefer_not_pattern', 'Pattern matching', '“is not” pattern', 'Use “is not null” instead of !(x is null).', { ...sev, def: 'true', pv: { true: 'if (x is not null)', false: 'if (!(x is null))' } }),
  m.bool('csharp_style_prefer_extended_property_pattern', 'Pattern matching', 'Extended property patterns', 'Use { A.B: 1 } instead of { A: { B: 1 } }.', { ...sev }),
  // ── null checking
  m.bool('csharp_style_throw_expression', 'Null checking', 'Throw expressions', 'x ?? throw … instead of an if-null-throw block.', { ...sev, def: 'true', pv: { true: '_n = n ?? throw new ArgumentNullException(nameof(n));', false: 'if (n == null)\n    throw new ArgumentNullException(nameof(n));\n_n = n;' } }),
  m.bool('csharp_style_conditional_delegate_call', 'Null checking', 'Conditional delegate call', 'handler?.Invoke() instead of a null check.', { ...sev, def: 'true', pv: { true: 'handler?.Invoke(this, e);', false: 'if (handler != null)\n    handler(this, e);' } }),
  m.bool('csharp_style_prefer_null_check_over_type_check', 'Null checking', 'Null check over type check', 'x is not null instead of x is object.', { ...sev }),
  // ── other C# preferences
  m.bool('csharp_style_inlined_variable_declaration', 'Other', 'Inline out variables', 'int.TryParse(s, out var n) instead of a separate declaration.', { ...sev, def: 'true', pv: { true: 'int.TryParse(s, out var n);', false: 'int n;\nint.TryParse(s, out n);' } }),
  m.bool('csharp_style_deconstructed_variable_declaration', 'Other', 'Deconstructed declarations', 'var (a, b) = t; instead of var a = t.Item1.', { ...sev, def: 'true' }),
  m.bool('csharp_style_prefer_local_over_anonymous_function', 'Other', 'Local function over anonymous function', 'Use a local function instead of a delegate lambda.', { ...sev, def: 'true' }),
  m.bool('csharp_style_prefer_index_operator', 'Other', 'Index operator (^)', 'items[^1] instead of items[items.Length - 1].', { ...sev, def: 'true', pv: { true: 'var last = items[^1];', false: 'var last = items[items.Length - 1];' } }),
  m.bool('csharp_style_prefer_range_operator', 'Other', 'Range operator (..)', 'items[1..3] instead of Substring/GetRange.', { ...sev, def: 'true' }),
  m.bool('csharp_prefer_simple_default_expression', 'Other', 'Simple “default”', 'default instead of default(T) when the type is inferable.', { ...sev, def: 'true', pv: { true: 'int x = default;', false: 'int x = default(int);' } }),
  m.bool('csharp_prefer_simple_using_statement', 'Other', 'Simple using statement', 'using var x = …; instead of a using block.', { ...sev, def: 'true', pv: { true: 'using var f = File.OpenRead(p);', false: 'using (var f = File.OpenRead(p))\n{\n}' } }),
  m.bool('csharp_style_prefer_method_group_conversion', 'Other', 'Method group conversion', 'list.ForEach(Print) instead of x => Print(x).', { ...sev, def: 'true' }),
  m.bool('csharp_prefer_static_local_function', 'Other', 'Static local functions', 'Make local functions static when they capture nothing.', { ...sev, def: 'true' }),
  m.bool('csharp_style_prefer_primary_constructors', 'Other', 'Primary constructors (C# 12)', 'Prefer primary constructors over classic ones.', { ...sev, pv: { true: 'class A(IService svc)\n{\n}', false: 'class A\n{\n    public A(IService svc) { }\n}' } }),
  m.bool('csharp_style_prefer_readonly_struct', 'Other', 'Readonly structs', 'Mark structs readonly when possible.', { ...sev }),
  m.bool('csharp_style_prefer_tuple_swap', 'Other', 'Tuple swap', '(a, b) = (b, a) instead of a temp variable.', { ...sev }),
  m.bool('csharp_style_prefer_utf8_string_literals', 'Other', 'UTF-8 string literals', '"abc"u8 instead of Encoding.UTF8.GetBytes.', { ...sev }),
  m.en('csharp_style_unused_value_assignment_preference', 'Other', 'Unused value assignment', 'How to treat an assigned value that is never used.', ['discard_variable', 'unused_local_variable'], { ...sev, def: 'discard_variable' }),
  m.en('csharp_style_unused_value_expression_statement_preference', 'Other', 'Unused expression value', 'How to treat the unused result of an expression statement.', ['discard_variable', 'unused_local_variable'], { ...sev, def: 'discard_variable' }),
];
