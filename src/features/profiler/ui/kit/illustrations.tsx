/** Tiny annotated illustrations for the "Explain this view" drawer. Pure SVG, decorative (the text next to them says the same). */
export type IllustrationId = 'hotspots' | 'calltree' | 'flame';

const T = { fill: 'currentColor', fontSize: 9, fontFamily: 'var(--font-ui, sans-serif)' } as const;

export function Illustration({ id }: { id: IllustrationId }) {
  return (
    <svg className="kp-illus" viewBox="0 0 220 96" width="100%" role="img" aria-label={`Sketch of the ${id} view`} focusable="false">
      {id === 'hotspots' && (
        <g>
          {[['Render', 82], ['Parse', 46], ['Load', 20], ['Save', 8]].map(([n, w], i) => (
            <g key={String(n)}>
              <text x="2" y={16 + i * 20} {...T}>{n}</text>
              <rect x="48" y={7 + i * 20} width={Number(w) * 1.6} height="12" rx="2" fill="var(--prof-cpu)" />
              <text x={52 + Number(w) * 1.6} y={16 + i * 20} {...T}>{w} %</text>
            </g>
          ))}
          <text x="120" y="92" {...T}>↑ biggest first</text>
        </g>
      )}
      {id === 'calltree' && (
        <g stroke="currentColor" strokeWidth="1" fill="none">
          <path d="M14 14v50M14 30h14M14 46h14M14 62h14M42 46v16M42 62h14" />
          {[['Main', 6, 8], ['Render', 30, 24], ['Parse', 30, 40], ['Draw', 30, 56], ['Pixel', 58, 72]].map(([n, x, y]) => (
            <text key={String(n)} x={Number(x) + 2} y={Number(y) + 6} {...T} stroke="none">{n}</text>
          ))}
          <rect x="130" y="30" width="80" height="10" rx="2" fill="var(--prof-warn)" stroke="none" />
          <text x="130" y="26" {...T} stroke="none">time through this step</text>
        </g>
      )}
      {id === 'flame' && (
        <g>
          <rect x="4" y="68" width="212" height="18" fill="var(--prof-cpu)" /><text x="8" y="80" {...T} fill="#000">Main</text>
          <rect x="4" y="48" width="140" height="18" fill="var(--prof-cpu)" /><text x="8" y="60" {...T} fill="#000">Render</text>
          <rect x="148" y="48" width="68" height="18" fill="var(--prof-idle)" /><text x="152" y="60" {...T} fill="#000">Framework</text>
          <rect x="4" y="28" width="96" height="18" fill="var(--prof-cpu)" /><text x="8" y="40" {...T} fill="#000">Draw</text>
          <rect x="102" y="28" width="42" height="18" fill="var(--prof-cpu)" />
          <text x="110" y="16" {...T}>wide = slow</text>
          <path d="M104 18l-4 8" stroke="currentColor" strokeWidth="1" />
        </g>
      )}
    </svg>
  );
}
