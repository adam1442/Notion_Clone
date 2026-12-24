import { contextAt, parseMarkup } from '@/features/xaml/parser/markup';
import { LineIndex } from '@/features/xaml/parser/lineIndex';
import { parseXaml } from '@/features/xaml/parser/parse';
import { namespaceScope, nodeAt } from '@/features/xaml/parser/queries';
import type { XamlDocument } from '@/features/xaml/parser/types';
import { completionContext } from '@/features/xaml/service/context';
import { bigValidDocument } from './fixtures';
import { caret, eq, first, truthy, type Report } from './checkKit';

const codes = (d: XamlDocument): string[] => d.diagnostics.map((x) => x.code);
const has = (d: XamlDocument, code: string): string | null => (codes(d).includes(code) ? null : `missing diagnostic ${code} (got ${codes(d).join(', ') || 'none'})`);

interface PCase { name: string; src: string; expect: (d: XamlDocument) => string | null }

const PARSER_CASES: PCase[] = [
  { name: 'valid minimal', src: '<Grid><Button Content="x"/></Grid>', expect: (d) => first(eq(d.diagnostics.length, 0, 'diagnostics'), eq(d.root?.children[0].selfClosing, true, 'selfClosing')) },
  { name: 'unclosed start tag at EOF', src: '<Grid>\n<Button Content="x"', expect: (d) => first(has(d, 'xml.unterminatedStartTag'), has(d, 'xml.unclosedElement'), eq(d.root?.children[0].startTagUnterminated, true, 'startTagUnterminated'), eq(d.root?.children[0].parent?.name.full, 'Grid', 'parent')) },
  { name: 'partial name <Grid.', src: '<Grid>\n  <Grid.', expect: (d) => first(eq(d.root?.children[0].name.full, 'Grid.', 'name'), eq(d.root?.children[0].isPropertyElement, true, 'isPropertyElement'), has(d, 'xml.unterminatedStartTag')) },
  { name: 'missing value (Content=)', src: '<Button Content=', expect: (d) => first(has(d, 'xml.missingValue'), eq(d.root?.attributes[0].hasEquals, true, 'hasEquals')) },
  { name: 'missing quote', src: '<Button Content=Hello Width="3"/>', expect: (d) => first(has(d, 'xml.unquotedValue'), eq(d.root?.attributes.map((a) => a.value), ['Hello', '3'], 'values')) },
  { name: 'unterminated string', src: '<Grid><Button Content="abc>\n</Grid>', expect: (d) => has(d, 'xml.unterminatedString') },
  { name: 'stray <', src: '<Grid>a < b</Grid>', expect: (d) => first(has(d, 'xml.strayLt'), truthy(d.root?.endTag, 'end tag')) },
  { name: 'mismatched end tag pops to ancestor', src: '<A><B><C></A>', expect: (d) => first(eq(d.elements.filter((e) => e.unclosed).map((e) => e.name.full), ['B', 'C'], 'unclosed'), truthy(d.root?.endTag, 'A closed')) },
  { name: 'unexpected end tag ignored', src: '<A></B></A>', expect: (d) => first(has(d, 'xml.unexpectedEndTag'), truthy(d.root?.endTag, 'A closed')) },
  { name: 'duplicate attributes kept', src: '<A x="1" x="2"/>', expect: (d) => first(has(d, 'xml.duplicateAttribute'), eq(d.root?.attributes.length, 2, 'attribute count')) },
  { name: 'comments, CDATA, PI, DOCTYPE', src: '<?xml version="1.0"?><!DOCTYPE a><!-- c --><A><![CDATA[ <x> ]]><!-- d -->t</A>', expect: (d) => first(eq(d.diagnostics.length, 0, 'diagnostics'), eq(d.comments.length, 2, 'comments'), eq(d.cdata.length, 1, 'cdata')) },
  { name: 'unterminated comment', src: '<A><!-- oops', expect: (d) => has(d, 'xml.unterminatedComment') },
  { name: 'entities', src: '<A T="&amp;&lt;&#x41;&#66;">&gt;</A>', expect: (d) => first(eq(d.diagnostics.length, 0, 'diagnostics'), eq(d.root?.attributes[0].value, '&<AB', 'decoded')) },
  { name: 'invalid entity', src: '<A T="a &b c"/>', expect: (d) => has(d, 'xml.invalidEntity') },
  { name: 'BOM + CRLF', src: '\uFEFF<A>\r\n  <B/>\r\n</A>', expect: (d) => first(eq(d.diagnostics.length, 0, 'diagnostics'), eq(d.root?.name.full, 'A', 'root'), eq(d.lineIndex.positionAt(d.root?.children[0].startTag.start ?? 0), { line: 1, col: 2 }, 'position')) },
  { name: 'Persian values and element names', src: '<TextBlock Text="سلام دنیا" ToolTip="می‌خواهم"/><x/>', expect: (d) => eq(d.root?.attributes.map((a) => a.value), ['سلام دنیا', 'می‌خواهم'], 'values') },
  { name: 'Persian element + ZWNJ attribute', src: '<جستجو x:Name="ی‌ک"/>', expect: (d) => first(eq(d.diagnostics.length, 0, 'diagnostics'), eq(d.root?.name.full, 'جستجو', 'name')) },
  { name: 'xml:space preserve keeps blank text', src: '<A xml:space="preserve"> <B/> </A>', expect: (d) => eq(d.root?.text.length, 2, 'text segments') },
  { name: 'multiple roots', src: '<A/><B/>', expect: (d) => has(d, 'xml.multipleRoots') },
  { name: 'text outside root', src: 'hello<A/>', expect: (d) => has(d, 'xml.textOutsideRoot') },
  { name: 'property element', src: '<Grid.RowDefinitions><RowDefinition/></Grid.RowDefinitions>', expect: (d) => first(eq(d.root?.isPropertyElement, true, 'isPropertyElement'), eq([d.root?.ownerName, d.root?.propName], ['Grid', 'RowDefinitions'], 'owner/prop')) },
  { name: 'tabs, newlines and single quotes', src: "<A\t\tB=\"1\"\n   C='2' />", expect: (d) => first(eq(d.root?.attributes.map((a) => a.quote), ['"', "'"], 'quotes'), eq(d.diagnostics.length, 0, 'diagnostics')) },
  { name: 'siblings survive an interrupted start tag', src: '<Grid><Button Con\n<TextBlock/></Grid>', expect: (d) => first(eq(d.root?.children.map((c) => c.name.full), ['Button', 'TextBlock'], 'children'), truthy(d.root?.endTag, 'Grid closed')) },
  { name: 'junk inside start tag', src: '<A "x" = B="1"/>', expect: (d) => first(has(d, 'xml.unexpectedChar'), truthy(d.root, 'root')) },
];

