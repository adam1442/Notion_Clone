// Built-in plugin `kekenik.glsl-shader-tools` (GLSL for OpenGL, OpenGL ES and Vulkan). Everything heavy is behind
// the dynamic import: the engine runs only inside the analysis worker.
import type { PluginContext } from '@/plugins/api/types';

export async function activate(ctx: PluginContext): Promise<void> {
  const { activateInApp } = await import('./app/activate');
  activateInApp(ctx);
}
