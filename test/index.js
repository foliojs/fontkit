import * as fontkit from 'fontkit';
import assert from 'assert';
import { readFileSync } from 'fs';
import { gzipSync } from 'zlib';

describe('fontkit', function () {
  it('should open a font asynchronously', async () => {
    let font = await fontkit.open(
      new URL('data/OpenSans/OpenSans-Regular.ttf', import.meta.url),
    );
    assert.equal(font.type, 'TTF');
  });

  it('should open a font synchronously', function () {
    let font = fontkit.openSync(
      new URL('data/OpenSans/OpenSans-Regular.ttf', import.meta.url),
    );
    return assert.equal(font.type, 'TTF');
  });

  it('should open fonts of different formats', function () {
    let font = fontkit.openSync(
      new URL('data/OpenSans/OpenSans-Regular.ttf', import.meta.url),
    );
    assert.equal(font.type, 'TTF');

    font = fontkit.openSync(
      new URL('data/SourceSansPro/SourceSansPro-Regular.otf', import.meta.url),
    );
    assert.equal(font.type, 'TTF');

    font = fontkit.openSync(
      new URL('data/NotoSans/NotoSans.ttc', import.meta.url),
    );
    assert.equal(font.type, 'TTC');

    font = fontkit.openSync(
      new URL('data/NotoSans/NotoSans.ttc', import.meta.url),
      'NotoSans',
    );
    assert.equal(font.type, 'TTF');

    font = fontkit.openSync(
      new URL('data/NotoSans/NotoSans.dfont', import.meta.url),
    );
    assert.equal(font.type, 'DFont');

    font = fontkit.openSync(
      new URL('data/NotoSans/NotoSans.dfont', import.meta.url),
      'NotoSans',
    );
    assert.equal(font.type, 'TTF');

    font = fontkit.openSync(
      new URL('data/SourceSansPro/SourceSansPro-Regular.woff', import.meta.url),
    );
    assert.equal(font.type, 'WOFF');

    font = fontkit.openSync(
      new URL(
        'data/SourceSansPro/SourceSansPro-Regular.woff2',
        import.meta.url,
      ),
    );
    assert.equal(font.type, 'WOFF2');
  });

  it('should open fonts lacking PostScript name', function () {
    let font = fontkit.openSync(
      new URL('data/Mada/Mada-Regular.subset1.ttf', import.meta.url),
    );
    assert.equal(font.postscriptName, null);
  });

  it('should error when opening an invalid font asynchronously', async function () {
    assert.rejects(
      fontkit.open(new URL(import.meta.url)),
      'Unknown font format',
    );
  });

  it('should error when opening an invalid font synchronously', function () {
    assert.throws(
      () => fontkit.openSync(new URL(import.meta.url)),
      /Unknown font format/,
    );
  });

  it('should error when opening a gzipped font', function () {
    let font = readFileSync(
      new URL('data/OpenSans/OpenSans-Regular.ttf', import.meta.url),
    );
    assert.throws(() => fontkit.create(gzipSync(font)), /Unknown font format/);
  });

  it('should error when a dfont map has no type list', function () {
    let buffer = new Uint8Array(100);
    buffer[7] = 16;
    assert.throws(() => fontkit.create(buffer), /Unknown font format/);
  });

  it('should not read the reference lists of an invalid dfont', function () {
    let buffer = new Uint8Array(2 ** 20).fill(255);
    let view = new DataView(buffer.buffer);
    view.setUint32(4, 16);
    view.setUint16(16 + 65535, 63);
    assert.throws(() => fontkit.create(buffer), /Unknown font format/);
  });

  it('should get collection objects for ttc fonts', function () {
    let collection = fontkit.openSync(
      new URL('data/NotoSans/NotoSans.ttc', import.meta.url),
    );
    assert.equal(collection.type, 'TTC');

    let names = collection.fonts.map((f) => f.postscriptName);
    assert.deepEqual(names, [
      'NotoSans-Bold',
      'NotoSans',
      'NotoSans-Italic',
      'NotoSans-BoldItalic',
    ]);

    let font = collection.getFont('NotoSans-Italic');
    return assert.equal(font.postscriptName, 'NotoSans-Italic');
  });

  it('should get collection objects for dfonts', function () {
    let collection = fontkit.openSync(
      new URL('data/NotoSans/NotoSans.dfont', import.meta.url),
    );
    assert.equal(collection.type, 'DFont');

    let names = collection.fonts.map((f) => f.postscriptName);
    assert.deepEqual(names, [
      'NotoSans',
      'NotoSans-Bold',
      'NotoSans-Italic',
      'NotoSans-BoldItalic',
    ]);

    let font = collection.getFont('NotoSans-Italic');
    return assert.equal(font.postscriptName, 'NotoSans-Italic');
  });
});
