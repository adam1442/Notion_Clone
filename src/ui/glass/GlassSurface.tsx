import { createElement, forwardRef, type CSSProperties, type HTMLAttributes } from 'react';
import { cx } from '../cx';

export type GlassElevation = 1 | 2 | 3;
export type GlassRadius = 's' | 'm' | 'l';
export type GlassTone = 'default' | 'strong' | 'accent';

export interface GlassSurfaceProps extends HTMLAttributes<HTMLElement> {
  elevation?: GlassElevation;
  radius?: GlassRadius;
  tone?: GlassTone;
  /** Adds hover light and the squish press state. Use only for surfaces that are themselves controls. */
  interactive?: boolean;
  as?: 'div' | 'section' | 'header' | 'nav' | 'aside' | 'ul' | 'span';
}

/** Class list shared by the component and by Radix portals (`glassClass`), so there is ONE material. */
export function glassClass(
  tone: GlassTone = 'default',
  elevation: GlassElevation = 2,
  interactive = false,
): string {
  return cx(
    'glass',
    tone === 'strong' && 'glass-strong',
    tone === 'accent' && 'glass-accent',
    `glass-e${elevation}`,
    interactive && 'glass-interactive',
  );
}

/**
 * The glass primitive. Surfaces never nest (a glass surface must not contain another one; child
 * controls use flat translucent fills): enforced by scripts/check-nested-glass.ts.
 * Radius follows the concentric rule: inner radius = outer radius - padding.
 */
export const GlassSurface = forwardRef<HTMLElement, GlassSurfaceProps>(function GlassSurface(
  {
    elevation = 2,
    radius = 'm',
    tone = 'default',
    interactive = false,
    as = 'div',
    className,
    style,
    ...rest
  },
  ref,
) {
  const merged = { '--glass-r': `var(--glass-radius-${radius})`, ...style } as CSSProperties;
  return createElement(as, {
    ...rest,
    ref,
    style: merged,
    className: cx(glassClass(tone, elevation, interactive), className),
    'data-interactive': interactive ? '' : undefined,
  });
});
