# Original DynaGeo toolbar icons

These icons are adapted from the DynaGeo Delphi project by Roland Mechling. The
original project includes the GNU General Public License, version 3; its license
text is included in this directory. Most icons are the normal-state halves of
32-pixel toolbar glyphs embedded in `MainWin.dfm`. The Select hand comes from
`Viewer/BMP/HAND.BMP`. Background pixels were made transparent and the hand was
resized. Where this web app has no exact original command, a related original
icon is reused. See `scripts/extract_legacy_icons.py` for the complete mapping
and reproducible extraction steps.

The app uses color-separated SVG paths generated from these extracted bitmaps
with `python3 scripts/vectorize_legacy_icons.py`. This step requires Pillow and
Potrace. The generated SVGs are in `assets/legacy-icons-svg/` and are subject to
the same original project license.
