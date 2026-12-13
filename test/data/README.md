The fonts in this directory are free and open source fonts used for testing purposes.
The goal is to test as much of fontkit's functionality as possible. The licenses for these
fonts are included in the subfolders for each family, along with the font files themselves.

`symbol-cmap.ttf` is a synthetic fixture made with fontTools' FontBuilder from rectangular glyphs. Its only cmap subtables are a Windows symbol (3,0) format 4 subtable, which maps U+0041, U+F020, U+F041, U+F061, U+F0FF and U+F100 to glyphs of their own, and a format 14 subtable, which maps the variation sequence U+F061 U+FE00 to the distinct glyph `a.symbol.vs`.

`symbol-unicode-cmap.ttf` is a synthetic fixture made the same way. Its Windows symbol (3,0) subtable maps U+F020 and U+F061, and its Windows Unicode (3,1) subtable maps U+0020, U+0061 and U+0062, with U+0061 going to a different glyph than U+F061.

`vertical-advances.ttc` is a synthetic fixture made with fontTools from rectangular glyphs. Its two faces have a weight axis from 400 to 800. The TrueType face uses glyph indices for VVAR advances. The CFF2 face maps A and C to the same delta and B to the opposite delta.

`empty-glyph-variations.ttf` is a synthetic fixture made with fontTools' FontBuilder. It has a weight axis from 400 to 800 and no HVAR table, so its advances come from the gvar phantom points. At wght 800, gvar widens its space, which has no glyph data, by 100 and makes it 50 taller, and widens its no-break space, a 12-byte glyph with no contours, by 60, with a left side bearing of -10. Its en space has a left side bearing of 40 and no gvar data. `empty-glyph-variations.woff2` is the same font compressed with fontTools, which transforms its glyf table.

`mirrored-variation.ttf` is a synthetic fixture made with fontTools' FontBuilder from rectangular glyphs. It maps U+0633, U+2268, U+2269, U+2329 and U+232A to glyphs of their own, but not U+3008 or U+3009, and its cmap format 14 subtable maps the variation sequence U+2269 U+FE00 to the distinct glyph `uni2269.vs`. Its only layout table is a GSUB `rtlm` feature that swaps `uni2329` and `uni232A`.
