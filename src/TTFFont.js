import * as r from 'restructure';
import { cache } from './cache';
import { logErrors, defaultLanguage } from './core';
import Directory from './tables/directory';
import tables from './tables';
import CmapProcessor from './CmapProcessor';
import LayoutEngine from './layout/LayoutEngine';
import Glyph from './glyph/Glyph';
import TTFGlyph from './glyph/TTFGlyph';
import CFFGlyph from './glyph/CFFGlyph';
import SBIXGlyph from './glyph/SBIXGlyph';
import COLRGlyph from './glyph/COLRGlyph';
import GlyphVariationProcessor from './glyph/GlyphVariationProcessor';
import TTFSubset from './subset/TTFSubset';
import CFFSubset from './subset/CFFSubset';
import BBox from './glyph/BBox';
import { asciiDecoder } from './utils';

/**
 * This is the base class for all SFNT-based font formats in fontkit.
 * It supports TrueType, and PostScript glyphs, and several color glyph formats.
 */
export class TTFFont {
  type = 'TTF';

  static probe(buffer) {
    let format = asciiDecoder.decode(buffer.slice(0, 4));
    return (
      format === 'true' ||
      format === 'OTTO' ||
      format === String.fromCharCode(0, 1, 0, 0)
    );
  }

  constructor(stream, variationCoords = null) {
    this.defaultLanguage = null;
    this.stream = stream;
    this.variationCoords = variationCoords;

    this._directoryPos = this.stream.pos;
    this._tables = {};
    this._glyphs = {};
    this._baseGlyphs = {};
    this._glyphsByCharacters = {};
    this._decodeDirectory();

    // define properties for each table to lazily parse
    for (let tag in this.directory.tables) {
      let table = this.directory.tables[tag];
      if (tables[tag] && table.length > 0) {
        Object.defineProperty(this, tag, {
          get: this._getTable.bind(this, table),
        });
      }
    }
  }

  setDefaultLanguage(lang = null) {
    this.defaultLanguage = lang;
  }

  _getTable(table) {
    if (!(table.tag in this._tables)) {
      try {
        this._tables[table.tag] = this._decodeTable(table);
      } catch (e) {
        if (logErrors) {
          console.error(`Error decoding table ${table.tag}`);
          console.error(e.stack);
        }
      }
    }

    return this._tables[table.tag];
  }

  _getTableStream(tag) {
    let table = this.directory.tables[tag];
    if (table) {
      this.stream.pos = table.offset;
      return this.stream;
    }

    return null;
  }

  _decodeDirectory() {
    return (this.directory = Directory.decode(this.stream, {
      _startOffset: 0,
    }));
  }

  _decodeTable(table) {
    let pos = this.stream.pos;

    let stream = this._getTableStream(table.tag);
    let result = tables[table.tag].decode(stream, this, table.length);

    this.stream.pos = pos;
    return result;
  }

  _getMetrics() {
    // Like HarfBuzz, use the typo metrics only when the font asks for them,
    // and vary each metric by its MVAR delta, whichever table it comes from
    let { 'OS/2': os2, hhea, post } = this;
    let deltas = this._metricsVariationAdjustments;
    let vary = (value, valueTag) => value + (deltas[valueTag] ?? 0);
    let { ascent, descent, lineGap } = os2?.fsSelection.useTypoMetrics
      ? {
          ascent: os2.typoAscender,
          descent: os2.typoDescender,
          lineGap: os2.typoLineGap,
        }
      : hhea;
    ascent = Math.abs(vary(ascent, 'hasc'));
    return {
      ascent,
      descent: -Math.abs(vary(descent, 'hdsc')),
      lineGap: vary(lineGap, 'hlgp'),
      capHeight: os2 ? vary(os2.capHeight, 'cpht') : ascent,
      xHeight: os2 ? vary(os2.xHeight, 'xhgt') : 0,
      underlinePosition: post ? vary(post.underlinePosition, 'undo') : 0,
      underlineThickness: post ? vary(post.underlineThickness, 'unds') : 0,
    };
  }

  /**
   * Gets a string from the font's `name` table
   * `lang` is a BCP-47 language code.
   * @return {string}
   */
  getName(key, lang = this.defaultLanguage || defaultLanguage) {
    let record = this.name && this.name.records[key];
    if (record) {
      // Attempt to retrieve the entry, depending on which translation is available:
      return (
        record[lang] ||
        record[this.defaultLanguage] ||
        record[defaultLanguage] ||
        record['en'] ||
        record[Object.keys(record)[0]] || // Seriously, ANY language would be fine
        null
      );
    }

    return null;
  }

  /**
   * The unique PostScript name for this font, e.g. "Helvetica-Bold"
   * Returns null if the name is missing or cannot be decoded.
   * @type {string|null}
   */
  get postscriptName() {
    let name = this.getName('postscriptName');
    return typeof name === 'string' ? name : null;
  }

