import persianFixture from './persianFixture';
import { encodeText } from '@/features/editor/io/encoding';
import { join } from '@/platform/path';
import type { FileSystemService } from '@/platform/types';
import { SAMPLE_ROOT } from './constants';

/** Extra demo files for the editor agent: Persian fixture, Windows-1256 + UTF-16 files, .editorconfig, Razor. */
export async function seedEditorFixtures(fs: FileSystemService): Promise<void> {
  const text = new TextEncoder();
  const put = async (rel: string, data: Uint8Array, overwrite = false): Promise<void> => {
    const path = join(SAMPLE_ROOT, rel);
    if (!overwrite && (await fs.stat(path))) return;
    await fs.mkdir(path.slice(0, path.lastIndexOf('/')), true);
    await fs.writeBytes(path, data);
  };
  await put('src/Fixtures/Persian.cs', text.encode(persianFixture), true);
  const legacy = 'using System;\r\n// \u0633\u0644\u0627\u0645 \u062f\u0646\u06cc\u0627 \u2014 saved as Windows-1256 with CRLF\r\nclass Legacy1256\r\n{\r\n    string s = "\u0645\u062a\u0646 \u0642\u062f\u06cc\u0645\u06cc \u0628\u0627 \u06a9\u062f\u06af\u0630\u0627\u0631\u06cc \u0648\u06cc\u0646\u062f\u0648\u0632\u06f1\u06f2\u06f5\u06f6";\r\n}\r\n';
  await put('src/Fixtures/Legacy1256.cs', encodeText(legacy, 'windows-1256', false).bytes, true);
  await put('src/Fixtures/Utf16Bom.txt', encodeText('UTF-16 LE with BOM\r\n\u0633\u0644\u0627\u0645\r\n', 'utf-16le', true).bytes, true);
  await put(
    '.editorconfig',
    text.encode(
      'root = true\n\n[*]\ncharset = utf-8\nindent_style = space\nindent_size = 4\ninsert_final_newline = true\ntrim_trailing_whitespace = true\n\n[*.{csproj,props,targets,json,yml}]\nindent_size = 2\n\n[src/Legacy/**]\nindent_style = tab\ntab_width = 4\n\n[*.cs]\ncsharp_style_namespace_declarations = file_scoped:suggestion\n',
    ),
  );
  await put(
    'src/App/Views/Index.cshtml',
    text.encode(
      '@model SampleApp.Models.PersonVm\n@{\n    ViewData["Title"] = "\u0635\u0641\u062d\u0647 \u0627\u0635\u0644\u06cc";\n}\n@* Razor comment *@\n<h1 class="title">@Model.Name</h1>\n<ul>\n@foreach (var item in Model.Items)\n{\n    <li>@item.Title (@(item.Price * 2))</li>\n}\n</ul>\n@code {\n    private int count = 0;\n    void Click() => count++;\n}\n',
    ),
  );
}
