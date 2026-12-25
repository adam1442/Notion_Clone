/**
 * V8 implements `slice` / `split` / regex captures of 13+ characters as a *view* into the parent string, so keeping one
 * identifier or log line can keep the whole source file or output chunk alive. Use this for every substring that is
 * stored longer than the text it came from (indexes, caches, ring buffers).
 */
export function detachString(s: string): string {
  // Concatenating and slicing flattens into a new (tiny) parent. Below 13 characters V8 already copies.
  return s.length < 13 ? s : (' ' + s).slice(1);
}
