import { useEffect } from 'react';

/**
 * While a modal surface (dialog / menu) is mounted, the application behind it is made `inert`.
 * Radix already sets aria-hidden on the rest of the page and traps focus, but aria-hidden
 * subtrees that still contain focusable elements violate WAI-ARIA (axe: aria-hidden-focus);
 * `inert` removes them from the tab order and the accessibility tree in one step.
 * A counter supports nested surfaces (e.g. a confirm dialog opened from a menu).
 */
let activeSurfaces = 0;

export function InertApp(): null {
  useEffect(() => {
    const root = document.getElementById('root');
    if (!root) return;
    activeSurfaces += 1;
    root.inert = true;
    return () => {
      activeSurfaces -= 1;
      if (activeSurfaces === 0) root.inert = false;
    };
  }, []);
  return null;
}
