import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readKPlugin } from '@/plugins/packaging/kplugin';
import { describeFeatures } from '../features';
import { collectRelativeImages } from '@/ui/markdown';

const samplesDir = path.resolve(__dirname, '../../../../docs/plugins/samples');

describe('docs/plugins/samples/*.kplugin (regenerate with scripts/make-sample-plugins.mjs)', () => {
  const files = fs.existsSync(samplesDir) ? fs.readdirSync(samplesDir).filter((f) => f.endsWith('.kplugin')) : [];

  it('ships the two sample packages', () => {
    expect(files).toEqual(['samples.glsl-extras-1.0.0.kplugin', 'samples.glsl-syntax-0.1.0.kplugin']);
  });

  for (const file of files) {
    it(`${file} is a valid Tier B package the manager can describe`, async () => {
      const contents = await readKPlugin(new Uint8Array(fs.readFileSync(path.join(samplesDir, file))));
      expect(contents.manifest.kind).toBe('declarative');
      expect(contents.manifest.permissions).toEqual([]);
      expect(describeFeatures(contents.manifest).length).toBeGreaterThan(0);
      const readme = new TextDecoder().decode(contents.files.get(contents.manifest.readme));
      for (const image of collectRelativeImages(readme)) expect(contents.files.has(image), image).toBe(true);
    });
  }
});