const MARKUP_CASES: { name: string; raw: string; expect: (e: NonNullable<ReturnType<typeof parseMarkup>>) => string | null }[] = [
  { name: 'named parameters', raw: '{Binding Path=Name, Mode=TwoWay}', expect: (e) => first(eq(e.name, 'Binding', 'name'), eq(e.named.map((p) => [p.name, p.value?.text]), [['Path', 'Name'], ['Mode', 'TwoWay']], 'named'), eq(e.closed, true, 'closed')) },
  { name: 'positional', raw: '{Binding Name}', expect: (e) => eq(e.positional.map((a) => a.text), ['Name'], 'positional') },
  { name: 'StaticResource key', raw: '{StaticResource AccentBrush}', expect: (e) => first(eq(e.name, 'StaticResource', 'name'), eq(e.positional[0].text, 'AccentBrush', 'key')) },
  { name: 'nested + quoted comma', raw: "{Binding Converter={StaticResource Conv}, ConverterParameter='a,b'}", expect: (e) => first(eq(e.nested[0].name, 'StaticResource', 'nested'), eq(e.named[1].value?.text, 'a,b', 'quoted'), eq(e.named[1].value?.quoted, true, 'quoted flag')) },
  { name: 'incomplete: Path=', raw: '{Binding Path=', expect: (e) => first(eq(e.closed, false, 'closed'), eq(e.named[0].value, null, 'value'), truthy(e.named[0].equalsOffset >= 0, 'equals')) },
  { name: 'incomplete: trailing space', raw: '{Binding ', expect: (e) => first(eq(e.name, 'Binding', 'name'), eq(e.closed, false, 'closed')) },
  { name: 'incomplete: name only', raw: '{StaticResource', expect: (e) => first(eq(e.name, 'StaticResource', 'name'), eq(e.closed, false, 'closed')) },
  { name: 'x:Static with prefix', raw: '{x:Static local:Foo.Bar}', expect: (e) => first(eq(e.name, 'x:Static', 'name'), eq(e.positional[0].text, 'local:Foo.Bar', 'member')) },
  { name: 'indexer path', raw: '{Binding Path=Items[0].Name, Mode=OneWay}', expect: (e) => eq(e.named[0].value?.text, 'Items[0].Name', 'path') },
  { name: 'RelativeSource', raw: '{RelativeSource FindAncestor, AncestorType={x:Type Window}}', expect: (e) => first(eq(e.positional[0].text, 'FindAncestor', 'mode'), eq(e.named[0].value?.nested?.name, 'x:Type', 'nested type')) },
  { name: 'ranges are absolute', raw: '{Binding Path=Name}', expect: (e) => first(eq(e.nameRange, { start: 1, end: 8 }, 'nameRange'), eq(e.named[0].value?.range, { start: 14, end: 18 }, 'valueRange')) },
];

