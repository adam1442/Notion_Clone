# GLSL grammar coverage (Agent 06)

Legend — **L** lexer · **P** preprocessor · **G** parser · **B** binder. Test = file under `src/plugins/builtin/glsl/__tests__/` (`parser` = *grammar constructs* table, `fx:` = fixture in `__fixtures__/valid/`).
Version column = the versions in which the construct *exists*; the front-end accepts the syntax in every version (legality per version is Agent 07's `GLSL3xxx` layer) except where keywords differ (those are version-gated in `keywords.ts`, tested in `lexer`).

| Construct | Versions | Layer | Tests |
|---|---|---|---|
| Identifiers, `gl_`/`__` reservation | all | L/B | `lexer` reserved names, `binder` (2010/2011) |
| Keywords & reserved words per version/profile/API/extension | 1.10 → 4.60, ES 1.00 → 3.20 | L/P | `lexer` keyword table (80 rows) |
| int literals (dec/oct/hex, `u`, `l`, `ul`) | 1.30+ (`u`), ext (`l`) | L | `lexer` literal matrix, `preprocessor` (1007) |
| float literals (`1.`, `.5`, `1e-3`, `f`, `lf`, `hf`) | 1.10+, 4.00 (`lf`), ext (`hf`) | L | `lexer`, fx:49, fx:29 |
| Operators incl. `^^`, `<<=`, `##` | all | L | `lexer` operator tables |
| Comments, line continuation, unterminated recovery | all | L | `lexer`, invalid 2x |
| `#version` (+ number/profile validation) | all | P | `preprocessor` 20-row matrix, invalid 01–09 |
| `#extension` (behaviours, `all`) | 1.20+ | P | `preprocessor`, invalid 10–15 |
| `#define` object/function-like, `##`, recursion guard | all | P | `preprocessor` expansion table (30 rows), fx:46, fx:11 |
| `#if/#ifdef/#ifndef/#elif/#else/#endif`, `defined`, evaluator | all | P | `preprocessor` (16 + 38 rows + BigInt fuzz), invalid 23–32 |
| `#error`, `#pragma`, `#line` (+ cpp-style) | all | P | `preprocessor`, invalid 33–36, 42–43 |
| `#include` (quote/angle, cycle, depth, once/guards) | `GL_GOOGLE_include_directive`, `GL_ARB_shading_language_include` | P | `preprocessor` include graph, fx:include-project, invalid 37–41 |
| Predefined macros (`__VERSION__`, `GL_ES`, `VULKAN`, `GL_SPIRV`, extension macros, `__LINE__`/`__FILE__`) | per target | P | `preprocessor` (20 rows) |
| Global/local variables, multiple declarators, initializers | all | G/B | `parser` globals 1–12, fx:05 |
| Array declarators on name **and** type, arrays of arrays | 1.20 / 4.30 | G | `parser` globals 5–10, fx:50 |
| Initializer lists `{…}` (incl. trailing comma) | 4.20 | G | `parser`, fx:50 |
| `const`, storage (`in out inout uniform buffer shared attribute varying`) | all | G | `parser`, fx:01, fx:12 |
| Precision `highp mediump lowp`, `precision` statement | ES, 1.30+ | G | `parser`, fx:40–44 |
| Interpolation / auxiliary (`flat smooth noperspective centroid sample patch`) | 1.30+, 4.00 | G | `parser`, fx:53 |
| Memory (`coherent volatile restrict readonly writeonly`), `invariant`, `precise` | 4.20, 4.00 | G | `parser`, fx:14, fx:15, fx:53 |
| `layout(...)` with `id`, `id = const-expr`, any order, global `layout(...) in/out;` | 1.40/3.30+ | G | `parser` globals 36–50, fx:12, fx:17–19, invalid 62–65 |
| `invariant gl_Position;` (qualifier-only declaration) | all | G | `parser`, fx:20 |
| Structs (named/anonymous/nested/qualified members) | all | G/B | `parser` globals 56–63, `binder` |
| Interface blocks (named/unnamed/arrayed/`in`/`out`/`buffer`/`gl_PerVertex`) | 1.40+ | G/B | `parser`, fx:21, fx:52, `binder` unnamed-block tests |
| Functions: prototypes/definitions, qualifiers, unnamed/array/`void` params | all | G/B | `parser` globals 67–77, `binder` overloads |
| Subroutines (`subroutine` types/uniforms/`subroutine(a,b)`) | 4.00 | G | `parser`, fx:48 (glslang cannot compile it) |
| Vulkan: `push_constant`, `set/binding`, `constant_id`, `local_size_x_id`, `texture2D`/`sampler`, `subpassInput` | `GL_KHR_vulkan_glsl` | L/G | fx:22–25 |
| `nonuniformEXT`, `buffer_reference`, `scalar` | EXT | L/G | fx:26, fx:27, `parser` |
| `int64`, explicit arithmetic types (`float16_t`, `int8_t`, `f16vec`) | ARB/EXT | L/G | fx:28, fx:29 |
| Subgroup built-ins (calls only) | KHR | G | fx:30 |
| Ray tracing qualifiers/types, `ignoreIntersectionEXT`, `terminateRayEXT`, ray query | `GL_EXT_ray_tracing`, `GL_EXT_ray_query` | L/G | fx:31–37 |
| Mesh/task (`taskPayloadSharedEXT`, `perprimitiveEXT`) | `GL_EXT_mesh_shader` | L/G | fx:38, fx:39 |
| Statements: compound, if/else, for (declaration init), while (incl. declaration condition), do-while, switch/case/default, break/continue/return/discard/`demote`/`terminateInvocation` | all | G | `parser` statements 1–50, fx:51 |
| Expressions: full precedence table, ternary, comma, assignment ops, `++ --`, constructors (incl. array/struct), member/swizzle, index, `.length()` | all | G | `parser` precedence table (42 rows) |
| Declaration-vs-expression ambiguity (`S s;` vs `a * b;`) | all | G | `parser` ambiguity tests |
| Error recovery matrix (25 breakages; survivor function must stay) | – | G | `parser` recovery, `fuzz`, invalid 44–75 |
| Name resolution: scopes, shadowing, initializer scope, overload sets, forward calls, `out`/`inout` args, macros | – | B | `binder` (≈ 45 tests) |
| ES 1.00 / 3.00 / 3.10 / 3.20 sample shaders | ES | all | fx:40–44 |

## Honest gaps (front-end level)
* **No semantic legality**: types, overload resolution, built-in functions/variables, stage rules (`case` outside `switch`, `gl_FragCoord` in a vertex shader, `layout` ids per qualifier, `const` init rules, array size constants) — Agent 07. `bind.unresolved` contains every built-in.
* **Function definitions are only recognised at global scope** (a local `void f() {}` is a syntax error, as in GLSL).
* **No resynchronisation at a top-level declaration inside an unclosed function body**: after a missing `}` the next function is parsed as statements until EOF. The AST before the break survives, and the missing `}` is reported once at EOF.
* `while (decl)` / `for (;decl;)` conditions are supported; `if (decl)` (not GLSL) is not. `switch` bodies are ordinary compound statements (case labels are statements).
* `#if`: no `?:`/comma (per the GLSL grammar), `true`/`false` are errors, a `defined` produced by macro expansion is not special-cased, `#extension` placement rules (before any non-preprocessor token) are not enforced.
* Directives that appear inside a macro argument list are executed immediately (like gcc), `__FILE__` is the integer source-string number (main = 0).
* Keyword/extension tables are *approximations from memory* of the Khronos specs (≈ 250 extension names, availability per API is coarse); `GL_<EXT>` macros are predefined for every known extension available for the API. Agent 07's catalog should replace `EXTENSION_TABLE`.
* `.spvasm` highlighting and file association handling are plugin-level (Agent 08); `stage.ts` only provides the pure helpers (`inferStage`, `looksLikeGlsl`, `isAmbiguousExtension`).
* Three engine files exceed the soft 500-line target (`parser.ts` 753, `preprocessor.ts` 774, `binder.ts` 780 — one cohesive class each; the enforced ceiling is 800).
* The engine was only executed in **node**. It uses nothing Worker-hostile (purity test), but it has not been run inside a real Web Worker/WebView2.
