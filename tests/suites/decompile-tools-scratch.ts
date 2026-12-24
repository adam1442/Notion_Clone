// node scripts/run-ts-check.mjs tests/suites (via tests/suites.test.ts) — pure-logic checks for decompiler / external tools / scratch files.
import { buildCsproj, parseDiagnostic, parseDirectives, stripDirectives, kindOfName } from '../../src/features/scratch/kinds';
import { findMemberLine } from '../../src/features/decompile/virtualDocs';
import { typeCandidates } from '../../src/features/decompile/fallback';
import { parseTypeList } from '../../src/features/decompile/ilspy';
import { rankCandidates } from '../../src/features/decompile/assemblies';
import { splitTemplate, psQuote, cmdQuote } from '../../src/features/externalTools/macros';

let passed = 0; const failed: string[] = [];
const eq = (name: string, a: unknown, b: unknown): void => { if (JSON.stringify(a) === JSON.stringify(b)) passed++; else failed.push(`${name}: got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`); };

eq('split plain', splitTemplate('-g $FilePath$:$LineNumber$'), ['-g', '$FilePath$:$LineNumber$']);
eq('split quotes', splitTemplate('--name "a b" \'c d\' e'), ['--name', 'a b', 'c d', 'e']);
eq('split empty quoted', splitTemplate('x "" y'), ['x', '', 'y']);
eq('split persian', splitTemplate('"/select,$FilePath$" نام'), ['/select,$FilePath$', 'نام']);
eq('psQuote', psQuote("it's"), "'it''s'");
eq('cmdQuote', cmdQuote('a b"c'), '"a b""c"');
eq('cmdQuote plain', cmdQuote('abc'), 'abc');

const dir = parseDirectives('#:package Newtonsoft.Json@13.0.3\n//#:package Serilog\n#:property LangVersion=latest\n#:sdk Microsoft.NET.Sdk.Web\nusing System;\n#:package Late@1\n');
eq('directives pkgs', dir.packages, [{ id: 'Newtonsoft.Json', version: '13.0.3' }, { id: 'Serilog', version: '*' }]);
eq('directives props', dir.properties, [['LangVersion', 'latest']]);
eq('directives sdk', dir.sdk, 'Microsoft.NET.Sdk.Web');
eq('strip', stripDirectives('#:package X@1\n  #:property A=b\nvar a = 1;'), '//#:package X@1\n  //#:property A=b\nvar a = 1;');
eq('csproj has package', buildCsproj('net9.0', dir, true).includes('<PackageReference Include="Newtonsoft.Json" Version="13.0.3" />'), true);
eq('csproj injection safe', buildCsproj('net9.0', { packages: [{ id: '"/><Evil', version: '1' }], properties: [['a b', 'c']] }, false).includes('Evil'), false);
eq('kind', kindOfName('x.xaml'), 'xaml');

eq('diag cs', parseDiagnostic('C:/t/Program.cs(3,5): error CS1002: ; expected [C:/t/Scratch.csproj]'), { file: 'C:/t/Program.cs', line: 3, column: 5, severity: 'error', code: 'CS1002', message: '; expected' });
eq('diag nu', parseDiagnostic('C:/t/Scratch.csproj : error NU1101: Unable to find package Foo. No packages exist [C:/t/Scratch.csproj]')?.code, 'NU1101');
eq('diag none', parseDiagnostic('Hello world'), null);

const src = 'namespace X;\npublic static class Enumerable\n{\n    public static IEnumerable<T> Where<T>(this IEnumerable<T> s) => s;\n    public static int Count<T>(this IEnumerable<T> s) { return 0; }\n}\n';
eq('member line', findMemberLine(src, 'Where', 'System.Linq.Enumerable'), 4);
eq('type line', findMemberLine(src, 'Enumerable', 'System.Linq.Enumerable'), 2);
eq('type only', findMemberLine(src, undefined, 'System.Linq.Enumerable'), 2);

eq('cand decl', typeCandidates('Enumerable', '```csharp\nclass System.Linq.Enumerable\n```', 'using System.Linq;')[0], 'System.Linq.Enumerable');
eq('cand generic', typeCandidates('List', 'class System.Collections.Generic.List<T>', '')[0], 'System.Collections.Generic.List`1');
eq('cand alias', typeCandidates('Concat', 'string string.Concat(string a, string b)', '')[0], 'System.String');
eq('cand ext', typeCandidates('Where', '(extension) IEnumerable<T> IEnumerable<T>.Where<T>(Func<T,bool> p)', 'using System.Linq;').includes('System.Linq.Enumerable'), true);
eq('cand word', typeCandidates('Path', '', 'using System.IO;').includes('System.IO.Path'), true);

eq('list parse', parseTypeList('Class: System.Linq.Enumerable\nstruct System.Int32\nSystem.Foo`1\n\n<bad line>').map((t) => `${t.kind}|${t.name}`), ['class|System.Linq.Enumerable', 'struct|System.Int32', 'type|System.Foo`1']);

const refs = ['System.Linq', 'System.Private.CoreLib', 'Newtonsoft.Json', 'System.Collections'].map((n) => ({ name: n, path: `C:/x/${n}.dll` }));
eq('rank linq', rankCandidates('System.Linq.Enumerable', refs)[0].name, 'System.Linq');
eq('rank corelib', rankCandidates('System.String', refs)[0].name, 'System.Private.CoreLib');
eq('rank json', rankCandidates('Newtonsoft.Json.Linq.JObject', refs)[0].name, 'Newtonsoft.Json');

console.log(`agent27 checks: ${passed} passed, ${failed.length} failed`);
for (const f of failed) console.log(' ✗ ' + f);
process.exit(failed.length ? 1 : 0);
