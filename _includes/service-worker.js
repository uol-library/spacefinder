/**
 * Spacefinder service worker
 *
 * A service worker is a script the browser keeps running in the background
 * for a site, separately from its pages. Once it is installed, every request
 * a page of the site makes (for the page itself, its CSS, scripts, fonts and
 * data) goes through the worker's "fetch" event first, and the worker
 * decides where the response comes from: the network, or its own cache
 * (Cache Storage, which is like the browser's HTTP cache, but under the
 * site's control). That is what lets the app open without a connection.
 *
 * This file is an include, so that sites using the theme with remote_theme
 * get it: a service worker only controls pages in the folder it is served
 * from (its "scope"), so it has to be at the root of the site as /sw.js,
 * where a theme can't put files. The site's sw.js just includes this file
 * (see the theme's own sw.js), and serviceWorker: true in _data/config.yml
 * makes the app register it (see offline.mjs).
 *
 * How it caches:
 * - The site's own files (the page, CSS, JavaScript, icons, data): network
 *   first. Online, they always come from the network, as if there were no
 *   service worker, and a copy is kept. Offline, the copy is used. So a new
 *   deployment is seen straight away, and the files used together always
 *   come from the same build.
 * - Files from the CDNs (Leaflet and the other libraries): cache first.
 *   Their URLs have exact versions in them (leaflet@2.0.0-beta.6), so the
 *   file at a URL never changes, and a copy never needs checking.
 * - Anything else (map tiles, Google Analytics) isn't touched: it goes to
 *   the network as usual, and isn't available offline. Map tiles would take
 *   a lot of space, and the tile servers' usage policies don't allow
 *   downloading them in bulk.
 *
 * The worker is only registered if the visitor accepts performance cookies
 * (see offline.mjs). If they withdraw their consent, the page removes the
 * worker and deletes its caches, but a removed worker still handles requests
 * from pages that were already open until they are closed. So the worker
 * only ever adds to caches that exist: it creates them when it is installed,
 * and once they have been deleted, it doesn't bring them back.
 *
 * To see it at work: in Chrome's developer tools, Application > Service
 * workers shows the worker, and Application > Cache storage shows what it
 * has saved. Ticking "Offline" in the Network tab cuts the connection.
 */

/* the site's root, e.g. "/" or "/spacefinder/": the worker controls everything under it */
const BASE = '{{ site.baseurl }}/';

/* change the version when this file starts caching differently, and the
   "activate" event below deletes the caches with the old names */
const SITE_CACHE = 'spacefinder-site-v1';
const CDN_CACHE = 'spacefinder-cdn-v1';

/* the CDNs the app's libraries come from (see head.html and the import map in foot.html) */
const CDN_HOSTS = [ 'unpkg.com', 'cdn.jsdelivr.net' ];

/**
 * 1. install: the browser has downloaded this file for the first time, or
 * found that it has changed. Create the caches, and save the app's page
 * straight away, so that it can be opened offline even if nothing else is
 * saved yet.
 *
 * skipWaiting() makes a new version of the worker take over from the old
 * one at once. Otherwise it would wait until every tab with the site open
 * had been closed.
 */
self.addEventListener( 'install', event => {
    event.waitUntil(
        caches.open( CDN_CACHE )
            .then( () => caches.open( SITE_CACHE ) )
            .then( cache => cache.add( BASE ) )
            .then( () => self.skipWaiting() )
    );
});

/**
 * 2. activate: this version of the worker has taken over. Delete caches left
 * by older versions, and start handling requests from pages that are
 * already open (clients.claim()), not just pages opened from now on.
 */
self.addEventListener( 'activate', event => {
    event.waitUntil(
        caches.keys()
            .then( names => Promise.all( names
                .filter( name => name !== SITE_CACHE && name !== CDN_CACHE )
                .map( name => caches.delete( name ) )
            ))
            .then( () => self.clients.claim() )
    );
});

/**
 * 3. fetch: a page has made a request. Calling event.respondWith() means the
 * worker provides the response; returning without calling it leaves the
 * request to the browser, as if there were no worker.
 */
self.addEventListener( 'fetch', event => {
    const request = event.request;
    if ( request.method !== 'GET' ) {
        return;
    }
    const url = new URL( request.url );
    if ( url.origin === self.location.origin && url.pathname.startsWith( BASE ) ) {
        if ( request.mode === 'navigate' ) {
            /* the page itself: someone opened a URL, or clicked a link */
            event.respondWith( openPage( event, url ) );
        } else {
            event.respondWith( networkFirst( event ) );
        }
    } else if ( CDN_HOSTS.includes( url.hostname ) ) {
        event.respondWith( cacheFirst( event ) );
    }
});

