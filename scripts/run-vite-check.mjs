// Usage: node scripts/run-vite-check.mjs scripts/menu-lint-scan.ts
// Runs a TypeScript self-check through Vite's SSR loader (supports import.meta.glob, `@/` alias, CSS imports).
import { createServer } from 'vite';

const entry = process.argv[2];
if (!entry) throw new Error('usage: node scripts/run-vite-check.mjs <entry.ts>');
const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
let code = 1;
try {
  await server.ssrLoadModule(`/${entry}`);
  code = process.exitCode ?? 0;
} catch (e) {
  console.error(e);
}
await server.close();
process.exit(code);
