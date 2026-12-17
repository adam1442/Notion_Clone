import { memo } from 'react';

/** Text with highlighted `[start,end)` ranges (match highlighting for search rows). */
export const Hl = memo(function Hl({ text, ranges }: { text: string; ranges?: [number, number][] }) {
  if (!ranges || ranges.length === 0) return <>{text}</>;
  const out: React.ReactNode[] = [];
  let at = 0;
  ranges.forEach(([s, e], i) => {
    if (s < at || s >= text.length) return;
    if (s > at) out.push(text.slice(at, s));
    out.push(<b key={i} className="hl">{text.slice(s, Math.min(e, text.length))}</b>);
    at = Math.min(e, text.length);
  });
  if (at < text.length) out.push(text.slice(at));
  return <>{out}</>;
});
