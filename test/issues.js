import * as fontkit from 'fontkit';
import assert from 'assert';
import * as r from 'restructure';

// Builds a minimal OpenType font whose CFF table holds one glyph for each of
// the given Type 2 charstrings (written as text, e.g. '100 200 rmoveto endchar').
// Glyph 0 is .notdef, so the charstrings start at glyph 1.
function buildCFFFont(charstrings, { local = [], global = [] } = {}) {
  // prettier-ignore
  const operators = {
    rmoveto: [21], hlineto: [6], rlineto: [5], endchar: [14],
    callsubr: [10], return: [11], callgsubr: [29],
    and: [12, 3], or: [12, 4], not: [12, 5], abs: [12, 9], add: [12, 10],
    sub: [12, 11], div: [12, 12], neg: [12, 14], eq: [12, 15],
    drop: [12, 18], put: [12, 20], get: [12, 21], ifelse: [12, 22],
    mul: [12, 24], sqrt: [12, 26], dup: [12, 27], exch: [12, 28],
    index: [12, 29], roll: [12, 30],
  };

  let encode = (text) =>
    text.split(' ').flatMap((token) => {
      if (token in operators) return operators[token];
      let value = Number(token);
      if (value >= -107 && value <= 107) return [value + 139];
      return [28, (value >> 8) & 0xff, value & 0xff];
    });

  let index = (items) => {
    // An empty INDEX is only its count
    if (items.length === 0) return [0, 0];

    let offsets = [1];
    for (let item of items) offsets.push(offsets.at(-1) + item.length);
    // offSize 2 is enough for these small fonts
    return [
      items.length >> 8,
      items.length & 0xff,
      2,
      ...offsets.flatMap((offset) => [offset >> 8, offset & 0xff]),
      ...items.flat(),
    ];
  };

  let int32 = (value) => [
    29,
    (value >> 24) & 0xff,
    (value >> 16) & 0xff,
    (value >> 8) & 0xff,
    value & 0xff,
  ];

  let glyphs = [[14], ...charstrings.map(encode)];
  let name = index([[...'Test'].map((c) => c.charCodeAt(0))]);
  let strings = index([]);
  let gsubrs = index(global.map(encode));
  let charStrings = index(glyphs);
  // Subrs (19) points two bytes past the start of the Private DICT.
  let privateDict = local.length ? [139 + 2, 19] : [];

  // The Top DICT has a fixed length, as its offsets use 5-byte integers:
  // CharStrings (17) and Private DICT (18)
  let header = [1, 0, 4, 2];
  let topDictLength = 2 + 1 + 2 * 2 + 17;
  let charStringsOffset =
    header.length +
    name.length +
    topDictLength +
    strings.length +
    gsubrs.length;
  let privateOffset = charStringsOffset + charStrings.length;
  let topDict = index([
    [
      ...int32(charStringsOffset),
      17,
      ...int32(privateDict.length),
      ...int32(privateOffset),
      18,
    ],
  ]);

  let cff = Uint8Array.from([
    ...header,
    ...name,
    ...topDict,
    ...strings,
    ...gsubrs,
    ...charStrings,
    ...privateDict,
    ...(local.length ? index(local.map(encode)) : []),
  ]);

  let maxp = new Uint8Array(6);
  new DataView(maxp.buffer).setUint32(0, 0x00005000);
  new DataView(maxp.buffer).setUint16(4, glyphs.length);

  let tables = { 'CFF ': cff, maxp };
  let tags = Object.keys(tables);
  let offset = 12 + tags.length * 16;
  let length = tags.reduce((sum, tag) => sum + tables[tag].length, offset);
  let font = new Uint8Array(length);
  let view = new DataView(font.buffer);
  view.setUint32(0, 0x4f54544f); // 'OTTO'
  view.setUint16(4, tags.length);
  tags.forEach((tag, i) => {
    let entry = 12 + i * 16;
    for (let j = 0; j < 4; j++) font[entry + j] = tag.charCodeAt(j);
    view.setUint32(entry + 8, offset);
    view.setUint32(entry + 12, tables[tag].length);
    font.set(tables[tag], offset);
    offset += tables[tag].length;
  });

  return fontkit.create(font);
}

