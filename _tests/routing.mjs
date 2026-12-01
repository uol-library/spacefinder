/**
 * Routing, events and API tests
 *
 * Builds the site three times with Jekyll (routing: "hash", "history" and
 * "none"), serves each build the way GitHub Pages does (unknown paths get
 * 404.html), then drives headless Chrome over the DevTools protocol through
 * the same scenarios in the hash and history modes. The "none" build is
 * tested on its own, and embedded in an iframe on another origin (which is
 * listed under embed: origins) to test the postMessage API.
 *
 * Needs Ruby/Bundler (for Jekyll), Google Chrome and Node 22+ (for WebSocket).
 * Run from the repository root:
 *
 *   npm run test:routing
 *   npm run test:routing -- --no-build    (reuse the last builds)
 *
 * Builds go in _tests/build/, which git ignores. The tests use the example
 * datasets in examples/ (6 published cafés and 5 trees).
 */
import http from 'http';
import fs from 'fs';
import path from 'path';
import { spawn, execFileSync } from 'child_process';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ROOT = path.join(REPO, '_tests', 'build');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };

function serve(dir, port) {
    return new Promise(res => http.createServer((req, resp) => {
        let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
        let f = path.join(dir, p);
        if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
        if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
        if (fs.existsSync(f)) {
            resp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
            fs.createReadStream(f).pipe(resp);
        } else {
            resp.writeHead(404, { 'Content-Type': 'text/html' });
            fs.createReadStream(path.join(dir, '404.html')).pipe(resp);
        }
    }).listen(port, res));
}


/* the origins of the page embedding the "none" build: one allowed in its config, one not */
const EMBED_PORT = 4104, OTHER_PORT = 4105;

/* builds the three versions from a copy of the repo, with a route alias (tree: trees) added, a dataset with no folder (unbuilt), no trees/filters.json, and routing set for each */
function build() {
    fs.mkdirSync(ROOT, { recursive: true });
    const src = path.join(ROOT, 'src');
    execFileSync('rsync', ['-a', '--delete', '--exclude=.git', '--exclude=_site', '--exclude=node_modules', '--exclude=vendor', '--exclude=_tests', '--exclude=.jekyll-cache', REPO + '/', src + '/'], { stdio: 'inherit' });
    const config = path.join(src, '_data', 'config.yml');
    /* a third dataset with no folder, as if excluded from the build, which the app should leave out */
    const original = fs.readFileSync(config, 'utf8').replace(/^datasources:\n/m, 'datasources:\n  - key: "unbuilt"\n    label: "Not in the build"\n    icon: "icon-views"\n') + '\nrouteAliases:\n  tree: trees\n';
    /* the trees dataset is built without filters.json, to test a dataset without filters */
    fs.rmSync(path.join(src, 'examples', 'trees', 'filters.json'));
    for (const out of ['hash', 'history', 'none']) {
        console.log('Building ' + out + ' version');
        const embed = out === 'none' ? `\nembed:\n  origins:\n    - "http://127.0.0.1:${EMBED_PORT}"\n` : '';
        fs.writeFileSync(config, original.replace(/^routing:.*$/m, 'routing: "' + out + '"') + embed);
        execFileSync('bundle', ['exec', 'jekyll', 'build', '-q', '-s', src, '-d', path.join(ROOT, out)], { cwd: REPO, stdio: 'inherit' });
    }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* the app's public events (see embed.mjs) */
const EVENTS = [...fs.readFileSync(path.join(REPO, 'assets/js/modules/embed.mjs'), 'utf8').match(/export const EVENTS = \[([^\]]*)\]/)[1].matchAll(/'(\w+)'/g)].map(m => m[1]);

