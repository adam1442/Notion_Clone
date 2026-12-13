import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/en';
import { fa } from '@/i18n/fa';
import { isDatabaseMeta } from '../io/bundle';
import { buildTemplate, templateKeys, TEMPLATE_IDS } from './templates';

let n = 0;
const makeId = (): string => `t${(n += 1)}`;

describe('templates', () => {
  it('every template key exists in both catalogues', () => {
    for (const id of TEMPLATE_IDS) {
      for (const key of templateKeys(id)) {
        expect(en, key).toHaveProperty([key]);
        expect(fa, key).toHaveProperty([key]);
      }
    }
  });

  for (const id of TEMPLATE_IDS) {
    it(`builds a valid ${id} bundle and only asks for declared keys`, () => {
      const asked = new Set<string>();
      const { bundle, rootId } = buildTemplate(id, {
        now: 1,
        makeId,
        parentId: null,
        order: 'a0',
        t: (key) => (asked.add(key), `«${key}»`),
      });
      const declared = new Set(templateKeys(id));
      for (const key of asked) expect(declared.has(key), key).toBe(true);
      expect(bundle.pages.find((p) => p.id === rootId)?.title).toBe(`«tpl.${id}.title»`);
      expect(new Set(bundle.pages.map((p) => p.id)).size).toBe(bundle.pages.length);
      for (const meta of bundle.databases) {
        expect(isDatabaseMeta(meta)).toBe(true);
        expect(bundle.pages.find((p) => p.id === meta.pageId)?.kind).toBe('database');
        const statusLike = meta.properties.filter((p) => p.options);
        for (const row of bundle.pages.filter((p) => p.parentId === meta.pageId)) {
          for (const prop of statusLike) {
            const value = row.props[prop.id];
            if (typeof value === 'string') expect(prop.options?.some((o) => o.id === value)).toBe(true);
          }
        }
      }
    });
  }

  it('the project tracker has a Board view grouped by Status', () => {
    const { bundle } = buildTemplate('project', { now: 1, makeId, parentId: null, order: 'a0', t: (k) => k });
    const meta = bundle.databases[0];
    const board = meta?.views.find((v) => v.type === 'board');
    expect(board?.groupBy).toBe(meta?.properties.find((p) => p.type === 'status')?.id);
  });
});
