// Replace translation-only math tokens with the exact LaTeX captured by dump-page.mjs.
import fs from 'node:fs';

for (const id of process.argv.slice(2)) {
  const slug = id.replaceAll('/', '--');
  const mathPath = `.work/${slug}-math.json`;
  const pagePath = `content/pages/${slug}.md`;
  const math = JSON.parse(fs.readFileSync(mathPath, 'utf8'));
  let markdown = fs.readFileSync(pagePath, 'utf8');

  for (const { token, display, tex } of math) {
    const occurrences = markdown.split(token).length - 1;
    if (occurrences !== 1)
      throw new Error(`${id}: expected one ${token}, found ${occurrences}`);
    // function replacer: a string replacement would turn `$$` into a single `$` and silently make display formulas inline
    const out = display ? `$$${tex}$$` : `$${tex}$`;
    markdown = markdown.replace(token, () => out);
  }

  if (/⟪M\d+D?⟫/u.test(markdown))
    throw new Error(`${id}: unresolved math token remains`);
  fs.writeFileSync(pagePath, markdown);
  console.log(`${id}: substituted ${math.length} exact formulas`);
}
