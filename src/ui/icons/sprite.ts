/**
 * Original, hand-authored 16×16 flat icons (not derived from any third-party asset).
 * One inline <svg> sprite with <symbol>s is mounted once (SpriteSheet); icons are referenced via <use>.
 */
const C = {
  green: '#5FAD65', blue: '#548AF7', purple: '#A571E6', orange: '#E08855', yellow: '#E1A33D',
  red: '#F75464', teal: '#3FB8AF', gray: '#8A8F98', tan: '#C99A62',
};

const doc = (color: string): string =>
  `<path d="M3.5 1.5h5.8l3.2 3.2v9.8h-9z" fill="none" stroke="${color}" stroke-linejoin="round"/><path d="M9.3 1.5v3.2h3.2" fill="none" stroke="${color}" stroke-linejoin="round"/>`;

const badge = (text: string, color: string, extra = ''): string =>
  `<rect x=".75" y="2.75" width="14.5" height="10.5" rx="2.5" fill="none" stroke="${color}" stroke-width="1.2"/>` +
  `<text x="8" y="10.5" text-anchor="middle" font-size="6.4" font-weight="700" font-family="Inter,Arial,sans-serif" fill="${color}">${text}</text>${extra}`;

const letter = (shape: string, text: string, color: string): string =>
  `${shape}<text x="8" y="11.1" text-anchor="middle" font-size="8" font-weight="700" font-family="Inter,Arial,sans-serif" fill="${color}">${text}</text>`;

const circle = (color: string): string =>
  `<circle cx="8" cy="8" r="6.2" fill="${color}" fill-opacity=".18" stroke="${color}" stroke-width="1.1"/>`;
const rrect = (color: string): string =>
  `<rect x="1.9" y="1.9" width="12.2" height="12.2" rx="3" fill="${color}" fill-opacity=".18" stroke="${color}" stroke-width="1.1"/>`;

const gear = (color: string): string =>
  `<circle cx="8" cy="8" r="4" fill="none" stroke="${color}" stroke-width="1.2"/><circle cx="8" cy="8" r="1.5" fill="none" stroke="${color}"/>` +
  `<path d="M8 1.6v2M8 12.4v2M1.6 8h2M12.4 8h2M3.5 3.5l1.4 1.4M11.1 11.1l1.4 1.4M3.5 12.5l1.4-1.4M11.1 4.9l1.4-1.4" stroke="${color}" stroke-width="1.2" stroke-linecap="round"/>`;

const braces = (color: string): string =>
  `<path d="M6 2.5c-1.5 0-1.5 1-1.5 2.5v1.2c0 .8-.5 1.3-1.3 1.8.8.5 1.3 1 1.3 1.8V11c0 1.5 0 2.5 1.5 2.5M10 2.5c1.5 0 1.5 1 1.5 2.5v1.2c0 .8.5 1.3 1.3 1.8-.8.5-1.3 1-1.3 1.8V11c0 1.5 0 2.5-1.5 2.5" fill="none" stroke="${color}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>`;

const tags = (color: string): string =>
  `<path d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5M9 3 7 13" fill="none" stroke="${color}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>`;

const dot = (color: string): string => `<circle cx="12.6" cy="12.4" r="2.6" fill="${color}" stroke="#2B2D30" stroke-width=".8"/>`;

const solution = (color: string): string =>
  `<rect x="1.5" y="2.5" width="13" height="9" rx="1.5" fill="none" stroke="${C.gray}"/><path d="M1.5 5.5h13" stroke="${C.gray}"/>` +
  `<path d="M10 9.4 12.6 12.4 10 15.4 7.4 12.4z" fill="${color}" stroke="#2B2D30" stroke-width=".7"/>`;

const folder = (color: string, open: boolean): string =>
  open
    ? `<path d="M1.5 12.5v-8a1 1 0 0 1 1-1h3.2l1.5 1.5h5.3a1 1 0 0 1 1 1V7" fill="none" stroke="${color}" stroke-linejoin="round"/><path d="M1.5 12.5 3.3 7.4a1 1 0 0 1 .95-.65H14.2a.8.8 0 0 1 .76 1.05L13.4 12.1a1 1 0 0 1-.95.65H2.5a1 1 0 0 1-1-.25z" fill="none" stroke="${color}" stroke-linejoin="round"/>`
    : `<path d="M1.5 4.5a1 1 0 0 1 1-1h3.2l1.5 1.5h6.3a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z" fill="none" stroke="${color}" stroke-linejoin="round"/>`;

