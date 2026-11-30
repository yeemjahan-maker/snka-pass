/* Minimal QR Code encoder: byte mode, error correction level M, versions 1-6 (up to 106 bytes).
   Standard-conformant (ISO/IEC 18004). Dependency free; used so no CDN is needed.
   Usage: const q = QR.create('text'); q.size; q.get(x, y) -> true if dark module. */
const QR = (function () {
  'use strict';

  // version -> [total codewords, EC codewords per block, number of blocks]  (level M)
  const SPEC = { 1: [26, 10, 1], 2: [44, 16, 1], 3: [70, 26, 1], 4: [100, 18, 2], 5: [134, 24, 2], 6: [172, 16, 4] };
  const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34] };

  function dataCodewords(v) { return SPEC[v][0] - SPEC[v][1] * SPEC[v][2]; }
  function byteCapacity(v) { return Math.floor((dataCodewords(v) * 8 - 12) / 8); }

  function gfMul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11D);
      z ^= ((y >>> i) & 1) * x;
    }
    return z;
  }
  function rsDivisor(deg) {
    const r = []; for (let i = 0; i < deg; i++) r.push(0);
    r[deg - 1] = 1;
    let root = 1;
    for (let i = 0; i < deg; i++) {
      for (let j = 0; j < r.length; j++) {
        r[j] = gfMul(r[j], root);
        if (j + 1 < r.length) r[j] ^= r[j + 1];
      }
      root = gfMul(root, 2);
    }
    return r;
  }
  function rsRemainder(data, div) {
    const r = div.map(function () { return 0; });
    data.forEach(function (b) {
      const f = b ^ r.shift();
      r.push(0);
      div.forEach(function (c, i) { r[i] ^= gfMul(c, f); });
    });
    return r;
  }

  function utf8Bytes(str) {
    const out = [];
    const enc = unescape(encodeURIComponent(str));
    for (let i = 0; i < enc.length; i++) out.push(enc.charCodeAt(i));
    return out;
  }

  function buildCodewords(bytes, v) {
    const cap = dataCodewords(v) * 8;
    const bits = [];
    function put(val, len) { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
    put(4, 4);                 // byte mode
    put(bytes.length, 8);      // count (versions 1-9)
    bytes.forEach(function (b) { put(b, 8); });
    put(0, Math.min(4, cap - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      data.push(b);
    }
    for (let pad = 0xEC; data.length < dataCodewords(v); pad ^= 0xEC ^ 0x11) data.push(pad);

    // split into blocks, add EC, interleave
    const nb = SPEC[v][2], ecLen = SPEC[v][1], per = data.length / nb;
    const div = rsDivisor(ecLen);
    const blocks = [], ecs = [];
    for (let i = 0; i < nb; i++) {
      const d = data.slice(i * per, (i + 1) * per);
      blocks.push(d);
      ecs.push(rsRemainder(d, div));
    }
    const out = [];
    for (let i = 0; i < per; i++) blocks.forEach(function (b) { out.push(b[i]); });
    for (let i = 0; i < ecLen; i++) ecs.forEach(function (e) { out.push(e[i]); });
    return out;
  }

  function Matrix(v) {
    this.v = v;
    this.size = v * 4 + 17;
    this.m = []; this.fn = [];
    for (let y = 0; y < this.size; y++) {
      const a = [], b = [];
      for (let x = 0; x < this.size; x++) { a.push(false); b.push(false); }
      this.m.push(a); this.fn.push(b);
    }
  }
  Matrix.prototype.setFn = function (x, y, dark) { this.m[y][x] = dark; this.fn[y][x] = true; };
  Matrix.prototype.finder = function (cx, cy) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
      if (x >= 0 && x < this.size && y >= 0 && y < this.size) this.setFn(x, y, d !== 2 && d !== 4);
    }
  };
  Matrix.prototype.align = function (cx, cy) {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) this.setFn(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  };
  Matrix.prototype.formatBits = function (mask) {
    const data = mask; // level M = 00
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    function bit(i) { return ((bits >>> i) & 1) !== 0; }
    const n = this.size;
    for (let i = 0; i <= 5; i++) this.setFn(8, i, bit(i));
    this.setFn(8, 7, bit(6)); this.setFn(8, 8, bit(7)); this.setFn(7, 8, bit(8));
    for (let i = 9; i < 15; i++) this.setFn(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) this.setFn(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) this.setFn(8, n - 15 + i, bit(i));
    this.setFn(8, n - 8, true);
  };
  Matrix.prototype.drawFunctions = function () {
    const n = this.size, pos = ALIGN[this.v];
    for (let i = 0; i < n; i++) { this.setFn(6, i, i % 2 === 0); this.setFn(i, 6, i % 2 === 0); }
    this.finder(3, 3); this.finder(n - 4, 3); this.finder(3, n - 4);
    const k = pos.length;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === k - 1) || (i === k - 1 && j === 0)) continue;
      this.align(pos[i], pos[j]);
    }
    this.formatBits(0);
  };
  Matrix.prototype.place = function (codewords) {
    const n = this.size;
    let i = 0;
    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < n; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const up = ((right + 1) & 2) === 0;
          const y = up ? n - 1 - vert : vert;
          if (!this.fn[y][x] && i < codewords.length * 8) {
            this.m[y][x] = ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0;
            i++;
          }
        }
      }
    }
  };
  Matrix.prototype.mask = function (mk) {
    const n = this.size;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let inv;
      switch (mk) {
        case 0: inv = (x + y) % 2 === 0; break;
        case 1: inv = y % 2 === 0; break;
        case 2: inv = x % 3 === 0; break;
        case 3: inv = (x + y) % 3 === 0; break;
        case 4: inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
        case 5: inv = x * y % 2 + x * y % 3 === 0; break;
        case 6: inv = (x * y % 2 + x * y % 3) % 2 === 0; break;
        default: inv = ((x + y) % 2 + x * y % 3) % 2 === 0;
      }
      if (!this.fn[y][x] && inv) this.m[y][x] = !this.m[y][x];
    }
  };
  Matrix.prototype.penalty = function () {
    const n = this.size, m = this.m;
    let p = 0, dark = 0;
    function lineScore(get) {
      let s = 0;
      for (let a = 0; a < n; a++) {
        let run = 1;
        for (let b = 1; b < n; b++) {
          if (get(a, b) === get(a, b - 1)) { run++; if (run === 5) s += 3; else if (run > 5) s++; } else run = 1;
        }
        // finder-like 1:1:3:1:1 with 4 light on either side
        for (let b = 0; b + 10 < n + 0; b++) {
          let a1 = true, a2 = true;
          const pat = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], rev = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
          for (let k = 0; k < 11; k++) {
            const v = get(a, b + k) ? 1 : 0;
            if (v !== pat[k]) a1 = false;
            if (v !== rev[k]) a2 = false;
          }
          if (a1) s += 40;
          if (a2) s += 40;
        }
      }
      return s;
    }
    p += lineScore(function (a, b) { return m[a][b]; });
    p += lineScore(function (a, b) { return m[b][a]; });
    for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) {
      const c = m[y][x];
      if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3;
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) dark++;
    const k = Math.ceil(Math.abs(dark * 20 - n * n * 10) / (n * n)) - 1;
    return p + Math.max(0, k) * 10;
  };

  function create(text) {
    const bytes = utf8Bytes(String(text));
    let v = 0;
    for (let i = 1; i <= 6; i++) if (bytes.length <= byteCapacity(i)) { v = i; break; }
    if (!v) throw new Error('QR text too long (max ' + byteCapacity(6) + ' bytes)');
    const cw = buildCodewords(bytes, v);
    const mx = new Matrix(v);
    mx.drawFunctions();
    mx.place(cw);
    let best = 0, bestP = Infinity;
    for (let mk = 0; mk < 8; mk++) {
      mx.mask(mk); mx.formatBits(mk);
      const p = mx.penalty();
      if (p < bestP) { bestP = p; best = mk; }
      mx.mask(mk);
    }
    mx.mask(best); mx.formatBits(best);
    return { size: mx.size, version: v, mask: best, get: function (x, y) { return x >= 0 && y >= 0 && x < mx.size && y < mx.size && mx.m[y][x]; } };
  }

  return { create: create, byteCapacity: byteCapacity };
})();
if (typeof module !== 'undefined') module.exports = QR;
