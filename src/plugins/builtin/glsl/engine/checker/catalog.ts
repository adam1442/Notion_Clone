// Every diagnostic the engine can produce: default severity, title and a long explanation with a wrong/right example.
// docs/plugins/glsl/DIAGNOSTICS.md is generated from this table (a test keeps it up to date).
import type { Severity } from '../diagnostics';

export interface DiagnosticInfo {
  code: string;
  severity: Severity;
  title: string;
  explanation: string;
  wrong: string;
  right: string;
  docUrl?: string;
}

const SPEC = 'https://registry.khronos.org/OpenGL/specs/gl/GLSLangSpec.4.60.html';

// code | severity | title | explanation | wrong | right     (`\\n` in an example is a line break)
const TABLE = `
GLSL1001 | error | Unexpected character | GLSL source may contain only the basic source character set outside comments. | float café = 1.0; | float cafe = 1.0;
GLSL1002 | error | Unterminated comment | A block comment is opened and never closed. | /* note | /* note */
GLSL1003 | error | Expected token | The parser needed a specific token here. | float a = 1.0 | float a = 1.0;
GLSL1004 | error | Unexpected token | This token cannot appear here. | float a = * 2.0; | float a = 2.0;
GLSL1005 | error | Malformed number | The numeric literal is not valid. | float a = 1.0e; | float a = 1.0e3;
GLSL1006 | error | Integer too large | The integer literal does not fit its type. | int a = 99999999999; | int a = 999999999;
GLSL1007 | error | Literal suffix needs an extension | Sized literal suffixes need explicit arithmetic types. | float a = 1.0hf; | #extension GL_EXT_shader_explicit_arithmetic_types : require
GLSL1008 | error | Reserved word | The word is reserved for future use. | float template; | float templ;
GLSL1010 | error | Unmatched closing brace | There is no block to close. | void f() {} } | void f() {}
GLSL1011 | error | Parser gave up | The input is too broken to analyse further. | ((((((( | ()
GLSL1100 | hint | No #version | Without #version the shader compiles as GLSL 1.10. | void main() {} | #version 460 core\\nvoid main() {}
GLSL1101 | error | #version not first | Only comments and white space may precede #version. | precision highp float;\\n#version 300 es | #version 300 es\\nprecision highp float;
GLSL1102 | error | Duplicate #version | A shader declares one version. | #version 450\\n#version 460 | #version 460
GLSL1103 | error | Invalid version number | The number is not a released GLSL version. | #version 440 es | #version 310 es
GLSL1104 | error | Invalid profile | The profile does not exist for this version. | #version 300 core | #version 300 es
GLSL1105 | error | Unknown directive | The preprocessor does not have this directive. | #inclde "a.glsl" | #include "a.glsl"
GLSL1106 | error | #error | The shader requested a failure with #error. | #error unsupported | // remove the #error
GLSL1107 | error | Unterminated conditional | #if without #endif. | #ifdef A | #ifdef A\\n#endif
GLSL1108 | error | Unmatched conditional | #else or #endif without #if. | #endif | #ifdef A\\n#endif
GLSL1109 | error | #else after #else | A conditional has a single #else, and it is last. | #else\\n#else | #else\\n#endif
GLSL1110 | error | Macro redefinition | A macro may be redefined only identically. | #define A 1\\n#define A 2 | #undef A\\n#define A 2
GLSL1111 | error | Macro argument count | The invocation does not match the macro parameters. | #define F(a, b) a\\nfloat x = F(1.0); | float x = F(1.0, 2.0);
GLSL1112 | error | Invalid #define | The directive is malformed. | #define | #define NAME 1
GLSL1113 | error | Invalid #if expression | The condition cannot be evaluated. | #if 1 + | #if 1 + 1
GLSL1114 | error | Unresolved include | The included file was not found. | #include "nope.glsl" | #include "common.glsl"
GLSL1115 | error | Include cycle | A file includes itself. | // a.glsl includes a.glsl | use #pragma once
GLSL1116 | error | Include depth | Includes are nested too deeply. | long include chain | flatten the chain
GLSL1117 | error | Invalid #extension | The form is #extension name : behavior. | #extension GL_EXT_mesh_shader | #extension GL_EXT_mesh_shader : require
GLSL1119 | error | Invalid #line | #line takes integers. | #line abc | #line 10
GLSL1120 | error | Reserved macro name | GL_ and __ names belong to the implementation. | #define GL_FOO 1 | #define FOO 1
GLSL1121 | error | Unterminated macro call | The argument list is never closed. | F(1.0 | F(1.0)
GLSL1122 | error | Division by zero in #if | The condition divides by zero. | #if 1 / 0 | #if 1 / 1
GLSL1123 | error | Invalid ## | Pasting produced no single token. | #define A ## b | #define A a ## b
GLSL1124 | warning | Undefined in #if | An undefined name evaluates to 0. | #if UNKNOWN | #ifdef UNKNOWN
GLSL1125 | error | #include needs an extension | Enable the include extension. | #include "a.glsl" | #extension GL_GOOGLE_include_directive : require
GLSL1126 | error | Macro expansion too deep | The expansion does not terminate in a reasonable size. | exponential macros | simpler macros
GLSL1127 | warning | Invalid #pragma | The pragma arguments are not understood. | #pragma optimize(maybe) | #pragma optimize(on)
GLSL2001 | error | Redeclaration | The name already exists in this scope. | float a; int a; | float a; int b;
GLSL2003 | error | Function redefinition | The function already has a body. | void f() {}\\nvoid f() {} | void f() {}
GLSL2004 | hint | Unused symbol | The declaration is never used. | float unused = 1.0; | // remove it
GLSL2006 | hint | Written, never read | The value is assigned but has no effect. | a = 1.0; | use or remove a
GLSL2010 | error | Reserved gl_ name | Names beginning with gl_ are reserved. | float gl_thing; | float thing;
GLSL2011 | warning | Double underscore | Names containing __ are reserved. | float a__b; | float a_b;
GLSL2020 | error | Undeclared identifier | The name is not declared in any visible scope. | x = 1.0; | float x = 1.0;
GLSL2021 | error | Undeclared function | No function or constructor has this name. | float a = sine(1.0); | float a = sin(1.0);
GLSL2022 | error | Used before declaration | Functions and variables must be declared before use. | void main() { f(); }\\nvoid f() {} | void f();\\nvoid main() { f(); }
GLSL2023 | error | Unknown type | The type name is not declared. | vec5 a; | vec4 a;
GLSL2024 | warning | Missing main | A shader stage needs an entry point. | // no main | void main() {}
GLSL2025 | error | Invalid main | main is declared as void main(). | int main() { return 0; } | void main() {}
GLSL2026 | error | Recursion | GLSL forbids recursive calls, direct or indirect. | int f(int n) { return f(n - 1); } | use a loop
GLSL2027 | error | Not callable | Only functions and types can be called. | float a; a(); | f();
GLSL2028 | error | Invalid array size | Array sizes are positive constant integers. | float a[0]; | float a[4];
GLSL2029 | error | Constant without value | const declarations need an initializer. | const float a; | const float a = 1.0;
GLSL3001 | error | Type mismatch | The value cannot be converted to the required type. | int a = 1.5; | float a = 1.5;
GLSL3002 | error | Invalid operands | The operator is not defined for these types. | vec3 v = vec3(1.0) + vec2(1.0); | vec3 v = vec3(1.0) + vec3(1.0);
GLSL3003 | error | Invalid unary operand | The operator is not defined for this type. | bool b = !1; | bool b = !true;
GLSL3004 | error | Condition is not bool | Conditions must be a scalar bool. | if (1) {} | if (true) {}
GLSL3005 | error | No matching overload | No version of the function accepts these arguments. | dot(vec3(1.0), 1.0); | dot(vec3(1.0), vec3(1.0));
GLSL3006 | error | Ambiguous call | Several overloads are equally good. | f(1, 1) with f(float, int) and f(int, float) | cast one argument
GLSL3007 | error | Invalid constructor | The arguments do not supply the components required. | vec3 v = vec3(1.0, 2.0); | vec3 v = vec3(1.0, 2.0, 3.0);
GLSL3008 | error | Invalid swizzle | Use one component set, at most 4, within the vector size. | v.xg | v.xy
GLSL3009 | error | No such member | The type has no member with this name. | s.nope | s.value
GLSL3010 | error | Not indexable | Only arrays, vectors and matrices can be indexed. | float f; f[0] | vec2 f; f[0]
GLSL3011 | error | Index is not an integer | Indices are int or uint. | a[1.0] | a[1]
GLSL3012 | error | Index out of range | The constant index is outside the object. | vec3 v; v[3] | v[2]
GLSL3013 | error | Not an l-value | The expression cannot be assigned. | (a + b) = 1.0; | a = 1.0;
GLSL3014 | error | Assignment to read-only | Constants, uniforms and inputs cannot be written. | uniform float u; u = 1.0; | float v = u;
GLSL3015 | error | Return type mismatch | The returned value must match the function type. | float f() { return; } | float f() { return 0.0; }
GLSL3016 | error | Not a constant expression | A constant expression is required here. | const float a = u; | float a = u;
GLSL3018 | error | Ternary branches differ | Both branches need a common type. | b ? 1.0 : vec2(0.0) | b ? 1.0 : 0.0
GLSL3019 | error | Opaque type misuse | Samplers, images and atomics live only in uniforms and parameters. | sampler2D s; | uniform sampler2D s;
GLSL3020 | error | Initializer list mismatch | The list does not match the shape of the type. | vec2 v = {1.0}; | vec2 v = {1.0, 2.0};
GLSL3022 | error | .length() needs an array | Only arrays, vectors and matrices have a length. | float f; f.length() | float f[2]; f.length()
GLSL3023 | error | void used as a value | The function returns nothing. | float a = f(); // void f() | f();
GLSL3024 | error | Memory qualifier violated | readonly data cannot be written and writeonly data cannot be read. | readonly buffer B { float v; }; v = 1.0; | buffer B { float v; };
GLSL3025 | error | Invalid switch | The selector and labels are integers of one type. | switch (1.0) {} | switch (1) {}
GLSL3026 | error | Duplicate case | Each case value may appear once. | case 1: case 1: | case 1: case 2:
GLSL3028 | error | Jump outside its construct | break and continue need a loop (break also a switch). | void main() { break; } | for (;;) { break; }
GLSL3029 | error | Function returns nothing | A non-void function needs a return statement. | float f() {} | float f() { return 1.0; }
GLSL4001 | error | Qualifier not allowed here | The qualifier is invalid for this stage or declaration. | out float x; // compute | shared float x;
GLSL4002 | error | flat required | Integer and double fragment inputs cannot be interpolated. | in int id; | flat in int id;
GLSL4003 | error | Unknown layout qualifier | No such layout identifier. | layout(locaton = 0) | layout(location = 0)
GLSL4004 | error | Layout qualifier not allowed | The identifier does not apply to this declaration or stage. | layout(binding = 0) in vec3 p; | layout(location = 0) in vec3 p;
GLSL4005 | error | Layout value | The identifier requires (or forbids) a non-negative constant value. | layout(location) | layout(location = 0)
GLSL4006 | error | Location overlap | Two variables use the same interface location. | location = 0 twice | location = 0 and 1
GLSL4007 | warning | Binding overlap | Two resources use the same binding point. | binding = 0 twice | binding = 0 and 1
GLSL4008 | warning | Conflicting qualifiers | The qualifiers exclude each other; only the last one takes effect. | layout(std140, std430) | layout(std430)
GLSL4009 | error | Missing precision | ES fragment shaders have no default float precision. | out vec4 c; | precision highp float;\\nout vec4 c;
GLSL4010 | error | Storage qualifier at local scope | Interface qualifiers are global only. | void f() { uniform float u; } | uniform float u;
GLSL4011 | error | Stage interface mismatch | An input has no matching output in the previous stage. | in vec3 vN; // previous writes vec4 vN | make the types equal
GLSL4012 | error | Declaration differs between stages | Uniforms and blocks with one name must be identical in a program. | uniform float a; / uniform vec2 a; | use one type
GLSL4013 | warning | Push constant block too large | Only 128 bytes are guaranteed. | mat4 a, b, c; | move data to a uniform buffer
GLSL4014 | warning | Work group size limit | The size exceeds the guaranteed minimum limits. | local_size_x = 4096 | local_size_x = 256
GLSL4015 | error | Vulkan needs an explicit layout | SPIR-V requires locations and bindings. | in vec3 p; | layout(location = 0) in vec3 p;
GLSL4016 | error | Loose uniform in Vulkan | Non-opaque uniforms must be in a block. | uniform float t; | layout(set = 0, binding = 0) uniform U { float t; };
GLSL4017 | error | discard outside fragment shader | Only fragments can be discarded. | discard; // vertex | move to the fragment shader
GLSL4018 | warning | Uniform block too large | The block exceeds 16 KiB, the guaranteed maximum. | mat4 m[1000]; | use a storage buffer
GLSL5001 | error | Requires a newer version | The feature does not exist in the declared version. | #version 120 … texture(s, uv) | texture2D(s, uv)
GLSL5002 | error | Requires an extension | Enable the extension before using the feature. | nonuniformEXT(i) | #extension GL_EXT_nonuniform_qualifier : require
GLSL5003 | error | Removed from the core profile | The feature was removed. | #version 330 core … gl_FragColor | out vec4 color;
GLSL5004 | hint | Deprecated | The feature still works but is scheduled for removal. | texture2D(s, uv) | texture(s, uv)
GLSL5005 | error | Not available in this stage | The built-in belongs to another shader stage. | gl_FragCoord in a vertex shader | gl_Position
GLSL5006 | error | Not available for this API | The feature exists only for another API. | gl_VertexID for Vulkan | gl_VertexIndex
GLSL5007 | error | gl_FragColor mixed with outputs | Use either legacy outputs or declared ones. | out vec4 c; … gl_FragColor = c; | c = color;
GLSL6001 | warning | Used before assignment | The variable is read before it receives a value. | float a; float b = a; | float a = 0.0;
GLSL6002 | warning | Unreachable code | Nothing after return, discard, break or continue runs. | return; a = 1.0; | a = 1.0; return;
GLSL6003 | warning | Not every path returns | Some path reaches the end without a value. | if (x) return 1.0; | add a final return
GLSL6005 | hint | Implicit integer to float conversion | An integer value is silently converted and may lose precision. | float f = count; | float f = float(count);
GLSL6006 | warning | Division by zero | The divisor is the constant zero. | x / 0 | x / 1
GLSL6007 | hint | Exact float comparison | Rounding makes == on floats unreliable. | a == 0.1 | abs(a - 0.1) < 1e-5
GLSL6008 | hint | Shadowed name | The declaration hides another one. | float uv; { float uv; } | use another name
GLSL6009 | hint | Depth written more than once | Several writes to gl_FragDepth are easy to get wrong. | two writes | compute, then write once
`;

