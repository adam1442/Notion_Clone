// Wires grammar, configuration, controller and providers into one disposable. No application imports: the app
// passes a `GlslHost`, tests pass a fake one.
import type * as Monaco from 'monaco-editor';
import { registerSmartTyping } from '@/features/editor/intelligence/profiles';
import { GlslController, GLSL } from './controller';
import type { GlslHost } from './host';
import { glslConfiguration, glslMonarch, spirvMonarch } from './language';
import { registerProviders } from './providers';

export interface Integration extends Monaco.IDisposable {
  controller: GlslController;
  ready: Promise<void>;
}

export function startIntegration(host: GlslHost): Integration {
  const { languages } = host.monaco;
  const known = new Set(languages.getLanguages().map((l) => l.id));
  if (!known.has(GLSL)) languages.register({ id: GLSL, aliases: ['GLSL', 'OpenGL Shading Language'] });
  if (!known.has('spirv-asm')) languages.register({ id: 'spirv-asm', aliases: ['SPIR-V Assembly'] });
  const disposables: Monaco.IDisposable[] = [
    languages.setMonarchTokensProvider(GLSL, glslMonarch),
    languages.setLanguageConfiguration(GLSL, glslConfiguration),
    languages.setMonarchTokensProvider('spirv-asm', spirvMonarch),
    languages.setLanguageConfiguration('spirv-asm', { comments: { lineComment: ';' } }),
  ];
  disposables.push(registerSmartTyping(GLSL, { braceStyle: () => (host.formatPreferences().braceStyle === 'kr' ? 'keep' : 'allman') }));
  const controller = new GlslController(host);
  disposables.push(...registerProviders(controller));
  const ready = controller.start();
  return {
    controller,
    ready,
    dispose() {
      controller.dispose();
      for (const d of disposables.splice(0).reverse()) d.dispose();
    },
  };
}