const MARKUP_CONTEXT: [string, string, string | undefined][] = [
  ['{Bin|', 'name', 'Bin'], ['{Binding |', 'paramName', ''], ['{Binding Pa|', 'positional', 'Pa'], ['{Binding Path=|', 'paramValue', ''], ['{Binding Path=Na|', 'paramValue', 'Na'],
  ['{Binding Path=Name, |', 'paramName', ''], ['{Binding Path=Name, Mo|', 'paramName', 'Mo'], ['{Binding Converter={StaticResource |', 'paramName', ''], ['{Binding Converter={|', 'name', ''],
  ['{Binding Path=Name}|', 'none', undefined], ['{x:Static |', 'paramName', ''], ['{Binding Mode=|', 'paramValue', ''],
];

const CTX_CASES: [string, string, (c: ReturnType<typeof completionContext>) => string | null][] = [
  ['<Grid>\n  <|', 'element', (c) => (c.kind === 'element' && c.parent?.name.full === 'Grid' ? null : 'parent should be Grid')],
  ['<Grid>\n  <But|', 'element', (c) => (c.kind === 'element' && c.prefix === 'But' ? null : 'prefix But')],
  ['<Grid>\n  <Button |', 'attributeName', (c) => (c.kind === 'attributeName' && c.element.name.full === 'Button' ? null : 'Button element')],
  ['<Grid>\n  <Button Con|', 'attributeName', (c) => (c.kind === 'attributeName' && c.prefix === 'Con' ? null : 'prefix Con')],
  ['<Grid><Button Content="|"/></Grid>', 'attributeValue', (c) => (c.kind === 'attributeValue' && c.attribute.name.full === 'Content' ? null : 'Content attr')],
  ['<Grid><Button Content="{Bin|"/></Grid>', 'markup', (c) => (c.kind === 'markup' && c.mctx.kind === 'name' ? null : 'markup name')],
  ['<Grid><Button></|', 'endTag', (c) => (c.kind === 'endTag' && c.open[0]?.name.full === 'Button' ? null : 'open[0] Button')],
  ['<Grid>text|</Grid>', 'text', () => null],
  ['<!-- <Gr| -->', 'none', () => null],
  ['<Grid><Button Content=|', 'attributeValue', (c) => (c.kind === 'attributeValue' && c.needsQuotes ? null : 'needsQuotes')],
];

