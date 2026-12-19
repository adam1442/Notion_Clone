import type { ProjectKind } from '../types';

export interface TemplateFile {
  /** File name pattern; `$FILE$` = the name typed by the user (without extension). */
  name: string;
  /** Key of a text template under `templates/text/` (may contain `{framework}`). */
  text: string;
  /** The file that is opened after creation (and receives the caret at `$END$`). */
  main?: boolean;
  /** Only created when this template option is checked. */
  if?: string;
}

export interface TemplateOption {
  id: string;
  label: string;
  default: boolean;
}

export interface TemplateDef {
  id: string;
  title: string;
  category: 'C#' | 'ASP.NET Core' | 'WPF / WinForms' | 'Config' | 'General';
  /** FileIcon sprite id. */
  icon: string;
  fileNameDefault: string;
  extension: string;
  /** type → name must become a C# identifier; file → any file name; folder → directory. */
  nameKind: 'type' | 'file' | 'folder';
  files: TemplateFile[];
  /** applicableWhen: shown first when the owning project's kind matches (absent = always). */
  when?: { kinds?: ProjectKind[]; requiresProject?: boolean };
  usings?: string[];
  options?: TemplateOption[];
  /** The name is fixed (appsettings.Development.json …): the input starts selected but is rarely edited. */
  fixedName?: boolean;
  /** The user types the complete file name including its extension ("File" template without a fixed extension). */
  anyExtension?: boolean;
  /** Created in this sub-folder of the project directory (launchSettings.json → Properties). */
  subdir?: string;
  description?: string;
}