async function chrome() {
    /* a fresh profile, so nothing cached in localStorage by an earlier run is used */
    fs.rmSync(path.join(ROOT, 'chrome-profile'), { recursive: true, force: true });
    const proc = spawn('google-chrome', ['--headless=new', '--remote-debugging-port=9333', '--user-data-dir=' + path.join(ROOT, 'chrome-profile'), '--no-first-run', '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
    for (let i = 0; i < 50; i++) {
        try { await (await fetch('http://127.0.0.1:9333/json/version')).json(); break; } catch { await sleep(200); }
    }
    const targets = await (await fetch('http://127.0.0.1:9333/json')).json();
    const page = targets.find(t => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener('open', r));
    let id = 0; const pending = {}; const errors = [];
    ws.addEventListener('message', m => {
        const d = JSON.parse(m.data);
        if (d.id && pending[d.id]) { pending[d.id](d); delete pending[d.id]; }
        if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception ? d.params.exceptionDetails.exception.description.split('\n')[0] : d.params.exceptionDetails.text);
        if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push('console.error: ' + d.params.args.map(a => a.value || a.description).join(' '));
    });
    const send = (method, params = {}) => new Promise(r => { const i = ++id; pending[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
    await send('Runtime.enable'); await send('Page.enable');
    const evaluate = async expr => {
        const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
        if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception.description);
        return r.result.result.value;
    };
    const waitFor = async (expr, timeout = 15000) => {
        const end = Date.now() + timeout;
        while (Date.now() < end) { try { if (await evaluate(expr)) return true; } catch {} await sleep(150); }
        return false;
    };
    const goto = async url => { await send('Page.navigate', { url }); await sleep(300); };
    return { proc, evaluate, waitFor, goto, errors };
}

const results = [];
function check(mode, name, ok, detail = '') { results.push({ mode, name, ok, detail }); }

const STATE = `(() => ({
    url: location.pathname + location.search + location.hash,
    places: document.querySelectorAll('.list-place').length,
    active: (document.querySelector('.list-place.active .place-title') || {}).dataset?.slug || null,
    infoVisible: [...document.querySelectorAll('.additionalInfo')].filter(e => !e.hidden).map(e => e.id),
    about: document.getElementById('about-page').getAttribute('aria-hidden'),
    alert: (document.getElementById('sfalertdialog') || {}).getAttribute?.('aria-hidden'),
}))()`;

async function run(mode, port) {
    const base = `http://127.0.0.1:${port}/`;
    const r = (route) => mode === 'history' ? base + route : base + (route ? '#/' + route : '');
    const urlOf = (route) => new URL(r(route)).pathname + new URL(r(route)).hash;
    const b = await chrome();
    const ready = n => b.waitFor(`document.querySelectorAll('.list-place').length === ${n} && document.querySelector('.leaflet-container') !== null`);
    const st = () => b.evaluate(STATE);
    try {
        await b.goto(base);
        check(mode, 'home page loads cafés', await ready(6), JSON.stringify(await st()));
        const sources = await b.evaluate(`spacefinderAPI.getDataSources ? spacefinderAPI.getDataSources().map(d => d.key).join() : [...document.querySelectorAll('#datasources [data-datasource]')].map(e => e.dataset.datasource).join()`);
        check(mode, 'a dataset whose folder is not in the build is left out', sources === 'cafes,trees', sources);

        // select a place from the list
        const first = await b.evaluate(`document.querySelector('.list-place .place-title').dataset.slug`);
        await b.evaluate(`document.querySelector('.list-place .place-title').click()`);
        await b.waitFor(`document.querySelector('.list-place.active') !== null`);
        let s = await st();
        check(mode, 'clicking a place sets URL and shows details', s.url === urlOf('cafes/' + first) && s.infoVisible.length === 1, JSON.stringify(s));

        // select another, then back twice
        const second = await b.evaluate(`document.querySelectorAll('.list-place .place-title')[3].dataset.slug`);
        await b.evaluate(`document.querySelectorAll('.list-place .place-title')[3].click()`);
        await sleep(600);
        s = await st();
        check(mode, 'clicking another place selects it', s.active === second && s.url === urlOf('cafes/' + second) && s.infoVisible.length === 1, JSON.stringify(s));
        await b.evaluate(`history.back()`); await sleep(600);
        s = await st();
        check(mode, 'back selects previous place', s.active === first && s.url === urlOf('cafes/' + first) && s.infoVisible.length === 1, JSON.stringify(s));
        await b.evaluate(`history.back()`); await sleep(600);
        s = await st();
        check(mode, 'back again deselects (home URL)', s.active === null && s.url === urlOf('') && s.infoVisible.length === 0, JSON.stringify(s));
        await b.evaluate(`history.forward()`); await sleep(600);
        s = await st();
        check(mode, 'forward reselects', s.active === first, JSON.stringify(s));

        // collapse by clicking the title again
        await b.evaluate(`document.querySelector('.list-place.active .place-title')?.click()`); await sleep(300);
        s = await st();
        check(mode, 'clicking an open place closes it and resets URL', s.active === null && s.url === urlOf('') && s.infoVisible.length === 0, JSON.stringify(s));

        // search ignores hidden details
        await b.evaluate(`(() => { const i = document.getElementById('search-input'); i.value = 'Monday'; i.dispatchEvent(new Event('input', {bubbles: true})); document.getElementById('search-submit').click(); })()`);
        await sleep(400);
        const shown = await b.evaluate(`document.querySelectorAll('.list-place:not(.hidden)').length`);
        check(mode, 'search does not match hidden details ("Monday" is only in one visible description)', shown === 1, 'shown ' + shown);
        await b.evaluate(`document.getElementById('search-reset').click()`); await sleep(300);

        // facilities filter
        await b.evaluate(`document.getElementById('facilities_wifi').click()`); await sleep(400);
        const wifi = await b.evaluate(`document.querySelectorAll('.list-place:not(.hidden)').length`);
        check(mode, 'facilities filter works (Wi-Fi)', wifi === 4, 'shown ' + wifi);
        await b.evaluate(`document.getElementById('facilities_wifi').click()`); await sleep(300);

        // the filters overlay: the Filters button opens it, its button shows the number of matching places and closes it
        await b.evaluate(`document.getElementById('filter-toggle').click()`); await sleep(200);
        let fo = await b.evaluate(`({ open: !document.getElementById('filter-panel').hidden, expanded: document.getElementById('filter-toggle').getAttribute('aria-expanded'), apply: document.getElementById('filter-apply').textContent, focus: document.activeElement.id })`);
        check(mode, 'Filters button opens the filters overlay', fo.open && fo.expanded === 'true' && fo.apply === 'Show 6 places' && fo.focus === 'filter-apply', JSON.stringify(fo));
        await b.evaluate(`document.getElementById('facilities_wifi').click()`); await sleep(400);
        fo = await b.evaluate(`({ apply: document.getElementById('filter-apply').textContent, count: document.querySelector('#filter-toggle .filter-count').textContent })`);
        check(mode, 'filters overlay counts matching places and active filters', fo.apply === 'Show 4 places' && fo.count === ' (1)', JSON.stringify(fo));
        await b.evaluate(`document.getElementById('filter-apply').click()`); await sleep(200);
        fo = await b.evaluate(`({ open: !document.getElementById('filter-panel').hidden, expanded: document.getElementById('filter-toggle').getAttribute('aria-expanded'), focus: document.activeElement.id, shown: document.querySelectorAll('.list-place:not(.hidden)').length })`);
        check(mode, 'Show places button closes the overlay and keeps the filter', !fo.open && fo.expanded === 'false' && fo.focus === 'filter-toggle' && fo.shown === 4, JSON.stringify(fo));
        await b.evaluate(`document.getElementById('search-reset').click()`); await sleep(300);

        // the panel toggle closes and opens the panel, and pans the map by half the panel's width
        const width = await b.evaluate(`document.getElementById('sfpanel').offsetWidth`);
        /* the map's centre in pixels, from the same copy of config.mjs as the page uses */
        const centre = () => b.evaluate(`import(document.querySelector('script[src$="main.js"]').src.replace('main.js', 'modules/config.mjs')).then(m => Math.round(m.spacefinder.map.project(m.spacefinder.map.getCenter()).x))`);
        const before = await centre();
        await b.evaluate(`document.querySelector('.panel-toggle').click()`); await sleep(600);
        let p = await b.evaluate(`({ open: !document.getElementById('sfpanel').hidden, expanded: document.querySelector('.panel-toggle').getAttribute('aria-expanded') })`);
        const closed = await centre();
        check(mode, 'panel toggle closes the panel and pans the map', !p.open && p.expanded === 'false' && Math.abs((closed - before) - width / 2) <= 1, JSON.stringify({ ...p, width, pan: closed - before }));
        await b.evaluate(`document.querySelector('.panel-toggle').click()`); await sleep(600);
        p = await b.evaluate(`({ open: !document.getElementById('sfpanel').hidden, expanded: document.querySelector('.panel-toggle').getAttribute('aria-expanded') })`);
        check(mode, 'panel toggle opens the panel and pans back', p.open && p.expanded === 'true' && Math.abs((await centre()) - before) <= 1, JSON.stringify(p));

        // "open now" filter, matched by the cafés module's matchFilter, with the clock set to a fixed local time
        const openAt = async (time, expected) => {
            await b.evaluate(`(() => {
                const RealDate = window.RealDate || (window.RealDate = Date);
                window.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : ['${time}'])); } static now() { return new RealDate('${time}').getTime(); } };
            })()`);
            await b.evaluate(`document.getElementById('open_now').click()`); await sleep(400);
            const n = await b.evaluate(`document.querySelectorAll('.list-place:not(.hidden)').length`);
            await b.evaluate(`document.getElementById('open_now').click()`); await sleep(300);
            await b.evaluate(`window.Date = window.RealDate`);
            check(mode, `module filter works (open at ${time})`, n === expected, 'shown ' + n);
        };
        await openAt('2026-11-02T16:00:00', 4);
        await openAt('2026-11-07T15:00:00', 3);

        // events: record the app's events from here on
        await b.evaluate(`(() => { window.sfEvents = []; ${JSON.stringify(EVENTS)}.forEach(n => document.addEventListener(n, e => window.sfEvents.push({ name: n, detail: e.detail }))); })()`);
        const events = async () => { const e = await b.evaluate(`window.sfEvents`); await b.evaluate(`window.sfEvents = []`); return e; };
        const evNames = list => list.map(e => e.name).join(',');
        await b.evaluate(`document.querySelector('.list-place .place-title[data-slug="courtyard-coffee"]').click()`); await sleep(600);
        let ev = await events();
        let sel = ev.filter(e => e.name === 'sfplaceselect');
        check(mode, 'clicking a place sends sfplaceselect once, and sfroutechange', sel.length === 1 && sel[0].detail.slug === 'courtyard-coffee' && sel[0].detail.source === 'list' && sel[0].detail.dataSource === 'cafes' && ev.some(e => e.name === 'sfroutechange' && e.detail.route === 'cafes/courtyard-coffee'), evNames(ev));
        await b.evaluate(`document.querySelector('.list-place.active .place-title').click()`); await sleep(600);
        ev = await events();
        check(mode, 'closing it sends sfplacedeselect once', ev.filter(e => e.name === 'sfplacedeselect').length === 1 && ev.find(e => e.name === 'sfplacedeselect').detail.slug === 'courtyard-coffee', evNames(ev));

        // the API
        const api = await b.evaluate(`spacefinderAPI.ready.then(api => ({ ds: api.getDataSource(), sources: api.getDataSources().map(d => d.key + (d.current ? '*' : '')).join(','), places: api.getPlaces().length, filters: api.getFilters().map(f => f.key).join(',') }))`);
        check(mode, 'API: ready, datasets, places and filters', api.ds === 'cafes' && api.sources === 'cafes*,trees' && api.places === 6 && api.filters.includes('facilities'), JSON.stringify(api));
        let res = await b.evaluate(`spacefinderAPI.selectPlace('courtyard-coffee')`); await sleep(800);
        s = await st();
        ev = await events();
        let popup = await b.evaluate(`document.querySelector('.leaflet-popup h3')?.textContent || null`);
        check(mode, 'API: selectPlace selects it and opens its popup', res === true && s.active === 'courtyard-coffee' && s.url === urlOf('cafes/courtyard-coffee') && popup === 'Courtyard Coffee' && ev.filter(e => e.name === 'sfplaceselect').length === 1 && ev.find(e => e.name === 'sfplaceselect').detail.source === 'api', JSON.stringify({ res, s, popup, ev: evNames(ev) }));
        await b.evaluate(`spacefinderAPI.deselectPlace()`); await sleep(500);
        s = await st();
        popup = await b.evaluate(`document.querySelector('.leaflet-popup') !== null`);
        check(mode, 'API: deselectPlace closes it', s.active === null && s.url === urlOf('') && !popup && await b.evaluate(`spacefinderAPI.getSelectedPlace() === null`), JSON.stringify(s));
        res = await b.evaluate(`spacefinderAPI.selectPlace('no-such-place')`);
        check(mode, 'API: selectPlace returns false for an unknown place', res === false, String(res));
        await events();
        res = await b.evaluate(`spacefinderAPI.setFilters({ facilities: ['wifi'] })`); await sleep(300);
        ev = await events();
        let fc = ev.find(e => e.name === 'sffilterchange');
        const count = await b.evaluate(`document.querySelector('#filter-toggle .filter-count').textContent`);
        check(mode, 'API: setFilters filters the list and sends sffilterchange', res.shown === 4 && res.total === 6 && fc && fc.detail.shown === 4 && fc.detail.filters.facilities[0] === 'wifi' && count === ' (1)', JSON.stringify({ res, fc, count }));
        res = await b.evaluate(`spacefinderAPI.setSearch('Monday')`); await sleep(300);
        check(mode, 'API: setSearch keeps the filters', res.search[0] === 'Monday' && res.filters.facilities && res.shown <= 1, JSON.stringify(res));
        res = await b.evaluate(`spacefinderAPI.clearFilters()`); await sleep(300);
        check(mode, 'API: clearFilters shows all places', res.shown === 6 && Object.keys(res.filters).length === 0 && res.search.length === 0 && await b.evaluate(`document.getElementById('search-input').value === ''`), JSON.stringify(res));
        await b.evaluate(`spacefinderAPI.closePanel()`); await sleep(500);
        res = await b.evaluate(`spacefinderAPI.isPanelOpen()`);
        await b.evaluate(`spacefinderAPI.openPanel()`); await sleep(500);
        check(mode, 'API: closePanel and openPanel', res === false && await b.evaluate(`spacefinderAPI.isPanelOpen()`), String(res));
        await events();
        res = await b.evaluate(`spacefinderAPI.switchDataSource('trees')`);
        await ready(5); await sleep(300);
        ev = await events();
        s = await st();
        check(mode, 'API: switchDataSource loads the other dataset', res === true && s.url === urlOf('trees') && await b.evaluate(`spacefinderAPI.getDataSource()`) === 'trees' && evNames(ev).includes('sfdatasourceunload,sfdatasourcechange') && ev.some(e => e.name === 'sfdatasourceready' && e.detail.dataSource === 'trees' && e.detail.count === 5), evNames(ev));
        await b.evaluate(`spacefinderAPI.goTo('cafes/courtyard-coffee')`);
        await ready(6); await b.waitFor(`document.querySelector('.list-place.active') !== null`);
        s = await st();
        check(mode, 'API: goTo a place in another dataset', s.active === 'courtyard-coffee' && s.url === urlOf('cafes/courtyard-coffee') && await b.evaluate(`spacefinderAPI.getRoute()`) === 'cafes/courtyard-coffee', JSON.stringify(s));
        // a popup from the old dataset opening after a switch (as at the end of a zoom that started before it) mustn't select a place in the new one
        const config = `import(document.querySelector('script[src$="main.js"]').src.replace('main.js', 'modules/config.mjs'))`;
        await b.evaluate(`${config}.then(m => { const p = m.spacefinder.data.cafes.places.find(p => p.slug === 'green-bean-kiosk'); window.oldPopup = p.popup.setLatLng([p.lat, p.lng]); return true; })`);
        await b.evaluate(`spacefinderAPI.switchDataSource('trees')`);
        await ready(5); await sleep(300);
        await b.evaluate(`${config}.then(m => { window.oldPopup.openOn(m.spacefinder.map); return true; })`); await sleep(500);
        res = await b.evaluate(`({ selected: spacefinderAPI.getSelectedPlace(), route: spacefinderAPI.getRoute(), popup: document.querySelector('.leaflet-popup') !== null })`);
        check(mode, 'a popup from the old dataset does not select a place after switching', res.selected === null && res.route === 'trees' && !res.popup, JSON.stringify(res));
        await b.evaluate(`spacefinderAPI.goTo('')`); await sleep(500);

        // information page
        await b.evaluate(`document.querySelector('.modal-trigger[data-dialoghash="about"]').click()`); await sleep(400);
        s = await st();
        check(mode, 'about page opens with page/about URL', s.about !== 'true' && s.url === urlOf('page/about'), JSON.stringify(s));
        await b.evaluate(`history.back()`); await sleep(500);
        s = await st();
        check(mode, 'back closes about page', s.about === 'true' && s.url === urlOf(''), JSON.stringify(s));
        await b.evaluate(`document.querySelector('.modal-trigger[data-dialoghash="about"]').click()`); await sleep(300);
        await b.evaluate(`document.querySelector('#about-page .dialog-close').click()`); await sleep(400);
        s = await st();
        check(mode, 'closing about page restores URL', s.about === 'true' && s.url === urlOf(''), JSON.stringify(s));

        // direct visits
        await b.goto(r('cafes/courtyard-coffee'));
        await ready(6); await b.waitFor(`document.querySelector('.list-place.active') !== null`);
        s = await st();
        check(mode, 'direct visit to cafes/courtyard-coffee', s.active === 'courtyard-coffee' && s.url === urlOf('cafes/courtyard-coffee') && s.infoVisible.length === 1, JSON.stringify(s));

        await b.goto(r('trees/copper-beech'));
        await ready(5); await b.waitFor(`document.querySelector('.list-place.active') !== null`);
        s = await st();
        check(mode, 'direct visit to trees/copper-beech', s.active === 'copper-beech' && s.places === 5, JSON.stringify(s));

        await b.goto(r('trees'));
        check(mode, 'direct visit to trees', await ready(5), JSON.stringify(await st()));
        const names = await b.evaluate(`({
            skip: document.querySelector('#skip a').textContent,
            map: document.querySelector('#map h2').textContent,
            toggle: document.querySelector('.panel-toggle').getAttribute('aria-label'),
            search: (document.querySelector('label[for="search-input"]') || {}).textContent,
            spaces: [...document.querySelectorAll('#top-bar, #skip, #filters h2, #list h2, #map h2, #filter-options-form label.visuallyhidden, #filter-options-form button')].some(e => /spaces/i.test(e.textContent))
        })`);
        check(mode, 'trees uses its dataset name in the interface', names.skip === 'Skip to list of trees' && names.map === 'Map of trees' && names.toggle === 'Hide the list of trees' && names.search === 'Search trees' && !names.spaces, JSON.stringify(names));

        // trees has no filters.json: the panel has just the search box, and search works
        const nofilters = await b.evaluate(`({ fieldsets: document.querySelectorAll('#filter-options-form fieldset').length, panel: document.querySelectorAll('#filter-options-form .panel-content').length, label: document.getElementById('filter-options-form').getAttribute('aria-label'), toggle: document.getElementById('filter-toggle').hidden, markers: document.querySelectorAll('.leaflet-marker-icon').length })`);
        check(mode, 'dataset without filters.json shows just the search box', nofilters.fieldsets === 0 && nofilters.panel === 0 && nofilters.label === 'Search trees' && nofilters.toggle && nofilters.markers > 0, JSON.stringify(nofilters));
        await b.evaluate(`(() => { const i = document.getElementById('search-input'); i.value = 'oak'; i.dispatchEvent(new Event('input')); document.getElementById('search-submit').click(); })()`); await sleep(400);
        const oaks = await b.evaluate(`document.querySelectorAll('.list-place:not(.hidden)').length`);
        check(mode, 'search works without filters', oaks === 2, 'shown ' + oaks);
        await b.evaluate(`document.getElementById('search-reset').click()`); await sleep(300);

        await b.goto(r('page/about'));
        await ready(6); await sleep(500);
        s = await st();
        check(mode, 'direct visit to page/about', s.about !== 'true', JSON.stringify(s));

        await b.goto(r('cafes/no-such-place'));
        await ready(6); await sleep(800);
        s = await st();
        check(mode, 'unknown place shows alert and goes home', s.alert !== 'true' && s.url === urlOf(''), JSON.stringify(s));

        // back across datasets reloads into the other dataset
        await b.goto(r('trees/english-oak'));
        await ready(5); await b.waitFor(`document.querySelector('.list-place.active') !== null`);
        await b.goto(r('cafes/courtyard-coffee'));
        await ready(6); await sleep(500);
        await b.evaluate(`history.back()`); await sleep(500);
        await ready(5); await b.waitFor(`document.querySelector('.list-place.active') !== null`);
        s = await st();
        check(mode, 'back to another dataset loads it', s.places === 5 && s.active === 'english-oak', JSON.stringify(s));

        // the dataset switcher changes dataset without reloading the page (window.noReload survives)
        await b.goto(base);
        await ready(6);
        await b.evaluate(`window.noReload = true`);
        await b.evaluate(`document.querySelector('#datasources a[data-datasource="trees"]').click()`);
        await ready(5); await sleep(300);
        s = await st();
        const sw = await b.evaluate(`({
            noReload: window.noReload === true,
            current: document.querySelector('#datasources a[aria-current="page"]').dataset.datasource,
            forms: document.querySelectorAll('#filter-options-form').length,
            search: document.querySelector('label[for="search-input"]').textContent,
            summary: document.getElementById('searchResultsSummary').textContent,
            markers: document.querySelectorAll('.leaflet-marker-icon').length
        })`);
        check(mode, 'switcher changes to trees without a reload', sw.noReload && s.places === 5 && s.url === urlOf('trees') && sw.current === 'trees' && sw.forms === 1 && sw.search === 'Search trees' && sw.summary === 'Showing 5 of 5 places' && sw.markers > 0, JSON.stringify({ ...s, ...sw }));

        // select a tree, then switch back to cafés and select a café
        await b.evaluate(`document.querySelector('.list-place .place-title[data-slug="english-oak"]').click()`);
        await b.waitFor(`document.querySelector('.list-place.active') !== null`); await sleep(300);
        await b.evaluate(`document.querySelector('#datasources a[data-datasource="cafes"]').click()`);
        await ready(6); await sleep(300);
        s = await st();
        check(mode, 'switcher changes back to cafés', s.places === 6 && s.active === null && s.url === urlOf(''), JSON.stringify(s));
        await b.evaluate(`document.querySelector('.list-place .place-title[data-slug="courtyard-coffee"]').click()`);
        await b.waitFor(`document.querySelector('.list-place.active') !== null`); await sleep(300);

        // back goes to cafés, then to the tree in the other dataset, without a reload
        await b.evaluate(`history.back()`); await sleep(600);
        s = await st();
        check(mode, 'back deselects the café', s.places === 6 && s.active === null && s.url === urlOf(''), JSON.stringify(s));
        await b.evaluate(`history.back()`);
        await ready(5); await b.waitFor(`document.querySelector('.list-place.active') !== null`); await sleep(300);
        s = await st();
        check(mode, 'back switches to trees and selects the tree', s.places === 5 && s.active === 'english-oak' && s.url === urlOf('trees/english-oak') && await b.evaluate(`window.noReload === true`), JSON.stringify(s));
        await b.evaluate(`history.forward()`);
        await ready(6); await sleep(600);
        s = await st();
        check(mode, 'forward switches to cafés', s.places === 6 && s.active === null && s.url === urlOf('') && await b.evaluate(`window.noReload === true`), JSON.stringify(s));

        // filters still work once after switching (listeners aren't added twice)
        await b.evaluate(`document.getElementById('facilities_wifi').click()`); await sleep(400);
        const wifi2 = await b.evaluate(`({ shown: document.querySelectorAll('.list-place:not(.hidden)').length, forms: document.querySelectorAll('#filter-options-form').length, reset: document.getElementById('search-reset').disabled })`);
        check(mode, 'filters work after switching datasets', wifi2.shown === 4 && wifi2.forms === 1 && wifi2.reset === false, JSON.stringify(wifi2));

        // hash links (from hash routing) also work with history routing
        await b.goto(base + '#/trees/english-oak');
        await ready(5); await b.waitFor(`document.querySelector('.list-place.active') !== null`);
        s = await st();
        check(mode, 'hash link #/trees/english-oak', s.active === 'english-oak' && s.url === urlOf('trees/english-oak'), JSON.stringify(s));

        // a route alias (tree: trees, added to the config by build()) is replaced
        await b.goto(base + '#/tree/copper-beech');
        await ready(5); await b.waitFor(`document.querySelector('.list-place.active') !== null`);
        s = await st();
        check(mode, 'route alias #/tree/copper-beech', s.active === 'copper-beech' && s.url === urlOf('trees/copper-beech'), JSON.stringify(s));

        // ?embed: no top bar or footer, the route in the URL is the first one, and selecting places leaves the URL alone
        const embedUrl = mode === 'history' ? base + 'trees/copper-beech?embed' : base + '?embed#/trees/copper-beech';
        await b.goto(embedUrl);
        await ready(5); await b.waitFor(`document.querySelector('.list-place.active') !== null`);
        const bars = await b.evaluate(`[ '#top-bar', '#footer-bar' ].map(id => getComputedStyle(document.querySelector(id)).display).join()`);
        s = await st();
        check(mode, '?embed hides the top bar and footer and shows the route in the URL', bars === 'none,none' && s.active === 'copper-beech', JSON.stringify({ ...s, bars }));
        // (with history routing, this test server sends 404.html, like GitHub Pages, which redirects to /?embed=&route=...)
        const embedLength = await b.evaluate(`history.length`);
        const embedLanded = s.url;
        await b.evaluate(`document.querySelectorAll('.list-place .place-title')[1].click()`); await sleep(600);
        s = await st();
        check(mode, '?embed: selecting a place leaves the URL and history alone', s.active !== 'copper-beech' && s.active !== null && s.url === embedLanded && await b.evaluate(`history.length`) === embedLength, JSON.stringify({ ...s, embedLanded }));
    } catch (e) {
        check(mode, 'test script stopped', false, e.message);
    } finally {
        const errs = [...new Set(b.errors)];
        check(mode, 'no JavaScript errors', errs.length === 0, errs.slice(0, 5).join(' | '));
        b.proc.kill();
        await sleep(500);
    }
}

/* the "none" build: the URL never changes, the first route can be given with ?route=, and the app can be used from a page on another origin */
async function runNone(port) {
    const mode = 'none';
    const base = `http://127.0.0.1:${port}/`;
    const b = await chrome();
    const ready = n => b.waitFor(`document.querySelectorAll('.list-place').length === ${n} && document.querySelector('.leaflet-container') !== null`);
    const st = () => b.evaluate(STATE);
    try {
        await b.goto(base);
        await ready(6);
        const length = await b.evaluate(`history.length`);
        await b.evaluate(`document.querySelector('.list-place .place-title[data-slug="courtyard-coffee"]').click()`);
        await b.waitFor(`document.querySelector('.list-place.active') !== null`); await sleep(300);
        let s = await st();
        check(mode, 'selecting a place leaves the URL and history alone', s.active === 'courtyard-coffee' && s.url === '/' && await b.evaluate(`history.length`) === length && await b.evaluate(`spacefinderAPI.getRoute()`) === 'cafes/courtyard-coffee', JSON.stringify(s));
        await b.evaluate(`document.querySelector('#datasources a[data-datasource="trees"]').click()`);
        await ready(5); await sleep(300);
        s = await st();
        const href = await b.evaluate(`document.querySelector('#datasources a[data-datasource="trees"]').getAttribute('href')`);
        check(mode, 'switcher changes dataset without changing the URL', s.places === 5 && s.url === '/' && href === '/?route=trees', JSON.stringify({ ...s, href }));
        await b.goto(base + '?route=trees/copper-beech');
        await ready(5); await b.waitFor(`document.querySelector('.list-place.active') !== null`);
        s = await st();
        check(mode, '?route= gives the first route', s.active === 'copper-beech', JSON.stringify(s));
        await b.evaluate(`document.querySelector('#datasources a[data-datasource="cafes"]').click()`);
        await ready(6); await sleep(300);
        s = await st();
        check(mode, 'after ?route=, switching dataset stays switched', s.places === 6 && [ '', 'cafes' ].includes(await b.evaluate(`spacefinderAPI.getRoute()`)), JSON.stringify(s));

        // embedded in an iframe on an allowed origin
        await b.goto(`http://127.0.0.1:${EMBED_PORT}/`);
        let ok = await b.waitFor(`window.messages.some(m => m.type === 'event' && m.name === 'sfready')`, 20000);
        check(mode, 'embedded: the parent page receives sfready', ok, JSON.stringify(await b.evaluate(`window.messages.map(m => m.name || m.type)`)));
        let r = await b.evaluate(`call('ready')`);
        let r2 = await b.evaluate(`call('selectPlace', ['courtyard-coffee'])`);
        await sleep(600);
        let got = await b.evaluate(`window.messages.filter(m => m.name === 'sfplaceselect').map(m => m.detail.slug + ':' + m.detail.source)`);
        check(mode, 'embedded: calling selectPlace selects it and sends sfplaceselect', r.result === true && r2.result === true && got.join() === 'courtyard-coffee:api', JSON.stringify({ r, r2, got }));
        r = await b.evaluate(`call('setFilters', [{ facilities: ['wifi'] }])`);
        check(mode, 'embedded: setFilters returns the filter state', r.result && r.result.shown === 4, JSON.stringify(r));
        r = await b.evaluate(`call('noSuchMethod')`);
        check(mode, 'embedded: an unknown method returns an error', r.error && /noSuchMethod/.test(r.error), JSON.stringify(r));

        // on an origin that isn't allowed, nothing is sent or answered
        await b.goto(`http://127.0.0.1:${OTHER_PORT}/`);
        await sleep(4000);
        r = await b.evaluate(`Promise.race([call('ready'), new Promise(res => setTimeout(() => res('no answer'), 1500))])`);
        const n = await b.evaluate(`window.messages.length`);
        check(mode, 'embedded on another origin: no events or answers', r === 'no answer' && n === 0, JSON.stringify({ r, n }));
    } catch (e) {
        check(mode, 'test script stopped', false, e.message);
    } finally {
        const errs = [...new Set(b.errors)];
        check(mode, 'no JavaScript errors', errs.length === 0, errs.slice(0, 5).join(' | '));
        b.proc.kill();
        await sleep(500);
    }
}

/* a page which embeds the "none" build in an iframe, and calls its API with postMessage */
function serveParent(appPort, port) {
    const html = `<!doctype html><meta charset="utf-8"><title>Embed test</title>
<iframe src="http://127.0.0.1:${appPort}/" style="width:1200px;height:800px" allow="fullscreen"></iframe>
<script>
window.messages = [];
const waiting = {};
let id = 0;
window.addEventListener('message', e => {
    if (!e.data || e.data.app !== 'spacefinder') return;
    if (e.data.type === 'result' && waiting[e.data.id]) { waiting[e.data.id](e.data); delete waiting[e.data.id]; }
    else window.messages.push(e.data);
});
window.call = (method, args = []) => new Promise(res => {
    const i = ++id; waiting[i] = res;
    document.querySelector('iframe').contentWindow.postMessage({ app: 'spacefinder', type: 'call', id: i, method, args }, 'http://127.0.0.1:${appPort}');
});
</script>`;
    return new Promise(res => http.createServer((req, resp) => { resp.writeHead(200, { 'Content-Type': 'text/html' }); resp.end(html); }).listen(port, res));
}

if (!process.argv.includes('--no-build')) build();
await serve(path.join(ROOT, 'hash'), 4101);
await serve(path.join(ROOT, 'history'), 4102);
await run('hash', 4101);
await run('history', 4102);
await serve(path.join(ROOT, 'none'), 4103);
await serveParent(4103, EMBED_PORT);
await serveParent(4103, OTHER_PORT);
await runNone(4103);
for (const x of results) console.log((x.ok ? 'PASS ' : 'FAIL ') + x.mode.padEnd(8) + x.name + (x.ok ? '' : '\n        ' + x.detail));
process.exit(results.every(x => x.ok) ? 0 : 1);
