#!/usr/bin/env node
/**
 * ساخت src/content/lessons/lessonNN.code.ts از فایل‌های واقعی و کامپایل‌شده‌ی course-code/lesson-NN.
 *   node scripts/embed.mjs 12 src/PaintApp.Core/Foo.cs tests/Bar.cs ...
 * خروجی یک شیء { [path]: CodeFile } است که lessonNN.ts با کمک تابع f() در گام‌ها می‌گذارد؛
 * پس کدی که در درس نشان داده می‌شود دقیقاً همان کدی است که کامپایل و تست شده (و scripts/course.mjs دوباره همان را استخراج می‌کند).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve, extname } from "node:path";

const root = resolve(import.meta.dirname, "..");
const [n, ...paths] = process.argv.slice(2);
const nn = String(n).padStart(2, "0");
const langOf = (p) => ({ ".cs": "csharp", ".xaml": "xaml", ".csproj": "xml", ".sh": "bash" })[extname(p)] ?? "text";
const entries = paths.map((p) => {
  const code = readFileSync(join(root, "course-code", `lesson-${nn}`, p), "utf8");
  return `  ${JSON.stringify(p)}: { path: ${JSON.stringify(p)}, lang: ${JSON.stringify(langOf(p))}, code: ${JSON.stringify("\n" + code)} },`;
});
const out = `// تولیدشده با scripts/embed.mjs از course-code/lesson-${nn} — دستی ویرایش نکنید.\nimport type { CodeFile } from "../types";\n\nexport const code: Record<string, CodeFile> = {\n${entries.join("\n")}\n};\n`;
writeFileSync(join(root, "src/content/lessons", `lesson${nn}.code.ts`), out);
console.log(`lesson${nn}.code.ts: ${paths.length} files`);
