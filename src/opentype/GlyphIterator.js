export default class GlyphIterator {
  constructor(glyphs, options) {
    this.glyphs = glyphs;
    // When set, matching stops at glyphs outside this syllable
    this.syllable = null;
    this.reset(options);
  }

  reset(options = {}, index = 0, markFilteringSet = null) {
    this.options = options;
    this.flags = options.flags || {};
    this.markAttachmentType = options.markAttachmentType || 0;
    this.markFilteringSet = markFilteringSet;
    this.index = index;
  }

  get cur() {
    return this.glyphs[this.index] || null;
  }

  shouldIgnore(glyph) {
    // useMarkFilteringSet (lookup flag 0x10) overrides ignoreMarks and
    // markAttachmentType for marks: a mark is considered only if it is in
    // the filtering set, otherwise it is skipped.
    if (this.flags.useMarkFilteringSet && glyph.isMark) {
      return !this.markFilteringSet?.has(glyph.id);
    }
    return (
      (this.flags.ignoreMarks && glyph.isMark) ||
      (this.flags.ignoreBaseGlyphs && glyph.isBase) ||
      (this.flags.ignoreLigatures && glyph.isLigature) ||
      (this.markAttachmentType &&
        glyph.isMark &&
        glyph.markAttachmentType !== this.markAttachmentType)
    );
  }

  move(dir) {
    this.index += dir;
    while (
      0 <= this.index &&
      this.index < this.glyphs.length &&
      this.shouldIgnore(this.glyphs[this.index])
    ) {
      this.index += dir;
    }

    if (0 > this.index || this.index >= this.glyphs.length) {
      return null;
    }

    let glyph = this.glyphs[this.index];
    if (this.syllable && glyph.shaperInfo?.syllable !== this.syllable) {
      return null;
    }

    return glyph;
  }

  next() {
    return this.move(+1);
  }

  prev() {
    return this.move(-1);
  }

  peek(count = 1) {
    let idx = this.index;
    let res = this.increment(count);
    this.index = idx;
    return res;
  }

  peekIndex(count = 1) {
    let idx = this.index;
    this.increment(count);
    let res = this.index;
    this.index = idx;
    return res;
  }

  increment(count = 1) {
    let dir = count < 0 ? -1 : 1;
    count = Math.abs(count);
    let glyph = this.cur;
    while (count--) {
      glyph = this.move(dir);
    }

    return glyph;
  }
}
