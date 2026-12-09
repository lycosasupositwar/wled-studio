// Minimal QR Code SVG generator (Byte mode, Version 2-L/3-L/4-L, ECC-L, pure JS)
// Supports URLs up to 78 characters (covers all LAN http://192.168.x.x:8090 addresses).

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  return (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(ecCount) {
  let poly = [1];
  for (let i = 0; i < ecCount; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecCount) {
  const gen = rsGenerator(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

// Version specs (ECC Level L, single block): [version, size, dataCodewords, ecCodewords, alignCenters]
const VERSIONS = [
  [1, 21, 19, 7, []],
  [2, 25, 34, 10, [6, 18]],
  [3, 29, 55, 15, [6, 22]],
  [4, 33, 80, 20, [6, 26]],
];

export function renderQRCodeSVG(text) {
  const bytes = new TextEncoder().encode(text);
  const spec = VERSIONS.find((v) => bytes.length + 2 <= v[2]) || VERSIONS[VERSIONS.length - 1];
  const [, size, dataCW, ecCW, align] = spec;

  // Build data bitstream: 0100 (byte mode) + 8-bit len + data + terminator + pad
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);
  pushBits(0, Math.min(4, dataCW * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const data = new Uint8Array(dataCW);
  let idx = 0;
  for (let i = 0; i < bits.length && idx < dataCW; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    data[idx++] = b;
  }
  const pads = [0xec, 0x11];
  for (let p = 0; idx < dataCW; p++) data[idx++] = pads[p & 1];

  const ec = rsEncode(data, ecCW);
  const full = new Uint8Array(dataCW + ecCW);
  full.set(data);
  full.set(ec, dataCW);

  // Matrix: -1 = empty, 0 = white, 1 = black
  const mat = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
  const reserved = Array.from({ length: size }, () => new Uint8Array(size));

  const setFixed = (r, c, val) => {
    if (r >= 0 && c >= 0 && r < size && c < size) {
      mat[r][c] = val ? 1 : 0;
      reserved[r][c] = 1;
    }
  };

  // Finder patterns
  const drawFinder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const inside = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const border = r === 0 || r === 6 || c === 0 || c === 6;
        const center = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        setFixed(r0 + r, c0 + c, inside && (border || center));
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }

  // Alignment pattern (version >= 2)
  if (align.length === 2) {
    const ar = align[1], ac = align[1];
    for (let r = -2; r <= 2; r++) {
      for (let c = -2; c <= 2; c++) {
        const dark = Math.max(Math.abs(r), Math.abs(c)) !== 1;
        setFixed(ar + r, ac + c, dark);
      }
    }
  }

  // Reserve format info areas & dark module
  for (let i = 0; i < 9; i++) {
    if (!reserved[8][i]) setFixed(8, i, 0);
    if (!reserved[i][8]) setFixed(i, 8, 0);
  }
  for (let i = size - 8; i < size; i++) {
    setFixed(8, i, 0);
    setFixed(i, 8, 0);
  }
  setFixed(size - 8, 8, 1);

  // Place data bits with mask 0: (r + c) % 2 === 0
  let bitIdx = 0;
  const totalBits = full.length * 8;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (reserved[row][c]) continue;
        let bit = 0;
        if (bitIdx < totalBits) {
          bit = (full[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
          bitIdx++;
        }
        if ((row + c) % 2 === 0) bit ^= 1;
        mat[row][c] = bit;
      }
    }
    upward = !upward;
  }

  // Format bits for ECC-L (01) + Mask 0 (000) -> 0x77c4 (15 bits)
  const fmt = 0x77c4;
  for (let i = 0; i < 15; i++) {
    const b = (fmt >> i) & 1;
    // Vertical
    if (i < 6) mat[i][8] = b;
    else if (i < 8) mat[i + 1][8] = b;
    else mat[size - 15 + i][8] = b;
    // Horizontal
    if (i < 8) mat[8][size - 1 - i] = b;
    else if (i < 9) mat[8][15 - i] = b;
    else mat[8][14 - i] = b;
  }

  const quiet = 2;
  const dim = size + quiet * 2;
  let paths = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (mat[r][c] === 1) {
        paths += `M${c + quiet},${r + quiet}h1v1h-1z`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges"><rect width="${dim}" height="${dim}" fill="#fff"/><path d="${paths}" fill="#0f172a"/></svg>`;
}