/**
 * 4. message: a page has sent the worker a message. When the worker is first
 * installed, the page that installed it has already loaded its files without
 * going through the worker, so it sends their URLs (see offline.mjs) for the
 * worker to save. After that, the worker sees every request itself.
 */
self.addEventListener( 'message', event => {
    if ( event.data && event.data.type === 'cache-urls' && Array.isArray( event.data.urls ) ) {
        event.waitUntil( saveURLs( event.data.urls ) );
    }
});

/**
 * Opens a cache, if it exists. caches.open() would create it if it didn't,
 * which the worker mustn't do once the page has deleted it (see above).
 *
 * @param {string} name
 * @return {Promise<Cache|null>}
 */
async function openCache( name ) {
    return await caches.has( name ) ? caches.open( name ) : null;
}

/**
 * Network first: fetch from the network, keep a copy of a good response,
 * and use the copy if the network can't be reached.
 *
 * @param {FetchEvent} event
 * @return {Promise<Response>}
 */
async function networkFirst( event ) {
    const cache = await openCache( SITE_CACHE );
    try {
        const response = await fetch( event.request );
        if ( response.ok && cache ) {
            /* a response can only be read once, so the cache gets a clone;
               waitUntil keeps the worker running until the copy is saved */
            event.waitUntil( cache.put( event.request, response.clone() ) );
        }
        return response;
    } catch ( error ) {
        /* fetch() only fails like this when there's no connection (a 404 is a response, not an error) */
        const saved = cache && await cache.match( event.request );
        if ( saved ) {
            return saved;
        }
        throw error;
    }
}

/**
 * Cache first: use a saved copy if there is one, and only go to the network
 * (keeping a copy) if there isn't.
 *
 * @param {FetchEvent} event
 * @return {Promise<Response>}
 */
async function cacheFirst( event ) {
    const cache = await openCache( CDN_CACHE );
    const saved = cache && await cache.match( event.request );
    if ( saved ) {
        return saved;
    }
    const response = await fetch( event.request );
    if ( response.ok && cache ) {
        event.waitUntil( cache.put( event.request, response.clone() ) );
    }
    return response;
}

/**
 * Opening a page: network first, but the copy is saved without the query
 * string, as the page is the same with or without it (/?embed, /?route=...).
 *
 * Offline, a URL with a route in its path (/spaces/1915, with history
 * routing) has no saved page of its own, so it is sent to the app with
 * ?route=spaces/1915, which is what 404.html does online.
 *
 * @param {FetchEvent} event
 * @param {URL} url the page's URL
 * @return {Promise<Response>}
 */
async function openPage( event, url ) {
    const cache = await openCache( SITE_CACHE );
    const key = url.origin + url.pathname;
    try {
        const response = await fetch( event.request );
        if ( response.ok && cache ) {
            event.waitUntil( cache.put( key, response.clone() ) );
        }
        return response;
    } catch ( error ) {
        const saved = cache && await cache.match( key );
        if ( saved ) {
            return saved;
        }
        if ( url.pathname !== BASE ) {
            const params = new URLSearchParams( url.search );
            params.set( 'route', url.pathname.slice( BASE.length ) );
            return Response.redirect( BASE + '?' + params.toString(), 302 );
        }
        throw error;
    }
}

/**
 * Saves the files at the given URLs, if the worker would save them anyway
 * and they aren't saved already.
 *
 * @param {string[]} urls
 */
async function saveURLs( urls ) {
    const site = await openCache( SITE_CACHE );
    const cdn = await openCache( CDN_CACHE );
    for ( const address of new Set( urls ) ) {
        let url;
        try {
            url = new URL( address );
        } catch {
            continue;
        }
        let cache = null;
        if ( url.origin === self.location.origin && url.pathname.startsWith( BASE ) && url.pathname !== BASE + 'sw.js' ) {
            cache = site;
        } else if ( CDN_HOSTS.includes( url.hostname ) ) {
            cache = cdn;
        }
        if ( ! cache || await cache.match( url.href ) ) {
            continue;
        }
        try {
            const response = await fetch( url.href );
            if ( response.ok ) {
                await cache.put( url.href, response );
            }
        } catch {
            /* offline again already: the next visit will save it */
        }
    }
}
