import type { Language } from '@/core/model/types';
import { en, type MessageKey } from './en';
import { fa } from './fa';

export type { MessageKey } from './en';
export type MessageParams = Readonly<Record<string, string | number>>;

const catalogues: Record<Language, Record<MessageKey, string>> = { en, fa };

export const DIRECTION: Record<Language, 'rtl' | 'ltr'> = { fa: 'rtl', en: 'ltr' };

/** Pure translate function: usable from stores and non-React code as well as from useT(). */
export function translate(language: Language, key: MessageKey, params?: MessageParams): string {
  const template = catalogues[language][key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

export type Translator = (key: MessageKey, params?: MessageParams) => string;

export function createTranslator(language: Language): Translator {
  return (key, params) => translate(language, key, params);
}
