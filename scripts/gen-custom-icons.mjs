// Generates the icons that the JetBrains pack does not contain (debugger toolbar, a few file types) in the same
// 16x16 "expui" style, in both variants:  src/assets/icons/custom/<Name>.svg  and  <Name>_dark.svg
// Usage: node scripts/gen-custom-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dest = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'assets', 'icons', 'custom');

const PAL = {
  light: { gray: '#6C707E', blue: '#3574F0', green: '#208A3C', red: '#DB3B4B', purple: '#834DF0', yellow: '#C27D04', folderFill: '#EBECF0' },
  dark: { gray: '#CED0D6', blue: '#548AF7', green: '#5FB865', red: '#F75464', purple: '#A571E6', yellow: '#F2C55C', folderFill: '#43454A' },
};
const S = (c, w = 1) => `stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
const FOLDER = 'M3 2.5A1.5 1.5 0 0 0 1.5 4v8A1.5 1.5 0 0 0 3 13.5h10a1.5 1.5 0 0 0 1.5-1.5V6A1.5 1.5 0 0 0 13 4.5H8.192L6.3 2.5H3Z';
const DOC = (p) => `<path fill="none" ${S(p.gray)} d="M3.5 14.5v-13h6l3 3v10z"/><path fill="none" ${S(p.gray)} d="M9.5 1.5v3h3"/>`;
const DOC_OPEN = (p) => `<path fill="none" ${S(p.gray)} d="M7 14.5H2.5v-13h6l3 3V7"/><path fill="none" ${S(p.gray)} d="M8.5 1.5v3h3"/>`;
const gear = (p, cx, cy) =>
  `<circle cx="${cx}" cy="${cy}" r="1.7" fill="none" ${S(p.blue)}/><path fill="none" ${S(p.blue)} d="M${cx} ${cy - 3.4}v1M${cx} ${cy + 2.4}v1M${cx - 3.4} ${cy}h1M${cx + 2.4} ${cy}h1M${cx - 2.4} ${cy - 2.4}l.7.7M${cx + 1.7} ${cy + 1.7}l.7.7M${cx - 2.4} ${cy + 2.4}l.7-.7M${cx + 1.7} ${cy - 1.7}l.7-.7"/>`;
const solution = (p, c) =>
  `<rect x="1.5" y="2.5" width="13" height="8.5" rx="1.5" fill="none" ${S(p.gray)}/><path fill="none" ${S(p.gray)} d="M1.5 5.5h13"/><path d="M11 8.2 14 11.7 11 15.2 8 11.7z" fill="${c}" ${S(c, 0.5)}/>`;
const folder = (stroke, fill) => `<path fill="${fill}" ${S(stroke)} d="${FOLDER}"/>`;

const ICONS = {
  // ---- files
  File: (p) => DOC(p),
  Markdown: (p) => `<path fill="none" ${S(p.blue, 1.4)} d="M1.5 11.5v-7l2.5 3 2.5-3v7M11.5 4.5v7M9.3 9.3l2.2 2.2 2.2-2.2"/>`,
  Yaml: (p) => `<rect x="1.5" y="2.5" width="13" height="11" rx="2" fill="none" ${S(p.red)}/><path fill="none" ${S(p.red)} d="M5.5 5.5 8 8.5l2.5-3M8 8.5v2.5"/>`,
  GitIgnore: (p) => `<circle cx="8" cy="8" r="5.5" fill="none" ${S(p.gray)}/><path ${S(p.gray)} d="M4 12 12 4"/>`,
  Config: (p) => `${DOC_OPEN(p)}${gear(p, 11.5, 11.5)}`,
  Props: (p) => `${DOC_OPEN(p)}<path fill="none" ${S(p.blue, 1.5)} d="M8.3 14.2 11.3 11.2"/><circle cx="12.2" cy="10.3" r="1.9" fill="none" ${S(p.blue)}/>`,
  Solution: (p) => solution(p, p.purple),
  SolutionX: (p) => solution(p, p.blue),
  FolderSource: (p) => folder(p.blue, p === PAL.dark ? '#2E436E' : '#EDF3FF'),
  FolderTests: (p) => folder(p.green, p === PAL.dark ? '#253627' : '#F2FCF3'),
  // ---- run / debug toolbar
  Run: (p) => `<path d="M4.5 2.8 12.8 8l-8.3 5.2z" fill="${p.green}" ${S(p.green)}/>`,
  Stop: (p) => `<rect x="3.5" y="3.5" width="9" height="9" rx="1.5" fill="${p.red}"/>`,
  Resume: (p) => `<path d="M6 3.2 13 8l-7 4.8z" fill="${p.green}" ${S(p.green)}/><path fill="none" ${S(p.green, 1.4)} d="M3 3v10"/>`,
  Pause: (p) => `<rect x="4" y="3" width="3" height="10" rx=".6" fill="${p.gray}"/><rect x="9" y="3" width="3" height="10" rx=".6" fill="${p.gray}"/>`,
  Rerun: (p) => `<path fill="none" ${S(p.green, 1.2)} d="M13 8a5 5 0 1 1-1.6-3.7"/><path fill="none" ${S(p.green, 1.2)} d="M12.8 2v3.2H9.6"/>`,
  StepOver: (p) => `<path fill="none" ${S(p.blue, 1.2)} d="M2.5 9.5C2.5 5.5 5 3.5 8 3.5s5.5 2 5.5 6M11.5 7.8l2 2 2-2" transform="translate(-.5 0)"/><circle cx="8" cy="12.6" r="1.5" fill="${p.gray}"/>`,
  StepInto: (p) => `<path fill="none" ${S(p.blue, 1.2)} d="M8 2v7M5.2 6.4 8 9.2l2.8-2.8"/><circle cx="8" cy="12.8" r="1.5" fill="${p.gray}"/>`,
  StepOut: (p) => `<path fill="none" ${S(p.blue, 1.2)} d="M8 9.5V2.5M5.2 5.3 8 2.5l2.8 2.8"/><circle cx="8" cy="12.8" r="1.5" fill="${p.gray}"/>`,
  RunToCursor: (p) => `<path d="M2 2.5 8 6.2 2 9.9z" fill="${p.green}" ${S(p.green)}/><path d="M8.6 8.6 14 11l-2.4.7 1.3 2.4-1.1.6-1.3-2.4-1.6 1.6z" fill="none" ${S(p.gray)}/>`,
  ForceStepInto: (p) => `<path fill="none" ${S(p.red, 1.2)} d="M8 2v7M5.2 6.4 8 9.2l2.8-2.8"/><circle cx="8" cy="12.8" r="1.5" fill="${p.gray}"/>`,
  Breakpoint: (p) => `<circle cx="8" cy="8" r="4.5" fill="${p.red}"/>`,
  Breakpoints: (p) => `<circle cx="6.2" cy="6.2" r="3.7" fill="${p.red}"/><circle cx="10" cy="10" r="3.7" fill="none" ${S(p.red)}/>`,
  MuteBreakpoints: (p) => `<circle cx="8" cy="8" r="4.5" fill="none" ${S(p.red)}/><path ${S(p.gray, 1.2)} d="M2.5 13.5 13.5 2.5"/>`,
  Detach: (p) => `<path fill="none" ${S(p.gray, 1.2)} d="M1.5 8h4M10.5 8h4M6 5.2v5.6M10 5.2v5.6"/><path fill="none" ${S(p.red, 1.2)} d="M4 3.5 12 12.5"/>`,
  Threads: (p) => `<path fill="none" ${S(p.gray)} d="M3 3.5h10M3 8h10M3 12.5h10"/><circle cx="5.5" cy="3.5" r="1.2" fill="${p.blue}"/><circle cx="9.5" cy="8" r="1.2" fill="${p.blue}"/><circle cx="6.5" cy="12.5" r="1.2" fill="${p.blue}"/>`,
};

fs.mkdirSync(dest, { recursive: true });
let n = 0;
for (const [name, draw] of Object.entries(ICONS)) {
  for (const variant of ['light', 'dark']) {
    const svg = `<svg width="16" height="16" viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg">${draw(PAL[variant])}</svg>\n`;
    fs.writeFileSync(path.join(dest, `${name}${variant === 'dark' ? '_dark' : ''}.svg`), svg);
    n++;
  }
}
console.log(`generated ${n} custom icon files`);
