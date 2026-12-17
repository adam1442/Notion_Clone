import data from './xamlSnippets.json';

export interface XamlSnippet {
  prefix: string;
  name: string;
  description: string;
  /** `root` snippets create a whole document (Window, Page, …); `element` snippets go inside an element. */
  kind: 'root' | 'element';
  body: string[];
}

export const XAML_SNIPPETS = data as XamlSnippet[];
