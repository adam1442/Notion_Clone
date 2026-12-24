// Run: npx esbuild scripts/provisioning-checks.ts --bundle --platform=node --outfile=/tmp/pc.cjs && node /tmp/pc.cjs
// Pure-logic checks: menu mnemonics, language-server environment, .NET runtime selection.
import { labelParts } from '../../src/ui/menuLabels';
import { buildServerEnv, parseEnvOverrides } from '../../src/features/lsp/provisioning/serverEnv';
import { roslynRuntimeSatisfied, maxNetCoreRuntimeMajor } from '../../src/features/lsp/provisioning/runtime';
const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) { console.error('FAIL', m, JSON.stringify(a), JSON.stringify(b)); process.exit(1); } };
const L = (l: string, extra = {}) => ({ id: l, label: l, ...extra });
const p = labelParts([L('&Copy'), L('Copy Path'), L('Cut'), L('Select &&All'), L(''), L('Paste', { disabled: true })] as never);
eq(p[0], { before: '', mn: 'C', after: 'opy', key: 'c' }, 'explicit mnemonic');
eq(p[1].key, 'o', 'auto mnemonic skips used c');
eq(p[2].key, 'u', 'cut: c used, u free');
eq(p[3].before + p[3].mn + p[3].after, 'Select &All', 'literal ampersand');
eq(p[3].key, 's', 'auto s');
eq(p[5].key, '', 'disabled gets none');
const e = buildServerEnv(1536, '# c\nDOTNET_GCConserveMemory=5\nDOTNET_TieredPGO=\nBAD LINE\nFOO=bar=baz');
eq(e.DOTNET_GCHeapHardLimit, '60000000', 'hex 1536MB');
eq(e.DOTNET_GCConserveMemory, '5', 'override');
eq('DOTNET_TieredPGO' in e, false, 'removed');
eq(e.FOO, 'bar=baz', 'value with =');
eq(e.DOTNET_GCgen0MaxBudget, '600000', 'gen0');
eq(e.MSBUILDDISABLENODEREUSE, '1', 'msbuild');
const u = buildServerEnv(0, '');
eq('DOTNET_GCHeapHardLimit' in u || 'DOTNET_GCConserveMemory' in u, false, 'no cap => no tuning');
eq(parseEnvOverrides('A=1\n=x\n1B=2').size, 1, 'invalid keys');
eq(maxNetCoreRuntimeMajor(['Microsoft.AspNetCore.App 10.0.0 [x]', 'Microsoft.NETCore.App 8.0.4 [C:\\x]', 'Microsoft.NETCore.App 9.0.1 [y]']), 9, 'runtime major');
eq(roslynRuntimeSatisfied({ sdks: ['8.0.100 [x]'], runtimes: ['Microsoft.NETCore.App 8.0.4 [x]'] }), false, 'net8 insufficient');
eq(roslynRuntimeSatisfied({ sdks: ['9.0.100 [x]'] }), true, 'sdk9');
eq(roslynRuntimeSatisfied({ sdks: [] }), false, 'none');
console.log('ts logic tests OK');