export function runParserChecks(report: Report): void {
  for (const c of PARSER_CASES) {
    let r: string | null;
    try {
      r = c.expect(parseXaml(c.src));
    } catch (e) {
      r = `threw ${String(e)}`;
    }
    report('parser', c.name, r);
  }
  const li = new LineIndex('a\r\nb\nc\rd');
  report('parser', 'LineIndex CRLF/LF/CR', first(eq(li.lineCount, 4, 'lines'), eq(li.positionAt(3), { line: 1, col: 0 }, 'pos 3'), eq(li.positionAt(7), { line: 3, col: 0 }, 'pos 7'), eq(li.offsetAt(2, 1), 6, 'offsetAt')));
  const nodeCases: [string, string, string][] = [
    ['<Grid><Button Con|tent="x"/></Grid>', 'attributeName', 'Button'], ['<Grid><Button Content="x|y"/></Grid>', 'attributeValue', 'Button'], ['<Grid><But|ton/></Grid>', 'startTagName', 'Button'],
    ['<Grid>|</Grid>', 'content', 'Grid'], ['<Grid></Gr|id>', 'endTagName', 'Grid'], ['<Grid><Button |/></Grid>', 'startTagSpace', 'Button'],
  ];
  for (const [src, loc, name] of nodeCases) {
    const { text, offset } = caret(src);
    const n = nodeAt(parseXaml(text), offset);
    report('queries', `nodeAt ${src}`, first(eq(n.location, loc, 'location'), eq(n.element?.name.full, name, 'element')));
  }
  const ns = parseXaml('<A xmlns="u1" xmlns:x="u2"><B xmlns="u3"><C/></B></A>');
  const scope = namespaceScope(ns.elements[2]);
  report('queries', 'namespaceScope default + prefix override', first(eq(scope.get(''), 'u3', 'default'), eq(scope.get('x'), 'u2', 'x')));
  for (const m of MARKUP_CASES) {
    const e = parseMarkup(m.raw, 0);
    report('markup', m.name, e ? m.expect(e) : 'parseMarkup returned null');
  }
  report('markup', '{} escape is literal', eq(parseMarkup('{}{0:N2}', 0), null, 'result'));
  for (const [src, kind, prefix] of MARKUP_CONTEXT) {
    const { text, offset } = caret(src);
    const root = parseMarkup(text, 0);
    const ctx = root ? contextAt(root, offset) : null;
    report('markup', `contextAt ${src}`, first(eq(ctx?.kind, kind, 'kind'), prefix === undefined ? null : eq(ctx?.prefix, prefix, 'prefix')));
  }
  for (const [src, kind, check] of CTX_CASES) {
    const { text, offset } = caret(src);
    const c = completionContext(parseXaml(text), offset);
    report('context', `${kind} @ ${src.replace('\n', '⏎')}`, first(eq(c.kind, kind, 'kind'), check(c)));
  }
}

export function runPerfChecks(report: Report): { lines: number; ms: number; mbMs: number } {
  const doc5k = bigValidDocument(5000);
  const lines = doc5k.split('\n').length;
  const cold = parseXaml(doc5k).parseMs; // first parse: includes JIT warm-up, paid once per session
  for (let i = 0; i < 8; i++) parseXaml(doc5k);
  let best = Infinity;
  for (let i = 0; i < 10; i++) best = Math.min(best, parseXaml(doc5k).parseMs);
  report('perf', `parse ${lines} lines < 20 ms (warm best of 10: ${best.toFixed(1)} ms; cold first parse: ${cold.toFixed(1)} ms)`, best < 20 ? null : `over the 20 ms target (${best.toFixed(1)} ms warm)`);
  const mb = bigValidDocument(40000).repeat(1);
  const d = parseXaml(mb);
  report('perf', `parse ${(mb.length / 1024).toFixed(0)} KB stress (${d.parseMs.toFixed(0)} ms), no diagnostics`, first(eq(d.diagnostics.length, 0, 'diagnostics'), truthy(d.parseMs < 500, 'under 500 ms')));
  return { lines, ms: best, mbMs: d.parseMs };
}
