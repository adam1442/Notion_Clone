# ADR-0004: Editor stack decisions (phase 2)

**Status:** accepted. The brief locked TipTap v2; these are the choices _inside_ that decision.

1. **TipTap v2 on React 19.** TipTap v2.27 works with React 19 (peer range is wide); no substitution was needed.
2. **Own `toggle`, `highlight`, `textTone` instead of `@tiptap/extension-details|highlight|color`.** Details is a paid
   Pro extension in v2; the stock Highlight/Color marks store arbitrary CSS colours, which cannot be contrast-tested and
   break in dark mode. Ours store a tone _name_ resolved by theme-aware CSS (tested for AA).
3. **ProseMirror drag-and-drop for block reordering, not dnd-kit.** dnd-kit stays for the sidebar tree. In a
   contenteditable, PM already computes drop positions and applies the move as one undoable transaction; re-implementing that
   with dnd-kit adds sensors, overlays and position mapping with no accessibility gain, because keyboard reordering
   (Alt+↑/↓) is provided separately.
4. **Direction by decoration for containers.** See ARCHITECTURE → Editor → Direction.
5. **Lazy getters for language.** Extensions read the language at use time, so switching language never recreates the
   editor (and never risks losing the in-flight document).