let index: Map<string, DiagnosticInfo> | null = null;

export function diagnosticCatalog(): ReadonlyMap<string, DiagnosticInfo> {
  if (index) {
    return index;
  }
  index = new Map();
  for (const line of TABLE.split('\n')) {
    if (line === '') {
      continue;
    }
    const [code, severity, title, explanation, wrong, right] = line.split(' | ');
    const group = code[4];
    index.set(code, {
      code,
      severity: severity as Severity,
      title,
      explanation,
      wrong: wrong.replace(/\\n/g, '\n'),
      right: right.replace(/\\n/g, '\n'),
      docUrl: group >= '2' ? SPEC : undefined,
    });
  }
  return index;
}

/** Markdown explanation of a code, or `null` for unknown codes. */
export function explain(code: string): string | null {
  const info = diagnosticCatalog().get(code);
  if (!info) {
    return null;
  }
  const link = info.docUrl ? `\n\n[GLSL specification](${info.docUrl})` : '';
  return `**${info.code}: ${info.title}**\n\n${info.explanation}\n\nWrong:\n\`\`\`glsl\n${info.wrong}\n\`\`\`\nRight:\n\`\`\`glsl\n${info.right}\n\`\`\`${link}`;
}

export type SeveritySetting = Severity | 'off';

/** `GLSL6007` or a group such as `GLSL6xxx`; the exact code wins. */
export function configuredSeverity(code: string, fallback: Severity, settings: Readonly<Record<string, SeveritySetting>> | undefined): SeveritySetting {
  return settings?.[code] ?? settings?.[`${code.slice(0, 5)}xxx`] ?? fallback;
}