  /**
   * The font's full name, e.g. "Helvetica Bold"
   * @type {string}
   */
  get fullName() {
    return this.getName('fullName');
  }

  /**
   * The font's family name, e.g. "Helvetica"
   * @type {string}
   */
  get familyName() {
    return this.getName('fontFamily');
  }

  /**
   * The font's sub-family, e.g. "Bold".
   * @type {string}
   */
  get subfamilyName() {
    return this.getName('fontSubfamily');
  }

  /**
   * The font's copyright information
   * @type {string}
   */
  get copyright() {
    return this.getName('copyright');
  }

  /**
   * The font's version number
   * @type {string}
   */
  get version() {
    return this.getName('version');
  }

  /**
   * The font’s [ascender](https://en.wikipedia.org/wiki/Ascender_(typography))
   * @type {number}
   */
  get ascent() {
    return this._getMetrics().ascent;
  }

  /**
   * The font’s [descender](https://en.wikipedia.org/wiki/Descender)
   * @type {number}
   */
  get descent() {
    return this._getMetrics().descent;
  }

  /**
   * The amount of space that should be included between lines
   * @type {number}
   */
  get lineGap() {
    return this._getMetrics().lineGap;
  }

  /**
   * The offset from the normal underline position that should be used
   * @type {number}
   */
  get underlinePosition() {
    return this._getMetrics().underlinePosition;
  }

  /**
   * The weight of the underline that should be used
   * @type {number}
   */
  get underlineThickness() {
    return this._getMetrics().underlineThickness;
  }

  /**
   * If this is an italic font, the angle the cursor should be drawn at to match the font design
   * @type {number}
   */
  get italicAngle() {
    return this.post.italicAngle;
  }

  /**
   * The height of capital letters above the baseline.
   * See [here](https://en.wikipedia.org/wiki/Cap_height) for more details.
   * @type {number}
   */
  get capHeight() {
    return this._getMetrics().capHeight;
  }

  /**
   * The height of lower case letters in the font.
   * See [here](https://en.wikipedia.org/wiki/X-height) for more details.
   * @type {number}
   */
  get xHeight() {
    return this._getMetrics().xHeight;
  }

  /**
   * The number of glyphs in the font.
   * @type {number}
   */
  get numGlyphs() {
    return this.maxp.numGlyphs;
  }

  /**
   * The size of the font’s internal coordinate grid
   * @type {number}
   */
  get unitsPerEm() {
    return this.head.unitsPerEm;
  }

  /**
   * The font’s bounding box, i.e. the box that encloses all glyphs in the font.
   * @type {BBox}
   */
  get bbox() {
    return Object.freeze(
      new BBox(this.head.xMin, this.head.yMin, this.head.xMax, this.head.yMax),
    );
  }

  get _cmapProcessor() {
    return new CmapProcessor(this.cmap, this._getFontPage());
  }

  // The Windows 3.1 font page in the high byte of fsSelection, which only
  // version 0 OS/2 tables have. fsSelection is decoded as named bits, so the
  // raw value is read here.
  _getFontPage() {
    if (this['OS/2']?.version !== 0) {
      return 0;
    }

    let stream = this._getTableStream('OS/2');
    stream.pos += 62;
    return stream.readUInt16BE() & 0xff00;
  }

  /**
   * An array of all of the unicode code points supported by the font.
   * @type {number[]}
   */
  get characterSet() {
    return this._cmapProcessor.getCharacterSet();
  }

  /**
   * Returns whether there is glyph in the font for the given unicode code point.
   *
   * @param {number} codePoint
   * @return {boolean}
   */
  hasGlyphForCodePoint(codePoint) {
    return !!this._cmapProcessor.lookup(codePoint);
  }

  /**
   * Maps a single unicode code point to a Glyph object.
   * Does not perform any advanced substitutions (there is no context to do so).
   *
   * @param {number} codePoint
   * @return {Glyph}
   */
  glyphForCodePoint(codePoint) {
    return this.getGlyph(this._cmapProcessor.lookup(codePoint), [codePoint]);
  }

