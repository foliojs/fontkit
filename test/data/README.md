The fonts in this directory are free and open source fonts used for testing purposes.
The goal is to test as much of fontkit's functionality as possible. The licenses for these
fonts are included in the subfolders for each family, along with the font files themselves.

`symbol-cmap.ttf` is a synthetic fixture made with fontTools' FontBuilder from rectangular glyphs. Its only cmap subtables are a Windows symbol (3,0) format 4 subtable, which maps U+0041, U+F020, U+F041, U+F061, U+F0FF and U+F100 to glyphs of their own, and a format 14 subtable, which maps the variation sequence U+F061 U+FE00 to the distinct glyph `a.symbol.vs`.

`symbol-unicode-cmap.ttf` is a synthetic fixture made the same way. Its Windows symbol (3,0) subtable maps U+F020 and U+F061, and its Windows Unicode (3,1) subtable maps U+0020, U+0061 and U+0062, with U+0061 going to a different glyph than U+F061.

`vertical-advances.ttc` is a synthetic fixture made with fontTools from rectangular glyphs. Its two faces have a weight axis from 400 to 800. The TrueType face uses glyph indices for VVAR advances. The CFF2 face maps A and C to the same delta and B to the opposite delta.

`empty-glyph-variations.ttf` is a synthetic fixture made with fontTools' FontBuilder. It has a weight axis from 400 to 800 and no HVAR table, so its advances come from the gvar phantom points. At wght 800, gvar widens its space, which has no glyph data, by 100 and makes it 50 taller, and widens its no-break space, a 12-byte glyph with no contours, by 60, with a left side bearing of -10. Its en space has a left side bearing of 40 and no gvar data. `empty-glyph-variations.woff2` is the same font compressed with fontTools, which transforms its glyf table.

`PhantomTest/PhantomTest-VF.ttf` is derived from HarfBuzz's SourceSansVariable-Roman.modcomp.ttf without its HVAR table, so its advances come from the gvar phantom points. `PhantomTest/PhantomTest-HVAR-VF.ttf` is the same font with an HVAR table that fontTools' `fontTools.varLib.hvar.add_HVAR` built from those phantom points. It has a vmtx table but no VVAR. Both are under the license in `PhantomTest/OFL.txt`.

`gvar-rounding.ttf` is a synthetic fixture made with fontTools' FontBuilder from rectangular glyphs. It has a weight axis from 400 to 800, a width axis from 100 to 200 and no HVAR table. At wght 800 its glyph a, its right and top phantom points, and the offset of the component e in its composite glyph d move by 4, and at wdth 200 by 1. Its glyph c moves the same way, but only two of its points have deltas, and the other two infer theirs. Its glyph b and its space, which has no glyph data, move only their phantom points: the left one by 1 on each axis, and the right one by 4 at wght 800. The top phantom point of d moves by 4 at wght 800, and its bottom one by 1 on each axis. At wght 800 two points of its glyph f move left by 101, so by 50.5 at wght 600, and its other two move right by 10 in an intermediate region that ends at its peak. Two points of its glyph g move left by 101 in an intermediate region from wght 400 to 800 that peaks at 600, so by 50.5 at wght 500 and 700.

`colr-composite.ttf` is a synthetic fixture made with fontTools' FontBuilder. It is a COLRv0 font with a CPAL palette. Its U+2764 has one layer, `moved`, a composite glyph of the 200-unit `square` offset by (100, 50). Its U+1F498 has two layers, `square` and `moved`. Like the Twemoji and OpenMoji fonts built with nanoemoji, neither layer glyph is in the cmap.

`colr-paint.ttf` and `no-outlines.ttf` are synthetic fixtures made with fontTools' FontBuilder from rectangular glyphs. The first is a COLR version 1 font whose U+2764 has only a paint record, so its table has no base glyph records. The second has no outline table at all, like fonts with only CBDT bitmaps.
