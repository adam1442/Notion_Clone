const HINTS: [string, string][] = [
  ['Search Everywhere', 'Double Shift'],
  ['Go to File', 'Ctrl+Shift+N'],
  ['Recent Files', 'Ctrl+E'],
  ['Navigation Bar', 'Alt+Home'],
  ['Drop files here to open them', ''],
];

/** Empty-editor state: the most useful shortcuts. */
export function Welcome() {
  return (
    <div className="kk-welcome">
      <div className="kk-hints">
        {HINTS.map(([label, keys]) => (
          <div key={label} className="hint-row">
            <span className="hint-label">{label}</span>
            <span className="hint-keys">{keys}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
