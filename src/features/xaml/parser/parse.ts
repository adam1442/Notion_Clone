import { LineIndex } from './lineIndex';
import type { DiagSeverity, ParseDiagnostic, Range, XamlAttribute, XamlDocument, XamlElement, XamlName } from './types';

const LT = 60;
const GT = 62;
const SLASH = 47;
const EQ = 61;
const DQ = 34;
const SQ = 39;
const BANG = 33;
const QM = 63;
const HI_NAME = /[\p{L}\p{N}\p{M}\u200C\u200D\u00B7]/u;
const ENTITY = /&(?:#x[0-9A-Fa-f]+|#[0-9]+|amp|lt|gt|quot|apos);/y;
const ENTITY_G = /&(?:#x([0-9A-Fa-f]+)|#([0-9]+)|(amp|lt|gt|quot|apos));/g;

export const isWs = (c: number): boolean => c === 32 || c === 9 || c === 10 || c === 13 || c === 0xfeff;

function hiName(c: number): boolean {
  return (c >= 0xd800 && c <= 0xdfff) || HI_NAME.test(String.fromCharCode(c));
}
export function isNameStart(c: number): boolean {
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 58 || (c > 127 && hiName(c));
}
export function isNameChar(c: number): boolean {
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95 || c === 58 || c === 46 || c === 45 || (c > 127 && hiName(c));
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Decodes the five predefined entities and numeric character references. Unknown `&…` sequences are left as-is. */
export function decodeEntities(s: string): string {
  if (s.indexOf('&') < 0) return s;
  return s.replace(ENTITY_G, (_m, hex: string | undefined, dec: string | undefined, named: string | undefined) => {
    if (named) return NAMED[named];
    const cp = hex ? parseInt(hex, 16) : parseInt(dec ?? '0', 10);
    try {
      return String.fromCodePoint(cp);
    } catch {
      return '\uFFFD';
    }
  });
}

export function makeName(text: string, s: number, e: number): XamlName {
  const full = text.slice(s, e);
  const c = full.indexOf(':');
  if (c < 0) {
    const r = { start: s, end: e };
    return { full, prefix: '', local: full, range: r, prefixRange: null, localRange: r };
  }
  return {
    full,
    prefix: full.slice(0, c),
    local: full.slice(c + 1),
    range: { start: s, end: e },
    prefixRange: { start: s, end: s + c },
    localRange: { start: s + c + 1, end: e },
  };
}

/**
 * Tolerant XAML/XML parser. Never throws; always returns a usable tree.
 * Recovery rules:
 *  - a start tag that is not terminated (`<Grid.`, `<Button Content=` at EOF, or interrupted by the next `<`) becomes a
 *    leaf element flagged `startTagUnterminated` and is NOT pushed on the stack (following siblings stay siblings);
 *  - a mismatched end tag pops to the nearest ancestor with the same name (skipped elements are flagged `unclosed`);
 *    an end tag matching nothing is reported and ignored;
 *  - stray `<`, junk characters inside tags, unquoted / missing / unterminated values are reported and skipped.
 */
export function parseXaml(text: string, version = 0): XamlDocument {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const n = text.length;
  const diagnostics: ParseDiagnostic[] = [];
  const elements: XamlElement[] = [];
  const roots: XamlElement[] = [];
  const comments: Range[] = [];
  const cdata: Range[] = [];
  const stack: XamlElement[] = [];
  let nextId = 0;
  let strayTextReported = false;

  const diag = (start: number, end: number, code: string, message: string, severity: DiagSeverity = 'error'): void => {
    diagnostics.push({ range: { start, end: Math.max(end, start) }, code, message, severity });
  };

  const checkEntities = (start: number, end: number): void => {
    const seg = text.substring(start, end);
    let a = seg.indexOf('&');
    while (a >= 0) {
      ENTITY.lastIndex = start + a;
      const m = ENTITY.exec(text);
      if (m && start + a + m[0].length <= end) a = seg.indexOf('&', a + m[0].length);
      else {
        diag(start + a, Math.min(end, start + a + 1), 'xml.invalidEntity', 'Invalid entity reference. Use &amp; for a literal ampersand.');
        a = seg.indexOf('&', a + 1);
      }
    }
  };

  const attach = (el: XamlElement, ownSpace?: boolean): void => {
    const parent = stack.length ? stack[stack.length - 1] : null;
    el.parent = parent;
    el.depth = parent ? parent.depth + 1 : 0;
    el.preserveSpace = parent ? parent.preserveSpace : false;
    if (ownSpace !== undefined) el.preserveSpace = ownSpace;
    if (parent) parent.children.push(el);
    else {
      roots.push(el);
      if (roots.length > 1) diag(el.name.range.start, el.name.range.end, 'xml.multipleRoots', 'Only one root element is allowed in a XAML document.');
    }
    elements.push(el);
  };

  const handleText = (start: number, end: number): void => {
    checkEntities(start, end);
    let blank = true;
    for (let k = start; k < end; k++) {
      if (!isWs(text.charCodeAt(k))) {
        blank = false;
        break;
      }
    }
    const top = stack.length ? stack[stack.length - 1] : null;
    if (!top) {
      if (!blank && !strayTextReported) {
        strayTextReported = true;
        diag(start, end, 'xml.textOutsideRoot', 'Text content is not allowed outside the root element.');
      }
      return;
    }
    if (!blank || top.preserveSpace) top.text.push({ start, end });
  };

  const readStartTag = (lt: number): void => {
    let j = lt + 1;
    while (j < n && isNameChar(text.charCodeAt(j))) j++;
    const name = makeName(text, lt + 1, j);
    const el: XamlElement = {
      id: nextId++,
      name,
      startTag: { start: lt, end: j },
      range: { start: lt, end: j },
      attributes: [],
      children: [],
      parent: null,
      selfClosing: false,
      isPropertyElement: false,
      ownerName: '',
      propName: '',
      text: [],
      unclosed: false,
      startTagUnterminated: false,
      preserveSpace: false,
      depth: 0,
    };
    const dot = name.local.indexOf('.');
    if (dot > 0) {
      el.isPropertyElement = true;
      el.ownerName = name.local.slice(0, dot);
      el.propName = name.local.slice(dot + 1);
    }
    let terminated = false;
    let ownSpace: boolean | undefined;
    for (;;) {
      while (j < n && isWs(text.charCodeAt(j))) j++;
      if (j >= n) break;
      const c = text.charCodeAt(j);
      if (c === GT) {
        j++;
        terminated = true;
        break;
      }
      if (c === SLASH && text.charCodeAt(j + 1) === GT) {
        j += 2;
        terminated = true;
        el.selfClosing = true;
        break;
      }
      if (c === LT) break;
      if (c === SLASH) {
        diag(j, j + 1, 'xml.unexpectedChar', "Unexpected '/' in start tag.");
        j++;
        continue;
      }
      if (!isNameStart(c)) {
        diag(j, j + 1, 'xml.unexpectedChar', `Unexpected character '${text[j]}' in start tag.`);
        j++;
        continue;
      }
      // ---- attribute
      const aStart = j;
      while (j < n && isNameChar(text.charCodeAt(j))) j++;
      const aName = makeName(text, aStart, j);
      let k = j;
      while (k < n && isWs(text.charCodeAt(k))) k++;
      const attr: XamlAttribute = {
        name: aName,
        hasEquals: false,
        equalsOffset: -1,
        value: '',
        raw: '',
        valueRange: { start: j, end: j },
        fullRange: { start: aStart, end: j },
        quote: '',
        terminated: true,
        isNamespaceDecl: aName.full === 'xmlns' || aName.prefix === 'xmlns',
        nsPrefix: aName.full === 'xmlns' ? '' : aName.prefix === 'xmlns' ? aName.local : null,
        element: el,
      };
      if (text.charCodeAt(k) === EQ) {
        attr.hasEquals = true;
        attr.equalsOffset = k;
        k++;
        while (k < n && isWs(text.charCodeAt(k))) k++;
        const q = text.charCodeAt(k);
        if (q === DQ || q === SQ) {
          let e = k + 1;
          while (e < n) {
            const ch = text.charCodeAt(e);
            if (ch === q || ch === LT) break;
            e++;
          }
          attr.quote = q === DQ ? '"' : "'";
          attr.valueRange = { start: k + 1, end: e };
          if (e < n && text.charCodeAt(e) === q) {
            attr.fullRange = { start: aStart, end: e + 1 };
            j = e + 1;
          } else {
            attr.terminated = false;
            attr.fullRange = { start: aStart, end: e };
            diag(k, e, 'xml.unterminatedString', `Unterminated attribute value for '${aName.full}'.`);
            j = e;
          }
        } else if (k >= n || q === GT || q === LT || (q === SLASH && text.charCodeAt(k + 1) === GT)) {
          attr.valueRange = { start: k, end: k };
          attr.fullRange = { start: aStart, end: k };
          diag(aStart, k, 'xml.missingValue', `Expected a quoted value for attribute '${aName.full}'.`);
          j = k;
        } else {
          let e = k;
          while (e < n) {
            const ch = text.charCodeAt(e);
            if (isWs(ch) || ch === GT || ch === LT || (ch === SLASH && text.charCodeAt(e + 1) === GT)) break;
            e++;
          }
          attr.valueRange = { start: k, end: e };
          attr.fullRange = { start: aStart, end: e };
          diag(k, e, 'xml.unquotedValue', `Attribute value for '${aName.full}' must be enclosed in quotes.`);
          j = e;
        }
        attr.raw = text.slice(attr.valueRange.start, attr.valueRange.end);
        if (attr.raw.indexOf('&') >= 0) {
          attr.value = decodeEntities(attr.raw);
          checkEntities(attr.valueRange.start, attr.valueRange.end);
        } else attr.value = attr.raw;
      } else {
        diag(aStart, j, 'xml.attributeWithoutValue', `Attribute '${aName.full}' has no value.`);
      }
      if (attr.name.full === 'xml:space') ownSpace = attr.value === 'preserve';
      el.attributes.push(attr);
    }
    // duplicate attributes (both are kept)
    const attrs = el.attributes;
    for (let x = 1; x < attrs.length; x++) {
      for (let y = 0; y < x; y++) {
        if (attrs[y].name.full === attrs[x].name.full) {
          diag(attrs[x].name.range.start, attrs[x].name.range.end, 'xml.duplicateAttribute', `Duplicate attribute '${attrs[x].name.full}'.`);
          break;
        }
      }
    }
    el.startTag = { start: lt, end: j };
    el.range = { start: lt, end: j };
    attach(el, ownSpace);
    if (!terminated) {
      el.startTagUnterminated = true;
      el.unclosed = true;
      diag(name.range.start, Math.max(name.range.end, lt + 1), 'xml.unterminatedStartTag', `The start tag of '${name.full || '<'}' is not terminated; expected '>' or '/>'.`);
    } else if (!el.selfClosing) stack.push(el);
    i = j;
  };

  const readEndTag = (lt: number): void => {
    let j = lt + 2;
    while (j < n && isNameChar(text.charCodeAt(j))) j++;
    const name = makeName(text, lt + 2, j);
    let k = j;
    while (k < n && isWs(text.charCodeAt(k))) k++;
    let end = j;
    if (text.charCodeAt(k) === GT) end = k + 1;
    else {
      // tolerate junk up to '>' on the same tag, but never swallow the next '<'
      const gt = text.indexOf('>', k);
      const nextLt = text.indexOf('<', k);
      if (gt >= 0 && (nextLt < 0 || gt < nextLt)) end = gt + 1;
      else {
        end = k;
        diag(lt, Math.max(j, lt + 2), 'xml.unterminatedEndTag', `The end tag '</${name.full}' is not terminated; expected '>'.`);
      }
    }
    i = end;
    if (!name.full) {
      diag(lt, end, 'xml.incompleteEndTag', 'Incomplete end tag.');
      return;
    }
    let idx = -1;
    for (let s = stack.length - 1; s >= 0; s--) {
      if (stack[s].name.full === name.full) {
        idx = s;
        break;
      }
    }
    if (idx < 0) {
      diag(lt, end, 'xml.unexpectedEndTag', `Unexpected end tag '</${name.full}>' — no matching start tag.`);
      return;
    }
    while (stack.length - 1 > idx) {
      const skipped = stack.pop() as XamlElement;
      skipped.unclosed = true;
      skipped.range = { start: skipped.range.start, end: lt };
      diag(skipped.name.range.start, skipped.name.range.end, 'xml.unclosedElement', `Element '${skipped.name.full}' is not closed; found '</${name.full}>' first.`);
    }
    const el = stack.pop() as XamlElement;
    el.endTag = { start: lt, end };
    el.endTagName = name;
    el.range = { start: el.range.start, end };
  };

  let i = 0;
  while (i < n) {
    const lt = text.indexOf('<', i);
    const tEnd = lt < 0 ? n : lt;
    if (tEnd > i) handleText(i, tEnd);
    if (lt < 0) break;
    i = lt;
    const c1 = text.charCodeAt(lt + 1);
    if (c1 === BANG) {
      if (text.startsWith('<!--', lt)) {
        const e = text.indexOf('-->', lt + 4);
        if (e < 0) {
          comments.push({ start: lt, end: n });
          diag(lt, Math.min(n, lt + 4), 'xml.unterminatedComment', 'Unterminated comment; expected -->.');
          i = n;
        } else {
          comments.push({ start: lt, end: e + 3 });
          i = e + 3;
        }
      } else if (text.startsWith('<![CDATA[', lt)) {
        const e = text.indexOf(']]>', lt + 9);
        const end = e < 0 ? n : e + 3;
        if (e < 0) diag(lt, lt + 9, 'xml.unterminatedCdata', 'Unterminated CDATA section; expected ]]>.');
        cdata.push({ start: lt, end });
        const top = stack.length ? stack[stack.length - 1] : null;
        if (top) top.text.push({ start: lt + 9, end: e < 0 ? n : e });
        i = end;
      } else {
        const e = text.indexOf('>', lt);
        i = e < 0 ? n : e + 1; // DOCTYPE and friends
      }
    } else if (c1 === QM) {
      const e = text.indexOf('?>', lt + 2);
      if (e < 0) {
        diag(lt, Math.min(n, lt + 2), 'xml.unterminatedPi', 'Unterminated processing instruction; expected ?>.');
        i = n;
      } else i = e + 2;
    } else if (c1 === SLASH) readEndTag(lt);
    else if (isNameStart(c1)) readStartTag(lt);
    else {
      diag(lt, lt + 1, 'xml.strayLt', "Stray '<'. Use &lt; for a literal less-than sign.");
      i = lt + 1;
    }
  }

  for (let s = stack.length - 1; s >= 0; s--) {
    const el = stack[s];
    el.unclosed = true;
    el.range = { start: el.range.start, end: n };
    diag(el.name.range.start, el.name.range.end, 'xml.unclosedElement', `Element '${el.name.full}' is not closed; expected '</${el.name.full}>'.`);
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { text, version, root: roots[0], roots, elements, diagnostics, comments, cdata, lineIndex: new LineIndex(text), parseMs: t1 - t0 };
}
