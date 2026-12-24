import { describe, expect, it } from 'vitest';
import { isBranchPreview } from '@/features/updates/updateService';

describe('automatic update check', () => {
  it('is skipped for branch preview builds only', () => {
    expect(isBranchPreview('feature/plugin-platform')).toBe(true);
    expect(isBranchPreview('agent/x')).toBe(true);
    for (const branch of ['main', 'master', 'local', 'v0.0.23']) expect(isBranchPreview(branch)).toBe(false);
  });
});
