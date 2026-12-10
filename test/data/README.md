The fonts in this directory are free and open source fonts used for testing purposes.
The goal is to test as much of fontkit's functionality as possible. The licenses for these
fonts are included in the subfolders for each family, along with the font files themselves.

`vertical-advances.ttc` is a synthetic fixture made with fontTools from rectangular glyphs. Its two faces have a weight axis from 400 to 800. The TrueType face uses glyph indices for VVAR advances. The CFF2 face maps A and C to the same delta and B to the opposite delta.

`mirrored-variation.ttf` is a synthetic fixture made with fontTools' FontBuilder from rectangular glyphs. It maps U+0633, U+2268, U+2269, U+2329 and U+232A to glyphs of their own, but not U+3008 or U+3009, and its cmap format 14 subtable maps the variation sequence U+2269 U+FE00 to the distinct glyph `uni2269.vs`. Its only layout table is a GSUB `rtlm` feature that swaps `uni2329` and `uni232A`.
