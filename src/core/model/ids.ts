import { nanoid } from 'nanoid';
import type { ID } from './types';

export const ID_LENGTH = 12;

/** 12 chars of the URL-safe nanoid alphabet: ~71 bits, collision-safe without coordination. */
export function newId(): ID {
  return nanoid(ID_LENGTH);
}
