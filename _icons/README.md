# Icons

The icon font (`assets/font/spacefinder.woff2`) and its stylesheet
(`assets/css/modules/icons.css`) are built from the SVG files in this
folder. Each file is one icon: `coffee.svg` is the class `icon-coffee`.

## Adding, changing or removing an icon

1. Add, replace or delete the SVG file here.
2. Run `npm run icons`, which rebuilds the font and `icons.css`, and
   updates `codepoints.json`.
3. Run `npm run test:icons`, which checks that the icon codes written into
   the other stylesheets are all in the font.
4. Commit the SVG, `codepoints.json`, the font and `icons.css`.

Don't edit `icons.css`: change `template.css` here instead, and run
`npm run icons`.

`codepoints.json` gives each icon its character in the font. An icon keeps
its code when others are added or removed, so stylesheets that use a code
directly (`content: '\e80d'`) keep working. A new icon gets the first free
code from `e800`. To rename an icon, rename its file and its entry in
`codepoints.json`, so that it keeps its code.

## Drawing an icon

- Draw it on a canvas 1000 units high: `viewBox="0 0 <width> 1000"`. The
  width can be anything (most icons are 1000), and is the icon's width in
  the font.
- The text baseline is 850 units down, so the icon lines up with text if it
  fills the canvas from top to bottom.
- Use filled shapes in one colour. Strokes, colours, gradients, clipping and
  masks are ignored. In Inkscape, use **Path > Stroke to Path** to turn
  strokes into shapes, and **Path > Object to Path** for text.
- If a hole in a shape comes out filled in, reverse the direction of the
  hole's path (**Path > Reverse** in Inkscape).

## Where the icons came from

Most of the icons were drawn for Spacefinder. These came from other icon
fonts, through Fontello, which was used to make the font before this build:

| Icon font | Licence | Icons |
|---|---|---|
| [Font Awesome](https://fontawesome.com/), © 2016 Dave Gandy | [SIL Open Font License](https://openfontlicense.org/) | `direction`, `heartbeat`, `sort-name-down`, `sort-name-up`, `universal-access`, `user` |
| [Entypo](http://www.entypo.com/), © 2012 Daniel Bruce | [SIL Open Font License](https://openfontlicense.org/) | `address`, `facebook-squared`, `info-circled`, `instagram`, `linkedin`, `pinterest`, `twitter` |
| [Iconic](https://github.com/iconic/open-iconic), © 2012 P.J. Onori | [SIL Open Font License](https://openfontlicense.org/) | `email`, `resize-full`, `resize-small` |
| [MFG Labs](http://www.mfglabs.com/) | [SIL Open Font License](https://openfontlicense.org/) | `link` |
| [Maki](https://github.com/mapbox/maki), © Mapbox | [BSD](https://github.com/mapbox/maki/blob/main/LICENSE.txt) | `tree` |

The about page (`_includes/pages/about.md`) credits these icon fonts.
