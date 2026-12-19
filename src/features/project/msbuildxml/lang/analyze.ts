/** Conservative diagnostics for MSBuild files (pure: text in, findings out). */
import { PROPERTY_BY_NAME } from '../catalog/properties';
import { SDK_NAMES, isWindowsTfm } from '../catalog/items';
import { attrOf, elementChildren, innerText, scanXml, type XNode } from '../scan';

export type FindingCode = 'xml' | 'root' | 'duplicate' | 'value' | 'tfm' | 'nover' | 'cpmver' | 'sdk' | 'unknown' | 'wpf' | 'nullable';
export interface Finding { code: FindingCode; severity: 'error' | 'warning' | 'info' | 'hint'; message: string; start: number; end: number; data?: Record<string, string> }
export interface AnalyzeOptions {
  /** Is this a project file (as opposed to .props/.targets)? */
  isProject: boolean;
  /** Central Package Management on for this project. */
  cpm: boolean;
  /** Lower-cased property names that Directory.Build.props (etc.) defines. */
  inherited: ReadonlySet<string>;
  hintUnknownProperties: boolean;
  hintNullable: boolean;
}

const KNOWN_SDK_PREFIXES = ['Microsoft.NET.Sdk', 'MSTest.Sdk', 'Aspire.', 'Uno.Sdk', 'Microsoft.Build.', 'Microsoft.Docker.Sdk', 'Avalonia', 'Meadow.Sdk'];
const IMPLICIT_USING_VALUES = ['true', 'false', 'enable', 'disable'];
const TFM_PROPS = ['targetframework', 'targetframeworks', 'targetframeworkversion'];

export function analyzeMsbuild(text: string, o: AnalyzeOptions): Finding[] {
  const out: Finding[] = [];
  const scan = scanXml(text);
  for (const i of scan.issues) out.push({ code: 'xml', severity: 'error', message: i.message, start: i.start, end: Math.max(i.end, i.start + 1) });
  const root = scan.root;
  if (!root) return out;
  if (root.lname !== 'project') {
    out.push({ code: 'root', severity: 'error', message: `The root element must be <Project> (found <${root.name}>).`, start: root.start, end: root.nameEnd });
    return out;
  }
  const sdkAttr = attrOf(root, 'Sdk');
  if (sdkAttr) {
    for (const part of sdkAttr.value.split(';')) {
      const name = part.trim().split('/')[0];
      if (!name || name.includes('$(')) continue;
      const known = (SDK_NAMES as readonly string[]).includes(name) || KNOWN_SDK_PREFIXES.some((p) => name.startsWith(p) && !name.startsWith('Microsoft.NET.Sdk.'));
      if (!known) out.push({ code: 'sdk', severity: 'warning', message: `Unknown SDK "${name}". Known: ${SDK_NAMES.slice(0, 5).join(', ')}…`, start: sdkAttr.valueStart, end: sdkAttr.valueEnd });
    }
  }
  const values = new Map<string, string>();
  for (const g of elementChildren(root, 'propertygroup')) {
    const seen = new Map<string, XNode>();
    const groupCond = attrOf(g, 'Condition') !== undefined;
    for (const p of elementChildren(g)) {
      const lname = p.lname;
      const own = attrOf(p, 'Condition') !== undefined;
      const val = innerText(text, p);
      if (!own && !groupCond) values.set(lname, val);
      if (!own) {
        if (seen.has(lname)) out.push({ code: 'duplicate', severity: 'warning', message: `Property "${p.name}" is defined more than once in this PropertyGroup; the last value wins.`, start: p.start, end: p.nameEnd + (p.selfClosing ? 0 : 0) });
        seen.set(lname, p);
      }
      const def = PROPERTY_BY_NAME.get(lname);
      if (!def) {
        if (o.hintUnknownProperties && !/^(msbuild|_|vs|nuget)/i.test(p.name) && !val.includes('$(')) out.push({ code: 'unknown', severity: 'hint', message: `"${p.name}" is not a well-known MSBuild property.`, start: p.start, end: p.nameEnd });
        continue;
      }
      if (!val || val.includes('$(') || val.includes('@(')) continue;
      const allowed = lname === 'implicitusings' ? IMPLICIT_USING_VALUES : def.kind === 'bool' || def.kind === 'enum' ? def.values : undefined;
      if (allowed && !allowed.some((v) => v.toLowerCase() === val.toLowerCase())) {
        const bodyStart = p.openEnd;
        out.push({ code: 'value', severity: 'warning', message: `"${val}" is not a valid value of ${def.name}. Expected: ${allowed.join(', ')}.`, start: bodyStart, end: p.closeStart >= 0 ? p.closeStart : p.end, data: { property: def.name, allowed: allowed.join('|') } });
      }
    }
  }
  if (o.isProject && sdkAttr && !TFM_PROPS.some((n) => values.has(n) || o.inherited.has(n)) && !elementChildren(root, 'propertygroup').some((g) => attrOf(g, 'Condition') && elementChildren(g).some((p) => TFM_PROPS.includes(p.lname)))) {
    out.push({ code: 'tfm', severity: 'warning', message: 'No TargetFramework or TargetFrameworks is defined (and none is inherited from Directory.Build.props).', start: root.start, end: root.nameEnd });
  }
  const tfm = (values.get('targetframework') ?? values.get('targetframeworks') ?? '').toLowerCase();
  const wpf = ['usewpf', 'usewindowsforms'].find((n) => values.get(n)?.toLowerCase() === 'true');
  if (wpf && tfm && !tfm.includes('$(') && !tfm.split(';').some((t) => isWindowsTfm(t))) {
    const el = elementChildren(root, 'propertygroup').flatMap((g) => elementChildren(g, wpf))[0];
    if (el) out.push({ code: 'wpf', severity: 'warning', message: `${el.name} requires a Windows target framework (e.g. net8.0-windows); current: ${tfm}.`, start: el.start, end: el.nameEnd });
  }
  if (o.isProject && o.hintNullable && sdkAttr && !values.has('nullable') && !o.inherited.has('nullable') && /\.NET\.Sdk/i.test(sdkAttr.value)) {
    out.push({ code: 'nullable', severity: 'hint', message: 'Nullable reference types are not enabled for this project.', start: root.start, end: root.nameEnd });
  }
  for (const g of elementChildren(root, 'itemgroup')) {
    for (const it of elementChildren(g)) {
      if (it.lname !== 'packagereference') continue;
      const inc = attrOf(it, 'Include');
      if (!inc || attrOf(it, 'Update') || attrOf(it, 'Remove')) continue;
      const hasVersion = attrOf(it, 'Version') !== undefined || elementChildren(it, 'Version').length > 0;
      const hasOverride = attrOf(it, 'VersionOverride') !== undefined || elementChildren(it, 'VersionOverride').length > 0;
      if (!o.cpm && o.isProject && !hasVersion && !hasOverride && !inc.value.includes('$(')) {
        out.push({ code: 'nover', severity: 'warning', message: `PackageReference "${inc.value}" has no Version (Central Package Management is off).`, start: inc.valueStart, end: inc.valueEnd, data: { id: inc.value } });
      }
      if (o.cpm && hasVersion && !hasOverride) {
        const v = attrOf(it, 'Version');
        out.push({ code: 'cpmver', severity: 'warning', message: `Central Package Management is on: use VersionOverride instead of Version (NU1008).`, start: v?.start ?? it.start, end: v?.end ?? it.nameEnd, data: { id: inc.value } });
      }
    }
  }
  return out;
}
