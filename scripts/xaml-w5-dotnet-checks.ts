// W5 WP-C/D: SDK / runtime parsing and decisions (pure) + .NET 11 project-system sanity (TFMs, LangVersion options, global.json).
import { desktopRuntimeCheck, dotnetNewFramework, parseRuntimes, parseSdks, pickSdk, sdkInfoFrom, sdkNewerThanServer } from '@/features/dotnet/sdkRuntime';
import { LANGVERSIONS } from '@/features/project/msbuildxml/catalog/items';
import { eq, finish, ok, t } from './w5-kit';
import * as fs from 'node:fs';
const readFileSync = fs.readFileSync;

const MIX = (xs: string[]): string => xs.map((v) => `${v} [C:\\Program Files\\dotnet\\sdk]`).join('\r\n');
const RT = (xs: [string, string][]): string => xs.map(([n, v]) => `${n} ${v} [C:\\Program Files\\dotnet\\shared\\${n}]`).join('\r\n');
t('sdk', 'single SDK 8', () => eq(sdkInfoFrom(MIX(['8.0.404'])), { installed: true, sdk: '8.0.404', tfm: 'net8.0', all: ['8.0.404'] }));
t('sdk', 'mix 8+9+10: highest stable wins', () => eq(sdkInfoFrom(MIX(['8.0.404', '10.0.100', '9.0.300'])).tfm, 'net10.0'));
t('sdk', 'mix with 11 preview: stable 10 wins (preview is not claimed as default)', () => eq(sdkInfoFrom(MIX(['10.0.100', '11.0.100-preview.3.26123.4'])).sdk, '10.0.100'));
t('sdk', 'only an 11 preview installed → it is used', () => eq(sdkInfoFrom(MIX(['11.0.100-preview.3.26123.4'])).tfm, 'net11.0'));
t('sdk', '11 stable + 8', () => eq(sdkInfoFrom(MIX(['8.0.404', '11.0.100'])).tfm, 'net11.0'));
t('sdk', 'allowPrerelease picks the preview', () => eq(pickSdk(parseSdks(MIX(['10.0.100', '11.0.100-rc.1.26200.1'])), true)?.major, 11));
t('sdk', 'patch ordering 8.0.100 < 8.0.404 < 8.0.1xx', () => eq(pickSdk(parseSdks(MIX(['8.0.404', '8.0.100', '8.0.303'])))?.version, '8.0.404'));
t('sdk', 'nothing installed → no SDK claimed', () => eq(sdkInfoFrom('').installed, false));
t('sdk', 'failure (undefined stdout) → no SDK claimed', () => eq(sdkInfoFrom(undefined).sdk, ''));
t('sdk', 'noise lines ignored', () => eq(parseSdks('Welcome to .NET\n\n9.0.100 [/usr/share/dotnet/sdk]\nWARNING x').length, 1));
t('sdk', 'dotnet new -f for 11 + windows', () => eq(dotnetNewFramework(sdkInfoFrom(MIX(['11.0.100'])), true), 'net11.0-windows'));
t('sdk', 'dotnet new -f is null without SDK', () => eq(dotnetNewFramework(sdkInfoFrom(''), true), null));
t('sdk', 'dotnet new -f follows the installed 8', () => eq(dotnetNewFramework(sdkInfoFrom(MIX(['8.0.404']))), 'net8.0'));
t('runtime', 'parse desktop runtimes', () => eq(parseRuntimes(RT([['Microsoft.NETCore.App', '8.0.11'], ['Microsoft.WindowsDesktop.App', '8.0.11'], ['Microsoft.WindowsDesktop.App', '11.0.0-preview.3.26123.2']])).map((r) => `${r.name}:${r.major}`), ['Microsoft.NETCore.App:8', 'Microsoft.WindowsDesktop.App:8', 'Microsoft.WindowsDesktop.App:11']));
t('runtime', 'net11.0-windows with only 8 installed → missing, message names 11', () => {
  const c = desktopRuntimeCheck(['net11.0-windows'], RT([['Microsoft.WindowsDesktop.App', '8.0.11']]));
  return ok(c.length === 1 && !c[0].ok && /\.NET 11 Desktop Runtime/.test(c[0].message) && /8\.x/.test(c[0].message), JSON.stringify(c));
});
t('runtime', 'net11.0-windows with 8 and 11 installed → ok', () => eq(desktopRuntimeCheck(['net11.0-windows'], RT([['Microsoft.WindowsDesktop.App', '8.0.11'], ['Microsoft.WindowsDesktop.App', '11.0.0']])).map((c) => c.ok), [true]));
t('runtime', 'multi-targeting reports each windows TFM', () => eq(desktopRuntimeCheck(['net8.0-windows', 'net11.0-windows'], RT([['Microsoft.WindowsDesktop.App', '8.0.11']])).map((c) => [c.major, c.ok]), [[8, true], [11, false]]));
t('runtime', 'non-windows TFM is skipped', () => eq(desktopRuntimeCheck(['net11.0'], RT([])), []));
t('runtime', 'unknown runtime list (undefined) never warns', () => eq(desktopRuntimeCheck(['net11.0-windows'], undefined), []));
t('runtime', 'NETCore.App alone is not a desktop runtime', () => eq(desktopRuntimeCheck(['net8.0-windows'], RT([['Microsoft.NETCore.App', '8.0.11']]))[0].ok, false));
t('server', 'SDK newer than the server → message; equal → null', () => ok(sdkNewerThanServer(11, 10) !== null && sdkNewerThanServer(10, 10) === null, 'message only when newer'));
t('langversion', 'LangVersion catalog offers 14.0 and 15.0 (docs: configure-language-version)', () => ok(['15.0', '14.0', '13.0', 'preview', 'latestMajor'].every((v) => (LANGVERSIONS as readonly string[]).includes(v)), 'versions'));
t('langversion', 'project properties page offers 14.0/15.0', () => ok(/'15\.0', '14\.0'/.test(readFileSync('src/features/project/properties/fields.ts', 'utf8')), 'fields.ts'));
t('templates', 'wpf app template targets net11.0-windows', () => ok(readdirTexts().some((s) => /net11\.0-windows/.test(s)), 'template with net11.0-windows'));
function readdirTexts(): string[] {
  const out: string[] = [];
  const walk = (d: string): void => { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(`${d}/${e.name}`) : out.push(fs.readFileSync(`${d}/${e.name}`, 'utf8')); };
  walk('src/features/project/templates');
  walk('src/demo');
  return out;
}
finish('W5 .NET 11 SDK/runtime logic');
