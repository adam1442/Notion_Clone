import type { ProjectModel } from '../types';
import raw from './templates.json';
import type { TemplateDef } from './types';

const texts = import.meta.glob('./text/**/*.txt', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

export const TEMPLATES: readonly TemplateDef[] = raw as unknown as TemplateDef[];

let overrides: Record<string, string> = {};
/** User edits made in Settings ▸ Editor ▸ File and Code Templates (key → text). */
export const setTemplateOverrides = (o: Record<string, string>): void => { overrides = o; };
export const getTemplateOverrides = (): Record<string, string> => overrides;
export const builtinTemplateText = (key: string): string | undefined => texts[`./text/${key}`];
export const templateText = (key: string): string | undefined => overrides[key] ?? texts[`./text/${key}`];

export const templateById = (id: string): TemplateDef | undefined => TEMPLATES.find((t) => t.id === id);

/** Every `{framework}` expansion used by the test template. */
export const TEST_FRAMEWORKS = ['xunit', 'nunit', 'mstest'] as const;

export function testFrameworkOf(project?: ProjectModel): (typeof TEST_FRAMEWORKS)[number] {
  const ids = (project?.packageRefs ?? []).map((p) => p.id.toLowerCase());
  if (ids.some((i) => i.startsWith('nunit'))) return 'nunit';
  if (ids.some((i) => i.startsWith('mstest'))) return 'mstest';
  return 'xunit';
}

export function isApplicable(t: TemplateDef, project: ProjectModel | undefined): boolean {
  const w = t.when;
  if (!w) return true;
  if (w.requiresProject && !project) return false;
  if (w.kinds && !(project && w.kinds.includes(project.kind))) return false;
  return true;
}

export function partitionTemplates(project: ProjectModel | undefined): { applicable: TemplateDef[]; other: TemplateDef[] } {
  const applicable: TemplateDef[] = [];
  const other: TemplateDef[] = [];
  for (const t of TEMPLATES) (isApplicable(t, project) ? applicable : other).push(t);
  return { applicable, other };
}

/** Verifies every referenced text template exists (used by the dev self-check). */
export function missingTemplateTexts(): string[] {
  const miss: string[] = [];
  for (const t of TEMPLATES) {
    for (const f of t.files) {
      const keys = f.text.includes('{framework}') ? TEST_FRAMEWORKS.map((fw) => f.text.replace('{framework}', fw)) : [f.text];
      for (const k of keys) if (templateText(k) === undefined) miss.push(`${t.id}: ${k}`);
    }
  }
  return miss;
}
