# Accessibility statement

Daftar aims for WCAG 2.2 AA. **Status: partially verified.**

What is implemented: keyboard operation and visible focus rings for every control; roving-tabindex composites (tree, board, list, grids); the command palette is a modal dialog containing a cmdk ARIA combobox/listbox, announces result counts in a polite live region and returns focus to the previously focused element (or to the target of the chosen action); the welcome tour moves focus into its card, traps Tab, closes on Escape and restores focus; dialogs make the app `inert`; reduced-motion and `prefers-color-scheme` are respected; forced-colors styles exist for the palette, tour and selection; full RTL with logical CSS properties; Persian and Latin digits are user-selectable; colour tokens are contrast-checked (`npm run check:contrast`); axe runs in every component test and in the Playwright specs.

What has **not** been verified yet (see `docs/A11Y_CHECKLIST.md`, phase-5 section): manual NVDA / VoiceOver / TalkBack passes, 200 % zoom and Windows High Contrast walkthroughs, and the Playwright suite (written, never executed here). The Persian strings were written by the engineering team and have not been reviewed by a native editor.

Known gaps: the keyboard drag overlay position is approximate (phase 4), emoji search covers ~50 common icons by keyword (the rest by category), the import progress bar is indeterminate.

Report problems by opening an issue; include browser, assistive technology and the language in use.
