import { DecodeStream, EncodeStream } from 'restructure';

export function binarySearch(arr, cmp) {
  let min = 0;
  let max = arr.length - 1;
  while (min <= max) {
    let mid = (min + max) >> 1;
    let res = cmp(arr[mid]);

    if (res < 0) {
      max = mid - 1;
    } else if (res > 0) {
      min = mid + 1;
    } else {
      return mid;
    }
  }

  return -1;
}

export function range(index, end) {
  let range = [];
  while (index < end) {
    range.push(index++);
  }
  return range;
}

export const asciiDecoder = new TextDecoder('ascii');

export function decodeBase64(b64) {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export class Version16Dot16 {
  fromBuffer(buffer) {
    let stream = new DecodeStream(buffer);
    return this.decode(stream);
  }

  toBuffer(value) {
    let size = this.size(value);
    let buffer = new Uint8Array(size);
    let stream = new EncodeStream(buffer);
    this.encode(stream, value);
    return buffer;
  }

  size() {
    return 4;
  }

  decode(stream) {
    let major = stream.readUInt16BE();
    let minor = stream.readUInt16BE() >> 12;
    return major + minor / 10;
  }

  encode(stream, val) {
    let major = Math.trunc(val);
    let minor = (val - major) * 10;
    stream.writeUInt16BE(major);
    return stream.writeUInt16BE(minor << 12);
  }
}

export const version16Dot16 = new Version16Dot16();

export function isDefaultIgnorable(ch) {
  // From DerivedCoreProperties.txt in the Unicode database,
  // minus U+115F, U+1160, U+3164 and U+FFA0, which is what
  // Harfbuzz and Uniscribe do.
  let plane = ch >> 16;
  if (plane === 0) {
    // BMP
    switch (ch >> 8) {
      case 0x00:
        return ch === 0x00ad;
      case 0x03:
        return ch === 0x034f;
      case 0x06:
        return ch === 0x061c;
      case 0x17:
        return 0x17b4 <= ch && ch <= 0x17b5;
      case 0x18:
        return 0x180b <= ch && ch <= 0x180e;
      case 0x20:
        return (
          (0x200b <= ch && ch <= 0x200f) ||
          (0x202a <= ch && ch <= 0x202e) ||
          (0x2060 <= ch && ch <= 0x206f)
        );
      case 0xfe:
        return (0xfe00 <= ch && ch <= 0xfe0f) || ch === 0xfeff;
      case 0xff:
        return 0xfff0 <= ch && ch <= 0xfff8;
      default:
        return false;
    }
  } else {
    // Other planes
    switch (plane) {
      case 0x01:
        return (
          (0x1bca0 <= ch && ch <= 0x1bca3) || (0x1d173 <= ch && ch <= 0x1d17a)
        );
      case 0x0e:
        return 0xe0000 <= ch && ch <= 0xe0fff;
      default:
        return false;
    }
  }
}
