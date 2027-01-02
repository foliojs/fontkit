import * as r from 'restructure';
import { brotliDecompressSync } from '#compression';
import { TTFFont } from './TTFFont';
import TTFGlyph, { Point } from './glyph/TTFGlyph';
import WOFF2Glyph from './glyph/WOFF2Glyph';
import WOFF2Directory from './tables/WOFF2Directory';
import { asciiDecoder } from './utils';

/**
 * Subclass of TTFFont that represents a TTF/OTF font compressed by WOFF2
 * See spec here: http://www.w3.org/TR/WOFF2/
 */
export class WOFF2Font extends TTFFont {
  type = 'WOFF2';

  static probe(buffer) {
    return asciiDecoder.decode(buffer.slice(0, 4)) === 'wOF2';
  }

  _decodeDirectory() {
    this.directory = WOFF2Directory.decode(this.stream);
    this._dataPos = this.stream.pos;
  }

  _decompress() {
    // decompress data and setup table offsets if we haven't already
    if (!this._decompressed) {
      this.stream.pos = this._dataPos;
      let buffer = this.stream.readBuffer(this.directory.totalCompressedSize);

      let decompressedSize = 0;
      for (let tag in this.directory.tables) {
        let entry = this.directory.tables[tag];
        entry.offset = decompressedSize;
        decompressedSize +=
          entry.transformLength != null ? entry.transformLength : entry.length;
      }

      let decompressed = brotliDecompressSync(buffer, decompressedSize);
      if (!decompressed) {
        throw new Error('Error decoding compressed data in WOFF2');
      }

      // A variation reads the directory again (see _createVariation),
      // so a font that has any keeps the file it came in.
      if (this.directory.tables.fvar) {
        this._file = this.stream;
      }

      this.stream = new r.DecodeStream(decompressed);
      this._decompressed = true;
    }
  }

  _createVariation(coords) {
    // By now `this.stream` is the decompressed tables, with no directory in
    // front of them. The directory is read from the file again, and the
    // tables are not decompressed again: the variation reads this font's.
    this._decompress();

    let stream = new r.DecodeStream(this._file.buffer);
    stream.pos = this._directoryPos;

    let font = new this.constructor(stream, coords);
    for (let tag in font.directory.tables) {
      font.directory.tables[tag].offset = this.directory.tables[tag].offset;
    }

    font._file = this._file;
    font.stream = new r.DecodeStream(this.stream.buffer);
    font._decompressed = true;

    // Nor are the glyphs decoded again: WOFF2Glyph moves a copy of each.
    if (this.directory.tables.glyf && this.directory.tables.glyf.transformed) {
      if (!this._transformedGlyphs) {
        this._transformGlyfTable();
      }
      font._transformedGlyphs = this._transformedGlyphs;
    }

    return font;
  }

  _decodeTable(table) {
    this._decompress();
    return super._decodeTable(table);
  }

  _getTableStream(tag) {
    if (tag !== 'hmtx' || this.directory.tables.hmtx?.transformVersion !== 1) {
      return super._getTableStream(tag);
    }

    // WOFF2 stores the advances first and omits one or both bearing arrays.
    // Rebuild the ordinary hmtx layout for the existing table decoder.
    this._decompress();
    let advances = new r.DecodeStream(this.stream.buffer);
    advances.pos = this.directory.tables.hmtx.offset;
    let flags = advances.readUInt8();
    if (flags < 1 || flags > 3) {
      throw new Error('Invalid transformed hmtx flags');
    }

    let numGlyphs = this.numGlyphs;
    let numMetrics = this.hhea.numberOfMetrics;
    let glyf = this.directory.tables.glyf;
    if (glyf.transformed && !this._transformedGlyphs) {
      this._transformGlyfTable();
    }
    let offsets = glyf.transformed ? null : this.loca.offsets;
    let bearings = new r.DecodeStream(advances.buffer);
    bearings.pos = advances.pos + 2 * numMetrics;

    let output = new r.EncodeStream(
      new Uint8Array(2 * (numMetrics + numGlyphs)),
    );
    for (let i = 0; i < numGlyphs; i++) {
      let longMetric = i < numMetrics;
      if (longMetric) {
        output.writeUInt16BE(advances.readUInt16BE());
      }

      let bearing;
      if (!(flags & (longMetric ? 1 : 2))) {
        bearing = bearings.readInt16BE();
      } else if (glyf.transformed) {
        bearing = this._transformedGlyphs[i].xMin;
      } else if (offsets[i] === offsets[i + 1]) {
        bearing = 0;
      } else {
        // The untransformed glyph header starts with numberOfContours, then xMin.
        bearing = advances.view.getInt16(glyf.offset + offsets[i] + 2);
      }
      output.writeInt16BE(bearing);
    }

    return new r.DecodeStream(output.buffer);
  }

