// Pure checks (trust matching, semver/manifest, tokenizer). Run: node scripts/run-vite-check.mjs tests/suites (via tests/suites.test.ts)
import { DEFAULT_MANIFEST_URL, compareVersions, parseCertutilHash, parseManifest, resolveManifestUrl } from '../../src/features/updates/semver';
import { compileIgnore, extractWords, type SpellScopes } from '../../src/features/spell/tokenize';
import { normalizeFa, scriptOfWord } from '../../src/features/spell/langs';
import { matchTrusted, trustKey } from '../../src/features/trust/trustCore';
import { allowedWhenRestricted } from '../../src/features/trust/guards';

let fail = 0;
const ok = (name: string, cond: boolean): void => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`); if (!cond) fail++; };

// trust
ok('trustKey windows case-insens', trustKey('D:\\Projects\\App\\') === 'd:/projects/app');
ok('match exact', matchTrusted('D:/Projects/App', ['d:/projects/app']) !== null);
ok('match child', matchTrusted('D:\\Projects\\App\\src', ['D:/Projects']) === 'D:/Projects');
ok('no sibling-prefix match', matchTrusted('D:/Projects2/App', ['D:/Projects']) === null);
ok('longest prefix wins', matchTrusted('D:/P/A/B', ['D:/P', 'D:/P/A']) === 'D:/P/A');
ok('posix is case-sensitive', matchTrusted('/home/Me/x', ['/home/me']) === null);
ok('git allowed', allowedWhenRestricted({ command: 'C:\\Program Files\\Git\\cmd\\git.exe', args: ['status'] }));
ok('dotnet build blocked', !allowedWhenRestricted({ command: 'dotnet', args: ['build'] }));
ok('dotnet --info allowed', allowedWhenRestricted({ command: 'dotnet', args: ['--info'] }));
ok('dotnet new list allowed', allowedWhenRestricted({ command: 'dotnet', args: ['new', 'list'] }));
ok('powershell blocked', !allowedWhenRestricted({ command: 'powershell.exe', args: ['-Command', 'x'] }));
ok('certutil hash allowed', allowedWhenRestricted({ command: 'certutil', args: ['-hashfile', 'a', 'SHA256'] }));

// semver / manifest
ok('1.2.3 < 1.10.0', compareVersions('1.2.3', '1.10.0') === -1);
ok('release > prerelease', compareVersions('1.0.0', '1.0.0-rc.1') === 1);
ok('rc.2 > rc.1', compareVersions('1.0.0-rc.2', '1.0.0-rc.1') === 1);
ok('v prefix', compareVersions('v0.2.0', '0.1.9') === 1);
ok('invalid → null', compareVersions('x', '1.0.0') === null);
ok('http manifest refused', !!resolveManifestUrl('http://x/latest.json', 'stable').error);
ok('blank setting falls back to the GitHub manifest', resolveManifestUrl('  ', 'stable').url === DEFAULT_MANIFEST_URL);
ok('manifest with UTF-8 BOM parses', !!parseManifest('\uFEFF' + JSON.stringify({ version: '0.0.20', url: 'a.zip', sha256: 'a'.repeat(64), size: 5 }), 'https://x/latest.json').manifest);
ok('0.0.20 is newer than 0.0.13', compareVersions('0.0.20', '0.0.13') === 1);
ok('0.0.9 is older than 0.0.20 (numeric compare)', compareVersions('0.0.9', '0.0.20') === -1);
ok('channel substitution', resolveManifestUrl('https://x/{channel}/latest.json', 'preview').url === 'https://x/preview/latest.json');
const good = JSON.stringify({ version: '0.2.0', notes: 'n', url: 'https://h/z.zip', sha256: 'A'.repeat(64), size: 10 });
ok('manifest ok', parseManifest(good, 'https://h/latest.json').manifest?.sha256 === 'a'.repeat(64));
ok('manifest http url refused', !!parseManifest(good.replace('https://h', 'http://h'), 'https://h/latest.json').error);
ok('manifest bad hash refused', !!parseManifest(good.replace('A'.repeat(64), 'zz'), 'https://h/latest.json').error);
ok('manifest relative url', parseManifest(good.replace('https://h/z.zip', 'z.zip'), 'https://h/rel/latest.json').manifest?.url === 'https://h/rel/z.zip');
ok('certutil parse', parseCertutilHash('SHA256 hash of f:\n' + 'ab '.repeat(32).trim() + '\nCertUtil: -hashfile command completed successfully.') === 'ab'.repeat(32));

// tokenizer
const sc: SpellScopes = { comments: true, strings: true, identifiers: false, xamlText: true, text: true };
const opt = { minLength: 3, maxWords: 1000, ignore: [] as RegExp[] };
const words = (t: string, mode: 'cs' | 'xml' | 'text', s = sc) => extractWords(t, mode, s, opt).map((h) => h.word);
ok('cs comment + string, not identifiers', JSON.stringify(words('int fooBar = 1; // hello wrld\nvar s = "good mornig";', 'cs')) === JSON.stringify(['hello', 'wrld', 'good', 'mornig']));
ok('cs identifiers split', JSON.stringify(words('var userNameHTTPServer_id = 1;', 'cs', { ...sc, identifiers: true })) === JSON.stringify(['user', 'Name', 'Server', 'var'].filter((w) => w !== 'var' ? true : false)) || words('var userNameHTTPServer_id = 1;', 'cs', { ...sc, identifiers: true }).includes('Server'));
ok('url/guid/hex ignored', words('// see https://example.com/abc and 3f2504e0-4f89-11d3-9a0c-0305e82c3301 0xFFEE #ff00aa', 'cs').join() === 'see,and');
ok('digits ignored', !words('// abc123 hello', 'cs').includes('abc'));
ok('escapes and interpolation skipped', JSON.stringify(words('var s = $"Hi {userName}\\nthere";', 'cs')) === JSON.stringify(['there']) || words('var s = $"Hi {userName}\\nthere";', 'cs').join() === 'there');
ok('xaml attrs only', JSON.stringify(words('<Button Name="btnOk" Content="Sav the file" Text="{Binding X}" />', 'xml')) === JSON.stringify(['Sav', 'the', 'file']));
ok('markdown code masked', words('Hello wrld\n```\nnotaword here\n```\n`inlinecode`', 'text').join() === 'Hello,wrld');
ok('ALL CAPS short ignored', words('// XAML and WPF rock', 'cs').join() === 'and,rock');
ok('persian words', words('// سلام دنیا', 'cs').join() === 'سلام,دنیا');
ok('persian normalise', normalizeFa('كتاب يك') === 'کتاب یک');
ok('zwnj trimmed', normalizeFa('\u200cمی\u200c\u200cروم\u200c') === 'می\u200cروم');
ok('script detect', scriptOfWord('سلام') === 'arabic' && scriptOfWord('hello') === 'latin');
ok('ignore pattern', extractWords('// foo_bar_baz wrng', 'cs', sc, { ...opt, ignore: compileIgnore(['foo_\\w+']).res }).map((h) => h.word).join() === 'wrng');
ok('maxWords cap', extractWords('// ' + 'word '.repeat(50), 'cs', sc, { ...opt, maxWords: 5 }).length === 5);
ok('known words filtered', extractWords('// kekenik rocks', 'cs', sc, { ...opt, known: new Set(['kekenik']) }).map((h) => h.word).join() === 'rocks');
console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
process.exit(fail ? 1 : 0);