  /**
   * Returns an array of Glyph objects for the given string.
   * This is only a one-to-one mapping from characters to glyphs.
   * For most uses, you should use font.layout (described below), which
   * provides a much more advanced mapping supporting AAT and OpenType shaping.
   *
   * @param {string} string
   * @return {Glyph[]}
   */
  glyphsForString(string) {
    let glyphs = [];
    let len = string.length;
    let idx = 0;
    let last = -1;
    let state = -1;

    while (idx <= len) {
      let code = 0;
      let nextState = 0;

      if (idx < len) {
        // Decode the next codepoint from UTF 16
        code = string.charCodeAt(idx++);
        if (0xd800 <= code && code <= 0xdbff && idx < len) {
          let next = string.charCodeAt(idx);
          if (0xdc00 <= next && next <= 0xdfff) {
            idx++;
            code = ((code & 0x3ff) << 10) + (next & 0x3ff) + 0x10000;
          }
        }

        // Compute the next state: 1 if the next codepoint is a variation selector, 0 otherwise.
        nextState =
          (0xfe00 <= code && code <= 0xfe0f) ||
          (0xe0100 <= code && code <= 0xe01ef)
            ? 1
            : 0;
      } else {
        idx++;
      }

      if (state === 0 && nextState === 1) {
        // Variation selector following normal codepoint.
        glyphs.push(
          this.getGlyph(this._cmapProcessor.lookup(last, code), [last, code]),
        );
      } else if (state === 0 && nextState === 0) {
        // Normal codepoint following normal codepoint.
        glyphs.push(this.glyphForCodePoint(last));
      }

      last = code;
      state = nextState;
    }

    return glyphs;
  }

  get _layoutEngine() {
    return new LayoutEngine(this);
  }

  /**
   * Returns a GlyphRun object, which includes an array of Glyphs and GlyphPositions for the given string.
   *
   * @param {string} string
   * @param {string[]} [userFeatures]
   * @param {string} [script]
   * @param {string} [language]
   * @param {string} [direction]
   * @return {GlyphRun}
   */
  layout(string, userFeatures, script, language, direction) {
    return this._layoutEngine.layout(
      string,
      userFeatures,
      script,
      language,
      direction,
    );
  }

  /**
   * Returns an array of strings that map to the given glyph id.
   * @param {number} gid - glyph id
   */
  stringsForGlyph(gid) {
    return this._layoutEngine.stringsForGlyph(gid);
  }

  /**
   * An array of all [OpenType feature tags](https://www.microsoft.com/typography/otspec/featuretags.htm)
   * (or mapped AAT tags) supported by the font.
   * The features parameter is an array of OpenType feature tags to be applied in addition to the default set.
   * If this is an AAT font, the OpenType feature tags are mapped to AAT features.
   *
   * @type {string[]}
   */
  get availableFeatures() {
    return this._layoutEngine.getAvailableFeatures();
  }

  getAvailableFeatures(script, language) {
    return this._layoutEngine.getAvailableFeatures(script, language);
  }

  // A font with both glyf and CFF outlines uses the ones its sfntVersion names.
  get _hasCFFOutlines() {
    let { tables, tag, flavor } = this.directory;
    if (!tables['CFF '] && !tables.CFF2) {
      return false;
    }

    return !tables.glyf || tag === 'OTTO' || flavor === 0x4f54544f;
  }

  // Returns the outline glyph. Color glyphs have the same ids and draw with
  // these, so the two are cached separately.
  _getBaseGlyph(glyph) {
    if (!this._baseGlyphs[glyph]) {
      if (this._hasCFFOutlines) {
        this._baseGlyphs[glyph] = new CFFGlyph(glyph, [], this);
      } else if (this.directory.tables.glyf) {
        this._baseGlyphs[glyph] = new TTFGlyph(glyph, [], this);
      } else {
        // Fonts with only bitmaps have no outlines, but still have metrics:
        this._baseGlyphs[glyph] = new Glyph(glyph, [], this);
      }
    }

    return this._baseGlyphs[glyph];
  }

  /**
   * Returns a glyph object for the given glyph id.
   * You can pass the array of code points this glyph represents for
   * your use later, and it will be stored in the glyph object.
   *
   * @param {number} glyph
   * @param {number[]} characters
   * @return {Glyph}
   */
  getGlyph(glyph, characters = []) {
    // Cache each glyph without code points, and once per set of code points
    // requested for it, so a glyph never carries those of an earlier caller:
    if (!this._glyphs[glyph]) {
      if (this.directory.tables.sbix) {
        this._glyphs[glyph] = new SBIXGlyph(glyph, [], this);
      } else if (this.directory.tables.COLR && this.directory.tables.CPAL) {
        this._glyphs[glyph] = new COLRGlyph(glyph, [], this);
      } else {
        this._glyphs[glyph] = this._getBaseGlyph(glyph);
      }
    }

    let base = this._glyphs[glyph];
    return characters.length > 0
      ? this._getGlyphForCharacters(base, characters)
      : base;
  }

  _getGlyphForCharacters(base, characters) {
    let key = base.id + ':' + characters.join(',');
    if (!this._glyphsByCharacters[key]) {
      this._glyphsByCharacters[key] = new base.constructor(
        base.id,
        characters,
        this,
      );
    }

    return this._glyphsByCharacters[key];
  }

