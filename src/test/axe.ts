import { axe } from 'vitest-axe';
import { expect } from 'vitest';

/** Fails with a readable list of violations instead of a deep object diff. */
export async function expectNoA11yViolations(container: Element): Promise<void> {
  const results = await axe(container, {
    // jsdom has no layout engine, so colour contrast cannot be computed here; contrast is
    // enforced by scripts/check-contrast.ts and by Playwright's axe run in a real browser.
    // `region` is a whole-page rule; isolated primitives are not full pages.
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  const summary = results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`);
  expect(summary).toEqual([]);
}
