import type { PlaceholderInfo, RenderRequest } from './protocol';

export interface PlaceholderAction {
  /** `none` = neither building nor loading assemblies helps; the text says why. */
  kind: 'build' | 'enable' | 'trust' | 'none';
  text: string;
}

const HOPELESS: Partial<Record<PlaceholderInfo['reason'], string>> = {
  undeclaredPrefix: 'the xmlns prefix is not declared in this file',
  cycle: 'the user controls include each other',
};

/** The one short action shown while placeholders remain. */
export function placeholderAction(placeholders: readonly PlaceholderInfo[] | undefined, built: { req: RenderRequest; csproj?: string }): PlaceholderAction | null {
  if (!placeholders?.length) return null;
  const names = (list: readonly PlaceholderInfo[]): string => {
    const all = [...new Set(list.map((x) => x.name))];
    return `${all.slice(0, 3).join(', ')}${all.length > 3 ? ` +${all.length - 3}` : ''}`;
  };
  const fixable = placeholders.filter((x) => !HOPELESS[x.reason]);
  if (!fixable.length) return { kind: 'none', text: `${names(placeholders)}: building or loading assemblies will not help, ${HOPELESS[placeholders[0]!.reason]}.` };
  const who = names(fixable);
  if (!built.csproj) return { kind: 'none', text: `${who}: this file belongs to no WPF project, so there is nothing to build or load.` };
  switch (built.req.assemblyState) {
    case 'off': return { kind: 'enable', text: `${who}: not available from source. Loading project assemblies can show it (needs a build, runs project code).` };
    case 'untrusted': return { kind: 'trust', text: `${who}: project assemblies were not confirmed for this workspace.` };
    case 'notBuilt': return { kind: 'build', text: `${who}: the project is not built yet.` };
    default: return { kind: 'build', text: `${who}: not found in the built assemblies. Rebuild the project.` };
  }
}
