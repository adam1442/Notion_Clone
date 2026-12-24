import type { GlslController } from '../editor/controller';

/** The controller of the active plugin instance (null while Monaco is not loaded or the plugin is off). */
let current: GlslController | null = null;

export const activeController = (): GlslController | null => current;
export const setActiveController = (value: GlslController | null): void => {
  current = value;
};
