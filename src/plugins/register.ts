import { registerPlugin } from './registry';
import { OpenGLShaderPlugin } from './shaders/glsl';
import { getInstalledPackages } from './packages/store';
import { createPackagePlugin } from './packages/adapter';

registerPlugin(OpenGLShaderPlugin);

// Installed packages contain declarative data only; no third-party JavaScript is imported or evaluated.
for (const pkg of getInstalledPackages()) {
  try {
    registerPlugin(createPackagePlugin(pkg));
  } catch (error) {
    console.error('[plugins] failed to register installed package:', pkg.manifest.id, error);
  }
}
