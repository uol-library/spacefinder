/**
 * Utility functions used by the core modules and the dataset modules:
 * storage and data loading, finding places, building place HTML, routing
 * and dataset names.
 */
import { spacefinder } from './config.mjs';

const log = getLogger( 'data' );

/**
 * Checks to see if localStorage is available
 * 
 * @param {string} type (localStorage or sessionStorage)
 * @returns {boolean}
 */
function storageAvailable( type ) {
    if ( ! spacefinder.canUseLocalStorage() ) {
        return false;
    }
    var storage;
    try {
        storage = window[ type ];
        var x = '__storage_test__';
        storage.setItem( x, x );
        storage.removeItem( x );
        return true;
    }
    catch(e) {
        return e instanceof DOMException && (
            // everything except Firefox
            e.code === 22 ||
            // Firefox
            e.code === 1014 ||
            // test name field too, because code might not be present
            // everything except Firefox
            e.name === 'QuotaExceededError' ||
            // Firefox
            e.name === 'NS_ERROR_DOM_QUOTA_REACHED') &&
            // acknowledge QuotaExceededError only if there's something already stored
            ( storage && storage.length !== 0 );
    }
}

const DAYS = [ 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday' ];

/**
 * Works out when data saved now in localStorage should expire: after `hours`
 * if given, otherwise at the next `cacheRefresh` in the site's config (a day
 * and a time in the visitor's time zone, e.g. "monday 06:00"), otherwise in
 * 24 hours.
 *
 * @param {number} [hours] how long to keep the data
 * @returns {number} the expiry time, in milliseconds since 1970
 */
export function cacheExpiry( hours ) {
    const now = new Date();
    if ( hours ) {
        return now.getTime() + ( hours * 60 * 60 * 1000 );
    }
    const m = String( spacefinder.cacheRefresh || '' ).trim().toLowerCase().match( /^([a-z]+)\s+(\d{1,2}):(\d{2})$/ );
    const day = m ? DAYS.indexOf( m[1] ) : -1;
    if ( day === -1 || +m[2] > 23 || +m[3] > 59 ) {
        if ( spacefinder.cacheRefresh ) {
            log.warn( 'cacheRefresh in _data/config.yml should be a day and a time, like "monday 06:00", not ' + JSON.stringify( spacefinder.cacheRefresh ) + ': keeping data for 24 hours' );
        }
        return now.getTime() + ( 24 * 60 * 60 * 1000 );
    }
    const next = new Date( now );
    next.setHours( +m[2], +m[3], 0, 0 );
    next.setDate( next.getDate() + ( day - next.getDay() + 7 ) % 7 );
    if ( next <= now ) {
        next.setDate( next.getDate() + 7 );
    }
    return next.getTime();
}

/**
 * Sets a value in localStorage, with an expiry time and the build of the
 * site that saved it
 *
 * @param {string} key localStorage key
 * @param {string} value to set
 * @param {number} expiry expiry time, in milliseconds since 1970 (see cacheExpiry)
 */
function setWithExpiry( key, value, expiry ) {
    const item = {
        value: value,
        expiry: expiry,
        build: spacefinder.buildTime,
    };
    localStorage.setItem( key, JSON.stringify( item ) );
}

/**
 * Gets a value from localStorage. If it has expired, or was saved by a
 * different build of the site (whose data may be different), it is removed
 * and null returned.
 *
 * @param {string} key localStorage key
 */
function getWithExpiry( key ) {
    const itemStr = localStorage.getItem( key );
    if ( ! itemStr ) {
        return null;
    }
    let item;
    try {
        item = JSON.parse( itemStr );
    } catch ( e ) {
        item = null;
    }
    if ( ! item || item.build !== spacefinder.buildTime || Date.now() > item.expiry ) {
        log( 'Removing ' + key + ' from local storage: ' + ( ! item ? "it isn't readable" : item.build !== spacefinder.buildTime ? 'it was saved by a different build of the site' : 'it has expired' ) );
        localStorage.removeItem( key );
        return null;
    }
    return item.value;
}

/**
 * Uses the haversine formula to calculate the distance between 2 points on a
 * sphere given their longitudes and latitudes
 * 
 * @param {{lat: float, lng: float}} mk1 point one
 * @param {{lat: float, lng: float}} mk2 point 2
 * @returns {Float} distance between mk1 and mk2 in metres
 */
export function haversine_distance( mk1, mk2 ) {
    var R = 6371071; // Radius of the Earth in metres
    var rlat1 = mk1.lat * ( Math.PI / 180 ); // Convert degrees to radians
    var rlat2 = mk2.lat * ( Math.PI / 180 ); // Convert degrees to radians
    var difflat = rlat2 - rlat1; // Radian difference (latitudes)
    var difflon = ( mk2.lng - mk1.lng ) * ( Math.PI / 180 ); // Radian difference (longitudes)
    var d = 2 * R * Math.asin( Math.sqrt( Math.sin( difflat / 2 ) * Math.sin( difflat / 2 ) + Math.cos( rlat1 ) * Math.cos( rlat2 ) * Math.sin( difflon / 2 ) * Math.sin( difflon / 2 ) ) );
    return Math.round( d );
}

/**
 * Gets a JSON data file from a remote URL. If the visitor allows it, the
 * file is saved in localStorage, and used instead of the URL until it
 * expires or the site is rebuilt (see cacheExpiry).
 * @param {Object} options Information about the JSON file
 * @param {String} options.key Unique key used to store the data in localstorage (required)
 * @param {String} options.url URL of the JSON file (required)
 * @param {Integer} options.expires How long to cache the results (in hours). Default: until cacheRefresh in the site's config, or 24 hours
 * @param {Function} options.callback callback function with one parameter (JSON parsed response)
 */
export function getJSON( options ) {
    return new Promise( ( resolve, reject ) => {
        if ( ! options.hasOwnProperty( 'key' ) || ! options.hasOwnProperty( 'url' ) ) {
            reject({
                status: 'Missing parameters',
                statusText: 'To fetch a remote JSON file you need to supply a key and a URL in the options parameter'
            });
        }
        const cached = storageAvailable( 'localStorage' ) ? getWithExpiry( options.key ) : null;
        if ( cached ) {
            log( 'Got ' + options.key + ' from local storage' );
            let data = JSON.parse( cached );
            if ( options.callback ) {
                options.callback( data );
            }
            resolve( data );
        } else {
            log( 'Getting ' + options.key + ' from ' + options.url );
            var xhr = new XMLHttpRequest();
            xhr.onload = () => {
                if (xhr.status >= 200 && xhr.status < 300) {
                    let data;
                    try {
                        data = JSON.parse( xhr.responseText );
                    } catch ( error ) {
                        /* e.g. a server that sends index.html for missing files */
                        reject({
                            status: 404,
                            statusText: options.url + ' is not JSON'
                        });
                        return;
                    }
                    if ( storageAvailable( 'localStorage' ) ) {
                        const expires = cacheExpiry( options.expires );
                        log( 'Storing ' + options.key + ' in local storage until ' + new Date( expires ).toLocaleString( 'en-GB' ) );
                        try {
                            setWithExpiry( options.key, xhr.responseText, expires );
                        } catch ( error ) {
                            /* e.g. the browser's storage is full: the data just isn't cached */
                            log.warn( 'Could not store ' + options.key + ' in local storage', error );
                        }
                    }
                    if ( options.callback ) {
                        options.callback( data );
                    }
                    resolve( data );
                } else {
                    reject({
                        status: xhr.status,
                        statusText: xhr.statusText
                    });
                }
            };
            xhr.onerror = () => {
                reject({
                    status: xhr.status,
                    statusText: xhr.statusText
                });
            };
            xhr.open( 'GET', options.url );
            xhr.send();
        }
    });
}

/**
 * Returns a place object given a property and value
 * @param {Object} object with property p and value v
 * @returns {Object} place object
 */
function getPlace( f ) {
    let placeData = spacefinder.data[spacefinder.currentDataSource].places;
    for (let i = 0; i < placeData.length; i++ ) {
        if ( placeData[i][f.p] == f.v ) {
            return placeData[i];
        }
    }
    return false;
}

/**
 * Returns a place object given a valid ID
 * @param {integer} id 
 * @returns {Object} place object
 */
export function getPlaceById( id ) {
    return getPlace( { p: 'id', v: id });
}

/**
 * Returns a place object given a valid slug
 * @param {string} slug 
 * @returns {Object} place object
 */
export function getPlaceBySlug( slug ) {
    return getPlace( { p: 'slug', v: slug } );
}

/**
 * Returns a place DOM node given a valid ID
 * @param {integer} id 
 * @returns {Object} DOM node
 */
export function getPlaceNodeById( id ) {
    return document.querySelector( '[data-id="' + id + '"]' );
}

/**
 * Returns filter data
 * @param {string} filterkey
 * @param {string} optionkey
 * @return {Object} filter option object
 */
export function getFilterData( filterkey, optionkey ) {
    let filterData = spacefinder.data[spacefinder.currentDataSource].filters;
    for (let i = 0; i < filterData.length; i++ ) {
        if ( filterData[i].key == filterkey ) {
            if ( typeof optionkey !== 'undefined' ) {
                for (let j = 0; j < filterData[i].options.length; j++ ) {
                    if ( filterData[i].options[j].key == optionkey ) {
                        return filterData[i].options[j];
                    }
                }
            } else {
                return filterData[i];
            }
        }
    }
    return false;
}

/**
 * Escapes a string for use in HTML text or attribute values
 * @param {string} str
 * @return {string} escaped string
 */
export function escapeHTML( str ) {
    return String( str ).replace( /&/g, '&amp;' ).replace( /</g, '&lt;' ).replace( />/g, '&gt;' ).replace( /"/g, '&quot;' );
}

/**
 * Converts HTML (e.g. text containing entities such as &rsquo;) to plain text
 * @param {string} html
 * @return {string} text
 */
export function decodeHTML( html ) {
    return new DOMParser().parseFromString( html, 'text/html' ).documentElement.textContent;
}

/**
 * Returns a link to Google Maps walking directions to a location
 * @param {number} lat
 * @param {number} lng
 * @return {string} HTML
 */
export function getDirectionsLink( lat, lng ) {
    return '<a target="googlemaps" href="https://www.google.com/maps/dir/?api=1&amp;destination=' + lat + '%2c' + lng + '&amp;travelmode=walking">get directions</a>';
}

/**
 * Creates the list view element for a place. The ids, classes and data
 * attributes used here are relied on by places.mjs, map.mjs and routing.mjs,
 * so data modules should use this rather than building their own.
 * @param {Object} place place data (id, slug, title and sortKey are used)
 * @param {Object} content
 * @param {string} content.classList classes used for filtering
 * @param {string} content.typeLabel type of place shown in the list (HTML)
 * @param {string} content.typeClass used to make the place-type-* class
 * @param {string} content.address address (HTML)
 * @param {string} content.details image, description etc. (HTML)
 * @param {string} content.search optional text to search instead of the place summary
 * @return {Element} HTML element
 */
export function createPlaceElement( place, content ) {
    let container = document.createElement( 'div' );
    container.setAttribute( 'data-id', place.id );
    container.setAttribute( 'id', 'place' + place.id );
    container.setAttribute( 'data-sortalpha', place.sortKey );
    container.setAttribute( 'class', ( 'list-place ' + ( content.classList || '' ) ).trim() );
    if ( content.search ) {
        container.setAttribute( 'data-search', content.search );
    }
    let html = '<div class="place-summary"><h3><button data-slug="' + place.slug + '" class="accordion-trigger place-title load-info" aria-expanded="false" aria-controls="additionalInfo' + place.id + '" data-placeid="' + place.id + '">' + escapeHTML( place.title ) + '</button></h3>';
    html += '<p class="place-info"><span class="place-type place-type-' + content.typeClass.replace( /[^0-9a-zA-Z]/g, '' ).toLowerCase() + '">' + content.typeLabel + '<span class="distance" id="distance' + place.id + '"></span></span>';
    html += '<span class="address">' + ( content.address || '' ) + '</span></p>';
    html += '<div class="place-details">' + ( content.details || '' ) + '</div></div>';
    html += '<div class="additionalInfo" id="additionalInfo' + place.id + '"></div>';
    container.innerHTML = html;
    return container;
}

/**
 * Returns HTML for a place's map infoWindow. The show-list button is used by map.mjs.
 * @param {string} title place title
 * @param {Array} info short facts about the place (HTML), shown comma separated
 * @param {string} description optional description (HTML)
 * @return {string} HTML
 */
export function getInfoWindowHTML( title, info, description ) {
    let content = '<div class="placeInfoWindow"><h3>' + escapeHTML( title ) + '</h3>';
    content += '<p class="info">' + info.filter( Boolean ).join( ', ' ) + '</p>';
    if ( description ) {
        content += '<p class="description">' + description + '</p>';
    }
    content += '<button class="show-list">More info&hellip;</button></div>';
    return content;
}

/**
 * Sets focus on an element
 */
export function setElementFocus( id ) {
	if ( document.getElementById( id ) !== null ) {
		document.getElementById( id ).setAttribute( 'tabindex', '-1' );
		document.getElementById( id ).focus();
	}
}

/* the route when routing is "none", which isn't kept in the URL */
let currentRoute = '';

/**
 * Gets the current route from the URL, e.g. [ 'spaces', '1915' ] from
 * /spaces/1915 (history routing) or /#/spaces/1915 (hash routing). With
 * "none" routing, the route isn't in the URL, so it is kept here instead.
 * @return {Array} route segments
 */
export function getRoute() {
    let path = '';
    if ( spacefinder.routing === 'none' ) {
        path = currentRoute;
    } else if ( spacefinder.routing === 'history' ) {
        path = window.location.pathname;
        if ( path.indexOf( spacefinder.basePath ) === 0 ) {
            path = path.slice( spacefinder.basePath.length );
        }
    } else {
        path = window.location.hash.replace( /^#\/?/, '' );
    }
    return path.split( '/' ).filter( Boolean ).map( decodeURIComponent );
}

/**
 * Returns the URL for a route
 * @param {string} route e.g. spaces/1915 (empty for the home page)
 * @return {string} URL
 */
export function getRouteURL( route ) {
    if ( spacefinder.routing === 'history' ) {
        return spacefinder.basePath + route;
    }
    if ( spacefinder.routing === 'none' ) {
        /* a link to open in a new tab, as restoreRoute (routing.mjs) reads ?route */
        return spacefinder.basePath + ( route ? '?route=' + encodeURIComponent( route ): '' );
    }
    return spacefinder.basePath + ( route ? '#/' + route: '' );
}

/**
 * Returns the URL for a file on the site, such as an image. Data gives these
 * from the site root (e.g. /assets/photos/a.jpg), so they need the site's
 * base path when it isn't served from the root of the domain. Other URLs
 * (full URLs, or relative ones) are returned unchanged.
 * @param {string} url URL from the data
 * @return {string} URL
 */
export function getSiteURL( url ) {
    if ( url && url[0] === '/' && url[1] !== '/' ) {
        return spacefinder.basePath + url.slice( 1 );
    }
    return url;
}

/**
 * Sets the route in the URL, adding a history entry if it has changed, and
 * sends sfroutechange. With "none" routing, the URL and the history are left
 * alone.
 * @param {string} route e.g. spaces/1915 (empty for the home page)
 * @param {boolean} replace replace the current history entry rather than adding one
 */
export function setRoute( route, replace ) {
    let changed = route !== getRoute().join( '/' );
    if ( spacefinder.routing === 'none' ) {
        currentRoute = route;
    } else {
        let url = getRouteURL( route );
        if ( url === window.location.pathname + window.location.search + window.location.hash ) {
            return;
        }
        if ( replace ) {
            history.replaceState( null, '', url );
        } else {
            history.pushState( null, '', url );
        }
    }
    if ( changed ) {
        sendEvent( 'sfroutechange', { route: route } );
    }
}

/**
 * Returns the route for a dataset - the default dataset is the home page
 * @param {string} key dataset key
 * @return {string} route
 */
export function getDataSourceRoute( key ) {
    return key === spacefinder.defaultDataSource ? '': key;
}

/**
 * Gets the name of a dataset for use in a sentence, e.g. "study spaces"
 * (the name from config, or the label in lower case)
 * @param {string} key dataset key (defaults to the current dataset)
 * @return {string}
 */
export function getDataSourceName( key = spacefinder.currentDataSource ) {
    let ds = spacefinder.dataSources.find( ds => ds.key === key );
    if ( ! ds ) {
        return 'places';
    }
    return ds.name || ds.label.toLowerCase();
}

/**
 * Puts the current dataset's name in the interface text: the content of
 * elements with the datasource-name class, and the title of elements with
 * a data-datasource-title attribute ({name} is replaced with the name)
 */
export function setDataSourceNames() {
    let name = getDataSourceName();
    document.querySelectorAll( '.datasource-name' ).forEach( el => el.textContent = name );
    document.querySelectorAll( '[data-datasource-title]' ).forEach( el => el.setAttribute( 'title', el.getAttribute( 'data-datasource-title' ).replace( '{name}', name ) ) );
}

/**
 * Gets a logger for a module. In debug mode (spacefinder.debug, which is on
 * when the site's environment is development, or the URL has ?sfdebug),
 * messages are written to the console with the time and the module's name,
 * followed by any data, which the console shows as objects that can be
 * opened:
 *
 *     const log = getLogger( 'places' );
 *     log( 'Loaded 6 places', places );
 *     log.warn( 'No place with the slug ' + slug );
 *     log.error( 'Could not load data.json', error );
 *
 * Errors are always written to the console, in debug mode or not.
 * @param {string} module the module's name
 * @return {Function} log( message, ...data ), with warn() and error()
 */
export function getLogger( module ) {
    const prefix = () => {
        let now = new Date();
        return now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0') + ':' + now.getSeconds().toString().padStart(2, '0') + '.' + now.getMilliseconds().toString().padStart(3, '0') + ( module ? ' [' + module + ']': '' );
    };
    const log = ( message, ...data ) => {
        if ( spacefinder.debug ) {
            console.log( prefix() + ' ' + message, ...data );
        }
    };
    log.warn = ( message, ...data ) => {
        if ( spacefinder.debug ) {
            console.warn( prefix() + ' ' + message, ...data );
        }
    };
    log.error = ( message, ...data ) => {
        console.error( prefix() + ' ' + message, ...data );
    };
    return log;
}

/**
 * Logs a message in debug mode (see getLogger). For dataset modules, which
 * can also use getLogger to have their name on their messages.
 * @param {string} message
 * @param {...*} data anything else to log with the message
 */
export const splog = getLogger( '' );

const logEvent = getLogger( 'event' );

/**
 * Sends one of the app's events on the document (see the Embedding guide
 * in the documentation), and logs it in debug mode
 * @param {string} name event name, e.g. sfplaceselect
 * @param {Object} detail the event's data
 */
export function sendEvent( name, detail = {} ) {
    logEvent( name, detail );
    document.dispatchEvent( new CustomEvent( name, { detail: detail } ) );
}
