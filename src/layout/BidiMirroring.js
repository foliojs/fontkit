import mirroring from '../opentype/shapers/generated/mirroring.js';

// Maps code points to their Bidi_Mirroring_Glyph
const MIRRORING = new Map(mirroring);

/**
 * Returns the character that mirrors a glyph's character in right-to-left
 * text, e.g. a right parenthesis for a left one (UAX #9 rule L4), or 0 if
 * there is none or the font has no glyph for it, like HarfBuzz.
 */
export function getMirror(font, glyph) {
  let [codePoint, variationSelector, ...rest] = glyph.codePoints;
  if (
    rest.length > 0 ||
    (variationSelector != null && !isVariationSelector(variationSelector))
  ) {
    return 0;
  }

  let mirror = MIRRORING.get(codePoint);
  return mirror && font._cmapProcessor.lookup(mirror) ? mirror : 0;
}

/**
 * Returns the glyph for the mirror of a glyph's character, followed by its
 * variation selector if it has one. The glyph keeps the original code
 * points, so text extraction still reports the original character.
 */
export function getMirroredGlyph(font, glyph, mirror) {
  let id = font._cmapProcessor.lookup(mirror, glyph.codePoints[1]);
  return font.getGlyph(id, glyph.codePoints);
}

// The variation selectors that glyphsForString maps with their base
function isVariationSelector(codePoint) {
  return (
    (0xfe00 <= codePoint && codePoint <= 0xfe0f) ||
    (0xe0100 <= codePoint && codePoint <= 0xe01ef)
  );
}
