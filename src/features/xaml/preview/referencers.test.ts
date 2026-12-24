import { describe, expect, it, vi } from 'vitest';

const models: Record<string, { assemblyName: string; name: string; projectRefs: string[]; properties: Record<string, string> }> = {};
const model = (path: string, refs: string[], outputType?: string): void => {
  const name = path.split('/').pop()!.replace('.csproj', '');
  models[path] = { assemblyName: name, name, projectRefs: refs, properties: outputType ? { OutputType: outputType } : {} };
};

vi.mock('@/features/project/projectService', () => ({ projectService: { loadProject: async (p: string) => models[p]! } }));
vi.mock('@/features/project/projectStore', () => ({ useProjects: { getState: () => ({ refs: Object.keys(models).map((path) => ({ path })) }) } }));

const { referencingProjects } = await import('./referencers');

model('/w/Lib/Lib.csproj', []);
model('/w/Mid/Mid.csproj', ['..\\Lib\\Lib.csproj']);
model('/w/App/App.csproj', ['..\\Mid\\Mid.csproj'], 'WinExe');
model('/w/Other/Other.csproj', [], 'Exe');

describe('referencingProjects', () => {
  it('finds direct and transitive referencers of a library, applications first', async () => {
    expect((await referencingProjects('/w/Lib/Lib.csproj')).map((r) => r.assembly)).toEqual(['App', 'Mid']);
  });

  it('offers nothing for an application', async () => {
    expect(await referencingProjects('/w/App/App.csproj')).toEqual([]);
  });
});
