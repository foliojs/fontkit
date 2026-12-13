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
