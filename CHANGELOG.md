# Changelog

Notable changes to the Spacefinder theme. For more detail, see the git
history and the [documentation](docs/).

## 1.0.0 (22 December 2026)

A rewrite of the theme, so that it can show any number of datasets, not
just study spaces. A site's study spaces data now lives in the site, not the
theme.

### Added

- **Datasets:** a site can show several datasets, each a folder of JSON-LD
  data, optional filters and its own JavaScript module, listed under
  `datasources` in `_data/config.yml`. See
  [Adding a dataset](docs/guides/adding-a-dataset.md).
- A dataset switcher at the top of the panel (links for two datasets, a
  dropdown for more). Switching doesn't reload the page.
- Example datasets (`cafes` and `trees`) in `examples/`, used by the tests.
- `matchFilter` in dataset modules, for filters that classes can't express,
  such as "open now".
- A dataset whose folder isn't in the build (for example, excluded with
  `exclude:` in `_config.yml`) is left out of the app, so a site can keep
  datasets that aren't ready out of its production build. The first one
  left becomes the default.
- `filters.json` is optional, and `filters: false` on a dataset stops the
  app requesting it.
- **Routing:** `routing` in `_data/config.yml` chooses hash URLs
  (`/#/cafes/courtyard-coffee`) or history URLs (`/cafes/courtyard-coffee`).
  `routeAliases` keeps old links working after a dataset is renamed.
- `dataDir` sets the folder the datasets are in.
- `getSiteURL()`, for URLs that need the site's `baseurl`.
- `site_logo_position` in `_config.yml` puts the site's logo on the left or
  right of the top bar. The logos are in their own includes, so a site can
  replace `_includes/site-logo.html` with its own.
- **Embedding:** public events (`sfplaceselect`, `sffilterchange`,
  `sfdatasourceready` and others, all on `document`), an API at
  `window.spacefinderAPI` for selecting places, setting filters and the
  search, switching dataset and opening the panel, and a `postMessage`
  bridge so a page on another site can do the same with the app in an
  iframe (`embed: origins` in `_data/config.yml`). See
  [Embedding the app](docs/guides/embedding.md).
- `routing: "none"`, which leaves the URL alone, for an app in an iframe.
- `?embed` in the URL hides the top bar and footer and uses `"none"`
  routing, so the same site can be shown on its own and in an iframe. The
  first route can be given as `?route=`, or in a history or hash URL with
  `?embed` added. `404.html` keeps `?embed` (and any other parameters) when
  it redirects.
- **Debug logging:** `getLogger( module )` logs what each module does, with
  its data, and every event the app sends. Debug mode can be switched on
  with `?sfdebug` in the URL.
- A documentation site in `docs/`, with guides and API pages generated
  from JSDoc (`npm run docs`).
- Browser tests (`npm run test:routing`) for the three routing modes and `?embed`.
- **Offline:** `serviceWorker: true` in `_data/config.yml` registers a
  service worker, which keeps a copy of the app's files so that it opens
  without a connection, if the visitor accepts performance cookies. The
  site needs a copy of the theme's `sw.js` at its root. See [Configuration](docs/guides/configuration.md#using-the-app-offline).
  `npm run test:offline` tests it.
