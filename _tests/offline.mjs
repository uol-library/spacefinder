/**
 * Browser test for using the app offline (the service worker)
 *
 * Builds the theme's example site with serviceWorker: true and opens it in
 * headless Chrome. Checks that the service worker waits for the visitor to
 * accept performance cookies, then installs and saves the app's files. Then
 * stops the web server, cuts Chrome's connection, and checks that the app
 * still opens and works from the saved files. Last, back online, checks
 * that withdrawing consent removes the worker and its saved files.
 *
 *     npm run test:offline
 *
 * Needs Ruby/Bundler (for Jekyll), Google Chrome and Node 22+ (for WebSocket).
 */
import http from 'http';
import fs from 'fs';
import path from 'path';
import { spawn, execFileSync } from 'child_process';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ROOT = path.join(REPO, '_tests', 'build-offline');
const PORT = 4110, CDP_PORT = 9334;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* the example site, with the service worker switched on */
function build() {
    const src = path.join(ROOT, 'src');
    fs.mkdirSync(ROOT, { recursive: true });
    execFileSync('rsync', ['-a', '--delete', '--exclude=.git', '--exclude=_site', '--exclude=node_modules', '--exclude=vendor', '--exclude=_tests', '--exclude=.jekyll-cache', REPO + '/', src + '/'], { stdio: 'inherit' });
    fs.appendFileSync(path.join(src, '_data', 'config.yml'), '\nserviceWorker: true\n');
    console.log('Building');
    execFileSync('bundle', ['exec', 'jekyll', 'build', '-q', '-s', src, '-d', path.join(ROOT, 'site')], { cwd: REPO, stdio: 'inherit' });
}

/* a web server for the built site, which can be stopped to take the site offline */
function serve(dir) {
    const server = http.createServer((req, resp) => {
        let f = path.join(dir, decodeURIComponent(new URL(req.url, 'http://x').pathname));
        if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
        if (fs.existsSync(f)) {
            resp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
            fs.createReadStream(f).pipe(resp);
        } else {
            resp.writeHead(404, { 'Content-Type': 'text/html' });
            fs.createReadStream(path.join(dir, '404.html')).pipe(resp);
        }
    });
    return new Promise(r => server.listen(PORT, () => r(server)));
}