export const SYMBOLS = {
  // files
  file: doc(C.gray),
  text: `${doc(C.gray)}<path d="M5.5 7.5h5M5.5 9.5h5M5.5 11.5h3" stroke="${C.gray}" stroke-linecap="round"/>`,
  resx: `${doc(C.gray)}<circle cx="8" cy="9.2" r="3" fill="none" stroke="${C.teal}" stroke-width="1.1"/><path d="M5 9.2h6M8 6.2c-1.4 1.8-1.4 4.2 0 6M8 6.2c1.4 1.8 1.4 4.2 0 6" fill="none" stroke="${C.teal}" stroke-width="1"/>`,
  cs: badge('C#', C.green),
  csproj: badge('C#', C.green, dot(C.purple)),
  fsproj: badge('F#', C.blue, dot(C.purple)),
  vbproj: badge('VB', C.blue, dot(C.purple)),
  sln: solution(C.purple),
  slnx: solution(C.blue),
  props: `${doc(C.gray)}<circle cx="8" cy="9" r="2" fill="none" stroke="${C.blue}" stroke-width="1.2"/>`,
  targets: `${doc(C.gray)}<path d="M8 6.8 10 9 8 11.2 6 9z" fill="none" stroke="${C.orange}" stroke-width="1.2"/>`,
  json: braces(C.purple),
  xml: tags(C.orange),
  xaml: tags(C.teal),
  razor: badge('@', C.purple),
  cshtml: badge('@', C.blue),
  md: `<text x="8" y="11.6" text-anchor="middle" font-size="8.5" font-weight="800" font-family="Inter,Arial,sans-serif" fill="${C.blue}">M↓</text>`,
  yml: badge('Y', C.red),
  config: gear(C.gray),
  editorconfig: gear(C.blue),
  gitignore: `<circle cx="8" cy="8" r="5.8" fill="none" stroke="${C.gray}" stroke-width="1.2"/><path d="M3.9 12.1 12.1 3.9" stroke="${C.gray}" stroke-width="1.2"/>`,
  web: `<circle cx="8" cy="8" r="6" fill="none" stroke="${C.blue}" stroke-width="1.1"/><ellipse cx="8" cy="8" rx="2.6" ry="6" fill="none" stroke="${C.blue}"/><path d="M2 8h12" stroke="${C.blue}"/>`,
  // folders & projects
  folder: folder(C.tan, false),
  'folder-open': folder(C.tan, true),
  'folder-src': folder(C.blue, false),
  'folder-test': folder(C.green, false),
  'project-cs': badge('C#', C.green),
  'project-web': `<circle cx="8" cy="8" r="6" fill="none" stroke="${C.green}" stroke-width="1.1"/><ellipse cx="8" cy="8" rx="2.6" ry="6" fill="none" stroke="${C.green}"/><path d="M2 8h12" stroke="${C.green}"/>`,
  // code symbols
  namespace: `<rect x="1.8" y="1.8" width="12.4" height="12.4" rx="2.5" fill="none" stroke="${C.purple}" stroke-dasharray="2.2 1.6"/><text x="8" y="10.6" text-anchor="middle" font-size="7" font-weight="700" font-family="Inter,Arial,sans-serif" fill="${C.purple}">{}</text>`,
  class: letter(circle(C.blue), 'C', C.blue),
  interface: letter(circle(C.green), 'I', C.green),
  struct: letter(rrect(C.purple), 'S', C.purple),
  enum: letter(rrect(C.orange), 'E', C.orange),
  record: letter(circle(C.teal), 'R', C.teal),
  method: `<path d="M8 1.8 13.5 4.9v6.2L8 14.2 2.5 11.1V4.9z" fill="${C.purple}" fill-opacity=".2" stroke="${C.purple}" stroke-linejoin="round"/><path d="M2.5 4.9 8 8l5.5-3.1M8 8v6.2" fill="none" stroke="${C.purple}"/>`,
  property: letter(rrect(C.teal), 'P', C.teal),
  field: letter(rrect(C.blue), 'F', C.blue),
  event: `<path d="M9.3 1.5 3.6 9h3.7l-.7 5.5L12.4 7H8.7z" fill="${C.yellow}" fill-opacity=".25" stroke="${C.yellow}" stroke-linejoin="round"/>`,
  constant: letter(circle(C.gray), 'π', C.gray),
  keyword: letter(rrect(C.gray), 'k', C.gray),
} as const;

export type SymbolId = keyof typeof SYMBOLS;

export const SPRITE_SVG: string = (Object.keys(SYMBOLS) as SymbolId[])
  .map((id) => `<symbol id="ki-${id}" viewBox="0 0 16 16">${SYMBOLS[id]}</symbol>`)
  .join('');
