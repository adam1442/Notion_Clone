import { create } from 'zustand';

export interface ShaderStatus {
  target: string;
  errors: number;
  warnings: number;
}

/** One entry per analysed GLSL document, keyed by model URI. */
export const useShaderStatus = create<{ byUri: Record<string, ShaderStatus> }>(() => ({ byUri: {} }));

export function setShaderStatus(uri: string, value: ShaderStatus | null): void {
  useShaderStatus.setState((s) => {
    const byUri = { ...s.byUri };
    if (value) byUri[uri] = value;
    else delete byUri[uri];
    return { byUri };
  });
}
