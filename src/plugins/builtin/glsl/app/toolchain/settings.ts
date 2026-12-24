// Settings of the external toolchain (Settings ▸ Editor ▸ Languages ▸ GLSL).
import type { SettingDefinition } from '@/features/settings/types';
import { CATEGORY } from '../../editor/settings';
import { TOOL_IDS } from '../../toolchain/types';
import { toolPathKey } from './env';

const define = (key: string, type: SettingDefinition['type'], def: unknown, title: string, group: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({
  key,
  type,
  default: def,
  title,
  group,
  category: CATEGORY,
  scope: 'workspace',
  ...extra,
});

export function toolSettingDefinitions(): SettingDefinition[] {
  return [
    define('glsl.validator.mode', 'enum', 'onSave', 'External validation (glslang)', 'External validator', {
      enum: ['off', 'onSave', 'onType'],
      enumLabels: { off: 'Off', onSave: 'On open and save', onType: 'While typing (800 ms)' },
      description: 'Needs glslang (or glslc for Vulkan) and a trusted workspace.',
    }),
    define('glsl.validator.defines', 'string[]', [], 'Preprocessor defines', 'External validator', { description: 'NAME or NAME=value, passed as -D.' }),
    define('glsl.validator.spirvVal', 'boolean', true, 'Run spirv-val on generated SPIR-V', 'External validator'),
    define('glsl.tools.timeoutSeconds', 'number', 20, 'Tool timeout', 'Shader tools', { min: 5, max: 120, step: 5, unit: 's' }),
    define('glsl.spirv.output', 'enum', 'beside', 'SPIR-V output folder', 'Shader tools', { enum: ['beside', 'bin'], enumLabels: { beside: 'Next to the shader', bin: 'bin/ next to the shader' } }),
    // Application scope only: a workspace must never be able to choose which executable runs.
    ...TOOL_IDS.map((id) => define(toolPathKey(id), 'string', '', `Path to ${id}`, 'Tool paths', { scope: 'app', description: 'Empty = installed tools, then %VULKAN_SDK%, then PATH.' })),
  ];
}
