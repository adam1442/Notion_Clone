import { XAML_WORD_PATTERN, xamlConfiguration } from '@/features/xaml/highlight/monarch';
import { parseXaml } from '@/features/xaml/parser/parse';
import { planTyping, TYPING_ALL_ON } from '@/features/xaml/service/typing';
import type { XamlLanguageService } from '@/features/xaml/service';
import type { CheckResult } from '../checkKit';
import { Buffer } from './buffer';

/** Hand-written typing scenarios (the behaviour table of docs/XAML_TYPING.md), selector/linked-editing checks and timings. */
export function runScenarios(makeService: () => XamlLanguageService, bigDocument: (kb: number) => string): { results: CheckResult[]; timings: string[] } {
  const results: CheckResult[] = [];
  const timings: string[] = [];
  const t = (group: string, name: string, f: () => string | null): void => {
    let detail: string | null;
    try {
      detail = f();
    } catch (e) {
      detail = `threw ${(e as Error).stack?.split('\n').slice(0, 3).join(' | ')}`;
    }
    results.push({ group, name, ok: detail === null, detail: detail ?? undefined });
  };
  const is = (b: Buffer, want: string): string | null => (b.marked() === want ? null : `got ${JSON.stringify(b.marked())} want ${JSON.stringify(want)}`);
  const typed = (src: string, keys: string, want: string, opts?: ConstructorParameters<typeof Buffer>[2]): void => t('S-typing', `${JSON.stringify(src)} + ${JSON.stringify(keys)}`, () => is(Buffer.marked(src, opts).typeChars(keys), want));
  const off = { ...TYPING_ALL_ON };

  // `>`
  typed('<StackPanel|', '>', '<StackPanel>|</StackPanel>');
  typed('<local:Foo|', '>', '<local:Foo>|</local:Foo>');
  typed('<Grid.RowDefinitions|', '>', '<Grid.RowDefinitions>|</Grid.RowDefinitions>');
  typed('<x:Array|', '>', '<x:Array>|</x:Array>');
  typed('<Grid>\n  <Button|\n</Grid>', '>', '<Grid>\n  <Button>|</Button>\n</Grid>');
  typed('<Button Content="a|"/>', '>', '<Button Content="a>|"/>'); // inside a value: plain text, no end tag
  typed('<Button Content="{Binding A|}"/>', '>', '<Button Content="{Binding A>|}"/>');
  typed('<Grid><!-- <A| --></Grid>', '>', '<Grid><!-- <A>| --></Grid>');
  typed('<Grid><Button|</Button></Grid>', '>', '<Grid><Button>|</Button></Grid>'); // end tag present
  typed('<Grid><Buttn|</Button></Grid>', '>', '<Grid><Buttn>|</Button></Grid>'); // misspelled end tag (mid-rename): no second end tag
  typed('<Grid><Button|</Grid>', '>', '<Grid><Button>|</Button></Grid>'); // `</Grid>` belongs to an ancestor
  typed('<TextBlock>a |</TextBlock>', '>', '<TextBlock>a >|</TextBlock>'); // `>` in text content
  typed('<A><B|', '>', '<A><B>|</B>');
  t('S-typing', 'autoCloseTags off → no end tag', () => is(Buffer.marked('<A|', { typing: { ...off, closeTag: false, completeEndTag: false } }).type('>'), '<A>|'));

  // `</`
  typed('<StackPanel>\n  <Button/>\n|', '</', '<StackPanel>\n  <Button/>\n</StackPanel>|');
  typed('<Grid>\n  <Button>\n  |\n</Grid>', '</', '<Grid>\n  <Button>\n  </Button>|\n</Grid>'); // half-typed `</` before an existing `</Grid>`
  typed('<Grid>\n  <Button/>\n  |\n</Grid>', '</', '<Grid>\n  <Button/>\n  </|\n</Grid>'); // nothing left to close: Grid has its end tag
  typed('<Grid>\n<|Grid>', '/', '<Grid>\n</|Grid>');
  typed('<Grid><!-- |--></Grid>', '</', '<Grid><!-- </|--></Grid>');
  typed('<A><B><C>|', '</', '<A><B><C></C>|');
  typed('<A><B></C>\n|', '</', '<A><B></C>\n</B>|');
  typed('<Grid.RowDefinitions>\n  <RowDefinition/>\n|', '</', '<Grid.RowDefinitions>\n  <RowDefinition/>\n</Grid.RowDefinitions>|');
  typed('<A><local:B>\n|', '</', '<A><local:B>\n</local:B>|');

  // `/` inside a start tag
  typed('<Button Content="x" |', '/', '<Button Content="x" />|');
  typed('<Button Content="x"|', '/', '<Button Content="x"/>|');
  typed('<Button|', '/', '<Button/>|');
  typed('<Button Content="x" |>', '/', '<Button Content="x" />|');
  typed('<Button Content="a|b"/>', '/', '<Button Content="a/|b"/>');
  typed('<Button Content="{Binding A|}" />', '/', '<Button Content="{Binding A/|}" />');
  typed('<Button |Content="x"/>', '/', '<Button /|Content="x"/>');
  typed('<Grid>\n  <Button Content="x" |\n</Grid>', '/', '<Grid>\n  <Button Content="x" />|\n</Grid>');
  typed('<TextBlock>a |</TextBlock>', '/', '<TextBlock>a /|</TextBlock>');
  t('S-typing', 'selfClose off', () => is(Buffer.marked('<Button |', { typing: { ...off, selfClose: false } }).type('/'), '<Button /|'));

  // `=`
  typed('<Button Content|', '=', '<Button Content="|"');
  typed('<Button Width| Height="3"/>', '=', '<Button Width="|" Height="3"/>');
  typed('<Button Content|"x"/>', '=', '<Button Content=|"x"/>');
  typed('<Button Content="{Binding Path|}"/>', '=', '<Button Content="{Binding Path=|}"/>');
  typed('<Grid>a|</Grid>', '=', '<Grid>a=|</Grid>');
  typed('<A xmlns:x|', '=', '<A xmlns:x="|"');
  typed('<Button xmlns:local|/>', '=', '<Button xmlns:local="|"/>');
  typed('<Button Content=|', '', '<Button Content=|'); // nothing typed
  t('S-typing', 'equalsQuotes off', () => is(Buffer.marked('<Button Content|', { typing: { ...off, equalsQuotes: false } }).type('='), '<Button Content=|'));

  // `{` at the start of a value
  t('S-typing', '"{" in empty value keeps the pair and asks for suggestions', () => {
    const b = Buffer.marked('<TextBox Text="|"/>').type('{');
    const doc = parseXaml(b.text, 1);
    const plan = planTyping(doc, { offset: b.caret, text: '{}' }, TYPING_ALL_ON);
    return is(b, '<TextBox Text="{|}"/>') ?? (plan?.kind === 'braceSuggest' && plan.retrigger ? null : `plan ${JSON.stringify(plan)}`);
  });
  typed('<TextBox Text="|"/>', '{Binding Path=\'a\'}', '<TextBox Text="{Binding Path=\'a\'}|"/>');
  typed('<TextBox |/>', 'Text={Binding Path=\'a\', Mode=TwoWay}" ', '<TextBox Text="{Binding Path=\'a\', Mode=TwoWay}" |/>');
  typed('<TextBlock Text="Don|"/>', "'t", '<TextBlock Text="Don\'t|"/>'); // quote after a word char is not auto-paired
  typed('<A B="x|"/>', '"', '<A B="x"|/>'); // overtype of the closing quote
  typed('<A B="a|b"/>', '"', '<A B="a"|b"/>'); // no pair before a word character

  // Native pairs / comment
  typed('<Grid>\n  |\n</Grid>', '<!-', '<Grid>\n  <!-|\n</Grid>');
  typed('<Grid>\n  |\n</Grid>', '<!--', '<Grid>\n  <!--|-->\n</Grid>');

  // Enter
  t('S-enter', 'Enter between <A>|</A> indents (IndentOutdent)', () => is(Buffer.marked('<Grid>|</Grid>').enter(), '<Grid>\n    |\n</Grid>'));
  t('S-enter', 'Enter in <Grid.RowDefinitions>|</…> indents', () => is(Buffer.marked('<Grid.RowDefinitions>|</Grid.RowDefinitions>').enter(), '<Grid.RowDefinitions>\n    |\n</Grid.RowDefinitions>'));
  t('S-enter', 'Enter in <local:Foo>|</local:Foo> indents', () => is(Buffer.marked('  <local:Foo>|</local:Foo>').enter(), '  <local:Foo>\n      |\n  </local:Foo>'));
  t('S-enter', 'Enter after <Grid.RowDefinitions> indents once', () => is(Buffer.marked('<Grid.RowDefinitions>|').enter(), '<Grid.RowDefinitions>\n    |'));
  t('S-enter', 'Enter after self-closing tag does not indent', () => is(Buffer.marked('  <Button/>|').enter(), '  <Button/>\n  |'));
  t('S-enter', 'regexes handle . : - in tag names', () => {
    const r = xamlConfiguration.onEnterRules ?? [];
    for (const n of ['Grid.RowDefinitions', 'local:Foo', 'my-ns:Fancy-Control.Content', 'x:Array']) {
      if (!r[0].beforeText.test(`<${n}>`) || !r[0].afterText?.test(`</${n}>`) || !r[1].beforeText.test(`<${n} A="1">`)) return `rule does not match ${n}`;
    }
    return r[1].beforeText.test('<Button/>') ? 'self-closing matched' : null;
  });
  t('S-enter', 'align attributes: Enter after the 2nd attribute', () => is(Buffer.marked('<Button Content="a" Width="2"|').enter(), '<Button Content="a" Width="2"\n        |'));
  t('S-enter', 'align attributes: indented tag, first attribute on its own line', () => is(Buffer.marked('  <Button\n      Content="a"|').enter(), '  <Button\n      Content="a"\n      |'));
  t('S-enter', 'align attributes: tabs keep the tab prefix', () => is(Buffer.marked('\t<Button Content="a"|').enter(), '\t<Button Content="a"\n\t        |'));
  t('S-enter', 'align attributes: before the first attribute → untouched', () => is(Buffer.marked('<Button |Content="a"').enter(), '<Button \n|Content="a"'));
  t('S-enter', 'align attributes: inside a multi-line value → untouched', () => is(Buffer.marked('<Button Content="a|b"/>').enter(), '<Button Content="a\n|b"/>'));
  t('S-enter', 'align attributes: CRLF', () => is(Buffer.marked('<Button Content="a"|', { eol: '\r\n' }).enter(), '<Button Content="a"\r\n        |'));
  t('S-enter', 'alignAttributes off', () => is(Buffer.marked('  <Button Content="a"|', { typing: { ...off, alignAttributes: false } }).enter(), '  <Button Content="a"\n  |'));

  // Multi-cursor, undo
  t('S-multi', 'two carets: `>` closes both tags', () => {
    const src = '<A><B</A>\n<C><D</C>';
    const b = new Buffer(src, [src.indexOf('<B') + 2, src.indexOf('<D') + 2]).type('>');
    return b.text === '<A><B></B></A>\n<C><D></D></C>' && b.sels.every((s, i) => s.h === (i ? 21 : 6)) ? null : `got ${JSON.stringify(b.text)} ${JSON.stringify(b.sels)}`;
  });
  t('S-multi', 'two carets typing a name char (tag sync is per cursor)', () => {
    const src = '<A></A>\n<B></B>';
    const b = new Buffer(src, [2, 10]).type('x');
    return b.text === '<Ax></Ax>\n<Bx></Bx>' ? null : `got ${JSON.stringify(b.text)}`;
  });
  t('S-undo', '`>` + auto end tag is one undo step', () => {
    const b = Buffer.marked('<A|').type('>');
    return b.undo() && b.text === '<A' ? null : 'undo did not restore';
  });
  t('S-undo', '`</` completion is one undo step', () => {
    const b = Buffer.marked('<A>\n|').typeChars('</');
    b.undo();
    return b.text === '<A>\n<' ? null : `got ${JSON.stringify(b.text)}`;
  });
  t('S-undo', '"=" quotes are one undo step', () => {
    const b = Buffer.marked('<A B|/>').type('=');
    b.undo();
    return b.text === '<A B/>' ? null : `got ${JSON.stringify(b.text)}`;
  });

  // Rename flows beyond the generated properties
  t('S-rename', 'type new name right after moving in (no 200 ms native debounce): <Button> → <Border>', () => {
    const b = new Buffer('<Grid><Button Content="x">hi</Button></Grid>', 13).backspace(5).typeChars('order');
    return b.text === '<Grid><Border Content="x">hi</Border></Grid>' ? null : `got ${JSON.stringify(b.text)}`;
  });
  t('S-rename', 'prefixed: edit only the local part', () => is(Buffer.marked('<local:Foo|>x</local:Foo>').typeChars('Bar'), '<local:FooBar|>x</local:FooBar>'));
  t('S-rename', 'prefixed: edit the prefix', () => is(Buffer.marked('<loc|al:Foo>x</local:Foo>').type('2'), '<loc2|al:Foo>x</loc2al:Foo>'));
  t('S-rename', 'property element: owner part', () => is(Buffer.marked('<Gri|d.RowDefinitions><A/></Grid.RowDefinitions>').type('x'), '<Grix|d.RowDefinitions><A/></Grixd.RowDefinitions>'));
  t('S-rename', 'property element: property part (end tag → start tag)', () => is(Buffer.marked('<Grid.Row><A/></Grid.Row|>').type('s'), '<Grid.Rows><A/></Grid.Rows|>'));
  t('S-rename', 'never touches a self-closing tag', () => is(Buffer.marked('<Foo|/>').type('x'), '<Foox|/>'));
  t('S-rename', 'no end tag → nothing mirrored', () => is(Buffer.marked('<A><Foo|</A>').type('x'), '<A><Foox|</A>'));
  t('S-rename', 'inside a comment → nothing mirrored', () => is(Buffer.marked('<A><!-- <Foo|></Foo> --></A>').type('x'), '<A><!-- <Foox|></Foo> --></A>'));
  t('S-rename', 'typing a fresh end tag never renames an ancestor with the same name', () => {
    const b = new Buffer('<Grid>\n  <Grid.Row>\n    <A/>\n  \n</Grid>', 0);
    const at = b.text.indexOf('  \n</Grid>') + 2;
    b.setCaret(at).typeChars('</Grid.Row>');
    return b.text.startsWith('<Grid>') ? null : `outer start tag changed: ${JSON.stringify(b.text.slice(0, 20))}`;
  });
  t('S-rename', 'space typed in a name is not mirrored', () => is(Buffer.marked('<Foo|>x</Foo>').type(' '), '<Foo |>x</Foo>'));
  t('S-rename', 'tagPairSync off → only the typed half changes', () => is(Buffer.marked('<Foo|>x</Foo>', { tagPairSync: false }).type('d'), '<Food|>x</Foo>'));
  t('S-rename', 'delete the whole name keeps the pair in sync', () => {
    const b = new Buffer('<A><Foo>x</Foo></A>', 7).backspace(3);
    return b.text === '<A><>x</></A>' ? null : `got ${JSON.stringify(b.text)}`;
  });

  // Word pattern / linked editing ranges
  t('S-word', 'wordPattern follows the XAML name grammar', () => {
    const got = 'Grid.RowDefinitions local:Foo my-ns:Fancy-Control سلام‌دنیا'.match(XAML_WORD_PATTERN);
    return JSON.stringify(got) === JSON.stringify(['Grid.RowDefinitions', 'local:Foo', 'my-ns:Fancy-Control', 'سلام‌دنیا']) ? null : `got ${JSON.stringify(got)}`;
  });
  const svc = makeService();
  const linked = (src: string): number[][] | null => {
    const i = src.indexOf('|');
    const text = src.slice(0, i) + src.slice(i + 1);
    return svc.linkedEditing(svc.parse(text, 1), i)?.map((r) => [r.start, r.end]) ?? null;
  };
  for (const [n, src, want] of [
    ['caret at the start of the name', '<|Button>x</Button>', [[1, 7], [11, 17]]],
    ['caret at the end of the name', '<Button|>x</Button>', [[1, 7], [11, 17]]],
    ['caret inside the end-tag name', '<Button>x</Bu|tton>', [[1, 7], [11, 17]]],
    ['end tag boundary', '<Button>x</|Button>', [[1, 7], [11, 17]]],
    ['prefixed name', '<local:Fo|o>x</local:Foo>', [[1, 10], [14, 23]]],
    ['property element', '<Grid.Row|Definitions><A/></Grid.RowDefinitions>', [[1, 20], [27, 46]]],
    ['name with dash', '<my-Co|ntrol>x</my-Control>', [[1, 11], [15, 25]]],
    ['self-closing → none', '<Foo|/>', null],
    ['missing end tag → none', '<A><Fo|o></A>', null],
    ['names differ (mid-rename) → none', '<Fo|ox>x</Foo>', null],
    ['inside a comment → none', '<A><!-- <Fo|o></Foo> --></A>', null],
    ['inside CDATA → none', '<A><![CDATA[ <Fo|o></Foo> ]]></A>', null],
    ['on an attribute → none', '<Foo Ba|r="1">x</Foo>', null],
  ] as [string, string, number[][] | null][]) t('S-linked', n, () => (JSON.stringify(linked(src)) === JSON.stringify(want) ? null : `got ${JSON.stringify(linked(src))} want ${JSON.stringify(want)}`));

  // Robustness: no throw, never ill-formed from a well-formed doc, on random typing of structural characters
  t('S-fuzz', 'random structural typing never throws and keeps carets inside the text', () => {
    let seed = 12345;
    const rnd = (n: number): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    const alphabet = ['<', '>', '/', '=', '"', "'", '{', '}', 'a', 'B', ' ', '\n', ':', '.', '-', '!', '['];
    for (let round = 0; round < 60; round++) {
      const src = ['<Grid><A x="1"/></Grid>', '<A>\n  <B>text</B>\n</A>', '', '<A b="{Binding c}"', '<!-- c --><A/>'][round % 5];
      const b = new Buffer(src, rnd(src.length + 1));
      for (let k = 0; k < 40; k++) {
        const c = alphabet[rnd(alphabet.length)];
        if (rnd(9) === 0) b.backspace();
        else if (c === '\n') b.enter();
        else b.type(c);
        if (b.sels.some((s) => s.h < 0 || s.h > b.text.length)) return `caret out of range after round ${round} step ${k}`;
      }
    }
    return null;
  });

  // Timings on a ~1 MB document (the parse of the post-keystroke text is the unavoidable part)
  const big = bigDocument(1024);
  const len = big.length;
  const timeIt = (label: string, f: () => Buffer): void => {
    const t0 = performance.now();
    const b = f();
    timings.push(`${label}: ${(performance.now() - t0).toFixed(1)} ms total, planner ${b.lastMs.toFixed(1)} ms (${(len / 1024).toFixed(0)} KB)`);
  };
  const mid = big.indexOf('<StackPanel Orientation', Math.floor(len / 2));
  timeIt('1MB plain character', () => new Buffer(big, mid).type('x'));
  timeIt('1MB `=` in text content (lexical filter, no parse)', () => new Buffer(big, big.indexOf('</Border>', Math.floor(len / 2)) + 9).type('='));
  timeIt('1MB `>` closing a start tag (parse)', () => {
    const gt = big.indexOf('>', mid);
    return new Buffer(big.slice(0, gt) + big.slice(gt + 1), gt).type('>');
  });
  timeIt('1MB tag rename keystroke (parse of previous text)', () => new Buffer(big, big.indexOf('<Button', mid) + 7).type('Z'));
  t('S-perf', '1 MB document: plain keystroke < 40 ms, lexically-filtered `=` < 40 ms', () => {
    const b1 = new Buffer(big, mid).type('x');
    const b2 = new Buffer(big, big.indexOf('</Border>', Math.floor(len / 2)) + 9).type('=');
    return b1.lastMs < 40 && b2.lastMs < 40 ? null : `plain ${b1.lastMs.toFixed(1)} ms, = ${b2.lastMs.toFixed(1)} ms`;
  });
  t('S-perf', '1 MB document: structural keystrokes complete (parse bound, informational) and are correct', () => {
    const gt = big.indexOf('>', mid);
    const b = new Buffer(big.slice(0, gt) + big.slice(gt + 1), gt).type('>');
    return b.text === big ? null : 'text differs';
  });
  return { results, timings };
}