describe('issues', function () {
  describe("#282 - ReferenceError: Cannot access 'c3x' before initialization", function () {
    it('should not throw a ReferenceError', function () {
      let font = fontkit.openSync(
        new URL(
          'data/PlayfairDisplay/PlayfairDisplay-Regular.otf',
          import.meta.url,
        ),
      );

      let glyph = font.getGlyph(5);

      glyph.path;
    });
  });

  describe('#437 - CFF hflex and hflex1 operators', function () {
    it('should end the second curve at the starting y', function () {
      let font = fontkit.openSync(
        new URL(
          'data/PlayfairDisplay/PlayfairDisplay-Regular.otf',
          import.meta.url,
        ),
      );

      // Glyph 33 has a contour whose last curve comes from an hflex/hflex1
      // operator, so the contour has to end where it started.
      let closed = 0;
      let start;
      let last;
      for (let { command, args } of font.getGlyph(33).path.commands) {
        if (command === 'moveTo') {
          start = args;
          last = args;
        } else if (command === 'closePath') {
          if (last[0] === start[0] && last[1] === start[1]) closed++;
        } else {
          last = args.slice(-2);
        }
      }

      assert.strictEqual(closed, 1);
    });
  });

  describe('#353 - reading the cbox of an empty glyph', function () {
    let openFont = () =>
      fontkit.openSync(
        new URL('data/OpenSans/OpenSans-Regular.ttf', import.meta.url),
      );

    let assertEmptyCBox = (cbox) => {
      assert.deepStrictEqual(
        [cbox.minX, cbox.minY, cbox.maxX, cbox.maxY],
        [0, 0, 0, 0],
      );
      assert.strictEqual(cbox.width, 0);
      assert.strictEqual(cbox.height, 0);
      assert.ok(Object.isFrozen(cbox));
    };

    it('should return a zero control box for a space glyph', function () {
      let font = openFont();
      let glyph = font.glyphForCodePoint(0x20);
      assert.strictEqual(
        font.loca.offsets[glyph.id],
        font.loca.offsets[glyph.id + 1],
      );

      assertEmptyCBox(glyph.cbox);
    });

    it('should preserve advances and compute finite metrics for a space glyph', function () {
      let font = openFont();
      let glyph = font.glyphForCodePoint(0x20);
      assert.strictEqual(glyph.advanceWidth, 532);
      // HarfBuzz's vertical advance, from the hhea ascent and descent:
      assert.strictEqual(glyph.advanceHeight, 2789);
      let metrics = glyph._getMetrics();
      assert.strictEqual(metrics.topBearing, 2189);
      assert.ok(Object.values(metrics).every(Number.isFinite));
    });

    it('should handle an empty glyph at the end of the glyf table', function () {
      let font = openFont();
      let glyphId = font.numGlyphs - 1;
      let offsets = font.loca.offsets;
      let end = offsets[glyphId + 1];
      offsets[glyphId] = end;

      // Make the final glyph empty and bound its stream to the glyf table,
      // so reading a header at the final offset would run past the buffer.
      let table = font.directory.tables.glyf;
      let buffer = font.stream.buffer.subarray(
        table.offset,
        table.offset + end,
      );
      let getTableStream = font._getTableStream.bind(font);
      font._getTableStream = (tag) =>
        tag === 'glyf' ? new r.DecodeStream(buffer) : getTableStream(tag);

      let glyph = font.getGlyph(glyphId);
      assertEmptyCBox(glyph.cbox);
      assert.ok(Number.isFinite(glyph.advanceWidth));
      assert.ok(Number.isFinite(glyph.advanceHeight));
      assert.ok(Object.values(glyph._getMetrics()).every(Number.isFinite));
    });
  });

  describe('#154 - Glyph cache issue', function () {
    it('should retain code points after a composite glyph caches a component', function () {
      let font = fontkit.openSync(
        new URL('data/OpenSans/OpenSans-Regular.ttf', import.meta.url),
      );
      let composite = font.layout('ç').glyphs[0];

      composite.path.commands;

      let glyph = font.layout('c').glyphs[0];
      assert.deepEqual(glyph.codePoints, [99]);
    });

    it('should retain code points for composed glyphs', function () {
      let font = fontkit.openSync(
        new URL('data/OpenSans/OpenSans-Regular.ttf', import.meta.url),
      );

      for (let [character, codePoint] of [
        ['ã', 227],
        ['á', 225],
      ]) {
        let glyph = font.layout(character).glyphs[0];
        glyph.path.commands;
        assert.deepEqual(glyph.codePoints, [codePoint]);
      }
    });
  });

  describe('#342 - Glyph cache issue with glyphs shared by several code points', function () {
    let openFont = () =>
      fontkit.openSync(
        new URL('data/NotoSans/NotoKufiArabic-Regular.ttf', import.meta.url),
      );

    it('should keep the code points of each lookup when a glyph is shared', function () {
      let font = openFont();
      assert.equal(
        font.glyphForCodePoint(0x20).id,
        font.glyphForCodePoint(0xa0).id,
      );

      assert.deepEqual(font.layout(' ').glyphs[0].codePoints, [0x20]);
      assert.deepEqual(font.layout('\u00a0').glyphs[0].codePoints, [0xa0]);
      assert.deepEqual(font.layout(' ').glyphs[0].codePoints, [0x20]);
    });

    it('should shape text after laying out a presentation form that shares its glyph', function () {
      let word = '\u0628\u0622\u0628';
      let reference = openFont();
      assert.equal(
        reference.glyphForCodePoint(0x622).id,
        reference.glyphForCodePoint(0xfe81).id,
      );
      let expected = reference.layout(word).glyphs.map((glyph) => glyph.id);

      let font = openFont();
      font.layout('\ufe81');

      let glyphs = font.layout(word).glyphs;
      assert.deepEqual(
        glyphs.map((glyph) => glyph.id),
        expected,
      );
      assert.deepEqual(glyphs[1].codePoints, [0x622]);
    });
  });

  describe('#441, #442 - Glyph cache issue with glyphs requested without code points', function () {
    // Mada decomposes أ into an alef and the hamza mark, which is also the
    // glyph of a standalone U+0654:
    let openFont = () =>
      fontkit.openSync(new URL('data/Mada/Mada-VF.ttf', import.meta.url));
    let alef = 'أ';
    let hamza = 'ٔ';
    let getCodePoints = (font, string) =>
      font.layout(string).glyphs.map((glyph) => glyph.codePoints);
    let expected = getCodePoints(openFont(), alef);

    it('should not take the code points of an earlier layout', function () {
      let font = openFont();
      font.layout(hamza);
      assert.deepEqual(getCodePoints(font, alef), expected);
    });

    it('should not take the code points of a later layout', function () {
      let font = openFont();
      font.layout(alef);
      font.layout(hamza);
      assert.deepEqual(getCodePoints(font, alef), expected);
    });

    it('should return glyphs without code points when none are requested', function () {
      let font = openFont();
      let { id } = font.glyphForCodePoint(0x654);
      assert.deepEqual(font.getGlyph(id).codePoints, []);
      assert.deepEqual(font.getGlyph(id, [0x654]).codePoints, [0x654]);
    });
  });

  describe('#39 - right-to-left text in fonts without GSUB, GPOS or morx', function () {
    // HarfBuzz gives the same glyphs, offsets and advances.
    let layout = (font, string, direction) => {
      let run = font.layout(string, [], undefined, undefined, direction);
      return run.glyphs.map((glyph, i) => {
        let { xAdvance, xOffset, yOffset } = run.positions[i];
        return [glyph.id, xAdvance, xOffset, yOffset];
      });
    };

    describe('order and marks', function () {
      // A subset of Noticia Text Italic, which has no GSUB or GPOS table
      let font = fontkit.openSync(
        new URL(
          'data/FontkitMarkFallbackTest/FontkitMarkFallbackTest-Italic.ttf',
          import.meta.url,
        ),
      );

      it('should reverse the glyphs', function () {
        assert.deepEqual(layout(font, 'abx', 'rtl'), [
          [5, 1019, 0, 0],
          [1, 1117, 0, 0],
          [2, 1158, 0, 0],
        ]);
      });

      it('should position marks from the origin of their base', function () {
        assert.deepEqual(layout(font, 'q\u0323\u0307', 'rtl'), [
          [18, 0, 899, -53],
          [19, 0, 899, -375],
          [3, 1099, 0, 0],
        ]);
      });

      it('should keep left-to-right text in logical order', function () {
        assert.deepEqual(layout(font, 'abx\u0301', 'ltr'), [
          [2, 1158, 0, 0],
          [1, 1117, 0, 0],
          [5, 1019, 0, 0],
          [6, 0, -75, -15],
        ]);
      });
    });

    describe('kerning', function () {
      // None of the other test fonts without layout tables has a kern table,
      // so this is a subset of Noto Kufi Arabic with one kern pair added.
      let font = fontkit.openSync(
        new URL('data/NotoSans/NotoKufiArabic-NoLayout.ttf', import.meta.url),
      );

      it('should kern the glyphs in visual order', function () {
        // The font kerns lam + alef, which is drawn for alef then lam.
        assert.deepEqual(layout(font, 'ال'), [
          [3, 1257, 0, 0],
          [2, 592, 0, 0],
        ]);
        assert.deepEqual(layout(font, 'لا'), [
          [2, 592, 0, 0],
          [3, 1407, 0, 0],
        ]);
      });
    });
  });

  describe('#383 - running out of memory with Libre Barcode EAN13 Text', function () {
    let font = fontkit.openSync(
      new URL(
        'data/LibreBarcodeEAN13Text/LibreBarcodeEAN13Text-Regular.ttf',
        import.meta.url,
      ),
    );

    it('should lay out an EAN-13 code', function () {
      assert.equal(font.layout('123456789012').glyphs.length, 17);
    });

    it('should lay out an EAN-8 code', function () {
      assert.deepEqual(
        font.layout('12345670').glyphs.map((glyph) => glyph.name),
        [
          'lt.below.quiet',
          'guard.normal.ean8',
          'one.ean8.setA',
          'two.ean8.setA',
          'three.ean8.setA',
          'four.ean8.setA',
          'guard.centre.ean8',
          'five.ean8.setC',
          'six.ean8.setC',
          'seven.ean8.setC',
          'zero.ean8.setC',
          'guard.normal.ean8',
          'gt.below.quiet',
        ],
      );
    });
  });

  describe('#175 - infinite loop in a morx state machine', function () {
    it('should stop a machine that never advances', function () {
      // MORX-24 from Unicode text-rendering-tests substitutes A by B, B by C,
      // and so on back to A, without ever advancing.
      let font = fontkit.openSync(
        new URL('data/fonttest/TestMORXTwentyfour.ttf', import.meta.url),
      );

      assert.equal(font.layout('ABCDE').glyphs.length, 5);
    });
  });

  describe('#171, #172, #173 - AAT glyph insertion', function () {
    let openFont = (file) =>
      fontkit.openSync(new URL(`data/fonttest/${file}`, import.meta.url));

    // MORX-29 to MORX-33 and MORX-35 from Unicode text-rendering-tests
    let cases = [
      [
        'TestMORXTwentynine.ttf',
        'PQRMMXXMMYYAZZ',
        'P Q R M M X X M I N S M Y Y A Z Z',
      ],
      [
        'TestMORXTwentynine.ttf',
        'PQRMMXXMMYYBZZ',
        'P Q R M M X X M M I N S Y Y B Z Z',
      ],
      [
        'TestMORXTwentynine.ttf',
        'PQRMMXXMMYYCZZ',
        'P Q R M M X X M M Y Y I N S C Z Z',
      ],
      [
        'TestMORXTwentynine.ttf',
        'PQRMMXXMMYYDZZ',
        'P Q R M M X X M M Y Y D I N S Z Z',
      ],
      [
        'TestMORXTwentynine.ttf',
        'PQRMMXXXAYYAZZ',
        'P Q R M I N S I N S M X X X A Y Y A Z Z',
      ],
      [
        'TestMORXTwentynine.ttf',
        'PQRMMXXXAYYBZZ',
        'P Q R M I I N S N S M X X X A Y Y B Z Z',
      ],
      [
        'TestMORXTwentynine.ttf',
        'PQRMMXXXBYYAZZ',
        'P Q R M I N S M I N S X X X B Y Y A Z Z',
      ],
      [
        'TestMORXTwentynine.ttf',
        'PQRMMXXXBYYBZZ',
        'P Q R M M I N S I N S X X X B Y Y B Z Z',
      ],
      ['TestMORXThirtyone.ttf', 'XXAYYAZZ', 'I N I N S S X X A Y Y A Z Z'],
      ['TestMORXThirtyone.ttf', 'XXAYYBYY', 'I N S I N S X X A Y Y B Y Y'],
      ['TestMORXThirtyone.ttf', 'XXBYYAZZ', 'X I I N S N S X B Y Y A Z Z'],
      ['TestMORXThirtyone.ttf', 'XXBYYBZZ', 'X I N I N S S X B Y Y B Z Z'],
      ['TestMORXThirtyone.ttf', 'MPQRAXYZA', 'I N S M I N S P Q R A X Y Z A'],
      ['TestMORXThirtyone.ttf', 'MPQRAXYZB', 'I N S M P I N S Q R A X Y Z B'],
      ['TestMORXThirtyone.ttf', 'MPQRBXYZA', 'M I N S I N S P Q R B X Y Z A'],
      ['TestMORXThirtyone.ttf', 'MPQRBXYZB', 'M I N S P I N S Q R B X Y Z B'],
      ['TestMORXThirtytwo.ttf', 'A', 'I N S A'],
      ['TestMORXThirtytwo.ttf', 'XAY', 'I N S X A Y'],
      ['TestMORXThirtytwo.ttf', 'B', 'B I N S'],
      ['TestMORXThirtytwo.ttf', 'XBY', 'X I N S B Y'],
      ['TestMORXThirtythree.ttf', 'ha', 'h a h a'],
      ['TestMORXThirtythree.ttf', 'haha', 'h a h a h a h a'],
      ['TestMORXThirtythree.ttf', 'ah', 'a h'],
      ['TestMORXThirtyfive.ttf', 'A', 'A B C E'],
      ['TestMORXThirtyfive.ttf', 'XAY', 'X A B C E Y'],
    ];

    for (let [file, text, expected] of cases) {
      it(`should lay out ${text} with ${file}`, function () {
        let glyphs = openFont(file).layout(text).glyphs;
        assert.equal(glyphs.map((glyph) => glyph.name).join(' '), expected);
      });
    }
  });

  describe('#174 - running out of memory with AAT glyph insertion', function () {
    this.timeout(10000);

    let openFont = (file) =>
      fontkit.openSync(new URL(`data/fonttest/${file}`, import.meta.url));

    it('should limit the glyphs inserted by nine insertion subtables', function () {
      // MORX-34 from Unicode text-rendering-tests inserts ten glyphs for
      // every glyph in each of nine subtables.
      let glyphs = openFont('TestMORXThirtyfour.ttf').layout('ha').glyphs;
      assert(glyphs.length <= 65536);
    });

    it('should stop inserting glyphs without advancing', function () {
      // MORX-36 from Unicode text-rendering-tests keeps inserting glyphs
      // after the current one without advancing.
      let glyphs = openFont('TestMORXThirtysix.ttf').layout('A').glyphs;
      assert(glyphs.length <= 65536);
    });
  });

  describe('#142 - morx rearrangement without a marked range', function () {
    it('should leave the glyphs unchanged', function () {
      // MORX-3 from Unicode text-rendering-tests runs every rearrangement
      // verb before any glyph has been marked.
      let font = fontkit.openSync(
        new URL('data/fonttest/TestMORXThree.ttf', import.meta.url),
      );

      for (let digit of ['3', '4', '8', '⓯']) {
        assert.deepEqual(
          font
            .layout(`ABXCD${digit}`)
            .glyphs.slice(0, 5)
            .map((glyph) => glyph.name),
          ['A', 'B', 'X', 'C', 'D'],
        );
      }
    });
  });

  describe('#143 - morx rearrangement underflow', function () {
    it('should not move glyphs outside the marked range', function () {
      // MORX-5 from Unicode text-rendering-tests marks a range shorter than
      // the glyphs each rearrangement verb moves.
      let font = fontkit.openSync(
        new URL('data/fonttest/TestMORXFour.ttf', import.meta.url),
      );

      for (let text of ['PQRAXYZ3', 'PQRAXYZ⓬', 'PQRABXYZ⓬', 'PQRABCXYZ⓯']) {
        assert.deepEqual(
          font
            .layout(text)
            .glyphs.slice(0, -1)
            .map((glyph) => glyph.name),
          [...text.slice(0, -1)],
        );
      }
    });
  });

  describe('#144 - morx rearrangement at the end of the text', function () {
    it('should take the end-of-text transition', function () {
      // MORX-10 and MORX-11 from Unicode text-rendering-tests rearrange the
      // last glyphs in their end-of-text transitions.
      let ten = fontkit.openSync(
        new URL('data/fonttest/TestMORXTen.ttf', import.meta.url),
      );
      let eleven = fontkit.openSync(
        new URL('data/fonttest/TestMORXEleven.ttf', import.meta.url),
      );

      assert.equal(
        ten
          .layout('ABABAB')
          .glyphs.map((glyph) => glyph.name)
          .join(''),
        'ABABBA',
      );
      assert.equal(
        eleven
          .layout('BABBAABX')
          .glyphs.map((glyph) => glyph.name)
          .join(''),
        'BABBAXAB',
      );
    });
  });

  describe('#147 - morx rearrangement with DontAdvance at the end of the text', function () {
    it('should rearrange the glyphs once', function () {
      // MORX-17 from Unicode text-rendering-tests sets DontAdvance in its
      // end-of-text transition.
      let font = fontkit.openSync(
        new URL('data/fonttest/TestMORXSeventeen.ttf', import.meta.url),
      );

      assert.deepEqual(
        font.layout('AB').glyphs.map((glyph) => glyph.name),
        ['B', 'A'],
      );
    });
  });

  describe('#151 - morx contextual substitution at the end of the text', function () {
    it('should substitute the marked and last glyphs', function () {
      // MORX-20 from Unicode text-rendering-tests substitutes glyphs in its
      // end-of-text transitions, but only once a glyph was marked.
      let font = fontkit.openSync(
        new URL('data/fonttest/TestMORXTwenty.ttf', import.meta.url),
      );

      let cases = {
        ABCDE: ['A', 'B', 'C.alt', 'D', 'E.alt1'],
        ABC: ['A', 'B', 'C.alt'],
        ABE: ['A', 'B.alt', 'E.alt1'],
        AE: ['A.alt', 'E.alt1'],
        EE: ['E', 'E'],
        A: ['A.alt'],
        E: ['E'],
      };

      for (let [text, names] of Object.entries(cases)) {
        assert.deepEqual(
          font.layout(text).glyphs.map((glyph) => glyph.name),
          names,
          text,
        );
      }
    });
  });

  describe('#221 - billion laughs attack with GSUB', function () {
    it('should stop multiple substitutions at a length limit', function () {
      // GSUB-3 from Unicode text-rendering-tests has nine lookups that each
      // replace an o between two l's by olololololololololo.
      let font = fontkit.openSync(
        new URL('data/fonttest/TestGSUBThree.ttf', import.meta.url),
      );

      let { glyphs } = font.layout('lol');
      assert.ok(glyphs.length > 3);
      assert.ok(glyphs.length <= 65536);
    });
  });

  describe('#150 - TypeError with AAT contextual substitution without a mark', function () {
    // MORX-19 from Unicode text-rendering-tests substitutes the marked glyph
    // without setting a mark, so the first glyph is marked.
    let font = fontkit.openSync(
      new URL('data/fonttest/TestMORXEighteen.ttf', import.meta.url),
    );
    let layout = (text) =>
      font
        .layout(text)
        .glyphs.map((glyph) => glyph.name)
        .join(' ');

    it('should substitute the first glyph', function () {
      assert.equal(layout('ACDE'), 'A.alt C D.alt1 E');
      assert.equal(layout('D'), 'D.alt');
    });
  });

  describe('AAT ligature stack underflow and overflow', function () {
    // MORX-41 from Unicode text-rendering-tests makes a ligature of the last
    // two components when it sees c, whatever is on the stack.
    let font = fontkit.openSync(
      new URL('data/fonttest/TestMORXFourtyone.ttf', import.meta.url),
    );
    let layout = (text) =>
      font
        .layout(text)
        .glyphs.map((glyph) => glyph.name)
        .join(' ');

    it('should make ligatures', function () {
      assert.equal(layout('ac'), 'a_c');
      assert.equal(layout('bc'), 'b_c');
    });

    it('should leave the glyphs when the stack has too few components', function () {
      assert.equal(layout('cc'), 'c c');
    });

    it('should stop at components outside the font', function () {
      assert.equal(layout('abcc'), 'a b_c c');
    });
  });
  describe('#450 - CFF arithmetic, stack and storage operators', function () {
    // Each charstring moves to (100, 200) and draws lines from the values the
    // operators leave on the stack. The operands are pushed in the order they
    // are written, so the first value popped is the last operand (Adobe
    // Technical Note #5177, The Type 2 Charstring Format).
    // prettier-ignore
    let cases = [
      ['80 30 sub hlineto', 'M100 200L150 200Z'],
      ['90 30 div hlineto', 'M100 200L103 200Z'],
      ['30 neg hlineto', 'M100 200L70 200Z'],
      ['-30 abs hlineto', 'M100 200L130 200Z'],
      ['80 30 add hlineto', 'M100 200L210 200Z'],
      ['3 10 mul hlineto', 'M100 200L130 200Z'],
      ['900 sqrt hlineto', 'M100 200L130 200Z'],
      ['1 1 and 30 mul hlineto', 'M100 200L130 200Z'],
      ['0 1 or 30 mul hlineto', 'M100 200L130 200Z'],
      ['0 not 30 mul hlineto', 'M100 200L130 200Z'],
      ['7 7 eq 30 mul hlineto', 'M100 200L130 200Z'],
      ['80 30 drop hlineto', 'M100 200L180 200Z'],
      ['30 dup rlineto', 'M100 200L130 230Z'],
      ['80 30 exch rlineto', 'M100 200L130 280Z'],
      ['80 3 put 3 get hlineto', 'M100 200L180 200Z'],
      ['80 30 0 1 ifelse hlineto', 'M100 200L180 200Z'],
      ['80 30 1 0 ifelse hlineto', 'M100 200L130 200Z'],
      ['80 30 0 index rlineto hlineto', 'M100 200L180 230L210 230Z'],
      ['80 30 1 index rlineto hlineto', 'M100 200L180 230L260 230Z'],
      ['80 30 -1 index rlineto hlineto', 'M100 200L180 230L210 230Z'],
      ['80 30 2 1 roll rlineto', 'M100 200L130 280Z'],
      ['10 80 30 2 1 roll rlineto hlineto', 'M100 200L110 230L190 230Z'],
      ['80 30 20 3 -1 roll rlineto hlineto', 'M100 200L130 220L210 220Z'],
    ];

    let font = buildCFFFont(
      cases.map(([ops]) => `100 200 rmoveto ${ops} endchar`),
    );

    cases.forEach(([ops, expected], i) => {
      it(`should draw ${ops}`, function () {
        assert.equal(font.getGlyph(i + 1).path.toSVG(), expected);
      });
    });
  });

  describe('CFF subroutine nesting', function () {
    // With a bias of 107, operand -107 calls the first subroutine.
    let global = Array.from(
      { length: 9 },
      (_, i) => `${i + 1 - 107} callgsubr return`,
    );
    global.push('10 hlineto return');
    let font = buildCFFFont(
      [
        '0 0 rmoveto -107 callgsubr -107 callgsubr endchar',
        '0 0 rmoveto -107 callsubr endchar',
      ],
      { global, local: ['-107 callgsubr return'] },
    );

    it('should allow ten nested calls and reset depth on return', function () {
      assert.equal(font.getGlyph(1).path.toSVG(), 'M0 0L10 0L20 0Z');
    });

    it('should reject an eleventh call across local and global subroutines', function () {
      assert.throws(
        () => font.getGlyph(2).path,
        /CFF subroutine nesting too deep/,
      );
    });
  });

  describe('CFF FDSelect before CharStrings in the Top DICT', function () {
    // FDSelect format 0 has one FD index per glyph, counted from the
    // CharStrings INDEX, but only ROS has to come first in the Top DICT
    // (Adobe Technical Note #5176, sections 18 and 19). This subset of
    // Noto Sans CJK JP, made by pyftsubset, lists FDSelect before CharStrings.
    let font = fontkit.openSync(
      new URL(
        'data/NotoSansCJK/NotoSansCJKjp-Regular-subset.otf',
        import.meta.url,
      ),
    );

    it('should read the FD index of each glyph', function () {
      let cff = font['CFF '];
      assert.deepEqual(
        [0, 1, 2, 3].map((gid) => cff.fdForGlyph(gid)),
        [1, 0, 2, 2],
      );
    });

    it('should draw the glyphs', function () {
      let glyph = font.getGlyph(1);
      assert.equal(
        glyph.path.toSVG(),
        'M273 -56L341 2C279 75 189 166 117 224L52 167C123 109 209 23 273 -56Z',
      );
      assert.deepEqual(
        [glyph.bbox.minX, glyph.bbox.minY, glyph.bbox.maxX, glyph.bbox.maxY],
        [52, -56, 341, 224],
      );
    });

    it('should subset the font', function () {
      let glyph = font.glyphForCodePoint(0x4fae);
      let subset = font.createSubset();
      subset.includeGlyph(glyph);

      let stream = new r.DecodeStream(subset.encode());
      let CFFFont = font['CFF '].constructor;
      let CFFGlyph = glyph.constructor;
      let cff = new CFFFont(stream);
      let subsetGlyph = new CFFGlyph(1, [], { stream, 'CFF ': cff });
      assert.equal(subsetGlyph.path.toSVG(), glyph.path.toSVG());
      assert.deepEqual(cff.topDict.FDSelect.fds, [0, 1]);
    });

    it('should read the FD index of each glyph in CFF2', function () {
      // prettier-ignore
      let cff2 = Uint8Array.from([
        2, 0, 5, 0, 20, // header with a 20-byte Top DICT
        29, 0, 0, 0, 29, 12, 37, // FDSelect at offset 29
        29, 0, 0, 0, 33, 17, // CharStrings at offset 33
        29, 0, 0, 0, 42, 12, 36, // FDArray at offset 42
        0, 0, 0, 0, // empty Global Subr INDEX
        0, 1, 0, 2, // FDSelect format 0 with 3 glyphs
        0, 0, 0, 3, 1, 1, 1, 1, 1, // CharStrings INDEX with 3 empty glyphs
        0, 0, 0, 3, 1, 1, 4, 7, 10, // Font DICT INDEX with 3 Font DICTs
        139, 139, 18, 139, 139, 18, 139, 139, 18, // each with an empty Private
      ]);

      let CFFFont = buildCFFFont([])['CFF '].constructor;
      let cff = new CFFFont(new r.DecodeStream(cff2));
      assert.deepEqual(
        [0, 1, 2].map((gid) => cff.fdForGlyph(gid)),
        [1, 0, 2],
      );
    });
  });

  describe('#176 - morx logical and reverse processing order', function () {
    // MORX-37 to MORX-40 from Unicode text-rendering-tests test the four
    // combinations of the Logical (bit 28) and Backwards (bit 30) coverage
    // flags on both LTR ("AB", "BA") and RTL ("אב", "בא") text.
    let cases = [
      [
        'layout order (MORX-37)',
        'TestMORXThirtyseven.ttf',
        {
          AB: 'A.alt B.alt',
          BA: 'B A',
          אב: 'uni05D1 uni05D0',
          בא: 'uni05D0.alt uni05D1.alt',
        },
      ],
      [
        'logical order (MORX-38)',
        'TestMORXThirtyeight.ttf',
        {
          AB: 'A.alt B.alt',
          BA: 'B A',
          אב: 'uni05D1.alt uni05D0.alt',
          בא: 'uni05D0 uni05D1',
        },
      ],
      [
        'reverse layout order (MORX-39)',
        'TestMORXThirtynine.ttf',
        {
          AB: 'A B',
          BA: 'B.alt A.alt',
          אב: 'uni05D1.alt uni05D0.alt',
          בא: 'uni05D0 uni05D1',
        },
      ],
      [
        'reverse logical order (MORX-40)',
        'TestMORXForty.ttf',
        {
          AB: 'A B',
          BA: 'B.alt A.alt',
          אב: 'uni05D1 uni05D0',
          בא: 'uni05D0.alt uni05D1.alt',
        },
      ],
    ];

    for (let [label, file, expected] of cases) {
      it(`should process contextual substitutions in ${label}`, function () {
        let font = fontkit.openSync(
          new URL(`data/fonttest/${file}`, import.meta.url),
        );
        for (let [text, names] of Object.entries(expected)) {
          assert.equal(
            font
              .layout(text)
              .glyphs.map((glyph) => glyph.name)
              .join(' '),
            names,
            text,
          );
        }
      });
    }

    it('should process logical-order ligatures in right-to-left runs', function () {
      let font = fontkit.openSync(
        new URL('data/fonttest/TestMORXFourtyone.ttf', import.meta.url),
      );
      font.morx.chains[0].subtables[0].coverage = 0x300000; // Logical | AllDirections

      let run = font.layout('abc', [], undefined, undefined, 'rtl');
      assert.deepEqual(
        run.glyphs.map((glyph) => glyph.name),
        ['b_c', 'a'],
      );
      assert.deepEqual(run.glyphs[0].codePoints, [0x62, 0x63]);
      assert.deepEqual(run.glyphs[1].codePoints, [0x61]);
    });

    it('should process rearrangements in logical and reverse orders', function () {
      let openWithCoverage = (coverage) => {
        let font = fontkit.openSync(
          new URL('data/fonttest/TestMORXTen.ttf', import.meta.url),
        );
        font.morx.chains[0].subtables[0].coverage = coverage;
        return font;
      };
      let layout = (font, text, direction) =>
        font
          .layout(text, [], undefined, undefined, direction)
          .glyphs.map((glyph) => glyph.name)
          .join('');

      // Logical order on RTL ABABAB: logical ABABAB -> ABABBA, visually ABBABA.
      assert.equal(
        layout(openWithCoverage(0x300000), 'ABABAB', 'rtl'),
        'ABBABA',
      );
      // Reverse layout order on LTR BABABA: reversed ABABAB -> ABABBA, back to ABBABA.
      assert.equal(
        layout(openWithCoverage(0x600000), 'BABABA', 'ltr'),
        'ABBABA',
      );
      // Reverse logical order on RTL BABABA: visual ABABAB -> ABABBA.
      assert.equal(
        layout(openWithCoverage(0x700000), 'BABABA', 'rtl'),
        'ABABBA',
      );
    });

    it('should process insertions in logical and reverse orders like HarfBuzz', function () {
      let openWithCoverage = (coverage) => {
        let font = fontkit.openSync(
          new URL('data/fonttest/TestMORXThirtytwo.ttf', import.meta.url),
        );
        font.morx.chains[0].subtables[0].coverage = coverage;
        return font;
      };
      let layout = (font, text, direction) =>
        font
          .layout(text, [], undefined, undefined, direction)
          .glyphs.map((glyph) => glyph.name)
          .join(' ');

      assert.equal(
        layout(openWithCoverage(0x300000), 'XAY', 'rtl'),
        'Y A X S N I',
      );
      assert.equal(
        layout(openWithCoverage(0x600000), 'XBY', 'ltr'),
        'X B S N I Y',
      );
      assert.equal(
        layout(openWithCoverage(0x700000), 'XAY', 'rtl'),
        'I N S Y A X',
      );
    });
  });
});
