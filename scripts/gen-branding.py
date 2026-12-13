"""Generates /branding wordmarks as OUTLINED paths (no live text) from the bundled Vazirmatn and Inter fonts.
Run: python3 scripts/gen-branding.py   (needs: pip install uharfbuzz fonttools brotli)"""
import io, pathlib
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONTS = ROOT / 'node_modules/@fontsource-variable'
OUT = ROOT / 'branding'
OUT.mkdir(exist_ok=True)

def load(path):
    f = TTFont(str(path)); buf = io.BytesIO(); f.flavor = None; f.save(buf)
    return hb.Font(hb.Face(hb.Blob(buf.getvalue())))

def outline(font, text, direction, script, lang, wght, size):
    font.set_variations({'wght': wght})
    upem = font.face.upem; k = size / upem
    buf = hb.Buffer(); buf.add_str(text); buf.direction = direction; buf.script = script; buf.language = lang
    hb.shape(font, buf, {'kern': True, 'liga': True})
    x = 0; d = []
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        pen = SVGPathPen(None, ntos=lambda v: f'{v:.2f}'.rstrip('0').rstrip('.'))
        font.draw_glyph_with_pen(info.codepoint, TransformPen(pen, (k, 0, 0, -k, x + pos.x_offset * k, pos.y_offset * -k)))
        d.append(pen.getCommands()); x += pos.x_advance * k
    return ' '.join(d), x

MARK = ('<path d="M20 6H18A10 10 0 0 0 8 16V48A10 10 0 0 0 18 58H20Z" fill="{spine}"/>'
        '<path fill-rule="evenodd" fill="{page}" d="M25 6H42A14 14 0 0 1 56 20V44A14 14 0 0 1 42 58H25ZM33 24h16a2 2 0 0 1 0 4H33a2 2 0 0 1 0-4ZM33 34h10a2 2 0 0 1 0 4H33a2 2 0 0 1 0-4Z"/>')
GRAD = '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6e6ee0"/><stop offset="1" stop-color="#4b4bc2"/></linearGradient></defs>'
VARIANTS = {  # name: (spine, page, text, defs)
    '': ('#3b3ba8', 'url(#g)', '#1f1d1a', GRAD),
    '-mono': ('#1f1d1a', '#1f1d1a', '#1f1d1a', ''),
    '-reversed': ('#ffffff', '#ffffff', '#ffffff', ''),
}

def svg(w, h, body, defs=''):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{defs}{body}</svg>\n'

for suffix, (spine, page, text, defs) in VARIANTS.items():
    mark = MARK.format(spine=spine, page=page)
    (OUT / f'logo-mark{suffix}.svg').write_text(svg(64, 64, mark, defs))

inter = load(FONTS / 'inter/files/inter-latin-wght-normal.woff2')
vazir = load(FONTS / 'vazirmatn/files/vazirmatn-arabic-wght-normal.woff2')
for lang, font, word, direction, script, language, size in [
    ('en', inter, 'Daftar', 'ltr', 'Latn', 'en', 40),
    ('fa', vazir, 'دفتر', 'rtl', 'Arab', 'fa', 46),
]:
    path, width = outline(font, word, direction, script, language, 700, size)
    pad = 14; mark_w = 44; total = round(mark_w + pad + width) + 2
    for suffix, (spine, page, text, defs) in VARIANTS.items():
        mark = MARK.format(spine=spine, page=page)
        if direction == 'ltr':   # mark first, then word
            body = f'<g transform="translate(0 6) scale({mark_w/64})">{mark}</g><path transform="translate({mark_w+pad} 40)" fill="{text}" d="{path}"/>'
        else:                     # RTL: mark sits at the inline-start (right) side, spine outward
            body = (f'<g transform="translate({total-mark_w} 6) scale({mark_w/64}) translate(64 0) scale(-1 1)">{mark}</g>'
                    f'<path transform="translate(0 40)" fill="{text}" d="{path}"/>')
        (OUT / f'logo-wordmark-{lang}{suffix}.svg').write_text(svg(total, 56, body, defs))

ICON_BODY = lambda mark_scale, tx: (
    f'<g transform="translate({tx} {tx}) scale({mark_scale})">{MARK.format(spine="#ffffff", page="#ffffff")}</g>')
master = f'''<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs>
<linearGradient id="base" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7a7aea"/><stop offset=".55" stop-color="#5b5bd6"/><stop offset="1" stop-color="#2f2f94"/></linearGradient>
<linearGradient id="plate" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".30"/><stop offset="1" stop-color="#fff" stop-opacity=".06"/></linearGradient>
<linearGradient id="rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".4" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient>
<radialGradient id="spec" cx=".3" cy="0" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<linearGradient id="inner" x1="0" y1="0" x2="0" y2="1"><stop offset=".7" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient>
<filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#14143c" flood-opacity=".38"/></filter>
</defs>
<rect x="0" y="0" width="1024" height="1024" rx="228" fill="url(#base)"/>
<rect width="1024" height="1024" rx="228" fill="url(#inner)"/>
<rect width="1024" height="1024" rx="228" fill="url(#spec)"/>
<rect x="150" y="150" width="724" height="724" rx="170" fill="url(#plate)" stroke="url(#rim)" stroke-width="6"/>
<g filter="url(#sh)">{ICON_BODY(8.6, 236)}</g>
<rect x="3" y="3" width="1018" height="1018" rx="225" fill="none" stroke="url(#rim)" stroke-width="6"/>
</svg>
'''
(OUT / 'app-icon.svg').write_text(master)
small = f'''<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
<rect width="64" height="64" rx="14" fill="#4b4bc2"/>
<g transform="translate(6 6) scale(.8125)">{MARK.format(spine="#ffffff", page="#ffffff")}</g></svg>
'''
(OUT / 'app-icon-small.svg').write_text(small)
(OUT / 'tray-icon.svg').write_text(svg(16, 16, f'<g transform="scale(.25)">{MARK.format(spine="#000", page="#000")}</g>'))
print('branding written:', sorted(p.name for p in OUT.iterdir()))
