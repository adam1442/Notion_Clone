import { useSetting } from '@/features/settings/api';

export const HIDDEN_TEXT = '"•••" (hidden)';

/** Heap values can hold passwords and personal data: quoted text is hidden unless the user opted in. Numbers stay. */
export function hideText<T extends string | null | undefined>(value: T): T | string {
  return typeof value === 'string' && /["'“]/.test(value) ? HIDDEN_TEXT : value;
}

export const useShowStrings = (): boolean => useSetting<boolean>('profiler.memory.showStringValues') === true;
