/**
 * Using the app offline
 *
 * With serviceWorker: true in _data/config.yml, this registers the service
 * worker at the root of the site (sw.js, which includes
 * _includes/service-worker.js), so that the app can be opened without a
 * connection. See service-worker.js for what the worker does.
 *
 * The worker keeps copies of files on the visitor's device, so, like the
 * data saved in localStorage, it is only used if the visitor accepts
 * performance cookies (see cookieconsent.mjs). If they reject them, or
 * change their mind later, the worker is removed and its copies deleted.
 *
 * It isn't registered when the app is embedded in an iframe (?embed): the
 * page around it decides whether it works offline.
 */
import { spacefinder } from './config.mjs';
import { getLogger } from './utilities.mjs';

const log = getLogger( 'offline' );

/* the caches the worker keeps (see SITE_CACHE and CDN_CACHE in service-worker.js) */
const CACHE_PREFIX = 'spacefinder-';

if ( spacefinder.serviceWorker && ! spacefinder.embedded && 'serviceWorker' in navigator ) {
    /* CookieConsent sends cc:onConsent on each page load once the visitor has
       chosen, and when they first choose, and cc:onChange when they change
       their choice; the check on load covers a visitor who hasn't chosen
       (or whose choice has expired), whose worker from an earlier visit is
       removed */
    window.addEventListener( 'cc:onConsent', updateServiceWorker );
    window.addEventListener( 'cc:onChange', updateServiceWorker );
    window.addEventListener( 'load', updateServiceWorker );
}

/**
 * Registers the service worker if the visitor accepts performance cookies,
 * and removes it if they don't.
 */
function updateServiceWorker() {
    if ( spacefinder.canUseLocalStorage() ) {
        registerServiceWorker();
    } else {
        removeServiceWorker();
    }
}

/**
 * Registers the service worker, and sends it the URLs of the files this page
 * has loaded, for it to save.
 *
 * The first time, the page loads before the worker is installed, so the
 * worker doesn't see those requests. Registering again does nothing if
 * sw.js hasn't changed (the browser checks it for changes itself), and the
 * worker skips files it has saved already.
 */
async function registerServiceWorker() {
    /* only once the page has loaded, so registering doesn't slow it down */
    if ( document.readyState !== 'complete' ) {
        return;
    }
    try {
        const registration = await navigator.serviceWorker.register( spacefinder.basePath + 'sw.js', { scope: spacefinder.basePath } );
        log( 'Service worker registered, with scope ' + registration.scope );
        const ready = await navigator.serviceWorker.ready;
        const urls = performance.getEntriesByType( 'resource' ).map( entry => entry.name );
        ready.active.postMessage( { type: 'cache-urls', urls: urls } );
        log( 'Sent the service worker ' + urls.length + ' URLs to save', urls );
    } catch ( error ) {
        /* e.g. in a private window that doesn't allow service workers: the app still works online */
        log.warn( "The service worker couldn't be registered", error );
    }
}

/**
 * Removes the service worker, if there is one, and deletes the copies it
 * kept. The page stays as it is: the worker stops handling its requests
 * when it is next loaded.
 */
async function removeServiceWorker() {
    try {
        const registration = await navigator.serviceWorker.getRegistration( spacefinder.basePath );
        if ( registration ) {
            await registration.unregister();
            log( 'Service worker removed, as performance cookies are not accepted' );
        }
        for ( const name of await caches.keys() ) {
            if ( name.startsWith( CACHE_PREFIX ) ) {
                await caches.delete( name );
                log( 'Deleted the cache ' + name );
            }
        }
    } catch ( error ) {
        log.warn( "The service worker couldn't be removed", error );
    }
}
