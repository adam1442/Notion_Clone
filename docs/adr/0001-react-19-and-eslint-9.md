# ADR-0001: React 19 (not 18) and ESLint 9

**Status:** accepted · **Phase:** 1

## Context

The brief locks React 18. The provided project template was already on React 19.2 (with Vite 7), and every locked
library (Radix UI, @dnd-kit, react-router 7, Zustand 5, Testing Library) supports React 19. Separately,
`eslint-plugin-jsx-a11y` (required by the brief) declares a peer range of ESLint ≤ 9, so ESLint 10 cannot be installed.

## Decision

- Stay on React 19. No React-18-only API is used; the code uses no `forwardRef` deprecations that matter (we still use
  `forwardRef`, valid in 19) and no legacy context.
- Pin ESLint 9 / `@eslint/js` 9 (flat config) until jsx-a11y supports 10.

## Consequences

Downgrading is mechanical (`npm i react@18 react-dom@18 @types/react@18 @types/react-dom@18`); nothing depends on 19-only features.
Vite 7, Vitest 4 and vite-plugin-pwa 2 are used as installed in the template.
