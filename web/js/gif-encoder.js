// Lightweight pure-JS GIF89a animated encoder for WLED LED matrices (zero dependencies)

export class MiniGIFEncoder {
  constructor(width, height, delayCs = 5) {
    this.width = width;
    this.height = height;
    this.delayCs = Math.max(2, Math.round(delayCs)); // centiseconds (100 = 1s)
    this.bytes = [];
    this._writeHeader();
  }

  _writeByte(b) { this.bytes.push(b & 0xff); }
  _writeShort(s) { this.bytes.push(s & 0xff, (s >> 8) & 0xff); }
  _writeStr(s) { for (let i = 0; i < s.length; i++) this.bytes.push(s.charCodeAt(i)); }

  _writeHeader() {
    this._writeStr('GIF89a');
    this._writeShort(this.width);
    this._writeShort(this.height);
    // Global color table flag (1), color res (7), sort (0), size (7 => 256 colors)
    this._writeByte(0xf7);
    this._writeByte(0); // bg color index
    this._writeByte(0); // pixel aspect ratio

    // 256-entry Global Color Table: 6x6x6 RGB cube (216) + 40 grayscale levels
    for (let r = 0; r < 6; r++) {
      for (let g = 0; g < 6; g++) {
        for (let b = 0; b < 6; b++) {
          this._writeByte(Math.round(r * 51));
          this._writeByte(Math.round(g * 51));
          this._writeByte(Math.round(b * 51));
        }
      }
    }
    for (let i = 0; i < 40; i++) {
      const v = Math.round((i / 39) * 255);
      this._writeByte(v); this._writeByte(v); this._writeByte(v);
    }

    // NETSCAPE2.0 looping extension (infinite loop)
    this._writeByte(0x21);
    this._writeByte(0xff);
    this._writeByte(11);
    this._writeStr('NETSCAPE2.0');
    this._writeByte(3);
    this._writeByte(1);
    this._writeShort(0); // loop forever
    this._writeByte(0);
  }

  /** rgbPacket: Uint8Array with 4-byte header + w*h*3 RGB bytes */
  addFrameFromPacket(rgbPacket) {
    const pixelCount = this.width * this.height;
    const indices = new Uint8Array(pixelCount);
    let p = 4;
    for (let i = 0; i < pixelCount; i++) {
      const r = Math.round((rgbPacket[p++] / 255) * 5);
      const g = Math.round((rgbPacket[p++] / 255) * 5);
      const b = Math.round((rgbPacket[p++] / 255) * 5);
      indices[i] = r * 36 + g * 6 + b;
    }

    // Graphic Control Extension
    this._writeByte(0x21);
    this._writeByte(0xf9);
    this._writeByte(4);
    this._writeByte(0x04); // dispose = do not dispose
    this._writeShort(this.delayCs);
    this._writeByte(0);
    this._writeByte(0);

    // Image Descriptor
    this._writeByte(0x2c);
    this._writeShort(0);
    this._writeShort(0);
    this._writeShort(this.width);
    this._writeShort(this.height);
    this._writeByte(0); // no local color table

    // LZW encode (min code size = 8)
    this._writeByte(8);
    const lzw = this._lzwEncode(indices, 8);
    for (let i = 0; i < lzw.length; i += 255) {
      const chunk = Math.min(255, lzw.length - i);
      this._writeByte(chunk);
      for (let j = 0; j < chunk; j++) this._writeByte(lzw[i + j]);
    }
    this._writeByte(0); // block terminator
  }

  _lzwEncode(pixels, minCodeSize) {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;
    const dict = new Map();

    const out = [];
    let bitBuf = 0;
    let bitCount = 0;

    const emit = (code) => {
      bitBuf |= code << bitCount;
      bitCount += codeSize;
      while (bitCount >= 8) {
        out.push(bitBuf & 0xff);
        bitBuf >>= 8;
        bitCount -= 8;
      }
    };

    emit(clearCode);
    let prefix = pixels[0];
    for (let i = 1; i < pixels.length; i++) {
      const k = pixels[i];
      const key = (prefix << 8) | k;
      const found = dict.get(key);
      if (found !== undefined) {
        prefix = found;
      } else {
        emit(prefix);
        if (nextCode < 4096) {
          dict.set(key, nextCode++);
          if (nextCode > (1 << codeSize) && codeSize < 12) {
            codeSize++;
          }
        } else {
          emit(clearCode);
          dict.clear();
          codeSize = minCodeSize + 1;
          nextCode = eoiCode + 1;
        }
        prefix = k;
      }
    }
    emit(prefix);
    emit(eoiCode);
    if (bitCount > 0) out.push(bitBuf & 0xff);
    return out;
  }

  finish() {
    this._writeByte(0x3b); // GIF trailer
    return new Blob([new Uint8Array(this.bytes)], { type: 'image/gif' });
  }
}
