/**
 * Builds the icon font from the SVG files in _icons/.
 *
 * npm run icons
 *
 * Each _icons/<name>.svg becomes the icon class icon-<name>. It writes:
 *
 * - assets/font/spacefinder.woff2: the font
 * - assets/css/modules/icons.css: the @font-face rule and a class for each
 *   icon, made from _icons/template.css
 * - _icons/codepoints.json: the code of each icon's glyph in the font
 *
 * An icon keeps its code in codepoints.json for good, so codes written into
 * other stylesheets (content: '\e80d') carry on working when icons are added
 * or removed. A new icon gets the first unused code from e800. When an icon's
 * SVG is deleted, its code is removed too (npm run test:icons then finds any
 * stylesheet that still uses it).
 *
 * The SVGs are drawn on a canvas 1000 units high, with the baseline 850
 * units down (as in the font): see _icons/README.md.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { SVGIcons2SVGFontStream } from 'svgicons2svgfont';
import svg2ttf from 'svg2ttf';
import { compress } from 'woff2-encoder';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ICONS = path.join(REPO, '_icons');
const CODEPOINTS = path.join(ICONS, 'codepoints.json');
const FONT = path.join(REPO, 'assets/font/spacefinder.woff2');
const CSS = path.join(REPO, 'assets/css/modules/icons.css');
const TEMPLATE = path.join(ICONS, 'template.css');

const FONT_NAME = 'spacefinder';
const FONT_HEIGHT = 1000;
const DESCENT = 150;
const FIRST_CODE = 0xe800;

const names = fs.readdirSync(ICONS).filter(f => f.endsWith('.svg')).map(f => f.slice(0, -4)).sort();
const bad = names.filter(n => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(n));
if (bad.length) {
    console.error(`Icon file names must be lower case letters, numbers and hyphens: ${bad.map(n => n + '.svg').join(', ')}`);
    process.exit(1);
}

/* keep the codes of the icons that are still here, and give new ones the first free code */
const previous = fs.existsSync(CODEPOINTS) ? JSON.parse(fs.readFileSync(CODEPOINTS, 'utf8')) : {};
const codepoints = {};
for (const name of names) {
    if (previous[name]) codepoints[name] = previous[name];
}
const used = new Set(Object.values(codepoints).map(c => parseInt(c, 16)));
let next = FIRST_CODE;
for (const name of names) {
    if (codepoints[name]) continue;
    while (used.has(next)) next++;
    codepoints[name] = next.toString(16);
    used.add(next);
    console.log(`added   icon-${name} (\\${codepoints[name]})`);
}
for (const name of Object.keys(previous)) {
    if (!codepoints[name]) console.log(`removed icon-${name} (\\${previous[name]})`);
}
const sorted = Object.entries(codepoints).sort((a, b) => parseInt(a[1], 16) - parseInt(b[1], 16));

/* SVG icons -> SVG font -> TrueType -> WOFF2 */
const svgFont = await new Promise((resolve, reject) => {
    const chunks = [];
    const stream = new SVGIcons2SVGFontStream({
        fontName: FONT_NAME,
        fontHeight: FONT_HEIGHT,
        descent: DESCENT,
        normalize: false,
        log: () => {},
    });
    stream.on('data', c => chunks.push(String(c))).on('end', () => resolve(chunks.join(''))).on('error', reject);
    for (const [name, code] of sorted) {
        const glyph = Readable.from([fs.readFileSync(path.join(ICONS, `${name}.svg`))]);
        glyph.metadata = { name, unicode: [String.fromCodePoint(parseInt(code, 16))] };
        stream.write(glyph);
    }
    stream.end();
});
/* a fixed timestamp, so the font only changes when the icons do */
const ttf = Buffer.from(svg2ttf(svgFont, { ts: 0 }).buffer);
const woff2 = Buffer.from(await compress(ttf));
const version = crypto.createHash('sha256').update(woff2).digest('hex').slice(0, 8);

/* the second content gives the icon empty alternative text, so screen readers don't read the glyph
   as part of an element's text (e.g. a heading); browsers that don't support it use the first */
const classes = sorted.map(([name, code]) => `.icon-${name}::before { content: '\\${code}'; content: '\\${code}' / ''; }`).join('\n');
const css = fs.readFileSync(TEMPLATE, 'utf8')
    .replaceAll('{{version}}', version)
    .replace('{{icons}}', classes);

fs.writeFileSync(FONT, woff2);
fs.writeFileSync(CSS, css);
fs.writeFileSync(CODEPOINTS, JSON.stringify(Object.fromEntries(sorted), null, 2) + '\n');
console.log(`${sorted.length} icons: ${path.relative(REPO, FONT)} (${woff2.length} bytes), ${path.relative(REPO, CSS)}`);
