// @vitest-environment jsdom
// Generates tests/golden/registries.main.json from the ORIGINAL registration path. Only run with GOLDEN_WRITE=1.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'vitest';

describe('legacy golden', () => {
  it.skipIf(!process.env.GOLDEN_WRITE)('writes golden', { timeout: 170_000 }, async () => {
    await import('./legacyRegisters');
    const { collectRegistrySnapshot } = await import('./registrySnapshot');
    fs.writeFileSync(path.join(__dirname, 'golden/registries.main.json'), JSON.stringify(collectRegistrySnapshot(), null, 2) + '\n');
  });
});
