/**
 * Checks that every icon font code used in the CSS (content: '\e80d') is a
 * glyph in the font. Regenerating the font with Fontello can renumber the
 * glyphs: icons.css is regenerated with it, but codes written into other
 * stylesheets aren't, and a missing glyph just shows nothing.
 *
 * node _tests/icons.mjs   (npm run test:icons)
 */
import fs from 'node:fs';
import path from 'node:path';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const font = fs.readFileSync(path.join(REPO, 'assets/font/spacefinder.svg'), 'utf8');
const glyphs = new Map([...font.matchAll(/<glyph glyph-name="([^"]*)" unicode="&#x([0-9a-f]+);"/gi)].map(m => [m[2].toLowerCase(), m[1]]));

function cssFiles(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
        e.isDirectory() ? cssFiles(path.join(dir, e.name)) : e.name.endsWith('.css') ? [path.join(dir, e.name)] : []);
}

let problems = 0, checked = 0;
for (const file of cssFiles(path.join(REPO, 'assets/css'))) {
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        /* private use area codes (e000-f8ff), where icon fonts put their glyphs */
        for (const m of line.matchAll(/content:\s*["']\\([0-9a-f]{4})["']/gi)) {
            const code = m[1].toLowerCase();
            if (parseInt(code, 16) < 0xe000 || parseInt(code, 16) > 0xf8ff) continue;
            checked++;
            if (!glyphs.has(code)) {
                problems++;
                console.log(`FAIL ${path.relative(REPO, file)}:${i + 1} uses \\${code}, which isn't in the font`);
            }
        }
    });
}
console.log(problems ? `${problems} of ${checked} icon codes aren't in the font (see icons.css for the current codes)` : `PASS all ${checked} icon codes are in the font (${glyphs.size} glyphs)`);
process.exit(problems ? 1 : 0);
