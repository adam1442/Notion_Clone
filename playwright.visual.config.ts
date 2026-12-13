import { defineConfig, devices } from '@playwright/test';

// Visual regression for the glass system. Target = the dev-only Design Gallery (vite dev server).
// Threshold: 2 % of pixels / per-pixel colour tolerance 0.2: tight enough to catch a changed tint, rim or
// radius, loose enough for font anti-aliasing between machines. Update with `npm run test:visual -- --update-snapshots`.
export default defineConfig({
  testDir: 'e2e-visual',
  snapshotPathTemplate: '{testDir}/__snapshots__/{arg}{ext}',
  fullyParallel: true,
  workers: 4,
  reporter: [['list']],
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.02, threshold: 0.2, animations: 'disabled' } },
  use: {
    baseURL: 'http://127.0.0.1:4174',
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } },
    },
  ],
  webServer: {
    command: 'npx vite --host 127.0.0.1 --port 4174 --strictPort',
    url: 'http://127.0.0.1:4174',
    reuseExistingServer: !process.env['CI'],
    timeout: 120_000,
  },
});