async function chrome() {
    fs.rmSync(path.join(ROOT, 'chrome-profile'), { recursive: true, force: true });
    const proc = spawn('google-chrome', ['--headless=new', '--remote-debugging-port=' + CDP_PORT, '--user-data-dir=' + path.join(ROOT, 'chrome-profile'), '--no-first-run', '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' });
    for (let i = 0; i < 50; i++) {
        try { await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).json(); break; } catch { await sleep(200); }
    }
    const page = (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json()).find(t => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener('open', r));
    let id = 0; const pending = {}; const errors = []; const workers = [];
    ws.addEventListener('message', m => {
        const d = JSON.parse(m.data);
        if (d.id && pending[d.id]) { pending[d.id](d); delete pending[d.id]; }
        if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception ? d.params.exceptionDetails.exception.description.split('\n')[0] : d.params.exceptionDetails.text);
    });
    const send = (method, params = {}) => new Promise(r => { const i = ++id; pending[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    const evaluate = async expr => {
        const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
        if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception ? r.result.exceptionDetails.exception.description : r.result.exceptionDetails.text);
        return r.result.result.value;
    };
    const waitFor = async (expr, timeout = 15000) => {
        const end = Date.now() + timeout;
        while (Date.now() < end) { try { if (await evaluate(expr)) return true; } catch {} await sleep(150); }
        return false;
    };
    const goto = async url => { await send('Page.navigate', { url }); await sleep(300); };
    /* cuts the connection of the page and of the service worker, which makes its own requests */
    const offline = async on => {
        const conditions = { offline: on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 };
        await send('Network.emulateNetworkConditions', conditions);
        for (const t of (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json()).filter(t => t.type === 'service_worker')) {
            const sw = new WebSocket(t.webSocketDebuggerUrl);
            await new Promise(r => sw.addEventListener('open', r));
            for (const [i, [method, params]] of [['Network.enable', {}], ['Network.emulateNetworkConditions', conditions]].entries()) {
                await new Promise(r => { sw.addEventListener('message', function h(m) { if (JSON.parse(m.data).id === i + 1) { sw.removeEventListener('message', h); r(); } }); sw.send(JSON.stringify({ id: i + 1, method, params })); });
            }
            workers.push(sw);
        }
    };
    return { proc, evaluate, waitFor, goto, offline, errors };
}

const results = [];
function check(name, ok, detail = '') { results.push({ name, ok, detail }); }

/* what the service worker has saved, as paths (site) and URLs (CDNs) */
const SAVED = `(async () => {
    const out = {};
    for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        out[name] = (await cache.keys()).map(r => r.url.replace(location.origin, ''));
    }
    return out;
})()`;

const base = `http://127.0.0.1:${PORT}/`;
const ready = 'document.querySelectorAll(".list-place").length === 6 && document.querySelector(".leaflet-container") !== null';

build();
let server = await serve(path.join(ROOT, 'site'));
const b = await chrome();
try {
    /* online: no worker until the visitor accepts performance cookies */
    const noWorker = `(async () => (await navigator.serviceWorker.getRegistrations()).length === 0 && !(await caches.keys()).some(n => n.startsWith('spacefinder-')))()`;
    await b.goto(base);
    check('online: the app loads', await b.waitFor(ready));
    await sleep(2000);
    check('no service worker before the visitor chooses', await b.evaluate(noWorker));
    await b.evaluate(`document.querySelector('#cc-main [data-role="necessary"]').click()`);
    await sleep(2000);
    check('no service worker when performance cookies are rejected', await b.evaluate(noWorker));

    /* accepting them (as from the preferences): the worker installs, takes over the page, and saves what it loaded */
    await b.evaluate(`import('vanilla-cookieconsent').then(cc => cc.acceptCategory('all'))`);
    check('the service worker controls the page once they are accepted', await b.waitFor('navigator.serviceWorker.controller !== null'));
    const savedAll = `(async () => { const s = await (${SAVED}); const all = Object.values(s).flat(); return ['/', '/assets/js/main.js', '/assets/js/modules/map.mjs', '/assets/css/main.css'].every(u => all.includes(u)) && all.some(u => u.includes('leaflet@')) && all.some(u => u.startsWith('/examples/cafes/')); })()`;
    check('it saves the page, CSS, scripts, libraries and data', await b.waitFor(savedAll));
    const saved = await b.evaluate(SAVED);
    for (const [name, urls] of Object.entries(saved)) console.log(`\n${name} (${urls.length}):\n  ` + urls.join('\n  '));
    check('it leaves map tiles alone', !Object.values(saved).flat().some(u => /tile|arcgisonline/.test(u)));

    /* offline: no web server, and no connection */
    server.closeAllConnections(); await new Promise(r => server.close(r));
    await b.offline(true);
    const unreachable = await b.evaluate(`fetch('https://unpkg.com/leaflet@2.0.0-beta.5/package.json').then(() => false, () => true)`);
    check('offline: a file that was never saved fails (the connection is really cut)', unreachable);

    await b.goto(base);
    check('offline: the app opens and shows the places', await b.waitFor(ready));
    await b.evaluate(`document.querySelectorAll('.list-place .place-title')[2].click()`);
    check('offline: a place can be selected', await b.waitFor(`document.querySelector('.list-place.active') !== null && location.hash.startsWith('#/cafes/')`));

    const slug = await b.evaluate(`document.querySelectorAll('.list-place .place-title')[4].dataset.slug`);
    await b.goto(base + 'cafes/' + slug);
    check('offline: a URL with a route in its path opens that place', await b.waitFor(`document.querySelector('.list-place.active .place-title')?.dataset.slug === ${JSON.stringify(slug)}`), await b.evaluate('location.href'));

    await b.goto(base + '?embed');
    check('offline: ?embed opens from the saved page', await b.waitFor(ready));

    /* back online: withdrawing consent removes the worker and its saved files */
    await b.offline(false);
    server = await serve(path.join(ROOT, 'site'));
    await b.goto(base);
    check('online again: the app loads', await b.waitFor(ready));
    await b.evaluate(`import('vanilla-cookieconsent').then(cc => cc.acceptCategory([]))`);
    check('withdrawing consent removes the worker and its saved files', await b.waitFor(noWorker));
    /* the removed worker still handles this page's requests, but mustn't save them again */
    await b.evaluate(`spacefinderAPI.switchDataSource('trees')`);
    await b.waitFor(`document.querySelectorAll('.list-place').length > 0 && location.hash.startsWith('#/trees')`);
    await sleep(1000);
    check('the removed worker saves nothing more for a page that was open', await b.evaluate(noWorker), JSON.stringify(await b.evaluate(SAVED)));
    await b.goto(base);
    await b.waitFor(ready);
    check('after a reload, no worker controls the page', await b.evaluate('navigator.serviceWorker.controller === null'));

    check('no JavaScript errors', b.errors.length === 0, b.errors.join('; '));
} finally {
    b.proc.kill();
    if (server.listening) server.close();
}

console.log('');
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok || !r.detail ? '' : '\n      ' + r.detail}`);
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
