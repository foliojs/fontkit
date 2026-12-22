import * as fontkit from 'fontkit';
import assert from 'assert';

describe('opentype', function () {
  let font = fontkit.openSync(
    new URL('data/SourceSansPro/SourceSansPro-Regular.otf', import.meta.url),
  );

  it('featureParams nameID of stylistic set should be 257', function () {
    assert.equal(font.GSUB.featureList[150].feature.featureParams.nameID, 257);
  });

  it('featureParams version of stylistic set should be 0', function () {
    assert.equal(font.GSUB.featureList[150].feature.featureParams.version, 0);
  });

  it('featureParams should be null of aalt opentype feature', function () {
    assert.equal(font.GSUB.featureList[1].feature.featureParams, null);
  });

  describe('nested lookup limits', function () {
    let font;
    beforeEach(function () {
      font = fontkit.openSync(
        new URL(
          'data/SourceSansPro/SourceSansPro-Regular.otf',
          import.meta.url,
        ),
      );
    });

    // Each row lists the nested lookups of a format 3 context matching "a".
    // An index past the last row selects a single substitution or adjustment.
    function installLookups(kind, rows) {
      let processor = font._layoutEngine.engine[kind + 'Processor'];
      let feature = kind === 'GSUB' ? 'liga' : 'kern';
      let coverage = { version: 1, glyphs: [font.glyphForCodePoint(97).id] };
      let flags = { flags: {} };
      let lookups = rows.map((targets) => ({
        lookupType: kind === 'GSUB' ? 5 : 7,
        flags,
        subTables: [
          {
            version: 3,
            glyphCount: 1,
            coverages: [coverage],
            lookupRecords: targets.map((lookupListIndex) => ({
              sequenceIndex: 0,
              lookupListIndex,
            })),
          },
        ],
      }));
      lookups.push({
        lookupType: 1,
        flags,
        subTables: [
          { version: 1, coverage, deltaGlyphID: 1, value: { xAdvance: 10 } },
        ],
      });

      let calls = 0;
      processor.lookupsForFeatures = (tags) =>
        tags.includes(feature) ? [{ feature, lookup: lookups[0] }] : [];
      processor.table.lookupList.get = (index) => {
        calls++;
        return lookups[index];
      };
      return () => calls;
    }

    function branchingLookups() {
      let rows = Array.from({ length: 17 }, (_, i) => [i + 1, i + 1]);
      rows.push([]); // Leave the glyph unchanged so both branches always match.
      return rows;
    }

    for (let kind of ['GSUB', 'GPOS']) {
      it(`should limit self-referencing ${kind} lookups per glyph`, function () {
        let calls = installLookups(kind, [[0]]);
        font.layout('aa');
        assert.equal(calls(), 2 * 64);
      });

      it(`should limit mutually recursive ${kind} lookups`, function () {
        let calls = installLookups(kind, [[1], [0]]);
        font.layout('a');
        assert.equal(calls(), 64);
      });

      it(`should bound branching ${kind} lookups`, function () {
        let calls = installLookups(kind, branchingLookups());
        font.layout('a');
        assert.ok(calls() > 64 && calls() <= 65536);
      });
    }

    it('should share the budget across processors and reset it for each run', function () {
      installLookups('GSUB', branchingLookups());
      let calls = installLookups('GPOS', [[1], [2]]);
      font.layout('a');
      assert.equal(calls(), 0);

      let run = font.layout('a', { liga: false });
      assert.equal(calls(), 2);
      assert.equal(run.positions[0].xAdvance, run.glyphs[0].advanceWidth + 10);
    });

    it('should only try lookups on glyphs that can start them', function () {
      installLookups('GSUB', []);
      let processor = font._layoutEngine.engine.GSUBProcessor;
      let { applyLookup } = processor;
      let calls = 0;
      processor.applyLookup = function (...args) {
        calls++;
        return applyLookup.apply(this, args);
      };

      let [a, z] = [97, 122].map((c) => font.glyphForCodePoint(c).id);
      let run = font.layout('azaz');
      assert.deepEqual(
        run.glyphs.map((glyph) => glyph.id),
        [a + 1, z, a + 1, z],
      );
      assert.equal(calls, 2);
    });

    it('should still apply valid nested substitutions', function () {
      installLookups('GSUB', [[1], [2]]);
      let run = font.layout('a');
      assert.equal(run.glyphs[0].id, font.glyphForCodePoint(97).id + 1);
    });
  });
});
