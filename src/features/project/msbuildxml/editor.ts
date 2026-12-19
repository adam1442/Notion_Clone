/**
 * MsbuildXmlEditor — format-preserving, minimal-diff edits of MSBuild project files (.csproj/.props/.targets).
 * It never re-serialises the document: every operation computes small text edits against the scanner's ranges, so
 * comments, attribute order, indentation, EOL style, BOM and Persian text stay byte-identical outside the edit.
 * Conditional PropertyGroups/items are never edited silently: only unconditional ones, or an exact `condition` match.
 */
import { applyTextEdits, detectFormat, lineIndent, lineStart, removalRange, type FileFormat, type TextEdit } from './format';
import { attrOf, elementChildren, encodeAttr, encodeText, innerText, scanXml, type XNode, type XmlScan } from './scan';

export interface PropInfo { name: string; value: string; node: XNode; group: XNode; groupCondition?: string; ownCondition?: string; conditional: boolean }
export interface ItemInfo {
  type: string;
  spec: 'Include' | 'Update' | 'Remove' | '';
  value: string;
  attrs: Record<string, string>;
  meta: Record<string, string>;
  node: XNode;
  group: XNode;
  conditional: boolean;
}
export interface EditResult { ok: boolean; changed: boolean; error?: string }

/** Metadata names written as attributes (everything else becomes a child element). */
const ATTR_KEYS = new Set(['include', 'update', 'remove', 'version', 'versionoverride', 'privateassets', 'includeassets', 'excludeassets', 'condition', 'label', 'generatepathproperty', 'alias', 'exclude']);
const SPECS = ['Include', 'Update', 'Remove'] as const;
const OK: EditResult = { ok: true, changed: false };

export class MsbuildXmlEditor {
  text: string;
  private sc: XmlScan;

  constructor(text: string) {
    this.text = text;
    this.sc = scanXml(text);
  }

  get scan(): XmlScan { return this.sc; }
  get root(): XNode | undefined { return this.sc.root?.lname === 'project' ? this.sc.root : undefined; }
  get format(): FileFormat { return detectFormat(this.text, this.sc); }

  private guard(): EditResult | null {
    if (!this.root) return { ok: false, changed: false, error: 'The file has no <Project> root element.' };
    const bad = this.sc.issues[0];
    if (bad) return { ok: false, changed: false, error: `The file is not well-formed XML (${bad.message}); fix it in the text editor first.` };
    return null;
  }

  private commit(edits: TextEdit[]): EditResult {
    if (!edits.length) return OK;
    this.text = applyTextEdits(this.text, edits);
    this.sc = scanXml(this.text);
    return { ok: true, changed: true };
  }

  private fail(error: string): EditResult { return { ok: false, changed: false, error }; }

  // ───────────────────────────── reading

  properties(): PropInfo[] {
    const out: PropInfo[] = [];
    if (!this.root) return out;
    for (const g of elementChildren(this.root, 'propertygroup')) {
      const gc = attrOf(g, 'Condition')?.value;
      for (const p of elementChildren(g)) {
        const oc = attrOf(p, 'Condition')?.value;
        out.push({ name: p.name, value: innerText(this.text, p), node: p, group: g, groupCondition: gc, ownCondition: oc, conditional: gc !== undefined || oc !== undefined });
      }
    }
    return out;
  }

  /** Effective unconditional value (last one wins, like MSBuild). */
  getProperty(name: string): string | undefined {
    const w = name.toLowerCase();
    const all = this.properties().filter((p) => p.name.toLowerCase() === w && !p.conditional);
    return all.length ? all[all.length - 1].value : undefined;
  }

  items(type?: string): ItemInfo[] {
    const out: ItemInfo[] = [];
    if (!this.root) return out;
    const want = type?.toLowerCase();
    for (const g of elementChildren(this.root, 'itemgroup')) {
      const gc = attrOf(g, 'Condition') !== undefined;
      for (const it of elementChildren(g)) {
        if (want && it.lname !== want) continue;
        const attrs: Record<string, string> = {};
        for (const a of it.attrs) attrs[a.name] = a.value;
        const meta: Record<string, string> = {};
        for (const c of elementChildren(it)) meta[c.name] = innerText(this.text, c);
        const spec = SPECS.find((s) => attrOf(it, s)) ?? '';
        out.push({ type: it.name, spec, value: spec ? (attrOf(it, spec)?.value ?? '') : '', attrs, meta, node: it, group: g, conditional: gc || attrOf(it, 'Condition') !== undefined });
      }
    }
    return out;
  }

  // ───────────────────────────── low level helpers

