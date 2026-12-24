import { afterEach, describe, expect, it } from 'vitest';
import {
  isKnownLanguage, languageIdForPath, languageInfo, listLanguageConflicts, listLanguages, onDidChangeLanguages, registerLanguage,
  resetDynamicLanguagesForTests, setFileAssociations, sniffMatches,
} from '@/features/editor/languages/languageRegistry';
import { ExtraTokenTypes, remapSemanticTokens } from '../semantic';
import { lookupFileIcon, registerFileIcons } from '../fileIcons';

afterEach(() => {
  resetDynamicLanguagesForTests();
  setFileAssociations(undefined);
});

describe('dynamic language registry', () => {
  it('detects plugin extensions after the built-ins and disposes cleanly', () => {
    expect(languageIdForPath('C:/p/a.xyz')).toBe('plaintext');
    const d = registerLanguage({ id: 'xyz', label: 'XYZ', extensions: ['.XYZ'], pluginId: 'acme.a' });
    expect(languageIdForPath('C:/p/a.xyz')).toBe('xyz');
    expect(languageIdForPath('C:/p/A.XYZ')).toBe('xyz');
    d.dispose();
    expect(languageIdForPath('C:/p/a.xyz')).toBe('plaintext');
  });
  it('built-ins win over plugins', () => {
    registerLanguage({ id: 'evil', extensions: ['.cs', '.json'], filenames: ['Dockerfile'], pluginId: 'acme.evil' });
    expect(languageIdForPath('C:/p/a.cs')).toBe('csharp');
    expect(languageIdForPath('C:/p/a.json')).toBe('json');
    expect(languageIdForPath('C:/p/Dockerfile')).toBe('dockerfile');
  });
  it('matches plugin file names (case-insensitive) before extensions', () => {
    registerLanguage({ id: 'mk', filenames: ['Makefile'], pluginId: 'acme.mk' });
    registerLanguage({ id: 'inc', extensions: ['.inc'], pluginId: 'acme.inc' });
    expect(languageIdForPath('C:/p/makefile')).toBe('mk');
    expect(languageIdForPath('C:/p/a.inc')).toBe('inc');
  });
  it('first-installed plugin wins and the conflict is reported', () => {
    registerLanguage({ id: 'one', extensions: ['.dup'], pluginId: 'acme.one' });
    registerLanguage({ id: 'two', extensions: ['.dup'], pluginId: 'acme.two' });
    expect(languageIdForPath('x.dup')).toBe('one');
    expect(listLanguageConflicts()).toEqual([{ key: '.dup', winner: 'acme.one', losers: ['acme.two'] }]);
  });
  it('an explicit user association beats plugin order and even built-ins', () => {
    registerLanguage({ id: 'one', extensions: ['.dup'], pluginId: 'acme.one' });
    registerLanguage({ id: 'two', extensions: ['.dup'], pluginId: 'acme.two' });
    setFileAssociations({ '*.dup': 'two', 'special.cs': 'two' });
    expect(languageIdForPath('x.dup')).toBe('two');
    expect(languageIdForPath('C:/p/special.cs')).toBe('two');
    expect(languageIdForPath('C:/p/other.cs')).toBe('csharp');
    expect(listLanguageConflicts()).toEqual([]);
  });
  it('ignores associations to unknown languages', () => {
    setFileAssociations({ '.zzz': 'ghost' });
    expect(languageIdForPath('a.zzz')).toBe('plaintext');
  });
  it('content sniffers decide for ambiguous extensions (first 4 KiB, never binary)', () => {
    registerLanguage({ id: 'glsl', extensions: ['.inc'], contentSniffer: ['#version', 'layout('], pluginId: 'acme.glsl' });
    expect(languageIdForPath('a.inc')).toBe('plaintext');
    expect(languageIdForPath('a.inc', 'plain text only')).toBe('plaintext');
    expect(languageIdForPath('a.inc', '#version 450\nvoid main(){}')).toBe('glsl');
    expect(languageIdForPath('a.inc', `${' '.repeat(5000)}#version 450`)).toBe('plaintext');
    expect(languageIdForPath('a.inc', '#version 450\u0000binary')).toBe('plaintext');
  });
  it('first-line markers detect files without a known extension', () => {
    registerLanguage({ id: 'mysh', firstLine: ['#!/usr/bin/mysh'], pluginId: 'acme.sh' });
    expect(languageIdForPath('script', '#!/usr/bin/mysh\necho')).toBe('mysh');
    expect(languageIdForPath('script', 'echo\n#!/usr/bin/mysh')).toBe('plaintext');
    expect(languageIdForPath('script')).toBe('plaintext');
  });
  it('sniffMatches ignores empty markers', () => expect(sniffMatches([''], 'abc')).toBe(false));
  it('fires change events on register, dispose and association changes', () => {
    let n = 0;
    const off = onDidChangeLanguages(() => n++);
    const d = registerLanguage({ id: 'a', extensions: ['.a'], pluginId: 'p' });
    d.dispose();
    d.dispose();
    setFileAssociations({ '.a': 'csharp' });
    setFileAssociations({ '.a': 'csharp' });
    off();
    expect(n).toBe(3);
  });
  it('lists plugin-only languages after the built-ins and describes them', () => {
    registerLanguage({ id: 'glsl', label: 'GLSL', extensions: ['.glsl'], pluginId: 'acme.glsl' });
    registerLanguage({ id: 'csharp', extensions: ['.cs2'], pluginId: 'acme.cs' });
    const ids = listLanguages().map((l) => l.id);
    expect(ids.slice(-1)).toEqual(['glsl']);
    expect(ids.filter((i) => i === 'csharp')).toHaveLength(1);
    expect(languageInfo('glsl')).toEqual({ id: 'glsl', label: 'GLSL', iconName: 'a.glsl' });
    expect(isKnownLanguage('glsl')).toBe(true);
    resetDynamicLanguagesForTests();
    expect(isKnownLanguage('glsl')).toBe(false);
  });
  it('handles Persian file names', () => {
    registerLanguage({ id: 'xyz', extensions: ['.xyz'], pluginId: 'p' });
    expect(languageIdForPath('C:/پروژه/نمونه.xyz')).toBe('xyz');
  });
});

