// Shared types of the optional Khronos toolchain. Everything in this folder gets its services injected, so it runs
// in tests against a fake process service and file system.
import type { FileSystemService, ProcessService } from '@/platform/types';

export const TOOL_IDS = ['glslang', 'glslc', 'spirv-val', 'spirv-dis', 'spirv-as', 'spirv-opt', 'spirv-cross'] as const;
export type ToolId = (typeof TOOL_IDS)[number];

/** Executable names (without extension), preferred first. */
export const TOOL_EXECUTABLES: Record<ToolId, readonly string[]> = {
  glslang: ['glslang', 'glslangValidator'],
  glslc: ['glslc'],
  'spirv-val': ['spirv-val'],
  'spirv-dis': ['spirv-dis'],
  'spirv-as': ['spirv-as'],
  'spirv-opt': ['spirv-opt'],
  'spirv-cross': ['spirv-cross'],
};

export type ToolSource = 'setting' | 'provisioned' | 'vulkan-sdk' | 'path';

export interface ToolInfo {
  id: ToolId;
  path: string;
  source: ToolSource;
  version: string | null;
}

export interface ToolStatus {
  id: ToolId;
  info: ToolInfo | null;
  /** Why the tool cannot be used (bad setting path, failed verification, restricted workspace…). */
  problem: string | null;
}

export type ToolMap = Partial<Record<ToolId, ToolInfo>>;

export interface ToolServices {
  process: ProcessService;
  fs: FileSystemService;
}