  private appendChild(el: XNode, lines: string[], blankBefore = false): TextEdit | null {
    const f = this.format;
    const base = lineIndent(this.text, el.start);
    const body = lines.map((l) => base + f.unit + l).join(f.eol);
    if (el.selfClosing) return { start: el.attrsEnd, end: el.end, text: `>${f.eol}${body}${f.eol}${base}</${el.name}>` };
    if (el.closeStart < 0) return null;
    const kids = el.children.filter((c) => c.type !== 'text');
    if (kids.length) {
      const last = kids[kids.length - 1];
      return { start: last.end, end: last.end, text: `${blankBefore ? f.eol : ''}${f.eol}${body}` };
    }
    return { start: el.openEnd, end: el.closeStart, text: `${f.eol}${body}${f.eol}${base}` };
  }

  private setText(node: XNode, value: string): TextEdit | null {
    const enc = encodeText(value);
    if (node.selfClosing) return { start: node.attrsEnd, end: node.end, text: `>${enc}</${node.name}>` };
    if (node.closeStart < 0) return null;
    if (node.children.some((c) => c.type === 'element')) return null;
    return { start: node.openEnd, end: node.closeStart, text: enc };
  }

  private removeNodes(nodes: XNode[]): EditResult {
    const byParent = new Map<XNode, XNode[]>();
    for (const n of nodes) if (n.parent) byParent.set(n.parent, [...(byParent.get(n.parent) ?? []), n]);
    const edits: TextEdit[] = [];
    for (const [parent, list] of byParent) {
      const remaining = parent.children.filter((c) => c.type !== 'text' && !list.includes(c));
      const groupish = parent.lname === 'propertygroup' || parent.lname === 'itemgroup';
      if (!remaining.length && groupish && !attrOf(parent, 'Label') && parent.parent === this.root) {
        const [s, e] = removalRange(this.text, parent);
        const [bs, be] = this.eatBlank(s, e);
        edits.push({ start: bs, end: be, text: '' });
      } else {
        for (const n of list) { const [s, e] = removalRange(this.text, n); edits.push({ start: s, end: e, text: '' }); }
      }
    }
    return this.commit(edits);
  }

