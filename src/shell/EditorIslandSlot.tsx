import { useEditorSlot } from './editorSlot';

const HINTS: [string, string][] = [
  ['Search Everywhere', 'Shift Shift'],
  ['Go to File', 'Ctrl+Shift+N'],
  ['Find in Files', 'Ctrl+Shift+F'],
  ['Open Project Tool Window', 'Alt+1'],
];

/** The editor island. Agent 2 plugs the real editor in via `setEditorIslandComponent`. */
export function EditorIslandSlot() {
  const Editor = useEditorSlot((s) => s.component);
  return (
    <section className="island editor-island" aria-label="Editor">
      {Editor ? (
        <Editor />
      ) : (
        <div className="editor-empty">
          {HINTS.map(([label, keys]) => (
            <div key={label} className="hint-row">
              <span className="hint-label">{label}</span>
              <span className="hint-keys">{keys}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