  // Override this method to get a glyph and return our
  // custom subclass if there is a glyf table.
  _getBaseGlyph(glyph) {
    if (!this._baseGlyphs[glyph]) {
      if (
        this.directory.tables.glyf &&
        this.directory.tables.glyf.transformed
      ) {
        if (!this._transformedGlyphs) {
          this._transformGlyfTable();
        }
        this._baseGlyphs[glyph] = new WOFF2Glyph(glyph, [], this);
      } else {
        return super._getBaseGlyph(glyph);
      }
    }

    return this._baseGlyphs[glyph];
  }

  _transformGlyfTable() {
    this._decompress();
    this.stream.pos = this.directory.tables.glyf.offset;
    let table = GlyfTable.decode(this.stream);
    let glyphs = [];
    let overlapBitmap =
      table.optionFlags & 1
        ? this.stream.readBuffer((table.numGlyphs + 7) >> 3)
        : null;

    // The bounding boxes stream starts with a bit for each glyph, set for
    // the ones whose box is stored. The rest are computed from the points.
    let bboxBitmap = table.bboxes.readBuffer(
      ((table.numGlyphs + 31) >> 5) << 2,
    );

    for (let index = 0; index < table.numGlyphs; index++) {
      let glyph = { xMin: 0, yMin: 0, xMax: 0, yMax: 0 };
      let nContours = table.nContours.readInt16BE();
      glyph.numberOfContours = nContours;
      let instructionSize = 0;

      if (nContours > 0) {
        // simple glyph
        let nPoints = [];
        let totalPoints = 0;

        for (let i = 0; i < nContours; i++) {
          let r = read255UInt16(table.nPoints);
          totalPoints += r;
          nPoints.push(totalPoints);
        }

        glyph.points = decodeTriplet(table.flags, table.glyphs, totalPoints);
        glyph.endPtsOfContours = nPoints.map((count) => count - 1);
        glyph.overlapSimple = !!(
          overlapBitmap && overlapBitmap[index >> 3] & (0x80 >> (index & 7))
        );
        for (let i = 0; i < nContours; i++) {
          glyph.points[nPoints[i] - 1].endContour = true;
        }

        instructionSize = read255UInt16(table.glyphs);
      } else if (nContours < 0) {
        // composite glyph
        // Decoded as the file has it, whatever this font's coordinates:
        // the glyphs are shared with its variations.
        glyph.compositeOffset = table.composites.pos;
        glyph.haveInstructions = TTFGlyph.prototype._decodeComposite.call(
          { _font: {} },
          glyph,
          table.composites,
        );
        glyph.compositeData = table.composites.buffer.subarray(
          glyph.compositeOffset,
          table.composites.pos,
        );
        if (glyph.haveInstructions) {
          instructionSize = read255UInt16(table.glyphs);
        }
      }

      if (
        table.instructions.pos + instructionSize >
        table.instructions.buffer.length
      ) {
        throw new Error('Invalid WOFF2 glyph instruction length');
      }
      glyph.instructions = table.instructions.readBuffer(instructionSize);

      if (bboxBitmap[index >> 3] & (0x80 >> (index & 7))) {
        glyph.xMin = table.bboxes.readInt16BE();
        glyph.yMin = table.bboxes.readInt16BE();
        glyph.xMax = table.bboxes.readInt16BE();
        glyph.yMax = table.bboxes.readInt16BE();
      } else if (nContours > 0) {
        setBBox(glyph);
      }

      glyphs.push(glyph);
    }

    this._transformedGlyphs = glyphs;
  }
}

// Special class that accepts a length and returns a sub-stream for that data
class Substream {
  constructor(length) {
    this.length = length;
    this._buf = new r.Buffer(length);
  }