  /**
   * Returns a Subset for this font.
   * @return {Subset}
   */
  createSubset() {
    if (this.directory.tables['CFF ']) {
      return new CFFSubset(this);
    }

    return new TTFSubset(this);
  }

  /**
   * Returns an object describing the available variation axes
   * that this font supports. Keys are setting tags, and values
   * contain the axis name, range, and default value.
   *
   * @type {object}
   */
  get variationAxes() {
    let res = {};
    if (!this.fvar) {
      return res;
    }

    for (let axis of this.fvar.axis) {
      res[axis.axisTag.trim()] = {
        name: axis.name.en,
        min: axis.minValue,
        default: axis.defaultValue,
        max: axis.maxValue,
      };
    }

    return res;
  }

  /**
   * Returns an object describing the named variation instances
   * that the font designer has specified. Keys are variation names
   * and values are the variation settings for this instance.
   *
   * @type {object}
   */
  get namedVariations() {
    let res = {};
    if (!this.fvar) {
      return res;
    }

    for (let instance of this.fvar.instance) {
      let settings = {};
      for (let i = 0; i < this.fvar.axis.length; i++) {
        let axis = this.fvar.axis[i];
        settings[axis.axisTag.trim()] = instance.coord[i];
      }

      res[instance.name.en] = settings;
    }

    return res;
  }

  /**
   * Returns a new font with the given variation settings applied.
   * Settings can either be an instance name, or an object containing
   * variation tags as specified by the `variationAxes` property.
   *
   * @param {object} settings
   * @return {TTFFont}
   */
  getVariation(settings) {
    if (!(
      this.directory.tables.fvar &&
      ((this.directory.tables.gvar && this.directory.tables.glyf) ||
        this.directory.tables.CFF2)
    )) {
      throw new Error(
        'Variations require a font with the fvar, gvar and glyf, or CFF2 tables.',
      );
    }

    if (typeof settings === 'string') {
      settings = this.namedVariations[settings];
    }

    if (typeof settings !== 'object') {
      throw new Error(
        'Variation settings must be either a variation name or settings object.',
      );
    }

    // normalize the coordinates
    let coords = this.fvar.axis.map((axis, i) => {
      let axisTag = axis.axisTag.trim();
      if (axisTag in settings) {
        return Math.max(
          axis.minValue,
          Math.min(axis.maxValue, settings[axisTag]),
        );
      } else {
        return axis.defaultValue;
      }
    });

    let font = this._createVariation(coords);
    font._tables = this._tables;

    return font;
  }

  /**
   * Creates the font `getVariation` returns: this font, read again from the
   * same data, at the given coordinates. A subclass whose data is not an
   * sfnt at `_directoryPos` — a WOFF2, which decompresses it — overrides this.
   *
   * @private
   */
  _createVariation(coords) {
    let stream = new r.DecodeStream(this.stream.buffer);
    stream.pos = this._directoryPos;

    // The same class, so that a font in a container reads its directory,
    // and its tables, the way the container holds them.
    return new this.constructor(stream, coords);
  }

  get _variationProcessor() {
    if (!this.fvar) {
      return null;
    }

    let variationCoords = this.variationCoords;

    // Ignore if no variation coords and not CFF2
    if (!variationCoords && !this.CFF2) {
      return null;
    }

    if (!variationCoords) {
      variationCoords = this.fvar.axis.map((axis) => axis.defaultValue);
    }

    return new GlyphVariationProcessor(this, variationCoords);
  }

  /**
   * Returns the metrics variation adjustments for this font.
   *
   * @see {@link https://learn.microsoft.com/en-us/typography/opentype/spec/mvar}
   *
   * @return {Object<string, number>} An object where the keys are value tags and the values are the corresponding adjustments.
   */
  get _metricsVariationAdjustments() {
    if (!this.MVAR || !this._variationProcessor) {
      return {};
    }

    let deltas = {};

    for (let record of this.MVAR.valueRecords) {
      let valueTag = record.valueTag;
      // Metrics are whole units, so round the delta like HarfBuzz does.
      deltas[valueTag] = Math.round(
        this._variationProcessor.getDelta(
          this.MVAR.itemVariationStore,
          record.deltaSetOuterIndex,
          record.deltaSetInnerIndex,
        ),
      );
    }

    return deltas;
  }

  // Standardized format plugin API
  getFont(name) {
    return this.getVariation(name);
  }
}

cache(TTFFont, {
  bbox: 'once',
  _cmapProcessor: 'once',
  characterSet: 'once',
  _layoutEngine: 'once',
  variationAxes: 'once',
  namedVariations: 'once',
  _variationProcessor: 'once',
  _metricsVariationAdjustments: 'once',
  _getMetrics: 'once',
});
