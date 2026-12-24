/**
 * Keystroke scenarios that run BOTH in the headless simulator (differential check in scripts/xaml-typing-checks.ts) and in a real
 * Monaco editor on `#/dev/xaml-typing`. If the two ever disagree, the simulator's model of Monaco is wrong.
 * Keys: `\n` Enter, `\b` Backspace, `\x7f` Delete, `\x1a` Undo, anything else is typed. `|` = caret, `⟦…⟧` = selection.
 */
export interface RealCase {
  name: string;
  src: string;
  keys: string;
  want: string;
  /** Settings overrides for the run. */
  tagPairSync?: boolean;
  linkedEditing?: boolean;
  /** Real editor only: wait this long (ms) after placing the caret (native linked editing asks its provider with a debounce). */
  waitMs?: number;
  /** Not modelled by the simulator (native Monaco behaviour). */
  realOnly?: boolean;
}

export const REAL_CASES: RealCase[] = [
  { name: '`>` closes a start tag', src: '<StackPanel|', keys: '>', want: '<StackPanel>|</StackPanel>' },
  { name: '`>` property element', src: '<Grid.RowDefinitions|', keys: '>', want: '<Grid.RowDefinitions>|</Grid.RowDefinitions>' },
  { name: '`>` prefixed generic', src: '<local:Foo|', keys: '>', want: '<local:Foo>|</local:Foo>' },
  { name: '`>` before an ancestor end tag', src: '<Grid>\n  <Button|\n</Grid>', keys: '>', want: '<Grid>\n  <Button>|</Button>\n</Grid>' },
  { name: '`>` misspelled end tag follows (mid-rename): no 2nd end tag', src: '<Grid><Buttn|</Button></Grid>', keys: '>', want: '<Grid><Buttn>|</Button></Grid>' },
  { name: '`>` inside an attribute value is plain text', src: '<Button Content="a|"/>', keys: '>', want: '<Button Content="a>|"/>' },
  { name: '`</` completes the nearest unclosed element', src: '<Grid>\n  <Button>\n  |\n</Grid>', keys: '</', want: '<Grid>\n  <Button>\n  </Button>|\n</Grid>' },
  { name: '`</` with nothing to close', src: '<Grid>\n  <Button/>\n  |\n</Grid>', keys: '</', want: '<Grid>\n  <Button/>\n  </|\n</Grid>' },
  { name: '`/` after an attribute completes `/>`', src: '<Button Content="x" |', keys: '/', want: '<Button Content="x" />|' },
  { name: '`/` right after the tag name', src: '<Button|', keys: '/', want: '<Button/>|' },
  { name: '`/` before an existing `>` moves over it', src: '<Button Content="x" |>', keys: '/', want: '<Button Content="x" />|' },
  { name: '`/` inside a value is plain text', src: '<Button Content="a|b"/>', keys: '/', want: '<Button Content="a/|b"/>' },
  { name: '`=` inserts quotes', src: '<Button Content|', keys: '=', want: '<Button Content="|"' },
  { name: '`=` with an existing value is a no-op', src: '<Button Content|"x"/>', keys: '=', want: '<Button Content=|"x"/>' },
  { name: 'value typed after `=`', src: '<TextBox |/>', keys: 'Text={Binding Path=\'a\', Mode=TwoWay}" ', want: '<TextBox Text="{Binding Path=\'a\', Mode=TwoWay}" |/>' },
  { name: 'apostrophe after a word char is not paired', src: '<TextBlock Text="Don|"/>', keys: "'t", want: '<TextBlock Text="Don\'t|"/>' },
  { name: '`{` inside an empty value pairs (autoCloseBefore)', src: '<TextBox Text="|"/>', keys: '{', want: '<TextBox Text="{|}"/>' },
  { name: '`<!--` pairs `-->`', src: '<Grid>\n  |\n</Grid>', keys: '<!--', want: '<Grid>\n  <!--|-->\n</Grid>' },
  { name: 'rename: start tag → end tag follows', src: '<Grid><Foo|>x</Foo></Grid>', keys: 'd', want: '<Grid><Food|>x</Food></Grid>' },
  { name: 'rename: end tag → start tag follows', src: '<Grid><Foo>x</Foo|></Grid>', keys: 'd', want: '<Grid><Food>x</Food|></Grid>' },
  { name: 'rename: backspace + typing immediately', src: '<Grid><Button>x</Button></Grid>'.replace('Button>x', 'Button|>x'), keys: '\b\b\b\b\b\bBorder', want: '<Grid><Border|>x</Border></Grid>' },
  { name: 'rename: prefixed local part', src: '<local:Foo|>x</local:Foo>', keys: 'Bar', want: '<local:FooBar|>x</local:FooBar>' },
  { name: 'rename: selected name replaced', src: '<Grid><⟦Foo⟧>x</Foo></Grid>', keys: 'Bar', want: '<Grid><Bar|>x</Bar></Grid>' },
  { name: 'rename is ONE undo step', src: '<Foo|>x</Foo>', keys: 'd\x1a', want: '<Foo|>x</Foo>' },
  { name: '`>` auto end tag is ONE undo step', src: '<A|', keys: '>\x1a', want: '<A|' },
  { name: 'rename: self-closing tag untouched', src: '<Foo|/>', keys: 'x', want: '<Foox|/>' },
  { name: 'Enter between <A>|</A> indents', src: '<Grid>|</Grid>', keys: '\n', want: '<Grid>\n    |\n</Grid>' },
  { name: 'Enter in a start tag aligns attributes', src: '<Button Content="a" Width="2"|', keys: '\n', want: '<Button Content="a" Width="2"\n        |' },
  { name: 'native linked editing alone, typing right after the caret moved (documents the provider debounce: only one half renamed)', src: '<Foo|>x</Foo>', keys: 'd', want: '<Food|>x</Foo>', tagPairSync: false },
  { name: 'native + TagPairSync both on, provider warmed up: no double mirroring', src: '<Foo|>x</Foo>', keys: 'dd', want: '<Foodd|>x</Foodd>', waitMs: 700 },
  { name: 'native + TagPairSync both on, end tag edited after warm-up', src: '<Foo>x</Foo|>', keys: 'dd', want: '<Foodd>x</Foodd|>', waitMs: 700 },
  { name: 'native linked editing alone (provider debounce awaited)', src: '<Foo|>x</Foo>', keys: 'd', want: '<Food|>x</Food>', tagPairSync: false, waitMs: 700, realOnly: true },
];
