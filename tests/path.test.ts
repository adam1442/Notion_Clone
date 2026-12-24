import { describe, expect, it } from 'vitest';
import { basename, dirname, extname, fromFileUri, isUnder, join, normalize, normalizeKey, relative, toFileUri } from '@/platform/path';

describe('platform/path', () => {
  it('normalizes Windows paths to forward slashes with an upper-case drive letter', () => {
    expect(normalize('c:\\Users\\me\\..\\proj\\.\\a.cs')).toBe('C:/Users/proj/a.cs');
    expect(normalize('c:')).toBe('C:/');
  });

  it('joins, splits and measures paths', () => {
    expect(join('C:/proj', 'src', '../bin', 'x.dll')).toBe('C:/proj/bin/x.dll');
    expect(dirname('C:/proj/a.cs')).toBe('C:/proj');
    expect(dirname('C:/')).toBe('C:/');
    expect(basename('C:/proj/App.xaml.cs', '.cs')).toBe('App.xaml');
    expect(extname('C:/proj/.gitignore')).toBe('');
    expect(extname('C:/proj/shader.frag')).toBe('.frag');
    expect(relative('C:/proj/src', 'C:/proj/bin/x')).toBe('../bin/x');
  });

  it('compares Windows paths case-insensitively but POSIX paths case-sensitively', () => {
    expect(normalizeKey('c:/Proj/A.cs')).toBe(normalizeKey('C:\\proj\\a.CS'));
    expect(normalizeKey('/home/Me')).not.toBe(normalizeKey('/home/me'));
    expect(isUnder('C:/Proj', 'c:/proj/src/a.cs')).toBe(true);
    expect(isUnder('C:/proj', 'C:/project/a.cs')).toBe(false);
    expect(isUnder('C:/proj', 'C:/proj')).toBe(false);
    expect(isUnder('C:/proj', 'C:/proj', true)).toBe(true);
  });

  it('round-trips Persian file names through file URIs', () => {
    const original = 'C:/Demo/نمونه/برنامه.cs';
    const uri = toFileUri(original);
    expect(uri).toBe(`file:///C:/Demo/${encodeURIComponent('نمونه')}/${encodeURIComponent('برنامه.cs')}`);
    expect(fromFileUri(uri)).toBe(original);
  });
});