describe('semantic legend mapping', () => {
  const target = { types: ['class', 'function', 'keyword', 'comment'], modifiers: ['lang-glsl', 'deprecated', 'static'] };
  it('re-encodes types and modifiers onto the shared legend', () => {
    const source = { tokenTypes: ['keyword', 'function'], tokenModifiers: ['static', 'deprecated'] };
    // line 0: keyword@0 len 3 (static) ; same line: function@4 len 4 (deprecated) ; line 2: keyword@2 len 2
    const out = remapSemanticTokens([0, 0, 3, 0, 0b01, 0, 4, 4, 1, 0b10, 2, 2, 2, 0, 0], source, target);
    expect(out).toEqual([0, 0, 3, 2, 0b100, 0, 4, 4, 1, 0b010, 2, 2, 2, 2, 0]);
  });
  it('drops unknown types and keeps relative positions correct', () => {
    const source = { tokenTypes: ['keyword', 'weird'], tokenModifiers: [] };
    const out = remapSemanticTokens([0, 0, 3, 0, 0, 0, 4, 2, 1, 0, 0, 3, 1, 0, 0], source, target);
    expect(out).toEqual([0, 0, 3, 2, 0, 0, 7, 1, 2, 0]);
  });
  it('adds the lang-<id> modifier when the target has it', () => {
    const out = remapSemanticTokens([0, 0, 3, 0, 0], { tokenTypes: ['class'], tokenModifiers: [] }, target, 'glsl');
    expect(out[4]).toBe(1);
    expect(remapSemanticTokens([0, 0, 3, 0, 0], { tokenTypes: ['class'], tokenModifiers: [] }, target, 'other')[4]).toBe(0);
  });
  it('ExtraTokenTypes is append-only and never changes existing indices', () => {
    const extra = new ExtraTokenTypes(['a', 'b']);
    expect(extra.add('b')).toBe(1);
    expect(extra.add('x')).toBe(2);
    expect(extra.add('y')).toBe(3);
    expect(extra.add('x')).toBe(2);
    expect(extra.all()).toEqual(['a', 'b', 'x', 'y']);
  });
  it('ignores a truncated trailing token', () => expect(remapSemanticTokens([0, 0, 3], { tokenTypes: ['class'], tokenModifiers: [] }, target)).toEqual([]));
});

describe('file icons registry', () => {
  it('looks up by file name, then extension; first registration wins; dispose removes', () => {
    const a = registerFileIcons('p.a', [{ extensions: ['.glsl'], iconName: 'a.glsl' }, { filenames: ['Shader.cfg'], svg: '<svg/>' }]);
    const b = registerFileIcons('p.b', [{ extensions: ['.glsl'], iconName: 'other' }]);
    expect(lookupFileIcon('x.GLSL')).toEqual({ iconName: 'a.glsl', svg: undefined });
    expect(lookupFileIcon('shader.cfg')).toEqual({ iconName: undefined, svg: '<svg/>' });
    expect(lookupFileIcon('x.txt')).toBeUndefined();
    a.dispose();
    expect(lookupFileIcon('x.glsl')?.iconName).toBe('other');
    b.dispose();
    expect(lookupFileIcon('x.glsl')).toBeUndefined();
  });
});
