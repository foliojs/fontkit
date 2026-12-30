import { binarySearch } from './utils';
import { getEncoding, getEncodingMapping } from './encodings';
import { cache } from './cache';
import { range } from './utils';

function appendRange(codes, start, end) {
  // cmap ranges are ordered. Never expand overlapping code points twice.
  if (codes.length) {
    start = Math.max(start, codes[codes.length - 1] + 1);
  }

  end = Math.min(end, 0x10ffff);
  for (let code = start; code <= end; code++) {
    codes.push(code);
  }
}

export default class CmapProcessor {
  constructor(cmapTable, fontPage = 0) {
    this.encoding = null;

    // Glyph ids found so far by code point, since shaping looks up each
    // character of a text more than once. Missing ones are left out, so that
    // checking many code points for support doesn't grow this.
    this._glyphIDs = new Map();

    // Prefer a Windows symbol cmap like HarfBuzz. Symbol fonts map their
    // characters to U+F000-U+F0FF, which are also reachable from
    // U+0000-U+00FF unless the font has a Windows 3.1 font page.
    this.cmap = this.findSubtable(cmapTable, [[3, 0]]);
    this.symbolPUA = this.cmap !== null && fontPage === 0;

    // Then attempt to find a Unicode cmap
    if (!this.cmap) {
      this.cmap = this.findSubtable(cmapTable, [
        // 32-bit subtables
        [3, 10],
        [0, 6],
        [0, 4],

        // 16-bit subtables
        [3, 1],
        [0, 3],
        [0, 2],
        [0, 1],
        [0, 0],
      ]);
    }

    // If not unicode cmap was found, take the first table with a supported encoding.
    if (!this.cmap) {
      for (let cmap of cmapTable.tables) {
        let encoding = getEncoding(
          cmap.platformID,
          cmap.encodingID,
          cmap.table.language - 1,
        );
        let mapping = getEncodingMapping(encoding);
        if (mapping) {
          this.cmap = cmap.table;
          this.encoding = mapping;
        }
      }
    }

    if (!this.cmap) {
      throw new Error('Could not find a supported cmap table');
    }

    this.uvs = this.findSubtable(cmapTable, [[0, 5]]);
    if (this.uvs && this.uvs.version !== 14) {
      this.uvs = null;
    }
  }

  findSubtable(cmapTable, pairs) {
    for (let [platformID, encodingID] of pairs) {
      for (let cmap of cmapTable.tables) {
        if (cmap.platformID === platformID && cmap.encodingID === encodingID) {
          return cmap.table;
        }
      }
    }

    return null;
  }

  lookup(codepoint, variationSelector) {
    // If there is no Unicode cmap in this font, we need to re-encode
    // the codepoint in the encoding that the cmap supports.
    if (this.encoding) {
      // ASCII is shared by all supported legacy encodings. Other code points
      // have no glyph unless the encoding can represent them.
      if (codepoint >= 0x80) {
        codepoint = this.encoding.get(codepoint);
        if (!codepoint) {
          return 0;
        }
      }

      // Otherwise, try to get a Unicode variation selector for this codepoint if one is provided.
    } else if (variationSelector) {
      let gid = this.getVariationSelector(codepoint, variationSelector);
      if (gid) {
        return gid;
      }
    }

    let gid = this._glyphIDs.get(codepoint);
    if (gid !== undefined) {
      return gid;
    }

    gid = this._lookupCode(codepoint);
    if (gid === 0 && this.symbolPUA && codepoint <= 0xff) {
      gid = this._lookupCode(0xf000 + codepoint);
    }

    if (gid !== 0) {
      this._glyphIDs.set(codepoint, gid);
    }

    return gid;
  }

  // Maps a code in the selected cmap subtable to a glyph id, or 0 if unmapped
  _lookupCode(codepoint) {
    let cmap = this.cmap;
    switch (cmap.version) {
      case 0:
        return cmap.codeMap.get(codepoint) || 0;

      case 4: {
        let min = 0;
        let max = cmap.segCount - 1;
        while (min <= max) {
          let mid = (min + max) >> 1;

          if (codepoint < cmap.startCode.get(mid)) {
            max = mid - 1;
          } else if (codepoint > cmap.endCode.get(mid)) {
            min = mid + 1;
          } else {
            let rangeOffset = cmap.idRangeOffset.get(mid);
            let gid;

            if (rangeOffset === 0) {
              gid = codepoint + cmap.idDelta.get(mid);
            } else {
              let index =
                rangeOffset / 2 +
                (codepoint - cmap.startCode.get(mid)) -
                (cmap.segCount - mid);
              gid = cmap.glyphIndexArray.get(index) || 0;
              if (gid !== 0) {
                gid += cmap.idDelta.get(mid);
              }
            }

            return gid & 0xffff;
          }
        }

        return 0;
      }

      case 8:
        throw new Error('TODO: cmap format 8');

      case 6:
      case 10:
        return cmap.glyphIndices.get(codepoint - cmap.firstCode) || 0;

      case 12:
      case 13: {
        let min = 0;
        let max = cmap.nGroups - 1;
        while (min <= max) {
          let mid = (min + max) >> 1;
          let group = cmap.groups.get(mid);

          if (codepoint < group.startCharCode) {
            max = mid - 1;
          } else if (codepoint > group.endCharCode) {
            min = mid + 1;
          } else {
            if (cmap.version === 12) {
              return group.glyphID + (codepoint - group.startCharCode);
            } else {
              return group.glyphID;
            }
          }
        }

        return 0;
      }

      case 14:
        throw new Error('TODO: cmap format 14');

      default:
        throw new Error(`Unknown cmap format ${cmap.version}`);
    }
  }

