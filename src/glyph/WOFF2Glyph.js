import TTFGlyph from './TTFGlyph';
import BBox from './BBox';

/**
 * Represents a TrueType glyph in the WOFF2 format, which compresses glyphs differently.
 */
export default class WOFF2Glyph extends TTFGlyph {
  type = 'WOFF2';

  _decode() {
    // We have to decode in advance (in WOFF2Font), so just return the pre-decoded data.
    let glyph = this._font._transformedGlyphs[this.id];
    if (!glyph || !this._font._variationProcessor) {
      return glyph;
    }

    // A variation moves a copy of it: the decoded data is the font's, and
    // that of every other variation of it.
    let varied = Object.assign({}, glyph);
    if (glyph.numberOfContours > 0) {
      varied.points = glyph.points.map((point) => point.copy());
    } else if (glyph.numberOfContours < 0) {
      // composite glyph
      varied.components = glyph.components.map((component) =>
        Object.assign({}, component),
      );
    }

    this._applyVariation(varied);
    return varied;
  }

  _getCBox(internal) {
    // Like a TTFGlyph, a varied glyph measures its path. Otherwise, and when
    // decoding a variation asks for the box it starts from, the box is the
    // control box decoded with the glyph: stored in the font, or computed
    // from its points.
    if (this._font._variationProcessor && !internal) {
      return this.path.cbox;
    }

    let glyph = this._font._transformedGlyphs[this.id];
    if (!glyph) {
      // A glyph id past the end of the font has nothing decoded, so, like
      // a TTFGlyph without data, it has an empty box.
      return Object.freeze(new BBox(0, 0, 0, 0));
    }

    return Object.freeze(
      new BBox(glyph.xMin, glyph.yMin, glyph.xMax, glyph.yMax),
    );
  }
}
