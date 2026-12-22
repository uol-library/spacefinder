## Highlights

Version 1.0.0 is a rewrite of the Spacefinder theme to use Leaflet 2 and ESM. 

1. **Multiple datasets.** A site can show several datasets, each in its own folder with JSON-LD data, optional filters and a JavaScript module, listed under `datasources` in `_data/config.yml`. Visitors switch between them without reloading the page. See [Adding a dataset](https://uol-library.github.io/spacefinder/guides/adding-a-dataset.html).

2. **A new layout.** The map fills the window. The list, search and filters are in a panel beside it, which opens and closes. The filters open over the list and show how many are in use. The separate Search, List and Map views have gone.

3. **Leaflet 2 and plugins** The theme uses Leaflet 2.0.0-beta.6 as ES modules through an import map. Markers are clustered by [Leaflet.markercluster 2.0](https://github.com/leaflet/leaflet.markercluster), and geolocation handled by [Leaflet.locatecontrol](https://github.com/domoritz/leaflet-locatecontrol). Full screen uses Leaflet 2's own control.

4. **Routing.** Sites can use hash URLs (`/#/cafes/courtyard-coffee`) or history URLs (`/cafes/courtyard-coffee`). `routeAliases` keeps old links working after a dataset is renamed.

5. **Embedding.** The app can be shown in an iframe on another site:
   - `?embed` hides the top bar and footer.
   - A JavaScript API (`window.spacefinderAPI`), public events and a `postMessage` bridge let the host page select places, set filters and switch datasets.

   See [Embedding the app](https://uol-library.github.io/spacefinder/guides/embedding.html).

6. **Fresher saved data.** Data saved in the browser is only used by the build that saved it, so a new deployment always brings new data. `cacheRefresh` (e.g. `"monday 06:00"`) can keep it until the next weekly update.

7. **Works offline.** With `serviceWorker: true` in `_data/config.yml` and a copy of the theme's `sw.js` at the root of the site, a service worker keeps a copy of the app's files, so it opens without a connection, for example from a phone's home screen. Online, the site's own files still come from the network, so a new deployment is seen straight away. Like the saved data, it is only used if the visitor accepts performance cookies. See [Configuration](https://uol-library.github.io/spacefinder/guides/configuration.html#using-the-app-offline).

8. **A smaller icon font.** The icon font is built from SVG files by `npm run icons`, instead of with Fontello. Only a WOFF2 font is made, 9.6 KB instead of 15 KB.

9. **Works under a subpath.** Data and image URLs are relative to the site, so it works when it isn't at the root of its domain. `site_logo_position` and a replaceable `site-logo.html` make the branding easier to change.

10. **Documentation, debugging and tests.**
    - A documentation site in `docs/`, with guides and API pages generated from JSDoc.
    - `?sfdebug` turns on logging for each module.
    - Browser tests cover the routing modes and embedding (`npm run test:routing`), and using the app offline (`npm run test:offline`).

### Upgrading from 0.9.1

- Study spaces data, data scripts and scheduled jobs are no longer in the theme. Move them into your site and list them under `datasources`.
- The app's events have been renamed. They now start with `sf` and are lower case, and `viewchange` is replaced by `sfpaneltoggle`.

See [CHANGELOG.md](CHANGELOG.md) for the full list.
