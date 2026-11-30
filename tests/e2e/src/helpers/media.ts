import { deflateSync } from 'node:zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(buffer: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const typeBytes = Buffer.from(type, 'ascii');
  const lenBytes = Buffer.alloc(4);
  lenBytes.writeUInt32BE(data.length, 0);

  const crcInput = Buffer.concat([typeBytes, data]);
  const crcBytes = Buffer.alloc(4);
  crcBytes.writeUInt32BE(crc32(crcInput), 0);

  return Buffer.concat([lenBytes, typeBytes, data, crcBytes]);
}

/**
 * Generates a 100% spec-valid 2x2 RGBA PNG buffer with valid IHDR, zlib IDAT,
 * IEND, and IEEE 802.3 CRC32 checksums (decodable by sharp/libpng).
 */
export function createValidPngBuffer(): Buffer {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0); // width = 2
  ihdr.writeUInt32BE(2, 4); // height = 2
  ihdr[8] = 8; // bit depth = 8
  ihdr[9] = 6; // color type = 6 (RGBA)
  ihdr[10] = 0; // compression = 0
  ihdr[11] = 0; // filter = 0
  ihdr[12] = 0; // interlace = 0

  // 2 rows, each with 1 filter byte (0) + 2 RGBA pixels (8 bytes) = 18 bytes
  const rawScanlines = Buffer.from([
    0x00, 14, 122, 62, 255, 74, 53, 37, 255,
    0x00, 200, 138, 43, 255, 250, 248, 244, 255,
  ]);
  const idatData = deflateSync(rawScanlines);

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idatData),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Generates a valid minimal 1x1 grayscale JFIF JPEG (SOI + APP0 + DQT + SOF0 +
 * DHT + SOS + encoded 0-DC block + EOI) decodable by libjpeg/sharp.
 */
export function createValidJpegBuffer(): Buffer {
  return Buffer.from([
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48, 0x00, 0x48,
    0x00, 0x00, // APP0 JFIF
    0xff, 0xdb, 0x00, 0x43, 0x00, // DQT
    0x03, 0x02, 0x02, 0x03, 0x02, 0x02, 0x03, 0x03,
    0x03, 0x03, 0x04, 0x03, 0x03, 0x04, 0x05, 0x08,
    0x05, 0x05, 0x04, 0x04, 0x05, 0x0a, 0x07, 0x07,
    0x06, 0x08, 0x0c, 0x0a, 0x0c, 0x0c, 0x0b, 0x0a,
    0x0b, 0x0b, 0x0d, 0x0e, 0x12, 0x10, 0x0d, 0x0e,
    0x11, 0x0e, 0x0b, 0x0b, 0x10, 0x16, 0x10, 0x11,
    0x13, 0x14, 0x15, 0x15, 0x15, 0x0c, 0x0f, 0x17,
    0x18, 0x16, 0x14, 0x18, 0x12, 0x14, 0x15, 0x14,
    0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00, // SOF0 1x1 1-comp
    0xff, 0xc4, 0x00, 0x14, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x09, // DHT DC
    0xff, 0xc4, 0x00, 0x14, 0x10, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, // DHT AC
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, // SOS
    0x52, 0xbf, 0xff, 0xd9, // 1x1 block + EOI
  ]);
}

class LsbBitWriter {
  private bytes: number[] = [];
  private current = 0;
  private bitPos = 0;

  writeBits(value: number, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const bit = (value >> i) & 1;
      this.current |= bit << this.bitPos;
      this.bitPos += 1;
      if (this.bitPos === 8) {
        this.bytes.push(this.current);
        this.current = 0;
        this.bitPos = 0;
      }
    }
  }

  finish(): Buffer {
    if (this.bitPos > 0) {
      this.bytes.push(this.current);
      this.current = 0;
      this.bitPos = 0;
    }
    return Buffer.from(this.bytes);
  }
}

/**
 * Generates a spec-valid 1x1 lossless WebP (RIFF + WEBPVP8L) buffer
 * decodable by libwebp/sharp.
 */
export function createValidWebpBuffer(): Buffer {
  const writer = new LsbBitWriter();
  writer.writeBits(0, 1); // transform_present = 0
  writer.writeBits(0, 1); // color_cache_present = 0
  writer.writeBits(0, 1); // meta_huffman = 0

  // 4 RGBA channels with simple 1-symbol 8-bit Huffman trees (code length 0)
  for (const sym of [0x7a, 0x0e, 0x3e, 0xff]) {
    writer.writeBits(1, 1); // is_simple = 1
    writer.writeBits(0, 1); // num_symbols - 1 = 0
    writer.writeBits(1, 1); // is_first_8bits = 1
    writer.writeBits(sym, 8);
  }
  // Distance tree (1-symbol 1-bit symbol 0)
  writer.writeBits(1, 1);
  writer.writeBits(0, 1);
  writer.writeBits(0, 1);
  writer.writeBits(0, 1);

  const bitstream = writer.finish();
  const vp8lHeader = Buffer.from([0x2f, 0x00, 0x00, 0x00, 0x00]); // 1x1, alpha=0, version=0
  const vp8lPayload = Buffer.concat([vp8lHeader, bitstream]);
  const paddedPayload =
    vp8lPayload.length % 2 === 1 ? Buffer.concat([vp8lPayload, Buffer.from([0x00])]) : vp8lPayload;

  const vp8lChunkHeader = Buffer.alloc(8);
  vp8lChunkHeader.write('VP8L', 0, 'ascii');
  vp8lChunkHeader.writeUInt32LE(vp8lPayload.length, 4);

  const body = Buffer.concat([Buffer.from('WEBP', 'ascii'), vp8lChunkHeader, paddedPayload]);
  const riffHeader = Buffer.alloc(8);
  riffHeader.write('RIFF', 0, 'ascii');
  riffHeader.writeUInt32LE(body.length, 4);

  return Buffer.concat([riffHeader, body]);
}

export function spoofedExeAsPng(): Buffer {
  return Buffer.from('MZ\x90\x00\x03\x00\x00\x00This program cannot be run in DOS mode.', 'latin1');
}

export function spoofedSvgAsPng(): Buffer {
  return Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="10" height="10" fill="#0E7A3E"/></svg>',
    'utf8',
  );
}

export function corruptPng(): Buffer {
  return Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xde, 0xad, 0xbe, 0xef, 0x00, 0x01]);
}

export function corruptJpeg(): Buffer {
  return Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xde, 0xad, 0xbe, 0xef]);
}

export function oversizedPng(targetBytes = 5 * 1024 * 1024 + 64 * 1024): Buffer {
  const validPrefix = createValidPngBuffer();
  if (validPrefix.length >= targetBytes) {
    return validPrefix;
  }
  const pad = Buffer.alloc(targetBytes - validPrefix.length, 0x41);
  return Buffer.concat([validPrefix, pad]);
}
