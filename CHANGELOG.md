## fontkit changelog

### Unreleased

- Skip default ignorables such as soft hyphens when matching lookups, like HarfBuzz, so kerning and ligatures apply across them, keeping joiners in GSUB only where the shaper's features need them and a combining grapheme joiner only where it blocks mark reordering, and zero the offsets of hidden ones
- Read glyph advance widths and left side bearings from transformed WOFF2 horizontal metrics (#466).
- Keep the rest of the name table when a record uses an unknown platformID, such as the custom platform 4, instead of discarding every name.
- Fix a crash when drawing a COLR layer that is a composite glyph, as in the Twemoji and OpenMoji fonts built with nanoemoji, and the empty layers it left in color glyphs drawn after it.
- Return a WOFF2 glyph that is already loaded from `_getBaseGlyph`, so the layers of a WOFF2 COLR glyph no longer lose their glyph the second time they are read.
- Fix a stack overflow in `bbox` and `render` for glyphs of COLR fonts that have no color record, a crash for COLR version 1 fonts that have only paint records, which now fall back to their outlines, and a crash when subsetting COLR fonts.
- Return a glyph with metrics and an empty path in fonts without outlines, such as bitmap-only emoji fonts, instead of crashing in `layout`.

### [3.1.1] - 15-12-2026

- Fix a crash when reading font metrics from fonts without a post table. Underline position and thickness now default to zero in these fonts.

### [3.1.0] - 15-12-2026

- Limit CFF and CFF2 subroutine nesting to ten levels when parsing glyph outlines
- Limit nested OpenType lookups to prevent excessive processing and stack overflow during substitution and positioning
- Bound character enumeration in cmap formats 4, 12 and 13 to prevent excessive CPU and memory use from malformed ranges
- Add up the gvar deltas of all regions before rounding them, like HarfBuzz and FreeType, so the outlines and subsets of variable TrueType fonts, and the advances of those without an HVAR table such as Skia, are no longer off by a unit or two
- Apply gvar deltas to the phantom points of empty glyphs, like HarfBuzz, so the advances of spaces vary in variable fonts without an HVAR table, such as Skia
- Use the Windows symbol cmap of fonts such as Wingdings like HarfBuzz: prefer it to other cmaps, and map U+0000-U+00FF to U+F000-U+F0FF when the font has no glyph for them, so fonts with only a symbol cmap no longer throw "Could not find a supported cmap table" ([foliojs/pdfkit#1137](https://github.com/foliojs/pdfkit/issues/1137))
- Apply variable-font kerning at the selected weight for pairs stored in GPOS PairSets (#458)
- Classify Indic syllable modifiers like HarfBuzz, so Tamil superscript digits (as in ப்³ரஹ்ம) and the Bengali sandhi mark no longer get a dotted circle after a virama, and a footnote digit after a bindu (as in हैं²) no longer gets one either
- Fix CID-keyed CFF and CFF2 fonts whose Top DICT lists FDSelect before CharStrings, which failed to load their glyphs
- Include quadratic curve extrema that could be missed when computing TrueType glyph bounding boxes
- Apply VVAR adjustments to vertical glyph advances in variable fonts (#424)
- Fix CFF arithmetic, stack and storage operators: they no longer throw a ReferenceError, and sub, div, exch, put, ifelse, index and roll take their operands in the order of the Type 2 charstring format (#450)
- Round the GPOS kerning and anchor deltas of variations to whole units like HarfBuzz
- Round the MVAR deltas of variations to whole units like HarfBuzz, so their ascent, descent and other metrics are whole numbers
- Apply a lookup that a feature lists more than once only once, like HarfBuzz, so kerning is no longer doubled in such fonts
- Fix a crash when gvar stores point numbers as words
- Return glyphs requested without code points without the code points of earlier requests, so layout no longer depends on what was laid out before (#441, #442)
- Ship TypeScript declarations for every entry point, adapted from `@types/fontkit`, which is no longer needed (#439)
- End the second curve of CFF hflex and hflex1 operators at the starting y, so later points are no longer shifted (#437)
- Add support for the STAT table
- Place the bottom phantom point below the top one, so gvar varies vertical advances in the right direction (#421)
- Normalize variation coordinates like HarfBuzz, so FeatureVariations apply at the axis default and on condition boundaries
- Expose the shaped glyph infos on the glyph run, with the features the shaper applied to each glyph
- Limit the length of glyph runs that multiple substitutions can produce to 256 times the input or 65536 glyphs, like HarfBuzz, so fonts can no longer make layout hang with exponentially growing substitutions (#221)
- Apply MVAR deltas to the ascent, descent, line gap, cap height, x-height and underline metrics of variations
- Fix crashes in AAT morx contextual substitution without a mark and ligatures with too few components or components outside the font, like HarfBuzz (#150)

### [3.0.0] - 11-11-2026

- Return null for undecodable PostScript names instead of raw bytes, preventing a crash in PDFKit ([foliojs/pdfkit#1687](https://github.com/foliojs/pdfkit/issues/1687))
- Add `registerShaper` with an optional scripts array overriding static script declarations, and `fontkit/shapers/{ClassName}` entry points with named shaper exports; core uses only `DefaultShaper` until specialized shapers are registered
- Add a Myanmar shaper, ported from HarfBuzz
- Take the end-of-text transition of AAT morx state machines, so rearrangement and contextual substitution can act on the last glyphs like CoreText and HarfBuzz (#144, #147, #151)
- Rearrange glyphs in AAT morx tables only when the marked range holds every glyph the verb moves, like CoreText and HarfBuzz (#142, #143)
- Fix AAT glyph insertion: insert the marked glyph count, set the mark after inserting, skip the inserted glyphs, and limit how many glyphs a font can insert, like HarfBuzz (#171, #172, #173, #174)
- Stop AAT morx state machines that never advance after a bounded number of steps, like HarfBuzz (#175)
- Shape Tai Tham sakot followed by a consonant after vowel signs like HarfBuzz, instead of inserting a dotted circle
- Reverse right-to-left text, kern it in visual order and position its marks like HarfBuzz in fonts without GSUB, GPOS or morx (#39)
- Round HVAR advance deltas to whole units like HarfBuzz, so subsets of fonts with set variations no longer truncate advances such as 851.9999 to 851
- Fix glyphs in subsets of fonts with set variations: write the count of repeated flags at the end of a glyph, flatten composite glyphs, and take the left side bearings from the varied outlines
- Take the ascent, descent and line gap from the typo metrics when the font sets useTypoMetrics, like HarfBuzz, and fix the vhea structure, 16.16 table versions, and boxes of empty glyphs (#305, #306)
- Use non-default variation sequences when the variation selector also has default ones
- Add `fontkit/core` and `fontkit/formats/{format}` entry points with named format exports for explicit format registration, sharing state with the default entries
- Remove the fast-deep-equal runtime dependency
- Decode the names of Windows symbol fonts (encoding ID 0) as UTF-16BE
- Ignore the advances of marks zeroed after GPOS when positioning attached marks
- Position marks like HarfBuzz in fonts without GPOS (#409)
- Fix canonical composition fallback, Arabic mark ordering, and positioning in fonts without GSUB
- Reorder combining marks like HarfBuzz, with its modified combining classes and Arabic modifier marks first
- Fix extra quadratic segments in TrueType contours with off-curve endpoints
- [BREAKING] Browser build is now ESM-only
- [BREAKING] Node build is now ESM-only
- [BREAKING] Node builds now targets Node 22+, Browser build targets Firefox 115+, Safari 16+, Chrome 120+
- Replace cache decorators with specialized lazy caching
- Fix crash when using TrueType font with empty glyphs (#353, #378, #303, #312). Based on #379
- Read hdmx device records at their padded size
- Encode subsets of fonts with set variations (#308)
- Map space and missing code points correctly with a legacy Mac cmap (#394)
- Keep a glyph's variation metrics stable when several composites use it
- Fix repha, pre-base vowel and dotted circle placement in the Universal Shaping Engine
- Return the requested code points for glyphs shared by several code points (#342) (#395)
- Map glyphs back to code points for cmap formats 6 and 10 (#392)
- Fix crash in the Universal Shaping Engine on characters outside a syllable, such as ZWNJ and ZWJ
- Size cmap format 10 glyph indices by entryCount (#391)
- Leave code points mapped to .notdef out of characterSet (#390)
- Fix glyph code point cache after composite decomposition (#387)
- Fix off-diagonal coefficients in composite glyph transforms (#388)
- Continue after the glyphs a lookup matched or inserted instead of applying it to them again (#383)
- Use native decompression lib in node. Replace tiny-inflate by fflate

### [v2.0.4] - 08-09-2024