- **Content Security Policy:** `csp` in `_data/config.yml` and the
  `csp/htaccess.txt` include write a policy for the site's `.htaccess`,
  covering the CDNs, map tiles and Google Analytics that the theme uses.
  It is report-only unless `mode: "enforce"` is set, and `sources` adds
  sources, such as the sites allowed to embed the app. Inline scripts and
  styles are allowed by hashes, which a script adds after the build. The
  include also sends `Referrer-Policy` and a `Permissions-Policy` that
  turns off features the app doesn't use. The import map has `integrity`
  hashes for the CDN modules, as the stylesheets already did. See
  [Configuration](docs/guides/configuration.md#content-security-policy).

### Changed

- **Layout:** the top bar, the map and the footer fill the window. The list,
  search and filters are in a panel on the left of the map, which a button
  opens and closes. The filters open over the list from a Filters button,
  which shows how many are in use. The other map controls are on the right.
- Leaflet 2 (2.0.0-beta.6), with ES modules and an import map.
- Markers are clustered with
  [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster)
  2.0, which animates clusters splitting and merging, and makes them
  buttons that screen readers announce as "N places".
- The full screen button is Leaflet's own `FullscreenControl`, instead of
  the leaflet.fullscreen plugin. In an iframe without `allow="fullscreen"`
  it fills the iframe.
- leaflet.locatecontrol 0.91.0.
- The JavaScript is split into modules in `assets/js/modules/`, and the CSS
  into modules in `assets/css/modules/`.
- The interface says "places", or uses the dataset's name, instead of
  "spaces".
- Data and image URLs are relative to the site, so it works when it isn't
  at the root of its domain.
- The app's events have one naming convention (`sf` and lower case), and
  modules call each other's functions instead of sending each other events.
  Selecting a place sends one event, where it used to send two from the
  list and the map.
- Google Analytics events are sent through the real `gtag` function. A
  local function of the same name stopped any events reaching Google
  Analytics, and logged them in the console instead. The selection source
  `load` is now `route`.
- **Cookie consent:** CookieConsent 3.3.1 (from 2.8.6), loaded through the
  import map, with its stylesheet. The banner was never shown before, as
  there was no stylesheet, so nothing that needs consent was ever used.
  Analytics scripts use `data-category="analytics"` and `data-src`, so the
  HTML is valid until they're loaded, and a button with
  `data-cc="show-preferencesModal"` opens the preferences. The banner no
  longer says that cookies are set automatically for a pilot.
- **Google Analytics cookies** are set on the site's own host
  (`cookie_domain: 'none'`), not the parent domain, so browsers no longer
  refuse attempts on a public suffix such as `ac.uk`. Rejecting analytics
  after accepting it deletes them and reloads the page.
- The panel's text is in PT Sans, like the rest of the page, not the map's
  font (Helvetica or Arial). The buttons in the message about the search
  and filters in use are the same size as the text around them.
- An empty `google_analytics` no longer adds the Analytics scripts, with no
  ID.
- Links that open an information page work when they are added after the
  page loads, like the privacy policy link in the cookie preferences.
- **Saved data:** data saved in the visitor's browser is only used by the
  build of the site that saved it, so a new deployment always brings new
  data. `cacheRefresh` in `_data/config.yml` (e.g. `"monday 06:00"`) keeps
  it until the next weekly update, instead of for 24 hours. A full browser
  storage no longer stops the data loading.
- **Icons:** the icon font is built from SVG files in `_icons/` by
  `npm run icons`, instead of with Fontello. Each icon keeps its code in
  `_icons/codepoints.json`. Only a WOFF2 font is made (9.6 KB, from
  15 KB), and the EOT, SVG, TTF and WOFF fonts and the Fontello package in
  `assets/font/src/` are gone. The icons look the same. See
  [_icons/README.md](_icons/README.md).
- Switching dataset while the map was zooming to a place could open that
  place's popup afterwards, and select the place with the same ID in the
  new dataset.
- **Accessibility**, from testing the live Leeds site with axe-core, the
  Nu HTML Checker and the browser's accessibility tree:
  - Filter groups that start closed kept `aria-hidden="true"` when opened,
    so screen readers couldn't reach their options. They now use only
    `hidden`.
  - Icon font glyphs have empty alternative text, so screen readers don't
    read them as part of headings and other text.
  - The information dialogs have `role="dialog"` in the markup, the About
    dialog's description is its own, and their `<article>` no longer has
    `role="document"`, which made its header a second banner landmark.
  - The map has a clear outline when it has keyboard focus.
  - The marker SVGs are hidden from assistive technology.
  - The map's controls, including the panel with the search and the list,
    come before the markers in the tab order.

### Removed

- The separate Search, List and Map views and their buttons in the top bar,
  and the `viewchange` event. The panel replaces them, and sends
  `sfpaneltoggle` when it opens or closes.

## 0.9.1 (21 February 2023)

The last tagged release, for Leeds study spaces only. Since then, `main`
has also gained a fix for selecting a space from the URL hash, and icons
for Bluesky, Instagram, X and email.
