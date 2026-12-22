# Spacefinder

This repository contains a **jekyll theme** version of the UI for the Spacefinder application. It has been built to investigate possibilities for development of the application to make it usable in other higher education contexts.

The original application was developed at the University of Cambridge. The major change made to the original application (https://github.com/cambridge-collection/spacefinder/) is the decoupling of the application into User Interface and server-side components. Here, the data for all spaces is served as JSON files rather than using a data endpoint driven by a server-side application.

For more information about the project, [please visit the documentation site](https://uol-library.github.io/spacefinder/)

An example of the application when populated with data is available in the University of Leeds version of Spacefinder, which is available at https://spacefinder.leeds.ac.uk/ and served from the repository [uol-library/spacefinder.leeds.ac.uk](https://github.com/uol-library/spacefinder.leeds.ac.uk).

## Using the theme

Add `remote_theme: uol-library/spacefinder` to the site's `_config.yml`, then customise:

* **_config.yml**: the site's title, description, links and other settings
* **_data/config.yml**: the map's starting point, the routing mode and the datasets (see the [configuration guide](https://uol-library.github.io/spacefinder/guides/configuration.html))
* **assets/data/**: the datasets, one folder each (see [adding a dataset](https://uol-library.github.io/spacefinder/guides/adding-a-dataset.html))
* **_includes/pages/**: the about page, accessibility statement and privacy statement
* **_includes/favicons.html**: site icons
* **_includes/top-bar.html**: site logo (inline SVG or images)

This repository has two made-up example datasets, cafés and trees, in `examples/`. The [development guide](https://uol-library.github.io/spacefinder/guides/development.html) covers running the theme locally and its tests.

## Icon Font

Spacefinder's icons are in a font, built from the SVG files in `_icons/`: `_icons/coffee.svg` is the class `icon-coffee`. To add, change or remove an icon, change the SVG files and run `npm run icons`, which rebuilds the font (`assets/font/spacefinder.woff2`) and its stylesheet (`assets/css/modules/icons.css`). [_icons/README.md](_icons/README.md) explains how to draw an icon, and where the icons came from.

## Changelog

### 1.0 (22/12/2026)

* refactor of Javascript to use Leaflet 2.0 and ESM
* separation of data from the interface components to allow additional datasets to be loaded into the application
* rework of place data schema to JSON-LD which conforms to schema.org
* folding UI components in HTML into Leaflet Controls to make the full-screen experience more consistent, and embedding in an iframe possible.

### 0.9 (10/1/2023)

* Initial release of code based on the porting of the University of Cambridge Ruby on Rails app to a Single Page Application.

