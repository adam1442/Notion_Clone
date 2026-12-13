# ADR-0003: localStorage boot mirror; `inert` app root behind modals

**Status:** accepted · **Phase:** 1

## Boot mirror

IndexedDB cannot be read synchronously, yet theme, direction and sidebar width must be correct on the first frame.
A small `localStorage` mirror (`daftar.boot`) of those values is read by an inline script before paint. IndexedDB
remains authoritative; stores hydrate from it and rewrite the mirror. If storage is unavailable the static defaults in
`index.html` (fa/rtl/light/indigo) apply. This is the only use of `localStorage`; user content never touches it.

## Inert root

Radix modals set `aria-hidden` on siblings of the portal and trap focus, but axe still reports `aria-hidden-focus`
because the hidden app still contains focusable elements. `ui/InertApp` sets `#root.inert` while any dialog/menu is
mounted (counted for nesting). Page-level axe rules (main landmark, h1, region) are not evaluated while a modal is open,
since the page behind it is intentionally inert; they are enforced on all non-modal scans.
