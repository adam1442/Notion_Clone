import { maker, type OptDef } from './catalogTypes';

const m = maker('csFormat');
const BRACES = ['accessors', 'anonymous_methods', 'anonymous_types', 'control_blocks', 'events', 'indexers', 'lambdas', 'local_functions', 'methods', 'properties', 'types'];

/** C# formatting rules (documented “csharp_*” formatting options; none of them accept a severity). */
export const CS_FORMAT_OPTIONS: OptDef[] = [
  // ── New lines
  m.flags('csharp_new_line_before_open_brace', 'New lines', 'Open brace on a new line', 'Which constructs put “{” on its own line (all, none, or a list).', ['all', 'none', ...BRACES], {
    def: 'all', pv: { all: 'if (x)\n{\n    Run();\n}', none: 'if (x) {\n    Run();\n}' },
  }),
  m.bool('csharp_new_line_before_else', 'New lines', '“else” on a new line', 'Put else after the closing brace on a new line.', { def: 'true', pv: { true: '}\nelse\n{', false: '} else\n{' } }),
  m.bool('csharp_new_line_before_catch', 'New lines', '“catch” on a new line', 'Put catch after the closing brace on a new line.', { def: 'true', pv: { true: '}\ncatch (Exception e)', false: '} catch (Exception e)' } }),
  m.bool('csharp_new_line_before_finally', 'New lines', '“finally” on a new line', 'Put finally after the closing brace on a new line.', { def: 'true', pv: { true: '}\nfinally', false: '} finally' } }),
  m.bool('csharp_new_line_before_members_in_object_initializers', 'New lines', 'Object initializer members on separate lines', 'Each member assignment of an object initializer gets its own line.', {
    def: 'true', pv: { true: 'new Point\n{\n    X = 1,\n    Y = 2\n}', false: 'new Point { X = 1, Y = 2 }' },
  }),
  m.bool('csharp_new_line_before_members_in_anonymous_types', 'New lines', 'Anonymous type members on separate lines', 'Each member of an anonymous type gets its own line.', {
    def: 'true', pv: { true: 'new\n{\n    A = 1,\n    B = 2\n}', false: 'new { A = 1, B = 2 }' },
  }),
  m.bool('csharp_new_line_between_query_expression_clauses', 'New lines', 'Query clauses on separate lines', 'from / where / select each start a new line.', {
    def: 'true', pv: { true: 'from x in xs\nwhere x > 1\nselect x', false: 'from x in xs where x > 1 select x' },
  }),
  // ── Indentation
  m.bool('csharp_indent_case_contents', 'Indentation', 'Indent case contents', 'Indent the statements inside a case label.', { def: 'true', pv: { true: 'case 1:\n    Run();\n    break;', false: 'case 1:\nRun();\nbreak;' } }),
  m.bool('csharp_indent_switch_labels', 'Indentation', 'Indent switch labels', 'Indent case/default labels relative to the switch.', { def: 'true', pv: { true: 'switch (x)\n{\n    case 1:', false: 'switch (x)\n{\ncase 1:' } }),
  m.en('csharp_indent_labels', 'Indentation', 'Label indentation', 'Position of goto labels.', ['flush_left', 'one_less_than_current', 'no_change'], { def: 'one_less_than_current' }),
  m.bool('csharp_indent_block_contents', 'Indentation', 'Indent block contents', 'Indent statements inside braces.', { def: 'true' }),
  m.bool('csharp_indent_braces', 'Indentation', 'Indent braces', 'Indent the braces themselves one level.', { def: 'false', pv: { true: 'if (x)\n    {\n        Run();\n    }', false: 'if (x)\n{\n    Run();\n}' } }),
  m.bool('csharp_indent_case_contents_when_block', 'Indentation', 'Indent a block after case', 'Indent “{ }” blocks that follow a case label.', { def: 'true', pv: { true: 'case 1:\n    {\n        Run();\n    }', false: 'case 1:\n{\n    Run();\n}' } }),
  // ── Spacing
  m.bool('csharp_space_after_cast', 'Spacing', 'Space after a cast', 'A space between a cast and its operand.', { def: 'false', pv: { true: 'var a = (int) b;', false: 'var a = (int)b;' } }),
  m.bool('csharp_space_after_keywords_in_control_flow_statements', 'Spacing', 'Space after control-flow keywords', 'if (…) instead of if(…).', { def: 'true', pv: { true: 'if (x)\nfor (;;)', false: 'if(x)\nfor(;;)' } }),
  m.flags('csharp_space_between_parentheses', 'Spacing', 'Spaces inside parentheses', 'Where to put spaces just inside “( )”.', ['control_flow_statements', 'expressions', 'type_casts'], {
    pv: { control_flow_statements: 'if ( x )', expressions: 'var a = ( b + c );', type_casts: 'var a = ( int )b;' },
  }),
  m.bool('csharp_space_before_colon_in_inheritance_clause', 'Spacing', 'Space before “:” in inheritance', 'class A : B instead of class A: B.', { def: 'true', pv: { true: 'class A : B', false: 'class A: B' } }),
  m.bool('csharp_space_after_colon_in_inheritance_clause', 'Spacing', 'Space after “:” in inheritance', 'class A : B instead of class A :B.', { def: 'true', pv: { true: 'class A : B', false: 'class A :B' } }),
  m.en('csharp_space_around_binary_operators', 'Spacing', 'Spaces around binary operators', 'Spacing around + - * == etc.', ['before_and_after', 'none', 'ignore'], { def: 'before_and_after', pv: { before_and_after: 'a + b', none: 'a+b', ignore: '(left as written)' } }),
  m.bool('csharp_space_between_method_declaration_parameter_list_parentheses', 'Spacing', 'Space inside declaration parentheses', 'void M( int a ) instead of void M(int a).', { def: 'false', pv: { true: 'void M( int a )', false: 'void M(int a)' } }),
  m.bool('csharp_space_between_method_declaration_empty_parameter_list_parentheses', 'Spacing', 'Space inside empty declaration parentheses', 'void M( ) instead of void M().', { def: 'false' }),
  m.bool('csharp_space_between_method_declaration_name_and_open_parenthesis', 'Spacing', 'Space before declaration parenthesis', 'void M (int a) instead of void M(int a).', { def: 'false' }),
  m.bool('csharp_space_between_method_call_parameter_list_parentheses', 'Spacing', 'Space inside call parentheses', 'M( a, b ) instead of M(a, b).', { def: 'false', pv: { true: 'Run( a, b );', false: 'Run(a, b);' } }),
  m.bool('csharp_space_between_method_call_empty_parameter_list_parentheses', 'Spacing', 'Space inside empty call parentheses', 'M( ) instead of M().', { def: 'false' }),
  m.bool('csharp_space_between_method_call_name_and_opening_parenthesis', 'Spacing', 'Space before call parenthesis', 'M (a) instead of M(a).', { def: 'false', pv: { true: 'Run (a);', false: 'Run(a);' } }),
  m.bool('csharp_space_after_comma', 'Spacing', 'Space after comma', 'M(a, b) instead of M(a,b).', { def: 'true', pv: { true: 'M(a, b)', false: 'M(a,b)' } }),
  m.bool('csharp_space_before_comma', 'Spacing', 'Space before comma', 'M(a , b) instead of M(a, b).', { def: 'false' }),
  m.bool('csharp_space_after_dot', 'Spacing', 'Space after dot', 'a. b instead of a.b.', { def: 'false' }),
  m.bool('csharp_space_before_dot', 'Spacing', 'Space before dot', 'a .b instead of a.b.', { def: 'false' }),
  m.bool('csharp_space_after_semicolon_in_for_statement', 'Spacing', 'Space after “;” in for', 'for (i = 0; i < n; i++).', { def: 'true', pv: { true: 'for (i = 0; i < n; i++)', false: 'for (i = 0;i < n;i++)' } }),
  m.bool('csharp_space_before_semicolon_in_for_statement', 'Spacing', 'Space before “;” in for', 'for (i = 0 ; i < n ; i++).', { def: 'false' }),
  m.bool('csharp_space_before_open_square_brackets', 'Spacing', 'Space before “[”', 'arr [0] instead of arr[0].', { def: 'false', pv: { true: 'var a = arr [0];', false: 'var a = arr[0];' } }),
  m.bool('csharp_space_between_empty_square_brackets', 'Spacing', 'Space inside empty “[ ]”', 'int[ ] instead of int[].', { def: 'false' }),
  m.bool('csharp_space_between_square_brackets', 'Spacing', 'Space inside “[ ]”', 'arr[ 0 ] instead of arr[0].', { def: 'false' }),
  // ── Wrapping
  m.bool('csharp_preserve_single_line_statements', 'Wrapping', 'Keep several statements on one line', 'Leave “a = 1; b = 2;” on one line when formatting.', { def: 'true', pv: { true: 'a = 1; b = 2;   // kept', false: 'a = 1;\nb = 2;           // split' } }),
  m.bool('csharp_preserve_single_line_blocks', 'Wrapping', 'Keep single-line blocks', 'Leave “{ return 1; }” on one line when formatting.', { def: 'true', pv: { true: 'int P { get { return 1; } }   // kept', false: 'int P\n{\n    get\n    {\n        return 1;\n    }\n}' } }),
];
