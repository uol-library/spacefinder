---
---
/**
 * SpaceFinder configuration
 */
export const spacefinder = {
    /* debug logging (see getLogger in utilities.mjs): on in development, or with ?sfdebug in the URL */
    debug: {% if site.environment == "development" %}true{% else %}false{% endif %} || new URLSearchParams( window.location.search ).has( 'sfdebug' ),

    /* CSS breakpoints */
    breakpoints: {
        large: 1000,
        med: 600,
        small: 400
    },

    /**
     * whether the application can use local storage
     * defaults to false here, but can be determined by cookie policy
     * this function should be redefined in cookieconsent.mjs
     */
    canUseLocalStorage: function() { return false; },
    
    /* map related config */
    map: null,
    osm: null,
    esri_sat: null,
    currentLoc: {'lat': {{ site.data.config.map.startLat }}, 'lng': {{ site.data.config.map.startLng }} },
    startZoom: {{ site.data.config.map.startZoom }},
    mapBounds: null,
    mapZoom: null,
    mapLoaded: false,
    mapReady: false,
    resizeTimeout: null,

    /* geolocation related config */
    personLoc: {'lat': {{ site.data.config.map.startLat }}, 'lng': {{ site.data.config.map.startLng }} },
    personMarker: null,
    personWatcher: false,
    geoActive: false,
    /* the distance sort button started geolocation, so sort by distance when the position is found */
    geoSortPending: false,
    watchID: false,
    permission: false,

    /* data related config */
    data: {},
    /* datasets, from _data/config.yml, leaving out any whose folder isn't in the build (see datasources.html) - the first is the default */
    {%- include datasources.html %}
    dataSources: {{ sfDataSources | jsonify }},
    defaultDataSource: {{ sfDataSources[0].key | jsonify }},
    /* set from the URL by routing.mjs before the data is loaded */
    currentDataSource: {{ sfDataSources[0].key | jsonify }},
    /* relative to the page's origin, so the dataset modules import the same copy of this module as main.js */
    dataDir: '{{ site.baseurl }}/{{ site.data.config.dataDir | default: "assets/data/" }}',
    /* data saved in local storage (see getJSON in utilities.mjs) is only used by the build that saved it,
       and until cacheRefresh (e.g. "monday 06:00"), or for 24 hours if that isn't set */
    buildTime: {{ site.time | date: '%s' }},
    cacheRefresh: {{ site.data.config.cacheRefresh | default: "" | jsonify }},
    /* register the service worker at the root of the site (sw.js), so that the app can be opened offline (see offline.mjs) */
    serviceWorker: {{ site.data.config.serviceWorker | default: false | jsonify }},
    /* each dataset's overlays (see overlays.mjs): the .geojson files in its data folder, relative to dataDir */
    {%- assign sfDataDir = site.data.config.dataDir | default: "assets/data/" %}
    overlayFiles: {
    {%- for ds in sfDataSources %}
        {%- assign sfPrefix = "/" | append: sfDataDir | append: ds.key | append: "/data/" %}
        {{ ds.key | jsonify }}: [
        {%- for f in site.static_files %}
            {%- if f.extname == ".geojson" and f.path contains sfPrefix %}{{ f.path | remove_first: "/" | remove_first: sfDataDir | jsonify }}, {% endif %}
        {%- endfor -%}
        ],
    {%- endfor %}
    },
    /* path of the site, which routes (e.g. spaces/1915) are added to */
    basePath: '{{ site.baseurl }}/',
    /* ?embed in the URL: the app is in another page's iframe, so the top bar and footer are hidden (see head.html) and routing is "none" */
    embedded: new URLSearchParams( window.location.search ).has( 'embed' ),
    /* "history" for URLs like /spaces/1915, "hash" for URLs like /#/spaces/1915, "none" to leave the URL alone */
    routing: new URLSearchParams( window.location.search ).has( 'embed' ) ? 'none' : {{ site.data.config.routing | default: "hash" | jsonify }},
    /* old first parts of routes, and what replaces them, e.g. { "space": "spaces" } */
    routeAliases: {{ site.data.config.routeAliases | jsonify }} || {},
    /* origins of pages which can embed the app in an iframe and use it with postMessage (see embed.mjs) */
    embedOrigins: {{ site.data.config.embed.origins | jsonify }} || [],
    placesLoaded: false,

    /* filter related config */
    filtersLoaded: false
};