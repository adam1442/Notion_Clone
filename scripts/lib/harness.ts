/** Shared by the glass checks: boots the Vite dev server (gallery route enabled) and a headless Chromium. */
import { chromium, type Browser } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

export interface Harness {
  browser: Browser;
  server: ViteDevServer;
  origin: string;
  close: () => Promise<void>;
}

export async function startHarness(): Promise<Harness> {
  const server = await createServer({
    logLevel: 'error',
    server: { port: 5199, strictPort: false, host: '127.0.0.1' },
  });
  await server.listen();
  const address = server.httpServer?.address();
  const port = typeof address === 'object' && address ? address.port : 5199;
  const browser = await chromium.launch();
  // tsx/esbuild wraps named functions with __name(); page.evaluate serialises them without it.
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const context = await newContext(options);
    await context.addInitScript('globalThis.__name = (fn) => fn;');
    return context;
  };
  return {
    browser,
    server,
    origin: `http://127.0.0.1:${port}`,
    close: async () => {
      await browser.close();
      await server.close();
    },
  };
}

export const galleryUrl = (origin: string, params: Record<string, string>): string =>
  `${origin}/#/_design?${new URLSearchParams({ harness: '1', ...params }).toString()}`;