  decode(stream, parent) {
    return new r.DecodeStream(this._buf.decode(stream, parent));
  }
}

// This struct represents the entire glyf table
let GlyfTable = new r.Struct({
  reserved: r.uint16,
  optionFlags: r.uint16,
  numGlyphs: r.uint16,
  indexFormat: r.uint16,
  nContourStreamSize: r.uint32,
  nPointsStreamSize: r.uint32,
  flagStreamSize: r.uint32,
  glyphStreamSize: r.uint32,
  compositeStreamSize: r.uint32,
  bboxStreamSize: r.uint32,
  instructionStreamSize: r.uint32,
  nContours: new Substream('nContourStreamSize'),
  nPoints: new Substream('nPointsStreamSize'),
  flags: new Substream('flagStreamSize'),
  glyphs: new Substream('glyphStreamSize'),
  composites: new Substream('compositeStreamSize'),
  bboxes: new Substream('bboxStreamSize'),
  instructions: new Substream('instructionStreamSize'),
});

// Computes the bounding box an encoder left out: that of a simple glyph's
// points, on and off the curve.
function setBBox(glyph) {
  let xMin = Infinity,
    yMin = Infinity,
    xMax = -Infinity,
    yMax = -Infinity;
  for (let point of glyph.points) {
    if (point.x < xMin) {
      xMin = point.x;
    }
    if (point.x > xMax) {
      xMax = point.x;
    }
    if (point.y < yMin) {
      yMin = point.y;
    }
    if (point.y > yMax) {
      yMax = point.y;
    }
  }

  glyph.xMin = xMin;
  glyph.yMin = yMin;
  glyph.xMax = xMax;
  glyph.yMax = yMax;
}

const WORD_CODE = 253;
const ONE_MORE_BYTE_CODE2 = 254;
const ONE_MORE_BYTE_CODE1 = 255;
const LOWEST_U_CODE = 253;

function read255UInt16(stream) {
  let code = stream.readUInt8();

  if (code === WORD_CODE) {
    return stream.readUInt16BE();
  }

  if (code === ONE_MORE_BYTE_CODE1) {
    return stream.readUInt8() + LOWEST_U_CODE;
  }

  if (code === ONE_MORE_BYTE_CODE2) {
    return stream.readUInt8() + LOWEST_U_CODE * 2;
  }

  return code;
}

function withSign(flag, baseval) {
  return flag & 1 ? baseval : -baseval;
}

function decodeTriplet(flags, glyphs, nPoints) {
  let y;
  let x = (y = 0);
  let res = [];

  for (let i = 0; i < nPoints; i++) {
    let dx = 0,
      dy = 0;
    let flag = flags.readUInt8();
    let onCurve = !(flag >> 7);
    flag &= 0x7f;

    if (flag < 10) {
      dx = 0;
      dy = withSign(flag, ((flag & 14) << 7) + glyphs.readUInt8());
    } else if (flag < 20) {
      dx = withSign(flag, (((flag - 10) & 14) << 7) + glyphs.readUInt8());
      dy = 0;
    } else if (flag < 84) {
      var b0 = flag - 20;
      var b1 = glyphs.readUInt8();
      dx = withSign(flag, 1 + (b0 & 0x30) + (b1 >> 4));
      dy = withSign(flag >> 1, 1 + ((b0 & 0x0c) << 2) + (b1 & 0x0f));
    } else if (flag < 120) {
      var b0 = flag - 84;
      dx = withSign(flag, 1 + ((b0 / 12) << 8) + glyphs.readUInt8());
      dy = withSign(
        flag >> 1,
        1 + (((b0 % 12) >> 2) << 8) + glyphs.readUInt8(),
      );
    } else if (flag < 124) {
      var b1 = glyphs.readUInt8();
      let b2 = glyphs.readUInt8();
      dx = withSign(flag, (b1 << 4) + (b2 >> 4));
      dy = withSign(flag >> 1, ((b2 & 0x0f) << 8) + glyphs.readUInt8());
    } else {
      dx = withSign(flag, glyphs.readUInt16BE());
      dy = withSign(flag >> 1, glyphs.readUInt16BE());
    }

    x += dx;
    y += dy;
    res.push(new Point(onCurve, false, x, y));
  }

  return res;
}