  getVariationSelector(codepoint, variationSelector) {
    if (!this.uvs) {
      return 0;
    }

    let selectors = this.uvs.varSelectors.toArray();
    let i = binarySearch(selectors, (x) => variationSelector - x.varSelector);
    if (i === -1) {
      return 0;
    }

    let sel = selectors[i];

    // A sequence in the default UVS table uses the glyph from the regular cmap
    if (
      sel.defaultUVS &&
      binarySearch(sel.defaultUVS, (x) =>
        codepoint < x.startUnicodeValue
          ? -1
          : codepoint > x.startUnicodeValue + x.additionalCount
            ? +1
            : 0,
      ) !== -1
    ) {
      return 0;
    }

    if (sel.nonDefaultUVS) {
      i = binarySearch(sel.nonDefaultUVS, (x) => codepoint - x.unicodeValue);
      if (i !== -1) {
        return sel.nonDefaultUVS[i].glyphID;
      }
    }

    return 0;
  }

  getCharacterSet() {
    // Codes that map to glyph 0 (.notdef) are not supported characters
    return this._getCodes().filter((code) => this._lookupCode(code) !== 0);
  }

  _getCodes() {
    let cmap = this.cmap;
    switch (cmap.version) {
      case 0:
        return range(0, cmap.codeMap.length);

      case 4: {
        let res = [];
        for (let i = 0; i < cmap.segCount; i++) {
          appendRange(res, cmap.startCode.get(i), cmap.endCode.get(i));
        }

        return res;
      }

      case 8:
        throw new Error('TODO: cmap format 8');

      case 6:
      case 10:
        return range(cmap.firstCode, cmap.firstCode + cmap.glyphIndices.length);

      case 12:
      case 13: {
        let res = [];
        for (let i = 0; i < cmap.nGroups; i++) {
          let group = cmap.groups.get(i);
          appendRange(res, group.startCharCode, group.endCharCode);
        }

        return res;
      }

      case 14:
        throw new Error('TODO: cmap format 14');

      default:
        throw new Error(`Unknown cmap format ${cmap.version}`);
    }
  }

  codePointsForGlyph(gid) {
    let cmap = this.cmap;
    switch (cmap.version) {
      case 0: {
        let res = [];
        for (let i = 0; i < 256; i++) {
          if (cmap.codeMap.get(i) === gid) {
            res.push(i);
          }
        }

        return res;
      }

      case 4: {
        let res = [];
        let next = 0;
        for (let i = 0; i < cmap.segCount; i++) {
          let end = cmap.endCode.get(i);
          let start = cmap.startCode.get(i);
          let rangeOffset = cmap.idRangeOffset.get(i);
          let delta = cmap.idDelta.get(i);

          // Keep the original segment start for glyph array offsets.
          for (let c = Math.max(start, next); c <= end; c++) {
            let g = 0;
            if (rangeOffset === 0) {
              g = c + delta;
            } else {
              let index = rangeOffset / 2 + (c - start) - (cmap.segCount - i);
              g = cmap.glyphIndexArray.get(index) || 0;
              if (g !== 0) {
                g += delta;
              }
            }

            if ((g & 0xffff) === gid) {
              res.push(c);
            }
          }
          if (start <= end) {
            next = Math.max(next, end + 1);
          }
        }

        return res;
      }

      case 6:
      case 10: {
        let res = [];
        for (let i = 0; i < cmap.glyphIndices.length; i++) {
          if (cmap.glyphIndices.get(i) === gid) {
            res.push(cmap.firstCode + i);
          }
        }

        return res;
      }

      case 12: {
        let res = [];
        for (let group of cmap.groups.toArray()) {
          if (
            gid >= group.glyphID &&
            gid <= group.glyphID + (group.endCharCode - group.startCharCode)
          ) {
            res.push(group.startCharCode + (gid - group.glyphID));
          }
        }

        return res;
      }

      case 13: {
        let res = [];
        for (let i = 0; i < cmap.nGroups; i++) {
          let group = cmap.groups.get(i);
          if (gid === group.glyphID) {
            appendRange(res, group.startCharCode, group.endCharCode);
          }
        }

        return res;
      }

      default:
        throw new Error(`Unknown cmap format ${cmap.version}`);
    }
  }
}

cache(CmapProcessor, {
  getCharacterSet: 'once',
  codePointsForGlyph: 'key',
});
