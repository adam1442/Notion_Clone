import { maker, type OptDef } from './catalogTypes';

const m = maker('general');

/** Core EditorConfig properties (editorconfig.org) – honoured by the editor itself and by Roslyn for formatting. */
export const GENERAL_OPTIONS: OptDef[] = [
  m.en('indent_style', 'Indentation', 'Indent style', 'Use spaces or tab characters for indentation.', ['space', 'tab'], {
    pv: { space: 'if (ok)\n····Run();', tab: 'if (ok)\n→   Run();' },
  }),
  m.int('indent_size', 'Indentation', 'Indent size', 'Columns per indentation level. “tab” uses tab_width.', ['tab'], {
    pv: { '2': 'if (ok)\n··Run();', '4': 'if (ok)\n····Run();', '8': 'if (ok)\n········Run();' },
  }),
  m.int('tab_width', 'Indentation', 'Tab width', 'Columns a tab character occupies (defaults to indent_size).'),
  m.en('end_of_line', 'Line endings & encoding', 'End of line', 'Line ending written on save: lf (Unix), crlf (Windows) or cr.', ['lf', 'crlf', 'cr'], {
    pv: { lf: 'line one\\n\nline two\\n', crlf: 'line one\\r\\n\nline two\\r\\n', cr: 'line one\\r\nline two\\r' },
  }),
  m.en('charset', 'Line endings & encoding', 'Charset', 'File encoding. Persian text needs a Unicode charset (utf-8 recommended).', ['utf-8', 'utf-8-bom', 'utf-16le', 'utf-16be', 'latin1'], {
    pv: { 'utf-8': 'bytes: 41 42 43   (no BOM)', 'utf-8-bom': 'bytes: EF BB BF 41 42 43   (BOM)', latin1: 'Persian letters cannot be stored' },
  }),
  m.bool('trim_trailing_whitespace', 'Whitespace', 'Trim trailing whitespace', 'Remove spaces/tabs at the end of lines on save.', {
    pv: { true: 'var a = 1;', false: 'var a = 1;···' },
  }),
  m.bool('insert_final_newline', 'Whitespace', 'Insert final newline', 'Make sure the file ends with a line break.', {
    pv: { true: '}\n⏎  (ends with newline)', false: '}  (no newline at end of file)' },
  }),
];
