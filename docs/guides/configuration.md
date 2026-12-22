---
title: Configuration
parent: Guides
nav_order: 1
---

# Configuration

A site that uses the Spacefinder theme sets its options in
`_data/config.yml`. The theme's copy has the defaults. `config.mjs` reads the
file when Jekyll builds the site, and turns it into the `spacefinder` object
that every module uses.

## Map

```yaml
map:
  startLat: 53.806529
  startLng: -1.555291
  startZoom: 16
```

Where the map is centred, and how far it is zoomed in, when the site opens.

## Routing

```yaml
routing: "hash"
```

How the selected dataset, place or page is shown in the URL. The settings
use the same routes:

| Route | Shows |
|---|---|
| (empty) | the first dataset |
| `trees` | another dataset |
| `cafes/courtyard-coffee` | a place in a dataset |
| `page/about` | an information page |

- **`hash`** (the default) gives URLs like `/#/cafes/courtyard-coffee`. It
  works on any static host with no server set-up.
- **`history`** gives URLs like `/cafes/courtyard-coffee`, using the History
  API. These URLs don't exist as files, so the server has to send
  `index.html` for them. On Apache, put this in an `.htaccess` file in the
  site's root (Jekyll copies it into the build):

  ```apache
  RewriteEngine On
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule . index.html [L]
  ```

  On a host that can't do this, such as GitHub Pages, the host sends
  `404.html` instead. It redirects to the site with
  `?route=cafes%2Fcourtyard-coffee`, and the app then restores the URL. The
  theme's `404.html` isn't included in a site that uses the theme with
  `remote_theme`, so copy it into the site.

Hash URLs work in both modes, so links made with `hash` still work after
switching to `history`.