  /** When a whole group is removed, also eat one adjacent blank line so no double blank line is left. */
  private eatBlank(s: number, e: number): [number, number] {
    const next = /^[ \t]*\r?\n/.exec(this.text.slice(e));
    if (next) return [s, e + next[0].length];
    const prev = /\r?\n[ \t]*\r?\n$/.exec(this.text.slice(Math.max(0, s - 64), s));
    if (prev && /^[ \t]*<\//.test(this.text.slice(e))) return [s - (prev[0].length - (prev[0].startsWith('\r\n') ? 2 : 1)), e];
    return [s, e];
  }

  // ───────────────────────────── properties

  private targetGroup(condition?: string): XNode | undefined {
    if (!this.root) return undefined;
    const groups = elementChildren(this.root, 'propertygroup');
    if (condition !== undefined) return groups.find((g) => attrOf(g, 'Condition')?.value.trim() === condition.trim() && !attrOf(g, 'Label'));
    return groups.find((g) => !attrOf(g, 'Condition') && !attrOf(g, 'Label'));
  }

  /** Sets (or creates) a property. `condition` targets the PropertyGroup with exactly that Condition (created when missing). */
  setProperty(name: string, value: string, opts: { condition?: string } = {}): EditResult {
    const g0 = this.guard();
    if (g0) return g0;
    const w = name.toLowerCase();
    const cond = opts.condition;
    const found = this.properties().filter((p) => p.name.toLowerCase() === w && !p.ownCondition && (cond === undefined ? p.groupCondition === undefined : p.groupCondition?.trim() === cond.trim()));
    if (found.length) {
      const t = found[found.length - 1];
      if (t.value === value) return OK;
      const e = this.setText(t.node, value);
      return e ? this.commit([e]) : this.fail(`<${t.node.name}> contains child elements and cannot be edited as text.`);
    }
    const line = value === '' ? `<${name} />` : `<${name}>${encodeText(value)}</${name}>`;
    const grp = this.targetGroup(cond);
    const root = this.root as XNode;
    if (grp) {
      const e = this.appendChild(grp, [line]);
      return e ? this.commit([e]) : this.fail('The PropertyGroup is not closed.');
    }
    const f = this.format;
    const open = cond === undefined ? '<PropertyGroup>' : `<PropertyGroup Condition="${encodeAttr(cond)}">`;
    const lines = [open, f.unit + line, '</PropertyGroup>'];
    if (cond === undefined && !root.selfClosing) {
      const body = lines.map((l) => f.unit + l).join(f.eol);
      return this.commit([{ start: root.openEnd, end: root.openEnd, text: f.eol + body }]);
    }
    const e = this.appendChild(root, lines, true);
    return e ? this.commit([e]) : this.fail('The <Project> element is not closed.');
  }

  /** Removes every matching property of unconditional groups (or of the group with `condition`). */
  removeProperty(name: string, opts: { condition?: string } = {}): EditResult {
    const g0 = this.guard();
    if (g0) return g0;
    const w = name.toLowerCase();
    const cond = opts.condition;
    const hit = this.properties().filter((p) => p.name.toLowerCase() === w && !p.ownCondition && (cond === undefined ? p.groupCondition === undefined : p.groupCondition?.trim() === cond.trim()));
    return hit.length ? this.removeNodes(hit.map((h) => h.node)) : OK;
  }

  // ───────────────────────────── items

  private find(type: string, spec: string, value: string): ItemInfo | undefined {
    const all = this.items(type).filter((i) => i.spec.toLowerCase() === spec.toLowerCase() && i.value.toLowerCase() === value.toLowerCase());
    return all.find((i) => !i.conditional) ?? all[0];
  }

  addItem(type: string, spec: 'Include' | 'Update' | 'Remove', value: string, attrs: [string, string][] = [], meta: [string, string][] = []): EditResult {
    const g0 = this.guard();
    if (g0) return g0;
    if (spec === 'Include' && this.items(type).some((i) => i.spec === 'Include' && !i.conditional && i.value.toLowerCase() === value.toLowerCase())) return this.fail(`${type} "${value}" already exists.`);
    const f = this.format;
    const at = [[spec, value] as [string, string], ...attrs].map(([k, v]) => `${k}="${encodeAttr(v)}"`).join(' ');
    const lines = meta.length
      ? [`<${type} ${at}>`, ...meta.map(([k, v]) => `${f.unit}<${k}>${encodeText(v)}</${k}>`), `</${type}>`]
      : [`<${type} ${at} />`];
    const same = this.items(type).find((i) => !i.conditional && !attrOf(i.group, 'Label'));
    if (same) {
      const e = this.appendChild(same.group, lines);
      return e ? this.commit([e]) : this.fail('The ItemGroup is not closed.');
    }
    const e = this.appendChild(this.root as XNode, ['<ItemGroup>', ...lines.map((l) => f.unit + l), '</ItemGroup>'], true);
    return e ? this.commit([e]) : this.fail('The <Project> element is not closed.');
  }

  removeItem(type: string, spec: 'Include' | 'Update' | 'Remove', value: string): EditResult {
    const g0 = this.guard();
    if (g0) return g0;
    const hit = this.items(type).filter((i) => i.spec === spec && i.value.toLowerCase() === value.toLowerCase() && !i.conditional);
    return hit.length ? this.removeNodes(hit.map((h) => h.node)) : this.fail(`${type} "${value}" was not found in an unconditional ItemGroup.`);
  }

  /** `patch`: value = set/add, null = remove. Attribute-style metadata stays an attribute, element-style stays an element. */
  updateItem(type: string, spec: 'Include' | 'Update' | 'Remove', value: string, patch: Record<string, string | null>): EditResult {
    const g0 = this.guard();
    if (g0) return g0;
    let changed = false;
    for (const [key, v] of Object.entries(patch)) {
      const it = this.find(type, spec, value);
      if (!it) return this.fail(`${type} "${value}" was not found.`);
      if (it.conditional) return this.fail(`${type} "${value}" is defined in a conditional group; edit it in the text editor.`);
      const node = it.node;
      const a = attrOf(node, key);
      const child = elementChildren(node, key)[0];
      let edit: TextEdit | null = null;
      if (a) {
        if (v === null) {
          let s = a.start;
          while (s > 0 && (this.text[s - 1] === ' ' || this.text[s - 1] === '\t')) s--;
          edit = { start: s, end: a.end, text: '' };
        } else if (a.value !== v) edit = { start: a.valueStart, end: a.valueEnd, text: encodeAttr(v) };
      } else if (child) {
        if (v === null) { const [s, e] = removalRange(this.text, child); edit = { start: s, end: e, text: '' }; }
        else if (innerText(this.text, child) !== v) edit = this.setText(child, v);
      } else if (v !== null) {
        edit = ATTR_KEYS.has(key.toLowerCase()) ? { start: node.attrsEnd, end: node.attrsEnd, text: ` ${key}="${encodeAttr(v)}"` } : this.appendChild(node, [`<${key}>${encodeText(v)}</${key}>`]);
      }
      if (edit) { const r = this.commit([edit]); changed = changed || r.changed; }
    }
    return { ok: true, changed };
  }

  /** Line (1-based) of an element start — used by “View XML”. */
  lineOf(node: XNode): number {
    return lineStart(this.text, node.start) === 0 ? 1 : this.text.slice(0, node.start).split('\n').length;
  }
}