- **`none`** leaves the URL alone, so Back and Forward don't go through the
  places selected in the app. It is for an app embedded in another page
  (see [Embedding the app](embedding.html#in-an-iframe)). The route is kept
  by the app (the API's `getRoute()` gives it), and the first one can be
  given in the URL, e.g. `?route=cafes/courtyard-coffee`. `?embed` in the
  URL switches to `"none"` whatever this setting is, so one site can be used
  both on its own and in an iframe.

## Route aliases

```yaml
routeAliases:
  space: spaces
```

Optional. Keeps old links working after a dataset's key changes: a route
whose first part is a key here has it replaced by the value. With the
example above, `/#/space/1915` (from an earlier version of the Leeds site)
becomes `spaces/1915`.

## Embedding

```yaml
embed:
  origins:
    - "https://www.example.ac.uk"
```

Optional. The origins of pages that can show the app in an iframe and
control it with `postMessage`. See
[Embedding the app](embedding.html#in-an-iframe).

## Content Security Policy

```yaml
csp:
  mode: "report-only"
  sources:
    frame-ancestors:
      - "https://*.example.ac.uk"
    img-src:
      - "https://images.example.ac.uk"
```

Optional. A [Content Security Policy](https://developer.mozilla.org/docs/Web/HTTP/Guides/CSP)
tells browsers where the app may load scripts, styles, images and data
from, and which pages may show it in an iframe, so that injected code
can't run.

- `_includes/csp/policy.txt` writes the policy. Its `default-src` is
  `'none'`, so each kind of resource is allowed only by its own directive.
  It allows the site itself, the theme's CDNs (unpkg.com and
  cdn.jsdelivr.net), the map tiles (OpenStreetMap and Esri) and, with
  `google_analytics` set, Google Analytics. Pages from the site itself and
  from `embed: origins` may show the app in an iframe.
- `sources` adds a site's own sources to any directive (`img-src`,
  `connect-src`, `frame-ancestors` and so on), for example for images on
  another server.
- `mode`: `"report-only"` (the default) sends
  `Content-Security-Policy-Report-Only`, so browsers only report in their
  console what the policy would block. `"enforce"` sends
  `Content-Security-Policy`, which blocks it. Start with report-only, and
  enforce once the reports are clear.

On Apache, give the site's `.htaccess` front matter, so that Jekyll
processes it, and include the headers (they need `mod_headers`):

```apache
---
---
{% raw %}{% include csp/htaccess.txt %}{% endraw %}
```

The include also sends two other security headers, with or without `csp:`:

- `Referrer-Policy: strict-origin-when-cross-origin`: other sites see only
  the app's origin, not the route (which can name a place) in its URL.
- `Permissions-Policy`: turns off the camera, microphone, payments, USB
  and screen capture, and allows geolocation (the locate control and
  sorting by distance) and full screen for the site itself. The motion
  sensors are left alone, as the locate control's compass uses them. A
  page that shows the app in an iframe still has to allow geolocation and
  full screen itself (`allow="fullscreen; geolocation"`).

The inline scripts and styles (the `?embed` check, the import map, the
analytics snippet, and anything in `custom-head.html`) are allowed by their
hashes, which Jekyll can't work out. So `script-src` and `style-src` end
with the placeholders `'inline-script-hashes'` and `'inline-style-hashes'`,
and a script run after each build must replace them with the hashes of the
inline `<script>` and `<style>` elements in the built pages. Until it does,
the browser blocks those elements. For Leeds, this is
`_scripts/csp-hashes.js` in
[spacefinder.leeds.ac.uk](https://github.com/uol-library/spacefinder.leeds.ac.uk).

The CSP only limits which hosts scripts come from. The CDN files are also
checked by their content: the stylesheets have `integrity` attributes, and
the import map in `_includes/foot.html` has an `integrity` hash for each
module, so a browser won't run a file that has changed on the CDN. When a
library is upgraded, its hash has to be updated too (the command is in a
comment above the import map). Google Analytics' `gtag.js` has no hash, as
Google changes it often.

The app doesn't use inline `style` attributes, inline event handlers
(`onclick`) or `eval`, so the policy doesn't need `'unsafe-inline'` or
`'unsafe-eval'`. Keep it that way: a dataset module that writes
`style="…"` into its HTML is blocked, so set styles from the script instead
(`element.style.setProperty()`).

## Data directory

```yaml
dataDir: "examples/"
```

Optional. The folder the datasets are in, from the site root and ending with
`/`. The default is `assets/data/`, which is where a site's datasets should
go. The theme sets it to `examples/` for its example datasets: Jekyll copies
everything in a theme's `assets` folder into the site, so examples in
`assets/data` would be published on every site that uses the theme.

## Saved data

```yaml
cacheRefresh: "monday 06:00"
```

Optional. If a visitor accepts performance cookies, the app saves each
dataset's files in their browser's local storage, so that it doesn't
download them on every visit. The saved files are used until the site is
next built (so a new deployment always brings new data), or until the day
and time given here, in the visitor's time zone, whichever comes first. Set
it to when the data is updated each week. Without it, the files are kept for
24 hours.

## Using the app offline

```yaml
serviceWorker: true
```

Optional. Registers a service worker, which keeps a copy of the app's
files (the page, CSS, JavaScript, fonts, the libraries from the CDNs, and
the datasets the visitor has opened) so that the app opens without a
connection, for example when it has been added to a phone's home screen.
Online, the site's own files always come from the network, so a new
deployment is seen straight away. Map tiles aren't kept, so the map is
blank offline, apart from any tiles still in the browser's cache.

Like the saved data, the service worker is only used if the visitor accepts
performance cookies. If they reject them, or withdraw their consent later,
it is removed and its copies are deleted.

A service worker only controls pages in the folder it is served from, so
it has to be at the root of the site, where a theme can't put files. Copy
the theme's `sw.js` into the root of your site: it includes the worker from
`_includes/service-worker.js`, which explains how it works. The worker
isn't registered when the app is embedded (`?embed`).

`npm run test:offline` builds the example site with the service worker and
checks that it works offline.

## Datasets

```yaml
datasources:
  - key: "cafes"
    label: "Cafés"
    icon: "icon-coffee"
  - key: "trees"
    label: "Trees"
    icon: "icon-views"
```

The datasets the site can show. The first one is shown when the site opens.
When there is more than one, a switcher appears at the top of the panel
(links for two datasets, a dropdown for more), and choosing one switches
dataset without reloading the page.
The theme's own `_data/config.yml` lists its example datasets; a site lists
its own.

| Property | Use |
|---|---|
| `key` | the name of the dataset's folder in the [data directory](#data-directory), and its route |
| `label` | the dataset's name in the interface, e.g. on the dataset switcher |
| `name` | optional; the name used in sentences, such as "List of study spaces". Defaults to the label in lower case. Set it if the label has capitals that should stay. |
| `icon` | the icon class for the dataset |
| `filters` | optional; `false` if the dataset has no filters, so the app doesn't request its `filters.json` |

See [Adding a dataset](adding-a-dataset.html) for what goes in each folder.

A dataset is left out of the app if its `data.json` isn't in the build, so
datasets that aren't ready can be kept out of one build and shown in another
by excluding their folders. For example, to show a dataset on a development
server but not the live site, exclude it in `_config.yml`:

```yaml
exclude:
  - assets/data/trees
```

and give the development build its own config file, with an `exclude:` list
that doesn't include it (Jekyll replaces lists rather than merging them, so
repeat the other entries):

```bash
bundle exec jekyll build --config _config.yml,_config_dev.yml
```

The first dataset in the build is the default, so the order in
`datasources` still applies to the datasets that are left.

## Top bar

The top bar has the Spacefinder logo at one end and the site's logo at the
other. This setting goes in the site's `_config.yml`, not
`_data/config.yml`:

```yaml
site_logo_position: "left"
```

`right` (the default) puts the site's logo on the right, and `left` puts it
on the left, with the Spacefinder logo on the right. The logos are in
`_includes/site-logo.html` and `_includes/spacefinder-logo.html`. The theme's
site logo is a placeholder, so put your own in `_includes/site-logo.html` in
your site, keeping the `<li class="site-logo">` around it.
