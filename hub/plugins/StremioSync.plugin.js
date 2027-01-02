/**
 * @name StremioSync
 * @description Watch together, find friends, chat with clickable movie/show embeds, and view shared TVTime calendars over end-to-end encrypted Nostr messages.
 * @updateUrl https://raw.githubusercontent.com/iiMBdr/iMBerio/main/hub/plugins/StremioSync.plugin.js
 * @version 2.4.0
 * @author LogicalKarma & iiMBdr
 * @default true
 * @license AGPL-3.0-or-later
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 LogicalKarma and StremioSync contributors. Free software under the GNU Affero General Public
 * License, version 3 or (at your option) any later version; see LICENSE. No warranty.
 */
(() => {
  // node_modules/@noble/hashes/utils.js
  function isBytes(a) {
    return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array";
  }
  function anumber(n, title = "") {
    if (!Number.isSafeInteger(n) || n < 0) {
      const prefix = title && `"${title}" `;
      throw new Error(`${prefix}expected integer >= 0, got ${n}`);
    }
  }
  function abytes(value, length, title = "") {
    const bytes = isBytes(value);
    const len = value?.length;
    const needsLen = length !== void 0;
    if (!bytes || needsLen && len !== length) {
      const prefix = title && `"${title}" `;
      const ofLen = needsLen ? ` of length ${length}` : "";
      const got = bytes ? `length=${len}` : `type=${typeof value}`;
      throw new Error(prefix + "expected Uint8Array" + ofLen + ", got " + got);
    }
    return value;
  }
  function ahash(h) {
    if (typeof h !== "function" || typeof h.create !== "function")
      throw new Error("Hash must wrapped by utils.createHasher");
    anumber(h.outputLen);
    anumber(h.blockLen);
  }
  function aexists(instance, checkFinished = true) {
    if (instance.destroyed)
      throw new Error("Hash instance has been destroyed");
    if (checkFinished && instance.finished)
      throw new Error("Hash#digest() has already been called");
  }
  function aoutput(out, instance) {
    abytes(out, void 0, "digestInto() output");
    const min = instance.outputLen;
    if (out.length < min) {
      throw new Error('"digestInto() output" expected to be of length >=' + min);
    }
  }
  function clean(...arrays) {
    for (let i2 = 0; i2 < arrays.length; i2++) {
      arrays[i2].fill(0);
    }
  }
  function createView(arr) {
    return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
  }
  function rotr(word, shift) {
    return word << 32 - shift | word >>> shift;
  }
  var hasHexBuiltin = /* @__PURE__ */ (() => (
    // @ts-ignore
    typeof Uint8Array.from([]).toHex === "function" && typeof Uint8Array.fromHex === "function"
  ))();
  var hexes = /* @__PURE__ */ Array.from({ length: 256 }, (_, i2) => i2.toString(16).padStart(2, "0"));
  function bytesToHex(bytes) {
    abytes(bytes);
    if (hasHexBuiltin)
      return bytes.toHex();
    let hex = "";
    for (let i2 = 0; i2 < bytes.length; i2++) {
      hex += hexes[bytes[i2]];
    }
    return hex;
  }
  var asciis = { _0: 48, _9: 57, A: 65, F: 70, a: 97, f: 102 };
  function asciiToBase16(ch) {
    if (ch >= asciis._0 && ch <= asciis._9)
      return ch - asciis._0;
    if (ch >= asciis.A && ch <= asciis.F)
      return ch - (asciis.A - 10);
    if (ch >= asciis.a && ch <= asciis.f)
      return ch - (asciis.a - 10);
    return;
  }
  function hexToBytes(hex) {
    if (typeof hex !== "string")
      throw new Error("hex string expected, got " + typeof hex);
    if (hasHexBuiltin)
      return Uint8Array.fromHex(hex);
    const hl = hex.length;
    const al = hl / 2;
    if (hl % 2)
      throw new Error("hex string expected, got unpadded hex of length " + hl);
    const array = new Uint8Array(al);
    for (let ai = 0, hi = 0; ai < al; ai++, hi += 2) {
      const n1 = asciiToBase16(hex.charCodeAt(hi));
      const n2 = asciiToBase16(hex.charCodeAt(hi + 1));
      if (n1 === void 0 || n2 === void 0) {
        const char = hex[hi] + hex[hi + 1];
        throw new Error('hex string expected, got non-hex character "' + char + '" at index ' + hi);
      }
      array[ai] = n1 * 16 + n2;
    }
    return array;
  }
  function concatBytes(...arrays) {
    let sum = 0;
    for (let i2 = 0; i2 < arrays.length; i2++) {
      const a = arrays[i2];
      abytes(a);
      sum += a.length;
    }
    const res = new Uint8Array(sum);
    for (let i2 = 0, pad2 = 0; i2 < arrays.length; i2++) {
      const a = arrays[i2];
      res.set(a, pad2);
      pad2 += a.length;
    }
    return res;
  }
  function createHasher(hashCons, info = {}) {
    const hashC = (msg, opts) => hashCons(opts).update(msg).digest();
    const tmp = hashCons(void 0);
    hashC.outputLen = tmp.outputLen;
    hashC.blockLen = tmp.blockLen;
    hashC.create = (opts) => hashCons(opts);
    Object.assign(hashC, info);
    return Object.freeze(hashC);
  }
  function randomBytes(bytesLength = 32) {
    const cr = typeof globalThis === "object" ? globalThis.crypto : null;
    if (typeof cr?.getRandomValues !== "function")
      throw new Error("crypto.getRandomValues must be defined");
    return cr.getRandomValues(new Uint8Array(bytesLength));
  }
  var oidNist = (suffix) => ({
    oid: Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2, suffix])
  });

  // node_modules/@noble/hashes/_md.js
  function Chi(a, b, c) {
    return a & b ^ ~a & c;
  }
  function Maj(a, b, c) {
    return a & b ^ a & c ^ b & c;
  }
  var HashMD = class {
    blockLen;
    outputLen;
    padOffset;
    isLE;
    // For partial updates less than block size
    buffer;
    view;
    finished = false;
    length = 0;
    pos = 0;
    destroyed = false;
    constructor(blockLen, outputLen, padOffset, isLE2) {
      this.blockLen = blockLen;
      this.outputLen = outputLen;
      this.padOffset = padOffset;
      this.isLE = isLE2;
      this.buffer = new Uint8Array(blockLen);
      this.view = createView(this.buffer);
    }
    update(data) {
      aexists(this);
      abytes(data);
      const { view, buffer, blockLen } = this;
      const len = data.length;
      for (let pos = 0; pos < len; ) {
        const take = Math.min(blockLen - this.pos, len - pos);
        if (take === blockLen) {
          const dataView = createView(data);
          for (; blockLen <= len - pos; pos += blockLen)
            this.process(dataView, pos);
          continue;
        }
        buffer.set(data.subarray(pos, pos + take), this.pos);
        this.pos += take;
        pos += take;
        if (this.pos === blockLen) {
          this.process(view, 0);
          this.pos = 0;
        }
      }
      this.length += data.length;
      this.roundClean();
      return this;
    }
    digestInto(out) {
      aexists(this);
      aoutput(out, this);
      this.finished = true;
      const { buffer, view, blockLen, isLE: isLE2 } = this;
      let { pos } = this;
      buffer[pos++] = 128;
      clean(this.buffer.subarray(pos));
      if (this.padOffset > blockLen - pos) {
        this.process(view, 0);
        pos = 0;
      }
      for (let i2 = pos; i2 < blockLen; i2++)
        buffer[i2] = 0;
      view.setBigUint64(blockLen - 8, BigInt(this.length * 8), isLE2);
      this.process(view, 0);
      const oview = createView(out);
      const len = this.outputLen;
      if (len % 4)
        throw new Error("_sha2: outputLen must be aligned to 32bit");
      const outLen = len / 4;
      const state = this.get();
      if (outLen > state.length)
        throw new Error("_sha2: outputLen bigger than state");
      for (let i2 = 0; i2 < outLen; i2++)
        oview.setUint32(4 * i2, state[i2], isLE2);
    }
    digest() {
      const { buffer, outputLen } = this;
      this.digestInto(buffer);
      const res = buffer.slice(0, outputLen);
      this.destroy();
      return res;
    }
    _cloneInto(to) {
      to ||= new this.constructor();
      to.set(...this.get());
      const { blockLen, buffer, length, finished, destroyed, pos } = this;
      to.destroyed = destroyed;
      to.finished = finished;
      to.length = length;
      to.pos = pos;
      if (length % blockLen)
        to.buffer.set(buffer);
      return to;
    }
    clone() {
      return this._cloneInto();
    }
  };
  var SHA256_IV = /* @__PURE__ */ Uint32Array.from([
    1779033703,
    3144134277,
    1013904242,
    2773480762,
    1359893119,
    2600822924,
    528734635,
    1541459225
  ]);

  // node_modules/@noble/hashes/sha2.js
  var SHA256_K = /* @__PURE__ */ Uint32Array.from([
    1116352408,
    1899447441,
    3049323471,
    3921009573,
    961987163,
    1508970993,
    2453635748,
    2870763221,
    3624381080,
    310598401,
    607225278,
    1426881987,
    1925078388,
    2162078206,
    2614888103,
    3248222580,
    3835390401,
    4022224774,
    264347078,
    604807628,
    770255983,
    1249150122,
    1555081692,
    1996064986,
    2554220882,
    2821834349,
    2952996808,
    3210313671,
    3336571891,
    3584528711,
    113926993,
    338241895,
    666307205,
    773529912,
    1294757372,
    1396182291,
    1695183700,
    1986661051,
    2177026350,
    2456956037,
    2730485921,
    2820302411,
    3259730800,
    3345764771,
    3516065817,
    3600352804,
    4094571909,
    275423344,
    430227734,
    506948616,
    659060556,
    883997877,
    958139571,
    1322822218,
    1537002063,
    1747873779,
    1955562222,
    2024104815,
    2227730452,
    2361852424,
    2428436474,
    2756734187,
    3204031479,
    3329325298
  ]);
  var SHA256_W = /* @__PURE__ */ new Uint32Array(64);
  var SHA2_32B = class extends HashMD {
    constructor(outputLen) {
      super(64, outputLen, 8, false);
    }
    get() {
      const { A, B, C, D, E, F, G, H } = this;
      return [A, B, C, D, E, F, G, H];
    }
    // prettier-ignore
    set(A, B, C, D, E, F, G, H) {
      this.A = A | 0;
      this.B = B | 0;
      this.C = C | 0;
      this.D = D | 0;
      this.E = E | 0;
      this.F = F | 0;
      this.G = G | 0;
      this.H = H | 0;
    }
    process(view, offset) {
      for (let i2 = 0; i2 < 16; i2++, offset += 4)
        SHA256_W[i2] = view.getUint32(offset, false);
      for (let i2 = 16; i2 < 64; i2++) {
        const W15 = SHA256_W[i2 - 15];
        const W2 = SHA256_W[i2 - 2];
        const s0 = rotr(W15, 7) ^ rotr(W15, 18) ^ W15 >>> 3;
        const s1 = rotr(W2, 17) ^ rotr(W2, 19) ^ W2 >>> 10;
        SHA256_W[i2] = s1 + SHA256_W[i2 - 7] + s0 + SHA256_W[i2 - 16] | 0;
      }
      let { A, B, C, D, E, F, G, H } = this;
      for (let i2 = 0; i2 < 64; i2++) {
        const sigma1 = rotr(E, 6) ^ rotr(E, 11) ^ rotr(E, 25);
        const T1 = H + sigma1 + Chi(E, F, G) + SHA256_K[i2] + SHA256_W[i2] | 0;
        const sigma0 = rotr(A, 2) ^ rotr(A, 13) ^ rotr(A, 22);
        const T2 = sigma0 + Maj(A, B, C) | 0;
        H = G;
        G = F;
        F = E;
        E = D + T1 | 0;
        D = C;
        C = B;
        B = A;
        A = T1 + T2 | 0;
      }
      A = A + this.A | 0;
      B = B + this.B | 0;
      C = C + this.C | 0;
      D = D + this.D | 0;
      E = E + this.E | 0;
      F = F + this.F | 0;
      G = G + this.G | 0;
      H = H + this.H | 0;
      this.set(A, B, C, D, E, F, G, H);
    }
    roundClean() {
      clean(SHA256_W);
    }
    destroy() {
      this.set(0, 0, 0, 0, 0, 0, 0, 0);
      clean(this.buffer);
    }
  };
  var _SHA256 = class extends SHA2_32B {
    // We cannot use array here since array allows indexing by variable
    // which means optimizer/compiler cannot use registers.
    A = SHA256_IV[0] | 0;
    B = SHA256_IV[1] | 0;
    C = SHA256_IV[2] | 0;
    D = SHA256_IV[3] | 0;
    E = SHA256_IV[4] | 0;
    F = SHA256_IV[5] | 0;
    G = SHA256_IV[6] | 0;
    H = SHA256_IV[7] | 0;
    constructor() {
      super(32);
    }
  };
  var sha256 = /* @__PURE__ */ createHasher(
    () => new _SHA256(),
    /* @__PURE__ */ oidNist(1)
  );

  // node_modules/@noble/curves/utils.js
  var _0n = /* @__PURE__ */ BigInt(0);
  var _1n = /* @__PURE__ */ BigInt(1);
  function abool(value, title = "") {
    if (typeof value !== "boolean") {
      const prefix = title && `"${title}" `;
      throw new Error(prefix + "expected boolean, got type=" + typeof value);
    }
    return value;
  }
  function abignumber(n) {
    if (typeof n === "bigint") {
      if (!isPosBig(n))
        throw new Error("positive bigint expected, got " + n);
    } else
      anumber(n);
    return n;
  }
  function numberToHexUnpadded(num2) {
    const hex = abignumber(num2).toString(16);
    return hex.length & 1 ? "0" + hex : hex;
  }
  function hexToNumber(hex) {
    if (typeof hex !== "string")
      throw new Error("hex string expected, got " + typeof hex);
    return hex === "" ? _0n : BigInt("0x" + hex);
  }
  function bytesToNumberBE(bytes) {
    return hexToNumber(bytesToHex(bytes));
  }
  function bytesToNumberLE(bytes) {
    return hexToNumber(bytesToHex(copyBytes(abytes(bytes)).reverse()));
  }
  function numberToBytesBE(n, len) {
    anumber(len);
    n = abignumber(n);
    const res = hexToBytes(n.toString(16).padStart(len * 2, "0"));
    if (res.length !== len)
      throw new Error("number too large");
    return res;
  }
  function numberToBytesLE(n, len) {
    return numberToBytesBE(n, len).reverse();
  }
  function copyBytes(bytes) {
    return Uint8Array.from(bytes);
  }
  function asciiToBytes(ascii) {
    return Uint8Array.from(ascii, (c, i2) => {
      const charCode = c.charCodeAt(0);
      if (c.length !== 1 || charCode > 127) {
        throw new Error(`string contains non-ASCII character "${ascii[i2]}" with code ${charCode} at position ${i2}`);
      }
      return charCode;
    });
  }
  var isPosBig = (n) => typeof n === "bigint" && _0n <= n;
  function inRange(n, min, max) {
    return isPosBig(n) && isPosBig(min) && isPosBig(max) && min <= n && n < max;
  }
  function aInRange(title, n, min, max) {
    if (!inRange(n, min, max))
      throw new Error("expected valid " + title + ": " + min + " <= n < " + max + ", got " + n);
  }
  function bitLen(n) {
    let len;
    for (len = 0; n > _0n; n >>= _1n, len += 1)
      ;
    return len;
  }
  var bitMask = (n) => (_1n << BigInt(n)) - _1n;
  function createHmacDrbg(hashLen, qByteLen, hmacFn) {
    anumber(hashLen, "hashLen");
    anumber(qByteLen, "qByteLen");
    if (typeof hmacFn !== "function")
      throw new Error("hmacFn must be a function");
    const u8n = (len) => new Uint8Array(len);
    const NULL = Uint8Array.of();
    const byte0 = Uint8Array.of(0);
    const byte1 = Uint8Array.of(1);
    const _maxDrbgIters = 1e3;
    let v = u8n(hashLen);
    let k = u8n(hashLen);
    let i2 = 0;
    const reset = () => {
      v.fill(1);
      k.fill(0);
      i2 = 0;
    };
    const h = (...msgs) => hmacFn(k, concatBytes(v, ...msgs));
    const reseed = (seed = NULL) => {
      k = h(byte0, seed);
      v = h();
      if (seed.length === 0)
        return;
      k = h(byte1, seed);
      v = h();
    };
    const gen = () => {
      if (i2++ >= _maxDrbgIters)
        throw new Error("drbg: tried max amount of iterations");
      let len = 0;
      const out = [];
      while (len < qByteLen) {
        v = h();
        const sl = v.slice();
        out.push(sl);
        len += v.length;
      }
      return concatBytes(...out);
    };
    const genUntil = (seed, pred) => {
      reset();
      reseed(seed);
      let res = void 0;
      while (!(res = pred(gen())))
        reseed();
      reset();
      return res;
    };
    return genUntil;
  }
  function validateObject(object, fields = {}, optFields = {}) {
    if (!object || typeof object !== "object")
      throw new Error("expected valid options object");
    function checkField(fieldName, expectedType, isOpt) {
      const val = object[fieldName];
      if (isOpt && val === void 0)
        return;
      const current = typeof val;
      if (current !== expectedType || val === null)
        throw new Error(`param "${fieldName}" is invalid: expected ${expectedType}, got ${current}`);
    }
    const iter = (f, isOpt) => Object.entries(f).forEach(([k, v]) => checkField(k, v, isOpt));
    iter(fields, false);
    iter(optFields, true);
  }
  function memoized(fn) {
    const map = /* @__PURE__ */ new WeakMap();
    return (arg, ...args) => {
      const val = map.get(arg);
      if (val !== void 0)
        return val;
      const computed = fn(arg, ...args);
      map.set(arg, computed);
      return computed;
    };
  }

  // node_modules/@noble/curves/abstract/modular.js
  var _0n2 = /* @__PURE__ */ BigInt(0);
  var _1n2 = /* @__PURE__ */ BigInt(1);
  var _2n = /* @__PURE__ */ BigInt(2);
  var _3n = /* @__PURE__ */ BigInt(3);
  var _4n = /* @__PURE__ */ BigInt(4);
  var _5n = /* @__PURE__ */ BigInt(5);
  var _7n = /* @__PURE__ */ BigInt(7);
  var _8n = /* @__PURE__ */ BigInt(8);
  var _9n = /* @__PURE__ */ BigInt(9);
  var _16n = /* @__PURE__ */ BigInt(16);
  function mod(a, b) {
    const result = a % b;
    return result >= _0n2 ? result : b + result;
  }
  function pow2(x, power, modulo) {
    let res = x;
    while (power-- > _0n2) {
      res *= res;
      res %= modulo;
    }
    return res;
  }
  function invert(number, modulo) {
    if (number === _0n2)
      throw new Error("invert: expected non-zero number");
    if (modulo <= _0n2)
      throw new Error("invert: expected positive modulus, got " + modulo);
    let a = mod(number, modulo);
    let b = modulo;
    let x = _0n2, y = _1n2, u = _1n2, v = _0n2;
    while (a !== _0n2) {
      const q = b / a;
      const r = b % a;
      const m = x - u * q;
      const n = y - v * q;
      b = a, a = r, x = u, y = v, u = m, v = n;
    }
    const gcd2 = b;
    if (gcd2 !== _1n2)
      throw new Error("invert: does not exist");
    return mod(x, modulo);
  }
  function assertIsSquare(Fp, root, n) {
    if (!Fp.eql(Fp.sqr(root), n))
      throw new Error("Cannot find square root");
  }
  function sqrt3mod4(Fp, n) {
    const p1div4 = (Fp.ORDER + _1n2) / _4n;
    const root = Fp.pow(n, p1div4);
    assertIsSquare(Fp, root, n);
    return root;
  }
  function sqrt5mod8(Fp, n) {
    const p5div8 = (Fp.ORDER - _5n) / _8n;
    const n2 = Fp.mul(n, _2n);
    const v = Fp.pow(n2, p5div8);
    const nv = Fp.mul(n, v);
    const i2 = Fp.mul(Fp.mul(nv, _2n), v);
    const root = Fp.mul(nv, Fp.sub(i2, Fp.ONE));
    assertIsSquare(Fp, root, n);
    return root;
  }
  function sqrt9mod16(P) {
    const Fp_ = Field(P);
    const tn = tonelliShanks(P);
    const c1 = tn(Fp_, Fp_.neg(Fp_.ONE));
    const c2 = tn(Fp_, c1);
    const c3 = tn(Fp_, Fp_.neg(c1));
    const c4 = (P + _7n) / _16n;
    return (Fp, n) => {
      let tv1 = Fp.pow(n, c4);
      let tv2 = Fp.mul(tv1, c1);
      const tv3 = Fp.mul(tv1, c2);
      const tv4 = Fp.mul(tv1, c3);
      const e1 = Fp.eql(Fp.sqr(tv2), n);
      const e2 = Fp.eql(Fp.sqr(tv3), n);
      tv1 = Fp.cmov(tv1, tv2, e1);
      tv2 = Fp.cmov(tv4, tv3, e2);
      const e3 = Fp.eql(Fp.sqr(tv2), n);
      const root = Fp.cmov(tv1, tv2, e3);
      assertIsSquare(Fp, root, n);
      return root;
    };
  }
  function tonelliShanks(P) {
    if (P < _3n)
      throw new Error("sqrt is not defined for small field");
    let Q = P - _1n2;
    let S = 0;
    while (Q % _2n === _0n2) {
      Q /= _2n;
      S++;
    }
    let Z = _2n;
    const _Fp = Field(P);
    while (FpLegendre(_Fp, Z) === 1) {
      if (Z++ > 1e3)
        throw new Error("Cannot find square root: probably non-prime P");
    }
    if (S === 1)
      return sqrt3mod4;
    let cc = _Fp.pow(Z, Q);
    const Q1div2 = (Q + _1n2) / _2n;
    return function tonelliSlow(Fp, n) {
      if (Fp.is0(n))
        return n;
      if (FpLegendre(Fp, n) !== 1)
        throw new Error("Cannot find square root");
      let M = S;
      let c = Fp.mul(Fp.ONE, cc);
      let t = Fp.pow(n, Q);
      let R = Fp.pow(n, Q1div2);
      while (!Fp.eql(t, Fp.ONE)) {
        if (Fp.is0(t))
          return Fp.ZERO;
        let i2 = 1;
        let t_tmp = Fp.sqr(t);
        while (!Fp.eql(t_tmp, Fp.ONE)) {
          i2++;
          t_tmp = Fp.sqr(t_tmp);
          if (i2 === M)
            throw new Error("Cannot find square root");
        }
        const exponent = _1n2 << BigInt(M - i2 - 1);
        const b = Fp.pow(c, exponent);
        M = i2;
        c = Fp.sqr(b);
        t = Fp.mul(t, c);
        R = Fp.mul(R, b);
      }
      return R;
    };
  }
  function FpSqrt(P) {
    if (P % _4n === _3n)
      return sqrt3mod4;
    if (P % _8n === _5n)
      return sqrt5mod8;
    if (P % _16n === _9n)
      return sqrt9mod16(P);
    return tonelliShanks(P);
  }
  var FIELD_FIELDS = [
    "create",
    "isValid",
    "is0",
    "neg",
    "inv",
    "sqrt",
    "sqr",
    "eql",
    "add",
    "sub",
    "mul",
    "pow",
    "div",
    "addN",
    "subN",
    "mulN",
    "sqrN"
  ];
  function validateField(field) {
    const initial = {
      ORDER: "bigint",
      BYTES: "number",
      BITS: "number"
    };
    const opts = FIELD_FIELDS.reduce((map, val) => {
      map[val] = "function";
      return map;
    }, initial);
    validateObject(field, opts);
    return field;
  }
  function FpPow(Fp, num2, power) {
    if (power < _0n2)
      throw new Error("invalid exponent, negatives unsupported");
    if (power === _0n2)
      return Fp.ONE;
    if (power === _1n2)
      return num2;
    let p = Fp.ONE;
    let d = num2;
    while (power > _0n2) {
      if (power & _1n2)
        p = Fp.mul(p, d);
      d = Fp.sqr(d);
      power >>= _1n2;
    }
    return p;
  }
  function FpInvertBatch(Fp, nums, passZero = false) {
    const inverted = new Array(nums.length).fill(passZero ? Fp.ZERO : void 0);
    const multipliedAcc = nums.reduce((acc, num2, i2) => {
      if (Fp.is0(num2))
        return acc;
      inverted[i2] = acc;
      return Fp.mul(acc, num2);
    }, Fp.ONE);
    const invertedAcc = Fp.inv(multipliedAcc);
    nums.reduceRight((acc, num2, i2) => {
      if (Fp.is0(num2))
        return acc;
      inverted[i2] = Fp.mul(acc, inverted[i2]);
      return Fp.mul(acc, num2);
    }, invertedAcc);
    return inverted;
  }
  function FpLegendre(Fp, n) {
    const p1mod2 = (Fp.ORDER - _1n2) / _2n;
    const powered = Fp.pow(n, p1mod2);
    const yes = Fp.eql(powered, Fp.ONE);
    const zero = Fp.eql(powered, Fp.ZERO);
    const no = Fp.eql(powered, Fp.neg(Fp.ONE));
    if (!yes && !zero && !no)
      throw new Error("invalid Legendre symbol result");
    return yes ? 1 : zero ? 0 : -1;
  }
  function nLength(n, nBitLength) {
    if (nBitLength !== void 0)
      anumber(nBitLength);
    const _nBitLength = nBitLength !== void 0 ? nBitLength : n.toString(2).length;
    const nByteLength = Math.ceil(_nBitLength / 8);
    return { nBitLength: _nBitLength, nByteLength };
  }
  var _Field = class {
    ORDER;
    BITS;
    BYTES;
    isLE;
    ZERO = _0n2;
    ONE = _1n2;
    _lengths;
    _sqrt;
    // cached sqrt
    _mod;
    constructor(ORDER, opts = {}) {
      if (ORDER <= _0n2)
        throw new Error("invalid field: expected ORDER > 0, got " + ORDER);
      let _nbitLength = void 0;
      this.isLE = false;
      if (opts != null && typeof opts === "object") {
        if (typeof opts.BITS === "number")
          _nbitLength = opts.BITS;
        if (typeof opts.sqrt === "function")
          this.sqrt = opts.sqrt;
        if (typeof opts.isLE === "boolean")
          this.isLE = opts.isLE;
        if (opts.allowedLengths)
          this._lengths = opts.allowedLengths?.slice();
        if (typeof opts.modFromBytes === "boolean")
          this._mod = opts.modFromBytes;
      }
      const { nBitLength, nByteLength } = nLength(ORDER, _nbitLength);
      if (nByteLength > 2048)
        throw new Error("invalid field: expected ORDER of <= 2048 bytes");
      this.ORDER = ORDER;
      this.BITS = nBitLength;
      this.BYTES = nByteLength;
      this._sqrt = void 0;
      Object.preventExtensions(this);
    }
    create(num2) {
      return mod(num2, this.ORDER);
    }
    isValid(num2) {
      if (typeof num2 !== "bigint")
        throw new Error("invalid field element: expected bigint, got " + typeof num2);
      return _0n2 <= num2 && num2 < this.ORDER;
    }
    is0(num2) {
      return num2 === _0n2;
    }
    // is valid and invertible
    isValidNot0(num2) {
      return !this.is0(num2) && this.isValid(num2);
    }
    isOdd(num2) {
      return (num2 & _1n2) === _1n2;
    }
    neg(num2) {
      return mod(-num2, this.ORDER);
    }
    eql(lhs, rhs) {
      return lhs === rhs;
    }
    sqr(num2) {
      return mod(num2 * num2, this.ORDER);
    }
    add(lhs, rhs) {
      return mod(lhs + rhs, this.ORDER);
    }
    sub(lhs, rhs) {
      return mod(lhs - rhs, this.ORDER);
    }
    mul(lhs, rhs) {
      return mod(lhs * rhs, this.ORDER);
    }
    pow(num2, power) {
      return FpPow(this, num2, power);
    }
    div(lhs, rhs) {
      return mod(lhs * invert(rhs, this.ORDER), this.ORDER);
    }
    // Same as above, but doesn't normalize
    sqrN(num2) {
      return num2 * num2;
    }
    addN(lhs, rhs) {
      return lhs + rhs;
    }
    subN(lhs, rhs) {
      return lhs - rhs;
    }
    mulN(lhs, rhs) {
      return lhs * rhs;
    }
    inv(num2) {
      return invert(num2, this.ORDER);
    }
    sqrt(num2) {
      if (!this._sqrt)
        this._sqrt = FpSqrt(this.ORDER);
      return this._sqrt(this, num2);
    }
    toBytes(num2) {
      return this.isLE ? numberToBytesLE(num2, this.BYTES) : numberToBytesBE(num2, this.BYTES);
    }
    fromBytes(bytes, skipValidation = false) {
      abytes(bytes);
      const { _lengths: allowedLengths, BYTES, isLE: isLE2, ORDER, _mod: modFromBytes } = this;
      if (allowedLengths) {
        if (!allowedLengths.includes(bytes.length) || bytes.length > BYTES) {
          throw new Error("Field.fromBytes: expected " + allowedLengths + " bytes, got " + bytes.length);
        }
        const padded = new Uint8Array(BYTES);
        padded.set(bytes, isLE2 ? 0 : padded.length - bytes.length);
        bytes = padded;
      }
      if (bytes.length !== BYTES)
        throw new Error("Field.fromBytes: expected " + BYTES + " bytes, got " + bytes.length);
      let scalar = isLE2 ? bytesToNumberLE(bytes) : bytesToNumberBE(bytes);
      if (modFromBytes)
        scalar = mod(scalar, ORDER);
      if (!skipValidation) {
        if (!this.isValid(scalar))
          throw new Error("invalid field element: outside of range 0..ORDER");
      }
      return scalar;
    }
    // TODO: we don't need it here, move out to separate fn
    invertBatch(lst) {
      return FpInvertBatch(this, lst);
    }
    // We can't move this out because Fp6, Fp12 implement it
    // and it's unclear what to return in there.
    cmov(a, b, condition) {
      return condition ? b : a;
    }
  };
  function Field(ORDER, opts = {}) {
    return new _Field(ORDER, opts);
  }
  function getFieldBytesLength(fieldOrder) {
    if (typeof fieldOrder !== "bigint")
      throw new Error("field order must be bigint");
    const bitLength = fieldOrder.toString(2).length;
    return Math.ceil(bitLength / 8);
  }
  function getMinHashLength(fieldOrder) {
    const length = getFieldBytesLength(fieldOrder);
    return length + Math.ceil(length / 2);
  }
  function mapHashToField(key, fieldOrder, isLE2 = false) {
    abytes(key);
    const len = key.length;
    const fieldLen = getFieldBytesLength(fieldOrder);
    const minLen = getMinHashLength(fieldOrder);
    if (len < 16 || len < minLen || len > 1024)
      throw new Error("expected " + minLen + "-1024 bytes of input, got " + len);
    const num2 = isLE2 ? bytesToNumberLE(key) : bytesToNumberBE(key);
    const reduced = mod(num2, fieldOrder - _1n2) + _1n2;
    return isLE2 ? numberToBytesLE(reduced, fieldLen) : numberToBytesBE(reduced, fieldLen);
  }

  // node_modules/@noble/curves/abstract/curve.js
  var _0n3 = /* @__PURE__ */ BigInt(0);
  var _1n3 = /* @__PURE__ */ BigInt(1);
  function negateCt(condition, item) {
    const neg = item.negate();
    return condition ? neg : item;
  }
  function normalizeZ(c, points) {
    const invertedZs = FpInvertBatch(c.Fp, points.map((p) => p.Z));
    return points.map((p, i2) => c.fromAffine(p.toAffine(invertedZs[i2])));
  }
  function validateW(W, bits) {
    if (!Number.isSafeInteger(W) || W <= 0 || W > bits)
      throw new Error("invalid window size, expected [1.." + bits + "], got W=" + W);
  }
  function calcWOpts(W, scalarBits) {
    validateW(W, scalarBits);
    const windows = Math.ceil(scalarBits / W) + 1;
    const windowSize = 2 ** (W - 1);
    const maxNumber = 2 ** W;
    const mask = bitMask(W);
    const shiftBy = BigInt(W);
    return { windows, windowSize, mask, maxNumber, shiftBy };
  }
  function calcOffsets(n, window2, wOpts) {
    const { windowSize, mask, maxNumber, shiftBy } = wOpts;
    let wbits = Number(n & mask);
    let nextN = n >> shiftBy;
    if (wbits > windowSize) {
      wbits -= maxNumber;
      nextN += _1n3;
    }
    const offsetStart = window2 * windowSize;
    const offset = offsetStart + Math.abs(wbits) - 1;
    const isZero = wbits === 0;
    const isNeg = wbits < 0;
    const isNegF = window2 % 2 !== 0;
    const offsetF = offsetStart;
    return { nextN, offset, isZero, isNeg, isNegF, offsetF };
  }
  var pointPrecomputes = /* @__PURE__ */ new WeakMap();
  var pointWindowSizes = /* @__PURE__ */ new WeakMap();
  function getW(P) {
    return pointWindowSizes.get(P) || 1;
  }
  function assert0(n) {
    if (n !== _0n3)
      throw new Error("invalid wNAF");
  }
  var wNAF = class {
    BASE;
    ZERO;
    Fn;
    bits;
    // Parametrized with a given Point class (not individual point)
    constructor(Point, bits) {
      this.BASE = Point.BASE;
      this.ZERO = Point.ZERO;
      this.Fn = Point.Fn;
      this.bits = bits;
    }
    // non-const time multiplication ladder
    _unsafeLadder(elm, n, p = this.ZERO) {
      let d = elm;
      while (n > _0n3) {
        if (n & _1n3)
          p = p.add(d);
        d = d.double();
        n >>= _1n3;
      }
      return p;
    }
    /**
     * Creates a wNAF precomputation window. Used for caching.
     * Default window size is set by `utils.precompute()` and is equal to 8.
     * Number of precomputed points depends on the curve size:
     * 2^(𝑊−1) * (Math.ceil(𝑛 / 𝑊) + 1), where:
     * - 𝑊 is the window size
     * - 𝑛 is the bitlength of the curve order.
     * For a 256-bit curve and window size 8, the number of precomputed points is 128 * 33 = 4224.
     * @param point Point instance
     * @param W window size
     * @returns precomputed point tables flattened to a single array
     */
    precomputeWindow(point, W) {
      const { windows, windowSize } = calcWOpts(W, this.bits);
      const points = [];
      let p = point;
      let base = p;
      for (let window2 = 0; window2 < windows; window2++) {
        base = p;
        points.push(base);
        for (let i2 = 1; i2 < windowSize; i2++) {
          base = base.add(p);
          points.push(base);
        }
        p = base.double();
      }
      return points;
    }
    /**
     * Implements ec multiplication using precomputed tables and w-ary non-adjacent form.
     * More compact implementation:
     * https://github.com/paulmillr/noble-secp256k1/blob/47cb1669b6e506ad66b35fe7d76132ae97465da2/index.ts#L502-L541
     * @returns real and fake (for const-time) points
     */
    wNAF(W, precomputes, n) {
      if (!this.Fn.isValid(n))
        throw new Error("invalid scalar");
      let p = this.ZERO;
      let f = this.BASE;
      const wo = calcWOpts(W, this.bits);
      for (let window2 = 0; window2 < wo.windows; window2++) {
        const { nextN, offset, isZero, isNeg, isNegF, offsetF } = calcOffsets(n, window2, wo);
        n = nextN;
        if (isZero) {
          f = f.add(negateCt(isNegF, precomputes[offsetF]));
        } else {
          p = p.add(negateCt(isNeg, precomputes[offset]));
        }
      }
      assert0(n);
      return { p, f };
    }
    /**
     * Implements ec unsafe (non const-time) multiplication using precomputed tables and w-ary non-adjacent form.
     * @param acc accumulator point to add result of multiplication
     * @returns point
     */
    wNAFUnsafe(W, precomputes, n, acc = this.ZERO) {
      const wo = calcWOpts(W, this.bits);
      for (let window2 = 0; window2 < wo.windows; window2++) {
        if (n === _0n3)
          break;
        const { nextN, offset, isZero, isNeg } = calcOffsets(n, window2, wo);
        n = nextN;
        if (isZero) {
          continue;
        } else {
          const item = precomputes[offset];
          acc = acc.add(isNeg ? item.negate() : item);
        }
      }
      assert0(n);
      return acc;
    }
    getPrecomputes(W, point, transform) {
      let comp = pointPrecomputes.get(point);
      if (!comp) {
        comp = this.precomputeWindow(point, W);
        if (W !== 1) {
          if (typeof transform === "function")
            comp = transform(comp);
          pointPrecomputes.set(point, comp);
        }
      }
      return comp;
    }
    cached(point, scalar, transform) {
      const W = getW(point);
      return this.wNAF(W, this.getPrecomputes(W, point, transform), scalar);
    }
    unsafe(point, scalar, transform, prev) {
      const W = getW(point);
      if (W === 1)
        return this._unsafeLadder(point, scalar, prev);
      return this.wNAFUnsafe(W, this.getPrecomputes(W, point, transform), scalar, prev);
    }
    // We calculate precomputes for elliptic curve point multiplication
    // using windowed method. This specifies window size and
    // stores precomputed values. Usually only base point would be precomputed.
    createCache(P, W) {
      validateW(W, this.bits);
      pointWindowSizes.set(P, W);
      pointPrecomputes.delete(P);
    }
    hasCache(elm) {
      return getW(elm) !== 1;
    }
  };
  function mulEndoUnsafe(Point, point, k1, k2) {
    let acc = point;
    let p1 = Point.ZERO;
    let p2 = Point.ZERO;
    while (k1 > _0n3 || k2 > _0n3) {
      if (k1 & _1n3)
        p1 = p1.add(acc);
      if (k2 & _1n3)
        p2 = p2.add(acc);
      acc = acc.double();
      k1 >>= _1n3;
      k2 >>= _1n3;
    }
    return { p1, p2 };
  }
  function createField(order, field, isLE2) {
    if (field) {
      if (field.ORDER !== order)
        throw new Error("Field.ORDER must match order: Fp == p, Fn == n");
      validateField(field);
      return field;
    } else {
      return Field(order, { isLE: isLE2 });
    }
  }
  function createCurveFields(type, CURVE, curveOpts = {}, FpFnLE) {
    if (FpFnLE === void 0)
      FpFnLE = type === "edwards";
    if (!CURVE || typeof CURVE !== "object")
      throw new Error(`expected valid ${type} CURVE object`);
    for (const p of ["p", "n", "h"]) {
      const val = CURVE[p];
      if (!(typeof val === "bigint" && val > _0n3))
        throw new Error(`CURVE.${p} must be positive bigint`);
    }
    const Fp = createField(CURVE.p, curveOpts.Fp, FpFnLE);
    const Fn = createField(CURVE.n, curveOpts.Fn, FpFnLE);
    const _b = type === "weierstrass" ? "b" : "d";
    const params = ["Gx", "Gy", "a", _b];
    for (const p of params) {
      if (!Fp.isValid(CURVE[p]))
        throw new Error(`CURVE.${p} must be valid field element of CURVE.Fp`);
    }
    CURVE = Object.freeze(Object.assign({}, CURVE));
    return { CURVE, Fp, Fn };
  }
  function createKeygen(randomSecretKey, getPublicKey2) {
    return function keygen(seed) {
      const secretKey = randomSecretKey(seed);
      return { secretKey, publicKey: getPublicKey2(secretKey) };
    };
  }

  // node_modules/@noble/hashes/hmac.js
  var _HMAC = class {
    oHash;
    iHash;
    blockLen;
    outputLen;
    finished = false;
    destroyed = false;
    constructor(hash, key) {
      ahash(hash);
      abytes(key, void 0, "key");
      this.iHash = hash.create();
      if (typeof this.iHash.update !== "function")
        throw new Error("Expected instance of class which extends utils.Hash");
      this.blockLen = this.iHash.blockLen;
      this.outputLen = this.iHash.outputLen;
      const blockLen = this.blockLen;
      const pad2 = new Uint8Array(blockLen);
      pad2.set(key.length > blockLen ? hash.create().update(key).digest() : key);
      for (let i2 = 0; i2 < pad2.length; i2++)
        pad2[i2] ^= 54;
      this.iHash.update(pad2);
      this.oHash = hash.create();
      for (let i2 = 0; i2 < pad2.length; i2++)
        pad2[i2] ^= 54 ^ 92;
      this.oHash.update(pad2);
      clean(pad2);
    }
    update(buf) {
      aexists(this);
      this.iHash.update(buf);
      return this;
    }
    digestInto(out) {
      aexists(this);
      abytes(out, this.outputLen, "output");
      this.finished = true;
      this.iHash.digestInto(out);
      this.oHash.update(out);
      this.oHash.digestInto(out);
      this.destroy();
    }
    digest() {
      const out = new Uint8Array(this.oHash.outputLen);
      this.digestInto(out);
      return out;
    }
    _cloneInto(to) {
      to ||= Object.create(Object.getPrototypeOf(this), {});
      const { oHash, iHash, finished, destroyed, blockLen, outputLen } = this;
      to = to;
      to.finished = finished;
      to.destroyed = destroyed;
      to.blockLen = blockLen;
      to.outputLen = outputLen;
      to.oHash = oHash._cloneInto(to.oHash);
      to.iHash = iHash._cloneInto(to.iHash);
      return to;
    }
    clone() {
      return this._cloneInto();
    }
    destroy() {
      this.destroyed = true;
      this.oHash.destroy();
      this.iHash.destroy();
    }
  };
  var hmac = (hash, key, message) => new _HMAC(hash, key).update(message).digest();
  hmac.create = (hash, key) => new _HMAC(hash, key);

  // node_modules/@noble/curves/abstract/weierstrass.js
  var divNearest = (num2, den) => (num2 + (num2 >= 0 ? den : -den) / _2n2) / den;
  function _splitEndoScalar(k, basis, n) {
    const [[a1, b1], [a2, b2]] = basis;
    const c1 = divNearest(b2 * k, n);
    const c2 = divNearest(-b1 * k, n);
    let k1 = k - c1 * a1 - c2 * a2;
    let k2 = -c1 * b1 - c2 * b2;
    const k1neg = k1 < _0n4;
    const k2neg = k2 < _0n4;
    if (k1neg)
      k1 = -k1;
    if (k2neg)
      k2 = -k2;
    const MAX_NUM = bitMask(Math.ceil(bitLen(n) / 2)) + _1n4;
    if (k1 < _0n4 || k1 >= MAX_NUM || k2 < _0n4 || k2 >= MAX_NUM) {
      throw new Error("splitScalar (endomorphism): failed, k=" + k);
    }
    return { k1neg, k1, k2neg, k2 };
  }
  function validateSigFormat(format) {
    if (!["compact", "recovered", "der"].includes(format))
      throw new Error('Signature format must be "compact", "recovered", or "der"');
    return format;
  }
  function validateSigOpts(opts, def) {
    const optsn = {};
    for (let optName of Object.keys(def)) {
      optsn[optName] = opts[optName] === void 0 ? def[optName] : opts[optName];
    }
    abool(optsn.lowS, "lowS");
    abool(optsn.prehash, "prehash");
    if (optsn.format !== void 0)
      validateSigFormat(optsn.format);
    return optsn;
  }
  var DERErr = class extends Error {
    constructor(m = "") {
      super(m);
    }
  };
  var DER = {
    // asn.1 DER encoding utils
    Err: DERErr,
    // Basic building block is TLV (Tag-Length-Value)
    _tlv: {
      encode: (tag, data) => {
        const { Err: E } = DER;
        if (tag < 0 || tag > 256)
          throw new E("tlv.encode: wrong tag");
        if (data.length & 1)
          throw new E("tlv.encode: unpadded data");
        const dataLen = data.length / 2;
        const len = numberToHexUnpadded(dataLen);
        if (len.length / 2 & 128)
          throw new E("tlv.encode: long form length too big");
        const lenLen = dataLen > 127 ? numberToHexUnpadded(len.length / 2 | 128) : "";
        const t = numberToHexUnpadded(tag);
        return t + lenLen + len + data;
      },
      // v - value, l - left bytes (unparsed)
      decode(tag, data) {
        const { Err: E } = DER;
        let pos = 0;
        if (tag < 0 || tag > 256)
          throw new E("tlv.encode: wrong tag");
        if (data.length < 2 || data[pos++] !== tag)
          throw new E("tlv.decode: wrong tlv");
        const first = data[pos++];
        const isLong = !!(first & 128);
        let length = 0;
        if (!isLong)
          length = first;
        else {
          const lenLen = first & 127;
          if (!lenLen)
            throw new E("tlv.decode(long): indefinite length not supported");
          if (lenLen > 4)
            throw new E("tlv.decode(long): byte length is too big");
          const lengthBytes = data.subarray(pos, pos + lenLen);
          if (lengthBytes.length !== lenLen)
            throw new E("tlv.decode: length bytes not complete");
          if (lengthBytes[0] === 0)
            throw new E("tlv.decode(long): zero leftmost byte");
          for (const b of lengthBytes)
            length = length << 8 | b;
          pos += lenLen;
          if (length < 128)
            throw new E("tlv.decode(long): not minimal encoding");
        }
        const v = data.subarray(pos, pos + length);
        if (v.length !== length)
          throw new E("tlv.decode: wrong value length");
        return { v, l: data.subarray(pos + length) };
      }
    },
    // https://crypto.stackexchange.com/a/57734 Leftmost bit of first byte is 'negative' flag,
    // since we always use positive integers here. It must always be empty:
    // - add zero byte if exists
    // - if next byte doesn't have a flag, leading zero is not allowed (minimal encoding)
    _int: {
      encode(num2) {
        const { Err: E } = DER;
        if (num2 < _0n4)
          throw new E("integer: negative integers are not allowed");
        let hex = numberToHexUnpadded(num2);
        if (Number.parseInt(hex[0], 16) & 8)
          hex = "00" + hex;
        if (hex.length & 1)
          throw new E("unexpected DER parsing assertion: unpadded hex");
        return hex;
      },
      decode(data) {
        const { Err: E } = DER;
        if (data[0] & 128)
          throw new E("invalid signature integer: negative");
        if (data[0] === 0 && !(data[1] & 128))
          throw new E("invalid signature integer: unnecessary leading zero");
        return bytesToNumberBE(data);
      }
    },
    toSig(bytes) {
      const { Err: E, _int: int, _tlv: tlv } = DER;
      const data = abytes(bytes, void 0, "signature");
      const { v: seqBytes, l: seqLeftBytes } = tlv.decode(48, data);
      if (seqLeftBytes.length)
        throw new E("invalid signature: left bytes after parsing");
      const { v: rBytes, l: rLeftBytes } = tlv.decode(2, seqBytes);
      const { v: sBytes, l: sLeftBytes } = tlv.decode(2, rLeftBytes);
      if (sLeftBytes.length)
        throw new E("invalid signature: left bytes after parsing");
      return { r: int.decode(rBytes), s: int.decode(sBytes) };
    },
    hexFromSig(sig) {
      const { _tlv: tlv, _int: int } = DER;
      const rs = tlv.encode(2, int.encode(sig.r));
      const ss = tlv.encode(2, int.encode(sig.s));
      const seq = rs + ss;
      return tlv.encode(48, seq);
    }
  };
  var _0n4 = BigInt(0);
  var _1n4 = BigInt(1);
  var _2n2 = BigInt(2);
  var _3n2 = BigInt(3);
  var _4n2 = BigInt(4);
  function weierstrass(params, extraOpts = {}) {
    const validated = createCurveFields("weierstrass", params, extraOpts);
    const { Fp, Fn } = validated;
    let CURVE = validated.CURVE;
    const { h: cofactor, n: CURVE_ORDER } = CURVE;
    validateObject(extraOpts, {}, {
      allowInfinityPoint: "boolean",
      clearCofactor: "function",
      isTorsionFree: "function",
      fromBytes: "function",
      toBytes: "function",
      endo: "object"
    });
    const { endo } = extraOpts;
    if (endo) {
      if (!Fp.is0(CURVE.a) || typeof endo.beta !== "bigint" || !Array.isArray(endo.basises)) {
        throw new Error('invalid endo: expected "beta": bigint and "basises": array');
      }
    }
    const lengths = getWLengths(Fp, Fn);
    function assertCompressionIsSupported() {
      if (!Fp.isOdd)
        throw new Error("compression is not supported: Field does not have .isOdd()");
    }
    function pointToBytes2(_c, point, isCompressed) {
      const { x, y } = point.toAffine();
      const bx = Fp.toBytes(x);
      abool(isCompressed, "isCompressed");
      if (isCompressed) {
        assertCompressionIsSupported();
        const hasEvenY = !Fp.isOdd(y);
        return concatBytes(pprefix(hasEvenY), bx);
      } else {
        return concatBytes(Uint8Array.of(4), bx, Fp.toBytes(y));
      }
    }
    function pointFromBytes(bytes) {
      abytes(bytes, void 0, "Point");
      const { publicKey: comp, publicKeyUncompressed: uncomp } = lengths;
      const length = bytes.length;
      const head = bytes[0];
      const tail = bytes.subarray(1);
      if (length === comp && (head === 2 || head === 3)) {
        const x = Fp.fromBytes(tail);
        if (!Fp.isValid(x))
          throw new Error("bad point: is not on curve, wrong x");
        const y2 = weierstrassEquation(x);
        let y;
        try {
          y = Fp.sqrt(y2);
        } catch (sqrtError) {
          const err = sqrtError instanceof Error ? ": " + sqrtError.message : "";
          throw new Error("bad point: is not on curve, sqrt error" + err);
        }
        assertCompressionIsSupported();
        const evenY = Fp.isOdd(y);
        const evenH = (head & 1) === 1;
        if (evenH !== evenY)
          y = Fp.neg(y);
        return { x, y };
      } else if (length === uncomp && head === 4) {
        const L = Fp.BYTES;
        const x = Fp.fromBytes(tail.subarray(0, L));
        const y = Fp.fromBytes(tail.subarray(L, L * 2));
        if (!isValidXY(x, y))
          throw new Error("bad point: is not on curve");
        return { x, y };
      } else {
        throw new Error(`bad point: got length ${length}, expected compressed=${comp} or uncompressed=${uncomp}`);
      }
    }
    const encodePoint = extraOpts.toBytes || pointToBytes2;
    const decodePoint = extraOpts.fromBytes || pointFromBytes;
    function weierstrassEquation(x) {
      const x2 = Fp.sqr(x);
      const x3 = Fp.mul(x2, x);
      return Fp.add(Fp.add(x3, Fp.mul(x, CURVE.a)), CURVE.b);
    }
    function isValidXY(x, y) {
      const left = Fp.sqr(y);
      const right = weierstrassEquation(x);
      return Fp.eql(left, right);
    }
    if (!isValidXY(CURVE.Gx, CURVE.Gy))
      throw new Error("bad curve params: generator point");
    const _4a3 = Fp.mul(Fp.pow(CURVE.a, _3n2), _4n2);
    const _27b2 = Fp.mul(Fp.sqr(CURVE.b), BigInt(27));
    if (Fp.is0(Fp.add(_4a3, _27b2)))
      throw new Error("bad curve params: a or b");
    function acoord(title, n, banZero = false) {
      if (!Fp.isValid(n) || banZero && Fp.is0(n))
        throw new Error(`bad point coordinate ${title}`);
      return n;
    }
    function aprjpoint(other) {
      if (!(other instanceof Point))
        throw new Error("Weierstrass Point expected");
    }
    function splitEndoScalarN(k) {
      if (!endo || !endo.basises)
        throw new Error("no endo");
      return _splitEndoScalar(k, endo.basises, Fn.ORDER);
    }
    const toAffineMemo = memoized((p, iz) => {
      const { X, Y, Z } = p;
      if (Fp.eql(Z, Fp.ONE))
        return { x: X, y: Y };
      const is0 = p.is0();
      if (iz == null)
        iz = is0 ? Fp.ONE : Fp.inv(Z);
      const x = Fp.mul(X, iz);
      const y = Fp.mul(Y, iz);
      const zz = Fp.mul(Z, iz);
      if (is0)
        return { x: Fp.ZERO, y: Fp.ZERO };
      if (!Fp.eql(zz, Fp.ONE))
        throw new Error("invZ was invalid");
      return { x, y };
    });
    const assertValidMemo = memoized((p) => {
      if (p.is0()) {
        if (extraOpts.allowInfinityPoint && !Fp.is0(p.Y))
          return;
        throw new Error("bad point: ZERO");
      }
      const { x, y } = p.toAffine();
      if (!Fp.isValid(x) || !Fp.isValid(y))
        throw new Error("bad point: x or y not field elements");
      if (!isValidXY(x, y))
        throw new Error("bad point: equation left != right");
      if (!p.isTorsionFree())
        throw new Error("bad point: not in prime-order subgroup");
      return true;
    });
    function finishEndo(endoBeta, k1p, k2p, k1neg, k2neg) {
      k2p = new Point(Fp.mul(k2p.X, endoBeta), k2p.Y, k2p.Z);
      k1p = negateCt(k1neg, k1p);
      k2p = negateCt(k2neg, k2p);
      return k1p.add(k2p);
    }
    class Point {
      // base / generator point
      static BASE = new Point(CURVE.Gx, CURVE.Gy, Fp.ONE);
      // zero / infinity / identity point
      static ZERO = new Point(Fp.ZERO, Fp.ONE, Fp.ZERO);
      // 0, 1, 0
      // math field
      static Fp = Fp;
      // scalar field
      static Fn = Fn;
      X;
      Y;
      Z;
      /** Does NOT validate if the point is valid. Use `.assertValidity()`. */
      constructor(X, Y, Z) {
        this.X = acoord("x", X);
        this.Y = acoord("y", Y, true);
        this.Z = acoord("z", Z);
        Object.freeze(this);
      }
      static CURVE() {
        return CURVE;
      }
      /** Does NOT validate if the point is valid. Use `.assertValidity()`. */
      static fromAffine(p) {
        const { x, y } = p || {};
        if (!p || !Fp.isValid(x) || !Fp.isValid(y))
          throw new Error("invalid affine point");
        if (p instanceof Point)
          throw new Error("projective point not allowed");
        if (Fp.is0(x) && Fp.is0(y))
          return Point.ZERO;
        return new Point(x, y, Fp.ONE);
      }
      static fromBytes(bytes) {
        const P = Point.fromAffine(decodePoint(abytes(bytes, void 0, "point")));
        P.assertValidity();
        return P;
      }
      static fromHex(hex) {
        return Point.fromBytes(hexToBytes(hex));
      }
      get x() {
        return this.toAffine().x;
      }
      get y() {
        return this.toAffine().y;
      }
      /**
       *
       * @param windowSize
       * @param isLazy true will defer table computation until the first multiplication
       * @returns
       */
      precompute(windowSize = 8, isLazy = true) {
        wnaf.createCache(this, windowSize);
        if (!isLazy)
          this.multiply(_3n2);
        return this;
      }
      // TODO: return `this`
      /** A point on curve is valid if it conforms to equation. */
      assertValidity() {
        assertValidMemo(this);
      }
      hasEvenY() {
        const { y } = this.toAffine();
        if (!Fp.isOdd)
          throw new Error("Field doesn't support isOdd");
        return !Fp.isOdd(y);
      }
      /** Compare one point to another. */
      equals(other) {
        aprjpoint(other);
        const { X: X1, Y: Y1, Z: Z1 } = this;
        const { X: X2, Y: Y2, Z: Z2 } = other;
        const U1 = Fp.eql(Fp.mul(X1, Z2), Fp.mul(X2, Z1));
        const U2 = Fp.eql(Fp.mul(Y1, Z2), Fp.mul(Y2, Z1));
        return U1 && U2;
      }
      /** Flips point to one corresponding to (x, -y) in Affine coordinates. */
      negate() {
        return new Point(this.X, Fp.neg(this.Y), this.Z);
      }
      // Renes-Costello-Batina exception-free doubling formula.
      // There is 30% faster Jacobian formula, but it is not complete.
      // https://eprint.iacr.org/2015/1060, algorithm 3
      // Cost: 8M + 3S + 3*a + 2*b3 + 15add.
      double() {
        const { a, b } = CURVE;
        const b3 = Fp.mul(b, _3n2);
        const { X: X1, Y: Y1, Z: Z1 } = this;
        let X3 = Fp.ZERO, Y3 = Fp.ZERO, Z3 = Fp.ZERO;
        let t0 = Fp.mul(X1, X1);
        let t1 = Fp.mul(Y1, Y1);
        let t2 = Fp.mul(Z1, Z1);
        let t3 = Fp.mul(X1, Y1);
        t3 = Fp.add(t3, t3);
        Z3 = Fp.mul(X1, Z1);
        Z3 = Fp.add(Z3, Z3);
        X3 = Fp.mul(a, Z3);
        Y3 = Fp.mul(b3, t2);
        Y3 = Fp.add(X3, Y3);
        X3 = Fp.sub(t1, Y3);
        Y3 = Fp.add(t1, Y3);
        Y3 = Fp.mul(X3, Y3);
        X3 = Fp.mul(t3, X3);
        Z3 = Fp.mul(b3, Z3);
        t2 = Fp.mul(a, t2);
        t3 = Fp.sub(t0, t2);
        t3 = Fp.mul(a, t3);
        t3 = Fp.add(t3, Z3);
        Z3 = Fp.add(t0, t0);
        t0 = Fp.add(Z3, t0);
        t0 = Fp.add(t0, t2);
        t0 = Fp.mul(t0, t3);
        Y3 = Fp.add(Y3, t0);
        t2 = Fp.mul(Y1, Z1);
        t2 = Fp.add(t2, t2);
        t0 = Fp.mul(t2, t3);
        X3 = Fp.sub(X3, t0);
        Z3 = Fp.mul(t2, t1);
        Z3 = Fp.add(Z3, Z3);
        Z3 = Fp.add(Z3, Z3);
        return new Point(X3, Y3, Z3);
      }
      // Renes-Costello-Batina exception-free addition formula.
      // There is 30% faster Jacobian formula, but it is not complete.
      // https://eprint.iacr.org/2015/1060, algorithm 1
      // Cost: 12M + 0S + 3*a + 3*b3 + 23add.
      add(other) {
        aprjpoint(other);
        const { X: X1, Y: Y1, Z: Z1 } = this;
        const { X: X2, Y: Y2, Z: Z2 } = other;
        let X3 = Fp.ZERO, Y3 = Fp.ZERO, Z3 = Fp.ZERO;
        const a = CURVE.a;
        const b3 = Fp.mul(CURVE.b, _3n2);
        let t0 = Fp.mul(X1, X2);
        let t1 = Fp.mul(Y1, Y2);
        let t2 = Fp.mul(Z1, Z2);
        let t3 = Fp.add(X1, Y1);
        let t4 = Fp.add(X2, Y2);
        t3 = Fp.mul(t3, t4);
        t4 = Fp.add(t0, t1);
        t3 = Fp.sub(t3, t4);
        t4 = Fp.add(X1, Z1);
        let t5 = Fp.add(X2, Z2);
        t4 = Fp.mul(t4, t5);
        t5 = Fp.add(t0, t2);
        t4 = Fp.sub(t4, t5);
        t5 = Fp.add(Y1, Z1);
        X3 = Fp.add(Y2, Z2);
        t5 = Fp.mul(t5, X3);
        X3 = Fp.add(t1, t2);
        t5 = Fp.sub(t5, X3);
        Z3 = Fp.mul(a, t4);
        X3 = Fp.mul(b3, t2);
        Z3 = Fp.add(X3, Z3);
        X3 = Fp.sub(t1, Z3);
        Z3 = Fp.add(t1, Z3);
        Y3 = Fp.mul(X3, Z3);
        t1 = Fp.add(t0, t0);
        t1 = Fp.add(t1, t0);
        t2 = Fp.mul(a, t2);
        t4 = Fp.mul(b3, t4);
        t1 = Fp.add(t1, t2);
        t2 = Fp.sub(t0, t2);
        t2 = Fp.mul(a, t2);
        t4 = Fp.add(t4, t2);
        t0 = Fp.mul(t1, t4);
        Y3 = Fp.add(Y3, t0);
        t0 = Fp.mul(t5, t4);
        X3 = Fp.mul(t3, X3);
        X3 = Fp.sub(X3, t0);
        t0 = Fp.mul(t3, t1);
        Z3 = Fp.mul(t5, Z3);
        Z3 = Fp.add(Z3, t0);
        return new Point(X3, Y3, Z3);
      }
      subtract(other) {
        return this.add(other.negate());
      }
      is0() {
        return this.equals(Point.ZERO);
      }
      /**
       * Constant time multiplication.
       * Uses wNAF method. Windowed method may be 10% faster,
       * but takes 2x longer to generate and consumes 2x memory.
       * Uses precomputes when available.
       * Uses endomorphism for Koblitz curves.
       * @param scalar by which the point would be multiplied
       * @returns New point
       */
      multiply(scalar) {
        const { endo: endo2 } = extraOpts;
        if (!Fn.isValidNot0(scalar))
          throw new Error("invalid scalar: out of range");
        let point, fake;
        const mul = (n) => wnaf.cached(this, n, (p) => normalizeZ(Point, p));
        if (endo2) {
          const { k1neg, k1, k2neg, k2 } = splitEndoScalarN(scalar);
          const { p: k1p, f: k1f } = mul(k1);
          const { p: k2p, f: k2f } = mul(k2);
          fake = k1f.add(k2f);
          point = finishEndo(endo2.beta, k1p, k2p, k1neg, k2neg);
        } else {
          const { p, f } = mul(scalar);
          point = p;
          fake = f;
        }
        return normalizeZ(Point, [point, fake])[0];
      }
      /**
       * Non-constant-time multiplication. Uses double-and-add algorithm.
       * It's faster, but should only be used when you don't care about
       * an exposed secret key e.g. sig verification, which works over *public* keys.
       */
      multiplyUnsafe(sc) {
        const { endo: endo2 } = extraOpts;
        const p = this;
        if (!Fn.isValid(sc))
          throw new Error("invalid scalar: out of range");
        if (sc === _0n4 || p.is0())
          return Point.ZERO;
        if (sc === _1n4)
          return p;
        if (wnaf.hasCache(this))
          return this.multiply(sc);
        if (endo2) {
          const { k1neg, k1, k2neg, k2 } = splitEndoScalarN(sc);
          const { p1, p2 } = mulEndoUnsafe(Point, p, k1, k2);
          return finishEndo(endo2.beta, p1, p2, k1neg, k2neg);
        } else {
          return wnaf.unsafe(p, sc);
        }
      }
      /**
       * Converts Projective point to affine (x, y) coordinates.
       * @param invertedZ Z^-1 (inverted zero) - optional, precomputation is useful for invertBatch
       */
      toAffine(invertedZ) {
        return toAffineMemo(this, invertedZ);
      }
      /**
       * Checks whether Point is free of torsion elements (is in prime subgroup).
       * Always torsion-free for cofactor=1 curves.
       */
      isTorsionFree() {
        const { isTorsionFree } = extraOpts;
        if (cofactor === _1n4)
          return true;
        if (isTorsionFree)
          return isTorsionFree(Point, this);
        return wnaf.unsafe(this, CURVE_ORDER).is0();
      }
      clearCofactor() {
        const { clearCofactor } = extraOpts;
        if (cofactor === _1n4)
          return this;
        if (clearCofactor)
          return clearCofactor(Point, this);
        return this.multiplyUnsafe(cofactor);
      }
      isSmallOrder() {
        return this.multiplyUnsafe(cofactor).is0();
      }
      toBytes(isCompressed = true) {
        abool(isCompressed, "isCompressed");
        this.assertValidity();
        return encodePoint(Point, this, isCompressed);
      }
      toHex(isCompressed = true) {
        return bytesToHex(this.toBytes(isCompressed));
      }
      toString() {
        return `<Point ${this.is0() ? "ZERO" : this.toHex()}>`;
      }
    }
    const bits = Fn.BITS;
    const wnaf = new wNAF(Point, extraOpts.endo ? Math.ceil(bits / 2) : bits);
    Point.BASE.precompute(8);
    return Point;
  }
  function pprefix(hasEvenY) {
    return Uint8Array.of(hasEvenY ? 2 : 3);
  }
  function getWLengths(Fp, Fn) {
    return {
      secretKey: Fn.BYTES,
      publicKey: 1 + Fp.BYTES,
      publicKeyUncompressed: 1 + 2 * Fp.BYTES,
      publicKeyHasPrefix: true,
      signature: 2 * Fn.BYTES
    };
  }
  function ecdh(Point, ecdhOpts = {}) {
    const { Fn } = Point;
    const randomBytes_ = ecdhOpts.randomBytes || randomBytes;
    const lengths = Object.assign(getWLengths(Point.Fp, Fn), { seed: getMinHashLength(Fn.ORDER) });
    function isValidSecretKey(secretKey) {
      try {
        const num2 = Fn.fromBytes(secretKey);
        return Fn.isValidNot0(num2);
      } catch (error) {
        return false;
      }
    }
    function isValidPublicKey(publicKey, isCompressed) {
      const { publicKey: comp, publicKeyUncompressed } = lengths;
      try {
        const l = publicKey.length;
        if (isCompressed === true && l !== comp)
          return false;
        if (isCompressed === false && l !== publicKeyUncompressed)
          return false;
        return !!Point.fromBytes(publicKey);
      } catch (error) {
        return false;
      }
    }
    function randomSecretKey(seed = randomBytes_(lengths.seed)) {
      return mapHashToField(abytes(seed, lengths.seed, "seed"), Fn.ORDER);
    }
    function getPublicKey2(secretKey, isCompressed = true) {
      return Point.BASE.multiply(Fn.fromBytes(secretKey)).toBytes(isCompressed);
    }
    function isProbPub(item) {
      const { secretKey, publicKey, publicKeyUncompressed } = lengths;
      if (!isBytes(item))
        return void 0;
      if ("_lengths" in Fn && Fn._lengths || secretKey === publicKey)
        return void 0;
      const l = abytes(item, void 0, "key").length;
      return l === publicKey || l === publicKeyUncompressed;
    }
    function getSharedSecret(secretKeyA, publicKeyB, isCompressed = true) {
      if (isProbPub(secretKeyA) === true)
        throw new Error("first arg must be private key");
      if (isProbPub(publicKeyB) === false)
        throw new Error("second arg must be public key");
      const s = Fn.fromBytes(secretKeyA);
      const b = Point.fromBytes(publicKeyB);
      return b.multiply(s).toBytes(isCompressed);
    }
    const utils = {
      isValidSecretKey,
      isValidPublicKey,
      randomSecretKey
    };
    const keygen = createKeygen(randomSecretKey, getPublicKey2);
    return Object.freeze({ getPublicKey: getPublicKey2, getSharedSecret, keygen, Point, utils, lengths });
  }
  function ecdsa(Point, hash, ecdsaOpts = {}) {
    ahash(hash);
    validateObject(ecdsaOpts, {}, {
      hmac: "function",
      lowS: "boolean",
      randomBytes: "function",
      bits2int: "function",
      bits2int_modN: "function"
    });
    ecdsaOpts = Object.assign({}, ecdsaOpts);
    const randomBytes3 = ecdsaOpts.randomBytes || randomBytes;
    const hmac2 = ecdsaOpts.hmac || ((key, msg) => hmac(hash, key, msg));
    const { Fp, Fn } = Point;
    const { ORDER: CURVE_ORDER, BITS: fnBits } = Fn;
    const { keygen, getPublicKey: getPublicKey2, getSharedSecret, utils, lengths } = ecdh(Point, ecdsaOpts);
    const defaultSigOpts = {
      prehash: true,
      lowS: typeof ecdsaOpts.lowS === "boolean" ? ecdsaOpts.lowS : true,
      format: "compact",
      extraEntropy: false
    };
    const hasLargeCofactor = CURVE_ORDER * _2n2 < Fp.ORDER;
    function isBiggerThanHalfOrder(number) {
      const HALF = CURVE_ORDER >> _1n4;
      return number > HALF;
    }
    function validateRS(title, num2) {
      if (!Fn.isValidNot0(num2))
        throw new Error(`invalid signature ${title}: out of range 1..Point.Fn.ORDER`);
      return num2;
    }
    function assertSmallCofactor() {
      if (hasLargeCofactor)
        throw new Error('"recovered" sig type is not supported for cofactor >2 curves');
    }
    function validateSigLength(bytes, format) {
      validateSigFormat(format);
      const size = lengths.signature;
      const sizer = format === "compact" ? size : format === "recovered" ? size + 1 : void 0;
      return abytes(bytes, sizer);
    }
    class Signature {
      r;
      s;
      recovery;
      constructor(r, s, recovery) {
        this.r = validateRS("r", r);
        this.s = validateRS("s", s);
        if (recovery != null) {
          assertSmallCofactor();
          if (![0, 1, 2, 3].includes(recovery))
            throw new Error("invalid recovery id");
          this.recovery = recovery;
        }
        Object.freeze(this);
      }
      static fromBytes(bytes, format = defaultSigOpts.format) {
        validateSigLength(bytes, format);
        let recid;
        if (format === "der") {
          const { r: r2, s: s2 } = DER.toSig(abytes(bytes));
          return new Signature(r2, s2);
        }
        if (format === "recovered") {
          recid = bytes[0];
          format = "compact";
          bytes = bytes.subarray(1);
        }
        const L = lengths.signature / 2;
        const r = bytes.subarray(0, L);
        const s = bytes.subarray(L, L * 2);
        return new Signature(Fn.fromBytes(r), Fn.fromBytes(s), recid);
      }
      static fromHex(hex, format) {
        return this.fromBytes(hexToBytes(hex), format);
      }
      assertRecovery() {
        const { recovery } = this;
        if (recovery == null)
          throw new Error("invalid recovery id: must be present");
        return recovery;
      }
      addRecoveryBit(recovery) {
        return new Signature(this.r, this.s, recovery);
      }
      recoverPublicKey(messageHash) {
        const { r, s } = this;
        const recovery = this.assertRecovery();
        const radj = recovery === 2 || recovery === 3 ? r + CURVE_ORDER : r;
        if (!Fp.isValid(radj))
          throw new Error("invalid recovery id: sig.r+curve.n != R.x");
        const x = Fp.toBytes(radj);
        const R = Point.fromBytes(concatBytes(pprefix((recovery & 1) === 0), x));
        const ir = Fn.inv(radj);
        const h = bits2int_modN(abytes(messageHash, void 0, "msgHash"));
        const u1 = Fn.create(-h * ir);
        const u2 = Fn.create(s * ir);
        const Q = Point.BASE.multiplyUnsafe(u1).add(R.multiplyUnsafe(u2));
        if (Q.is0())
          throw new Error("invalid recovery: point at infinify");
        Q.assertValidity();
        return Q;
      }
      // Signatures should be low-s, to prevent malleability.
      hasHighS() {
        return isBiggerThanHalfOrder(this.s);
      }
      toBytes(format = defaultSigOpts.format) {
        validateSigFormat(format);
        if (format === "der")
          return hexToBytes(DER.hexFromSig(this));
        const { r, s } = this;
        const rb = Fn.toBytes(r);
        const sb = Fn.toBytes(s);
        if (format === "recovered") {
          assertSmallCofactor();
          return concatBytes(Uint8Array.of(this.assertRecovery()), rb, sb);
        }
        return concatBytes(rb, sb);
      }
      toHex(format) {
        return bytesToHex(this.toBytes(format));
      }
    }
    const bits2int = ecdsaOpts.bits2int || function bits2int_def(bytes) {
      if (bytes.length > 8192)
        throw new Error("input is too large");
      const num2 = bytesToNumberBE(bytes);
      const delta = bytes.length * 8 - fnBits;
      return delta > 0 ? num2 >> BigInt(delta) : num2;
    };
    const bits2int_modN = ecdsaOpts.bits2int_modN || function bits2int_modN_def(bytes) {
      return Fn.create(bits2int(bytes));
    };
    const ORDER_MASK = bitMask(fnBits);
    function int2octets(num2) {
      aInRange("num < 2^" + fnBits, num2, _0n4, ORDER_MASK);
      return Fn.toBytes(num2);
    }
    function validateMsgAndHash(message, prehash) {
      abytes(message, void 0, "message");
      return prehash ? abytes(hash(message), void 0, "prehashed message") : message;
    }
    function prepSig(message, secretKey, opts) {
      const { lowS, prehash, extraEntropy } = validateSigOpts(opts, defaultSigOpts);
      message = validateMsgAndHash(message, prehash);
      const h1int = bits2int_modN(message);
      const d = Fn.fromBytes(secretKey);
      if (!Fn.isValidNot0(d))
        throw new Error("invalid private key");
      const seedArgs = [int2octets(d), int2octets(h1int)];
      if (extraEntropy != null && extraEntropy !== false) {
        const e = extraEntropy === true ? randomBytes3(lengths.secretKey) : extraEntropy;
        seedArgs.push(abytes(e, void 0, "extraEntropy"));
      }
      const seed = concatBytes(...seedArgs);
      const m = h1int;
      function k2sig(kBytes) {
        const k = bits2int(kBytes);
        if (!Fn.isValidNot0(k))
          return;
        const ik = Fn.inv(k);
        const q = Point.BASE.multiply(k).toAffine();
        const r = Fn.create(q.x);
        if (r === _0n4)
          return;
        const s = Fn.create(ik * Fn.create(m + r * d));
        if (s === _0n4)
          return;
        let recovery = (q.x === r ? 0 : 2) | Number(q.y & _1n4);
        let normS = s;
        if (lowS && isBiggerThanHalfOrder(s)) {
          normS = Fn.neg(s);
          recovery ^= 1;
        }
        return new Signature(r, normS, hasLargeCofactor ? void 0 : recovery);
      }
      return { seed, k2sig };
    }
    function sign(message, secretKey, opts = {}) {
      const { seed, k2sig } = prepSig(message, secretKey, opts);
      const drbg = createHmacDrbg(hash.outputLen, Fn.BYTES, hmac2);
      const sig = drbg(seed, k2sig);
      return sig.toBytes(opts.format);
    }
    function verify(signature, message, publicKey, opts = {}) {
      const { lowS, prehash, format } = validateSigOpts(opts, defaultSigOpts);
      publicKey = abytes(publicKey, void 0, "publicKey");
      message = validateMsgAndHash(message, prehash);
      if (!isBytes(signature)) {
        const end = signature instanceof Signature ? ", use sig.toBytes()" : "";
        throw new Error("verify expects Uint8Array signature" + end);
      }
      validateSigLength(signature, format);
      try {
        const sig = Signature.fromBytes(signature, format);
        const P = Point.fromBytes(publicKey);
        if (lowS && sig.hasHighS())
          return false;
        const { r, s } = sig;
        const h = bits2int_modN(message);
        const is = Fn.inv(s);
        const u1 = Fn.create(h * is);
        const u2 = Fn.create(r * is);
        const R = Point.BASE.multiplyUnsafe(u1).add(P.multiplyUnsafe(u2));
        if (R.is0())
          return false;
        const v = Fn.create(R.x);
        return v === r;
      } catch (e) {
        return false;
      }
    }
    function recoverPublicKey(signature, message, opts = {}) {
      const { prehash } = validateSigOpts(opts, defaultSigOpts);
      message = validateMsgAndHash(message, prehash);
      return Signature.fromBytes(signature, "recovered").recoverPublicKey(message).toBytes();
    }
    return Object.freeze({
      keygen,
      getPublicKey: getPublicKey2,
      getSharedSecret,
      utils,
      lengths,
      Point,
      sign,
      verify,
      recoverPublicKey,
      Signature,
      hash
    });
  }

  // node_modules/@noble/curves/secp256k1.js
  var secp256k1_CURVE = {
    p: BigInt("0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2f"),
    n: BigInt("0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141"),
    h: BigInt(1),
    a: BigInt(0),
    b: BigInt(7),
    Gx: BigInt("0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798"),
    Gy: BigInt("0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8")
  };
  var secp256k1_ENDO = {
    beta: BigInt("0x7ae96a2b657c07106e64479eac3434e99cf0497512f58995c1396c28719501ee"),
    basises: [
      [BigInt("0x3086d221a7d46bcde86c90e49284eb15"), -BigInt("0xe4437ed6010e88286f547fa90abfe4c3")],
      [BigInt("0x114ca50f7a8e2f3f657c1108d9d44cfd8"), BigInt("0x3086d221a7d46bcde86c90e49284eb15")]
    ]
  };
  var _0n5 = /* @__PURE__ */ BigInt(0);
  var _2n3 = /* @__PURE__ */ BigInt(2);
  function sqrtMod(y) {
    const P = secp256k1_CURVE.p;
    const _3n3 = BigInt(3), _6n = BigInt(6), _11n = BigInt(11), _22n = BigInt(22);
    const _23n = BigInt(23), _44n = BigInt(44), _88n = BigInt(88);
    const b2 = y * y * y % P;
    const b3 = b2 * b2 * y % P;
    const b6 = pow2(b3, _3n3, P) * b3 % P;
    const b9 = pow2(b6, _3n3, P) * b3 % P;
    const b11 = pow2(b9, _2n3, P) * b2 % P;
    const b22 = pow2(b11, _11n, P) * b11 % P;
    const b44 = pow2(b22, _22n, P) * b22 % P;
    const b88 = pow2(b44, _44n, P) * b44 % P;
    const b176 = pow2(b88, _88n, P) * b88 % P;
    const b220 = pow2(b176, _44n, P) * b44 % P;
    const b223 = pow2(b220, _3n3, P) * b3 % P;
    const t1 = pow2(b223, _23n, P) * b22 % P;
    const t2 = pow2(t1, _6n, P) * b2 % P;
    const root = pow2(t2, _2n3, P);
    if (!Fpk1.eql(Fpk1.sqr(root), y))
      throw new Error("Cannot find square root");
    return root;
  }
  var Fpk1 = Field(secp256k1_CURVE.p, { sqrt: sqrtMod });
  var Pointk1 = /* @__PURE__ */ weierstrass(secp256k1_CURVE, {
    Fp: Fpk1,
    endo: secp256k1_ENDO
  });
  var secp256k1 = /* @__PURE__ */ ecdsa(Pointk1, sha256);
  var TAGGED_HASH_PREFIXES = {};
  function taggedHash(tag, ...messages) {
    let tagP = TAGGED_HASH_PREFIXES[tag];
    if (tagP === void 0) {
      const tagH = sha256(asciiToBytes(tag));
      tagP = concatBytes(tagH, tagH);
      TAGGED_HASH_PREFIXES[tag] = tagP;
    }
    return sha256(concatBytes(tagP, ...messages));
  }
  var pointToBytes = (point) => point.toBytes(true).slice(1);
  var hasEven = (y) => y % _2n3 === _0n5;
  function schnorrGetExtPubKey(priv) {
    const { Fn, BASE } = Pointk1;
    const d_ = Fn.fromBytes(priv);
    const p = BASE.multiply(d_);
    const scalar = hasEven(p.y) ? d_ : Fn.neg(d_);
    return { scalar, bytes: pointToBytes(p) };
  }
  function lift_x(x) {
    const Fp = Fpk1;
    if (!Fp.isValidNot0(x))
      throw new Error("invalid x: Fail if x ≥ p");
    const xx = Fp.create(x * x);
    const c = Fp.create(xx * x + BigInt(7));
    let y = Fp.sqrt(c);
    if (!hasEven(y))
      y = Fp.neg(y);
    const p = Pointk1.fromAffine({ x, y });
    p.assertValidity();
    return p;
  }
  var num = bytesToNumberBE;
  function challenge(...args) {
    return Pointk1.Fn.create(num(taggedHash("BIP0340/challenge", ...args)));
  }
  function schnorrGetPublicKey(secretKey) {
    return schnorrGetExtPubKey(secretKey).bytes;
  }
  function schnorrSign(message, secretKey, auxRand = randomBytes(32)) {
    const { Fn } = Pointk1;
    const m = abytes(message, void 0, "message");
    const { bytes: px, scalar: d } = schnorrGetExtPubKey(secretKey);
    const a = abytes(auxRand, 32, "auxRand");
    const t = Fn.toBytes(d ^ num(taggedHash("BIP0340/aux", a)));
    const rand = taggedHash("BIP0340/nonce", t, px, m);
    const { bytes: rx, scalar: k } = schnorrGetExtPubKey(rand);
    const e = challenge(rx, px, m);
    const sig = new Uint8Array(64);
    sig.set(rx, 0);
    sig.set(Fn.toBytes(Fn.create(k + e * d)), 32);
    if (!schnorrVerify(sig, m, px))
      throw new Error("sign: Invalid signature produced");
    return sig;
  }
  function schnorrVerify(signature, message, publicKey) {
    const { Fp, Fn, BASE } = Pointk1;
    const sig = abytes(signature, 64, "signature");
    const m = abytes(message, void 0, "message");
    const pub = abytes(publicKey, 32, "publicKey");
    try {
      const P = lift_x(num(pub));
      const r = num(sig.subarray(0, 32));
      if (!Fp.isValidNot0(r))
        return false;
      const s = num(sig.subarray(32, 64));
      if (!Fn.isValidNot0(s))
        return false;
      const e = challenge(Fn.toBytes(r), pointToBytes(P), m);
      const R = BASE.multiplyUnsafe(s).add(P.multiplyUnsafe(Fn.neg(e)));
      const { x, y } = R.toAffine();
      if (R.is0() || !hasEven(y) || x !== r)
        return false;
      return true;
    } catch (error) {
      return false;
    }
  }
  var schnorr = /* @__PURE__ */ (() => {
    const size = 32;
    const seedLength = 48;
    const randomSecretKey = (seed = randomBytes(seedLength)) => {
      return mapHashToField(seed, secp256k1_CURVE.n);
    };
    return {
      keygen: createKeygen(randomSecretKey, schnorrGetPublicKey),
      getPublicKey: schnorrGetPublicKey,
      sign: schnorrSign,
      verify: schnorrVerify,
      Point: Pointk1,
      utils: {
        randomSecretKey,
        taggedHash,
        lift_x,
        pointToBytes
      },
      lengths: {
        secretKey: size,
        publicKey: size,
        publicKeyHasPrefix: false,
        signature: size * 2,
        seed: seedLength
      }
    };
  })();

  // node_modules/nostr-tools/lib/esm/pure.js
  var utf8Decoder = new TextDecoder("utf-8");
  var utf8Encoder = new TextEncoder();
  function isHex32(input) {
    if (input.length !== 64)
      return false;
    for (let i2 = 0; i2 < 64; i2++) {
      let cc = input.charCodeAt(i2);
      if (isNaN(cc) || cc < 48 || cc > 102 || cc > 57 && cc < 97) {
        return false;
      }
    }
    return true;
  }
  var verifiedSymbol = /* @__PURE__ */ Symbol("verified");
  var isRecord = (obj) => obj instanceof Object;
  function validateEvent(event) {
    if (!isRecord(event))
      return false;
    if (typeof event.kind !== "number")
      return false;
    if (typeof event.content !== "string")
      return false;
    if (typeof event.created_at !== "number")
      return false;
    if (typeof event.pubkey !== "string")
      return false;
    if (!isHex32(event.pubkey))
      return false;
    if (!Array.isArray(event.tags))
      return false;
    for (let i2 = 0; i2 < event.tags.length; i2++) {
      let tag = event.tags[i2];
      if (!Array.isArray(tag))
        return false;
      for (let j = 0; j < tag.length; j++) {
        if (typeof tag[j] !== "string")
          return false;
      }
    }
    return true;
  }
  var JS = class {
    generateSecretKey() {
      return schnorr.utils.randomSecretKey();
    }
    getPublicKey(secretKey) {
      return bytesToHex(schnorr.getPublicKey(secretKey));
    }
    finalizeEvent(t, secretKey) {
      const event = t;
      event.pubkey = bytesToHex(schnorr.getPublicKey(secretKey));
      event.id = getEventHash(event);
      event.sig = bytesToHex(schnorr.sign(hexToBytes(getEventHash(event)), secretKey));
      event[verifiedSymbol] = true;
      return event;
    }
    verifyEvent(event) {
      if (typeof event[verifiedSymbol] === "boolean")
        return event[verifiedSymbol];
      try {
        const hash = getEventHash(event);
        if (hash !== event.id) {
          event[verifiedSymbol] = false;
          return false;
        }
        const valid = schnorr.verify(hexToBytes(event.sig), hexToBytes(hash), hexToBytes(event.pubkey));
        event[verifiedSymbol] = valid;
        return valid;
      } catch (err) {
        event[verifiedSymbol] = false;
        return false;
      }
    }
  };
  function serializeEvent(evt) {
    if (!validateEvent(evt))
      throw new Error("can't serialize event with wrong or missing properties");
    return JSON.stringify([0, evt.pubkey, evt.created_at, evt.kind, evt.tags, evt.content]);
  }
  function getEventHash(event) {
    let eventHash = sha256(utf8Encoder.encode(serializeEvent(event)));
    return bytesToHex(eventHash);
  }
  var i = new JS();
  var generateSecretKey = i.generateSecretKey;
  var getPublicKey = i.getPublicKey;
  var finalizeEvent = i.finalizeEvent;
  var verifyEvent = i.verifyEvent;

  // node_modules/@noble/ciphers/utils.js
  function isBytes2(a) {
    return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array";
  }
  function abool2(b) {
    if (typeof b !== "boolean")
      throw new Error(`boolean expected, not ${b}`);
  }
  function anumber2(n) {
    if (!Number.isSafeInteger(n) || n < 0)
      throw new Error("positive integer expected, got " + n);
  }
  function abytes2(value, length, title = "") {
    const bytes = isBytes2(value);
    const len = value?.length;
    const needsLen = length !== void 0;
    if (!bytes || needsLen && len !== length) {
      const prefix = title && `"${title}" `;
      const ofLen = needsLen ? ` of length ${length}` : "";
      const got = bytes ? `length=${len}` : `type=${typeof value}`;
      throw new Error(prefix + "expected Uint8Array" + ofLen + ", got " + got);
    }
    return value;
  }
  function aexists2(instance, checkFinished = true) {
    if (instance.destroyed)
      throw new Error("Hash instance has been destroyed");
    if (checkFinished && instance.finished)
      throw new Error("Hash#digest() has already been called");
  }
  function aoutput2(out, instance) {
    abytes2(out, void 0, "output");
    const min = instance.outputLen;
    if (out.length < min) {
      throw new Error("digestInto() expects output buffer of length at least " + min);
    }
  }
  function u32(arr) {
    return new Uint32Array(arr.buffer, arr.byteOffset, Math.floor(arr.byteLength / 4));
  }
  function clean2(...arrays) {
    for (let i2 = 0; i2 < arrays.length; i2++) {
      arrays[i2].fill(0);
    }
  }
  function createView2(arr) {
    return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
  }
  var isLE = /* @__PURE__ */ (() => new Uint8Array(new Uint32Array([287454020]).buffer)[0] === 68)();
  function checkOpts(defaults, opts) {
    if (opts == null || typeof opts !== "object")
      throw new Error("options must be defined");
    const merged = Object.assign(defaults, opts);
    return merged;
  }
  function equalBytes(a, b) {
    if (a.length !== b.length)
      return false;
    let diff = 0;
    for (let i2 = 0; i2 < a.length; i2++)
      diff |= a[i2] ^ b[i2];
    return diff === 0;
  }
  var wrapCipher = /* @__NO_SIDE_EFFECTS__ */ (params, constructor) => {
    function wrappedCipher(key, ...args) {
      abytes2(key, void 0, "key");
      if (!isLE)
        throw new Error("Non little-endian hardware is not yet supported");
      if (params.nonceLength !== void 0) {
        const nonce = args[0];
        abytes2(nonce, params.varSizeNonce ? void 0 : params.nonceLength, "nonce");
      }
      const tagl = params.tagLength;
      if (tagl && args[1] !== void 0)
        abytes2(args[1], void 0, "AAD");
      const cipher = constructor(key, ...args);
      const checkOutput = (fnLength, output) => {
        if (output !== void 0) {
          if (fnLength !== 2)
            throw new Error("cipher output not supported");
          abytes2(output, void 0, "output");
        }
      };
      let called = false;
      const wrCipher = {
        encrypt(data, output) {
          if (called)
            throw new Error("cannot encrypt() twice with same key + nonce");
          called = true;
          abytes2(data);
          checkOutput(cipher.encrypt.length, output);
          return cipher.encrypt(data, output);
        },
        decrypt(data, output) {
          abytes2(data);
          if (tagl && data.length < tagl)
            throw new Error('"ciphertext" expected length bigger than tagLength=' + tagl);
          checkOutput(cipher.decrypt.length, output);
          return cipher.decrypt(data, output);
        }
      };
      return wrCipher;
    }
    Object.assign(wrappedCipher, params);
    return wrappedCipher;
  };
  function getOutput(expectedLength, out, onlyAligned = true) {
    if (out === void 0)
      return new Uint8Array(expectedLength);
    if (out.length !== expectedLength)
      throw new Error('"output" expected Uint8Array of length ' + expectedLength + ", got: " + out.length);
    if (onlyAligned && !isAligned32(out))
      throw new Error("invalid output, must be aligned");
    return out;
  }
  function u64Lengths(dataLength, aadLength, isLE2) {
    abool2(isLE2);
    const num2 = new Uint8Array(16);
    const view = createView2(num2);
    view.setBigUint64(0, BigInt(aadLength), isLE2);
    view.setBigUint64(8, BigInt(dataLength), isLE2);
    return num2;
  }
  function isAligned32(bytes) {
    return bytes.byteOffset % 4 === 0;
  }
  function copyBytes2(bytes) {
    return Uint8Array.from(bytes);
  }

  // node_modules/@noble/ciphers/_arx.js
  var encodeStr = (str) => Uint8Array.from(str.split(""), (c) => c.charCodeAt(0));
  var sigma16 = encodeStr("expand 16-byte k");
  var sigma32 = encodeStr("expand 32-byte k");
  var sigma16_32 = u32(sigma16);
  var sigma32_32 = u32(sigma32);
  function rotl(a, b) {
    return a << b | a >>> 32 - b;
  }
  function isAligned322(b) {
    return b.byteOffset % 4 === 0;
  }
  var BLOCK_LEN = 64;
  var BLOCK_LEN32 = 16;
  var MAX_COUNTER = 2 ** 32 - 1;
  var U32_EMPTY = Uint32Array.of();
  function runCipher(core, sigma, key, nonce, data, output, counter, rounds) {
    const len = data.length;
    const block = new Uint8Array(BLOCK_LEN);
    const b32 = u32(block);
    const isAligned = isAligned322(data) && isAligned322(output);
    const d32 = isAligned ? u32(data) : U32_EMPTY;
    const o32 = isAligned ? u32(output) : U32_EMPTY;
    for (let pos = 0; pos < len; counter++) {
      core(sigma, key, nonce, b32, counter, rounds);
      if (counter >= MAX_COUNTER)
        throw new Error("arx: counter overflow");
      const take = Math.min(BLOCK_LEN, len - pos);
      if (isAligned && take === BLOCK_LEN) {
        const pos32 = pos / 4;
        if (pos % 4 !== 0)
          throw new Error("arx: invalid block position");
        for (let j = 0, posj; j < BLOCK_LEN32; j++) {
          posj = pos32 + j;
          o32[posj] = d32[posj] ^ b32[j];
        }
        pos += BLOCK_LEN;
        continue;
      }
      for (let j = 0, posj; j < take; j++) {
        posj = pos + j;
        output[posj] = data[posj] ^ block[j];
      }
      pos += take;
    }
  }
  function createCipher(core, opts) {
    const { allowShortKeys, extendNonceFn, counterLength, counterRight, rounds } = checkOpts({ allowShortKeys: false, counterLength: 8, counterRight: false, rounds: 20 }, opts);
    if (typeof core !== "function")
      throw new Error("core must be a function");
    anumber2(counterLength);
    anumber2(rounds);
    abool2(counterRight);
    abool2(allowShortKeys);
    return (key, nonce, data, output, counter = 0) => {
      abytes2(key, void 0, "key");
      abytes2(nonce, void 0, "nonce");
      abytes2(data, void 0, "data");
      const len = data.length;
      if (output === void 0)
        output = new Uint8Array(len);
      abytes2(output, void 0, "output");
      anumber2(counter);
      if (counter < 0 || counter >= MAX_COUNTER)
        throw new Error("arx: counter overflow");
      if (output.length < len)
        throw new Error(`arx: output (${output.length}) is shorter than data (${len})`);
      const toClean = [];
      let l = key.length;
      let k;
      let sigma;
      if (l === 32) {
        toClean.push(k = copyBytes2(key));
        sigma = sigma32_32;
      } else if (l === 16 && allowShortKeys) {
        k = new Uint8Array(32);
        k.set(key);
        k.set(key, 16);
        sigma = sigma16_32;
        toClean.push(k);
      } else {
        abytes2(key, 32, "arx key");
        throw new Error("invalid key size");
      }
      if (!isAligned322(nonce))
        toClean.push(nonce = copyBytes2(nonce));
      const k32 = u32(k);
      if (extendNonceFn) {
        if (nonce.length !== 24)
          throw new Error(`arx: extended nonce must be 24 bytes`);
        extendNonceFn(sigma, k32, u32(nonce.subarray(0, 16)), k32);
        nonce = nonce.subarray(16);
      }
      const nonceNcLen = 16 - counterLength;
      if (nonceNcLen !== nonce.length)
        throw new Error(`arx: nonce must be ${nonceNcLen} or 16 bytes`);
      if (nonceNcLen !== 12) {
        const nc = new Uint8Array(12);
        nc.set(nonce, counterRight ? 0 : 12 - nonce.length);
        nonce = nc;
        toClean.push(nonce);
      }
      const n32 = u32(nonce);
      runCipher(core, sigma, k32, n32, data, output, counter, rounds);
      clean2(...toClean);
      return output;
    };
  }

  // node_modules/@noble/ciphers/_poly1305.js
  function u8to16(a, i2) {
    return a[i2++] & 255 | (a[i2++] & 255) << 8;
  }
  var Poly1305 = class {
    blockLen = 16;
    outputLen = 16;
    buffer = new Uint8Array(16);
    r = new Uint16Array(10);
    // Allocating 1 array with .subarray() here is slower than 3
    h = new Uint16Array(10);
    pad = new Uint16Array(8);
    pos = 0;
    finished = false;
    // Can be speed-up using BigUint64Array, at the cost of complexity
    constructor(key) {
      key = copyBytes2(abytes2(key, 32, "key"));
      const t0 = u8to16(key, 0);
      const t1 = u8to16(key, 2);
      const t2 = u8to16(key, 4);
      const t3 = u8to16(key, 6);
      const t4 = u8to16(key, 8);
      const t5 = u8to16(key, 10);
      const t6 = u8to16(key, 12);
      const t7 = u8to16(key, 14);
      this.r[0] = t0 & 8191;
      this.r[1] = (t0 >>> 13 | t1 << 3) & 8191;
      this.r[2] = (t1 >>> 10 | t2 << 6) & 7939;
      this.r[3] = (t2 >>> 7 | t3 << 9) & 8191;
      this.r[4] = (t3 >>> 4 | t4 << 12) & 255;
      this.r[5] = t4 >>> 1 & 8190;
      this.r[6] = (t4 >>> 14 | t5 << 2) & 8191;
      this.r[7] = (t5 >>> 11 | t6 << 5) & 8065;
      this.r[8] = (t6 >>> 8 | t7 << 8) & 8191;
      this.r[9] = t7 >>> 5 & 127;
      for (let i2 = 0; i2 < 8; i2++)
        this.pad[i2] = u8to16(key, 16 + 2 * i2);
    }
    process(data, offset, isLast = false) {
      const hibit = isLast ? 0 : 1 << 11;
      const { h, r } = this;
      const r0 = r[0];
      const r1 = r[1];
      const r2 = r[2];
      const r3 = r[3];
      const r4 = r[4];
      const r5 = r[5];
      const r6 = r[6];
      const r7 = r[7];
      const r8 = r[8];
      const r9 = r[9];
      const t0 = u8to16(data, offset + 0);
      const t1 = u8to16(data, offset + 2);
      const t2 = u8to16(data, offset + 4);
      const t3 = u8to16(data, offset + 6);
      const t4 = u8to16(data, offset + 8);
      const t5 = u8to16(data, offset + 10);
      const t6 = u8to16(data, offset + 12);
      const t7 = u8to16(data, offset + 14);
      let h0 = h[0] + (t0 & 8191);
      let h1 = h[1] + ((t0 >>> 13 | t1 << 3) & 8191);
      let h2 = h[2] + ((t1 >>> 10 | t2 << 6) & 8191);
      let h3 = h[3] + ((t2 >>> 7 | t3 << 9) & 8191);
      let h4 = h[4] + ((t3 >>> 4 | t4 << 12) & 8191);
      let h5 = h[5] + (t4 >>> 1 & 8191);
      let h6 = h[6] + ((t4 >>> 14 | t5 << 2) & 8191);
      let h7 = h[7] + ((t5 >>> 11 | t6 << 5) & 8191);
      let h8 = h[8] + ((t6 >>> 8 | t7 << 8) & 8191);
      let h9 = h[9] + (t7 >>> 5 | hibit);
      let c = 0;
      let d0 = c + h0 * r0 + h1 * (5 * r9) + h2 * (5 * r8) + h3 * (5 * r7) + h4 * (5 * r6);
      c = d0 >>> 13;
      d0 &= 8191;
      d0 += h5 * (5 * r5) + h6 * (5 * r4) + h7 * (5 * r3) + h8 * (5 * r2) + h9 * (5 * r1);
      c += d0 >>> 13;
      d0 &= 8191;
      let d1 = c + h0 * r1 + h1 * r0 + h2 * (5 * r9) + h3 * (5 * r8) + h4 * (5 * r7);
      c = d1 >>> 13;
      d1 &= 8191;
      d1 += h5 * (5 * r6) + h6 * (5 * r5) + h7 * (5 * r4) + h8 * (5 * r3) + h9 * (5 * r2);
      c += d1 >>> 13;
      d1 &= 8191;
      let d2 = c + h0 * r2 + h1 * r1 + h2 * r0 + h3 * (5 * r9) + h4 * (5 * r8);
      c = d2 >>> 13;
      d2 &= 8191;
      d2 += h5 * (5 * r7) + h6 * (5 * r6) + h7 * (5 * r5) + h8 * (5 * r4) + h9 * (5 * r3);
      c += d2 >>> 13;
      d2 &= 8191;
      let d3 = c + h0 * r3 + h1 * r2 + h2 * r1 + h3 * r0 + h4 * (5 * r9);
      c = d3 >>> 13;
      d3 &= 8191;
      d3 += h5 * (5 * r8) + h6 * (5 * r7) + h7 * (5 * r6) + h8 * (5 * r5) + h9 * (5 * r4);
      c += d3 >>> 13;
      d3 &= 8191;
      let d4 = c + h0 * r4 + h1 * r3 + h2 * r2 + h3 * r1 + h4 * r0;
      c = d4 >>> 13;
      d4 &= 8191;
      d4 += h5 * (5 * r9) + h6 * (5 * r8) + h7 * (5 * r7) + h8 * (5 * r6) + h9 * (5 * r5);
      c += d4 >>> 13;
      d4 &= 8191;
      let d5 = c + h0 * r5 + h1 * r4 + h2 * r3 + h3 * r2 + h4 * r1;
      c = d5 >>> 13;
      d5 &= 8191;
      d5 += h5 * r0 + h6 * (5 * r9) + h7 * (5 * r8) + h8 * (5 * r7) + h9 * (5 * r6);
      c += d5 >>> 13;
      d5 &= 8191;
      let d6 = c + h0 * r6 + h1 * r5 + h2 * r4 + h3 * r3 + h4 * r2;
      c = d6 >>> 13;
      d6 &= 8191;
      d6 += h5 * r1 + h6 * r0 + h7 * (5 * r9) + h8 * (5 * r8) + h9 * (5 * r7);
      c += d6 >>> 13;
      d6 &= 8191;
      let d7 = c + h0 * r7 + h1 * r6 + h2 * r5 + h3 * r4 + h4 * r3;
      c = d7 >>> 13;
      d7 &= 8191;
      d7 += h5 * r2 + h6 * r1 + h7 * r0 + h8 * (5 * r9) + h9 * (5 * r8);
      c += d7 >>> 13;
      d7 &= 8191;
      let d8 = c + h0 * r8 + h1 * r7 + h2 * r6 + h3 * r5 + h4 * r4;
      c = d8 >>> 13;
      d8 &= 8191;
      d8 += h5 * r3 + h6 * r2 + h7 * r1 + h8 * r0 + h9 * (5 * r9);
      c += d8 >>> 13;
      d8 &= 8191;
      let d9 = c + h0 * r9 + h1 * r8 + h2 * r7 + h3 * r6 + h4 * r5;
      c = d9 >>> 13;
      d9 &= 8191;
      d9 += h5 * r4 + h6 * r3 + h7 * r2 + h8 * r1 + h9 * r0;
      c += d9 >>> 13;
      d9 &= 8191;
      c = (c << 2) + c | 0;
      c = c + d0 | 0;
      d0 = c & 8191;
      c = c >>> 13;
      d1 += c;
      h[0] = d0;
      h[1] = d1;
      h[2] = d2;
      h[3] = d3;
      h[4] = d4;
      h[5] = d5;
      h[6] = d6;
      h[7] = d7;
      h[8] = d8;
      h[9] = d9;
    }
    finalize() {
      const { h, pad: pad2 } = this;
      const g = new Uint16Array(10);
      let c = h[1] >>> 13;
      h[1] &= 8191;
      for (let i2 = 2; i2 < 10; i2++) {
        h[i2] += c;
        c = h[i2] >>> 13;
        h[i2] &= 8191;
      }
      h[0] += c * 5;
      c = h[0] >>> 13;
      h[0] &= 8191;
      h[1] += c;
      c = h[1] >>> 13;
      h[1] &= 8191;
      h[2] += c;
      g[0] = h[0] + 5;
      c = g[0] >>> 13;
      g[0] &= 8191;
      for (let i2 = 1; i2 < 10; i2++) {
        g[i2] = h[i2] + c;
        c = g[i2] >>> 13;
        g[i2] &= 8191;
      }
      g[9] -= 1 << 13;
      let mask = (c ^ 1) - 1;
      for (let i2 = 0; i2 < 10; i2++)
        g[i2] &= mask;
      mask = ~mask;
      for (let i2 = 0; i2 < 10; i2++)
        h[i2] = h[i2] & mask | g[i2];
      h[0] = (h[0] | h[1] << 13) & 65535;
      h[1] = (h[1] >>> 3 | h[2] << 10) & 65535;
      h[2] = (h[2] >>> 6 | h[3] << 7) & 65535;
      h[3] = (h[3] >>> 9 | h[4] << 4) & 65535;
      h[4] = (h[4] >>> 12 | h[5] << 1 | h[6] << 14) & 65535;
      h[5] = (h[6] >>> 2 | h[7] << 11) & 65535;
      h[6] = (h[7] >>> 5 | h[8] << 8) & 65535;
      h[7] = (h[8] >>> 8 | h[9] << 5) & 65535;
      let f = h[0] + pad2[0];
      h[0] = f & 65535;
      for (let i2 = 1; i2 < 8; i2++) {
        f = (h[i2] + pad2[i2] | 0) + (f >>> 16) | 0;
        h[i2] = f & 65535;
      }
      clean2(g);
    }
    update(data) {
      aexists2(this);
      abytes2(data);
      data = copyBytes2(data);
      const { buffer, blockLen } = this;
      const len = data.length;
      for (let pos = 0; pos < len; ) {
        const take = Math.min(blockLen - this.pos, len - pos);
        if (take === blockLen) {
          for (; blockLen <= len - pos; pos += blockLen)
            this.process(data, pos);
          continue;
        }
        buffer.set(data.subarray(pos, pos + take), this.pos);
        this.pos += take;
        pos += take;
        if (this.pos === blockLen) {
          this.process(buffer, 0, false);
          this.pos = 0;
        }
      }
      return this;
    }
    destroy() {
      clean2(this.h, this.r, this.buffer, this.pad);
    }
    digestInto(out) {
      aexists2(this);
      aoutput2(out, this);
      this.finished = true;
      const { buffer, h } = this;
      let { pos } = this;
      if (pos) {
        buffer[pos++] = 1;
        for (; pos < 16; pos++)
          buffer[pos] = 0;
        this.process(buffer, 0, true);
      }
      this.finalize();
      let opos = 0;
      for (let i2 = 0; i2 < 8; i2++) {
        out[opos++] = h[i2] >>> 0;
        out[opos++] = h[i2] >>> 8;
      }
      return out;
    }
    digest() {
      const { buffer, outputLen } = this;
      this.digestInto(buffer);
      const res = buffer.slice(0, outputLen);
      this.destroy();
      return res;
    }
  };
  function wrapConstructorWithKey(hashCons) {
    const hashC = (msg, key) => hashCons(key).update(msg).digest();
    const tmp = hashCons(new Uint8Array(32));
    hashC.outputLen = tmp.outputLen;
    hashC.blockLen = tmp.blockLen;
    hashC.create = (key) => hashCons(key);
    return hashC;
  }
  var poly1305 = /* @__PURE__ */ (() => wrapConstructorWithKey((key) => new Poly1305(key)))();

  // node_modules/@noble/ciphers/chacha.js
  function chachaCore(s, k, n, out, cnt, rounds = 20) {
    let y00 = s[0], y01 = s[1], y02 = s[2], y03 = s[3], y04 = k[0], y05 = k[1], y06 = k[2], y07 = k[3], y08 = k[4], y09 = k[5], y10 = k[6], y11 = k[7], y12 = cnt, y13 = n[0], y14 = n[1], y15 = n[2];
    let x00 = y00, x01 = y01, x02 = y02, x03 = y03, x04 = y04, x05 = y05, x06 = y06, x07 = y07, x08 = y08, x09 = y09, x10 = y10, x11 = y11, x12 = y12, x13 = y13, x14 = y14, x15 = y15;
    for (let r = 0; r < rounds; r += 2) {
      x00 = x00 + x04 | 0;
      x12 = rotl(x12 ^ x00, 16);
      x08 = x08 + x12 | 0;
      x04 = rotl(x04 ^ x08, 12);
      x00 = x00 + x04 | 0;
      x12 = rotl(x12 ^ x00, 8);
      x08 = x08 + x12 | 0;
      x04 = rotl(x04 ^ x08, 7);
      x01 = x01 + x05 | 0;
      x13 = rotl(x13 ^ x01, 16);
      x09 = x09 + x13 | 0;
      x05 = rotl(x05 ^ x09, 12);
      x01 = x01 + x05 | 0;
      x13 = rotl(x13 ^ x01, 8);
      x09 = x09 + x13 | 0;
      x05 = rotl(x05 ^ x09, 7);
      x02 = x02 + x06 | 0;
      x14 = rotl(x14 ^ x02, 16);
      x10 = x10 + x14 | 0;
      x06 = rotl(x06 ^ x10, 12);
      x02 = x02 + x06 | 0;
      x14 = rotl(x14 ^ x02, 8);
      x10 = x10 + x14 | 0;
      x06 = rotl(x06 ^ x10, 7);
      x03 = x03 + x07 | 0;
      x15 = rotl(x15 ^ x03, 16);
      x11 = x11 + x15 | 0;
      x07 = rotl(x07 ^ x11, 12);
      x03 = x03 + x07 | 0;
      x15 = rotl(x15 ^ x03, 8);
      x11 = x11 + x15 | 0;
      x07 = rotl(x07 ^ x11, 7);
      x00 = x00 + x05 | 0;
      x15 = rotl(x15 ^ x00, 16);
      x10 = x10 + x15 | 0;
      x05 = rotl(x05 ^ x10, 12);
      x00 = x00 + x05 | 0;
      x15 = rotl(x15 ^ x00, 8);
      x10 = x10 + x15 | 0;
      x05 = rotl(x05 ^ x10, 7);
      x01 = x01 + x06 | 0;
      x12 = rotl(x12 ^ x01, 16);
      x11 = x11 + x12 | 0;
      x06 = rotl(x06 ^ x11, 12);
      x01 = x01 + x06 | 0;
      x12 = rotl(x12 ^ x01, 8);
      x11 = x11 + x12 | 0;
      x06 = rotl(x06 ^ x11, 7);
      x02 = x02 + x07 | 0;
      x13 = rotl(x13 ^ x02, 16);
      x08 = x08 + x13 | 0;
      x07 = rotl(x07 ^ x08, 12);
      x02 = x02 + x07 | 0;
      x13 = rotl(x13 ^ x02, 8);
      x08 = x08 + x13 | 0;
      x07 = rotl(x07 ^ x08, 7);
      x03 = x03 + x04 | 0;
      x14 = rotl(x14 ^ x03, 16);
      x09 = x09 + x14 | 0;
      x04 = rotl(x04 ^ x09, 12);
      x03 = x03 + x04 | 0;
      x14 = rotl(x14 ^ x03, 8);
      x09 = x09 + x14 | 0;
      x04 = rotl(x04 ^ x09, 7);
    }
    let oi = 0;
    out[oi++] = y00 + x00 | 0;
    out[oi++] = y01 + x01 | 0;
    out[oi++] = y02 + x02 | 0;
    out[oi++] = y03 + x03 | 0;
    out[oi++] = y04 + x04 | 0;
    out[oi++] = y05 + x05 | 0;
    out[oi++] = y06 + x06 | 0;
    out[oi++] = y07 + x07 | 0;
    out[oi++] = y08 + x08 | 0;
    out[oi++] = y09 + x09 | 0;
    out[oi++] = y10 + x10 | 0;
    out[oi++] = y11 + x11 | 0;
    out[oi++] = y12 + x12 | 0;
    out[oi++] = y13 + x13 | 0;
    out[oi++] = y14 + x14 | 0;
    out[oi++] = y15 + x15 | 0;
  }
  function hchacha(s, k, i2, out) {
    let x00 = s[0], x01 = s[1], x02 = s[2], x03 = s[3], x04 = k[0], x05 = k[1], x06 = k[2], x07 = k[3], x08 = k[4], x09 = k[5], x10 = k[6], x11 = k[7], x12 = i2[0], x13 = i2[1], x14 = i2[2], x15 = i2[3];
    for (let r = 0; r < 20; r += 2) {
      x00 = x00 + x04 | 0;
      x12 = rotl(x12 ^ x00, 16);
      x08 = x08 + x12 | 0;
      x04 = rotl(x04 ^ x08, 12);
      x00 = x00 + x04 | 0;
      x12 = rotl(x12 ^ x00, 8);
      x08 = x08 + x12 | 0;
      x04 = rotl(x04 ^ x08, 7);
      x01 = x01 + x05 | 0;
      x13 = rotl(x13 ^ x01, 16);
      x09 = x09 + x13 | 0;
      x05 = rotl(x05 ^ x09, 12);
      x01 = x01 + x05 | 0;
      x13 = rotl(x13 ^ x01, 8);
      x09 = x09 + x13 | 0;
      x05 = rotl(x05 ^ x09, 7);
      x02 = x02 + x06 | 0;
      x14 = rotl(x14 ^ x02, 16);
      x10 = x10 + x14 | 0;
      x06 = rotl(x06 ^ x10, 12);
      x02 = x02 + x06 | 0;
      x14 = rotl(x14 ^ x02, 8);
      x10 = x10 + x14 | 0;
      x06 = rotl(x06 ^ x10, 7);
      x03 = x03 + x07 | 0;
      x15 = rotl(x15 ^ x03, 16);
      x11 = x11 + x15 | 0;
      x07 = rotl(x07 ^ x11, 12);
      x03 = x03 + x07 | 0;
      x15 = rotl(x15 ^ x03, 8);
      x11 = x11 + x15 | 0;
      x07 = rotl(x07 ^ x11, 7);
      x00 = x00 + x05 | 0;
      x15 = rotl(x15 ^ x00, 16);
      x10 = x10 + x15 | 0;
      x05 = rotl(x05 ^ x10, 12);
      x00 = x00 + x05 | 0;
      x15 = rotl(x15 ^ x00, 8);
      x10 = x10 + x15 | 0;
      x05 = rotl(x05 ^ x10, 7);
      x01 = x01 + x06 | 0;
      x12 = rotl(x12 ^ x01, 16);
      x11 = x11 + x12 | 0;
      x06 = rotl(x06 ^ x11, 12);
      x01 = x01 + x06 | 0;
      x12 = rotl(x12 ^ x01, 8);
      x11 = x11 + x12 | 0;
      x06 = rotl(x06 ^ x11, 7);
      x02 = x02 + x07 | 0;
      x13 = rotl(x13 ^ x02, 16);
      x08 = x08 + x13 | 0;
      x07 = rotl(x07 ^ x08, 12);
      x02 = x02 + x07 | 0;
      x13 = rotl(x13 ^ x02, 8);
      x08 = x08 + x13 | 0;
      x07 = rotl(x07 ^ x08, 7);
      x03 = x03 + x04 | 0;
      x14 = rotl(x14 ^ x03, 16);
      x09 = x09 + x14 | 0;
      x04 = rotl(x04 ^ x09, 12);
      x03 = x03 + x04 | 0;
      x14 = rotl(x14 ^ x03, 8);
      x09 = x09 + x14 | 0;
      x04 = rotl(x04 ^ x09, 7);
    }
    let oi = 0;
    out[oi++] = x00;
    out[oi++] = x01;
    out[oi++] = x02;
    out[oi++] = x03;
    out[oi++] = x12;
    out[oi++] = x13;
    out[oi++] = x14;
    out[oi++] = x15;
  }
  var chacha20 = /* @__PURE__ */ createCipher(chachaCore, {
    counterRight: false,
    counterLength: 4,
    allowShortKeys: false
  });
  var xchacha20 = /* @__PURE__ */ createCipher(chachaCore, {
    counterRight: false,
    counterLength: 8,
    extendNonceFn: hchacha,
    allowShortKeys: false
  });
  var ZEROS16 = /* @__PURE__ */ new Uint8Array(16);
  var updatePadded = (h, msg) => {
    h.update(msg);
    const leftover = msg.length % 16;
    if (leftover)
      h.update(ZEROS16.subarray(leftover));
  };
  var ZEROS32 = /* @__PURE__ */ new Uint8Array(32);
  function computeTag(fn, key, nonce, ciphertext, AAD) {
    if (AAD !== void 0)
      abytes2(AAD, void 0, "AAD");
    const authKey = fn(key, nonce, ZEROS32);
    const lengths = u64Lengths(ciphertext.length, AAD ? AAD.length : 0, true);
    const h = poly1305.create(authKey);
    if (AAD)
      updatePadded(h, AAD);
    updatePadded(h, ciphertext);
    h.update(lengths);
    const res = h.digest();
    clean2(authKey, lengths);
    return res;
  }
  var _poly1305_aead = (xorStream) => (key, nonce, AAD) => {
    const tagLength = 16;
    return {
      encrypt(plaintext, output) {
        const plength = plaintext.length;
        output = getOutput(plength + tagLength, output, false);
        output.set(plaintext);
        const oPlain = output.subarray(0, -tagLength);
        xorStream(key, nonce, oPlain, oPlain, 1);
        const tag = computeTag(xorStream, key, nonce, oPlain, AAD);
        output.set(tag, plength);
        clean2(tag);
        return output;
      },
      decrypt(ciphertext, output) {
        output = getOutput(ciphertext.length - tagLength, output, false);
        const data = ciphertext.subarray(0, -tagLength);
        const passedTag = ciphertext.subarray(-tagLength);
        const tag = computeTag(xorStream, key, nonce, data, AAD);
        if (!equalBytes(passedTag, tag))
          throw new Error("invalid tag");
        output.set(ciphertext.subarray(0, -tagLength));
        xorStream(key, nonce, output, output, 1);
        clean2(tag);
        return output;
      }
    };
  };
  var chacha20poly1305 = /* @__PURE__ */ wrapCipher({ blockSize: 64, nonceLength: 12, tagLength: 16 }, _poly1305_aead(chacha20));
  var xchacha20poly1305 = /* @__PURE__ */ wrapCipher({ blockSize: 64, nonceLength: 24, tagLength: 16 }, _poly1305_aead(xchacha20));

  // node_modules/@noble/hashes/hkdf.js
  function extract(hash, ikm, salt) {
    ahash(hash);
    if (salt === void 0)
      salt = new Uint8Array(hash.outputLen);
    return hmac(hash, salt, ikm);
  }
  var HKDF_COUNTER = /* @__PURE__ */ Uint8Array.of(0);
  var EMPTY_BUFFER = /* @__PURE__ */ Uint8Array.of();
  function expand(hash, prk, info, length = 32) {
    ahash(hash);
    anumber(length, "length");
    const olen = hash.outputLen;
    if (length > 255 * olen)
      throw new Error("Length must be <= 255*HashLen");
    const blocks = Math.ceil(length / olen);
    if (info === void 0)
      info = EMPTY_BUFFER;
    else
      abytes(info, void 0, "info");
    const okm = new Uint8Array(blocks * olen);
    const HMAC = hmac.create(hash, prk);
    const HMACTmp = HMAC._cloneInto();
    const T = new Uint8Array(HMAC.outputLen);
    for (let counter = 0; counter < blocks; counter++) {
      HKDF_COUNTER[0] = counter + 1;
      HMACTmp.update(counter === 0 ? EMPTY_BUFFER : T).update(info).update(HKDF_COUNTER).digestInto(T);
      okm.set(T, olen * counter);
      HMAC._cloneInto(HMACTmp);
    }
    HMAC.destroy();
    HMACTmp.destroy();
    clean(T, HKDF_COUNTER);
    return okm.slice(0, length);
  }

  // node_modules/@scure/base/index.js
  function isBytes3(a) {
    return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array";
  }
  function abytes3(b) {
    if (!isBytes3(b))
      throw new Error("Uint8Array expected");
  }
  function isArrayOf(isString, arr) {
    if (!Array.isArray(arr))
      return false;
    if (arr.length === 0)
      return true;
    if (isString) {
      return arr.every((item) => typeof item === "string");
    } else {
      return arr.every((item) => Number.isSafeInteger(item));
    }
  }
  function astr(label, input) {
    if (typeof input !== "string")
      throw new Error(`${label}: string expected`);
    return true;
  }
  function anumber3(n) {
    if (!Number.isSafeInteger(n))
      throw new Error(`invalid integer: ${n}`);
  }
  function aArr(input) {
    if (!Array.isArray(input))
      throw new Error("array expected");
  }
  function astrArr(label, input) {
    if (!isArrayOf(true, input))
      throw new Error(`${label}: array of strings expected`);
  }
  function anumArr(label, input) {
    if (!isArrayOf(false, input))
      throw new Error(`${label}: array of numbers expected`);
  }
  // @__NO_SIDE_EFFECTS__
  function chain(...args) {
    const id = (a) => a;
    const wrap = (a, b) => (c) => a(b(c));
    const encode = args.map((x) => x.encode).reduceRight(wrap, id);
    const decode = args.map((x) => x.decode).reduce(wrap, id);
    return { encode, decode };
  }
  // @__NO_SIDE_EFFECTS__
  function alphabet(letters) {
    const lettersA = typeof letters === "string" ? letters.split("") : letters;
    const len = lettersA.length;
    astrArr("alphabet", lettersA);
    const indexes = new Map(lettersA.map((l, i2) => [l, i2]));
    return {
      encode: (digits) => {
        aArr(digits);
        return digits.map((i2) => {
          if (!Number.isSafeInteger(i2) || i2 < 0 || i2 >= len)
            throw new Error(`alphabet.encode: digit index outside alphabet "${i2}". Allowed: ${letters}`);
          return lettersA[i2];
        });
      },
      decode: (input) => {
        aArr(input);
        return input.map((letter) => {
          astr("alphabet.decode", letter);
          const i2 = indexes.get(letter);
          if (i2 === void 0)
            throw new Error(`Unknown letter: "${letter}". Allowed: ${letters}`);
          return i2;
        });
      }
    };
  }
  // @__NO_SIDE_EFFECTS__
  function join(separator = "") {
    astr("join", separator);
    return {
      encode: (from) => {
        astrArr("join.decode", from);
        return from.join(separator);
      },
      decode: (to) => {
        astr("join.decode", to);
        return to.split(separator);
      }
    };
  }
  // @__NO_SIDE_EFFECTS__
  function padding(bits, chr = "=") {
    anumber3(bits);
    astr("padding", chr);
    return {
      encode(data) {
        astrArr("padding.encode", data);
        while (data.length * bits % 8)
          data.push(chr);
        return data;
      },
      decode(input) {
        astrArr("padding.decode", input);
        let end = input.length;
        if (end * bits % 8)
          throw new Error("padding: invalid, string should have whole number of bytes");
        for (; end > 0 && input[end - 1] === chr; end--) {
          const last = end - 1;
          const byte = last * bits;
          if (byte % 8 === 0)
            throw new Error("padding: invalid, string has too much padding");
        }
        return input.slice(0, end);
      }
    };
  }
  var gcd = (a, b) => b === 0 ? a : gcd(b, a % b);
  var radix2carry = /* @__NO_SIDE_EFFECTS__ */ (from, to) => from + (to - gcd(from, to));
  var powers = /* @__PURE__ */ (() => {
    let res = [];
    for (let i2 = 0; i2 < 40; i2++)
      res.push(2 ** i2);
    return res;
  })();
  function convertRadix2(data, from, to, padding2) {
    aArr(data);
    if (from <= 0 || from > 32)
      throw new Error(`convertRadix2: wrong from=${from}`);
    if (to <= 0 || to > 32)
      throw new Error(`convertRadix2: wrong to=${to}`);
    if (/* @__PURE__ */ radix2carry(from, to) > 32) {
      throw new Error(`convertRadix2: carry overflow from=${from} to=${to} carryBits=${/* @__PURE__ */ radix2carry(from, to)}`);
    }
    let carry = 0;
    let pos = 0;
    const max = powers[from];
    const mask = powers[to] - 1;
    const res = [];
    for (const n of data) {
      anumber3(n);
      if (n >= max)
        throw new Error(`convertRadix2: invalid data word=${n} from=${from}`);
      carry = carry << from | n;
      if (pos + from > 32)
        throw new Error(`convertRadix2: carry overflow pos=${pos} from=${from}`);
      pos += from;
      for (; pos >= to; pos -= to)
        res.push((carry >> pos - to & mask) >>> 0);
      const pow = powers[pos];
      if (pow === void 0)
        throw new Error("invalid carry");
      carry &= pow - 1;
    }
    carry = carry << to - pos & mask;
    if (!padding2 && pos >= from)
      throw new Error("Excess padding");
    if (!padding2 && carry > 0)
      throw new Error(`Non-zero padding: ${carry}`);
    if (padding2 && pos > 0)
      res.push(carry >>> 0);
    return res;
  }
  // @__NO_SIDE_EFFECTS__
  function radix2(bits, revPadding = false) {
    anumber3(bits);
    if (bits <= 0 || bits > 32)
      throw new Error("radix2: bits should be in (0..32]");
    if (/* @__PURE__ */ radix2carry(8, bits) > 32 || /* @__PURE__ */ radix2carry(bits, 8) > 32)
      throw new Error("radix2: carry overflow");
    return {
      encode: (bytes) => {
        if (!isBytes3(bytes))
          throw new Error("radix2.encode input should be Uint8Array");
        return convertRadix2(Array.from(bytes), 8, bits, !revPadding);
      },
      decode: (digits) => {
        anumArr("radix2.decode", digits);
        return Uint8Array.from(convertRadix2(digits, bits, 8, revPadding));
      }
    };
  }
  var hasBase64Builtin = /* @__PURE__ */ (() => typeof Uint8Array.from([]).toBase64 === "function" && typeof Uint8Array.fromBase64 === "function")();
  var decodeBase64Builtin = (s, isUrl) => {
    astr("base64", s);
    const re = isUrl ? /^[A-Za-z0-9=_-]+$/ : /^[A-Za-z0-9=+/]+$/;
    const alphabet2 = isUrl ? "base64url" : "base64";
    if (s.length > 0 && !re.test(s))
      throw new Error("invalid base64");
    return Uint8Array.fromBase64(s, { alphabet: alphabet2, lastChunkHandling: "strict" });
  };
  var base64 = hasBase64Builtin ? {
    encode(b) {
      abytes3(b);
      return b.toBase64();
    },
    decode(s) {
      return decodeBase64Builtin(s, false);
    }
  } : /* @__PURE__ */ chain(/* @__PURE__ */ radix2(6), /* @__PURE__ */ alphabet("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"), /* @__PURE__ */ padding(6), /* @__PURE__ */ join(""));

  // node_modules/nostr-tools/lib/esm/nip44.js
  var utf8Decoder2 = new TextDecoder("utf-8");
  var utf8Encoder2 = new TextEncoder();
  var minPlaintextSize = 1;
  var maxPlaintextSize = 4294967295;
  var extendedPrefixThreshold = 65536;
  function getConversationKey(privkeyA, pubkeyB) {
    const sharedX = secp256k1.getSharedSecret(privkeyA, hexToBytes("02" + pubkeyB)).subarray(1, 33);
    return extract(sha256, sharedX, utf8Encoder2.encode("nip44-v2"));
  }
  function getMessageKeys(conversationKey, nonce) {
    const keys = expand(sha256, conversationKey, nonce, 76);
    return {
      chacha_key: keys.subarray(0, 32),
      chacha_nonce: keys.subarray(32, 44),
      hmac_key: keys.subarray(44, 76)
    };
  }
  function calcPaddedLen(len) {
    if (!Number.isSafeInteger(len) || len < 1)
      throw new Error("expected positive integer");
    if (len <= 32)
      return 32;
    const nextPower = 2 ** (Math.floor(Math.log2(len - 1)) + 1);
    const chunk = nextPower <= 256 ? 32 : nextPower / 8;
    return chunk * (Math.floor((len - 1) / chunk) + 1);
  }
  function writeU16BE(num2) {
    if (!Number.isSafeInteger(num2) || num2 < minPlaintextSize || num2 > 65535)
      throw new Error("invalid plaintext size: must be between 1 and 65535 bytes");
    const arr = new Uint8Array(2);
    new DataView(arr.buffer).setUint16(0, num2, false);
    return arr;
  }
  function writeU32BE(num2) {
    if (!Number.isSafeInteger(num2) || num2 < extendedPrefixThreshold || num2 > maxPlaintextSize)
      throw new Error("invalid plaintext size: must be between 65536 and 4294967295 bytes");
    const arr = new Uint8Array(4);
    new DataView(arr.buffer).setUint32(0, num2, false);
    return arr;
  }
  function pad(plaintext) {
    const unpadded = utf8Encoder2.encode(plaintext);
    const unpaddedLen = unpadded.length;
    if (unpaddedLen < minPlaintextSize || unpaddedLen > maxPlaintextSize)
      throw new Error("invalid plaintext size: must be between 1 and 4294967295 bytes");
    const prefix = unpaddedLen >= extendedPrefixThreshold ? concatBytes(new Uint8Array([0, 0]), writeU32BE(unpaddedLen)) : writeU16BE(unpaddedLen);
    const suffix = new Uint8Array(calcPaddedLen(unpaddedLen) - unpaddedLen);
    return concatBytes(prefix, unpadded, suffix);
  }
  function unpad(padded) {
    const dv = new DataView(padded.buffer, padded.byteOffset, padded.byteLength);
    const firstTwo = dv.getUint16(0);
    let unpaddedLen;
    let prefixLen;
    if (firstTwo === 0) {
      unpaddedLen = dv.getUint32(2);
      if (unpaddedLen < extendedPrefixThreshold)
        throw new Error("invalid padding");
      prefixLen = 6;
    } else {
      unpaddedLen = firstTwo;
      prefixLen = 2;
    }
    const unpadded = padded.subarray(prefixLen, prefixLen + unpaddedLen);
    if (unpaddedLen < minPlaintextSize || unpaddedLen > maxPlaintextSize || unpadded.length !== unpaddedLen || padded.length !== prefixLen + calcPaddedLen(unpaddedLen))
      throw new Error("invalid padding");
    return utf8Decoder2.decode(unpadded);
  }
  function hmacAad(key, message, aad) {
    if (aad.length !== 32)
      throw new Error("AAD associated data must be 32 bytes");
    const combined = concatBytes(aad, message);
    return hmac(sha256, key, combined);
  }
  function decodePayload(payload) {
    if (typeof payload !== "string")
      throw new Error("payload must be a valid string");
    const plen = payload.length;
    if (plen < 132)
      throw new Error("invalid payload length: " + plen);
    if (payload[0] === "#")
      throw new Error("unknown encryption version");
    let data;
    try {
      data = base64.decode(payload);
    } catch (error) {
      throw new Error("invalid base64: " + error.message);
    }
    const dlen = data.length;
    if (dlen < 99)
      throw new Error("invalid data length: " + dlen);
    const vers = data[0];
    if (vers !== 2)
      throw new Error("unknown encryption version " + vers);
    return {
      nonce: data.subarray(1, 33),
      ciphertext: data.subarray(33, -32),
      mac: data.subarray(-32)
    };
  }
  function encrypt(plaintext, conversationKey, nonce = randomBytes(32)) {
    const { chacha_key, chacha_nonce, hmac_key } = getMessageKeys(conversationKey, nonce);
    const padded = pad(plaintext);
    const ciphertext = chacha20(chacha_key, chacha_nonce, padded);
    const mac = hmacAad(hmac_key, ciphertext, nonce);
    return base64.encode(concatBytes(new Uint8Array([2]), nonce, ciphertext, mac));
  }
  function decrypt(payload, conversationKey) {
    const { nonce, ciphertext, mac } = decodePayload(payload);
    const { chacha_key, chacha_nonce, hmac_key } = getMessageKeys(conversationKey, nonce);
    const calculatedMac = hmacAad(hmac_key, ciphertext, nonce);
    if (!equalBytes(calculatedMac, mac))
      throw new Error("invalid MAC");
    const padded = chacha20(chacha_key, chacha_nonce, ciphertext);
    return unpad(padded);
  }
  var v2 = {
    utils: {
      getConversationKey,
      calcPaddedLen,
      pad,
      unpad
    },
    encrypt,
    decrypt
  };

  // plugin.js
  (function() {
    "use strict";
    const PLUGIN_FILENAME = "StremioSync.plugin.js";
    if (typeof window.__imberioStremioSyncCleanup === "function") {
      try { window.__imberioStremioSyncCleanup(); } catch (e) {}
    }
    if (window.__stremioSync) return;
    window.__stremioSync = true;
    let alive = true;
    const _intervals = [];
    const _observers = [];
    const _globalListeners = [];
    const _wrappedProtos = [];
    const _wrappedShellChannels = [];
    let gapTrapSetter = null;
    let syncIdleTimerRef = null;
    let manageProfilesTimerRef = 0;
    let settingsSavedUnsub = null;
    const addInterval = (fn, ms) => {
      const id = setInterval(() => { if (alive) fn(); }, ms);
      _intervals.push(id);
      return id;
    };
    const trackObserver = (obs) => {
      _observers.push(obs);
      return obs;
    };
    const onGlobal = (target, type, fn, opts) => {
      target.addEventListener(type, fn, opts);
      _globalListeners.push([target, type, fn, opts]);
    };
    const STORE_KEY = "stremiosync:v1";
    const PROTO = 5;
    const DEFAULT_DELAY = 60;
    const LOG_LEVELS = { warn: 1, info: 2, debug: 3 };
    let logLevel = 1;
    const logAt = (n, k) => (...a) => {
      if (n <= logLevel) console[k]("[StremioSync]", ...a);
    };
    const log = { error: logAt(0, "error"), warn: logAt(1, "warn"), info: logAt(2, "info"), debug: logAt(3, "debug") };
    const applyLogLevel = () => {
      logLevel = LOG_LEVELS[settings.logLevel] || 1;
    };
    const timeline = [];
    const note = (...a) => {
      timeline.push((/* @__PURE__ */ new Date()).toISOString().slice(11, 23) + " " + a.join(" "));
      if (timeline.length > 60) timeline.shift();
      log.debug(...a);
    };
    function isPlaceholderName(raw) {
      const s = String(raw || "").trim();
      if (!s) return true;
      return /^(anonymous(\s+user)?|guest(-\d+)?|log\s*in|sign\s*in|sign\s*up|account|profile|unknown)$/i.test(s);
    }
    function readStremioAccountName() {
      try {
        const raw = localStorage.getItem("profile");
        if (!raw) return null;
        const p = JSON.parse(raw);
        const u = p && p.auth && p.auth.user;
        if (!u) return null;
        const full = String(u.fullname || "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
        if (full && !full.includes("@") && !isPlaceholderName(full)) {
          return [...full].slice(0, 24).join("").trim();
        }
        const email = String(u.email || "").trim();
        if (email.includes("@")) {
          const prefix = email.split("@")[0].replace(/[\u0000-\u001f\u007f]/g, "").trim();
          if (prefix && !isPlaceholderName(prefix)) {
            return [...prefix].slice(0, 24).join("").trim();
          }
        }
      } catch (e) {
      }
      return null;
    }
    function suggestedWelcomeName() {
      const acct = readStremioAccountName();
      if (acct) return acct;
      if (settings.profileName && !isPlaceholderName(settings.profileName)) return settings.profileName;
      return "";
    }
    function isNameConfirmed() {
      return Boolean(settings.nameConfirmed && settings.name && !isPlaceholderName(settings.name));
    }
    function defaultName() {
      return suggestedWelcomeName() || "Viewer";
    }
    const settings = Object.assign({
      name: "",
      tab: "friends",
      server: "",
      servers: [],
      // [{addr}] as typed
      passwords: {},
      // server URL -> its password
      passKeys: {},
      // server URL -> keys for the salt it last used
      createMode: "shared",
      autoFollow: true,
      autoSource: true,
      leaveOnClose: true,
      idleLook: "transparent",
      pill: null,
      toasts: true,
      // errors always show
      hideCode: false,
      // for streaming
      inviteLine: true,
      // a random line after the invite's link
      dock: "bars",
      // "bars" or "floating"
      pauseWhen: "anyone",
      // "anyone", "host" or "off"
      waitFor: "off",
      // "everyone", "host" or "off"
      rememberHost: false,
      roomSize: "max",
      floodGuard: true,
      maxDiff: "0",
      // seconds; "0" = off
      showGap: "always",
      // "always", "catchup" or "never"
      catchupAt: "0.75",
      // seconds
      aheadAt: "0.25",
      // seconds
      jumpBehind: "0",
      // seconds; "0" = never
      logLevel: "warn",
      // "warn", "info" or "debug"
      username: "",
      // public searchable handle (e.g. "mbdr")
      shareWatching: true,
      // show friends what movie/series you're currently watching
      shareCalendar: true,
      // allow accepted friends to request a read-only TVTime Calendar snapshot
      friends: [],
      // [{ pub, username, name, avatar, status: "friend"|"outgoing"|"incoming", addedAt }]
      removedFriends: {}
      // pub -> epoch seconds when removed/declined (prevents stale stored 30078 replays)
    }, safeParse(localStorage.getItem(STORE_KEY)));
    applyLogLevel();
    delete settings.lastCode;
    const movedPrefs = {};
    if (!settings.tolerances) {
      if (settings.catchupAt === "1") {
        settings.catchupAt = "0.75";
        movedPrefs.catchupAt = "1";
      }
      settings.tolerances = 1;
      save();
    }
    if (!settings.untrusted) {
      if (settings.maxDiff === "5") {
        settings.maxDiff = "0";
        movedPrefs.maxDiff = "5";
      }
      if (settings.waitAll === true) settings.waitFor = "everyone";
      delete settings.waitAll;
      settings.untrusted = 1;
      save();
    }
    if (isPlaceholderName(settings.profileName)) settings.profileName = "";
    if (isPlaceholderName(settings.name)) settings.name = "";
    if (settings.nameAuto === void 0) settings.nameAuto = true;
    if (settings.nameConfirmed === void 0) {
      const hasSavedHandle = typeof settings.username === "string" && settings.username.trim().length >= 2;
      const hasCustomName = !settings.nameAuto && Boolean(settings.name) && !isPlaceholderName(settings.name);
      settings.nameConfirmed = hasSavedHandle || hasCustomName;
      if (settings.nameConfirmed && !settings.name && hasSavedHandle) {
        settings.name = settings.username.trim();
      }
    }
    if (settings.nameConfirmed && settings.nameAuto && settings.profileName && !isPlaceholderName(settings.profileName)) {
      settings.name = settings.profileName;
    }
    if (!Array.isArray(settings.servers)) settings.servers = [];
    settings.servers = settings.servers.filter((x) => x && typeof x.addr === "string" && x.addr.trim());
    if (!settings.passwords || typeof settings.passwords !== "object") settings.passwords = {};
    if (!settings.passKeys || typeof settings.passKeys !== "object") settings.passKeys = {};
    for (const [u, k] of Object.entries(settings.passKeys)) if (!k || typeof k !== "object" || typeof k.ck !== "string") delete settings.passKeys[u];
    if (settings.server && !settings.servers.some((x) => x.addr === settings.server)) settings.servers.push({ addr: settings.server });
    if (!/^[0-9a-f]{64}$/.test(settings.nostrSeed || "")) settings.nostrSeed = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
    if (typeof settings.username !== "string") settings.username = "";
    if (!Array.isArray(settings.friends)) settings.friends = [];
    settings.friends = settings.friends.filter((f) => f && typeof f.pub === "string" && /^[0-9a-f]{64}$/.test(f.pub));
    if (!settings.removedFriends || typeof settings.removedFriends !== "object") settings.removedFriends = {};
    const AVATAR_URL = (n) => "https://www.stremio.com/images/avatars/avatar-" + n + ".png";
    const CURRENT_AVATAR_SPOTS = [
      '[class*="trigger-avatar-"] img',
      '[class*="menu-button-container-"] img',
      '[class*="menu-toggle-"] img',
      '[class*="user-info-container-"] [class*="avatar-container-"] img',
      '[class*="user-info-container-"] [class*="avatar-"] img',
      '[class*="profile-header-"] [class*="profile-avatar-"] img',
      '[class*="profile-row-selected-"] img',
      '.enhanced-profile-card.selected .enhanced-profile-avatar img'
    ].join(",");
    const STREMIO_PICTURE = /^https:\/\/web\.stremio\.com\/(?:[0-9a-f]{6,64}\/)?images\/(default_avatar|anonymous)\.png$/;
    function readAvatar() {
      for (const img of document.querySelectorAll(CURRENT_AVATAR_SPOTS)) {
        const src = img.dataset.ssOrigSrc || img.getAttribute("src") || "";
        const m = /^https:\/\/www\.stremio\.com\/images\/avatars\/avatar-(\d{1,2})\.png$/.exec(src);
        if (m && +m[1] <= 11) return +m[1];
        const d = STREMIO_PICTURE.exec(src);
        if (d) return d[1] === "anonymous" ? "anonymous" : "default";
      }
      return null;
    }
    const stremioPictures = {
      default: "https://web.stremio.com/images/default_avatar.png",
      anonymous: "https://web.stremio.com/images/anonymous.png"
    };
    function readDefaultPicture() {
      for (const img of document.querySelectorAll('img[src*="/images/default_avatar.png"],img[src*="/images/anonymous.png"]')) {
        const src = img.getAttribute("src") || "", d = STREMIO_PICTURE.exec(src);
        if (d) stremioPictures[d[1] === "anonymous" ? "anonymous" : "default"] = src;
      }
    }
    function pictureFor(code) {
      if (typeof code === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]{16,36000}$/i.test(code)) return code;
      if (Number.isInteger(code) && code >= 0 && code <= 11) return AVATAR_URL(code);
      return code === "anonymous" ? stremioPictures.anonymous : stremioPictures.default;
    }
    const PROFILE_NAME_SPOTS = '[class*="account-row"] [class*="text-"] > [class*="title-"], [class*="user-info"] [class*="email-label"]';
    const nameSeen = { name: null, at: 0, spot: "", skipped: [] };
    function readProfileName() {
      const fromProfile = readStremioAccountName();
      if (fromProfile) {
        if (fromProfile !== nameSeen.name) note("profile name read from Stremio account:", fromProfile);
        Object.assign(nameSeen, { name: fromProfile, spot: "profile", at: Date.now(), skipped: [] });
        return fromProfile;
      }
      const skipped = [];
      let found = null;
      for (const el of document.querySelectorAll(PROFILE_NAME_SPOTS)) {
        const cls = [...el.classList].find((c) => c.startsWith("title-") || c.startsWith("email-label"));
        if (!cls) continue;
        const t = (el.textContent || "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
        if (!t) {
          skipped.push(cls + ": empty");
          continue;
        }
        if (t.includes("@")) {
          skipped.push(cls + ": an email");
          continue;
        }
        if (isPlaceholderName(t)) {
          skipped.push(cls + ": placeholder");
          continue;
        }
        if (readAvatar() === "anonymous") {
          skipped.push(cls + ": signed out");
          continue;
        }
        found = { name: [...t].slice(0, 24).join("").trim(), spot: cls };
        break;
      }
      if (found && found.name) {
        if (found.name !== nameSeen.name) note("profile name seen in Stremio's menu:", found.name, "(" + found.spot + ")");
        Object.assign(nameSeen, found, { at: Date.now(), skipped });
        return found.name;
      }
      if (skipped.length) nameSeen.skipped = skipped;
      return null;
    }
    const myAvatar = () => Number.isInteger(settings.avatar) || settings.avatar === "default" || settings.avatar === "anonymous" ? settings.avatar : void 0;
    function safeParse(s) {
      try {
        return JSON.parse(s) || {};
      } catch (e) {
        return {};
      }
    }
    function save() {
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(settings));
      } catch (e) {
      }
    }
    save();
    const S = {
      conn: "idle",
      connMsg: "",
      // idle | connecting | connected | reconnecting | error
      session: null,
      // {url, label, code, create, mode} or a Nostr session
      you: null,
      room: null,
      rs: null,
      // {paused, pos, at, rate, seq}, at in local ms
      rtt: -1,
      open: false,
      lastCode: "",
      lastInvite: ""
      // for the Join form, until Stremio closes
    };
    const isHost = () => !!(S.room && S.you && S.room.hostId === S.you);
    const canControl = () => !!S.room && (isHost() || S.room.mode === "shared");
    const inRoom = () => !!S.session && !!S.room;
    const roomCode = () => S.session && S.session.code || S.room && S.room.code || "";
    function serverURL(input) {
      let s = String(input || "").trim();
      if (!s) return { err: "Enter your server's public IP or domain, e.g. 203.0.113.7" };
      if (!/^[a-z]+:\/\//i.test(s)) s = "wss://" + s;
      let u;
      try {
        u = new URL(s);
      } catch (e) {
        return { err: "That doesn't look like an address" };
      }
      if (u.protocol === "https:") u.protocol = "wss:";
      if (u.protocol === "http:") u.protocol = "ws:";
      const local = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/i.test(u.hostname);
      if (u.protocol === "ws:" && !local) return { err: "Stremio only allows encrypted connections: use wss:// (your server needs an HTTPS certificate, see the setup guide)" };
      if (u.protocol !== "wss:" && u.protocol !== "ws:") return { err: "Use a wss:// address" };
      if (u.pathname === "/" || u.pathname === "") u.pathname = "/ws";
      return { url: u.toString(), label: u.host };
    }
    const b64url = (str) => btoa(unescape(encodeURIComponent(str))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const unb64url = (b) => decodeURIComponent(escape(atob(b.replace(/-/g, "+").replace(/_/g, "/"))));
    const NOSTR_LABEL = "public Nostr relays";
    const legacyInvite = (sess, code) => "ss1." + b64url(JSON.stringify(sess.nostr ? { c: code, r: sess.relays } : { s: sess.url, c: code }));
    const Token = (function() {
      const B62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
      const CODE = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
      const CH = "abcdefghijklmnopqrstuvwxyz0123456789.-:/", SEP = CH.length, BASE = BigInt(SEP + 1);
      const RELAYS_V1 = ["wss://nostr.mom", "wss://nos.lol", "wss://relay.snort.social", "wss://relay.ditto.pub", "wss://yabu.me"];
      const KINDS = 8n, PUBLIC = 0n, RELAYS = 1n, WSS = 2n, WS = 3n;
      const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
      function pack(sess, code) {
        if (code.length !== 16 || ![...code].every((c) => CODE.includes(c))) return null;
        let kind, str;
        if (sess.nostr) {
          if (sameSet(sess.relays, RELAYS_V1)) {
            kind = PUBLIC;
            str = "";
          } else {
            if (!sess.relays.length || !sess.relays.every((r) => r.startsWith("wss://"))) return null;
            kind = RELAYS;
            str = sess.relays.map((r) => r.slice(6)).join("\n");
          }
        } else {
          const m = /^(wss?):\/\/(.+)$/.exec(sess.url);
          if (!m) return null;
          kind = m[1] === "ws" ? WS : WSS;
          str = m[2].replace(/^([^/]+)\/ws$/, "$1");
        }
        let n = 0n;
        for (const ch of [...str].reverse()) {
          const d = ch === "\n" ? SEP : CH.indexOf(ch);
          if (d < 0) return null;
          n = n * BASE + BigInt(d + 1);
        }
        for (const ch of [...code].reverse()) n = n * 31n + BigInt(CODE.indexOf(ch));
        n = n * KINDS + kind;
        let out = "";
        do {
          out = B62[Number(n % 62n)] + out;
          n /= 62n;
        } while (n > 0n);
        return out.length < 10 || out.length === 16 && [...out.toUpperCase()].every((c) => CODE.includes(c)) ? null : out;
      }
      function unpack(t) {
        if (!/^[1-9A-Za-z][0-9A-Za-z]{9,400}$/.test(t)) return null;
        let n = 0n;
        for (const ch of t) n = n * 62n + BigInt(B62.indexOf(ch));
        const kind = n % KINDS;
        n /= KINDS;
        let code = "";
        for (let i2 = 0; i2 < 16; i2++) {
          code += CODE[Number(n % 31n)];
          n /= 31n;
        }
        let str = "";
        while (n > 0n) {
          n -= 1n;
          const d = Number(n % BASE);
          str += d === SEP ? "\n" : CH[d];
          n /= BASE;
        }
        if (kind === PUBLIC) return str ? null : nostrSession(code, RELAYS_V1);
        if (!str) return null;
        if (kind === RELAYS) {
          const relays = str.split("\n").map((h) => "wss://" + h);
          return relays.every((r) => relayURL(r).url === r) ? nostrSession(code, relays) : null;
        }
        if (kind !== WSS && kind !== WS) return null;
        const u = serverURL((kind === WS ? "ws://" : "wss://") + str);
        return u.err ? null : { url: u.url, label: u.label, code };
      }
      return { pack, unpack, RELAYS_V1 };
    })();
    const INVITE_PAGE = "https://t6fb3m59.github.io/stremiosync/#";
    const INVITE_TEXT = "Join my Stremio watch party:";
    const INVITE_LINES = ["Hope you brought popcorn.", "Snacks are on you.", "I saved you a seat.", "Hog the armrest and you're banned.", "No spoilers, I promise.", "Phones on silent, please.", "The lights are dimming.", "Leave mid-movie and I'll hold a grudge.", "Pause requests will be considered.", "Bring your own commentary.", "Whisper the ending and you're uninvited.", "Same couch, different places.", "If you cry, I'm taking a screenshot.", "Popcorn sold separately.", "Rewinding for a missed line costs one snack.", "Show up or be the topic of conversation.", "Whoever's late picks the next one.", "Shh, it's starting.", "Comfiest seat goes to whoever gets here first.", "Bring a drink, it's a long one.", "Chew louder and I'll mute you myself.", "Sweet or salty, your call.", "Talk during the movie and you're muted.", "Your movie taste is on trial tonight.", "Spoil it and you're out of the room.", "No pausing to explain the plot to yourself.", "Late arrivals get no recap.", "Fall asleep and I'm drawing on your face. Remotely.", "Asleep in the first ten minutes is a record. Don't.", "Pizza's on its way. Probably.", "Leftovers count as snacks.", "Nachos are a valid dinner.", "Don't make me watch this alone.", "I hid the last cookie for you.", "Lights off, volume up.", "Bring snacks or bring excuses.", "Scared? Good.", "Your take on the ending will be judged.", `Ask "who's that?" one more time.`, "Touch your phone and I'll know.", "I won't judge your snacks. Out loud.", "Crying is allowed. Mocking is mandatory.", "Late again and you're the villain.", "Skip the credits and we can't be friends.", "No refunds if the ending is bad.", "Please keep talking to a minimum. Or don't.", "Commentary track: us.", "Heckling allowed.", "Gasping out loud is encouraged.", "Screaming at the screen permitted.", "Guess the twist before I do.", "Loser of the plot guessing buys snacks.", "First to cry loses.", "Bets on who falls asleep first.", "Stay awake this time.", "Bathroom breaks need a vote.", "One more episode. Probably.", 'Say "one more episode" and mean it this time.', "Binge mode: on.", "We're finishing the season tonight.", "Skip intro? Never.", "Previously on our couch: you fell asleep.", "The cliffhanger won't resolve itself.", "I've been waiting all week for this.", "Clear your schedule.", "Cancel your plans. This is more important.", "Every bathroom break will be documented.", "Pick a side before the finale.", "Wrong opinions will be pointed out.", "Miles apart, same scene.", "Together, but in sweatpants.", "Leave the room and the plot leaves without you.", "Plot questions will be ignored.", "Hit pause and everyone will see who did it.", "Laugh at the wrong part and we'll notice.", "You're the one who picked this, remember.", "You're late. Again.", "Hide behind a pillow, I won't tell.", "Fight me for the remote.", "I get the remote. You get snacks.", "You pick next time.", "I picked a good one. I think.", "Trust me on this one.", "You're going to love this.", "Bring your theories. I'll ruin them.", "Not the same without you.", "Wanted: someone to blame for the snacks.", "Your seat misses you.", "Sit still, it's the good part.", "Your popcorn noises are being monitored.", "Pretend you're not scared.", "Throwing popcorn is a felony here.", "I've seen it already. Don't ask what happens.", "Any spoilers will be met with consequences.", "You will have feelings. Deal with it.", "Bad movie, good company. Hopefully.", "Bring your worst takes.", "Pausing without a reason is a crime.", "Subtitles on, phones off.", "Ready when you are.", "The opening scene is the best part. Don't miss it.", "Bring your loudest gasp.", "I already know who did it. Do you?", "Your snack choices will be reviewed.", "No talking during the twist.", "I'm pressing play whether you're ready or not.", "Seat belts on, it's a bumpy one.", "Phones face down, please.", "I promise this one is good. Mostly.", "Ten out of ten, according to me.", "Fair warning: I quote along.", "The villain is my favourite. Fight me.", "Bring tissues. Or pretend you don't need them.", "If you laugh at the sad part, I'm leaving.", "Expect strong opinions about the soundtrack.", "I've rated this movie. You'll rate it too.", "Come for the movie, stay for my commentary.", "Dim the lights, the room is waiting.", "Your popcorn bucket is ready.", "Gather round, the screen is warm.", "The blanket fort is optional but encouraged.", "Late arrivals sit on the floor.", "Please hold your applause until the credits.", "The sequel is better. Don't argue.", "I've cleared the evening for this.", "It's a classic. Act impressed.", "You'll want to rewatch this one.", "Bring your best guess for the ending.", "The plot thickens at minute twelve.", "Hold my snacks, it's starting.", "Prepare to have opinions.", "You owe me one movie night.", "This counts as quality time.", "I'll pretend I haven't seen it.", "Ready to be emotionally compromised?", "I hope you like subtitles.", "The opening credits are part of the experience.", "Bring something crunchy.", "Don't pause it for a snack run. Plan ahead.", "Your seat has a great view.", "The cinema is open and the tickets are free.", "I'll handle the remote. You handle the vibes.", "Bring your critic hat.", "Pick your favourite character early.", "Whoever guesses the twist wins bragging rights.", "The ending is worth it, trust me.", "There will be a quiz afterwards.", "One rule: no checking your phone.", "No talking during the good parts. All parts are good.", "Pausing for a hug is allowed.", "Group gasp on three.", "Snacks ready? Me neither. Let's go.", "Lights, camera, couch.", "Popcorn prices are very reasonable here.", "Free refills on everything.", "Your reservation is confirmed.", "Ticket stub included in spirit.", "This screening is invite only. You're invited.", "Private screening, VIP list of two.", "The usher says you're late.", "We start at the sound of the beep.", "No cliffhanger left behind.", "It's time for another episode.", "Season finale energy tonight.", "Mid-season, no going back now.", "We're one episode behind. Catch up.", "Recap: we fell asleep last time.", "Last time, on our couch: snacks ran out.", "Tonight we find out what happens.", "Spoiler alert: you'll love it.", "Bring your comfiest hoodie.", "Fuzzy socks are the dress code.", "Pajama party, screen edition.", "Hot chocolate recommended.", "Tea, coffee, or something stronger.", "Bring a pillow to hide behind.", "Popcorn first, questions later.", "The trailer convinced me. Let's see.", "I've been hyping this for weeks.", "Low expectations, high snacks.", "It's either a masterpiece or a disaster.", "Bad reviews, but we'll be the judge.", "Critics hated it. We'll love it.", "Guilty pleasure hour.", "No judgement zone. Mostly.", "Movie marathon, stretch first.", "Pace yourself, it's a trilogy.", "Three movies, zero bathroom breaks.", "We're watching the extended cut. Sorry.", "Director's cut, so get comfy.", "The runtime is a commitment.", "This one is short. Promise.", "Under two hours, I checked.", "Credits scene alert, don't leave early.", "Stay after the credits, there's more.", "The post-credits scene is mandatory.", "I've muted the group chat for this.", "No notifications, just vibes.", "Escape reality for a couple hours.", "Reality can wait.", "Work can wait. The movie can't.", "Homework after the movie.", "The dishes will still be there later.", "Laundry can wait till the credits.", "Your couch called. It misses you.", "We're doing this properly tonight.", "Movie night is back.", "Weekly watch night, attendance mandatory.", "It's Friday somewhere.", "Sunday movie, Sunday mood.", "Midnight screening, bring coffee.", "Matinee vibes at home.", "Rainy night, perfect movie night.", "Snow outside, movie inside.", "Too hot to go out. Stay in.", "Cold outside, cosy screen.", "Storm outside, popcorn inside.", "Couch potatoes unite.", "Professional couch sitters only.", "Join the most exclusive cinema in town.", "Tickets are sold out except yours.", "The best seat is the one you're in.", "Cinema rules apply. Loosely.", "Silence your phone and your opinions. For now.", "Opinions allowed during the credits.", "Debate starts at the end.", "Hot takes welcome after the movie.", "Worst take wins a prize.", "Rank the movie afterwards.", "Rate it out of ten. Be honest.", "Spoiler-free zone until the credits.", "The screen is warmed up and so am I.", "We've got snacks, we've got time.", "Grab a seat, we're about to begin.", "Buckle up, it's a long one.", "Bring patience, it starts slow.", "It gets good, I swear.", "Stick with it past the first episode.", "The second season is where it gets good.", "Give it three episodes.", "Pilot episode, fresh start.", "New show, who dis.", "Starting a new series tonight.", "First episode, no pressure.", "Fresh season, fresh snacks.", "Back for another round.", "Round two, ready?", "Same time, same couch.", "Don't make me start without you.", "I'll wait. Not for long.", "Clock's ticking, popcorn's popping.", "Get here before the intro ends.", "The intro song is a group activity.", "Sing along to the theme or else.", "Skipping the theme song is a crime here.", "Opening theme, full volume.", "Whoever hums the theme first wins.", "You know the rules. And so do I.", "Rules: snacks, silence, sobbing.", "Rule one: don't spoil. Rule two: see rule one.", "House rules: feet on the couch allowed.", "Shoes off, it's that kind of night.", "Snack budget: unlimited.", "The popcorn is metaphorical but the fun is real.", "Virtual popcorn, real feelings.", "Bring your own popcorn, I can't send it.", "I'd share my snacks if I could.", "Different couches, same story.", "Far apart, same frame.", "Distance is no excuse.", "Long distance movie date.", "Across the map, same scene.", "Watching together, wherever you are.", "Different time zones, same movie.", "It's late for one of us. Worth it.", "Some of us should be asleep. Oh well.", "Bedtime is a suggestion.", "One more chapter of procrastination.", "Procrastination, but make it cinematic.", "Productivity can wait till tomorrow.", "Tonight's agenda: nothing but this.", "Calendar cleared, couch claimed.", "Couch claimed, remote secured.", "I fought for this remote.", "The remote is mine. You may borrow it.", "I control the pause button. Behave.", "Pause power is a privilege.", "Every pause will be justified in writing.", "Unauthorized pausing will be noticed.", "Rewinds cost extra.", "Fast forward at your own risk.", "No skipping the boring parts. They matter.", "The slow part is important, trust me.", "That one scene. You'll know it.", "Wait for the scene with the music.", "The soundtrack slaps.", "Turn it up for the soundtrack.", "Headphones on if you're fancy.", "Subtitles on so we catch everything.", "Subtitles because I can't hear over my chewing.", "I talk to the screen. Sorry in advance.", "I yell at characters. It's normal.", "Expect me to argue with the protagonist.", "The main character makes bad choices. Enjoy.", "Every character is suspicious.", "Trust no one in this movie.", "Keep an eye on the background.", "There's a hidden detail. Find it.", "Easter eggs everywhere.", "Count the plot holes with me.", "Plot armour level: maximum.", "The science is questionable. Don't ask.", "Physics took the night off.", "Logic optional, fun guaranteed.", "Turn your brain off and enjoy.", "Brain on, it's a smart one.", "You'll need to pay attention to this one.", "Don't blink, you'll miss something.", "Blink and you'll miss the cameo.", "Spot the cameo, win nothing.", "The cast is stacked.", "Prepare for a very attractive cast.", "Your new favourite actor awaits.", "This director never misses.", "Cinematography so good you'll cry.", "Every frame a painting, allegedly.", "Visuals so good, pause-worthy.", "Screenshot-worthy moments ahead.", "Bring your best reaction face.", "We react together or not at all.", "Reaction time.", "Live reactions only.", "Synchronized gasping session.", "Synchronized screaming practice.", "Jump scares incoming. You've been warned.", "Horror night. Lights stay on.", "Hide behind me. Remotely.", "Scared yet? You will be.", "If you scream, I'll hear it.", "Night light recommended.", "Horror is better with a hand to squeeze.", "Ghosts not included.", "It's just a movie. Probably.", "Romcom night, cynics welcome.", "Love stories and snacks.", "Prepare for a meet cute.", "Cringe level: delightful.", "Second hand embarrassment incoming.", "The awkward scene is coming. Brace.", "Action movie, so expect explosions.", "Explosions per minute: high.", "Car chases and questionable driving.", "Fight scenes choreographed better than my life.", "Heist movie. Pick your role.", "Mystery night. Bring your detective brain.", "Whodunit? We'll find out.", "Courtroom drama, objection sustained.", "Sci-fi night, space snacks.", "Time travel makes no sense. Enjoy it.", "Aliens, probably friendly.", "Fantasy night, dragons likely.", "Musical night, singing encouraged.", "Documentary night, look smart.", "Nature documentary, whisper voices.", "Animated, but it'll still make you cry.", "Cartoon night, no shame.", "Anime night, subs only.", "Kdrama night, tissues ready.", "Telenovela energy tonight.", "Period drama, bonnets optional.", "Superhero night, capes optional.", "Western night, saddle up.", "War movie, heavy one.", "Sports movie, cheering mandatory.", "Underdog story, root for them.", "Coming of age, prepare for nostalgia.", "Nostalgia trip incoming.", "Childhood classic, rewatch edition.", "We loved this as kids. Let's see if it holds up.", "Does it hold up? Let's find out.", "Rewatch, but this time we notice things.", "Rewatch number five. Don't judge.", "I could quote this whole movie.", "First time watching? Lucky you.", "You've never seen it? Unacceptable.", "Fixing a gap in your movie education.", "Cultural education, couch edition.", "Film school, but comfier.", "Mandatory viewing.", "Required watching, no exceptions.", "This one's on the list.", "Crossing one off the watchlist.", "The watchlist is shrinking.", "Watchlist cleanup night.", "Finally watching that thing we kept saying we'd watch.", "We said we'd watch it. Here we are.", "It's been on the list for months.", "I picked. You suffer. Or love it.", "My pick. Complaints go nowhere.", "Your pick next time. If you're good.", "Taking turns picking. My turn.", "Democracy failed, I picked.", "We voted. I won.", "Majority rules, and I'm the majority.", "Chosen by careful research. And a coin flip.", "Picked at random, no regrets.", "Algorithm said we'd like it.", "Recommended by someone with taste.", "Trust the recommendation.", "Friend of a friend says it's amazing.", "Everyone's talking about this one.", "Join the conversation, watch it first.", "Avoid spoilers online, watch it here.", "We're watching before the internet spoils it.", "Spoilers are everywhere. Hurry.", "Watch it before the memes ruin it.", "You'll finally get the memes.", "Context for all the memes.", "This is where the quote comes from.", "The famous scene is in this one.", "Get comfy, this could get emotional.", "Emotional damage, guaranteed.", "I cried. Your turn.", "It made me cry twice. Let's go for three.", "Ugly crying is allowed.", "Prepare your heart.", "Hearts will be broken.", "This one hurts in a good way.", "Feel good movie, finally.", "Guaranteed to put you in a good mood.", "Serotonin in movie form.", "Wholesome content ahead.", "Pure chaos, you'll love it.", "Chaotic energy only.", "Unhinged in the best way.", "Weird movie night. Embrace it.", "It's strange. Roll with it.", "Nobody understands the ending. Join us.", "The ending will start arguments.", "We'll debate the ending for weeks.", "Open ending, open discussion.", "Bring theories, leave confused.", "Mind blown in three, two, one.", "Your mind will be melted.", "Plot twist you won't see coming.", "The twist is everything.", "You'll want to watch it again for the twist.", "Pay attention to the first five minutes.", "Foreshadowing everywhere. Spot it.", "I'll elbow you when it's important.", "I'll pause to explain. Just kidding.", "I won't explain the lore. Keep up.", "Lore deep dive tonight.", "You need to see the first one first. Or not.", "Prequel tonight, sequel next week.", "Part one of many.", "Cliffhanger warning.", "We'll want the next episode immediately.", "Autoplay is our friend tonight.", "Binge responsibly.", "Hydrate between episodes.", "Stretch between episodes.", "Snack refill between episodes.", "Bathroom break during the credits only.", "Run to the fridge during the ads. There are no ads.", "No ads, no excuses.", "Better than the cinema: no sticky floors.", "Better than the cinema: pause exists.", "Better than the cinema: you can wear pyjamas.", "Better than the cinema: cheaper popcorn.", "Better than the cinema: nobody kicks your seat.", "Better than the cinema: the bathroom is close.", "Worse than the cinema: you have to make your own popcorn.", "Cinema quality, couch comfort.", "Home cinema, international edition.", "Our own little cinema.", "The smallest cinema in the world.", "Two seat cinema, booked.", "The cinema with the best company.", "Projector rolling.", "Film reel spinning.", "Spotlight on you.", "Red carpet optional.", "Roll credits on your evening plans.", "Cue the dramatic music.", "Cue the popcorn.", "And action.", "Quiet on set.", "That's a wrap on your free time.", "Tonight's feature presentation is ready.", "Feature presentation starting soon.", "Please find your seat, the show is beginning.", "Ladies, gentlemen, and couch dwellers.", "Welcome to the show.", "Now showing: something great.", "Now playing: your new favourite.", "Coming to a couch near you.", "Rated F for friends.", "Rated C for cozy.", "Certified couch-approved.", "Approved by the snack committee.", "The snack committee is in session.", "Snack inspection at the door.", "Show me your snacks.", "What snacks did you bring?", "I hope you brought enough to share.", "Sharing is caring, even virtually.", "Get your snacks ready, I'm not waiting.", "I'm starting the countdown.", "Five minute warning.", "Last call for snacks.", "Final boarding call for movie night.", "Doors are closing.", "Gates open, come on in.", "The door is open, walk in.", "Pull up a chair.", "Scoot over, I'm coming in.", "Room for you on the couch.", "There's a spot saved for you.", "I reserved your seat with a pillow.", "Your seat is the comfy one.", "I fluffed the cushions for you.", "The couch dent is waiting.", "Your spot is still warm.", "Sit wherever, it's all good seats.", "No assigned seating. Except yours.", "Yes, the armrest is shared.", "Blanket sharing is mandatory.", "Snuggle up, it's a long one.", "Bring your plushie, no judgement.", "Bring your pet, they'll love it.", "Pets welcome, snacks guarded.", "The cat is already here.", "The dog has opinions about this movie.", "Your pet can watch too.", "Family friendly, mostly.", "Kids are asleep, let's go.", "Adults only, the movie not the room.", "Parental guidance suggested. Ignored.", "Not for the faint of heart.", "For mature audiences only. That's us. Barely.", "We're mature enough. Probably.", "No adults were harmed in the watching of this movie.", "Safe space for bad movie taste.", "Your bad taste is welcome here.", "Good taste optional.", "Questionable taste, unquestionable fun.", "It's so bad it's good.", "Brace for a cinematic disaster.", "Trainwreck you can't look away from.", "Cheesy, and proud of it.", "Extra cheese tonight.", "Maximum cheese, minimal shame.", "Corny jokes guaranteed.", "Dad jokes in the dialogue.", "Prepare to groan at the puns.", "One liners for days.", "Quotable from start to finish.", "Iconic lines ahead.", "You'll be quoting this tomorrow.", "Prepare for a new inside joke.", "New inside joke unlocked tonight.", "A tradition is about to begin.", "Our tradition continues.", "It's tradition at this point.", "We do this every year.", "Annual rewatch time.", "Holiday movie, festive snacks.", "Spooky season screening.", "Summer blockbuster energy.", "Winter movie, warm blanket.", "Spring cleaning can wait.", "Long weekend, long movie.", "Day off, movie on.", "Sick day remedy: movies.", "Get well soon, watch this.", "Cheer up, I've got a movie.", "Bad day? Movie fixes it.", "Rough week. Let's escape.", "Celebration screening.", "Birthday movie, your pick. Just kidding, mine.", "Anniversary screening.", "Movie date, no awkward small talk.", "Low effort date, high reward.", "Best date idea, honestly.", "It's a date. With snacks.", "Me, you, and a questionable plot.", "You, me, and two hours of drama.", "Just us and the screen.", "Quality time, screen edition.", "We haven't hung out in ages. Fixing that.", "Long time no watch.", "Missed watching stuff with you.", "Like old times.", "Remember when we did this every week?", "The couch has missed our commentary.", "Movie night revival.", "Couch reunion.", "Band back together.", "The gang's all here. Almost.", "Waiting on you, as usual.", "Fashionably late is still late.", "On time for once?", "Don't make this a habit.", "Excuses not accepted.", "No rain checks tonight.", "Cancelling is not an option.", "You said you were free.", "I checked your calendar. You're free.", "I know you're not busy.", "Stop scrolling and start watching.", "Put down the doomscroll.", "Close the other tabs.", "Your other tabs can wait.", "Log off, tune in.", "Unplug from everything except this.", "Do not disturb mode: on.", "Notifications off, popcorn on.", "Status: watching a movie with you.", "Away message: at the movies.", "Out of office: couch.", "Currently unavailable to the rest of the world.", "The world can wait two hours.", "Two hours of peace.", "Two hours, zero responsibilities.", "Responsibilities paused.", "Life paused. Movie playing.", "Real life on hold.", "Escape plan: this link.", "Your ticket out of boredom.", "Boredom cure enclosed.", "Prescription: one movie, with friends.", "Doctor's orders: relax.", "Therapy, but with explosions.", "Self care, cinema style.", "Treat yourself.", "You deserve a movie night.", "You've earned this.", "Reward for surviving the week.", "Survived Monday? Movie time.", "Midweek pick me up.", "Thursday is the new Friday.", "Weekend starts now.", "It's not a weeknight if there's a movie.", "School night rules suspended.", "Staying up late is the plan.", "Sleep is for after the credits.", "We'll regret this at 3am. Worth it.", "Tomorrow's problem: being tired.", "Coffee tomorrow, movie tonight.", "Caffeinate accordingly.", "Snooze button tomorrow. Play button now.", "Alarm set for after the credits.", "Movie first, sleep later.", "One more episode turned into five.", "How did it get so late?", "Lost track of time already.", "Time flies when the plot is good.", "We'll start early so we finish early. Sure.", "Starting now means finishing at midnight.", "Short runtime, long discussion.", "The discussion afterwards is the best part.", "Stay for the post-movie chat.", "Afterparty in the chat.", "Debrief after the credits.", "Review session after.", "Your thoughts will be required.", "Hot takes only.", "Unpopular opinions encouraged.", "Disagree with me, I dare you.", "I'll defend this movie to the end.", "This movie deserved an Oscar.", "Robbed at the awards. Watch and see.", "Underrated gem incoming.", "Hidden gem night.", "Nobody's heard of this one. Yet.", "Cult classic, join the cult.", "Join the fandom.", "Welcome to the fandom, it's chaos here.", "Fan theories welcome.", "Ship wars start tonight.", "Pick a ship and defend it.", "Team villain, obviously.", "Rooting for the bad guy again.", "Morally grey characters ahead.", "Everyone is a little evil.", "Nobody in this movie is okay.", "The characters need therapy. So will we.", "Questionable life choices on screen.", "Bad decisions, great television.", "Drama level: maximum.", "Popcorn drama, literally.", "Juicy plot ahead.", "Scandal and snacks.", "Gossip about fictional people.", "Fictional people, real feelings.", "We'll talk about these characters like they're real.", "These characters are family now.", "You'll miss them when it ends.", "Goodbyes are hard. Final season.", "Series finale. Bring tissues.", "The end of an era.", "Last episode ever. Let's do it right.", "Final chapter.", "The beginning of something great.", "Pilot night. Let's judge it.", "Two episodes and we decide.", "Three episode rule applies.", "If it doesn't hook us by episode two, we bail.", "Commitment issues? Try a miniseries.", "Miniseries, maximum drama.", "Limited series, unlimited snacks.", "Anthology night, new story every time.", "Short film night, quick and sharp.", "Double feature tonight.", "Triple feature, if you dare.", "Movie and a half.", "One movie, two opinions, zero agreement.", "You'll love it or hate it. No middle.", "Polarizing pick. Pick a side.", "Divisive movie, united couch.", "Split the snacks, not the room.", "Room's ready, snacks aren't.", "Room's warm, screen's on.", "The room is live.", "We're live.", "Broadcasting from my couch to yours.", "Signal strong, snacks stronger.", "Connecting you to the good stuff.", "Link opens the fun.", "Click and you're in.", "One click, instant movie night.", "No setup, just click.", "Easier than finding the remote.", "Faster than choosing a movie.", "Took me an hour to pick this. Respect it.", "I spent too long choosing. Appreciate it.", "Browsed for ages, landed here.", "Endless scrolling has ended.", "The scrolling is over. We have a winner.", "Decision made, no take-backs.", "Final answer.", "Locked in.", "It's happening.", "No turning back now.", "We're doing it.", "Let's go.", "Showtime, let's get it.", "Here we go again.", "Ready, set, watch.", "On your marks, get comfy.", "Get set, get snacks.", "Press play with me.", "I'll press play, you press join.", "Join first, ask questions later.", "Join now, thank me later.", "You won't regret this. Probably.", "Low risk, high entertainment.", "Satisfaction mostly guaranteed.", "Money back guarantee. It's free.", "Free entry, priceless company.", "No ticket, no queue, no problem.", "No queues, no sticky seats.", "No popcorn crumbs on strangers.", "Strangers not invited. Just you.", "Friends only screening.", "Besties only.", "Inner circle screening.", "Members only, and you're a member.", "Exclusive premiere for you.", "World premiere, our couches.", "Early access, sort of.", "First watch, together.", "Witness it with me.", "Experience this together.", "Watching alone is for people without you.", "More fun with you here.", "It's no fun without the commentary.", "I need someone to gasp with.", "Need a witness for my reactions.", "Someone has to hold me accountable for crying.", "Somebody stop me from rewinding.", "Make sure I don't fall asleep.", "Wake me if I fall asleep.", "Poke me at the good parts.", "Elbow me if I talk too much.", "I promise to talk less. No I don't.", "I'll keep my commentary to a minimum. Lie.", "Commentary is included at no extra cost.", "Bonus features: me.", "Narrated by me, unfortunately.", "With live commentary by your favourite person.", "Your presence is requested. Snacks are expected.", "RSVP by clicking.", "Consider this your formal invitation.", "You've been summoned.", "Summoned to the couch.", "The couch requests your company.", "Hear ye, hear ye, movie night.", "By royal decree, we watch.", "Official business: movie night.", "Mandatory fun ahead.", "Fun is non-negotiable.", "Attendance will be taken.", "Roll call at the opening scene.", "Tardiness will be noted.", "Absences will be remembered.", "Don't leave me on read. Leave me on play.", "Seen at, but not joined? Rude.", "Typing... just click the link.", "Stop typing and join.", "Join before I change my mind.", "Offer valid for tonight only.", "Limited time offer.", "While snacks last.", "First come, best seat.", "Early birds get the good snacks.", "Night owls welcome.", "Insomniacs' screening.", "Can't sleep? Same. Watch this.", "Late night cinema club.", "Midnight snack, midnight movie.", "Breakfast movie? Why not.", "Lunch break screening.", "Afternoon delight: a movie.", "Golden hour, silver screen.", "Sunset and a screen.", "Under the stars, sort of.", "Drive-in vibes, no car needed.", "Picnic blanket optional.", "Bean bag recommended.", "Floor seating also available.", "Recliner mode activated.", "Feet up, phone down.", "Arm rest negotiations open now.", "I get the left side of the couch.", "You get the good pillow.", "Blanket hog alert.", "Share the blanket, share the fun.", "Hot drinks, cold feet, good movie.", "Ice cream is a valid movie snack.", "Pizza and a plot.", "Takeout and a twist.", "Dinner and a movie, the easy way.", "Order food, press play.", "Leftover pizza screening.", "Cereal for dinner and a movie.", "Movie snacks: whatever's in the cupboard.", "Raid the fridge first.", "Kitchen closes when the movie starts.", "Crunchy snacks during the loud parts only.", "Chew quietly during the dialogue.", "Candy wrappers: open them now.", "Popcorn kernels in the couch, again.", "Butter fingers on the remote.", "Sticky fingers, steady hands.", "Napkins recommended.", "Salt and vinegar and suspense.", "Chocolate for the sad parts.", "Chips for the action scenes.", "Gummy bears for the romance.", "Coffee for the slow start.", "Water for the crying.", "Snack pairings available on request.", "Sommelier of snacks, at your service.", "Michelin star snacks, homemade.", "Gourmet popcorn tonight. Maybe.", "Fancy snacks for a fancy movie.", "Award winner on screen, crisps in hand.", "Classy night, sweatpants dress code.", "Black tie optional. Pyjamas encouraged.", "Dress to impress yourself.", "Hair: messy. Mood: ready.", "Glasses on, phone away.", "Contact lenses in, tissues out.", "Volume at a respectable level.", "Neighbours be warned.", "Sorry in advance to the neighbours.", "Bass boosted for the action.", "Loud parts loud, quiet parts quiet.", "Turn it up for the score.", "The score gives me chills.", "Goosebumps guaranteed.", "Chills down your spine, coming soon.", "Heart racing finale.", "Edge of your seat stuff.", "Don't sit too close to the edge.", "Hold on tight.", "Brace yourself.", "Deep breath, here it comes.", "You're not ready. Come anyway.", "Nobody's ready for this.", "Ready or not.", "Ready when you click.", "Ready, waiting, eating your snacks.", "I started on the snacks already.", "The snacks are going fast.", "I may have eaten your share.", "Your popcorn is getting cold. Kidding, it's virtual.", "Cold popcorn is still popcorn.", "Stale popcorn, fresh plot.", "The intro is skippable, you are not.", "You're the main character tonight.", "Starring: you, on your couch.", "Special guest appearance: you.", "Cameo by you, the guest of honour.", "Guest of honour, front row.", "Honoured guest, ordinary snacks.", "VIP treatment: I'll let you pick the snack.", "VIP pass enclosed.", "Backstage pass to my couch.", "All access pass.", "Exclusive access to my terrible commentary.", "Behind the scenes: me eating.", "Bloopers not included.", "Deleted scenes: my opinions.", "Director's commentary by an amateur.", "Critic's choice: mine.", "Audience award: you.", "Best supporting viewer.", "Lifetime achievement in snacking.", "Nominated for best co-watcher.", "Award-winning couch potato.", "Professional binge watcher.", "Certified movie buff, self-certified.", "Expert level movie night.", "Beginner friendly movie night.", "Easy watching tonight.", "Background noise movie, but we'll watch it.", "Something light tonight.", "Something heavy tonight.", "Something completely different tonight.", "Surprise pick. No hints.", "Mystery movie. Click to find out.", "I'm not telling you what it is.", "Trust me and click.", "No trailers, just trust.", "Go in blind.", "Know nothing, enjoy everything.", "Zero spoilers, zero expectations.", "Expectations: low. Vibes: high.", "Expectations: sky high.", "Hype level: dangerous.", "Overhyped? Let's find out.", "The hype is real.", "Worth the wait.", "Waited years for this.", "Finally out. Finally ours.", "Fresh off the press.", "Brand new, still warm.", "Old but gold.", "Black and white, full colour emotions.", "Silent film? No, just quiet people.", "Foreign film, global snacks.", "Around the world in one movie.", "Travel without leaving the couch.", "Passport not required.", "Tour guide: the director.", "Field trip to another world.", "Adventure awaits.", "Quest begins now.", "Your adventure starts here.", "Choose your adventure: this one.", "Level up your evening.", "Achievement unlocked: movie night.", "New high score in snacks.", "Player two has joined.", "Press start to join.", "Insert coin to continue. Free play tonight.", "Respawn at the couch.", "Co-op mode enabled.", "Multiplayer movie mode.", "Team up for movie night.", "Squad up, press play.", "Party mode on.", "Watch party, no cleanup.", "The party doesn't start without you.", "Party of two, or more.", "Bring friends. Friends of friends welcome.", "More the merrier.", "Everyone's invited, especially you.", "I saved the best seat for whoever clicks first.", "Grab your favourite mug.", "The plot won't watch itself.", "Tonight we judge the costumes too.", "Count how many times they say the title.", 'Drink water every time someone says "trust me".', "Spot the continuity error.", "I bet you can't stay quiet for ten minutes.", "Ten minutes in and you'll be hooked.", "Hooked by the first scene, I promise.", 'Prepare to say "one more" a lot.', "The couch has been expecting you.", "Lights are low, expectations are high.", "Pressing play in three, two, click.", "Silence is golden, popcorn is buttery.", "Pretend this is a premiere.", "Bring the drama, the movie brings more.", "I'm ready, the snacks are ready, are you?", "The kettle just clicked. It's time."];
    function inviteFrom(o) {
      if (!o || typeof o !== "object") return null;
      const cut = (x) => String(x).trim().slice(0, 100);
      return {
        text: typeof o.text === "string" ? cut(o.text) : null,
        lines: Array.isArray(o.lines) ? o.lines.filter((l) => typeof l === "string").map(cut).filter(Boolean).slice(0, 1e3) : null
      };
    }
    function inviteMessage(sess) {
      const own = sess.invite || {};
      const text = own.text != null ? own.text : INVITE_TEXT, lines = own.lines || INVITE_LINES;
      if (sess.line === void 0) sess.line = lines.length ? lines[Math.floor(Math.random() * lines.length)] : "";
      return { text, line: settings.inviteLine === false ? "" : sess.line };
    }
    const makeInvite = (sess, code) => Token.pack(sess, code) || legacyInvite(sess, code);
    const hostOf = (u) => {
      try {
        return new URL(u).host;
      } catch (e) {
        return String(u);
      }
    };
    function relayNow(sess) {
      const st = nl && S.session === sess ? nl.relayStatus() : null;
      const primary = st && st.primary ? hostOf(st.primary) : null;
      const up = st ? st.up.map(hostOf) : [];
      const down = (sess.relays || []).map(hostOf).filter((h) => !up.includes(h));
      const tip = "Messages also go to the other connected relays, so the room carries on if one goes down." + (up.length ? "\nConnected: " + up.join(", ") : "") + (down.length ? "\nNot connected: " + down.join(", ") : "") + "\nEverything is end-to-end encrypted with the room code: relays see that someone is using them, but not names, titles or what you do. The host's Stremio runs the room.";
      const kind = st && st.primary && Nostr.DEFAULT_RELAYS.includes(st.primary) ? "public Nostr relay" : "Nostr relay";
      return { primary, kind, tip };
    }
    function relaysLabel(relays) {
      const def = Nostr.DEFAULT_RELAYS;
      if (relays.length === def.length && relays.every((r) => def.includes(r))) return NOSTR_LABEL;
      return relays.length === 1 ? new URL(relays[0]).host : relays.length + " Nostr relays";
    }
    function nostrSession(code, relays) {
      const r = (relays || []).filter((u) => Nostr.validRelay(u)).slice(0, 6);
      const list = r.length ? r : Nostr.DEFAULT_RELAYS.slice();
      return { nostr: true, relays: list, label: relaysLabel(list), code };
    }
    function relayURL(input) {
      let s = String(input || "").trim();
      if (!/^[a-z]+:\/\//i.test(s)) s = "wss://" + s;
      let u;
      try {
        u = new URL(s);
      } catch (e) {
        return { err: "“" + input + "” doesn't look like an address" };
      }
      if (u.protocol === "https:") u.protocol = "wss:";
      if (u.protocol !== "wss:") return { err: "Nostr relays need a wss:// address" };
      const url = u.toString().replace(/\/$/, "");
      return Nostr.validRelay(url) ? { url, label: u.host } : { err: "“" + input + "” isn't a usable relay address" };
    }
    function probeTimeout(ms) {
      const c = new AbortController();
      setTimeout(() => c.abort(), ms);
      return c.signal;
    }
    async function isStremioSyncServer(wsUrl) {
      try {
        const base = wsUrl.replace(/^ws/, "http").replace(/\/ws$/, "");
        const r = await fetch(base + "/health", { cache: "no-store", signal: probeTimeout(5e3) });
        return r.ok && (await r.json()).app === "stremiosync";
      } catch (e) {
        return false;
      }
    }
    function isNostrRelay(url) {
      return new Promise((done) => {
        let ws2, settled = false;
        const finish = (ok) => {
          if (settled) return;
          settled = true;
          clearTimeout(t);
          try {
            ws2.close();
          } catch (e) {
          }
          done(ok);
        };
        const t = setTimeout(() => finish(false), 5e3);
        try {
          ws2 = new WebSocket(url);
        } catch (e) {
          finish(false);
          return;
        }
        ws2.onopen = () => ws2.send(JSON.stringify(["REQ", "stremiosync-probe", { kinds: [20690], limit: 1 }]));
        ws2.onmessage = (m) => {
          let a;
          try {
            a = JSON.parse(m.data);
          } catch (e) {
            finish(false);
            return;
          }
          finish(Array.isArray(a) && /^(EOSE|EVENT|NOTICE|CLOSED|AUTH|OK)$/.test(a[0]));
        };
        ws2.onerror = ws2.onclose = () => finish(false);
      });
    }
    const targets = /* @__PURE__ */ new Map();
    const probing = /* @__PURE__ */ new Map();
    const knownTarget = (raw) => {
      const c = targets.get(raw);
      return c && (!c.res.err || Date.now() - c.at < 3e4) ? c.res : null;
    };
    function resolveTarget(input) {
      const raw = String(input || "").trim();
      if (!raw) return Promise.resolve(nostrSession(""));
      const known = knownTarget(raw);
      if (known) return Promise.resolve(known);
      if (probing.has(raw)) return probing.get(raw);
      const p = (async () => {
        const parts = raw.split(/[\s,]+/).filter(Boolean);
        let res;
        if (parts.length > 1) {
          const relays = parts.map(relayURL), bad = relays.find((r) => r.err);
          if (bad) res = { err: bad.err };
          else {
            const ok = await Promise.all(relays.map((r) => isNostrRelay(r.url)));
            res = ok.some(Boolean) ? nostrSession("", relays.map((r) => r.url)) : { err: "None of these answer as Nostr relays: " + relays.map((r) => r.label).join(", ") };
          }
        } else {
          const srv = serverURL(raw), rel = relayURL(raw);
          const [isSrv, isRel] = await Promise.all([srv.err ? false : isStremioSyncServer(srv.url), rel.err ? false : isNostrRelay(rel.url)]);
          if (isSrv) res = srv;
          else if (isRel) res = nostrSession("", [rel.url]);
          else res = { err: srv.err || "Couldn't reach " + (srv.label || raw) + " as a StremioSync server or a Nostr relay. Check the address in the plugin's Server setting." };
        }
        targets.set(raw, { at: Date.now(), res });
        probing.delete(raw);
        return res;
      })();
      probing.set(raw, p);
      return p;
    }
    function inviteToken(text) {
      text = String(text || "");
      const m = /ss1\.[A-Za-z0-9_-]{8,}/.exec(text) || /stremiosync\/#([A-Za-z0-9]+)|[?&]ss=([A-Za-z0-9]+)/.exec(text);
      return m ? m[1] || m[2] || m[0] : null;
    }
    function readInvite(text, bare) {
      text = String(text || "");
      const m = /ss1\.([A-Za-z0-9_-]{8,})/.exec(text);
      if (!m) {
        const l = /stremiosync\/#([A-Za-z0-9]+)|[?&]ss=([A-Za-z0-9]+)/.exec(text);
        const t = l ? l[1] || l[2] : bare && /^\s*[A-Za-z0-9]+\s*$/.test(text) ? text.trim() : null;
        return t ? Token.unpack(t) : null;
      }
      try {
        const o = JSON.parse(unb64url(m[1]));
        if (!o.s) {
          const code2 = Nostr.normCode(o.c);
          return Nostr.validCode(code2) ? nostrSession(code2, Array.isArray(o.r) ? o.r : []) : null;
        }
        const code = String(o.c || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
        const u = serverURL(o.s);
        return u.err || !code ? null : { url: u.url, label: u.label, code };
      } catch (e) {
        return null;
      }
    }
    const Auth = /* @__PURE__ */ (function() {
      const enc = (str) => new TextEncoder().encode(str);
      const prep = (pw) => String(pw).replace(/[\u00A0\u1680\u2000-\u200B\u202F\u205F\u3000]/g, " ").replace(/[\u00AD\u034F\u1806\u180B-\u180D\u200C\u200D\u2060\uFE00-\uFE0F\uFEFF]/g, "").normalize("NFKC");
      const b64 = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      const unb64 = (str) => Uint8Array.from(atob(String(str).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
      async function hmac2(key, msg) {
        const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
        return new Uint8Array(await crypto.subtle.sign("HMAC", k, typeof msg === "string" ? enc(msg) : msg));
      }
      const sha2562 = async (b) => new Uint8Array(await crypto.subtle.digest("SHA-256", b));
      async function salted(password, salt, iterations) {
        const base = await crypto.subtle.importKey("raw", enc(password), "PBKDF2", false, ["deriveBits"]);
        return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, base, 256));
      }
      async function keys(password, salt, iterations) {
        const sp = await salted(prep(password), salt, iterations);
        return { ck: await hmac2(sp, "Client Key"), sk: await hmac2(sp, "Server Key") };
      }
      function message(user, clientNonce, serverNonce, salt, iterations) {
        const r = clientNonce + serverNonce, s = btoa(String.fromCharCode(...salt));
        return "n=" + user + ",r=" + clientNonce + ",r=" + r + ",s=" + s + ",i=" + iterations + ",c=biws,r=" + r;
      }
      async function proof(ck, am) {
        const sig = await hmac2(await sha2562(ck), am);
        return ck.map((b, i2) => b ^ sig[i2]);
      }
      const serverSig = (sk, am) => hmac2(sk, am);
      const nonce = () => b64(crypto.getRandomValues(new Uint8Array(18)));
      async function room(code) {
        const tag = await hmac2(enc(code), "stremiosync room tag");
        const k = await keys(code, tag, ROOM_ITER);
        return { tag: b64(tag), salt: tag, ck: k.ck, stored: await sha2562(k.ck), sk: k.sk };
      }
      const ROOM_ITER = 4096;
      const roomMessage = (r, clientNonce, serverNonce) => message("room", clientNonce, serverNonce, r.salt, ROOM_ITER);
      return { b64, unb64, prep, keys, message, proof, serverSig, nonce, room, roomMessage };
    })();
    function soundHi(hi) {
      if (typeof hi.nonce !== "string" || !/^[\x21-\x2b\x2d-\x7e]{16,64}$/.test(hi.nonce)) return false;
      const a = hi.auth;
      if (!a) return true;
      if (typeof a.salt !== "string" || !Number.isInteger(a.iter) || a.iter < 1e5 || a.iter > 1e7) return false;
      try {
        return Auth.unb64(a.salt).length >= 16;
      } catch (e) {
        return false;
      }
    }
    async function keysFor(url, a) {
      const cached = url && settings.passKeys[url];
      if (cached && cached.prep && cached.salt === a.salt && cached.iter === a.iter) return cached;
      const pw = url && settings.passwords[url];
      if (!pw) return null;
      const k = await Auth.keys(pw, Auth.unb64(a.salt), a.iter);
      settings.passKeys[url] = { salt: a.salt, iter: a.iter, prep: true, ck: Auth.b64(k.ck), sk: Auth.b64(k.sk) };
      save();
      return settings.passKeys[url];
    }
    async function signHello(k, serverNonce) {
      const cn = Auth.nonce(), am = Auth.message("server", cn, serverNonce, Auth.unb64(k.salt), k.iter);
      const proof = await Auth.proof(Auth.unb64(k.ck), am);
      return { auth: { nonce: cn, proof: Auth.b64(proof) }, expect: Auth.b64(await Auth.serverSig(Auth.unb64(k.sk), am)) };
    }
    function testServer(url) {
      return new Promise((done) => {
        let ws2, settled = false;
        const finish = (r) => {
          if (settled) return;
          settled = true;
          clearTimeout(t);
          try {
            ws2.close();
          } catch (e) {
          }
          done(r);
        };
        const t = setTimeout(() => finish({ state: ws2 && ws2.readyState === 1 ? "version" : "unreachable" }), 6e3);
        try {
          ws2 = new WebSocket(url);
        } catch (e) {
          finish({ state: "unreachable" });
          return;
        }
        ws2.onmessage = async (ev) => {
          let m;
          try {
            m = JSON.parse(ev.data);
          } catch (e) {
            finish({ state: "unreachable" });
            return;
          }
          if (m.t === "hi") {
            if (m.v !== PROTO) {
              finish({ state: "version" });
              return;
            }
            if (!soundHi(m)) {
              finish({ state: "unsound" });
              return;
            }
            if (!m.auth) {
              finish({ state: "open" });
              return;
            }
            let h = null;
            try {
              const k = await keysFor(url, m.auth);
              if (k) h = await signHello(k, m.nonce);
            } catch (e) {
            }
            if (!h) {
              finish({ state: "needs" });
              return;
            }
            if (ws2.readyState === 1) ws2.send(JSON.stringify({ t: "hello", v: PROTO, room: "", auth: h.auth }));
          } else if (m.t === "error") {
            finish({ state: { noroom: "ok", password: "wrong", busy: "busy", version: "version" }[m.code] || "unreachable" });
          }
        };
        ws2.onerror = ws2.onclose = () => finish({ state: "unreachable" });
      });
    }
    const serverTests = /* @__PURE__ */ new Map();
    function retestServer(url, quiet, expect) {
      const prev = serverTests.get(url);
      serverTests.set(url, { state: "checking", was: expect || prev && (prev.was || prev.state) });
      if (!quiet) redrawServers();
      return testServer(url).then((r) => {
        serverTests.set(url, Object.assign(r, { at: Date.now() }));
        redrawServers();
        return r;
      });
    }
    async function setPassword(url, pw) {
      settings.passwords[url] = pw;
      delete settings.passKeys[url];
      save();
      const r = await retestServer(url);
      if (r.state === "wrong") forgetPassword(url, true);
      return r;
    }
    function forgetPassword(url, quiet) {
      delete settings.passwords[url];
      delete settings.passKeys[url];
      save();
      const picked = serverURL(settings.server || "");
      if (settings.server && !picked.err && picked.url === url) useServer("");
      return quiet ? Promise.resolve() : retestServer(url, false, "needs");
    }
    const settingsPlace = () => seAPI && !prefsInPanel ? "Settings → Plugins → StremioSync → Servers" : "⚙ Settings → Servers";
    function needPassword(sess, sent) {
      if (!settings.servers.some((x) => {
        const o = serverURL(x.addr);
        return !o.err && o.url === sess.url;
      })) addServer(sess.label);
      serverTests.delete(sess.url);
      redrawServers();
      fail(sent ? "The saved password for " + sess.label + " didn't work: update it in " + settingsPlace() + "." : sess.label + " needs a password: enter it in " + settingsPlace() + ".");
    }
    function addServer(addr) {
      addr = String(addr || "").trim();
      if (!addr || settings.servers.some((x) => x.addr.toLowerCase() === addr.toLowerCase())) return false;
      settings.servers.push({ addr });
      save();
      return true;
    }
    function removeServer(addr) {
      settings.servers = settings.servers.filter((x) => x.addr !== addr);
      const u = serverURL(addr);
      if (!u.err && !settings.servers.some((x) => {
        const o = serverURL(x.addr);
        return !o.err && o.url === u.url;
      })) {
        delete settings.passwords[u.url];
        delete settings.passKeys[u.url];
      }
      if (settings.server === addr) useServer("");
      else save();
    }
    function useServer(addr) {
      addr = String(addr || "").trim();
      if (addr) addServer(addr);
      settings.server = addr;
      save();
      const field = document.querySelector('input.plugin-setting-input[data-key="server"]');
      if (field) field.value = addr;
      if (seAPI && !prefsInPanel) seAPI.saveSetting("server", addr).catch(() => {
      });
      if (uiBuilt) {
        lastView = "";
        render();
      }
      redrawServers();
    }
    const Clock = /* @__PURE__ */ (function() {
      const mono = () => performance.timeOrigin + performance.now();
      const WINDOW = 64, RECENT = 16, SLEW = 5e-3, STEP_MS = 50, SKEW_SPAN_MS = 2e4, MAX_SKEW = 5e-4;
      const median = (a) => {
        const s = a.slice().sort((x, y) => x - y), m = s.length >> 1;
        return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
      };
      function create() {
        let samples = [], offset = 0, ready = false, lastSlew = 0, target = 0;
        function stats() {
          const recent = samples.slice(-RECENT);
          const minDelay = Math.min(...recent.map((x) => x.delay));
          const jitter = median(recent.map((x) => x.delay - minDelay));
          return { minDelay, jitter };
        }
        function estimate(now) {
          if (!samples.length) return null;
          const { minDelay, jitter } = stats();
          const good = samples.filter((x) => x.delay <= minDelay + Math.max(4, 3 * jitter));
          if (good.length >= 6 && good[good.length - 1].t - good[0].t >= SKEW_SPAN_MS) {
            const tm = good.reduce((a, x) => a + x.t, 0) / good.length, om = good.reduce((a, x) => a + x.off, 0) / good.length;
            let sxx = 0, sxy = 0;
            for (const x of good) {
              sxx += (x.t - tm) ** 2;
              sxy += (x.t - tm) * (x.off - om);
            }
            const b = sxx > 0 ? sxy / sxx : 0;
            if (Math.abs(b) <= MAX_SKEW) return om + b * (now - tm);
          }
          const best = samples.slice(-RECENT).sort((a, b) => a.delay - b.delay).slice(0, 4);
          return median(best.map((x) => x.off));
        }
        function update(now) {
          const est = estimate(now);
          if (est === null) return;
          target = est;
          if (!ready || Math.abs(target - offset) > STEP_MS) {
            offset = target;
            ready = true;
            lastSlew = now;
            return;
          }
          const max = SLEW * Math.max(0, now - lastSlew);
          lastSlew = now;
          offset += Math.max(-max, Math.min(max, target - offset));
        }
        return {
          // t0 sent, t1/t2 at the room, t3 received
          add(t0, t1, t2, t3) {
            if (![t0, t1, t2, t3].every(Number.isFinite) || t2 < t1) return false;
            const delay = t3 - t0 - (t2 - t1);
            if (delay < 0 || delay > 1e4) return false;
            samples.push({ t: t3, off: (t1 - t0 + (t2 - t3)) / 2, delay });
            if (samples.length > WINDOW) samples.shift();
            update(t3);
            return true;
          },
          update,
          reset() {
            samples = [];
            ready = false;
            offset = 0;
          },
          get offset() {
            return offset;
          },
          get ready() {
            return ready;
          },
          toRoom: (t) => t + offset,
          toLocal: (t) => t - offset,
          // half the best round trip, plus jitter
          oneWay() {
            if (!samples.length) return void 0;
            const { minDelay, jitter } = stats();
            return Math.round(minDelay / 2 + 2 * jitter);
          },
          info() {
            if (!samples.length) return { samples: 0 };
            const { minDelay, jitter } = stats();
            return { samples: samples.length, offsetMs: +offset.toFixed(2), targetMs: +target.toFixed(2), minRttMs: +minDelay.toFixed(2), jitterMs: +jitter.toFixed(2) };
          }
        };
      }
      return { mono, create };
    })();
    const Nostr = (function() {
      const KIND = 20690;
      const DEFAULT_RELAYS = ["wss://nostr.mom", "wss://nos.lol", "wss://relay.snort.social", "wss://relay.ditto.pub", "wss://yabu.me"];
      const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
      const CODE_LEN = 16;
      const MAX_MEMBERS = 24;
      const PROTO_V = 5;
      const LINK_KIND = 20691;
      const MAX_LINE = 128;
      const T = {
        // ms
        tick: 500,
        hello: 3e3,
        join: 1e4,
        relays: 1e4,
        hostSilent: 6e3,
        // host silence before the next in line takes over
        hostGone: 3e5,
        // a room that remembers its host drops its title after this long without them
        electStep: 2e3,
        resume: 4e3,
        lineEvery: 2e4,
        // the host's line goes out again this often, for anyone who missed it
        memberSilent: 12e3,
        relayPause: 2e3,
        // doubles up to a minute
        resendFor: 2e4,
        relaySilent: 5e3,
        beat: 2e3,
        maxLead: 500,
        maxRateLead: 500,
        startMargin: 30,
        defaultDelay: 60,
        // same as the server
        holdMax: 3e4,
        skipHold: 500,
        // skipHold: in a room that doesn't wait, a play starts this long after whoever pressed has loaded
        holdPickMax: 3e5,
        // while someone is still picking a source
        away: 6e3,
        memberRate: 20,
        // messages a second a member may send in a room with limits against floods, 3 s worth at once
        strangerRate: 30,
        // signature checks a second for keys the room doesn't know (and as many for answers to us)
        maxAge: 300
        // seconds: older events are dropped as replays; clocks can be this far apart
      };
      const enc = new TextEncoder();
      const refill = (b, burst, every, now) => {
        b.left = Math.min(burst, b.left + (now - b.at) / every);
        b.at = now;
        return b.left >= 1;
      };
      const allow = (b, burst, every, now) => {
        if (!refill(b, burst, every, now)) return false;
        b.left--;
        return true;
      };
      const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
      const unhex = (s) => Uint8Array.from(String(s).match(/../g) || [], (x) => parseInt(x, 16));
      const keyPair = (sk) => ({ sk, pub: getPublicKey(sk) });
      const makeEvent = (kp, topic, content) => finalizeEvent({ created_at: Math.floor(Date.now() / 1e3), kind: KIND, tags: [["t", topic]], content }, kp.sk);
      async function roomKeys(code, seedHex) {
        const hk = (info) => ({ name: "HKDF", hash: "SHA-256", salt: enc.encode("stremiosync/nostr/v2"), info: enc.encode(info) });
        const base = await crypto.subtle.importKey("raw", enc.encode(code), "HKDF", false, ["deriveBits"]);
        const key = new Uint8Array(await crypto.subtle.deriveBits(hk("encryption"), base, 256));
        const topic = hex(new Uint8Array(await crypto.subtle.deriveBits(hk("topic"), base, 128)));
        const seed = await crypto.subtle.importKey("raw", unhex(seedHex), "HKDF", false, ["deriveBits"]);
        const kp = keyPair(new Uint8Array(await crypto.subtle.deriveBits(hk("member:" + topic), seed, 256)));
        return { code, key, topic, kp };
      }
      const seal = (key, obj) => v2.encrypt(JSON.stringify(obj), key);
      const unseal = (key, s) => JSON.parse(v2.decrypt(String(s), key));
      const HEX64 = /^[0-9a-f]{64}$/;
      async function codeOf(founder) {
        const h = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode("stremiosync/nostr/v5/founder|" + founder)));
        let n = 0n;
        for (const b of h.slice(0, 16)) n = n << 8n | BigInt(b);
        let out = "";
        for (let i2 = 0; i2 < CODE_LEN; i2++) {
          out += ALPHABET[Number(n % 31n)];
          n /= 31n;
        }
        return out;
      }
      function signLink(kp, f) {
        const ev = finalizeEvent({ created_at: Math.floor(Date.now() / 1e3), kind: LINK_KIND, tags: [], content: JSON.stringify(f) }, kp.sk);
        return readLink(kp.pub, [ev.created_at, ev.content, ev.sig], f.r);
      }
      function readLink(by, c, topic) {
        if (!Array.isArray(c) || c.length !== 3 || !Number.isSafeInteger(c[0]) || typeof c[1] !== "string" || c[1].length > 300 || typeof c[2] !== "string") return null;
        const ev = { kind: LINK_KIND, created_at: c[0], tags: [], content: c[1], pubkey: by, sig: c[2] };
        ev.id = getEventHash(ev);
        if (!verifyEvent(ev)) return null;
        let f;
        try {
          f = JSON.parse(c[1]);
        } catch (e) {
          return null;
        }
        if (!f || f.r !== topic || !Number.isSafeInteger(f.n) || f.n < 1 || f.n > MAX_LINE || !HEX64.test(f.k)) return null;
        if (f.t === "line" ? !(Number.isSafeInteger(f.set) && f.set >= 0 && Number.isSafeInteger(f.rank) && f.rank >= 0 && f.rank < MAX_MEMBERS) : f.t !== "to") return null;
        return { t: f.t, n: f.n, k: f.k, set: f.set, rank: f.rank, by, c };
      }
      async function readLine(x, code, topic) {
        if (!x || typeof x !== "object" || !HEX64.test(x.f) || !Array.isArray(x.links) || !x.links.length || x.links.length > MAX_LINE) return null;
        if (await codeOf(x.f) !== code) return null;
        const links = [];
        let by = x.f;
        for (const c of x.links) {
          const l = readLink(by, c, topic);
          if (!l || l.n !== links.length + 1 || l.n === 1 && l.t !== "to") return null;
          links.push(l);
          by = l.k;
        }
        return { f: x.f, links };
      }
      const lineOut = (ln) => ({ f: ln.f, links: ln.links.map((l) => l.c) });
      const headOf = (ln) => ln.links[ln.links.length - 1].k;
      function newCode() {
        const out = [];
        while (out.length < CODE_LEN) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 248 && out.length < CODE_LEN) out.push(ALPHABET[b % 31]);
        return out.join("");
      }
      const normCode = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      const validCode = (c) => c.length === CODE_LEN && [...c].every((ch) => ALPHABET.includes(ch));
      const showCode = (c) => String(c).replace(/(.{4})(?=.)/g, "$1-");
      const validRelay = (u) => typeof u === "string" && /^wss:\/\/[^\s/?#]+(\/[^\s?#]*)?$/i.test(u) && u.length < 200;
      function pool(urls, topic, onEvent, onCount, onAccepted) {
        const relays = urls.map((url) => ({ url, ws: null, up: false, wait: 1e3, rejects: 0, dead: false, timer: null, pauseUntil: 0, pauseMs: T.relayPause, log: [] }));
        const count = (r, what) => {
          const now = Date.now();
          r.log.push([now, what]);
          while (r.log.length && now - r.log[0][0] > 6e4) r.log.shift();
        };
        let closed = false, turn = 0;
        const upCount = () => relays.filter((r) => r.up).length;
        const pending2 = /* @__PURE__ */ new Map();
        let resent = 0, lost = 0, unconfirmed2 = 0, limitedAt = 0;
        const sendTo = (p, rs) => {
          for (const r of rs) {
            try {
              r.ws.send(p.s);
              count(r, "sent");
              p.out.set(r.url, Date.now());
            } catch (e) {
            }
          }
        };
        const retry = setInterval(() => {
          if (closed || !pending2.size) return;
          const now = Date.now();
          for (const [id, p] of pending2) {
            for (const [u, t] of p.out) if (now - t > T.relaySilent) {
              p.out.delete(u);
              p.no.add(u);
              p.silent = true;
            }
            if (now - p.at > T.resendFor) {
              pending2.delete(id);
              if (p.silent) unconfirmed2++;
              else {
                lost++;
                log.warn("a room message couldn't be delivered: the relays kept refusing it for " + T.resendFor / 1e3 + " s");
              }
              continue;
            }
            if (p.out.size) continue;
            const to = relays.filter((r) => r.up && now >= r.pauseUntil && !p.no.has(r.url));
            if (to.length) {
              resent++;
              sendTo(p, to);
            }
          }
        }, 250);
        function connect2(r) {
          if (closed || r.dead) return;
          let ws2;
          try {
            ws2 = new WebSocket(r.url);
          } catch (e) {
            r.dead = true;
            return;
          }
          r.ws = ws2;
          ws2.onopen = () => {
            r.up = true;
            r.wait = 1e3;
            ws2.send(JSON.stringify(["REQ", "ss", { kinds: [KIND], "#t": [topic], since: Math.floor(Date.now() / 1e3) - T.maxAge }]));
            onCount(upCount());
          };
          ws2.onmessage = (m) => {
            let a;
            try {
              a = JSON.parse(m.data);
            } catch (e) {
              return;
            }
            if (a[0] === "EVENT" && a[2]) onEvent(a[2], r.url);
            else if (a[0] === "OK") {
              const why = String(a[3] || "");
              count(r, a[2] ? "accepted" : "refused");
              if (a[2] && onAccepted) onAccepted(a[1]);
              const p = pending2.get(a[1]);
              if (p) {
                if (a[2] || /^duplicate:/i.test(why)) pending2.delete(a[1]);
                else {
                  p.out.delete(r.url);
                  if (!/^rate-limited:/i.test(why)) p.no.add(r.url);
                }
              }
              if (a[2]) {
                r.rejects = 0;
                if (Date.now() >= r.pauseUntil) r.pauseMs = T.relayPause;
              } else if (/^rate-limited:/i.test(why)) {
                limitedAt = Date.now();
                if (Date.now() >= r.pauseUntil) {
                  r.pauseUntil = Date.now() + r.pauseMs;
                  log.info("relay " + r.url + " asks us to send less often: skipping it for " + r.pauseMs / 1e3 + " s (" + why + ")");
                  r.pauseMs = Math.min(r.pauseMs * 2, 6e4);
                }
              } else if (/^duplicate:/i.test(why)) {
              } else if (++r.rejects >= 5) {
                r.dead = true;
                log.warn("relay " + r.url + " keeps refusing our events: " + why);
                ws2.close();
              }
            } else if (a[0] === "CLOSED") {
              r.dead = true;
              log.warn("relay " + r.url + " closed our subscription: " + a[2]);
              ws2.close();
            }
          };
          ws2.onerror = () => {
          };
          ws2.onclose = () => {
            const was = r.up;
            r.up = false;
            r.ws = null;
            for (const p of pending2.values()) p.out.delete(r.url);
            if (was) onCount(upCount());
            if (!closed && !r.dead) {
              r.timer = setTimeout(() => connect2(r), r.wait);
              r.wait = Math.min(Math.max(r.wait * 2, 1e3), 3e4);
            }
          };
        }
        relays.forEach(connect2);
        return {
          upCount,
          // a relay took one of ours lately: our own connection works
          acceptedWithin: (ms) => relays.some((r) => r.log.some(([at, what]) => what === "accepted" && Date.now() - at <= ms)),
          up: () => relays.filter((r) => r.up).map((r) => r.url),
          // routine traffic goes to two relays in turn, room changes to all
          publish(ev, wide, key) {
            const s = JSON.stringify(["EVENT", ev]), now = Date.now();
            const ready = relays.filter((r) => r.up && now >= r.pauseUntil);
            if (wide) {
              if (key) {
                for (const [id, p2] of pending2) if (p2.key === key) pending2.delete(id);
              }
              const p = { s, key, at: now, out: /* @__PURE__ */ new Map(), no: /* @__PURE__ */ new Set(), silent: false };
              pending2.set(ev.id, p);
              while (pending2.size > 200) pending2.delete(pending2.keys().next().value);
              sendTo(p, ready);
              return;
            }
            let to = ready;
            if (ready.length > 2) {
              turn = (turn + 1) % ready.length;
              to = [ready[turn], ready[(turn + 1) % ready.length]];
            }
            for (const r of to) try {
              r.ws.send(s);
              count(r, "sent");
            } catch (e) {
            }
          },
          resends: () => ({ waiting: pending2.size, resent, lost, unconfirmed: unconfirmed2 }),
          limited: (ms) => Date.now() - limitedAt < ms,
          traffic: () => relays.map((r) => {
            const c = { sent: 0, accepted: 0, refused: 0 };
            for (const [at, what] of r.log) if (Date.now() - at <= 6e4) c[what]++;
            return Object.assign({ relay: r.url, up: r.up, dead: r.dead, benchedFor: Math.max(0, Math.round((r.pauseUntil - Date.now()) / 1e3)) }, c);
          }),
          // network changed: reconnect everything
          kick() {
            for (const r of relays) {
              if (closed || r.dead) continue;
              r.wait = 0;
              if (r.ws) {
                try {
                  r.ws.close();
                } catch (e) {
                }
              } else {
                clearTimeout(r.timer);
                connect2(r);
              }
            }
          },
          close() {
            closed = true;
            clearInterval(retry);
            pending2.clear();
            for (const r of relays) {
              clearTimeout(r.timer);
              if (r.ws) try {
                r.ws.close();
              } catch (e) {
              }
            }
          }
        };
      }
      function makeHub(code, self, snap, out, canHandOff) {
        const finite = (x) => typeof x === "number" && isFinite(x);
        const clampStr = (s, n) => String(s == null ? "" : s).slice(0, n);
        const clampPos = (p) => finite(p) ? Math.min(Math.max(p, 0), 1e6) : 0;
        const validRate = (r) => finite(r) && r >= 0.25 && r <= 4;
        const cleanDiff = (d) => finite(d) && d > 0 ? Math.min(d, 300) : 0;
        const cleanCatchup = (d) => finite(d) && d > 0 ? Math.min(d, 300) : 0.75;
        const cleanAhead = (d) => finite(d) && d > 0 ? Math.min(d, 300) : 0.25;
        const cleanSize = (n) => Number.isInteger(n) && n >= 2 && n <= 1e4 ? n : null;
        const cleanSrc = (a) => Array.isArray(a) ? a.filter((f) => typeof f === "string" && /^[0-9a-f]{16}$/.test(f)).slice(0, 4) : [];
        const cleanName = (s) => {
          s = String(s || "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
          return s ? [...s].slice(0, 24).join("").trim() : "Guest";
        };
        const rs = snap.rs || {};
        const R = {
          host: self,
          mode: snap.mode === "host" ? "host" : "shared",
          members: /* @__PURE__ */ new Map(),
          pauseWhen: /^(off|host|anyone)$/.test(snap.pauseWhen) ? snap.pauseWhen : "anyone",
          wait: /^(everyone|host|off)$/.test(snap.wait) ? snap.wait : "off",
          rememberHost: snap.rememberHost === true,
          hold: null,
          maxDiff: cleanDiff(snap.maxDiff),
          catchupAt: cleanCatchup(snap.catchupAt),
          aheadAt: cleanAhead(snap.aheadAt),
          excused: [],
          size: cleanSize(snap.size) || 1e4,
          guard: snap.guard !== false,
          media: { key: snap.media && typeof snap.media.key === "string" ? snap.media.key : "", title: snap.media && typeof snap.media.title === "string" ? snap.media.title : "", src: cleanSrc(snap.media && snap.media.src) },
          state: { paused: rs.paused !== false, pos: clampPos(rs.pos), at: finite(rs.at) ? rs.at : Clock.mono(), rate: rs.rate > 0 ? rs.rate : 1, seq: finite(rs.seq) ? rs.seq : 0, ...rs.prev > 0 ? { prev: rs.prev } : {} }
        };
        const quiet = finite(snap.savedAt) ? Date.now() - snap.savedAt : 0;
        if (R.rememberHost && quiet > T.hostSilent) {
          R.state = { paused: true, pos: finite(snap.awayPos) ? clampPos(snap.awayPos) : R.state.pos, at: Clock.mono(), rate: R.state.rate, seq: R.state.seq + 1 };
          if (quiet > T.hostSilent + T.hostGone) {
            R.media = { key: "", title: "", src: [] };
            R.state.pos = 0;
          }
        }
        R.movedSeq = R.state.seq;
        let order = 0, dirty = false, lastRoom = 0, lastBeat = 0, rv = 0, lastView2 = null;
        const expected = (s, now) => s.paused ? now < s.at ? s.pos - (s.at - now) / 1e3 * (s.rate > 0 ? s.rate : 1) : s.pos : now <= s.at ? s.pos - (finite(s.prev) ? (s.at - now) / 1e3 * s.prev : 0) : s.pos + (now - s.at) / 1e3 * (s.rate > 0 ? s.rate : 1);
        const settled = (s) => {
          const { prev, ...st } = s;
          return st;
        };
        const shownDrift = (d) => Math.abs(d) < 0.15 ? 0 : Math.round(d * 10) / 10;
        const build = () => ({
          code,
          mode: R.mode,
          pauseWhen: R.pauseWhen,
          wait: R.wait,
          maxDiff: R.maxDiff,
          catchupAt: R.catchupAt,
          aheadAt: R.aheadAt,
          rememberHost: R.rememberHost,
          size: R.size,
          guard: R.guard,
          excused: R.excused.slice(),
          waiting: R.hold ? R.hold.waiting.slice() : [],
          hostId: R.host,
          media: { ...R.media, src: R.media.src.slice() },
          members: [...R.members.values()].sort((a, b) => a.order - b.order).map((m) => {
            const e = { id: m.id, name: m.name, host: m.id === R.host, inPlayer: m.inPlayer, pick: !!m.picking, paused: m.paused, buf: m.buf, same: !!m.key && m.key === R.media.key };
            if (m.cant) e.cant = m.cant;
            if (finite(m.drift)) e.drift = shownDrift(m.drift);
            if (m.avatar !== void 0) e.avatar = m.avatar;
            return e;
          })
        });
        function takeDelta() {
          dirty = false;
          const v = build();
          if (!lastView2) {
            lastView2 = v;
            return Object.assign({ t: "room", rv: ++rv }, v);
          }
          const d = {};
          for (const k of Object.keys(v)) if (k !== "members" && JSON.stringify(v[k]) !== JSON.stringify(lastView2[k])) d[k] = v[k];
          const before = new Map(lastView2.members.map((m) => [m.id, JSON.stringify(m)]));
          const changed = v.members.filter((m) => before.get(m.id) !== JSON.stringify(m));
          const gone = lastView2.members.filter((m) => !v.members.some((x) => x.id === m.id)).map((m) => m.id);
          const ids = v.members.map((m) => m.id);
          if (changed.length) d.members = changed;
          if (gone.length) d.gone = gone;
          if (ids.join() !== lastView2.members.map((m) => m.id).join()) d.order = ids;
          if (!Object.keys(d).length) return null;
          lastView2 = v;
          return Object.assign({ t: "room", rv: ++rv, delta: 1 }, d);
        }
        const fullView = () => {
          if (dirty || !lastView2) {
            const d = takeDelta();
            if (d) out(null, d);
          }
          return Object.assign({ t: "room", rv }, lastView2);
        };
        const stateMsg = (action, by, now, byId) => {
          if (action !== "sync" && action !== "revert") R.changedAt = now;
          const m = Object.assign({ t: "state", state: { ...R.state }, action, by, byId: byId || void 0, srv: now }, R.hold ? { waiting: R.hold.waiting.slice() } : {});
          const d = takeDelta();
          if (d) {
            m.room = d;
            lastRoom = now;
          }
          return m;
        };
        const emit = (to, m) => {
          const mem = to && R.members.get(to);
          out(to, mem && mem.n ? { ...m, n: mem.n } : m);
        };
        const sendRoom = (now) => {
          const d = takeDelta();
          if (d) {
            lastRoom = now || 0;
            emit(null, d);
          }
        };
        function startLead(kind) {
          const w = [...R.members.values()].filter((m) => m.watching || m.inPlayer);
          if (!w.length) return 0;
          const lag = (m) => {
            const n = kind === "rate" ? m.rateLag : kind === "stop" ? m.stopLag : m.startLag;
            return finite(n) ? n : 0;
          };
          const worst = Math.max(...w.map((m) => (m.id === self ? 0 : finite(m.delay) ? m.delay : T.defaultDelay) + lag(m)));
          return Math.min(kind === "rate" ? T.maxRateLead : T.maxLead, Math.ceil(worst + T.startMargin));
        }
        const clk = /* @__PURE__ */ new Map();
        function clockCheck2(pub, c, now) {
          if (pub === self || !finite(c)) return;
          const a = clk.get(pub) || [];
          a.push([c, now]);
          if (a.length > 8) a.shift();
          clk.set(pub, a);
        }
        function dropout(pub, name, heard, now, dur) {
          const covered = R.pauseWhen === "anyone" || R.pauseWhen === "host" && pub === R.host;
          if (!covered || R.state.paused && !R.state.brief || !R.media.key) return;
          if (R.state.brief) {
            R.hold = null;
            const { hold, brief, ...st } = R.state;
            R.state = st;
          }
          const at = (R.changedAt || 0) <= heard ? Math.min(heard, now) : now;
          if (dur > 0 && expected(R.state, at) >= dur - 10) return;
          R.state = { ...settled(R.state), pos: clampPos(expected(R.state, at)), paused: true, at: now, seq: R.state.seq + 1 };
          emit(null, stateMsg("away", name, now, pub));
        }
        const watchingNow = (m) => !!(m.inPlayer && m.key && m.key === R.media.key);
        function track(pub, m, now, readyNow) {
          const w = watchingNow(m), dropped = m.watching && !w, arrived = !m.watching && w;
          m.watching = w;
          if (dropped) dropout(pub, m.name, now, now, m.dur);
          if (arrived && !readyNow && !R.state.paused) m.driftSeq = -1;
          if (arrived && !readyNow) holdForNewcomer(pub, m.name, now);
          if (R.hold && !R.hold.catchup && (covers(pub) || R.hold.presser || R.members.size <= 1) && (m.picking || w) && !m.cant && m.readySeq !== R.state.seq && !R.hold.waiting.includes(pub)) {
            R.hold.waiting.push(pub);
            dirty = true;
          }
          checkHold(now);
        }
        const covers = (pub) => R.wait === "everyone" || R.wait === "host" && pub === R.host;
        function beginHold(old, fresh, now, presser) {
          if (R.state.paused) return false;
          const full = R.wait === "everyone" || R.members.size <= 1;
          const pos = clampPos(expected(R.state, now));
          const sameSpot = !fresh && Math.abs(pos - expected(old, now)) < 1;
          const loadedHere = (m) => m.readySeq === old.seq || m.driftSeq >= R.movedSeq && finite(m.drift) && Math.abs(m.drift) < 1 && !m.buf;
          let waiting = [...R.members.values()].filter((m) => (m.picking || (fresh ? m.inPlayer || m.follow : m.watching)) && !m.cant && !(sameSpot && loadedHere(m)) && !(fresh && m.id === presser)).sort((a, b) => a.order - b.order).map((m) => m.id);
          const hostOnly = !full && R.wait === "host" && waiting.includes(R.host);
          if (hostOnly) waiting = [R.host];
          const brief = !full && !hostOnly;
          if (!waiting.length || brief && !waiting.includes(presser)) return false;
          R.state = { ...settled(R.state), pos, at: now, paused: true, hold: true, ...brief ? { brief: true } : {} };
          R.hold = { waiting, since: now, catchup: false, presser: brief ? presser : null };
          dirty = true;
          return true;
        }
        function release(now, at) {
          if (!R.hold) return;
          R.hold = null;
          const { hold, catchup: catchup2, brief, ...st } = settled(R.state);
          R.state = { ...st, paused: false, at: at || now + startLead(), seq: st.seq + 1 };
          dirty = true;
          emit(null, stateMsg("resume", "", now));
        }
        function checkHold(now) {
          if (!R.hold) return;
          const before = R.hold.waiting.length;
          R.hold.waiting = R.hold.waiting.filter((id) => {
            const m = R.members.get(id);
            return !!(m && (m.inPlayer || m.picking || m.follow) && !m.cant && m.readySeq !== R.state.seq);
          });
          if (R.hold.waiting.length !== before) dirty = true;
          const picking = R.hold.waiting.some((id) => {
            const m = R.members.get(id);
            return !!(m && m.picking);
          });
          const limit = R.hold.catchup ? Infinity : picking ? T.holdPickMax : T.holdMax;
          if (!R.hold.waiting.length || now - R.hold.since > limit) release(now);
          else if (R.hold.presser && !R.hold.waiting.includes(R.hold.presser)) release(now, now + Math.max(startLead(), T.skipHold));
        }
        function checkDiff(pub, name, at, now) {
          const mem = R.members.get(pub);
          if (!R.maxDiff || !mem || !mem.watching || !finite(mem.drift) || R.members.size <= 1) return;
          const i2 = R.excused.indexOf(pub);
          if (i2 >= 0) {
            if (mem.drift >= -R.maxDiff) R.excused.splice(i2, 1);
            return;
          }
          if (mem.drift >= -R.maxDiff || R.hold || R.state.paused || at - R.state.at < 1500) return;
          const waiting = [...R.members.values()].filter((m) => m.watching && finite(m.drift) && m.drift < -R.maxDiff && !R.excused.includes(m.id)).sort((a, b) => a.order - b.order).map((m) => m.id);
          const t = now + startLead("stop");
          R.state = { ...settled(R.state), pos: clampPos(expected(R.state, t)), at: t, paused: true, hold: true, catchup: true, seq: R.state.seq + 1 };
          R.hold = { waiting, since: now, catchup: true };
          dirty = true;
          emit(null, stateMsg("catchup", name, now, pub));
        }
        function holdForNewcomer(pub, name, now) {
          if (!covers(pub) || R.state.paused || R.hold) return;
          const old = R.state;
          R.state = { ...old, seq: old.seq + 1 };
          if (beginHold(old, false, now)) {
            const t = now + startLead("stop");
            R.state = { ...R.state, at: t, pos: clampPos(expected(old, t)) };
            emit(null, stateMsg("wait", name, now, pub));
          } else R.state = old;
        }
        const joins = { left: 10, at: 0 };
        const scolds = /* @__PURE__ */ new Map();
        function scold(pub, now) {
          if (!R.guard) return true;
          let b = scolds.get(pub);
          if (!b) {
            if (scolds.size >= 256) {
              for (const [k, v] of scolds) if (now - v.at > 5e3) scolds.delete(k);
            }
            b = { left: 5, at: now };
            scolds.set(pub, b);
          }
          return allow(b, 5, 1e3, now);
        }
        function deny(pub, mem, msg, ref, revert, now) {
          if (!scold(pub, now)) {
            mem.owed = { msg, ref, revert: revert || !!(mem.owed && mem.owed.revert) };
            return;
          }
          mem.owed = null;
          emit(pub, { t: "denied", msg, ref });
          if (revert) {
            sendRoom(now);
            emit(pub, stateMsg("revert", "", now));
          }
        }
        function handle(pub, m, now) {
          if (!m || typeof m.t !== "string") return;
          let mem = R.members.get(pub);
          if (mem && R.guard && pub !== self && m.t !== "hello" && m.t !== "bye") {
            if (!mem.rate) mem.rate = { left: 3 * T.memberRate, at: now };
            if (!allow(mem.rate, 3 * T.memberRate, 1e3 / T.memberRate, now)) return;
          }
          if (m.t === "hello") {
            if (m.v !== PROTO_V) {
              if (scold(pub, now)) emit(pub, { t: "error", code: "version", msg: "This room's host runs a different StremioSync release: update the plugin (both of you need the same release)" });
              return;
            }
            if (!mem && R.members.size >= Math.min(R.size, MAX_MEMBERS)) {
              if (scold(pub, now)) emit(pub, { t: "error", code: "full", msg: "This room is full" });
              return;
            }
            if (!mem && R.guard && pub !== self && !allow(joins, 10, 1e4, now)) {
              if (scold(pub, now)) emit(pub, { t: "error", code: "busy", msg: "Many people joined this room just now: try again in a minute" });
              return;
            }
            mem = {
              id: pub,
              name: cleanName(m.name),
              n: typeof m.n === "string" ? m.n.slice(0, 32) : "",
              order: mem ? mem.order : ++order,
              lastPress: mem ? mem.lastPress : "",
              lastSeen: now,
              key: mem ? mem.key : "",
              inPlayer: mem ? mem.inPlayer : false,
              paused: false,
              buf: false,
              readySeq: -1,
              driftSeq: -1,
              avatar: Number.isInteger(m.avatar) && m.avatar >= 0 && m.avatar <= 11 || m.avatar === "default" || m.avatar === "anonymous" ? m.avatar : void 0
            };
            R.members.set(pub, mem);
            emit(pub, { t: "welcome", you: pub, room: code, v: PROTO_V, srv: now });
            dirty = true;
            sendRoom(now);
            emit(pub, Object.assign(stateMsg("sync", "", now), { room: fullView() }, mem.lastPress ? { ref: mem.lastPress } : {}));
            return;
          }
          if (!mem) {
            if (m.t !== "bye" && scold(pub, now)) emit(pub, { t: "rejoin" });
            return;
          }
          mem.lastSeen = now;
          let at = finite(m.at) ? Math.floor(m.at) : 0;
          if (at <= 0 || at > now || now - at > 1e4) at = now;
          const isHost2 = pub === R.host;
          const press = m.t === "play" || m.t === "pause" || m.t === "seek" || m.t === "rate";
          if (press) {
            if (typeof m.ref !== "string" || !m.ref || m.ref.length > 16) return;
            mem.lastPress = m.ref;
          }
          const pressed = (action) => emit(null, Object.assign(stateMsg(action, mem.name, now, pub), { ref: m.ref }));
          switch (m.t) {
            case "ping":
              clockCheck2(pub, m.c, now);
              break;
            case "play":
            case "pause":
            case "seek":
              if (!isHost2 && R.mode !== "shared") {
                deny(pub, mem, "Only the host controls playback", m.ref, true, now);
                return;
              }
              {
                const old = R.state, prev = R.hold, held = !!prev;
                if (m.t === "play" && old.paused && old.at > now && !held) {
                  R.state = { ...settled(old), pos: clampPos(expected(old, now)), paused: false, at: now, seq: old.seq + 1 };
                  pressed(m.t);
                  break;
                }
                if (m.t === "pause" && !old.paused && old.at > now && !(old.prev > 0) && !held) {
                  R.state = { ...settled(old), pos: old.pos, paused: true, at: now, seq: old.seq + 1 };
                  pressed(m.t);
                  break;
                }
                R.hold = null;
                R.excused = prev && prev.catchup && m.t === "play" ? prev.waiting.slice() : [];
                const { hold, catchup: catchup2, brief, ...st } = settled(old);
                R.state = { ...st, paused: m.t === "play" ? false : m.t === "pause" ? true : old.paused && !held };
                if (validRate(m.rate)) R.state.rate = m.rate;
                R.state.pos = clampPos(m.pos);
                R.state.at = m.t === "play" ? now + startLead() : at;
                R.state.seq++;
                if (m.t === "pause" && !old.paused && !held) {
                  const t = now + startLead("stop");
                  R.state.pos = clampPos(R.state.pos + expected(old, t) - expected(old, R.state.at));
                  R.state.at = t;
                }
                if (held || prev) dirty = true;
                if (Math.abs(R.state.pos - expected(old, now)) >= 1) R.movedSeq = R.state.seq;
                if (m.t === "play") {
                  mem.drift = 0;
                  mem.driftSeq = R.state.seq;
                }
                if (!(m.t === "play" && held)) beginHold(old, false, now, pub);
                pressed(m.t);
                break;
              }
            case "rate":
              if (!isHost2 && R.mode !== "shared") {
                deny(pub, mem, "Only the host sets the speed", m.ref, true, now);
                return;
              }
              if (!validRate(m.rate)) {
                deny(pub, mem, "That speed isn't possible", m.ref, false, now);
                break;
              }
              {
                const old = R.state;
                if (!old.paused && !(now < old.at && !finite(old.prev))) {
                  const t = now + startLead("rate");
                  R.state = settled(old);
                  R.state.pos = clampPos(expected(old, t));
                  R.state.at = t;
                  if (t > now) R.state.prev = t <= old.at && finite(old.prev) ? old.prev : old.rate;
                }
                R.state = { ...R.state, rate: m.rate, seq: R.state.seq + 1 };
                pressed("rate");
                break;
              }
            case "go":
              if ((isHost2 || R.mode === "shared") && R.hold) {
                if (R.hold.catchup) R.excused = R.hold.waiting.slice();
                release(now);
              }
              break;
            case "maxDiff":
              if (isHost2 && finite(m.maxDiff)) {
                R.maxDiff = cleanDiff(m.maxDiff);
                if (!R.maxDiff) {
                  R.excused = [];
                  if (R.hold && R.hold.catchup) release(now);
                }
                sendRoom(now);
              }
              break;
            case "catchupAt":
              if (isHost2 && finite(m.catchupAt) && m.catchupAt > 0) {
                R.catchupAt = cleanCatchup(m.catchupAt);
                sendRoom(now);
              }
              break;
            case "aheadAt":
              if (isHost2 && finite(m.aheadAt) && m.aheadAt > 0) {
                R.aheadAt = cleanAhead(m.aheadAt);
                sendRoom(now);
              }
              break;
            case "wait":
              if (isHost2 && /^(everyone|host|off)$/.test(m.wait)) {
                R.wait = m.wait;
                if (R.hold && !R.hold.catchup && !R.hold.presser && m.wait !== "everyone") release(now);
                sendRoom(now);
              }
              break;
            case "rememberHost":
              if (isHost2 && typeof m.rememberHost === "boolean") {
                R.rememberHost = m.rememberHost;
                sendRoom(now);
              }
              break;
            case "size":
              if (isHost2 && cleanSize(m.size)) {
                R.size = m.size;
                sendRoom(now);
              }
              break;
            case "guard":
              if (isHost2 && typeof m.guard === "boolean") {
                R.guard = m.guard;
                sendRoom(now);
              }
              break;
            case "media":
              mem.key = clampStr(m.key, 512);
              mem.inPlayer = !!m.key;
              if (isHost2 && mem.key && mem.key !== R.media.key) {
                const old = R.state;
                R.hold = null;
                R.excused = [];
                R.media = { key: mem.key, title: clampStr(m.title, 200), src: cleanSrc(m.src) };
                R.state = { paused: !!m.paused, pos: clampPos(m.pos), at, rate: 1, seq: R.state.seq + 1 };
                R.movedSeq = R.state.seq;
                for (const x of R.members.values()) {
                  x.watching = watchingNow(x);
                  x.dur = 0;
                }
                beginHold(old, true, now, pub);
                dirty = true;
                emit(null, stateMsg("media", mem.name, now, pub));
                return;
              }
              if (isHost2 && mem.key === R.media.key) {
                if (m.title) R.media.title = clampStr(m.title, 200);
                const src = cleanSrc(m.src);
                if (src.length && src.join() !== R.media.src.join()) R.media.src = src;
              }
              track(pub, mem, now);
              dirty = true;
              break;
            case "status":
              clockCheck2(pub, m.c, now);
              if (![m.d, m.sl, m.pl, m.hl].every(finite) || m.cant !== void 0 && m.cant !== "open" && m.cant !== "play") break;
              const lag = (n) => n >= 0 && n <= 2e3 ? n : void 0;
              mem.delay = lag(m.d) ?? mem.delay;
              mem.rateLag = lag(m.sl) ?? mem.rateLag;
              mem.startLag = lag(m.pl) ?? mem.startLag;
              mem.stopLag = lag(m.hl) ?? mem.stopLag;
              mem.key = clampStr(m.key, 512);
              mem.inPlayer = !!m.inPlayer;
              mem.picking = !!m.pick && !m.inPlayer;
              mem.cant = m.cant || null;
              mem.follow = !!m.follow;
              mem.paused = !!m.paused;
              mem.buf = !!m.buf;
              const finished = mem.dur > 0 && expected(R.state, at) >= mem.dur - 10;
              mem.drift = m.inPlayer && mem.key && mem.key === R.media.key && finite(m.pos) && !finished ? clampPos(m.pos) - expected(R.state, at) : void 0;
              mem.driftSeq = R.state.seq;
              if (watchingNow(mem) && finite(m.dur) && m.dur > 0) mem.dur = clampPos(m.dur);
              mem.readySeq = watchingNow(mem) && Number.isInteger(m.rdy) ? m.rdy : -1;
              track(pub, mem, now, mem.readySeq === R.state.seq);
              checkDiff(pub, mem.name, at, now);
              dirty = true;
              break;
            case "mode":
              if (isHost2 && (m.mode === "shared" || m.mode === "host")) {
                R.mode = m.mode;
                sendRoom(now);
              }
              break;
            case "pauseWhen":
              if (isHost2 && /^(off|host|anyone)$/.test(m.pauseWhen)) {
                R.pauseWhen = m.pauseWhen;
                sendRoom(now);
              }
              break;
            case "promote":
              if (isHost2 && m.id !== R.host && R.members.has(m.id) && canHandOff()) {
                R.host = m.id;
                sendRoom(now);
                emit(m.id, { t: "handoff" });
                return "handoff";
              }
              break;
            case "resync":
              sendRoom(now);
              emit(pub, Object.assign(stateMsg("sync", "", now), { room: fullView() }, mem.lastPress ? { ref: mem.lastPress } : {}));
              break;
            case "profile":
              mem.avatar = Number.isInteger(m.avatar) && m.avatar >= 0 && m.avatar <= 11 || m.avatar === "default" || m.avatar === "anonymous" ? m.avatar : void 0;
              if (typeof m.name === "string" && m.name.trim()) mem.name = cleanName(m.name);
              dirty = true;
              break;
            case "bye":
              if (pub !== self) {
                R.members.delete(pub);
                clk.delete(pub);
                R.excused = R.excused.filter((e) => e !== pub);
                dirty = true;
                if (mem.watching) dropout(pub, mem.name, now, now, mem.dur);
                checkHold(now);
                sendRoom(now);
              }
              break;
          }
        }
        function tick2(now) {
          for (const [pub, m] of R.members) {
            if (pub === self) continue;
            if (m.watching && now - m.lastSeen > T.away) {
              m.watching = false;
              dropout(pub, m.name, m.lastSeen, now, m.dur);
            }
            if (now - m.lastSeen > T.memberSilent) {
              R.members.delete(pub);
              clk.delete(pub);
              dirty = true;
              continue;
            }
            if (m.owed) deny(pub, m, m.owed.msg, m.owed.ref, m.owed.revert, now);
          }
          checkHold(now);
          if (now - lastBeat >= T.beat) {
            lastBeat = now;
            const d = dirty ? takeDelta() : null;
            if (d) lastRoom = now;
            const b = Object.assign({ t: "beat", seq: R.state.seq, rv }, d ? { room: d } : {});
            if (clk.size) {
              b.clk = Object.fromEntries(clk);
              clk.clear();
            }
            b.s = now;
            emit(null, b);
          }
        }
        const line = () => [...R.members.values()].filter((m) => m.id !== self).sort((a, b) => a.order - b.order).map((m) => m.id);
        function unheard(spot, drop, now) {
          if (!R.media.key) return;
          R.hold = null;
          if (drop) {
            R.media = { key: "", title: "", src: [] };
            R.state = { paused: true, pos: 0, at: now, rate: R.state.rate, seq: R.state.seq + 1 };
            R.movedSeq = R.state.seq;
            emit(null, stateMsg("end", "", now));
            return;
          }
          if (R.state.paused && !R.state.hold) return;
          const { hold, brief, catchup: catchup2, ...st } = settled(R.state);
          R.state = { ...st, pos: clampPos(expected(R.state, spot)), paused: true, at: now, seq: R.state.seq + 1 };
          const me = R.members.get(self);
          emit(null, stateMsg("away", me ? me.name : "", now, self));
        }
        return { handle, tick: tick2, line, unheard, snapshot: (heardBeat) => ({
          mode: R.mode,
          pauseWhen: R.pauseWhen,
          wait: R.wait,
          maxDiff: R.maxDiff,
          catchupAt: R.catchupAt,
          aheadAt: R.aheadAt,
          rememberHost: R.rememberHost,
          size: R.size,
          guard: R.guard,
          media: { ...R.media },
          rs: { ...R.state },
          // where the room stops if this host goes quiet now: members pause at the last beat they heard plus their patience
          awayPos: clampPos(expected(R.state, (heardBeat || lastBeat || Clock.mono()) + T.hostSilent))
        }), remembers: () => R.rememberHost };
      }
      function open(sess, h, opts) {
        let closed = false, pl = null, keys = null, hub = null, hubPub = null, epoch = 0, lastHubAt = 0;
        let welcomed = false, hello = null, lastHello = 0, lastSeq = -1, up = false, joinStart = 0, upAt = 0;
        const started = Clock.mono(), seen = /* @__PURE__ */ new Map(), firstBy = {};
        let staleHost = null;
        let aheadBy = 0;
        let lastOtherAt = 0, lastBeatS = null, away = false;
        let outAt = 0, outBeatS = null, unheardStep = 0;
        const sentIds = /* @__PURE__ */ new Map();
        let named = null;
        let line = null, token = null, resumeLine = null, issued = null, issuedAt = 0, tokenSet = 0, askedAt = 0;
        const lastCreated = /* @__PURE__ */ new Map(), heardAt = /* @__PURE__ */ new Map(), marks = /* @__PURE__ */ new Map();
        const relays = (sess.relays && sess.relays.filter(validRelay).length ? sess.relays.filter(validRelay) : DEFAULT_RELAYS).slice(0, 6);
        const later = (fn) => Promise.resolve().then(fn);
        const ROUTINE = /^(beat|status|ping)$/;
        const replaces = (payload) => {
          const t = payload.m.t;
          if (payload.k === "c") return "c:" + (/^(play|pause|seek|rate|go)$/.test(t) ? "control" : t);
          if (t === "room" && payload.m.delta) return null;
          return "h:" + (payload.to || "") + ":" + t;
        };
        const kinds = [];
        async function publish(payload) {
          if (!pl) return;
          const now = Date.now();
          kinds.push([now, payload.m && payload.m.t || "?"]);
          while (kinds.length && now - kinds[0][0] > 6e4) kinds.shift();
          const wide = !(payload.m && ROUTINE.test(payload.m.t));
          try {
            const ev = await makeEvent(keys.kp, keys.topic, await seal(keys.key, payload));
            if (hub && payload.k === "h") {
              sentIds.set(ev.id, payload.m.t === "beat" ? payload.m.s : null);
              if (sentIds.size > 200) sentIds.delete(sentIds.keys().next().value);
            }
            pl.publish(ev, wide, wide ? replaces(payload) : null);
          } catch (e) {
            log.error("couldn't send a room message:", e);
          }
        }
        function hubOut(to, m) {
          if (m.t === "handoff") m = { ...m, l: signLink(keys.kp, { r: keys.topic, n: epoch + 1, k: to, t: "to" }).c };
          if (to === null || to === keys.kp.pub) later(() => deliver(m));
          const whole = m.t === "welcome" || m.t === "error" ? { c: lineOut(line) } : {};
          if (to !== keys.kp.pub) publish(Object.assign({ k: "h", e: epoch, l: line.links[epoch - 1].c, to: to || void 0, m }, whole));
        }
        function toHub(m) {
          if (!hub) {
            publish({ k: "c", m });
            return;
          }
          later(() => {
            if (hub && hub.handle(keys.kp.pub, m, Clock.mono()) === "handoff") stepDown(Clock.mono());
          });
        }
        const myHellos = /* @__PURE__ */ new Map();
        function sayHello() {
          if (!hello) return;
          hello.n = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("");
          lastHello = Clock.mono();
          myHellos.set(hello.n, lastHello);
          if (myHellos.size > 5) myHellos.delete(myHellos.keys().next().value);
          toHub(hello);
        }
        function deliver(m) {
          if (closed || !m) return;
          if (m.t === "beat") {
            if (!welcomed) return;
            if (typeof m.s === "number") lastBeatS = m.s;
            if (m.seq > lastSeq) toHub({ t: "resync" });
            h.message(m);
            return;
          }
          if (m.t === "rejoin") {
            welcomed = false;
            sayHello();
            return;
          }
          if (m.t === "handoff") {
            const l = readLink(hubPub, m.l, keys.topic);
            if (l && l.t === "to" && l.n === epoch + 1 && l.k === keys.kp.pub) becomeHost({ f: line.f, links: [...line.links, l] }, null, true);
            return;
          }
          if (m.t === "welcome") {
            if (welcomed || !myHellos.has(m.n)) return;
            helloAt = myHellos.get(m.n);
            welcomed = true;
          } else if (!welcomed && m.t !== "error") return;
          if (m.t === "line") {
            takeToken(m);
            return;
          }
          if (m.t === "state" && m.state) {
            if (m.state.seq < lastSeq && !/^(sync|revert|media)$/.test(m.action)) return;
            lastSeq = Math.max(lastSeq, m.state.seq);
          }
          h.message(m);
        }
        const setLine = (ln) => {
          line = ln;
          epoch = ln.links.length;
          token = null;
        };
        function becomeHost(ln, snap, greet) {
          hub = makeHub(keys.code, keys.kp.pub, snap || h.snapshot() || {}, hubOut, () => epoch < MAX_LINE);
          setLine(ln);
          hubPub = keys.kp.pub;
          lastHubAt = Clock.mono();
          welcomed = false;
          issued = null;
          outAt = Clock.mono();
          outBeatS = null;
          unheardStep = 0;
          sentIds.clear();
          h.resetClock(true);
          log.info("hosting the room on Nostr (host " + epoch + " of its line)");
          if (greet) sayHello();
        }
        function stepDown(at) {
          hub = null;
          hubPub = keys.kp.pub;
          lastHubAt = at;
          welcomed = false;
        }
        function take(ln, greet) {
          if (hubPub && hubPub !== headOf(ln)) marks.set(hubPub, lastCreated.get(hubPub) || 0);
          if (hub) log.info("another member is hosting the room now");
          hub = null;
          setLine(ln);
          hubPub = headOf(ln);
          welcomed = false;
          h.resetClock();
          if (greet) sayHello();
        }
        function takeToken(m) {
          token = null;
          if (!Array.isArray(m.links) || m.links.length > MAX_MEMBERS) return;
          for (const c of m.links) {
            let f;
            try {
              f = JSON.parse(c[1]);
            } catch (e) {
              continue;
            }
            if (!f || f.k !== keys.kp.pub) continue;
            const l = readLink(hubPub, c, keys.topic);
            if (l && l.t === "line" && l.n === epoch + 1) token = l;
            return;
          }
        }
        const quiet = (pub) => pub === keys.kp.pub ? !hub && Clock.mono() - lastHubAt >= T.hostSilent : !(Clock.mono() - (heardAt.get(pub) || -Infinity) < T.hostSilent);
        const lineOk = (l) => !h.remembersHost() && quiet(l.by);
        function better(d, alive) {
          if (!line) return true;
          const c = line.links, n = d.links;
          let p = 0;
          while (p < c.length && p < n.length && c[p].c[2] === n[p].c[2]) p++;
          if (p === c.length && n.length > c.length) return n[p].t === "to" || lineOk(n[p]);
          if (p === n.length && n.length < c.length) return c[p].t === "line" && alive;
          if (p === c.length || p === n.length) return false;
          const a = c[p], b = n[p];
          if (a.t !== b.t) return b.t === "to";
          if (a.t === "to") return false;
          return (b.set > a.set || b.set === a.set && b.rank < a.rank) && lineOk(b);
        }
        async function claimed(pub, e, p) {
          if (p.c) {
            const ln = await readLine(p.c, keys.code, keys.topic);
            return ln && ln.links.length === e && headOf(ln) === pub ? ln : null;
          }
          if (!line) return null;
          if (e === epoch + 1 || e === epoch) {
            const l = readLink(e === 1 ? line.f : line.links[e - 2].k, p.l, keys.topic);
            return l && l.n === e && l.k === pub ? { f: line.f, links: [...line.links.slice(0, e - 1), l] } : null;
          }
          if (e < epoch && line.links[e - 1].k === pub) return { f: line.f, links: line.links.slice(0, e) };
          return null;
        }
        function askLine() {
          const now = Clock.mono();
          if (!hello || now - askedAt < T.join) return;
          askedAt = now;
          sayHello();
        }
        const strangers = { left: T.strangerRate, at: 0 }, toUs = { left: T.strangerRate, at: 0 }, rates = /* @__PURE__ */ new Map();
        const hostKey = (pub) => pub === hubPub || marks.has(pub) || !!(line && (line.f === pub || line.links.some((l) => l.k === pub)));
        async function onEvent(ev, via) {
          if (closed || !keys || !ev || ev.pubkey === keys.kp.pub || seen.has(ev.id)) return;
          if (ev.kind !== KIND) return;
          let p;
          try {
            p = unseal(keys.key, ev.content);
          } catch (e2) {
            return;
          }
          if (!p || typeof p !== "object" || !p.m) return;
          const pub = ev.pubkey, now = Clock.mono(), free = hostKey(pub) || h.guarded && !h.guarded();
          let rate = null;
          if (!free && h.members().includes(pub)) {
            rate = rates.get(pub) || { left: 3 * T.memberRate, at: now };
            rates.set(pub, rate);
            if (!refill(rate, 3 * T.memberRate, 1e3 / T.memberRate, now)) return;
          } else if (!free && !allow(p.to === keys.kp.pub ? toUs : strangers, T.strangerRate, 1e3 / T.strangerRate, now)) return;
          if (!verifyEvent(ev)) return;
          if (rate) rate.left--;
          seen.set(ev.id, ev.created_at);
          firstBy[via] = (firstBy[via] || 0) + 1;
          const age = Math.floor(Date.now() / 1e3) - ev.created_at;
          if (!(age <= T.maxAge)) {
            if (p.k === "h" && !hub && (hubPub === null || ev.pubkey === hubPub)) {
              lastHubAt = Clock.mono();
              staleHost = { since: staleHost ? staleHost.since : lastHubAt, age };
            }
            return;
          }
          if (p.k === "c") {
            if (ev.pubkey !== hubPub) lastOtherAt = Clock.mono();
            if (hub && hub.handle(ev.pubkey, p.m, Clock.mono()) === "handoff") stepDown(Clock.mono());
            return;
          }
          if (p.k !== "h" || p.to && p.to !== keys.kp.pub) return;
          if (p.to && p.m.n !== void 0 && !myHellos.has(p.m.n)) return;
          const e = p.e;
          if (!Number.isSafeInteger(e) || e < 1 || e > MAX_LINE) return;
          const fresh = marks.has(ev.pubkey) && ev.created_at >= marks.get(ev.pubkey) + T.hostSilent / 1e3;
          if (ev.created_at >= (lastCreated.get(ev.pubkey) || 0)) {
            lastCreated.set(ev.pubkey, ev.created_at);
            heardAt.set(ev.pubkey, Clock.mono());
          }
          if (!(line && ev.pubkey === hubPub && e === epoch)) {
            const ln = await claimed(ev.pubkey, e, p);
            if (closed) return;
            if (!ln) {
              if (!line && -age > T.maxAge - 10) aheadBy = -age;
              if (!hub && (!line || quiet(hubPub))) askLine();
              return;
            }
            if (!better(ln, fresh || p.to === keys.kp.pub)) {
              if (e < epoch && !marks.has(ev.pubkey) && !hub) askLine();
              return;
            }
            take(ln, p.m.t !== "welcome");
          }
          staleHost = null;
          if (-age > T.maxAge - 10) {
            fatal(clockOff(-age, "behind"));
            return;
          }
          lastHubAt = Clock.mono();
          if (away) {
            away = false;
            log.info("the host is back");
            h.hostBack();
            if (welcomed) toHub({ t: "resync" });
          }
          deliver(p.m);
        }
        function tick2() {
          if (closed || !keys) return;
          const now = Clock.mono();
          const oldest = Math.floor(Date.now() / 1e3) - T.maxAge - 1;
          for (const [id, c] of seen) if (c < oldest) seen.delete(id);
          if (rates.size > MAX_MEMBERS) {
            const in_ = new Set(h.members());
            for (const k of rates.keys()) if (!in_.has(k)) rates.delete(k);
          }
          if (hub) {
            const next = hub.line();
            if (now - outAt > T.hostSilent && next.length && !hub.remembers()) {
              log.info("nobody has heard us for a while: whoever is next in line takes over");
              stepDown(outAt);
              return;
            }
            if (now - outAt > T.hostSilent && hub.remembers() && (unheardStep || next.length)) {
              const spot = (outBeatS === null ? outAt : outBeatS) + T.hostSilent, drop = now - spot > T.hostGone;
              if (unheardStep < (drop ? 2 : 1)) {
                unheardStep = drop ? 2 : 1;
                log.info(drop ? "unheard for 5 minutes: the room drops its title, as its members did" : "the room's members can't hear us: the room stops where they did");
                hub.unheard(spot, drop, now);
              }
            }
            hub.tick(now);
            const ids = hub.remembers() || epoch >= MAX_LINE ? [] : next, key = ids.join();
            if (key !== issued || ids.length && now - issuedAt > T.lineEvery) {
              issued = key;
              issuedAt = now;
              tokenSet = Math.max(tokenSet + 1, Math.floor(Date.now() / 1e3));
              hubOut(null, { t: "line", links: ids.map((k, rank) => signLink(keys.kp, { r: keys.topic, n: epoch + 1, k, t: "line", set: tokenSet, rank }).c) });
            }
            return;
          }
          if (!up) {
            if (!joinStart && now - started > T.relays && !pl.upCount()) fatal("Couldn't reach any public Nostr relay. Check your internet connection, or use your own server.");
            return;
          }
          if (staleHost && now - staleHost.since > 2 * T.hostSilent) {
            fatal(clockOff(staleHost.age, "ahead of"));
            return;
          }
          if (!welcomed && hello && now - lastHello >= T.hello) sayHello();
          if (hubPub === keys.kp.pub) {
            if (now - lastHubAt > T.hostSilent + (h.members().length + 1) * T.electStep && !pl.limited(T.hostSilent)) becomeHost(line, null, true);
            return;
          }
          const othersHeard = now - lastOtherAt < T.hostSilent;
          const sinceUp = now - Math.max(lastHubAt, upAt);
          if (hubPub === null || !welcomed && sinceUp > T.join) {
            if (resumeLine && now - joinStart > T.resume) {
              becomeHost(resumeLine, sess.snap, true);
              return;
            }
            if (!welcomed && othersHeard && now - joinStart > T.resume) {
              if (!away) {
                away = true;
                log.info("the room's members are there, its host isn't");
              }
              h.hostAway({ joining: true, online: true });
              return;
            }
            if (!welcomed && !staleHost && aheadBy && now - Math.max(joinStart, upAt) > T.join) {
              fatal(clockOff(aheadBy, "behind"));
              return;
            }
            if (!welcomed && !staleHost && now - Math.max(joinStart, upAt) > T.join) fatal("Couldn't find " + (settings.hideCode ? "that room" : "room " + showCode(keys.code)) + ". Check the code, and that whoever created the room still has Stremio open.");
            return;
          }
          if (now - lastHubAt > T.hostSilent && h.remembersHost()) {
            if (!away) {
              away = true;
              log.info("the host went quiet: the room waits for them");
            }
            h.hostAway({ lastBeat: lastBeatS, online: othersHeard || pl.acceptedWithin(T.hostSilent) });
            return;
          }
          if (token && token.by === hubPub && token.n === epoch + 1 && now - lastHubAt > T.hostSilent + token.rank * T.electStep && !pl.limited(T.hostSilent))
            becomeHost({ f: line.f, links: [...line.links, token] }, null, true);
        }
        function fatal(msg) {
          close();
          h.fatal(msg);
        }
        const clockOff = (s, way) => "Your clock is " + Math.max(1, Math.round(s / 60)) + " minutes " + way + " the host's. Set it to update automatically, then join again.";
        function close(immediate) {
          if (closed) return;
          closed = true;
          clearInterval(timer);
          if (keys) {
            if (hub) {
              const s = hub.line()[0];
              if (s && !hub.remembers()) hub.handle(keys.kp.pub, { t: "promote", id: s }, Clock.mono());
            } else publish({ k: "c", m: { t: "bye" } });
          }
          const p = pl;
          if (immediate) {
            if (p) p.close();
          } else {
            setTimeout(() => p && p.close(), 1500);
          }
        }
        const timer = setInterval(tick2, T.tick);
        (async () => {
          let founded = null, founder = null;
          if (!sess.code) founder = keyPair(generateSecretKey());
          keys = await roomKeys(sess.code || await codeOf(founder.pub), opts.seed);
          if (closed) return;
          if (founder) founded = { f: founder.pub, links: [signLink(founder, { r: keys.topic, n: 1, k: keys.kp.pub, t: "to" })] };
          if (sess.snap && sess.snap.line) {
            const ln = await readLine(sess.snap.line, keys.code, keys.topic);
            if (ln && headOf(ln) === keys.kp.pub) resumeLine = ln;
          }
          if (closed) return;
          const accepted = (id) => {
            if (!sentIds.has(id)) return;
            const s = sentIds.get(id);
            sentIds.delete(id);
            outAt = Clock.mono();
            if (s !== null) outBeatS = outBeatS === null ? s : Math.max(outBeatS, s);
            if (unheardStep) {
              unheardStep = 0;
              log.info("the room's members hear us again");
            }
          };
          pl = pool(relays, keys.topic, onEvent, (n) => {
            if (n > 0 && !up) {
              up = true;
              upAt = Clock.mono();
              if (!joinStart) joinStart = Clock.mono();
              if (founded && !hub && !hubPub) becomeHost(founded, { mode: sess.mode, pauseWhen: sess.pauseWhen, wait: sess.wait, maxDiff: sess.maxDiff, catchupAt: sess.catchupAt, aheadAt: sess.aheadAt, rememberHost: sess.rememberHost, size: sess.size, guard: sess.guard }, false);
              h.open();
            } else if (n === 0 && up) {
              up = false;
              welcomed = false;
              h.status("reconnecting");
            }
          }, accepted);
        })().catch((e) => fatal("Couldn't start a Nostr room: " + (e && e.message || e)));
        return {
          send(m) {
            if (closed || !keys) return;
            if (m.t === "hello") hello = m;
            if (m.t === "hello") sayHello();
            else toHub(m);
          },
          close,
          kick: () => {
            if (pl) pl.kick();
          },
          traffic: () => {
            const byKind = {};
            for (const [at, k] of kinds) if (Date.now() - at <= 6e4) byKind[k] = (byKind[k] || 0) + 1;
            return { sentLastMinute: byKind, relays: pl ? pl.traffic() : [], resends: pl ? pl.resends() : null };
          },
          hosting: () => !!hub,
          // the last beat a relay took: what the members last heard, at most
          snapshot: () => hub ? Object.assign({ line: lineOut(line) }, hub.snapshot(outBeatS)) : null,
          relays: () => relays.slice(),
          relayStatus: () => {
            const up2 = pl ? pl.up() : [];
            if (!named || !up2.includes(named)) named = up2.slice().sort((a, b) => (firstBy[b] || 0) - (firstBy[a] || 0))[0] || null;
            return { up: up2, primary: named, all: relays.slice() };
          }
        };
      }
      function applyRoomDelta(prev, d) {
        const r = Object.assign({}, prev);
        for (const k of Object.keys(d)) if (!/^(t|rv|delta|members|gone|order)$/.test(k)) r[k] = d[k];
        const byId = new Map((prev.members || []).map((m) => [m.id, m]));
        for (const m of d.members || []) byId.set(m.id, m);
        for (const id of d.gone || []) byId.delete(id);
        const ids = d.order || (prev.members || []).map((m) => m.id);
        r.members = ids.filter((id) => byId.has(id)).map((id) => byId.get(id));
        r.t = "room";
        r.rv = d.rv;
        return r;
      }
      return { DEFAULT_RELAYS, T, newCode, normCode, validCode, showCode, validRelay, open, applyRoomDelta, _test: { keyPair, makeEvent, hex, unhex, roomKeys, makeHub } };
    })();
    const clock = Clock.create();
    let clockSalt = 0;
    const newClockSalt = () => {
      clockSalt = 1e11 + Math.floor(Math.random() * 9e11);
    };
    newClockSalt();
    const clockCheck = () => Clock.mono() + clockSalt;
    let clockChecked = false;
    const clockTrusted = () => clockChecked || !!(nl && nl.hosting());
    let unconfirmed = null;
    function sendPress(m) {
      const ref = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, "0")).join("");
      send({ ...m, ref });
      unconfirmed = { type: m.t, pos: m.pos, rate: m.rate, ref, at: Clock.mono() };
    }
    const resetClock = () => {
      clock.reset();
      newClockSalt();
      clockChecked = false;
      if (unconfirmed) {
        if (Clock.mono() - unconfirmed.at < 1e4) unconfirmed.lost = true;
        else unconfirmed = null;
      }
    };
    function onPong(m) {
      const t3 = Clock.mono(), r = typeof m.r === "number" ? m.r : m.s, t0 = m.c - clockSalt;
      if (clock.add(t0, r, m.s, t3)) {
        S.rtt = Math.round(t3 - t0 - (m.s - r));
        clockChecked = true;
      }
    }
    async function slotId(sess) {
      if (sess.slot) return sess.slot;
      const enc = new TextEncoder(), seed = Uint8Array.from(settings.nostrSeed.match(/../g), (x) => parseInt(x, 16));
      const key = await crypto.subtle.importKey("raw", seed, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      const where = String(sess.url || "").trim().toLowerCase().replace(/\/+$/, "") + "|" + String(sess.code).toUpperCase().replace(/[^A-Z0-9]/g, "");
      const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode("stremiosync/server-slot/v1|" + where)));
      sess.slot = Array.from(mac.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
      return sess.slot;
    }
    let ws = null, nl = null, retryT = null, burstT = null, retries = 0, lastFromServer = 0, restartAt = 0;
    let sentProof = false, expectSig = null, expectRoomSig = null;
    const restarting = () => restartAt && Clock.mono() - restartAt < 6e4;
    const viaNostr = () => !!(S.session && S.session.nostr);
    function clockBurst() {
      clearInterval(burstT);
      let n = 0;
      const [count, gap] = viaNostr() ? [4, 500] : [8, 150];
      burstT = setInterval(() => {
        send({ t: "ping", c: clockCheck() });
        if (++n >= count) clearInterval(burstT);
      }, gap);
    }
    function scheduleReconnect() {
      const delay = restarting() ? 300 + Math.random() * 700 : retries === 0 ? Math.random() * 250 : Math.min(1e4, 1e3 * 2 ** (retries - 1)) * (0.8 + Math.random() * 0.4);
      retries++;
      clearTimeout(retryT);
      retryT = setTimeout(connect, delay);
    }
    function reconnectNow(why) {
      if (!ws || !S.session || S.session.nostr) return;
      note("reconnecting:", why);
      const w = ws;
      ws = null;
      w.onclose = null;
      w.onmessage = null;
      try {
        w.close();
      } catch (e) {
      }
      clearInterval(burstT);
      S.conn = "reconnecting";
      render();
      retries = 0;
      scheduleReconnect();
    }
    addInterval(() => {
      if (ws && ws.readyState === 1 && S.conn === "connected" && Clock.mono() - lastFromServer > 3e3) reconnectNow("nothing from the server for 3 s");
    }, 500);
    function onNetworkChange() {
      if (!alive) return;
      if (nl && nl.kick) nl.kick();
      if (ws) reconnectNow("the network changed");
    }
    onGlobal(window, "online", onNetworkChange);
    function closeLinks(immediate) {
      clearInterval(burstT);
      clearTimeout(retryT);
      if (ws) {
        const w = ws;
        ws = null;
        try {
          w.close();
        } catch (e) {
        }
      }
      if (nl) {
        const l = nl;
        nl = null;
        l.close(immediate);
      }
    }
    function startSession(sess) {
      leave(true);
      const kept = sess.nostr && sess.code && !sess.snap && settings.hosted && settings.hosted[sess.code];
      if (kept) {
        sess.snap = kept;
        note("you hosted this room: back as its host unless someone runs it");
      }
      S.session = sess;
      S.sessionAt = Date.now();
      followOnWelcome = true;
      S.conn = "connecting";
      S.connMsg = "";
      retries = 0;
      if (typeof syncWatchPollTimer === "function") syncWatchPollTimer();
      connect();
      render();
      setTimeout(render, BUSY_AFTER + 20);
    }
    function connect() {
      clearTimeout(retryT);
      const sess = S.session;
      if (!sess) return;
      if (sess.nostr) {
        if (nl) return;
        resetClock();
        nl = Nostr.open(sess, {
          open: () => {
            if (!nl) return;
            helloAt = Clock.mono();
            nl.send(Object.assign({ t: "hello", v: PROTO, name: settings.name, avatar: myAvatar(), room: sess.code || "", create: !sess.code, mode: sess.mode }, newRoomRules()));
            clockBurst();
          },
          message: (m) => {
            if (S.session === sess) onMsg(m);
          },
          status: (c) => {
            if (S.session === sess) {
              S.conn = c;
              render();
            }
          },
          fatal: (msg) => {
            if (S.session === sess) {
              nl = null;
              fail(msg);
            }
          },
          resetClock: (hosting) => {
            resetClock();
            if (!hosting) clockBurst();
          },
          hostAway: (info) => {
            if (S.session === sess) hostAway(info);
          },
          hostBack: () => {
            if (S.session === sess) hostBack();
          },
          remembersHost: () => !!(S.room && S.room.rememberHost),
          snapshot: () => ({ mode: S.room && S.room.mode, pauseWhen: S.room && S.room.pauseWhen, wait: S.room && S.room.wait, maxDiff: S.room && S.room.maxDiff, catchupAt: S.room && S.room.catchupAt, aheadAt: S.room && S.room.aheadAt, rememberHost: !!(S.room && S.room.rememberHost), size: S.room && S.room.size, guard: !(S.room && S.room.guard === false), media: S.room && S.room.media, rs: S.rs }),
          members: () => (S.room && S.room.members || []).map((m) => m.id),
          guarded: () => !(S.room && S.room.guard === false)
        }, { seed: settings.nostrSeed });
        return;
      }
      const slot = slotId(sess);
      let sock;
      try {
        sock = new WebSocket(sess.url);
      } catch (e) {
        fail(e.message || "Can't connect");
        return;
      }
      ws = sock;
      resetClock();
      sentProof = false;
      expectSig = null;
      expectRoomSig = null;
      let opened2 = false, hiT = null;
      const olderRelease = "This server runs an older StremioSync release. Update the server or the plugin so both are the same release.";
      sock.onopen = () => {
        opened2 = true;
        lastFromServer = Clock.mono();
        hiT = setTimeout(() => {
          if (ws === sock && S.session === sess) fail(olderRelease);
        }, 6e3);
      };
      async function greet(hi) {
        clearTimeout(hiT);
        if (hi.v !== PROTO) {
          fail("This server runs a different StremioSync release. Update the plugin or the server so both are the same release.");
          return;
        }
        if (!soundHi(hi)) {
          fail(sess.label + " doesn't log in safely, so the plugin won't send anything. Check the server's address.");
          return;
        }
        let auth = null;
        if (hi.auth) {
          let h = null;
          try {
            const k = await keysFor(sess.url, hi.auth);
            if (k) h = await signHello(k, hi.nonce);
          } catch (e) {
          }
          if (!h) {
            needPassword(sess, false);
            return;
          }
          auth = h.auth;
          sentProof = true;
          expectSig = h.expect;
        }
        const r = await Auth.room(sess.code), cn = Auth.nonce(), am = Auth.roomMessage(r, cn, hi.nonce);
        const room = sess.create ? { roomKeys: { tag: r.tag, stored: Auth.b64(r.stored), server: Auth.b64(r.sk) } } : { room: r.tag, roomAuth: { nonce: cn, proof: Auth.b64(await Auth.proof(r.ck, am)) } };
        expectRoomSig = sess.create ? null : Auth.b64(await Auth.serverSig(r.sk, am));
        const id = await slot;
        if (ws !== sock || sock.readyState !== 1) return;
        helloAt = Clock.mono();
        sock.send(JSON.stringify(Object.assign({
          t: "hello",
          v: PROTO,
          name: settings.name,
          avatar: myAvatar(),
          id,
          create: !!sess.create
        }, sess.create ? Object.assign({ mode: sess.mode }, newRoomRules()) : {}, room, auth ? { auth } : {})));
        clockBurst();
      }
      sock.onmessage = (ev) => {
        if (ws !== sock) return;
        lastFromServer = Clock.mono();
        let m;
        try {
          m = JSON.parse(ev.data);
        } catch (e) {
          return;
        }
        if (m.t === "hi") {
          greet(m);
          return;
        }
        onMsg(m);
      };
      sock.onerror = () => {
      };
      sock.onclose = () => {
        if (ws !== sock) return;
        clearInterval(burstT);
        ws = null;
        if (!S.session) return;
        if (!opened2 && S.conn === "connecting" && !S.room) {
          fail("Can't reach " + sess.label + ". Check the address, that the server is up, and that it has a valid HTTPS certificate.");
          return;
        }
        S.conn = "reconnecting";
        render();
        scheduleReconnect();
      };
    }
    function fail(msg) {
      settings.active = null;
      save();
      S.session = null;
      S.room = null;
      S.rs = null;
      S.you = null;
      nostrAway = null;
      lastHost = null;
      roomEnded = false;
      S.conn = "error";
      S.connMsg = msg;
      closeLinks();
      render();
    }
    function leave(silent) {
      const leavingCode = roomCode();
      const snap = nl && S.session && S.session.code ? nl.snapshot() : null;
      if (snap && snap.rememberHost) {
        snap.savedAt = Date.now();
        keepHosted(S.session.code, snap);
        if (silent) save();
      }
      if (leavingCode && typeof Friends === "object" && Friends && typeof Friends.expireOutgoingInvitesForRoom === "function") {
        Friends.expireOutgoingInvitesForRoom(leavingCode, silent ? "Host opened another lobby" : "Lobby closed");
      }
      if (!silent) {
        settings.active = null;
        save();
      }
      if (ws && ws.readyState === 1) {
        try {
          ws.send(JSON.stringify({ t: "bye" }));
        } catch (e) {
        }
      }
      S.session = null;
      S.room = null;
      S.rs = null;
      S.you = null;
      nostrAway = null;
      lastHost = null;
      roomEnded = false;
      S.conn = "idle";
      S.connMsg = "";
      S.rtt = -1;
      closeLinks();
      sentKey = null;
      if (typeof syncWatchPollTimer === "function") syncWatchPollTimer();
      if (!silent) render();
    }
    function send(m) {
      if (typeof m.at === "number") {
        const hosting = !!(nl && nl.hosting());
        m = Object.assign({}, m);
        if (clock.ready || hosting) m.at = Math.round(clock.toRoom(m.at));
        else delete m.at;
      }
      if (nl) {
        nl.send(m);
        return;
      }
      if (!ws || ws.readyState !== 1) return;
      ws.send(JSON.stringify(m));
    }
    let roomRv = -1, roomPending = [], roomGapSince = 0, resyncAt = 0, arrivals = 0;
    function takeRoom(m) {
      if (m.delta) {
        if (m.rv <= roomRv) return;
        if (!S.room || m.rv > roomRv + 1) {
          roomPending.push(m);
          if (!roomGapSince) roomGapSince = Clock.mono();
          return;
        }
        setRoom(Nostr.applyRoomDelta(S.room, m));
      } else {
        if (typeof m.rv === "number" && m.rv < roomRv) return;
        setRoom(m);
      }
      roomPending = roomPending.filter((d) => d.rv > roomRv).sort((a, b) => a.rv - b.rv);
      while (roomPending.length && roomPending[0].rv === roomRv + 1) setRoom(Nostr.applyRoomDelta(S.room, roomPending.shift()));
      if (!roomPending.length) {
        roomGapSince = 0;
        resyncAt = 0;
      }
    }
    let roomAt = 0, rsAt = 0;
    const waitIds = () => inRoom() && S.rs && S.rs.hold ? (roomAt >= rsAt || !Array.isArray(S.rs.waiting)) && S.room && Array.isArray(S.room.waiting) ? S.room.waiting : S.rs.waiting || [] : [];
    function setRoom(m) {
      roomAt = ++arrivals;
      if (typeof m.rv === "number") roomRv = m.rv;
      const prevKey = S.room && S.room.media && S.room.media.key;
      S.room = m;
      const key = m.media && m.media.key;
      if (key && key !== prevKey) followPending = true;
      if (key) roomEnded = false;
      noteHost();
      maybeFollow();
      render();
    }
    function checkRoomGap(now) {
      if (!roomGapSince || !inRoom() || now - roomGapSince < 2e3 || resyncAt && now - resyncAt < 3e3) return;
      resyncAt = now;
      note("missed a room update: asking for everything");
      send({ t: "resync" });
    }
    let helloAt = 0;
    function onMsg(m) {
      if (m.state && typeof m.state.at === "number") {
        m.state.rat = m.state.at;
        m.state.at = clock.toLocal(m.state.at);
      }
      if (m.room && m.t === "state") takeRoom(m.room);
      switch (m.t) {
        case "pong":
          onPong(m);
          return;
        case "beat": {
          if (m.room) takeRoom(m.room);
          const t3 = Clock.mono(), mine = m.clk && S.you && m.clk[S.you];
          if (Array.isArray(mine) && !(nl && nl.hosting())) {
            for (const x of mine) if (Array.isArray(x) && clock.add(x[0] - clockSalt, x[1], m.s, t3)) {
              S.rtt = Math.round(t3 - (x[0] - clockSalt) - (m.s - x[1]));
              clockChecked = true;
            }
            if (S.rs && typeof S.rs.rat === "number") S.rs.at = clock.toLocal(S.rs.rat);
          }
          if (S.room && typeof m.rv === "number" && m.rv > roomRv && !roomGapSince) roomGapSince = t3;
          return;
        }
        case "welcome":
          if (!clock.ready && !(nl && nl.hosting()) && typeof m.srv === "number" && helloAt) clock.add(helloAt, m.srv, m.srv, Clock.mono());
          if (m.v !== PROTO) {
            fail(viaNostr() ? "This room's host runs a different StremioSync release. Both of you need the same release: update the plugin." : "This server runs a different StremioSync release. Update the plugin or the server so both are the same release.");
            return;
          }
          if (!viaNostr() && expectSig !== null && m.serverSig !== expectSig) {
            fail((S.session ? S.session.label : "The server") + " couldn't prove it knows the password, so the plugin didn't trust it. Check the server's address.");
            return;
          }
          if (!viaNostr() && expectRoomSig !== null && m.roomSig !== expectRoomSig) {
            fail((S.session ? S.session.label : "The server") + " couldn't prove it holds this room, so the plugin didn't trust it. Check the server's address.");
            return;
          }
          visit.key = null;
          visit.joined = false;
          visit.settled = false;
          positionedSeq = null;
          rdySent = null;
          S.you = m.you;
          S.conn = "connected";
          S.connMsg = "";
          retries = 0;
          restartAt = 0;
          roomRv = -1;
          roomPending = [];
          roomGapSince = 0;
          resyncAt = 0;
          if (S.session) {
            if (viaNostr() && !S.session.code) S.session.code = m.room;
            S.session.create = false;
          }
          if (S.session && !viaNostr()) S.session.invite = inviteFrom(m.invite);
          S.lastCode = roomCode();
          if (S.session) settings.active = Object.assign({}, S.session, { create: false, at: Date.now() });
          if (S.session && !S.session.nostr) {
            const own = serverURL(S.session.label);
            addServer(!own.err && own.url === S.session.url ? S.session.label : S.session.url);
            redrawServers();
          }
          save();
          if (followOnWelcome) {
            followOnWelcome = false;
            followPending = true;
          }
          render();
          break;
        case "room":
          takeRoom(m);
          break;
        case "state": {
          const wentOn = !!(S.rs && S.rs.catchup && (S.rs.waiting || []).includes(S.you) && !m.state.paused && (m.action === "resume" || m.action === "play"));
          const keep = !!(carried() && m.action !== "media" && m.action !== "seek" && Math.abs(m.state.pos - expectedAt(S.rs, m.state.at)) < 0.5);
          const skipSeq = S.rs && S.rs.hold && S.rs.skip ? S.rs.seq : null;
          const myStart = !!(S.rs && S.rs.starting);
          S.rs = m.state;
          if (S.rs.hold && (m.action === "seek" || S.rs.seq === skipSeq)) S.rs.skip = true;
          const startToCome = !S.rs.hold && !S.rs.paused && S.rs.at > Clock.mono();
          if (startToCome && (myStart && (!m.by || m.byId === S.you) || skipSeq !== null && m.action === "resume")) S.rs.starting = true;
          rsAt = ++arrivals;
          if (m.action === "end") {
            roomEnded = true;
            note("the host stayed away: the room stopped its video");
          }
          if (Array.isArray(m.waiting)) S.rs.waiting = m.waiting;
          if (keep) positionedSeq = m.state.seq;
          if (wentOn) {
            positionedSeq = m.state.seq;
            note("the room went on without you: catching up from where you are");
          }
          note("room state:", m.action || "?", m.state.paused ? "paused" : "playing", "at", fmt(m.state.pos), m.by ? "by " + (m.byId === S.you ? "you" : "someone") : "");
          const mine = m.byId === S.you;
          if (unconfirmed && m.ref === unconfirmed.ref) unconfirmed = null;
          else if (unconfirmed && unconfirmed.lost && m.action === "sync") {
            const u = unconfirmed;
            unconfirmed = null;
            const what = { pause: "pause", play: "play", seek: "skip", rate: "speed change" }[u.type] || u.type;
            if (m.ref || !(S.session && S.session.nostr)) {
              note("your", what, "was lost with the connection: the room never got it");
              toast("Your " + what + " didn't reach the room. Try again.", true);
            }
          }
          const hostKept = m.action === "away" && S.room && S.room.rememberHost && m.byId === S.room.hostId;
          if (m.by && !mine && !hostKept && m.action && m.action !== "sync" && m.action !== "revert") {
            const verbs = { play: "pressed play", pause: "paused", left: "left the player", away: "dropped out, paused for everyone", seek: "jumped to " + fmt(m.state.pos), media: "started " + (S.room && S.room.media && S.room.media.title || "a new title"), wait: "opened the title: waiting for them to load", catchup: "is behind: waiting for them to catch up", rate: "set the speed to " + +(m.state.rate || 1).toFixed(2) + "×" };
            if (verbs[m.action]) toast(m.by + " " + verbs[m.action]);
          }
          enforce(true);
          break;
        }
        case "denied":
          if (unconfirmed && m.ref === unconfirmed.ref) unconfirmed = null;
          toast(m.msg || "Only the host controls playback", true);
          break;
        case "restart":
          restartAt = Clock.mono();
          note("the server is restarting: reconnecting in a moment");
          break;
        case "error":
          if (m.code === "password" && S.session && !S.session.nostr) needPassword(S.session, sentProof);
          else if (m.code === "noroom" && S.session && !S.session.nostr && S.room) fail("The room is gone: " + S.session.label + " no longer has it, probably after a restart. Create a new room, or ask for a new invite.");
          else if (m.code === "noroom" && S.session && !S.session.nostr) fail("No room with " + (settings.hideCode ? "that code" : "code " + Nostr.showCode(S.session.code)) + " on " + S.session.label + ". Check the code, or ask for the invite again.");
          else if (m.code === "taken") fail("Couldn't create the room. Try again.");
          else if (m.code === "noroom" || m.code === "full" || m.code === "version" || m.code === "password" || m.code === "busy") fail(m.msg);
          else toast(m.msg || "Error", true);
          break;
      }
    }
    const isPlayer = () => /^#\/player\//.test(location.hash);
    class MpvShellVideo extends EventTarget {
      constructor(ipc) {
        super();
        this.ipc = ipc;
        this.id = "stremiosync-mpv";
        this._pos = 0;
        this._at = 0;
        this._paused = true;
        this._speed = 1;
        this._duration = 0;
        this.lastUpdate = 0;
        this._seeking = false;
        this._cache = false;
        this._loadId = null;
        this._ready = true;
        this._seekAt = 0;
        this._seekSeen = false;
        this._seekTo = null;
        this._ipc = ipc;
        this._boundOnMessage = (evt) => { if (alive) this._onMessage(evt && evt.data); };
        ipc.addEventListener("message", this._boundOnMessage);
      }
      destroy() {
        try {
          if (this._ipc && this._boundOnMessage) this._ipc.removeEventListener("message", this._boundOnMessage);
        } catch (e) {}
        this._ipc = null;
        this._boundOnMessage = null;
      }
      _send(action, payload) {
        sendShell(action, payload);
      }
      _onMessage(raw) {
        let msg = raw;
        if (typeof raw === "string") {
          try {
            msg = JSON.parse(raw);
          } catch (e) {
            return;
          }
        }
        if (!msg || !Array.isArray(msg.args) || !msg.args[1]) return;
        if (msg.args[0] === "mpv-event-ended") {
          this.endReason = String(msg.args[1].reason || "");
          return;
        }
        if (msg.args[0] === "mpv-event-video-ready") {
          const { loadId, ready } = msg.args[1];
          if (!Number.isSafeInteger(loadId)) return;
          if (!ready && (this._loadId === null || loadId > this._loadId)) {
            this._loadId = loadId;
            this._ready = false;
          } else if (ready && (this._loadId === null || loadId === this._loadId)) {
            this._pos = this.currentTime;
            this._at = Clock.mono();
            this._loadId = loadId;
            this._ready = true;
          }
          return;
        }
        if (msg.args[0] !== "mpv-prop-change") return;
        const { name, data } = msg.args[1];
        const now = Clock.mono();
        if (name === "time-pos") {
          const t = Number(data);
          if (Number.isFinite(t)) {
            this._pos = t;
            this._at = now;
            this.lastUpdate = now;
            if (this._seekAt && !this._seekSeen && (this._seekTo === null || Math.abs(t - this._seekTo) < 1)) this._seekAt = 0;
          }
        } else if (name === "pause") {
          const p = !!data;
          if (p !== this._paused) {
            this._pos = this.currentTime;
            this._at = now;
            this._paused = p;
            this.dispatchEvent(new Event(p ? "pause" : "play"));
          }
          this.lastUpdate = now;
        } else if (name === "speed") {
          const s = Number(data);
          if (s > 0) {
            this._pos = this.currentTime;
            this._at = now;
            this._speed = s;
          }
        } else if (name === "duration") {
          const d = Number(data);
          if (Number.isFinite(d)) this._duration = d;
        } else if (name === "path") {
          this._seekAt = 0;
          this.endReason = null;
          this._pos = 0;
          this._at = now;
          this._duration = 0;
          this._seeking = false;
          this._cache = false;
          this.lastUpdate = data ? now : 0;
        } else if (name === "seeking") {
          this._pos = this.currentTime;
          this._at = now;
          this._seeking = !!data;
          if (data) {
            this._seekSeen = true;
            loadingAt = Clock.mono();
          } else this._seekAt = 0;
          if (!data) this.dispatchEvent(new Event("seeked"));
        } else if (name === "paused-for-cache") {
          this._pos = this.currentTime;
          this._at = now;
          this._cache = !!data;
          if (data) loadingAt = Clock.mono();
        }
      }
      // what goes out to mpv: a new file isn't loaded, and a seek counts as loading until mpv reports it or the position gets there
      noteOut(action, payload) {
        if (!Array.isArray(payload)) return;
        if (action === "mpv-command" && (payload[0] === "loadfile" || payload[0] === "stop")) {
          this._ready = false;
          this._seekAt = 0;
        }
        const cmd = action === "mpv-command" && payload[0] === "seek", prop = action === "mpv-set-prop" && payload[0] === "time-pos";
        if (!cmd && !prop) return;
        const n = Number(payload[1]), rel = cmd && !/absolute/.test(String(payload[2] || ""));
        let to = !Number.isFinite(n) ? null : rel ? this.currentTime + n : n;
        if (to !== null) to = Math.max(0, this._duration > 0 ? Math.min(to, this._duration) : to);
        this._seekAt = Clock.mono();
        this._seekSeen = false;
        this._seekTo = to;
      }
      get _seekPending() {
        return this._seekAt > 0 && !this._seekSeen;
      }
      get active() {
        return this.lastUpdate > 0;
      }
      get seeking() {
        return this._seeking || this._seekPending;
      }
      get readyState() {
        return !this.active ? 0 : !this._ready || this.seeking || this._cache ? 1 : 4;
      }
      get paused() {
        return this._paused;
      }
      get ended() {
        return this.endReason === "eof";
      }
      get duration() {
        return this._duration;
      }
      get currentTime() {
        if (this._paused || this.seeking || this._cache || !this._ready || !this._at) return this._pos;
        return this._pos + Math.min(2, (Clock.mono() - this._at) / 1e3) * this._speed;
      }
      set currentTime(t) {
        t = Math.max(0, Number(t) || 0);
        this._pos = t;
        this._at = Clock.mono();
        this._send("mpv-command", ["seek", String(t), "absolute"]);
      }
      get playbackRate() {
        return this._speed;
      }
      set playbackRate(r) {
        r = Number(r);
        if (!(r > 0)) return;
        this._pos = this.currentTime;
        this._at = Clock.mono();
        this._speed = r;
        this._send("mpv-set-prop", ["speed", r]);
      }
      play() {
        this._pos = this.currentTime;
        this._at = Clock.mono();
        this._paused = false;
        this._send("mpv-set-prop", ["pause", false]);
        return Promise.resolve();
      }
      pause() {
        this._pos = this.currentTime;
        this._at = Clock.mono();
        this._paused = true;
        this._send("mpv-set-prop", ["pause", true]);
      }
    }
    let mpvShell = null;
    function shellMpv() {
      if (!mpvShell && window.ipc && typeof window.ipc.postMessage === "function" && typeof window.ipc.addEventListener === "function") {
        mpvShell = new MpvShellVideo(window.ipc);
        log.info("built-in mpv detected: controlling it through the shell transport");
      }
      return mpvShell;
    }
    if (window.ipc) shellMpv();
    let playerKind = "none";
    function getVideo() {
      if (!isPlayer()) {
        playerKind = "none";
        return null;
      }
      const vids = document.querySelectorAll("video");
      for (const v of vids) if (v.id !== "stremio-shell-bridge-video") {
        playerKind = "html5";
        return v;
      }
      const bridge = document.getElementById("stremio-shell-bridge-video");
      if (bridge) {
        unguardRate(bridge);
        playerKind = "mpv-bridge";
        return bridge;
      }
      const m = shellMpv();
      if (m && m.active) {
        playerKind = "mpv-shell";
        return m;
      }
      playerKind = "none";
      return null;
    }
    function mediaKey() {
      if (!isPlayer()) return "";
      const parts = location.hash.split("?")[0].split("/");
      const key = parts.length >= 7 && parts[5] && parts[6] ? parts.slice(5, 8).filter(Boolean).join("/") : "";
      if (titleKey(key)) return key;
      return parts[2] ? "stream:" + fingerprint(parts[2]) : "";
    }
    const titleKey = (k) => typeof k === "string" && /^[^/?#\\]+(\/[^/?#\\]+){1,2}$/.test(k) && !k.split("/").some((p) => p === "." || p === "..");
    function fingerprint(str) {
      let h = 2166136261;
      for (let i2 = 0; i2 < str.length; i2++) {
        h ^= str.charCodeAt(i2);
        h = Math.imul(h, 16777619) >>> 0;
      }
      return h.toString(36);
    }
    function titlePage(key) {
      if (!titleKey(key)) return null;
      return "#/detail/" + key;
    }
    const onTitlePage = (key) => {
      const page2 = titlePage(key), here = location.hash.split("?")[0];
      return !!page2 && (here === page2 || here === page2.replace("#/detail/", "#/metadetails/"));
    };
    async function decodeStream(seg) {
      try {
        const bin = Uint8Array.from(atob(decodeURIComponentSafe(seg)), (c) => c.charCodeAt(0));
        if (typeof DecompressionStream !== "function") return null;
        const text = await new Response(new Response(bin).body.pipeThrough(new DecompressionStream("deflate"))).text();
        const st = JSON.parse(text);
        return st && typeof st === "object" ? st : null;
      } catch (e) {
        return null;
      }
    }
    function sourceSignals(st, key) {
      const out = [], bh = st && st.behaviorHints || {};
      const hashes = [];
      if (typeof st.infoHash === "string" && /^[0-9a-f]{40}$/i.test(st.infoHash)) hashes.push(st.infoHash);
      else if (typeof st.url === "string") {
        let path = "";
        try {
          path = new URL(st.url).pathname;
        } catch (e) {
        }
        const re = /(?:^|\/)([0-9a-f]{40})(?=\/|$)/gi;
        let m;
        while ((m = re.exec(path)) && hashes.length < 2) hashes.push(m[1]);
      }
      for (const h of hashes) out.push("torrent|" + h.toLowerCase() + "|" + key);
      if (typeof bh.videoHash === "string" && /^[0-9a-f]{16}$/i.test(bh.videoHash)) out.push("hash|" + bh.videoHash.toLowerCase());
      if (typeof bh.filename === "string" && bh.filename && Number.isFinite(bh.videoSize) && bh.videoSize > 0)
        out.push("file|" + bh.filename.toLowerCase() + "|" + Math.round(bh.videoSize));
      return out.slice(0, 4);
    }
    const printCache = /* @__PURE__ */ new Map(), macKeys = /* @__PURE__ */ new Map();
    function macKey(code) {
      if (!macKeys.has(code)) macKeys.set(code, crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode("stremiosync/source/v1|" + code.toUpperCase()),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
      ));
      return macKeys.get(code);
    }
    function sourcePrints(seg, key) {
      const code = roomCode();
      if (!code || !seg || !key || !(crypto && crypto.subtle)) return Promise.resolve([]);
      const id = code + "\n" + key + "\n" + seg;
      if (!printCache.has(id)) {
        if (printCache.size > 600) printCache.clear();
        printCache.set(id, (async () => {
          const st = await decodeStream(seg);
          if (!st) return [];
          const k = await macKey(code), out = [];
          for (const sig of sourceSignals(st, key)) {
            const mac = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(sig)));
            out.push([...mac.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join(""));
          }
          return out;
        })().catch(() => []));
      }
      return printCache.get(id);
    }
    const streamSeg = (hash) => hash.split("?")[0].split("/")[2] || "";
    const linkKey = (hash) => {
      const p = hash.split("?")[0].split("/");
      return p.length >= 7 && p[5] && p[6] ? p.slice(5, 8).filter(Boolean).join("/") : "";
    };
    let mySrc = { key: null, seg: null, code: null, prints: null }, sentSrc = "", srcSentRv = -2;
    function trackMySource() {
      if (!isPlayer() || !inRoom() || !S.room) return;
      const key = mediaKey(), seg = streamSeg(location.hash);
      if (key === mySrc.key && seg === mySrc.seg && roomCode() === mySrc.code) return;
      const want = { key, seg, code: roomCode(), prints: null };
      mySrc = want;
      sourcePrints(seg, key).then((p) => {
        if (mySrc === want) want.prints = p;
      });
    }
    function sendMySource() {
      const rm = S.room && S.room.media;
      if (!isHost() || !rm || !rm.key || mySrc.key !== rm.key || !mySrc.prints || !mySrc.prints.length) return;
      const p = mySrc.prints.join();
      if (p === (rm.src || []).join()) {
        sentSrc = p;
        return;
      }
      if (p === sentSrc && srcSentRv === roomRv) return;
      sentSrc = p;
      srcSentRv = roomRv;
      send({ t: "media", key: rm.key, title: rm.title || "", src: mySrc.prints });
    }
    function sameFileAsHost() {
      const rm = S.room && S.room.media;
      if (isHost() || !rm || !rm.src || !rm.src.length || mySrc.key !== rm.key || !mySrc.prints || mediaKey() !== rm.key) return null;
      return mySrc.prints.some((f) => rm.src.includes(f));
    }
    let pick = null;
    let navs = 0;
    onGlobal(window, "hashchange", () => {
      if (!alive) return;
      navs++;
      if (pick && pick.played && isPlayer()) pick.played.reached = true;
    });
    let cantOpen = null;
    let page = null;
    let arrivedFromRoom = null;
    let hostBtn = null;
    const QUALITY = /\b(4320p|2160p|1440p|1080p|720p|576p|480p|360p|8k|4k|uhd)\b/i;
    function sourceLabel(src) {
      const chars = [...src.addon.split("|")[0].replace(/\s+/g, " ").trim()];
      const addon = chars.length > 24 ? chars.slice(0, 23).join("").trim() + "…" : chars.join("");
      const q = (QUALITY.exec(src.text) || [])[1] || "";
      return { addon, q: /^\d/.test(q) ? q.toLowerCase() : q.toUpperCase() };
    }
    function playSource(href) {
      const a = [...document.querySelectorAll('a[href^="#/player/"]')].find((x) => x.getAttribute("href") === href && !hasClass(x, "play-button"));
      if (a) a.click();
      else location.hash = href.slice(1);
    }
    function syncHostButton(rm, first) {
      const actions = [...document.querySelectorAll('[class*="actions-"]')].reverse().find((e) => hasClass(e, "actions-") && [...e.children].some((c) => hasClass(c, "secondary-")));
      const play = actions && [...actions.querySelectorAll('[class*="play-button"]')].find((e) => hasClass(e, "play-button") && !e.classList.contains("stremiosync-hostver"));
      const own = !play;
      if (!actions || !rm.src || !rm.src.length) {
        if (hostBtn) {
          hostBtn.remove();
          hostBtn = null;
        }
        return;
      }
      if (hostBtn && hostBtn.classList.contains("ss-own") !== own) {
        hostBtn.remove();
        hostBtn = null;
      }
      if (!first) {
        if (hostBtn) {
          hostBtn.remove();
          hostBtn = null;
        }
        return;
      }
      const state = "ready";
      if (!hostBtn) {
        const childClass = (prefix) => {
          const el = play && [...play.querySelectorAll("*")].find((e) => hasClass(e, prefix));
          return el ? [...el.classList].find((c) => c.startsWith(prefix)) : "";
        };
        hostBtn = document.createElement("div");
        hostBtn.setAttribute("role", "button");
        hostBtn.tabIndex = 0;
        hostBtn.className = own ? "stremiosync-hostver ss-own" : [...play.classList].filter((c) => c.startsWith("play-button")).concat("stremiosync-hostver").join(" ");
        const icon = play && play.querySelector("svg");
        let ic;
        if (icon) ic = icon.cloneNode(true);
        else {
          ic = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          ic.setAttribute("viewBox", "0 0 24 24");
          const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
          path.setAttribute("d", "M8 5v14l11-7z");
          ic.appendChild(path);
        }
        const label2 = document.createElement("div");
        label2.className = childClass("label") + " ss-label";
        const sep2 = document.createElement("div");
        sep2.className = childClass("separator") + " ss-sep";
        const sub2 = document.createElement("div");
        sub2.className = childClass("sublabel") + " ss-sub";
        const addon = document.createElement("span");
        addon.className = "ss-addon";
        const q = document.createElement("span");
        q.className = "ss-q";
        sub2.append(addon, q);
        hostBtn.append(ic, label2, sep2, sub2);
        const go = () => {
          const m = hostBtn && hostBtn.__src;
          if (!m) return;
          if (m.episode !== void 0) {
            note("Play room's version: opening the room's episode");
            openTitle(S.room.media.key, true);
            return;
          }
          note("Play room's version:", "your source from", sourceLabel(m).addon);
          if (pick) pick.done = true;
          playSource(m.href);
        };
        hostBtn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          go();
        });
        hostBtn.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            go();
          }
        });
        hostBtn.__state = "";
      }
      const group = [...actions.children].find((c) => c !== hostBtn && !hasClass(c, "secondary-"));
      if (group) {
        if (group.nextSibling !== hostBtn) group.after(hostBtn);
      } else if (actions.firstElementChild !== hostBtn) actions.prepend(hostBtn);
      if (own) {
        const peer = [...actions.querySelectorAll('[class*="secondary-"] > *')].find((e) => e.getBoundingClientRect().height > 0);
        const h = peer ? Math.round(peer.getBoundingClientRect().height) + "px" : "";
        if (hostBtn.style.height !== h) hostBtn.style.height = h;
      }
      hostBtn.__src = first;
      const lab = first.episode !== void 0 ? { addon: first.episode, q: "" } : sourceLabel(first);
      const key = state + "|" + lab.addon + "|" + lab.q;
      if (hostBtn.__state === key) return;
      hostBtn.__state = key;
      const [, label, sep, sub] = hostBtn.children;
      label.textContent = "Play room's version";
      sub.children[0].textContent = lab.addon;
      sub.children[1].textContent = lab.q;
      sub.children[0].hidden = !lab.addon;
      sub.children[1].hidden = !lab.q;
      sub.classList.toggle("ss-noq", !lab.q);
      sep.hidden = sub.hidden = state !== "ready" || !lab.addon && !lab.q;
      hostBtn.classList.toggle("ss-wait", state !== "ready");
      hostBtn.setAttribute("aria-disabled", state === "ready" ? "false" : "true");
      if (first.episode !== void 0) hostBtn.title = "Opens " + (lab.addon || "the room's episode") + " and plays your source with the room's file";
      else if (lab.addon) hostBtn.title = "Plays " + lab.addon + (lab.q ? " " + lab.q : "") + ", the source of yours with the room's file";
      else hostBtn.removeAttribute("title");
    }
    let marksStyled = false;
    function styleMarks() {
      if (marksStyled || !document.head) return;
      marksStyled = true;
      const st = document.createElement("style");
      st.id = "stremiosync-marks";
      const y = "var(--notice-color,rgba(246,199,0,1))";
      st.textContent = `a[data-stremiosync-match=""],[data-stremiosync-episode]{position:relative;box-shadow:inset 0 0 0 2px ${y};border-radius:var(--border-radius,.75rem)}
[data-stremiosync-first]{order:-1}
a[class*="last-used-"] [class*="flag-"]{background:var(--action-background-color,rgba(34,179,101,1))!important;color:var(--action-foreground-color,#fff)!important}
.stremiosync-hostver{box-shadow:inset 0 0 0 2px ${y};cursor:pointer;min-width:0;max-width:100%}
.stremiosync-hostver svg{color:${y};fill:${y}}
.stremiosync-hostver .ss-sep{flex:none;width:2px;height:1.25rem;border-radius:1px;background:${y}}
.stremiosync-hostver .ss-sub{flex:0 1 auto;display:flex;align-items:baseline;gap:.4rem;min-width:0;max-width:14rem;overflow:hidden;white-space:nowrap}
.stremiosync-hostver .ss-addon{min-width:0;overflow:hidden;text-overflow:ellipsis}
.stremiosync-hostver .ss-q{flex:none}
.stremiosync-hostver.ss-wait{opacity:.6;cursor:default}
.stremiosync-hostver [hidden]{display:none!important}
.stremiosync-hostver.ss-own{flex:none;display:flex;align-items:center;justify-content:center;gap:.75rem;height:3.5rem;max-width:100%;padding:0 1.75rem;
 box-sizing:border-box;border-radius:999px;background:var(--action-background-color,rgba(34,179,101,1));color:var(--action-foreground-color,#fff);
 font:600 .9375rem/1.2 "PlusJakartaSans","Plus Jakarta Sans",Inter,system-ui,sans-serif;transition:background-color .15s ease}
.stremiosync-hostver.ss-own:not(.ss-wait):hover{background:color-mix(in srgb,var(--action-background-color,rgba(34,179,101,1)) 90%,#fff)}
.stremiosync-hostver.ss-own svg{flex:none;width:1.375rem;height:1.375rem}
.stremiosync-hostver.ss-own .ss-sub{font-weight:500;opacity:.85}
.stremiosync-hostver .ss-label{flex:none;white-space:nowrap}
.stremiosync-hostver.ss-wait .ss-label{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
@media (max-width:640px){.stremiosync-hostver .ss-sub:not(.ss-noq) .ss-addon{display:none}.stremiosync-hostver .ss-sub{max-width:9rem}}
@media (max-width:360px){.stremiosync-hostver .ss-sep,.stremiosync-hostver .ss-sub{display:none}}`;
      document.head.appendChild(st);
    }
    function episodeHere(rm) {
      if (!inRoom() || !rm || !rm.key) return null;
      const parts = rm.key.split("/");
      if (parts.length !== 3 || parts[2] === parts[1]) return null;
      const series = "#/detail/" + parts.slice(0, 2).join("/"), here = location.hash.split("?")[0];
      if (here !== series && here !== series.replace("#/detail/", "#/metadetails/")) return null;
      const n = decodeURIComponentSafe(parts[2]).split(":").slice(-2);
      return { episode: n.length === 2 && n.every((x) => /^\d+$/.test(x)) ? "S" + n[0] + "E" + n[1] : "" };
    }
    function rowVideo(el) {
      if (el.__ssVideo !== void 0) return el.__ssVideo;
      const k = Object.keys(el).find((x) => x.startsWith("__reactFiber$"));
      let id = null;
      for (let f = k && el[k], i2 = 0; f && i2 < 8 && id === null; f = f.return, i2++) {
        const p = f.memoizedProps;
        if (p && p.video && typeof p.video.id === "string") id = p.video.id;
      }
      return el.__ssVideo = id;
    }
    function markEpisode() {
      const rm = S.room && S.room.media;
      const parts = inRoom() && rm && rm.key ? rm.key.split("/").map(decodeURIComponentSafe) : [];
      const want = parts.length === 3 && parts[2] !== parts[1] && /^#\/(detail|metadetails)\//.test(location.hash) ? parts[2] : null;
      if (want) styleMarks();
      for (const el of document.querySelectorAll("[data-stremiosync-episode]")) if (!want || rowVideo(el) !== want) el.removeAttribute("data-stremiosync-episode");
      if (!want) return;
      for (const el of document.querySelectorAll('[class*="video-"][title]')) {
        if (![...el.classList].some((c) => c.startsWith("video-"))) continue;
        if (rowVideo(el) === want && !el.hasAttribute("data-stremiosync-episode")) el.setAttribute("data-stremiosync-episode", "");
      }
    }
    async function scanSources() {
      markEpisode();
      const rm = S.room && S.room.media;
      if (!inRoom() || !rm || !rm.key || !onTitlePage(rm.key)) {
        if (pick && Date.now() - pick.since > 3e3) pick = null;
        page = null;
        const ep = episodeHere(rm);
        if (ep) {
          styleMarks();
          syncHostButton(rm, ep);
        } else if (hostBtn) {
          hostBtn.remove();
          hostBtn = null;
        }
        return;
      }
      styleMarks();
      const src = await readSources(rm.key);
      if (!S.room || S.room.media !== rm || !onTitlePage(rm.key)) return;
      const want = rm.src || [];
      const links = src.links;
      if (pick && links.length && !pick.firstLinkAt) {
        pick.firstLinkAt = Date.now();
        note("title page: your sources are listed; looking for the host's file (" + (want.length ? want.length + " fingerprints" : "the host's file isn't known") + ")");
      }
      const prints = await Promise.all(links.map((l) => sourcePrints(streamSeg(l.href), rm.key)));
      const matches = want.length ? links.filter((l, i2) => prints[i2].some((f) => want.includes(f))) : [];
      if (pick && !pick.done && (links.length !== pick.seen || src.answered !== pick.seenAnswered)) {
        pick.seen = links.length;
        pick.seenAnswered = src.answered;
        note("title page: " + links.length + " sources, " + matches.length + " with the host's file" + (src.answered ? ", every add-on has answered" : ""));
      }
      markSources(new Set(matches.map((l) => l.href)));
      if (!page || page.key !== rm.key) page = { key: rm.key, fromRoom: !!(arrivedFromRoom && arrivedFromRoom.key === rm.key && Date.now() - arrivedFromRoom.at < 5e3), scrolled: false };
      syncHostButton(rm, matches[0] || null);
      const firstMark = [...document.querySelectorAll('a[data-stremiosync-match=""]')].find((a) => !hasClass(a, "play-button"));
      if (firstMark && !isHost() && page.fromRoom && !page.scrolled && !(pick && settings.autoSource)) {
        page.scrolled = true;
        try {
          firstMark.scrollIntoView({ block: "center", behavior: "smooth" });
        } catch (e) {
        }
      }
      if (links.length && cantOpen && cantOpen.key === rm.key) cantOpen = null;
      if (src.bare && src.answered && !(cantOpen && cantOpen.key === rm.key)) titleUnknown(rm.key);
      const p = pick && pick.key === rm.key && pick.played;
      if (p && !p.reached && p.navs !== navs && p.tries < 3 && matches.length) {
        p.navs = navs;
        p.tries++;
        note("the title page came back before the player opened: playing your source again");
        playSource(matches[0].href);
        return;
      }
      if (!pick || pick.done || pick.key !== rm.key) return;
      if (matches.length) {
        pick.done = true;
        note("playing your source with the host's file");
        toast("Playing the room's file from your sources");
        pick.played = { navs, tries: 0, reached: false };
        playSource(matches[0].href);
      } else if (src.answered && !src.bare) {
        pick.done = true;
        note("no source with the host's file:", links.length, "sources for this title,", src.all, "in all");
        toast(want.length ? "None of your sources has the room's file: pick one to watch along" : "Pick a source to watch along");
        hideCover("none of your sources has the host's file");
      }
    }
    function markSources(hrefs) {
      for (const a of document.querySelectorAll('a[href^="#/player/"]')) {
        const match = hrefs.has(a.getAttribute("href")) && !hasClass(a, "play-button");
        if (!match && !a.hasAttribute("data-stremiosync-match") && !a.__ssItem) continue;
        let item = a.__ssItem;
        if (!item && match) {
          item = a;
          while (item.parentElement && item.parentElement !== document.body && !/flex|grid/.test(getComputedStyle(item.parentElement).display)) item = item.parentElement;
          a.__ssItem = item;
        }
        item = item || a;
        if (match) {
          if (a.getAttribute("data-stremiosync-match") !== "") a.setAttribute("data-stremiosync-match", "");
          if (!item.hasAttribute("data-stremiosync-first")) item.setAttribute("data-stremiosync-first", "");
        } else {
          if (a.hasAttribute("data-stremiosync-match")) a.removeAttribute("data-stremiosync-match");
          if (item.hasAttribute("data-stremiosync-first")) item.removeAttribute("data-stremiosync-first");
        }
      }
    }
    function stremioCore() {
      const c = window.core && typeof window.core.getState === "function" ? window.core : window.services && window.services.core && window.services.core.transport;
      return c && typeof c.getState === "function" ? c : null;
    }
    async function coreState(name) {
      try {
        const c = stremioCore();
        return c ? await c.getState(name) : null;
      } catch (e) {
        return null;
      }
    }
    let srcState = null;
    async function readSources(key) {
      const md = await coreState("meta_details");
      const sel = md && md.selected, mp = sel && sel.metaPath, sp = sel && sel.streamPath;
      const parts = key.split("/").map(decodeURIComponentSafe);
      const here = !!(mp && sp && sp.type === parts[0] && mp.id === parts[1] && sp.id === (parts[2] || parts[1]));
      const groups = here && Array.isArray(md.streams) ? md.streams : [];
      const all = [];
      for (const g of groups) {
        const c = g && g.content;
        if (!c || c.type !== "Ready" || !Array.isArray(c.content)) continue;
        const m = g.addon && g.addon.manifest, addon = m && typeof m.name === "string" ? m.name : "";
        for (const st of c.content) {
          const href = st && st.deepLinks && st.deepLinks.player;
          if (typeof href === "string" && href.startsWith("#/player/")) all.push({ href, addon, text: [st.name, st.description, st.title].filter((x) => typeof x === "string").join("\n") });
        }
      }
      const links = all.filter((l) => linkKey(l.href) === key);
      srcState = {
        key,
        links,
        all: all.length,
        // every add-on has answered (none still loading)
        answered: groups.length > 0 && groups.every((g) => g && g.content && g.content.type !== "Loading"),
        bare: !links.length && all.some((l) => !linkKey(l.href))
      };
      return srcState;
    }
    function titleUnknown(key, byAddons) {
      cantOpen = { key, byAddons, checked: Date.now() };
      note("none of your add-ons can open the room's title → staying here; the room doesn't wait for you");
      if (pick) pick.done = true;
      hideCover("none of your add-ons can open this title");
      lastStatus = 0;
      if (uiBuilt && !S.open) toggle();
      else {
        lastView = "";
        render();
      }
    }
    let scanning = false;
    addInterval(() => {
      if (scanning || (!inRoom() && !hostBtn && !pick)) return;
      scanning = true;
      scanSources().finally(() => {
        scanning = false;
      });
    }, 400);
    function decodeURIComponentSafe(s) {
      try {
        return decodeURIComponent(s);
      } catch (e) {
        return s;
      }
    }
    let playerTitle = "";
    let playerKeyNow = "";
    let playerSeriesInfo = null;
    const watchMetaCache = new Map(); // "type:imdb" -> { name, poster, loading, ts }
    let lastWatchSig = "";

    function parseWatchKeyInfo(key) {
      if (!titleKey(key)) return { key: "", type: "", imdb: "", ep: "", poster: "" };
      const parts = key.split("/").map(decodeURIComponentSafe);
      const type = parts[0] === "movie" ? "movie" : parts[0] === "series" ? "series" : "";
      const rawId = parts[1] || "";
      const imdb = /^tt\d+$/i.test(rawId) ? rawId : "";
      let ep = "";
      if (type === "series" && parts[2]) {
        const vp = parts[2].split(":");
        if (vp.length >= 3) {
          const s = Number(vp[vp.length - 2]);
          const e = Number(vp[vp.length - 1]);
          if (Number.isFinite(s) && Number.isFinite(e) && e > 0) {
            ep = "S" + s + " E" + e;
          }
        }
      }
      const poster = imdb ? "https://images.metahub.space/poster/small/" + imdb + "/img" : "";
      const backdrop = imdb ? "https://images.metahub.space/background/large/" + imdb + "/img" : "";
      return { key, type, imdb, ep, poster, backdrop };
    }

    function ensureWatchMeta(type, imdb) {
      if (!type || !imdb) return null;
      const ck = type + ":" + imdb;
      const cached = watchMetaCache.get(ck);
      if (cached) return cached;
      const entry = {
        name: "",
        poster: "https://images.metahub.space/poster/small/" + imdb + "/img",
        backdrop: "https://images.metahub.space/background/large/" + imdb + "/img",
        loading: true,
        ts: Date.now()
      };
      watchMetaCache.set(ck, entry);
      fetch("https://v3-cinemeta.strem.io/meta/" + encodeURIComponent(type) + "/" + encodeURIComponent(imdb) + ".json")
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const m = data && data.meta;
          if (m && typeof m.name === "string" && m.name.trim()) entry.name = m.name.trim().slice(0, 80);
          if (m && typeof m.poster === "string" && /^https:\/\//i.test(m.poster)) entry.poster = m.poster;
          if (m && typeof m.background === "string" && /^https:\/\//i.test(m.background) && !entry.backdrop) entry.backdrop = m.background;
          entry.loading = false;
          if (typeof Friends === "object" && Friends && typeof Friends.notifyWatchingChanged === "function") {
            Friends.notifyWatchingChanged();
          }
        })
        .catch(() => {
          entry.loading = false;
        });
      return entry;
    }

    function currentWatchingInfo() {
      const rm = inRoom() && S.room && S.room.media;
      const liveKey = isPlayer() ? mediaKey() : "";
      const key = rm && rm.key && titleKey(rm.key) ? rm.key : titleKey(liveKey) ? liveKey : "";
      const info = parseWatchKeyInfo(key);
      if (!info.ep && playerSeriesInfo && Number.isFinite(Number(playerSeriesInfo.season)) && Number.isFinite(Number(playerSeriesInfo.episode)) && Number(playerSeriesInfo.episode) > 0) {
        info.ep = "S" + Number(playerSeriesInfo.season) + " E" + Number(playerSeriesInfo.episode);
      }

      const meta = info.type && info.imdb ? ensureWatchMeta(info.type, info.imdb) : null;
      const rawTitle = (rm && rm.title ? String(rm.title) : playerTitle || "").replace(/\s+/g, " ").trim();
      let cleanTitle = (meta && meta.name) ? meta.name : rawTitle;
      if (!cleanTitle && !isPlayer() && !rm) {
        return { watching: "", watchingKey: "", watchingType: "", watchingEp: "", watchingPoster: "" };
      }
      // If Stremio only gave "Dexter: Resurrection - 2x8 - Rule Number One" and no Cinemeta name, strip trailing episode noise gently
      if (cleanTitle && info.ep && !meta?.name) {
        cleanTitle = cleanTitle.replace(/\s*[-–—]\s*\d+\s*x\s*\d+.*$/i, "").replace(/\s*[-–—]\s*S\d+\s*E\d+.*$/i, "").trim() || rawTitle;
      }
      cleanTitle = cleanTitle.slice(0, 64);
      const watching = cleanTitle
        ? (info.ep && !cleanTitle.toLowerCase().includes(info.ep.toLowerCase()) ? cleanTitle + " · " + info.ep : cleanTitle).slice(0, 80)
        : (info.ep || "");
      const poster = (meta && meta.poster) ? meta.poster : info.poster;
      return {
        watching,
        watchingKey: info.key,
        watchingType: info.type,
        watchingEp: info.ep,
        watchingPoster: poster && /^https:\/\//i.test(poster) ? poster : ""
      };
    }

    let watchPollTimer = null;
    const hasAcceptedFriendsNow = () => Array.isArray(settings.friends) && settings.friends.some((f) => f && f.status === "friend");
    const shouldPollWatchState = () => alive && isPlayer() && (inRoom() || (settings.shareWatching !== false && hasAcceptedFriendsNow()));
    const syncWatchPollTimer = () => {
      const need = shouldPollWatchState();
      if (need && !watchPollTimer) {
        watchPollTimer = setInterval(() => { void pollPlayerWatchState(); }, 1500);
      } else if (!need && watchPollTimer) {
        clearInterval(watchPollTimer);
        watchPollTimer = null;
      }
    };
    const pollPlayerWatchState = async () => {
      if (!alive) return;
      syncWatchPollTimer();
      if (!isPlayer() || (!inRoom() && (settings.shareWatching === false || !hasAcceptedFriendsNow()))) {
        if (!playerTitle && !playerKeyNow && !playerSeriesInfo) return;
        playerTitle = "";
        playerKeyNow = "";
        playerSeriesInfo = null;
        lastWatchSig = "";
        if (typeof Friends === "object" && Friends && typeof Friends.notifyWatchingChanged === "function") {
          Friends.notifyWatchingChanged();
        }
        return;
      }
      const p = await coreState("player");
      if (!alive) return;
      playerTitle = p && typeof p.title === "string" ? p.title.replace(/\s+/g, " ").trim() : "";
      playerKeyNow = mediaKey() || "";
      playerSeriesInfo = (p && p.seriesInfo && typeof p.seriesInfo === "object") ? p.seriesInfo : null;
      const w = currentWatchingInfo();
      const sig = w.watchingKey + "|" + w.watching + "|" + (inRoom() ? "1" : "0");
      if (sig !== lastWatchSig) {
        lastWatchSig = sig;
        if (typeof Friends === "object" && Friends && typeof Friends.notifyWatchingChanged === "function") {
          Friends.notifyWatchingChanged();
        }
      }
    };
    onGlobal(window, "hashchange", () => { syncWatchPollTimer(); void pollPlayerWatchState(); });
    syncWatchPollTimer();
    const mediaTitle = () => playerTitle.slice(0, 120);
    const NOTICE_VIDEOS = /* @__PURE__ */ new Map();
    for (const [bytes, dur] of [[10125, 30], [15357, 120], [14363, 30], [19935, 120], [11975, 30], [17965, 120], [14816, 30], [20125, 120], [16440, 30], [21982, 120], [17692, 30], [23322, 120], [14302, 30], [19856, 120], [20550, 30], [29947, 120], [13755, 30], [19276, 120], [25028, 30], [31449, 120], [14879, 30], [20308, 120], [22680, 30], [28282, 120], [406089, 8], [429636, 10], [417188, 8], [436829, 10], [406404, 8], [431187, 10], [406636, 8], [430778, 10], [410052, 8], [431405, 10], [409851, 8], [434631, 10], [407336, 8], [431680, 10], [422926, 8], [437552, 10], [417231, 8], [432813, 10], [411630, 8], [429427, 10], [416584, 8], [437210, 10], [420256, 8], [439631, 10], [416056, 8], [432944, 10], [429881, 8], [447519, 10], [425199, 8], [438738, 10], [410511, 8], [435090, 10], [409719, 8], [434002, 10], [414378, 8], [436973, 10], [416002, 8], [431172, 10], [400976, 8], [423363, 10], [416182, 8], [435078, 10], [412188, 8], [429961, 10], [407389, 8], [431785, 10], [137472, 10], [405654, 8], [427005, 10], [414436, 8], [431578, 10], [414298, 8], [431657, 10], [433923, 8], [456547, 10], [415943, 8], [437865, 10], [408922, 8], [432012, 10], [416228, 8], [438974, 10], [413778, 8], [434794, 10], [402648, 8], [426254, 10], [403784, 8], [428818, 10], [434596, 8], [455676, 10], [55838, 10], [415159, 8], [433313, 10], [415250, 8], [432035, 10], [419446, 8], [434857, 10], [409183, 8], [433754, 10], [413419, 8], [431406, 10], [419051, 8], [437162, 10], [411119, 8], [431514, 10], [408125, 8], [431808, 10], [302671, 10], [421667, 8], [436264, 10], [416961, 8], [434055, 10], [416790, 8], [436485, 10], [92557, 30], [126277, 30], [155660, 30], [114476, 30], [120032, 30], [44168, 20], [100260, 30], [75761, 30], [111921, 30], [136997, 30], [103926, 30], [119005, 30], [52477, 20], [71602, 30], [119053, 30], [110583, 30], [72786, 30], [68203, 30], [101310, 30], [66340, 20], [101139, 30], [103694, 30], [61751, 30], [108177, 30], [72563, 30], [52312, 20], [71592, 30], [105436, 30], [154751, 30], [49408, 20], [109148, 30], [99802, 30], [74934, 30], [113779, 30], [87705, 30], [107701, 30], [47684, 20], [81867, 30], [73615, 30], [64080, 30], [98862, 30], [68828, 30], [92203, 30], [63669, 20], [73819, 30], [103398, 30], [11992, 30], [18911, 30], [14766, 30], [18677, 30], [23172, 30], [20404, 30], [22722, 30], [18408, 30], [18847, 30], [17361, 30], [27966, 30], [19987, 30], [1302411, 30], [150996, 30], [46250, 6], [1599648, 30.058], [133138, 30], [32080, 4], [1184727, 30.058], [118743, 30], [56139, 7], [2044281, 30.058], [149660, 30], [2119075, 30], [148959, 30], [2850807, 30.058], [174313, 30], [44614, 5], [1996230, 30.058], [148989, 30], [2952485, 30], [134544, 30], [143452, 30], [36189, 4], [1543594, 30.058], [136909, 30], [1328447, 30], [149707, 30]]) NOTICE_VIDEOS.set(bytes, (NOTICE_VIDEOS.get(bytes) || []).concat(dur));
    const NOTICE_LENGTHS = [...new Set([].concat(...NOTICE_VIDEOS.values()))];
    const noticeLength = (dur) => NOTICE_LENGTHS.some((d) => Math.abs(d - dur) < 0.05);
    const onList = (bytes, dur) => (NOTICE_VIDEOS.get(bytes) || []).some((d) => Math.abs(d - dur) < 0.05);
    function openFile(v) {
      const api = v && v.id === BRIDGE ? mpvAPI() : null;
      if (!api) return null;
      let bytes = NaN, dur = NaN;
      try {
        bytes = Number(api.getProperty("file-size"));
        dur = Number(api.getProperty("duration"));
      } catch (e) {
      }
      return { bytes: bytes > 0 ? bytes : null, dur: dur > 0 ? Math.round(dur * 1e3) / 1e3 : null };
    }
    const webSizes = /* @__PURE__ */ new Map();
    async function askSize(seg) {
      const st = await decodeStream(seg);
      let u = null;
      try {
        u = st && typeof st.url === "string" ? new URL(st.url) : null;
      } catch (e) {
      }
      if (!u || u.protocol !== "https:") return 0;
      const ctx = await coreState("ctx");
      const set = ctx && ctx.profile && ctx.profile.settings;
      const base = String(set && set.streamingServerUrl || "http://127.0.0.1:11470/").replace(/\/*$/, "/");
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 2e3);
      try {
        const r = await fetch(base + "proxy/d=" + encodeURIComponent(u.origin) + u.pathname + u.search, { headers: { Range: "bytes=0-0" }, signal: ac.signal });
        const m = /\/(\d+)\s*$/.exec(r.headers.get("content-range") || "");
        return m ? Number(m[1]) : r.status === 200 ? Number(r.headers.get("content-length")) || 0 : 0;
      } catch (e) {
        return 0;
      } finally {
        clearTimeout(t);
        ac.abort();
      }
    }
    function noticeVideo(v) {
      if (!v || !isPlayer()) return false;
      const f = openFile(v);
      if (f) {
        if (!f.dur) return null;
        return !!f.bytes && onList(f.bytes, f.dur);
      }
      const dur = v.duration;
      if (!(dur > 0 && isFinite(dur))) return null;
      if (!noticeLength(dur)) return false;
      const seg = streamSeg(location.hash), id = seg + "|" + dur;
      if (!webSizes.has(id)) {
        if (webSizes.size > 20) webSizes.clear();
        webSizes.set(id, null);
        askSize(seg).then((n2) => webSizes.set(id, n2), () => webSizes.set(id, 0));
      }
      const n = webSizes.get(id);
      return n === null ? null : n > 0 && onList(n, dur);
    }
    function fmt(sec) {
      sec = Math.max(0, Math.floor(sec || 0));
      const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
      return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0");
    }
    const expectedPos = (now) => S.rs ? expectedAt(S.rs, now) : 0;
    let load = null;
    const loadTimes = learned("stremiosync-load-time");
    const MAX_EARLY_MS = 1e4;
    const loadOf = (vis) => load && load.key === vis.key && load.opened === vis.openedAt ? load : null;
    function startDecision() {
      const key = mediaKey(), now = Date.now(), vis = currentVisit();
      const rk = S.room && S.room.media && S.room.media.key;
      const controlled = !!(key && inRoom() && S.rs && rk && rk === key);
      const show = (k) => String(k || "").split("/").slice(0, 2).join("/");
      const nextOfRoom = !!(rk && key && rk !== key && !key.startsWith("stream:") && show(rk) === show(key));
      const holdStart = !controlled && !!key && roomWait() === "everyone" && (isHost() || nextOfRoom);
      load = { key, opened: vis.openedAt, at: now, t0: Clock.mono(), controlled, holdStart, pos: controlled ? Math.max(0, expectedPos(Clock.mono())) : null, paused: controlled ? !!S.rs.paused : null, intended: null };
      const lead = controlled && !S.rs.paused && !S.rs.hold && clockTrusted() ? Math.min(loadTimes.max("open", 0) + startLags.peak(0), MAX_EARLY_MS) : 0;
      if (lead > 0) {
        load.pos = Math.ceil(load.pos + lead / 1e3 * (S.rs.rate || 1));
        load.paused = true;
        load.early = { seq: S.rs.seq };
      }
      note(load.early ? "Stremio starts the room's title → loading it at " + fmt(load.pos) + ", " + (load.pos - expectedPos(Clock.mono())).toFixed(1) + " s ahead of the room (how long your loads take, to the next whole second), to start when the room gets there" : controlled ? "Stremio starts the room's title → starting it at " + fmt(load.pos) + (load.paused ? ", paused" : ", playing") : holdStart ? "Stremio starts " + (isHost() ? "your new title" : "the show's next episode") + " → at its own start, paused until everyone has loaded" : "Stremio starts " + (key || "a stream") + " → left as Stremio intends");
      return load;
    }
    const MEDIA = window.HTMLMediaElement && HTMLMediaElement.prototype;
    const rawTime = MEDIA && Object.getOwnPropertyDescriptor(MEDIA, "currentTime");
    const preload = (el) => el instanceof HTMLVideoElement && el.id !== "stremio-shell-bridge-video" && isPlayer() && !el.getAttribute("src") && el.readyState === 0;
    if (rawTime && rawTime.set) {
      Object.defineProperty(MEDIA, "currentTime", {
        configurable: true,
        enumerable: rawTime.enumerable,
        get: rawTime.get,
        set(t) {
          if (!alive) {
            rawTime.set.call(this, t);
            return;
          }
          if (preload(this)) {
          } else if (inPlayerFix) {
            if (this === getVideo()) note("the player moved itself", fmt(rawTime.get.call(this)), "→", fmt(Number(t)), "to get past a stall: not a skip");
          } else if (ctl && !inStremioCommand && !ourCommand && !ourTimeWrite && this === getVideo() && !otherPluginSeek(Number(t))) return;
          rawTime.set.call(this, t);
        }
      });
    }
    let inPlayerFix = 0;
    function wrapGapController(gc) {
      const proto = gc && typeof gc === "object" ? Object.getPrototypeOf(gc) : null;
      if (!proto || typeof proto.poll !== "function" || proto.poll.__stremiosync) return false;
      const poll = proto.poll;
      const wrapped = function() {
        if (!alive) return poll.apply(this, arguments);
        inPlayerFix++;
        try {
          return poll.apply(this, arguments);
        } finally {
          inPlayerFix--;
        }
      };
      wrapped.__stremiosync = true;
      proto.poll = wrapped;
      _wrappedProtos.push([proto, "poll", poll, wrapped]);
      return true;
    }
    (function armGapTrap() {
      const P = Object.prototype;
      if (Object.getOwnPropertyDescriptor(P, "gapController")) return;
      gapTrapSetter = function(first) {
        let cur = first;
        Object.defineProperty(this, "gapController", {
          configurable: true,
          enumerable: true,
          get() {
            return cur;
          },
          set(x) {
            cur = x;
            if (alive && wrapGapController(x)) delete P.gapController;
          }
        });
        if (alive && wrapGapController(first)) delete P.gapController;
      };
      Object.defineProperty(P, "gapController", { configurable: true, enumerable: false, get() {
        return void 0;
      }, set: gapTrapSetter });
    })();
    let ourShellMessage = false;
    function noteShellOut(data) {
      if (!mpvShell) return;
      let msg;
      try {
        msg = typeof data === "string" ? JSON.parse(data) : data;
      } catch (e) {
        return;
      }
      if (msg && msg.type === 6 && Array.isArray(msg.args)) mpvShell.noteOut(msg.args[0], msg.args[1]);
    }
    let pausedLoad = false, pausedFile = false;
    function startsPaused(on) {
      pausedLoad = on;
      pausedFile = false;
    }
    function rewriteShellMessage(data) {
      let msg;
      try {
        msg = typeof data === "string" ? JSON.parse(data) : data;
      } catch (e) {
        return data;
      }
      if (!msg || msg.type !== 6 || !Array.isArray(msg.args)) return data;
      const [action, payload] = msg.args;
      if (action === "mpv-command" && Array.isArray(payload) && payload[0] === "loadfile") {
        pausedFile = pausedLoad;
        pausedLoad = false;
        return data;
      }
      if (pausedFile && !inStremioCommand && !ourCommand && action === "mpv-set-prop" && Array.isArray(payload) && payload[0] === "pause" && payload[1] === false) {
        pausedFile = false;
        note("Stremio's mpv player plays every file it loads → kept paused, as the room starts it");
        const out = { ...msg, args: [action, ["pause", true]] };
        return typeof data === "string" ? JSON.stringify(out) : out;
      }
      if (inStremioCommand || ourCommand || !ctlActive()) return data;
      const seekTo = action === "mpv-command" && Array.isArray(payload) && payload[0] === "seek" && /absolute/.test(String(payload[2] || "")) ? Number(payload[1]) : action === "mpv-set-prop" && Array.isArray(payload) && payload[0] === "time-pos" ? Number(payload[1]) : NaN;
      if (isFinite(seekTo)) return otherPluginSeek(seekTo) ? data : null;
      return data;
    }
    let ctl = null, ctlDispatch = null, ourCommand = false, inStremioCommand = false, ourTimeWrite = false;
    let loadedAt = 0;
    const stremioWants = { speed: null };
    const savedSpeed = async () => {
      const p = await coreState("player");
      const x = p && p.streamState && p.streamState.playbackSpeed;
      return typeof x === "number" ? x : null;
    };
    const ctlActive = () => !!ctl && isPlayer();
    const startApplied = (d) => {
      if (d && d.controlled && !d.paused && S.rs && clockTrusted()) positionedSeq = S.rs.seq;
    };
    const playerSays = /* @__PURE__ */ new WeakMap();
    const openedNow = () => {
      currentVisit();
      return opened;
    };
    function tellRoomSpeed(obj) {
      const on = obj.on;
      obj.on = function(name, fn) {
        if ((name === "propChanged" || name === "propValue") && typeof fn === "function") {
          const heard = fn;
          fn = function(prop, val) {
            return heard.call(this, prop, prop === "playbackSpeed" && roomPace() ? S.rs.rate || 1 : val);
          };
        }
        return on.call(this, name, fn);
      };
    }
    let volumeNow = null;
    function listenTo(obj, fn) {
      if (playerSays.has(obj)) return;
      const s = { opened: openedNow(), loaded: null, ended: null, player: null };
      playerSays.set(obj, s);
      const prop = (name, val) => {
        if (name === "loaded") {
          s.loaded = val === true;
          if (!s.loaded) s.ended = null;
          else s.failed = null;
        }
        if (obj !== ctl) return;
        if (name === "volume" && typeof val === "number" && isFinite(val)) volumeNow = { volume: val, muted: !!(volumeNow && volumeNow.muted) };
        if (name === "muted" && typeof val === "boolean") volumeNow = { volume: volumeNow ? volumeNow.volume : 100, muted: val };
      };
      try {
        tellRoomSpeed(obj);
        obj.on("propValue", prop);
        obj.on("propChanged", prop);
        obj.on("ended", () => {
          const v = getVideo();
          s.ended = { pos: v ? posOf(v) : 0 };
          if (obj === ctl) note("Stremio's player says the title ended");
        });
        obj.on("implementationChanged", (m) => {
          s.player = m && typeof m.name === "string" ? m.name : null;
          if (obj === ctl && s.player) note("Stremio plays this stream with its " + s.player);
        });
        obj.on("error", (e) => {
          if (e && e.critical) s.failed = s.opened;
          if (obj === ctl) note("Stremio's player couldn't play the stream" + (e && e.message ? ": " + e.message : "") + (e && e.critical ? " (it gave up)" : ""));
        });
      } catch (e) {
        log.error("couldn't listen to Stremio's player:", e);
        return;
      }
      for (const name of ["loaded", "volume", "muted"]) try {
        fn.call(obj, { type: "observeProp", propName: name });
      } catch (e) {
      }
    }
    function stremioLoaded() {
      if (!isPlayer()) return null;
      const o = openedNow(), s = ctl && playerSays.get(ctl);
      if (s && s.opened === o) return s.loaded === true;
      return !ctl && Date.now() - o.at > 3e3 ? null : false;
    }
    const UNDRIVABLE = /^(ChromecastSenderVideo|YouTubeVideo|YouTubeIFrameVideo)$/;
    function stremioCantDrive() {
      const s = isPlayer() && ctl && playerSays.get(ctl);
      return !!(s && s.player && UNDRIVABLE.test(s.player));
    }
    function stremioFailed() {
      const s = isPlayer() && ctl && playerSays.get(ctl);
      return !!(s && s.failed && s.failed === openedNow() && !s.loaded);
    }
    function stremioEnded(v) {
      const s = ctl && playerSays.get(ctl);
      if (!s || s.opened !== openedNow()) return null;
      return !!s.ended && posOf(v) >= s.ended.pos - 1;
    }
    function adoptController(obj, fn) {
      if (fn && fn.__stremiosyncOrig) {
        ctl = obj;
        ctlDispatch = fn.__stremiosyncOrig;
        listenTo(obj, ctlDispatch);
        return;
      }
      listenTo(obj, fn);
      ctl = obj;
      ctlDispatch = fn;
      const wrapped = function(action, options) {
        if (!alive) return fn.call(this, action, options);
        return gateCommand(this, action, options, fn);
      };
      wrapped.__stremiosyncOrig = fn;
      Object.defineProperty(obj, "dispatch", { configurable: true, writable: true, enumerable: true, value: wrapped });
      note("Stremio's player controller found: its commands go through the room's rules in a room");
    }
    const isController = (obj, fn) => !!obj && typeof obj.on === "function" && typeof fn === "function" && /setProp/.test(String(fn)) && /commandName|command/.test(String(fn));
    let disarmTrap = () => {
    };
    function armControllerTrap() {
      const P = Object.prototype;
      if (Object.getOwnPropertyDescriptor(P, "dispatch")) return;
      const disarm = disarmTrap = () => {
        disarmTrap = () => {
        };
        const d = Object.getOwnPropertyDescriptor(P, "dispatch");
        if (d && d.set === trapSet) delete P.dispatch;
      };
      function trapSet(fn) {
        Object.defineProperty(this, "dispatch", { configurable: true, writable: true, enumerable: true, value: fn });
        if (!inStremioCommand && isController(this, fn)) {
          disarm();
          adoptController(this, fn);
        }
      }
      Object.defineProperty(P, "dispatch", { configurable: true, enumerable: false, get() {
        return void 0;
      }, set: trapSet });
    }
    function findController() {
      const root2 = document.querySelector('[class*="player-container"]');
      if (!root2) return null;
      const seen = /* @__PURE__ */ new Set();
      for (const el of [root2, ...root2.querySelectorAll("*")]) {
        const k = Object.keys(el).find((x) => x.startsWith("__reactFiber$"));
        if (!k) continue;
        for (let f = el[k]; f && !seen.has(f); f = f.return) {
          seen.add(f);
          for (let h = f.memoizedState; h && typeof h === "object" && "next" in h; h = h.next) {
            const st = h.memoizedState, c = st && typeof st === "object" && "current" in st ? st.current : null;
            if (c && typeof c.dispatch === "function" && typeof c.destroy === "function" && typeof c.on === "function") return c;
          }
        }
      }
      return null;
    }
    function syncController() {
      if (!isPlayer()) {
        ctl = null;
        ctlDispatch = null;
        disarmTrap();
        return;
      }
      const c = findController();
      if (c && c !== ctl) {
        disarmTrap();
        adoptController(c, c.dispatch);
      }
    }
    onGlobal(window, "hashchange", () => {
      if (!alive) return;
      ctl = null;
      ctlDispatch = null;
      if (!isPlayer()) {
        disarmTrap();
        return;
      }
      const c = findController();
      if (c && c.dispatch && c.dispatch.__stremiosyncOrig) adoptController(c, c.dispatch);
      armControllerTrap();
    });
    if (isPlayer()) setTimeout(() => { if (alive) syncController(); }, 0);
    function stremioCommand(propName, propValue) {
      if (!ctlActive() || !ctlDispatch) return false;
      ourCommand = true;
      try {
        ctlDispatch.call(ctl, { type: "setProp", propName, propValue });
      } catch (e) {
        log.error("a player command failed:", e);
      } finally {
        ourCommand = false;
      }
      return true;
    }
    const roomGate = () => inRoom() && !!S.rs && sameMedia();
    function gateCommand(self, action, options, orig) {
      let called = false;
      const pass = (a) => {
        called = true;
        const was = inStremioCommand;
        inStremioCommand = true;
        try {
          return orig.call(self, a, options);
        } finally {
          inStremioCommand = was;
        }
      };
      if (ourCommand || inStremioCommand || !action || typeof action !== "object") return pass(action);
      try {
        if (action.type === "command" && action.commandName === "load") {
          const s = playerSays.get(self);
          if (s) {
            s.opened = openedNow();
            s.loaded = false;
            s.ended = null;
          }
          volumeNow = null;
          loadedAt = Date.now();
          pending.pos = null;
          positionedSeq = null;
          return pass(startCommand(action));
        }
        if (action.type !== "setProp") return pass(action);
        const name = action.propName, val = action.propValue;
        if (name === "playbackSpeed") {
          const first = !!loadedAt;
          loadedAt = 0;
          if (!first) {
            stremioWants.speed = val;
            if (!roomGate()) return pass(action);
            const r = userRate(val, getVideo());
            return pass(r === null || r === val ? action : Object.assign({}, action, { propValue: r }));
          }
          const restored = savedSpeed().then((x) => x !== null && Math.abs(x - val) < 1e-3, () => false);
          if (!roomGate()) {
            restored.then((r) => {
              if (!r) stremioWants.speed = val;
            });
            return pass(action);
          }
          restored.then((r) => {
            if (!roomGate()) {
              stremioCommand("playbackSpeed", val);
              return;
            }
            if (!r) stremioWants.speed = val;
            const x = r ? S.rs.rate || 1 : userRate(val, getVideo());
            stremioCommand("playbackSpeed", x === null ? val : x);
          });
          return void 0;
        }
        if (name !== "paused" && name !== "time") return pass(action);
        if (!roomGate()) return pass(action);
        const v = getVideo();
        if (!v || noticeVideo(v) === true) return pass(action);
        if (hostLocked()) {
          note("your", name === "time" ? "seek" : val ? "pause" : "play", "does nothing: the room waits for its host");
          return void 0;
        }
        if (name === "paused") {
          const type = val ? "pause" : "play";
          if (startPending(v, type)) {
            if (!canControl()) {
              note("your pause refused: only the host controls playback");
              toast("Only the host controls playback", true);
              return void 0;
            }
            note("you pressed pause while the room was still starting" + (S.rs.hold ? " after the skip" : ""));
            localAction("pause", v, { pos: S.rs.pos, viaStremio: true });
            pending.paused = true;
            pending.pausedAt = Date.now();
            return type === "pause" ? pass(action) : void 0;
          }
          if (waitLocked()) {
            pulseWait();
            note("your", type, "does nothing: the room is waiting");
            return void 0;
          }
          if (catchingUp()) {
            catchupHalted = type === "pause";
            note(catchupHalted ? "you paused your catch-up: the room keeps waiting for you" : "you went on with your catch-up");
            return pass(action);
          }
          if (type === "play" && v.paused && !S.rs.paused && !S.rs.hold && S.rs.at > Clock.mono() && !(S.rs.prev > 0)) {
            note("you pressed play: the room is starting anyway");
            return void 0;
          }
          if (!canControl()) {
            note("your", type, "refused: only the host controls playback");
            toast("Only the host controls playback", true);
            return void 0;
          }
          const playing = !S.rs.paused || catchingUp();
          if (type === "play" === playing) return pass(action);
          note("you pressed", type);
          const r = localAction(type, v, { viaStremio: true });
          if (r && (r.held || r.runOn)) return void 0;
          pending.paused = !!val;
          pending.pausedAt = Date.now();
          return pass(action);
        }
        if (!canControl()) {
          note("your seek refused: only the host controls playback");
          toast("Only the host controls playback", true);
          return void 0;
        }
        const pos = Math.max(0, Number(val) || 0) / 1e3;
        note("you skipped to", fmt(pos));
        pending.pos = pos;
        pending.posAt = Date.now();
        localAction("seek", v, { pos, viaStremio: true });
        return pass(action);
      } catch (e) {
        if (called) throw e;
        log.error("couldn't check a player action, letting it through:", e);
        return pass(action);
      }
    }
    function startCommand(action) {
      const d = startDecision();
      const args = action.commandArgs || {};
      startsPaused(d.controlled && d.paused || d.holdStart);
      if (d.controlled) {
        note("Stremio loads the room's title → starting at " + fmt(d.pos) + (d.paused ? ", paused" : ", playing"));
        startApplied(d);
        return Object.assign({}, action, { commandArgs: Object.assign({}, args, { time: Math.round(d.pos * 1e3), autoplay: !d.paused }) });
      }
      if (typeof args.time === "number") d.intended = args.time / 1e3;
      if (d.holdStart) {
        return Object.assign({}, action, { commandArgs: Object.assign({}, args, { autoplay: false }) });
      }
      return action;
    }
    function otherPluginSeek(t) {
      if (!roomGate() || !isFinite(t)) return true;
      if (!canControl() || hostLocked()) {
        note("another plugin's seek refused:", hostLocked() ? "the room waits for its host" : "only the host controls playback");
        return false;
      }
      const pos = Math.max(0, t);
      note("another plugin skipped to", fmt(pos), "→ sent to the room");
      pending.pos = pos;
      pending.posAt = Date.now();
      const v = getVideo();
      if (v) localAction("seek", v, { pos, viaStremio: true });
      return true;
    }
    let gateWas = false;
    function syncHandover() {
      const now = ctlActive() && roomGate();
      if (gateWas && !now && ctlActive() && stremioWants.speed !== null) {
        const v = getVideo();
        if (v && Math.abs(realRate(v) - stremioWants.speed) > 1e-3) {
          note("the room let go: back to the speed Stremio asked for");
          stremioCommand("playbackSpeed", stremioWants.speed);
        }
      }
      gateWas = now;
    }
    function sendShell(action, payload) {
      const ipc = window.ipc;
      if (!ipc || typeof ipc.postMessage !== "function") return;
      if (mpvShell) mpvShell.noteOut(action, payload);
      ourShellMessage = true;
      try {
        ipc.postMessage(JSON.stringify({ type: 6, args: [action, payload] }));
      } catch (e) {
      } finally {
        ourShellMessage = false;
      }
    }
    function wrapShellChannel() {
      if (!alive) return;
      [[window.ipc, "postMessage"], [window.qt && window.qt.webChannelTransport, "send"], [window.chrome && window.chrome.webview, "postMessage"]].forEach(([obj, name]) => {
        if (!obj || typeof obj[name] !== "function" || obj[name].__stremiosync) return;
        const orig = obj[name];
        const wrapped = function(data) {
          if (!alive) return orig.call(this, data);
          if (!ourShellMessage) noteShellOut(data);
          const out = ourShellMessage ? data : rewriteShellMessage(data);
          if (out === null) return void 0;
          return orig.call(this, out);
        };
        wrapped.__stremiosync = true;
        try {
          obj[name] = wrapped;
          _wrappedShellChannels.push([obj, name, orig, wrapped]);
        } catch (e) {
        }
      });
    }
    wrapShellChannel();
    onGlobal(window, "hashchange", wrapShellChannel);
    addInterval(() => {
      if (isPlayer() || inRoom()) wrapShellChannel();
    }, 15e3);
    let lastSeekFix = 0, last = null;
    let positionedSeq = null, rdySent = null, lastPicking = false, lastCantPlay = false;
    let curKey = "", sentKey = null, titleSent = "", warnedKey = null, lastStatus = 0;
    const hooked = /* @__PURE__ */ new WeakSet();
    let followPending = false, followOnWelcome = false;
    let visit = { key: null, since: 0, joined: false, settled: false };
    let pending = { paused: null, pausedAt: 0, pos: null, posAt: 0 };
    function sameMedia() {
      const rk = S.room && S.room.media && S.room.media.key, key = mediaKey();
      return !!key && (rk === key || !rk && isHost());
    }
    const BRIDGE = "stremio-shell-bridge-video";
    const mpvSays = (v) => v.id === BRIDGE && !!mpvShell && mpvShell.active;
    const readyOf = (v) => !v || stremioLoaded() === false ? 0 : mpvSays(v) ? mpvShell.readyState : typeof v.readyState === "number" ? v.readyState : 4;
    const seekingOf = (v) => !!v && (!!v.seeking || mpvSays(v) && mpvShell.seeking);
    const betweenStreams = (v) => !!v && (stremioLoaded() === false || typeof HTMLMediaElement !== "undefined" && v instanceof HTMLMediaElement && v.id !== BRIDGE && (!v.currentSrc || v.readyState === 0));
    function atEnd(v) {
      if (!v) return false;
      const said = stremioEnded(v);
      if (said !== null) return said;
      return v.ended === true && !(v.id === BRIDGE && mpvShell && mpvShell.endReason !== "eof") || v.paused && v.duration > 0 && isFinite(v.duration) && (v.currentTime || 0) >= v.duration - 0.5;
    }
    const pastEnd = (v, pos) => !!v && v.duration > 0 && isFinite(v.duration) && pos >= v.duration - 0.5;
    function maybeFollow() {
      if (!followPending || !settings.autoFollow || isHost() || !S.room || !S.room.media) return;
      const key = S.room.media.key, page2 = titlePage(key);
      if (!page2) return;
      followPending = false;
      if (mediaKey() === key || onTitlePage(key)) return;
      openTitle(key);
    }
    async function addonsKnow(key) {
      try {
        const core = stremioCore();
        if (!core) return null;
        const ctx = await core.getState("ctx");
        const addons = ctx && ctx.profile && ctx.profile.addons;
        if (!Array.isArray(addons)) return null;
        const type = key.split("/")[0], id = decodeURIComponentSafe(key.split("/")[1] || "");
        const fits = (types, prefixes) => Array.isArray(types) && types.includes(type) && (!Array.isArray(prefixes) || prefixes.some((x) => id.startsWith(x)));
        return addons.some((a) => {
          const m = a && a.manifest;
          return !!m && Array.isArray(m.resources) && m.resources.some((r) => r === "meta" ? fits(m.types, m.idPrefixes) : !!r && r.name === "meta" && fits(r.types || m.types, r.idPrefixes || m.idPrefixes));
        });
      } catch (e) {
        return null;
      }
    }
    let opening = null, lastFollow = false;
    function openTitle(key, play) {
      const page2 = titlePage(key);
      if (!page2 || opening === key) return;
      opening = key;
      addonsKnow(key).then((known) => {
        opening = null;
        if (!S.room || !S.room.media || S.room.media.key !== key || mediaKey() === key) return;
        if (known === false) titleUnknown(key, true);
        else goOpenTitle(key, page2, play);
      });
    }
    function goOpenTitle(key, page2, play) {
      const auto = play || settings.autoSource;
      if (S.open) toggle();
      noteVolume();
      if (lastVolume) carryVolume = { ...lastVolume, key, until: Date.now() + 12e4 };
      pick = auto ? { key, since: Date.now(), firstLinkAt: 0, done: false } : null;
      arrivedFromRoom = { key, at: Date.now() };
      goToTitle(key, page2);
      const name = S.room && S.room.media && S.room.media.title || "the room's title";
      if (auto) showCover(key, name);
      else toast("Opening " + name + ": pick a source (the room's file is marked)");
    }
    let cover = null;
    let coverTimer = null;
    function showCover(key, name) {
      if (!uiBuilt) return;
      if (hostEl.parentNode !== document.documentElement) document.documentElement.appendChild(hostEl);
      const el = root.getElementById("cover");
      el.querySelector(".cover-title").textContent = name;
      el.querySelector(".cover-sub").textContent = "Finding the room's file in your sources…";
      el.hidden = false;
      el.classList.remove("leaving");
      cover = { key, since: Date.now() };
      if (!coverTimer) coverTimer = setInterval(syncCover, 200);
      const b = el.querySelector('[data-a="showsources"]');
      if (!b.__wired) {
        b.__wired = true;
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          if (pick) pick.done = true;
          hideCover("you asked to see the sources");
        });
      }
    }
    function hideCover(why) {
      if (!cover || !uiBuilt) return;
      cover = null;
      if (coverTimer) {
        clearInterval(coverTimer);
        coverTimer = null;
      }
      const el = root.getElementById("cover");
      el.classList.add("leaving");
      setTimeout(() => {
        if (!cover) {
          el.hidden = true;
          el.classList.remove("leaving");
        }
      }, 250);
      if (why) note("cover lifted: " + why);
    }
    function syncCover() {
      if (!cover) {
        if (coverTimer) { clearInterval(coverTimer); coverTimer = null; }
        return;
      }
      if (!inRoom()) return hideCover("you left the room");
      const h = location.hash;
      if (isPlayer()) return hideCover("the room's file is playing");
      if (!(h === "#/" || h === "" || onTitlePage(cover.key))) return hideCover("you went elsewhere");
      if (!pick || pick.key !== cover.key) return hideCover("the room moved on");
      if (Date.now() - cover.since > 2e4) {
        pick.done = true;
        toast("Your add-ons are taking long: pick a source to watch along");
        return hideCover("add-ons too slow");
      }
    }
    onGlobal(window, "keydown", (e) => {
      if (!alive) return;
      if (cover && e.key === "Escape" && e.isTrusted) {
        e.stopImmediatePropagation();
        e.preventDefault();
        if (pick) pick.done = true;
        hideCover("you asked to see the sources");
      }
    }, true);
    let titleNav = 0;
    const playerGone = async () => {
      if (isPlayer()) return false;
      const p = await coreState("player");
      return !(p && p.selected);
    };
    let following = null;
    function goToTitle(key, page2, retry) {
      const nav = ++titleNav;
      following = { key, since: Date.now() };
      const arrive = () => {
        if (nav !== titleNav) return;
        if (pick && pick.key === key) pick.since = Date.now();
        if (arrivedFromRoom && arrivedFromRoom.key === key) arrivedFromRoom.at = Date.now();
        location.hash = page2.slice(1);
        if (retry) return;
        setTimeout(async () => {
          if (nav !== titleNav || !onTitlePage(key)) return;
          const src = await readSources(key);
          if (nav !== titleNav || !onTitlePage(key) || src.links.length || src.answered) return;
          note("title page still without sources after 6 s → opening it again");
          goToTitle(key, page2, true);
        }, 6e3);
      };
      if (!isPlayer() && !retry) {
        arrive();
        return;
      }
      note(retry ? "reopening the title page" : "leaving the player first, then opening the title");
      location.hash = "/";
      const wait = async () => {
        if (nav !== titleNav) return;
        if (await playerGone()) {
          arrive();
          return;
        }
        setTimeout(wait, 100);
      };
      setTimeout(wait, 100);
    }
    let bootKey = null, opened = { key: null, at: 0 };
    onGlobal(window, "hashchange", () => {
      bootKey = null;
    });
    function currentVisit() {
      const key = mediaKey();
      if (visit.key !== key) {
        const rk = S.room && S.room.media && S.room.media.key;
        if (opened.key !== key) opened = { key, at: Date.now() };
        visit = { key, since: Date.now(), openedAt: opened.at, joined: !!(key && inRoom() && S.rs && rk === key), settled: false, atBoot: !!key && key === bootKey };
        pending = { paused: null, pausedAt: 0, pos: null, posAt: 0 };
        appliedRate = null;
        askedRate = null;
        if (key) note("entered", key, "→", visit.joined ? "the room's title" : "a title the room isn't on", S.rs ? "(room " + (S.rs.paused ? "paused" : "playing") + ")" : "");
      }
      return visit;
    }
    const isOurSeek = (t) => pending.pos !== null && Math.abs(t - pending.pos) < 3;
    const hostStarting = () => isHost() && !visit.joined && !visit.settled;
    function hostStartReady(v, vis) {
      if (betweenStreams(v) || atEnd(v) || seekingOf(v)) return false;
      const t = v.currentTime || 0;
      const L = loadOf(vis) && !load.controlled && load.at >= (S.sessionAt || 0) ? load : null;
      const intended = L && L.intended !== null ? L.intended : 0;
      if (L && L.holdStart) return readyOf(v) >= 3 && Math.abs(t - intended) < 1.5;
      if (L) return (readyOf(v) >= 3 || !v.paused) && t > intended - 1.5;
      if (vis.openedAt < (S.sessionAt || 0) || vis.atBoot) return readyOf(v) >= 3 || !v.paused;
      return !ctl && (readyOf(v) >= 3 || !v.paused);
    }
    function holdPaused(v) {
      const vis = currentVisit(), rk = S.room && S.room.media && S.room.media.key;
      if (v.paused || !vis.joined || !inRoom() || !S.rs || !S.rs.paused || rk !== vis.key) return;
      if (catchingUp() || pending.paused === false && Date.now() - pending.pausedAt < 3e3) return;
      note("play held (paused)");
      pending.paused = true;
      pending.pausedAt = Date.now();
      try {
        v.autoplay = false;
        v.pause();
      } catch (e) {
      }
    }
    let lastVolume = null, carryVolume = null;
    function noteVolume() {
      if (carryVolume || !inRoom() || !volumeNow || stremioLoaded() !== true) return;
      lastVolume = { ...volumeNow };
    }
    function restoreVolume() {
      const c = carryVolume;
      if (!c) return;
      if (Date.now() > c.until) {
        carryVolume = null;
        return;
      }
      if (mediaKey() !== c.key || stremioLoaded() !== true) return;
      carryVolume = null;
      if (volumeNow && volumeNow.volume === c.volume && volumeNow.muted === c.muted) return;
      if (!stremioCommand("volume", c.volume)) return;
      if (c.muted) stremioCommand("muted", true);
      if (volumeNow) note("kept your volume at " + c.volume + "%" + (c.muted ? ", muted" : "") + " (a new player opened for the room's title)");
    }
    const frames = /* @__PURE__ */ new WeakMap();
    function watchFrames(v) {
      if (frames.has(v) || typeof v.requestVideoFrameCallback !== "function") return;
      frames.set(v, null);
      const onFrame = (now, md) => {
        frames.set(v, { media: md.mediaTime, at: typeof md.presentationTime === "number" ? md.presentationTime : now, moving: !v.paused && !v.seeking });
        try {
          v.requestVideoFrameCallback(onFrame);
        } catch (e) {
        }
      };
      try {
        v.requestVideoFrameCallback(onFrame);
      } catch (e) {
      }
    }
    const reported = /* @__PURE__ */ new WeakMap();
    function noteReport(v) {
      try {
        const t = v.currentTime || 0, r = reported.get(v), moving = !v.paused && !seekingOf(v) && readyOf(v) >= 3;
        if (!r || t !== r.t || r.moving !== moving) reported.set(v, { t, at: performance.now(), moving });
      } catch (e) {
      }
    }
    const mpvAPI = () => {
      const a = window.StremioEnhancedAPI;
      return a && typeof a.getProperty === "function" ? a : null;
    };
    let mpvPos = null;
    function mpvTime(v) {
      const api = v.id === BRIDGE ? mpvAPI() : null;
      if (!api) return null;
      const now = performance.now(), seeking = seekingOf(v), playing = !v.paused && !seeking && readyOf(v) >= 3;
      const state = (v.paused ? "p" : "") + (seeking ? "s" : "") + (playing ? "r" : "");
      if (!mpvPos || mpvPos.v !== v || mpvPos.state !== state || now - mpvPos.at > (playing ? 50 : 250)) {
        let t = NaN;
        try {
          t = Number(api.getProperty("time-pos"));
        } catch (e) {
        }
        mpvPos = Number.isFinite(t) ? { v, t, at: now, playing, state } : null;
        if (!mpvPos) return null;
      }
      return mpvPos.playing ? mpvPos.t + (now - mpvPos.at) / 1e3 * realRate(v) : mpvPos.t;
    }
    function posOf(v) {
      const m = mpvTime(v);
      if (m !== null) return m;
      const f = frames.get(v);
      if (f && f.moving && !v.paused && !v.seeking) {
        const age = performance.now() - f.at;
        if (age >= 0 && age < 250) return f.media + age / 1e3 * realRate(v);
      }
      noteReport(v);
      const t = v.currentTime || 0, r = reported.get(v);
      if (r && r.moving && r.t === t) {
        const age = performance.now() - r.at;
        if (age >= 0 && age < 1e3) return t + age / 1e3 * realRate(v);
      }
      return t;
    }
    function hook(v) {
      if (hooked.has(v)) return;
      hooked.add(v);
      watchFrames(v);
      v.addEventListener("timeupdate", () => noteReport(v));
      for (const n of ["seeked", "loadeddata"]) v.addEventListener(n, () => loaded.add(v));
      v.addEventListener("playing", () => loaded.delete(v));
      if (v.paused) loaded.add(v);
      v.addEventListener("waiting", () => {
        loadingAt = Clock.mono();
      });
      if (v.id === BRIDGE || typeof v.requestVideoFrameCallback !== "function") {
        const sample = () => {
          if (!v.isConnected) return;
          noteReport(v);
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }
      guardRate(v);
      v.addEventListener("play", () => holdPaused(v));
      v.addEventListener("playing", () => holdPaused(v));
      const kick = () => setTimeout(tick, 0);
      ["play", "pause", "seeked"].forEach((e) => v.addEventListener(e, kick));
    }
    trackObserver(new MutationObserver((records) => {
      if (!alive || !isPlayer()) return;
      for (const r of records) for (const n of r.addedNodes) {
        const vids = n.nodeName === "VIDEO" ? [n] : n.querySelectorAll ? n.querySelectorAll("video") : [];
        for (const v of vids) {
          if (v.id === "stremio-shell-bridge-video") continue;
          const vis = currentVisit();
          if (vis.joined && S.rs && S.rs.paused) {
            try {
              v.autoplay = false;
            } catch (e) {
            }
          }
          holdPaused(v);
          setTimeout(() => {
            if (alive && v.isConnected && v.id !== "stremio-shell-bridge-video") hook(v);
          }, 0);
        }
      }
    })).observe(document.documentElement, { childList: true, subtree: true });
    function applyPlay(v, shouldPause) {
      pending.paused = !!shouldPause;
      pending.pausedAt = Date.now();
      if (shouldPause && !v.paused) stopProbe = { v, t0: Clock.mono(), p0: posOf(v), r: realRate(v) || 1 };
      if (stremioCommand("paused", !!shouldPause)) return;
      try {
        if (shouldPause) v.pause();
        else {
          const p = v.play();
          if (p && p.catch) p.catch(() => {
          });
        }
      } catch (e) {
      }
    }
    function applySeek(v, pos) {
      note("seeking your player", fmt(v.currentTime || 0), "→", fmt(pos), "(room position)");
      pending.pos = Math.max(0, pos);
      pending.posAt = Date.now();
      lastSeekFix = Date.now();
      positionedSeq = S.rs ? S.rs.seq : null;
      if (stremioCommand("time", Math.round(Math.max(0, pos) * 1e3))) return;
      ourTimeWrite = true;
      try {
        v.currentTime = Math.max(0, pos);
      } catch (e) {
      } finally {
        ourTimeWrite = false;
      }
    }
    function enforce(fromServer) {
      const v = getVideo();
      if (!v || !S.rs || !inRoom() || !sameMedia()) return;
      currentVisit();
      if (hostStarting() || !clockTrusted()) return;
      if (betweenStreams(v) || atEnd(v)) return;
      const now = Clock.mono();
      const exp = expectedPos(now);
      if (pastEnd(v, exp)) return;
      if (catchingUp()) {
        catchUpTo(v, S.rs.pos);
        return;
      }
      catchupHalted = false;
      if (earlyStart(v, now, exp)) return;
      noteFrame(v, now);
      checkLag(v, now);
      checkStartLag(v, now);
      checkStopLag(v, now);
      if (S.rs.paused && !v.paused) {
        const left = stopMoment(v, now) - stopLagOf(v) - now;
        if (left > 20) {
          awaitStop(v, now, now + left);
          return;
        }
      }
      if (!S.rs.paused && startedSeq !== S.rs.seq && !(S.rs.prev > 0)) {
        const startAt = S.rs.at + (v.paused ? startShift(v) - startLagOf(v) : 0);
        if (startAt > now + 2) {
          awaitStart(v, now, startAt);
          return;
        }
        startedSeq = S.rs.seq;
        if (v.paused) startProbe = { v, k: startKind(v), t0: now, p0: posOf(v) };
      }
      if (v.paused !== !!S.rs.paused) applyPlay(v, !!S.rs.paused);
      const seekUnderway = pending.pos !== null && Date.now() - pending.posAt < 5e3 && Math.abs(pending.pos - exp) < 1;
      const drift = seekUnderway ? 0 : posOf(v) - exp;
      const buffering = !v.paused && readyOf(v) < 3;
      const bigLimit = S.rs.paused ? carried() ? Infinity : pausedLimit(v) : positionedSeq === S.rs.seq ? Math.max(1, catchupAt() + 2) : 1;
      const base = paceNow(v, now);
      const loadingGap = !S.rs.paused && positionedSeq === S.rs.seq && drift < 0 && -drift <= jumpLimit();
      const roomWaitsForMe = !S.rs.paused && positionedSeq === S.rs.seq && drift < 0 && maxDiffNow() > 0 && -drift > maxDiffNow() && !(S.room && S.room.excused || []).includes(S.you);
      if (roomWaitsForMe) {
        catchup(v, drift, now, base);
        return;
      }
      if (Math.abs(drift) > bigLimit && !loadingGap && (fromServer || Date.now() - lastSeekFix > 2500) && !(buffering && !fromServer)) {
        applySeek(v, exp);
        catchupOff(v);
      } else {
        if (Math.abs(drift) <= bigLimit && !seekUnderway) positionedSeq = S.rs.seq;
        catchup(v, S.rs.paused || buffering ? 0 : drift, now, base);
      }
      const pace2 = paceNow(v, now);
      if (pace2 !== S.rs.rate) awaitRate(v, now);
      if (!nudged && Math.abs(realRate(v) - pace2) > 1e-3) roomRate(v, pace2, now);
    }
    let earlyTimer = null;
    function earlyStart(v, now, exp) {
      const L = loadOf(currentVisit()), e = L && L.early;
      if (!e || e.done) return false;
      const gap = posOf(v) - exp;
      if (S.rs.seq !== e.seq || S.rs.paused || !v.paused || gap <= 0.05) {
        e.done = true;
        note("loading ahead: " + (S.rs.seq !== e.seq ? "the room moved" : S.rs.paused ? "the room paused" : !v.paused ? "the player started by itself" : "loaded " + (0.05 - gap).toFixed(2) + " s too late") + ", placed with the room instead");
        return false;
      }
      if (readyOf(v) < 3 || seekingOf(v)) return true;
      const at = now + gap / (S.rs.rate || 1) * 1e3 - startLagOf(v);
      if (earlyTimer && Math.abs(earlyTimer.at - at) < 20) return true;
      if (earlyTimer) clearTimeout(earlyTimer.id);
      earlyTimer = { at, id: setTimeout(() => {
        earlyTimer = null;
        if (e.done || !S.rs || S.rs.seq !== e.seq || S.rs.paused) return;
        e.done = true;
        const p = getVideo();
        if (p && p.paused) {
          positionedSeq = S.rs.seq;
          startedSeq = S.rs.seq;
          startProbe = { v: p, k: startKind(p), t0: Clock.mono(), p0: posOf(p) };
          applyPlay(p, false);
          note("the room reached where we loaded: started with it");
        }
        enforce(false);
      }, Math.max(0, at - now)) };
      return true;
    }
    const pausedLimit = (v) => v.id === BRIDGE || v === mpvShell ? 0.1 : 0.4;
    let startTimer = null, startedSeq = null;
    function awaitStart(v, now, at) {
      if (!v.paused) applyPlay(v, true);
      if (!carried() && Math.abs(posOf(v) - S.rs.pos) > pausedLimit(v)) applySeek(v, S.rs.pos);
      const seq = S.rs.seq;
      if (startTimer && startTimer.seq === seq && Math.abs(startTimer.at - at) < 20) return;
      const off = at + startLagOf(v) - S.rs.at;
      if (Math.abs(off) >= 20) note("starting", (Math.abs(off) / 1e3).toFixed(2), "s", off > 0 ? "after" : "before", "the room, to close our gap");
      if (startTimer) clearTimeout(startTimer.id);
      startTimer = { seq, at, id: setTimeout(() => {
        startTimer = null;
        if (!S.rs || S.rs.paused || S.rs.seq !== seq) return;
        startedSeq = seq;
        const p = getVideo();
        if (p && p.paused) {
          const k = startKind(p);
          applyPlay(p, false);
          startProbe = { v: p, k, t0: Clock.mono(), p0: posOf(p) };
          note("started together with the room");
        }
        enforce(false);
      }, Math.max(0, at - now)) };
    }
    function learned(key) {
      let m = {};
      try {
        m = JSON.parse(localStorage.getItem(key)) || {};
      } catch (e) {
      }
      const of = (k) => [].concat(m[k] === void 0 ? [] : m[k]).filter((n) => typeof n === "number" && isFinite(n) && n >= 0);
      return {
        get(k, def) {
          const a = of(k).sort((x, y) => x - y), h = a.length >> 1;
          return !a.length ? def : Math.round(a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2);
        },
        // the slowest of the last 5
        max: (k, def) => of(k).length ? Math.max(...of(k)) : def,
        // the largest median of any kind
        peak(def) {
          const all = Object.keys(m).map((k) => this.get(k, 0));
          return all.length ? Math.max(...all) : def;
        },
        add(k, n) {
          m[k] = of(k).slice(-4).concat([Math.round(n)]);
          try {
            localStorage.setItem(key, JSON.stringify(m));
          } catch (e) {
          }
        }
      };
    }
    const startLags = learned("stremiosync-start-lag");
    let startProbe = null;
    const loaded = /* @__PURE__ */ new WeakSet();
    const startKind = (v) => lagKind(v) + (loaded.has(v) ? ":load" : "");
    const startLagOf = (v, k = startKind(v)) => startLags.get(k, 0);
    const startLagMax = (v) => Math.max(startLagOf(v, lagKind(v)), startLagOf(v, lagKind(v) + ":load"));
    function checkStartLag(v, now) {
      const p = startProbe;
      if (!p) return;
      if (p.v !== v || v.paused || seekingOf(v) || loadingAt >= p.t0 || nudged || now - p.t0 > 5e3) {
        startProbe = null;
        return;
      }
      if (now - p.t0 < 1e3 || readyOf(v) < 3) return;
      startProbe = null;
      const r = realRate(v) || 1, pts = trail.filter((x) => x.v === v && x.t >= p.t0).concat([frameNow(v, now)]);
      let started = false;
      for (let i2 = 1; i2 < pts.length; i2++) {
        const moved = pts[i2].p - pts[i2 - 1].p, span = pts[i2].t - pts[i2 - 1].t;
        if (!pts[i2].ok || moved < -0.02 || started && moved > span / 1e3 * r * 1.05 + 0.03) return;
        if (moved > 0) started = true;
      }
      const raw = now - p.t0 - (posOf(v) - p.p0) / r * 1e3;
      if (!(raw > -50 && raw < 1e3)) return;
      const lag = Math.max(0, raw), k = p.k;
      startLags.add(k, lag);
      const next = startLagOf(v, k);
      note("starts", k.endsWith(":load") ? "after a load" : "from a pause", "take", Math.round(lag), "ms to reach this player: sent", next, "ms early from now on");
    }
    const stopLags = learned("stremiosync-stop-lag");
    let stopProbe = null;
    const stopLagOf = (v) => stopLags.get(lagKind(v), 0);
    function checkStopLag(v, now) {
      const p = stopProbe;
      if (!p) return;
      if (p.v !== v || seekingOf(v) || loadingAt >= p.t0 || now - p.t0 > 3e3) {
        stopProbe = null;
        return;
      }
      if (!v.paused) return;
      const pts = trail.filter((x) => x.v === v && x.t >= p.t0).concat([frameNow(v, now)]);
      const last2 = pts[pts.length - 1], prev = [...pts].reverse().find((x) => last2.t - x.t >= 150);
      if (!prev || Math.abs(last2.p - prev.p) > 5e-3) return;
      stopProbe = null;
      const raw = (last2.p - p.p0) / p.r * 1e3;
      if (!(raw > -20 && raw < 1e3)) return;
      const lag = Math.max(0, raw);
      stopLags.add(lagKind(v), lag);
      const next = stopLagOf(v);
      note("stops take", Math.round(lag), "ms to reach this player: sent", next, "ms early from now on");
    }
    let trail = [];
    const frameNow = (v, now) => ({ v, t: now, p: posOf(v), play: !v.paused, ok: !seekingOf(v) && readyOf(v) >= 3 });
    function noteFrame(v, now) {
      if (trail.length && trail[trail.length - 1].v !== v) trail = [];
      trail.push(frameNow(v, now));
      while (trail.length > 2 && now - trail[0].t > 3e3) trail.shift();
    }
    const SHIFT_LIMIT = 0.5;
    let stopTimer = null;
    function stopMoment(v, now) {
      if (!carried()) return S.rs.at;
      const reach = now + (S.rs.pos - posOf(v)) / (realRate(v) || 1) * 1e3, shift = SHIFT_LIMIT * 1e3 / (S.rs.rate || 1);
      return Math.max(S.rs.at - shift, Math.min(S.rs.at + shift, reach));
    }
    function awaitStop(v, now, at) {
      const seq = S.rs.seq;
      if (stopTimer && stopTimer.seq === seq && Math.abs(stopTimer.at - at) < 20) return;
      const off = at + stopLagOf(v) - S.rs.at;
      if ((!stopTimer || stopTimer.seq !== seq) && Math.abs(off) >= 20) note("stopping", (Math.abs(off) / 1e3).toFixed(2), "s", off > 0 ? "after" : "before", "the room, to close our gap");
      if (stopTimer) clearTimeout(stopTimer.id);
      stopTimer = { seq, at, id: setTimeout(() => {
        stopTimer = null;
        enforce(false);
      }, Math.max(0, at - now)) };
    }
    function startShift(v) {
      if (!carried()) return 0;
      const gap = posOf(v) - S.rs.pos;
      if (Math.abs(gap) < 0.05) return 0;
      return Math.max(-SHIFT_LIMIT, Math.min(SHIFT_LIMIT, gap)) / (S.rs.rate || 1) * 1e3;
    }
    const LAG_KEY = "stremiosync-rate-lag";
    const LAG_START = { mpv: 250, web: 75 };
    const rateLags = learned(LAG_KEY);
    let loadingAt = 0;
    const lagKind = (v) => v.id === BRIDGE ? "mpv" : "web";
    const lagOf = (v) => rateLags.get(lagKind(v), LAG_START[lagKind(v)]);
    const paceNow = (v, now) => S.rs.prev > 0 && now < S.rs.at - lagOf(v) ? S.rs.prev : S.rs.rate || 1;
    let rateTimer = null, lagProbe = null;
    function awaitRate(v, now) {
      const seq = S.rs.seq, at = S.rs.at - lagOf(v);
      if (rateTimer && rateTimer.seq === seq) return;
      if (rateTimer) clearTimeout(rateTimer.id);
      rateTimer = { seq, id: setTimeout(() => {
        rateTimer = null;
        enforce(false);
      }, Math.max(0, at - now)) };
    }
    function roomRate(v, pace2, now) {
      const from = realRate(v), probe = !v.paused && !seekingOf(v) && readyOf(v) >= 3 && Math.abs(pace2 - from) >= 0.2;
      const p0 = probe ? posOf(v) : 0;
      note("room speed", pace2 + "x");
      setRate(v, pace2);
      lagProbe = probe ? { v, from, to: pace2, t0: now, p0 } : null;
    }
    function checkLag(v, now) {
      const p = lagProbe;
      if (!p) return;
      if (p.v !== v || v.paused || seekingOf(v) || readyOf(v) < 3 || loadingAt >= p.t0 || nudged || Math.abs(realRate(v) - p.to) > 1e-3) {
        lagProbe = null;
        return;
      }
      if (now - p.t0 < 1e3) return;
      lagProbe = null;
      const raw = (posOf(v) - p.p0 - (now - p.t0) / 1e3 * p.to) / (p.from - p.to) * 1e3;
      if (!(raw > -50 && raw < 1e3)) return;
      const lag = Math.max(0, raw);
      rateLags.add(lagKind(v), lag);
      const next = lagOf(v);
      note("speed changes take", Math.round(lag), "ms to reach this player: sent", next, "ms early from now on");
    }
    const maxDiffNow = () => inRoom() && S.room && S.room.maxDiff > 0 ? S.room.maxDiff : 0;
    const expectedAt = (rs, t) => rs.paused ? t < rs.at ? rs.pos - (rs.at - t) / 1e3 * (rs.rate || 1) : rs.pos : t <= rs.at ? rs.pos - (rs.prev > 0 ? (rs.at - t) / 1e3 * rs.prev : 0) : rs.pos + (t - rs.at) / 1e3 * (rs.rate || 1);
    const carried = () => !!(S.rs && positionedSeq === S.rs.seq);
    const owedLimit = () => maxDiffNow() || jumpLimit();
    const owesHold = () => {
      const v = getVideo();
      return !!(v && maxDiffNow() > 0 && carried() && S.rs.pos - posOf(v) > maxDiffNow());
    };
    const catchingUp = () => !!(S.rs && S.rs.hold && (S.rs.waiting || []).includes(S.you) && (S.rs.catchup || owesHold()));
    const startPending = (v, type) => !!(S.rs && v && !catchingUp() && (S.rs.hold ? !!S.rs.skip : type === "play" && v.paused && S.rs.starting && startedSeq !== S.rs.seq));
    let catchupHalted = false;
    let catchStop = null;
    function catchUpTo(v, target) {
      const t = posOf(v), gap = target - t, base = S.rs.rate || 1;
      if (catchupHalted) {
        catchupOff();
        if (!v.paused) applyPlay(v, true);
        setPace(1, gap, "you paused: everyone is waiting for you");
        return;
      }
      if (gap > 0.05) {
        if (v.paused) applyPlay(v, false);
        setRate(v, base * (gap > 1.5 ? 1.25 : 1.1));
        nudged = { v, base };
        catchupOn = true;
        setPace(1, gap, "everyone is waiting for you");
        if (gap <= 0.5 && !v.paused && readyOf(v) >= 3 && !(catchStop && catchStop.target === target)) {
          if (catchStop) clearTimeout(catchStop.id);
          catchStop = { target, id: setTimeout(() => {
            catchStop = null;
            const p = getVideo();
            if (p && !p.paused && catchingUp()) {
              catchupOff();
              applyPlay(p, true);
            }
            enforce(false);
          }, Math.max(0, gap / (realRate(v) || 1) * 1e3 - stopLagOf(v))) };
        }
      } else {
        if (catchStop) {
          clearTimeout(catchStop.id);
          catchStop = null;
        }
        catchupOff();
        if (!v.paused) applyPlay(v, true);
        if (Math.abs(t - target) > 0.4) applySeek(v, target);
      }
    }
    const CATCHUP_DONE = 0.06, CATCHUP_AFTER_MS = 1500, AHEAD_DONE = 0.05;
    const catchupAt = () => inRoom() && S.room && S.room.catchupAt > 0 ? S.room.catchupAt : myCatchupAt();
    const aheadAt = () => inRoom() && S.room && S.room.aheadAt > 0 ? S.room.aheadAt : myAheadAt();
    const jumpLimit = () => {
      const n = Number(settings.jumpBehind);
      return isFinite(n) && n > 0 ? n : Infinity;
    };
    const catchupRate = (drift) => drift > 0 ? 0.9 : drift < -1.5 ? 1.25 : 1.1;
    let catchupOn = false, catchupSince = 0, nudged = null;
    const MANUAL_DONE = 0.03;
    let holdCatch = false, holdAuto = false, jumpCatch = false, jumpCatchUntil = 0, jumpSettleAt = 0, jumpSteadySince = 0;
    function settleAfterLoad() {
      jumpCatch = true;
      jumpCatchUntil = Date.now() + 3e4;
      jumpSettleAt = Date.now() + 300;
      jumpSteadySince = 0;
    }
    function catchup(v, drift, now, base) {
      const a = Math.abs(drift);
      if (jumpCatch && Date.now() > jumpCatchUntil) {
        jumpCatch = false;
        note("catching up after the jump: given up after 30 s");
        catchupOff(v);
        return;
      }
      if (holdCatch || jumpCatch) {
        if (drift === 0 && !S.rs.paused) return;
        if (jumpCatch && (Date.now() < jumpSettleAt || seekingOf(v) || readyOf(v) < 3)) return;
        if (a <= MANUAL_DONE) {
          if (jumpCatch && !jumpSteadySince) jumpSteadySince = Date.now();
          if (jumpCatch && Date.now() - jumpSteadySince >= 2e3) {
            jumpCatch = false;
            note("caught up with the room after the jump");
          }
          catchupOff(v);
          return;
        }
        jumpSteadySince = 0;
        catchupOn = true;
        setPace(drift < 0 ? 1 : -1, a);
        setRate(v, base * catchupRate(drift));
        nudged = { v, base };
        return;
      }
      if (catchupOn) {
        if (drift > 0 ? drift <= AHEAD_DONE : a < CATCHUP_DONE || drift === 0) {
          catchupOff(v);
          return;
        }
        setPace(drift < 0 ? 1 : -1, a);
        setRate(v, base * catchupRate(drift));
        nudged = { v, base };
        return;
      }
      if (drift > 0 ? drift <= aheadAt() : a <= catchupAt()) {
        catchupSince = 0;
        if (nudged) restoreRate();
        return;
      }
      if (nudged) restoreRate();
      if (!catchupSince) {
        catchupSince = now;
        return;
      }
      if (now - catchupSince < CATCHUP_AFTER_MS || !uiBuilt) return;
      catchupOn = true;
      setPace(drift < 0 ? 1 : -1, a);
      setRate(v, base * catchupRate(drift));
      nudged = { v, base };
    }
    function restoreRate() {
      if (!nudged) return;
      const n = nudged;
      nudged = null;
      try {
        setRate(n.v, n.base);
      } catch (e) {
      }
    }
    function catchupOff() {
      if (catchupOn) {
        catchupOn = false;
        setPace(0);
      }
      catchupSince = 0;
      restoreRate();
    }
    const gapReady = () => {
      const v = getVideo();
      return v && S.rs && inRoom() && sameMedia() && !catchingUp() ? v : null;
    };
    function gapJump() {
      const v = gapReady();
      if (!v) return;
      note("your gap clicked: jumping to the room");
      holdCatch = false;
      jumpCatch = false;
      catchupOff(v);
      applySeek(v, S.rs.paused ? S.rs.pos : expectedPos(Clock.mono()));
      if (!S.rs.paused) settleAfterLoad();
      paintPace();
    }
    function gapHoldStart() {
      const v = gapReady();
      if (!v || S.rs.paused) return;
      note("your gap held: catching up while held");
      holdAuto = catchupOn && !jumpCatch;
      jumpCatch = false;
      holdCatch = true;
      enforce(false);
    }
    function gapHoldEnd() {
      if (!holdCatch) return;
      holdCatch = false;
      if (holdAuto && catchupOn) {
        note("your gap let go: back to the automatic catch-up");
        return;
      }
      note("your gap let go: catching up stopped");
      catchupOff(getVideo());
    }
    const GAP_TIP = "Click: jump to the room. Hold: catch up while held.";
    function bindGap(el) {
      if (el.__gap) return;
      el.__gap = true;
      let t = null, held = false;
      const stop = (e) => {
        e.stopPropagation();
      };
      const release = () => {
        clearTimeout(t);
        t = null;
        if (held) {
          held = false;
          gapHoldEnd();
        }
      };
      el.addEventListener("pointerdown", (e) => {
        stop(e);
        if (e.button !== 0) return;
        held = false;
        clearTimeout(t);
        try {
          el.setPointerCapture(e.pointerId);
        } catch (x) {
        }
        t = setTimeout(() => {
          t = null;
          held = true;
          gapHoldStart();
        }, 400);
      });
      el.addEventListener("pointerup", (e) => {
        stop(e);
        if (t) {
          clearTimeout(t);
          t = null;
          gapJump();
          return;
        }
        release();
      });
      el.addEventListener("pointercancel", release);
      el.addEventListener("lostpointercapture", release);
      ["click", "dblclick", "mousedown", "mouseup"].forEach((ev) => el.addEventListener(ev, stop));
    }
    let pace = null;
    function setPace(dir, gap, why) {
      pace = dir ? { dir, gap, why } : null;
      paintPace();
    }
    const PACE_STOPS = [[255, 255, 255], [255, 214, 51], [255, 140, 26], [235, 59, 59]];
    function paceColor(gap, dir) {
      const from = dir < 0 ? 0 : catchupAt(), far = Math.max(maxDiffNow() || 10, from + 1), t = Math.max(0, Math.min(1, (gap - from) / Math.max(1, far - from)));
      const x = t * (PACE_STOPS.length - 1), i2 = Math.min(PACE_STOPS.length - 2, Math.floor(x)), f = x - i2;
      const c = PACE_STOPS[i2].map((a, k) => Math.round(a + (PACE_STOPS[i2 + 1][k] - a) * f));
      return "rgb(" + c.join(",") + ")";
    }
    function fmtGap(g) {
      g = Math.min(g, 86399);
      if (g < 9.95) return g.toFixed(1) + "s";
      if (g < 59.5) return Math.round(g) + "s";
      const t = Math.round(g), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = String(t % 60).padStart(2, "0");
      return h ? h + ":" + String(m).padStart(2, "0") + ":" + sec : m + ":" + sec;
    }
    function measuredGap() {
      const v = getVideo();
      if (!v || !S.rs || !sameMedia() || hostStarting()) return 0;
      return posOf(v) - expectedPos(Clock.mono());
    }
    function liveGap() {
      const d = measuredGap();
      if (Math.abs(d) < 0.05) return "0.0s";
      return (d < 0 ? "+" : "−") + fmtGap(Math.abs(d));
    }
    function paceText() {
      if (!pace) return "Your gap to the room: " + liveGap() + " (+ behind, − ahead; brought back with speed beyond " + catchupAt() + " s behind or " + aheadAt() + " s ahead)";
      return (pace.dir > 0 ? "Catching up: " + fmtGap(pace.gap) + " behind the room" : "Easing back: " + fmtGap(pace.gap) + " ahead of the room") + (pace.why ? " (" + pace.why + ")" : "");
    }
    function paintPace() {
      const when = settings.showGap === "never" || settings.showGap === "catchup" ? settings.showGap : "always";
      const shown2 = inRoom() && sameMedia() && !!getVideo() && !hostStarting() && (when === "always" || when === "catchup" && !!pace);
      const glyph = pace ? (pace.dir > 0 ? "+" : "−") + fmtGap(pace.gap) : liveGap(), color = pace ? paceColor(pace.gap, pace.dir) : "";
      const d = paceEl && paceEl.isConnected ? paceEl : null;
      if (d) {
        const room = inRoom() && sameMedia() && !!getVideo() && !hostStarting();
        d.style.display = shown2 || room && when === "catchup" ? "block" : "none";
        d.style.visibility = shown2 ? "visible" : "hidden";
        if (d.textContent !== glyph) d.textContent = glyph;
        d.style.color = color;
        d.title = paceText() + "\n" + GAP_TIP;
      }
      const p = uiBuilt && root.getElementById("ppace");
      if (p) {
        p.hidden = !shown2;
        if (p.textContent !== glyph) p.textContent = glyph;
        p.style.color = color;
        p.title = paceText();
      }
    }
    const shownHold = () => !!(S.rs && S.rs.hold && !S.rs.brief);
    const waitLocked = () => !!(shownHold() && !catchingUp() && (S.room && S.room.members || []).some((m) => m.id !== S.you));
    let lockStyle = null;
    function syncLockStyle() {
      const lock = ctlActive() && roomGate() && (waitLocked() && !S.rs.skip || hostLocked());
      if (!lockStyle) {
        lockStyle = document.createElement("style");
        lockStyle.id = "stremiosync-lock";
      }
      const css = lock ? '[class*="control-bar-buttons-container-"]>[class*="control-bar-button-"]:first-child,[class*="control-bar-button-"][title="Play"],[class*="control-bar-button-"][title="Pause"]{opacity:.35!important;cursor:not-allowed!important}' : "";
      if (lockStyle.textContent !== css) lockStyle.textContent = css;
      if (!lockStyle.isConnected) (document.head || document.documentElement).appendChild(lockStyle);
    }
    const HOLD_MS = 3e4, HOLD_PICK_MS = 3e5;
    let waitEl = null, waitShown = [], waitPulseT = null;
    function pulseWait() {
      if (!waitEl || waitEl.hidden) return;
      waitEl.classList.remove("pulse");
      void waitEl.offsetWidth;
      waitEl.classList.add("pulse");
      clearTimeout(waitPulseT);
      waitPulseT = setTimeout(() => waitEl && waitEl.classList.remove("pulse"), 700);
    }
    function syncWaitCard() {
      if (!uiBuilt) return;
      if (!waitEl) {
        waitEl = root.getElementById("wait");
        waitEl.addEventListener("click", (e) => {
          const b = e.target.closest && e.target.closest("button[data-act]");
          if (!b || !S.rs || !S.rs.hold) return;
          if (b.dataset.act === "go") {
            note("Start now");
            send({ t: "go" });
          } else {
            note("Stay paused");
            sendPress({ t: "pause", pos: S.rs.pos, at: Clock.mono(), rate: S.rs.rate || 1 });
          }
        });
      }
      const ids = waitIds(), away = awayInfo();
      const awayShown = ctlActive() && roomGate() && !!away && away.locked && !isHost();
      const show = awayShown || ctlActive() && roomGate() && waitLocked() && ids.length > 0;
      if (!show) {
        if (!waitEl.hidden && !waitEl.classList.contains("leaving")) {
          waitEl.classList.add("leaving");
          setTimeout(() => {
            if (waitEl.classList.contains("leaving")) {
              waitEl.hidden = true;
              waitEl.classList.remove("leaving");
              waitShown = [];
            }
          }, 220);
        }
        return;
      }
      waitEl.classList.remove("leaving");
      if (waitEl.hidden) {
        waitEl.hidden = false;
        waitShown = [];
      }
      if (awayShown) {
        awayCard(away);
        return;
      }
      const members = S.room && S.room.members || [];
      const waited = members.filter((m) => ids.includes(m.id));
      const catchup2 = !!S.rs.catchup, picking = waited.some((m) => m.pick), onlyMe = waited.length === 1 && waited[0].id === S.you;
      const names = waited.map((m) => m.id === S.you ? "you" : m.name);
      const list = names.length > 3 ? names.slice(0, 3).join(", ") + " and " + (names.length - 3) + " more" : names.join(", ").replace(/, ([^,]*)$/, " and $1");
      const title = onlyMe ? catchup2 ? "Catching up" : "Loading " + fmt(S.rs.pos) + "…" : "Waiting for " + list + (catchup2 ? " to catch up" : waited.every((m) => m.pick) ? " to pick a source" : " to load");
      const now = Date.now();
      for (const m of waited) if (!waitShown.some((w) => w.id === m.id)) waitShown.push({ id: m.id, done: 0 });
      for (const w of waitShown) if (!ids.includes(w.id) && !w.done) w.done = now;
      waitShown = waitShown.filter((w) => !w.done || now - w.done < 650);
      const people = waitShown.map((w) => {
        const m = members.find((x) => x.id === w.id) || { id: w.id, name: "?" };
        return `<div class="wp${w.done ? " done" : ""}" title="${esc(m.id === S.you ? "You" : m.name)}"><div class="av" style="background:${colorFor(m.id)}33;color:${colorFor(m.id)}">${esc((m.name || "?")[0].toUpperCase())}<img src="${esc(pictureFor(m.avatar))}" alt=""></div><span class="wp-check">${ICON.check}</span></div>`;
      }).join("");
      let left = "", frac = -1;
      if (!catchup2) {
        const limit = picking ? HOLD_PICK_MS : HOLD_MS, since = typeof S.rs.at === "number" ? S.rs.at : Clock.mono();
        const ms = Math.max(0, since + limit - Clock.mono());
        frac = Math.max(0, Math.min(1, ms / limit));
        if (!onlyMe) left = "Starts without them in " + fmt(Math.ceil(ms / 1e3));
      }
      const may = canControl();
      const sub = left || (!may && !onlyMe ? "The host can start without them" : onlyMe ? "" : catchup2 ? "Everyone plays on once they're here" : "Everyone starts together once loaded");
      const actions = may && !onlyMe ? `<div class="wait-act"><button class="btn" data-act="go">Start now</button><button class="btn ghost" data-act="stay">Stay paused</button></div>` : "";
      const html = `<div class="wait-people">${people}</div><div class="wait-title">${esc(title)}</div>${sub ? `<div class="wait-sub">${esc(sub)}</div>` : ""}${actions}${frac >= 0 ? `<div class="wait-bar"><i style="transform:scaleX(${frac.toFixed(3)})"></i></div>` : ""}`;
      if (waitEl.__html !== html) {
        waitEl.__html = html;
        waitEl.innerHTML = html;
      }
      const overlayHidden = !!document.querySelector('[class*="player-container"][class*="overlayHidden"],[class*="player-container"][class*="immersed"]');
      waitEl.classList.toggle("idle", overlayHidden);
    }
    function awayCard(a) {
      const h = lastHost || { id: S.room.hostId, name: "?" };
      const left = awayLeft(a);
      const title = a.online ? "The host disconnected" : "Waiting for the room";
      const sub = left !== null ? "The room's video ends in " + fmt(Math.ceil(left / 1e3)) + " unless the host returns" : a.online ? "The room continues once the host is back" : "Nobody in it can be heard right now";
      const frac = left !== null ? Math.max(0, Math.min(1, left / Nostr.T.hostGone)) : -1;
      const html = `<div class="wait-people"><div class="wp gone" title="${esc(h.name)}"><div class="av" style="background:${colorFor(h.id)}33;color:${colorFor(h.id)}">${esc((h.name || "?")[0].toUpperCase())}<img src="${esc(pictureFor(h.avatar))}" alt=""></div></div></div><div class="wait-title">${esc(title)}</div><div class="wait-sub">${esc(sub)}</div>${frac >= 0 ? `<div class="wait-bar"><i style="transform:scaleX(${frac.toFixed(3)})"></i></div>` : ""}`;
      if (waitEl.__html !== html) {
        waitEl.__html = html;
        waitEl.innerHTML = html;
      }
      const overlayHidden = !!document.querySelector('[class*="player-container"][class*="overlayHidden"],[class*="player-container"][class*="immersed"]');
      waitEl.classList.toggle("idle", overlayHidden);
    }
    let nostrAway = null;
    let lastHost = null;
    let roomEnded = false;
    function hostAway(info) {
      const a = nostrAway;
      if (info.joining) {
        if (!a) {
          nostrAway = { joining: true, online: true };
          render();
        }
        return;
      }
      if (a && !a.joining) {
        if (a.online !== info.online) {
          a.online = info.online;
          render();
        }
        checkDrop();
        return;
      }
      const now = Clock.mono();
      const at = typeof info.lastBeat === "number" && clock.ready ? Math.min(now, clock.toLocal(info.lastBeat + Nostr.T.hostSilent)) : now;
      nostrAway = { at, dropAt: at + Nostr.T.hostGone, online: info.online };
      if (S.rs && S.room && S.room.media && S.room.media.key) {
        const { hold, brief, catchup: catchup2, skip, starting, waiting, prev, ...st } = S.rs;
        S.rs = { ...st, paused: true, pos: Math.max(0, expectedAt(S.rs, at)), at, rate: S.rs.rate || 1 };
        positionedSeq = null;
        note("the host disconnected: the room stopped at", fmt(S.rs.pos));
        enforce(true);
      }
      render();
    }
    function hostBack() {
      if (!nostrAway) return;
      nostrAway = null;
      note("the host is back");
      render();
    }
    function checkDrop() {
      const a = nostrAway;
      if (!a || a.joining || a.dropped || Clock.mono() < a.dropAt) return;
      a.dropped = true;
      if (S.room && S.room.media && S.room.media.key) {
        S.room = { ...S.room, media: { key: "", title: "", src: [] } };
        if (S.rs) S.rs = { paused: true, pos: 0, at: Clock.mono(), rate: 1, seq: S.rs.seq };
        note("the host stayed away for 5 minutes: the room stopped its video");
      }
      render();
    }
    addInterval(checkDrop, 1e3);
    function awayInfo() {
      if (!S.session) return null;
      if (viaNostr()) return nostrAway && { ...nostrAway, locked: !nostrAway.dropped };
      const r = S.room;
      if (!r || typeof r.hostGone !== "number") return null;
      return { dropAt: typeof r.dropAt === "number" ? clock.toLocal(r.dropAt) : null, locked: !!r.rememberHost && r.mode === "host" && !!(r.media && r.media.key), online: true };
    }
    const hostLocked = () => {
      const a = awayInfo();
      return !!(a && a.locked && !isHost());
    };
    function awayLeft(a) {
      if (!a || a.dropped || typeof a.dropAt !== "number" || !(S.room && S.room.media && S.room.media.key)) return null;
      return Math.max(0, a.dropAt - Clock.mono());
    }
    function awayLine(a) {
      if (a.joining) return "The host disconnected. You'll join once they're back.";
      if (!a.online) return "Waiting for the room: nobody in it can be heard right now.";
      const left = awayLeft(a);
      return "The host disconnected." + (left !== null ? " The room's video ends in " + fmt(Math.ceil(left / 1e3)) + " unless the host returns." : "");
    }
    function noteHost() {
      const h = (S.room && S.room.members || []).find((m) => m.host);
      if (h) lastHost = h;
    }
    const RATE_MIN = 0.25, RATE_MAX = 4;
    let ourRateWrite = false, appliedRate = null;
    const rateDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "playbackRate");
    const rateGuarded = /* @__PURE__ */ new WeakSet();
    const realRate = (v) => (rateGuarded.has(v) ? rateDesc.get.call(v) : v.playbackRate) || 1;
    const roomPace = () => inRoom() && !!S.rs && sameMedia();
    function guardRate(v) {
      if (rateGuarded.has(v) || v.id === BRIDGE || !(v instanceof HTMLMediaElement) || !rateDesc || !rateDesc.set) return;
      let p = v, d;
      while (p && !(d = Object.getOwnPropertyDescriptor(p, "playbackRate"))) p = Object.getPrototypeOf(p);
      if (!d || d.get !== rateDesc.get || d.set !== rateDesc.set) return;
      try {
        Object.defineProperty(v, "playbackRate", {
          configurable: true,
          get() {
            return rateDesc.get.call(v);
          },
          set(x) {
            if (ourRateWrite || inStremioCommand || ourCommand) {
              rateDesc.set.call(v, x);
              return;
            }
            const r = userRate(x, v);
            if (r !== null) {
              ourRateWrite = true;
              try {
                rateDesc.set.call(v, r);
              } finally {
                ourRateWrite = false;
              }
            }
          }
        });
        rateGuarded.add(v);
      } catch (e) {
      }
    }
    function unguardRate(v) {
      if (!rateGuarded.has(v)) return;
      try {
        delete v.playbackRate;
      } catch (e) {
      }
      rateGuarded.delete(v);
    }
    const SPEED_ICON = "m313 231.21-38.8 61.7";
    let speedStyle = null;
    function syncSpeedButton() {
      const hide = inRoom() && !canControl();
      if (!speedStyle) {
        speedStyle = document.createElement("style");
        speedStyle.id = "stremiosync-speed";
        (document.head || document.documentElement).appendChild(speedStyle);
      }
      const css = hide ? `[class*="button-container-"]:has(svg path[d^="${SPEED_ICON}"]),[class*="speed-menu-container-"]{display:none!important}` : "";
      if (speedStyle.textContent !== css) {
        speedStyle.textContent = css;
        if (hide) note("speed button hidden: only the host sets the speed");
      }
      if (!speedStyle.isConnected) (document.head || document.documentElement).appendChild(speedStyle);
    }
    let askedRate = null;
    const same = (a, b) => Math.abs(a - b) < 1e-3;
    function userRate(x, v) {
      x = Number(x);
      if (!(x > 0)) return null;
      if (!roomPace()) return x;
      x = Math.min(RATE_MAX, Math.max(RATE_MIN, x));
      const base = S.rs.rate || 1, keep = appliedRate || base;
      if (Math.abs(x - base) < 1e-3) return keep;
      if (hostLocked()) {
        note("speed", x + "x does nothing: the room waits for its host");
        return keep;
      }
      if (!canControl()) {
        note("speed", x + "x refused: only the host sets the room's speed");
        toast("Only the host sets the speed", true);
        return keep;
      }
      const now = Clock.mono();
      note("your player: speed", x + "x → sent to the room");
      sendPress({ t: "rate", pos: expectedPos(now), at: now, rate: x });
      return keep;
    }
    function setRate(v, r) {
      appliedRate = r;
      if (askedRate !== null && same(realRate(v), askedRate)) askedRate = null;
      if (askedRate !== null && !rateGuarded.has(v) ? same(askedRate, r) : same(realRate(v), r)) return;
      if (!rateGuarded.has(v)) askedRate = r;
      ourRateWrite = true;
      try {
        v.playbackRate = r;
      } finally {
        ourRateWrite = false;
      }
    }
    function localAction(type, v, opts) {
      const now = Clock.mono(), o = opts || {};
      if (noticeVideo(v) === true) {
        note("your", type, "on the add-on's notice video → not sent");
        return;
      }
      if (hostLocked()) {
        note("your", type, "does nothing: the room waits for its host");
        if (type === "seek") enforce(true);
        return;
      }
      if (!canControl()) {
        note("your", type, "refused: only the host controls playback");
        toast("Only the host controls playback", true);
        if (type === "seek") enforce(true);
        return;
      }
      const pausing = !!(S.rs && S.rs.paused && S.rs.at > now), roomPaused = !!(S.rs && S.rs.paused) && !pausing;
      const startToCome = !!(S.rs && !S.rs.paused && S.rs.at > now && !(S.rs.prev > 0));
      if (type === "pause" && pausing) return { held: false, runOn: !v.paused };
      const pos = typeof o.pos === "number" ? o.pos : type === "seek" ? v.currentTime || 0 : S.rs ? expectedPos(now) : posOf(v);
      const rate = S.rs && S.rs.rate || 1;
      note("your", type, "at", fmt(pos), "→ sent to the room", isHost() ? "(as host)" : "");
      sendPress({ t: type, pos, at: now, rate });
      if (type === "pause" && !roomPaused && !startToCome) {
        const seq = S.rs && S.rs.seq;
        note("playing on until the room's pause, to stop together");
        setTimeout(() => {
          if (!S.rs || S.rs.seq !== seq || S.rs.paused) return;
          note("the room's pause didn't come within 1.5 s: paused here");
          S.rs = { ...S.rs, paused: true, pos: expectedPos(Clock.mono()), at: Clock.mono() };
          enforce(false);
        }, 1500);
        return { held: false, runOn: !v.paused };
      }
      if (type === "seek") positionedSeq = null;
      S.rs = { paused: type === "pause" ? true : type === "play" ? false : roomPaused, pos, at: now, rate, seq: S.rs && S.rs.seq || 0 };
      const others = (S.room && S.room.members || []).some((m) => m.id !== S.you);
      if (type === "play") {
        S.rs.paused = true;
        S.rs.starting = true;
        note("waiting for the room's start, to start together");
      }
      if (type === "seek" && !roomPaused) {
        S.rs.paused = true;
        S.rs.hold = true;
        S.rs.skip = true;
        if (roomWait() === "off" && others) S.rs.brief = true;
      }
      if (!o.viaStremio) enforce(false);
      return { held: type === "play" && !!S.rs.paused, runOn: false };
    }
    const roomWait = () => inRoom() && S.room && S.room.wait || "off";
    function inPlaceFor(v, now) {
      const roomPaused = !!S.rs && S.rs.paused && !(S.rs.at > now);
      if (!v || !S.rs || !sameMedia() || !clockTrusted() || betweenStreams(v) || atEnd(v) || !!v.paused !== roomPaused || noticeVideo(v) === true) return false;
      const off = posOf(v) - expectedPos(now);
      if (Math.abs(off) > 1 && !(carried() && (off < 0 ? -off <= owedLimit() : off <= Math.max(1, catchupAt() + 2)))) return false;
      return !seekingOf(v) && readyOf(v) >= 3;
    }
    let lastTickWall = Date.now(), lastTickMono = Clock.mono(), noCtlNoted = false;
    function tick() {
      const now = Date.now(), rt = Clock.mono();
      const wallStep = now - lastTickWall, monoStep = rt - lastTickMono;
      lastTickWall = now;
      lastTickMono = rt;
      if (Math.abs(wallStep - monoStep) > 1e3 || monoStep > 5e3) {
        note("woke up (or the clock jumped): checking the room's clock again");
        resetClock();
        if (inRoom() && !(nl && nl.hosting())) clockBurst();
      }
      clock.update(rt);
      if (S.rs && typeof S.rs.rat === "number") S.rs.at = clock.toLocal(S.rs.rat);
      checkRoomGap(rt);
      trackMySource();
      sendMySource();
      const v = getVideo();
      const key = mediaKey();
      const vis = currentVisit();
      if (key !== curKey) {
        curKey = key;
        last = null;
        sentKey = null;
        renderSoon();
      }
      const notice = inRoom() && v && key ? noticeVideo(v) : false;
      if (notice === true && !vis.notice) {
        vis.notice = true;
        note("the stream played the add-on's notice video, not the title's file → the room isn't told");
        if (load && load.key === key && load.holdStart) {
          load.holdStart = false;
          if (v.paused) stremioCommand("paused", false);
        }
        toast("This stream played your add-on's notice video instead of the file (still downloading on your debrid service, or an error). The room isn't told. Open the stream again once the file is ready.", true);
      }
      if (!inRoom() || !S.room || !v || !sameMedia() || notice === true) {
        catchupOff();
        holdCatch = false;
        jumpCatch = false;
      }
      syncController();
      syncHandover();
      if (isPlayer() && !ctl && inRoom() && !noCtlNoted && Date.now() - (currentVisit().since || 0) > 3e3) {
        noCtlNoted = true;
        note("Stremio's player controller not found: your play, pause and seeks won't reach the room");
      }
      if (ctl) noCtlNoted = false;
      syncLockStyle();
      if (!inRoom() || !S.room) {
        syncWaitCard();
        if (v) last = { time: v.currentTime, paused: v.paused, wall: now };
        return;
      }
      if (v) hook(v);
      if (v && load && load.key === key && !load.timed && stremioLoaded() === true && readyOf(v) >= 3) {
        load.timed = true;
        const ms = Clock.mono() - load.t0;
        if (ms > 0 && ms < 6e4) loadTimes.add("open", ms);
      }
      if (v && key && isHost() && !vis.joined && !vis.settled) {
        if ((notice === false || notice === null && now > vis.since + 5e3) && hostStartReady(v, vis) && mySrc.key === key && mySrc.prints) {
          vis.settled = true;
          sentKey = key;
          note("your new title started at", fmt(v.currentTime || 0), v.paused ? "(paused)" : "(playing)", "→ the room starts from there");
          const media = { key, title: mediaTitle(), src: mySrc.prints };
          titleSent = media.title;
          sentSrc = media.src.join();
          const held = !!(load && load.key === key && load.holdStart);
          send({ t: "media", ...media, pos: v.currentTime || 0, paused: held ? false : !!v.paused, at: rt });
          S.rs = { paused: !!v.paused, pos: v.currentTime || 0, at: rt, rate: 1, seq: S.rs && S.rs.seq || 0 };
          if (held) {
            S.rs.paused = true;
            S.rs.hold = true;
          }
          if (S.room) S.room.media = media;
          last = null;
        }
      } else if (v && key && sentKey !== key && (stremioLoaded() !== null ? stremioLoaded() : v.duration > 0 || now > vis.since + 1500) && (notice === false || notice === null && now > vis.since + 5e3)) {
        sentKey = key;
        titleSent = mediaTitle();
        send({ t: "media", key, title: titleSent, pos: v.currentTime || 0, paused: !!v.paused, at: rt });
      } else if (!key && sentKey !== "") {
        sentKey = "";
        lastStatus = 0;
      }
      const rmT = S.room && S.room.media, name = mediaTitle();
      if (isHost() && rmT && key && rmT.key === key && sentKey === key && name && name !== rmT.title && name !== titleSent) {
        titleSent = name;
        note("the title's name is known now → sent to the room");
        send({ t: "media", key, title: name, src: rmT.src || [], pos: v ? v.currentTime || 0 : 0, paused: v ? !!v.paused : true, at: rt });
      }
      const cantDrive = !!key && stremioCantDrive();
      if (key && warnedKey !== key && (cantDrive || !v && now > vis.since + 6500)) {
        warnedKey = key;
        toast("StremioSync can't control this player. Use Stremio's built-in player or the built-in mpv, then reopen the stream.", true);
      }
      if (v && !cantDrive) warnedKey = null;
      let unloaded = false;
      if (v && sameMedia() && S.rs) {
        if (hostStarting()) {
        } else if (betweenStreams(v) || notice === true) {
          unloaded = true;
        } else if (atEnd(v)) {
          if (!vis.ended) {
            vis.ended = true;
            note("reached the end of the title → left as it is; the room follows the host's next title");
          }
        } else {
          vis.ended = false;
          if (last) {
            const elapsed = (now - last.wall) / 1e3, t = v.currentTime || 0, rate = realRate(v);
            const jumped = t < last.time - 0.6 || t > last.time + elapsed * rate * (v.paused ? 0 : 1) + 1.5;
            if (v.paused !== last.paused) {
              if (pending.paused !== !!v.paused) note("player", v.paused ? "paused" : "played", "by itself → room state kept");
            } else if (jumped) {
              if (isOurSeek(t, now)) pending.pos = null;
              else note("player jumped to", fmt(t), "by itself → room state kept");
            }
          }
          enforce(false);
        }
      }
      if (v) last = unloaded ? null : { time: v.currentTime || 0, paused: !!v.paused, wall: now };
      if (carryVolume) restoreVolume();
      if (v && !unloaded) noteVolume();
      const inPlace = inPlaceFor(v, rt);
      if (inPlace && S.rs && S.rs.hold && rdySent !== S.rs.seq) {
        rdySent = S.rs.seq;
        lastStatus = 0;
        note("loaded at", fmt(S.rs.pos), "→ told the room");
      }
      const rk2 = S.room && S.room.media && S.room.media.key;
      if (following && onTitlePage(following.key)) following.arrived = true;
      if (following && (following.key !== rk2 || mediaKey() === following.key || !(onTitlePage(following.key) || !following.arrived && (location.hash === "#/" || location.hash === "")))) following = null;
      if (cantOpen && cantOpen.key !== rk2) cantOpen = null;
      const pickingNow = !key && !!(rk2 && (onTitlePage(rk2) || opening === rk2 || following && following.key === rk2)) && !(cantOpen && cantOpen.key === rk2);
      if (pickingNow !== lastPicking) {
        lastPicking = pickingNow;
        lastStatus = 0;
      }
      const cantNow = !!(cantOpen && cantOpen.key === rk2);
      const cantPlayNow = !!key && key === rk2 && stremioFailed();
      if (cantPlayNow !== lastCantPlay) {
        lastCantPlay = cantPlayNow;
        lastStatus = 0;
        if (cantPlayNow) note("Stremio's player can't play your stream of the room's title: the room won't wait for you");
      }
      const followNow = settings.autoFollow && !isHost() && !(rk2 && !titlePage(rk2));
      if (followNow !== lastFollow) {
        lastFollow = followNow;
        lastStatus = 0;
      }
      if (cantNow && cantOpen.byAddons && Date.now() - cantOpen.checked > 5e3) {
        const c = cantOpen;
        c.checked = Date.now();
        addonsKnow(c.key).then((known) => {
          if (known && cantOpen === c) {
            cantOpen = null;
            note("one of your add-ons can open the room's title now");
            lastStatus = 0;
            lastView = "";
            render();
          }
        });
      }
      syncWaitCard();
      if (!pace) paintPace();
      if (now - lastStatus >= (viaNostr() ? 2e3 : 1e3)) {
        lastStatus = now;
        const hosting = !!(nl && nl.hosting());
        send({
          t: "status",
          key,
          inPlayer: !!key && notice !== true,
          paused: v ? !!v.paused : true,
          buf: !!v && (readyOf(v) < 3 || notice === true),
          pos: v ? posOf(v) : 0,
          at: rt,
          c: clockCheck(),
          d: hosting ? 0 : clock.oneWay() ?? DEFAULT_DELAY,
          sl: v ? lagOf(v) : 0,
          pl: v ? startLagMax(v) : 0,
          hl: v ? stopLagOf(v) : 0,
          dur: v && notice !== true && v.duration > 0 && isFinite(v.duration) ? v.duration : 0,
          rdy: inPlace ? S.rs.seq : void 0,
          pick: pickingNow,
          cant: cantNow ? "open" : cantPlayNow ? "play" : void 0,
          follow: followNow || void 0
        });
      }
    }
    let tickTimer = null;
    function scheduleNextTick() {
      if (tickTimer) clearTimeout(tickTimer);
      if (!alive) return;
      const active = inRoom() || !!S.session || isPlayer() || !!pick || !!opening || !!following;
      const delay = active ? 250 : 2500;
      tickTimer = setTimeout(() => {
        tickTimer = null;
        if (!alive) return;
        if (!document.hidden || inRoom() || !!S.session || isPlayer()) {
          tick();
        }
        scheduleNextTick();
      }, delay);
    }
    scheduleNextTick();
    const pageName = () => location.hash.split("?")[0].split("/")[1] || "home";
    onGlobal(window, "hashchange", () => {
      if (!alive) return;
      note("page:", pageName(), mediaKey() || "");
      setTimeout(() => {
        if (!alive) return;
        tick();
        scheduleNextTick();
      }, 50);
    });
    const EYE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>`;
    const svg = (d) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
    const ICON = {
      check: svg(`<path d="M5 12.5l4.5 4.5L19 7.5"/>`),
      play: svg(`<path d="M7 4.5v15l12.5-7.5z"/>`),
      pause: svg(`<path d="M8 5v14M16 5v14"/>`),
      away: svg(`<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 4l16 16"/>`),
      same: svg(`<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/><path d="M9 14l2 2 4-4"/>`),
      other: svg(`<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/><path d="M10 12l4 4M14 12l-4 4"/>`),
      wait: svg(`<path d="M6 3h12M6 21h12M8 3v3l4 6 4-6V3M8 21v-3l4-6 4 6v3"/>`),
      ahead: svg(`<path d="M4 6l7 6-7 6zM13 6l7 6-7 6z"/>`),
      pick: svg(`<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>`),
      cant: svg(`<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>`)
    };
    const EYE_OFF = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 4l16 16"/></svg>`;
    const SERVERS_CSS = `
.ssv{display:flex;flex-direction:column;gap:8px;margin:4px 0 20px;color:var(--primary-foreground-color,#fff)}
.ssv-row{border-radius:14px;background:rgba(255,255,255,.05);border:1px solid transparent;padding:10px 12px}
.ssv-row.on{border-color:var(--primary-accent-color,var(--accent-color,rgb(123,91,245)))}
.ssv-top{display:flex;align-items:center;gap:10px}
.ssv-pick{all:unset;box-sizing:border-box;flex:none;width:18px;height:18px;border-radius:50%;border:2px solid rgba(255,255,255,.45);cursor:pointer}
.ssv-row.locked .ssv-pick{opacity:.3;cursor:not-allowed}
.ssv-row.locked .ssv-name{cursor:default}
.ssv-row.locked .ssv-addr{opacity:.7}
.ssv-row.nudge{animation:ssv-nudge .3s ease}
.ssv-row.checking .ssv-st{opacity:.5}
@keyframes ssv-nudge{25%{transform:translateX(-3px)}75%{transform:translateX(3px)}}
@media (prefers-reduced-motion:reduce){.ssv-row.nudge{animation:none}}
.ssv-row.on .ssv-pick{border-color:var(--primary-accent-color,var(--accent-color,rgb(123,91,245)));background:radial-gradient(circle,var(--primary-accent-color,var(--accent-color,rgb(123,91,245))) 0 4px,transparent 5px)}
.ssv-eye{all:unset;box-sizing:border-box;flex:none;cursor:pointer;width:36px;height:36px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;color:rgba(255,255,255,.6)}
.ssv-eye:hover{background:rgba(255,255,255,.1);color:#fff}
.ssv-eye svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.ssv-pick:focus-visible,.ssv-eye:focus-visible,.ssv-btn:focus-visible{outline:2px solid var(--primary-accent-color,rgb(123,91,245));outline-offset:2px}
.ssv-name{flex:1;min-width:0;cursor:pointer}
.ssv-addr{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ssv-sub{font-size:.85em;color:rgba(255,255,255,.55);margin-top:2px}
.ssv-kind{display:inline-block;font-size:.85em;line-height:1.5;padding:0 7px;margin-right:7px;border-radius:999px;background:rgba(255,255,255,.08);color:rgba(255,255,255,.7)}.ssv-sub.err{color:#ff8a8a}
.ssv-btn{all:unset;box-sizing:border-box;flex:none;cursor:pointer;height:32px;padding:0 12px;border-radius:16px;background:rgba(255,255,255,.08);font-size:.9em;display:inline-flex;align-items:center}
.ssv-btn:hover{background:rgba(255,255,255,.15)}
.ssv-pass{display:flex;gap:8px;align-items:center;margin-top:10px;padding-left:28px}
.ssv input{box-sizing:border-box;flex:1;min-width:0;height:36px;margin:0;border-radius:18px;border:1px solid transparent;background:rgba(255,255,255,.08);color:inherit;padding:0 14px;font-size:.95em;outline:none}
.ssv input:focus{border-color:var(--primary-accent-color,var(--accent-color,rgb(123,91,245)))}
.ssv input::placeholder{color:rgba(255,255,255,.45)}
.ssv-add{display:flex;gap:8px;align-items:center}
.ssv-note{font-size:.85em;color:rgba(255,255,255,.55);line-height:1.4}
`;
    const CSS = `
:host{all:initial;
 --ss-modal:var(--modal-background-color,rgba(15,13,32,1));--ss-fg:var(--foreground-color-primary,rgba(255,255,255,.9));
 --ss-accent:var(--accent-color,rgb(123,91,245));--ss-surface:var(--surface-background-color,rgba(255,255,255,.05));
 --ss-radius:var(--border-radius,.75rem);--ss-glow:var(--outer-glow,0 0 15px color-mix(in srgb,rgb(123,91,245) 37%,transparent));
 --ss-notice:var(--notice-color,rgba(246,199,0,1));--ss-notice-fg:var(--notice-foreground-color,rgb(12,11,17));
 --ss-action:var(--action-color,rgba(34,179,101,1));--ss-warning:var(--warning-color,rgba(255,165,0,1));--ss-danger:var(--danger-color,rgba(220,38,38,1));
 --ss-dim:color-mix(in srgb,var(--ss-fg) 60%,transparent);--ss-faint:color-mix(in srgb,var(--ss-fg) 45%,transparent);
 --ss-line:color-mix(in srgb,var(--ss-fg) 10%,transparent);--ss-ease:150ms ease}
[hidden]{display:none!important}
*{box-sizing:border-box;font-family:"PlusJakartaSans","Plus Jakarta Sans",Inter,"Segoe UI",system-ui,sans-serif}
.pill{position:fixed;z-index:2147483000;display:flex;align-items:center;gap:8px;height:36px;padding:0 14px 0 12px;border-radius:18px;
 background:var(--ss-modal);color:var(--ss-fg);font-size:13px;font-weight:600;cursor:pointer;user-select:none;box-shadow:var(--ss-glow);
 transition:background-color var(--ss-ease),transform var(--ss-ease)}
.pill:hover{background:color-mix(in srgb,var(--ss-modal) 88%,white)} .pill:active{transform:scale(.97)}
.pill.dim{opacity:.22;transition:opacity 200ms} .pill.dim:hover{opacity:1;transition:none} .pill.dim.gone{opacity:0;pointer-events:none}
.dot{width:8px;height:8px;border-radius:50%;background:var(--ss-faint);flex:none}
.pace{font-size:13px;font-weight:700;line-height:1;min-width:5.4em;white-space:nowrap;text-align:right;font-variant-numeric:tabular-nums;color:var(--ss-fg);transition:color 600ms ease}
.dot.ok{background:var(--ss-action);box-shadow:0 0 8px var(--ss-action)} .dot.wait{background:var(--ss-warning);animation:pulse 1s infinite} .dot.bad{background:var(--ss-danger)}
@keyframes pulse{50%{opacity:.35}}
.panel{position:fixed;z-index:2147483001;width:344px;max-height:min(620px,calc(100vh - 24px));overflow:auto;border-radius:24px;padding:20px 20px 18px;
 background:var(--ss-modal);color:var(--ss-fg);font-size:13.5px;line-height:1.4;border:1px solid rgba(255,255,255,.09);box-shadow:var(--ss-glow)}
.panel.inplayer{max-height:calc(100vh - 13rem);box-shadow:0 0 2.7rem var(--drop-shadow-color,rgba(0,0,0,.5));backdrop-filter:blur(15px)}
.panel.ohide{opacity:0;transition:opacity 200ms}
/* opens like Stremio's profile menu */
.panel.opening{animation:rise 350ms ease-in-out}
/* in the player: Stremio's 100 ms menu fade */
.panel.opening.quick{animation:pfade 100ms cubic-bezier(.32,0,.67,0)}
.panel.closing{animation:pfadeout 100ms cubic-bezier(.32,0,.67,0) forwards;pointer-events:none}
/* content fades in once the panel has its new size */
.panel.swap>*{animation:rise 350ms ease-in-out both}
.panel.swap.quick>*{animation:pfade 100ms cubic-bezier(.32,0,.67,0) both}
.panel::-webkit-scrollbar{width:6px}.panel::-webkit-scrollbar-thumb{background:var(--ss-line);border-radius:3px}
.hd{display:flex;align-items:center;gap:6px;margin-bottom:16px}
.hd h3{margin:0;font-size:16px;font-weight:700;flex:1;letter-spacing:.2px}
.x{background:none;border:0;color:var(--ss-dim);font-size:18px;cursor:pointer;line-height:1;padding:4px 6px;border-radius:8px;transition:background-color var(--ss-ease),color var(--ss-ease)}
.x:hover{color:var(--ss-fg);background:var(--ss-surface)}
label{display:block;font-size:11px;font-weight:600;color:var(--ss-dim);margin:16px 0 7px;text-transform:uppercase;letter-spacing:.6px}
input,select{width:100%;height:40px;border-radius:999px;border:1px solid var(--ss-line);background:var(--ss-surface);color:var(--ss-fg);padding:0 16px;font-size:13.5px;outline:none;transition:border-color var(--ss-ease),background-color var(--ss-ease)}
input::placeholder{color:var(--ss-faint)}
input.masked{-webkit-text-security:disc}
input:focus,select:focus{border-color:var(--ss-accent)}
select option{background:var(--ss-modal)}
.seg{display:flex;background:var(--ss-surface);border-radius:999px;padding:3px;gap:3px}
.seg button{flex:1;height:34px;border:0;border-radius:999px;background:none;color:var(--ss-dim);font-weight:600;font-size:13px;cursor:pointer;transition:background-color var(--ss-ease),color var(--ss-ease)}
.seg button:hover{background:var(--ss-surface);color:var(--ss-fg)}
.seg button.on{background:var(--ss-surface);color:var(--ss-accent)}
.btn{width:100%;height:42px;margin-top:16px;border:0;border-radius:999px;background:var(--ss-accent);color:var(--ss-fg);font-weight:700;font-size:14px;cursor:pointer;transition:background-color var(--ss-ease),filter var(--ss-ease)}
.btn:hover{filter:brightness(1.12)} .btn:disabled{opacity:.6;cursor:default}
.btn.ghost{background:var(--ss-surface);color:var(--ss-fg)} .btn.ghost:hover{filter:none;background:var(--ss-line)}
.btn.danger{background:color-mix(in srgb,var(--ss-danger) 16%,transparent);color:color-mix(in srgb,var(--ss-danger) 55%,white)}
.btn.danger:hover{filter:none;background:color-mix(in srgb,var(--ss-danger) 26%,transparent)}
.btns{display:flex;gap:10px;margin-top:6px}.btns .btn{margin-top:16px}
.linkbtn{display:block;margin:14px auto 0;background:none;border:0;color:color-mix(in srgb,var(--ss-accent) 60%,white);font-size:12.5px;font-weight:600;cursor:pointer;padding:2px 4px;transition:color var(--ss-ease)}
.linkbtn:hover{color:var(--ss-fg);text-decoration:underline}
.card{background:var(--ss-surface);border-radius:var(--ss-radius);padding:14px;margin-top:14px}
.invite .btn{margin-top:0}
.invite-acts{display:flex;gap:10px}.invite-acts .btn.danger{flex:0 0 auto;width:auto;padding:0 20px}
.code-line{display:flex;justify-content:space-between;align-items:baseline;margin-top:12px;font-size:12px;color:var(--ss-faint)}
.code-line .code{font-family:ui-monospace,Consolas,monospace;color:var(--ss-dim);letter-spacing:1px;user-select:text}
.code-line .code.hid{display:inline-block;filter:blur(4px);user-select:none}
.muted{color:var(--ss-dim);font-size:12.5px}
.note{color:var(--ss-dim);font-size:12px;margin-top:10px;line-height:1.45}.note b{color:var(--ss-fg);font-weight:600}
.ic{width:1.15em;height:1.15em;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.note.how{margin-top:4px;display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px}.how .bit{display:inline-flex;align-items:center;gap:4px}
.addr{display:flex;align-items:center;gap:8px}
.copy{border:0;background:var(--ss-surface);color:var(--ss-fg);border-radius:999px;height:40px;padding:0 16px;cursor:pointer;font-size:12.5px;font-weight:600;white-space:nowrap;flex:none;transition:background-color var(--ss-ease)}
.addr input{flex:1;min-width:0}.copy:hover{background:var(--ss-line)}
.ok{color:var(--ss-action)}.warn{color:var(--ss-warning)}.err{color:color-mix(in srgb,var(--ss-danger) 60%,white)}
.mem{display:flex;align-items:center;gap:12px;padding:7px 0}
.av{position:relative;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:13px;flex:none}
.av img{position:absolute;inset:0;width:100%;height:100%;border-radius:50%;object-fit:cover}
.mem .nm{flex:1;min-width:0;display:flex;align-items:center;gap:6px;font-weight:600}
.mem .who{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.you{flex:none;font-size:11px;font-weight:600;color:var(--ss-faint)}
.mem.host .av{box-shadow:0 0 0 2px var(--ss-notice)}
.mem.gone .av{opacity:.45;filter:grayscale(1);box-shadow:none}.mem.gone .who{opacity:.6}
.right{min-width:84px;flex:none;position:relative;display:flex;justify-content:flex-end;align-items:center;gap:8px;min-height:28px}
.tag{font-size:12px;color:var(--ss-dim);white-space:nowrap;display:inline-flex;align-items:center;gap:4px;cursor:default}.tag .ic{width:16px;height:16px}.tag.wait{color:var(--ss-notice)}
.mk{display:none;height:28px;padding:0 11px;border-radius:calc(var(--ss-radius) - 3px);border:1px solid color-mix(in srgb,var(--ss-notice) 50%,transparent);background:color-mix(in srgb,var(--ss-notice) 8%,transparent);color:var(--ss-notice);font-size:12px;font-weight:700;white-space:nowrap;cursor:pointer;transition:background-color var(--ss-ease),color var(--ss-ease)}
.mem.can:hover .mk{display:block;order:-1}.mk:hover{background:var(--ss-notice);color:var(--ss-notice-fg)}
.tg{width:36px;height:21px;border-radius:11px;background:var(--ss-line);position:relative;cursor:pointer;border:0;flex:none;transition:background-color var(--ss-ease)}
.tg::after{content:"";position:absolute;top:3px;left:3px;width:15px;height:15px;border-radius:50%;background:var(--ss-fg);transition:left var(--ss-ease)}
.tg.on{background:var(--ss-accent)}.tg.on::after{left:18px}
${SERVERS_CSS}
.pref{margin-top:16px}.pref select,.pref input{margin-top:8px}.pref.row-pref{display:flex;align-items:flex-start;gap:14px}.pref .pl{flex:1}
.now{font-weight:700;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.now.idle{color:var(--ss-dim)}
.rule-label{font-size:12.5px;color:var(--ss-fg);margin:12px 0 6px}.rule-label:first-child{margin-top:0}
.rule-seg button{height:30px;font-size:12.5px}
.rule{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:4px 0;font-size:12.5px;color:var(--ss-fg)}
.rule-val{color:var(--ss-dim);white-space:nowrap}
.seg.mini{display:inline-flex;padding:2px;gap:2px}.seg.mini button{flex:none;height:24px;padding:0 10px;font-size:11.5px;border-radius:calc(var(--ss-radius) - 4px)}
.cover{position:fixed;inset:0;z-index:2147483003;display:grid;place-items:center;background:var(--primary-background-color,rgb(12,11,17));animation:coverin 180ms ease-out}
.cover.leaving{animation:coverout 250ms ease-in forwards}
.cover .cover-card{animation:rise 350ms ease-in-out}
.cover.leaving .cover-card{animation:cardout 250ms ease-in forwards}
.cover-card{display:flex;flex-direction:column;align-items:center;gap:12px;width:min(360px,calc(100vw - 32px));text-align:center;color:var(--ss-fg)}
.cover-title{font-size:18px;font-weight:700;line-height:1.3;text-wrap:balance}
.cover-sub{font-size:13px;color:var(--ss-dim)}
.cover-card .btn{width:auto;padding:0 18px;height:36px;margin-top:6px;font-size:13px}
.cover-spin{width:34px;height:34px;border-radius:50%;border:3px solid var(--ss-line);border-top-color:var(--ss-accent);animation:spin 900ms linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.cover,.cover.leaving,.cover.leaving .cover-card{animation:none}.cover .cover-card,.panel.opening:not(.quick),.panel.swap:not(.quick)>*{animation-name:rise-still}.cover-spin{animation-duration:3s}}
.wait{position:fixed;left:50%;top:58%;transform:translate(-50%,-50%);z-index:2147483001;width:min(340px,calc(100vw - 32px));box-sizing:border-box;
 display:flex;flex-direction:column;align-items:center;gap:10px;padding:18px 20px 16px;border-radius:var(--ss-radius);overflow:hidden;text-align:center;
 background:color-mix(in srgb,var(--ss-modal) 82%,transparent);backdrop-filter:blur(15px);-webkit-backdrop-filter:blur(15px);color:var(--ss-fg);
 box-shadow:0 0 2.7rem var(--drop-shadow-color,rgba(0,0,0,.5));border:1px solid var(--ss-line);animation:waitin 200ms ease-out;transition:opacity 300ms ease,border-color 300ms ease}
.wait.leaving{animation:waitout 200ms ease-in forwards}
.wait.idle{opacity:.55}
.wait.pulse{border-color:var(--ss-accent);animation:waitpulse 600ms ease}
@keyframes waitin{from{opacity:0;transform:translate(-50%,calc(-50% + 8px))}to{opacity:1;transform:translate(-50%,-50%)}}
@keyframes coverin{from{opacity:0}to{opacity:1}}
@keyframes coverout{to{opacity:0}}
@keyframes pfade{from{opacity:0}}
@keyframes pfadeout{to{opacity:0}}
@keyframes cardout{to{opacity:0;transform:scale(.97)}}
/* Stremio's fade-in, and its reduced-motion version */
@keyframes rise{0%,40%{opacity:0;transform:translateY(4px)}70%{opacity:.6;transform:translateY(2px)}100%{opacity:1;transform:translateY(0)}}
@keyframes rise-still{0%,40%{opacity:0}70%{opacity:.6}100%{opacity:1}}
@keyframes waitout{to{opacity:0;transform:translate(-50%,calc(-50% + 8px))}}
@keyframes waitpulse{0%,100%{box-shadow:0 0 2.7rem var(--drop-shadow-color,rgba(0,0,0,.5))}35%{box-shadow:0 0 0 3px color-mix(in srgb,var(--ss-accent) 55%,transparent),0 0 2.7rem var(--drop-shadow-color,rgba(0,0,0,.5))}}
.wait-people{display:flex;justify-content:center;gap:10px;flex-wrap:wrap;min-height:34px}
.wp{position:relative;width:34px;flex:none}
.wp .av{width:34px;height:34px;box-shadow:0 0 0 2px color-mix(in srgb,var(--ss-accent) 70%,transparent);animation:breathe 2.2s ease-in-out infinite}
.wp-check{position:absolute;right:-3px;bottom:-3px;width:16px;height:16px;border-radius:50%;display:none;place-items:center;font-size:10px;font-weight:800;
 background:var(--ss-action);color:#fff;box-shadow:0 0 0 2px var(--ss-modal)}
.wp-check .ic{width:11px;height:11px;stroke-width:3.5}
.wp.gone .av{opacity:.45;filter:grayscale(1);animation:none;box-shadow:0 0 0 2px var(--ss-line)}
.wp.done{animation:wpout 600ms ease forwards}.wp.done .wp-check{display:grid}.wp.done .av{animation:none;box-shadow:0 0 0 2px var(--ss-action)}
@keyframes wpout{0%,55%{opacity:1;width:34px;margin-left:0;transform:none}100%{opacity:0;width:0;margin-left:-10px;transform:scale(.6)}}
@keyframes breathe{0%,100%{box-shadow:0 0 0 2px color-mix(in srgb,var(--ss-accent) 70%,transparent)}50%{box-shadow:0 0 0 5px color-mix(in srgb,var(--ss-accent) 22%,transparent)}}
.wait-title{font-size:15px;font-weight:700;line-height:1.3;text-wrap:balance}
.wait-sub{font-size:12.5px;color:var(--ss-dim);font-variant-numeric:tabular-nums}
.wait-act{display:flex;gap:8px;width:100%}.wait-act .btn{margin-top:4px;height:38px;font-size:13.5px}
.wait-bar{position:absolute;left:0;right:0;bottom:0;height:3px;background:var(--ss-line)}
.wait-bar i{display:block;height:100%;background:var(--ss-accent);transform-origin:left;transition:transform 300ms linear}
@media (prefers-reduced-motion:reduce){.wait,.wait.leaving,.wait.pulse{animation:none}.wp .av{animation:none}.wait-bar i{transition:none}.wp.done{animation:none;display:none}}
.toasts{position:fixed;left:50%;bottom:110px;transform:translateX(-50%);z-index:2147483002;display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none}
.toast{background:var(--ss-modal);color:var(--ss-fg);padding:10px 16px;border-radius:var(--ss-radius);font-size:12.5px;font-weight:600;box-shadow:var(--ss-glow);backdrop-filter:blur(10px)}
.sec{font-size:11px;font-weight:700;color:var(--ss-faint);text-transform:uppercase;letter-spacing:.7px;margin:22px 0 8px}
.banner{margin-top:14px;padding:10px 12px;border-radius:var(--ss-radius);font-size:12px;background:color-mix(in srgb,var(--ss-warning) 12%,transparent);color:color-mix(in srgb,var(--ss-warning) 70%,white)}
.err-box{background:color-mix(in srgb,var(--ss-danger) 14%,transparent);color:color-mix(in srgb,var(--ss-danger) 50%,white)}
.badge-cnt{display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 4px;margin-left:5px;border-radius:99px;background:var(--ss-accent);color:#fff;font-size:10px;font-weight:800;line-height:1}
.fr-list{display:flex;flex-direction:column;gap:8px;margin-top:8px}
.fr-row{display:flex;flex-direction:column;gap:8px;padding:8px 10px;border-radius:var(--ss-radius);background:var(--ss-surface,rgba(255,255,255,.04));border:1px solid var(--ss-line)}
.fr-row-top{display:flex;align-items:center;gap:10px;width:100%}
.fr-watch-card{display:flex;align-items:center;gap:9px;width:100%;box-sizing:border-box;margin-top:2px;padding:6px 8px;border-radius:calc(var(--ss-radius) - 2px);background:rgba(123,91,245,.1);border:1px solid rgba(123,91,245,.28);color:inherit;text-align:left;cursor:pointer;font-family:inherit;transition:background .15s,border-color .15s,transform .12s}
.fr-watch-card:hover{background:rgba(123,91,245,.18);border-color:rgba(167,139,250,.55)}
.fr-watch-card.room{background:rgba(34,197,94,.08);border-color:rgba(34,197,94,.28)}
.fr-watch-card.room:hover{background:rgba(34,197,94,.16);border-color:rgba(34,197,94,.52)}
.fr-watch-card.static{cursor:default}
.fr-watch-card.static:hover{background:rgba(123,91,245,.1);border-color:rgba(123,91,245,.28)}
.fr-watch-poster{width:30px;height:44px;border-radius:4px;object-fit:cover;background:rgba(255,255,255,.08);flex:none;border:1px solid rgba(255,255,255,.12)}
.fr-watch-meta{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.fr-watch-kicker{display:flex;align-items:center;gap:5px;font-size:9.5px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:#c4b5fd}
.fr-watch-card.room .fr-watch-kicker{color:#86efac}
.fr-watch-dot{width:6px;height:6px;border-radius:50%;background:currentColor;box-shadow:0 0 6px currentColor;flex:none}
.fr-watch-title{font-size:12px;font-weight:700;color:var(--ss-fg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.25}
.fr-watch-sub{display:flex;align-items:center;gap:5px;font-size:10.5px;color:var(--ss-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fr-watch-badge{padding:1px 5px;border-radius:4px;background:rgba(255,255,255,.08);color:var(--ss-fg);font-size:9.5px;font-weight:700;font-variant-numeric:tabular-nums}
.fr-watch-go{font-size:11px;font-weight:700;color:var(--ss-dim);padding:0 4px;flex:none;opacity:.7;transition:opacity .15s,color .15s}
.fr-watch-card:hover .fr-watch-go{opacity:1;color:#fff}
.fr-av{position:relative;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:12px;flex:none;overflow:visible}
.fr-av img{width:100%;height:100%;border-radius:50%;object-fit:cover;position:absolute;inset:0}
.fr-st{position:absolute;right:-2px;bottom:-2px;width:9px;height:9px;border-radius:50%;border:2px solid var(--ss-modal,#141320);background:#6b7280}
.fr-st.on{background:#22c55e}
.fr-st.watch{background:var(--ss-accent,#7b5bf5)}
.fr-info{flex:1;min-width:0}
.fr-name{font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--ss-fg)}
.fr-profile-trigger{display:block;max-width:100%;padding:0;border:0;background:none;text-align:left;cursor:pointer}
.fr-profile-trigger:hover{color:var(--ss-accent-light,#b4a2f8);text-decoration:underline}
.fr-sub{font-size:11px;color:var(--ss-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
.fr-acts{display:flex;align-items:center;gap:5px;flex:none}
.fr-btn{cursor:pointer;border:none;border-radius:999px;padding:5px 12px;font-size:11.5px;font-weight:700;color:#fff;background:var(--ss-accent,#7b5bf5);outline:none;transition:opacity .15s}
.fr-btn:focus-visible{box-shadow:0 0 0 2px rgba(167,139,250,.75)}
.fr-btn:hover{opacity:.88}
.fr-btn:disabled{opacity:.55;cursor:default}
.fr-btn.ok{background:var(--ss-action,#22b365)}
.fr-btn.ghost{background:rgba(255,255,255,.1);color:var(--ss-fg)}
.fr-btn.del{background:transparent;color:var(--ss-dim);padding:4px 6px;font-size:13px}
.fr-btn.del:hover{color:#f87171;background:rgba(239,68,68,.15)}
.fr-id-box{display:flex;align-items:center;gap:6px;margin-top:6px}
.fr-id-code{flex:1;min-width:0;font-family:monospace;font-size:11.5px;color:var(--ss-dim);background:rgba(0,0,0,.25);padding:7px 9px;border-radius:6px;border:1px solid var(--ss-line);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;user-select:all}
.fr-me-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;margin-top:12px;border-radius:var(--ss-radius);background:color-mix(in srgb,var(--ss-accent,#7b5bf5) 14%,transparent);border:1px solid color-mix(in srgb,var(--ss-accent,#7b5bf5) 40%,var(--ss-line))}
.fr-me-tag{font-size:13px;font-weight:800;color:var(--ss-fg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fr-setup{margin-top:12px;padding:12px;border-radius:var(--ss-radius);background:var(--ss-surface,rgba(255,255,255,.04));border:1px solid color-mix(in srgb,var(--ss-accent,#7b5bf5) 45%,var(--ss-line))}
.fr-setup-title{font-size:13.5px;font-weight:800;color:var(--ss-fg);margin-bottom:4px}
.fr-search-box{margin-top:8px}
@keyframes ssKenBurnsSlow{0%{transform:scale(1) translate3d(0,0,0)}50%{transform:scale(1.08) translate3d(-6px,-3px,0)}100%{transform:scale(1) translate3d(0,0,0)}}
@keyframes ssEnterSlideRight{0%{opacity:0;transform:translateX(34px) scale(.97)}100%{opacity:1;transform:translateX(0) scale(1)}}
@keyframes ssExitSlideOut{0%{opacity:1;transform:translateX(0) scale(1)}100%{opacity:0;transform:translateX(48px) scale(.97)}}
.fr-popups{position:fixed;top:70px;right:20px;z-index:2147483003;display:flex;flex-direction:column;gap:12px;width:min(384px,calc(100vw - 32px));pointer-events:none}
.fr-pop{pointer-events:auto;background:color-mix(in srgb,var(--ss-modal,#141320) 94%,transparent);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border:1px solid color-mix(in srgb,var(--ss-accent,#7b5bf5) 45%,var(--ss-line));border-radius:22px;padding:14px 16px;color:var(--ss-fg);box-shadow:0 2px 10px rgba(0,0,0,.48),0 22px 54px rgba(0,0,0,.78),inset 0 1px 0 rgba(255,255,255,.12);animation:ssEnterSlideRight 400ms cubic-bezier(.16,1,.3,1) forwards}
.fr-pop-hd{display:flex;align-items:center;gap:10px}
.fr-pop-title{font-size:13.5px;font-weight:700;line-height:1.3}
.fr-pop-sub{font-size:12px;color:var(--ss-dim);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fr-pop-acts{display:flex;gap:8px;margin-top:11px}
.fr-pop-acts .fr-btn{flex:1;padding:7px 10px;font-size:12.5px}
.fr-pop.fr-inv3a{padding:0;overflow:hidden;background:#100d20;border:1px solid rgba(196,181,253,.22);box-shadow:0 2px 10px rgba(0,0,0,.48),0 26px 64px rgba(0,0,0,.82),inset 0 1px 0 rgba(255,255,255,.14);will-change:transform,opacity;animation:ssEnterSlideRight 400ms cubic-bezier(.16,1,.3,1) forwards}
.fr-pop.fr-inv3a.is-exiting{pointer-events:none;animation:ssExitSlideOut 360ms cubic-bezier(.4,0,.2,1) forwards}
.fr-inv3a-hero{position:relative;height:164px;overflow:hidden;background:radial-gradient(120% 90% at 75% 15%,rgba(123,91,245,.34),transparent 62%),linear-gradient(135deg,#1c1638 0%,#100d20 100%)}
.fr-inv3a-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 25%;opacity:0;transition:opacity 420ms ease;animation:ssKenBurnsSlow 15s ease-in-out infinite;will-change:transform,opacity;pointer-events:none}
.fr-inv3a-bg.is-loaded{opacity:1}
.fr-inv3a-scrim{position:absolute;inset:0;background:linear-gradient(to top,#100d20 0%,rgba(16,13,32,.48) 48%,rgba(16,13,32,.04) 100%);pointer-events:none}
.fr-inv3a-meta{position:relative;z-index:2;height:100%;padding:16px 16px 8px;display:flex;flex-direction:column;justify-content:flex-end;box-sizing:border-box}
.fr-inv3a-sender{display:flex;align-items:center;gap:8px;margin-bottom:6px;min-width:0}
.fr-inv3a-av{position:relative;width:24px;height:24px;border-radius:50%;flex:none;display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:800;color:#fff;border:1.5px solid rgba(196,181,253,.78);box-shadow:0 2px 8px rgba(0,0,0,.45);overflow:hidden}
.fr-inv3a-av img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:50%}
.fr-inv3a-who{font-size:12px;font-weight:700;color:#fff;text-shadow:0 1px 4px rgba(0,0,0,.55);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:165px}
.fr-inv3a-invtxt{font-size:12px;font-weight:500;color:rgba(255,255,255,.68);text-shadow:0 1px 4px rgba(0,0,0,.5);white-space:nowrap}
.fr-inv3a-title{font-size:19px;font-weight:800;color:#fff;letter-spacing:-.02em;line-height:1.18;text-shadow:0 2px 10px rgba(0,0,0,.62);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fr-inv3a-sub{margin-top:3px;font-size:12px;color:rgba(255,255,255,.78);display:flex;align-items:center;gap:6px;min-width:0;text-shadow:0 1px 4px rgba(0,0,0,.5)}
.fr-inv3a-ep{font-weight:800;color:#c4b5fd;flex:none}
.fr-inv3a-dot{opacity:.45;flex:none}
.fr-inv3a-epname{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.fr-inv3a-acts{padding:8px 16px 16px;background:#100d20;display:flex;align-items:center;gap:8px}
.fr-inv3a-join{position:relative;overflow:hidden;flex:1;height:40px;padding:0 14px;border-radius:12px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.085);color:#fff;font-size:13px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:7px;transition:transform 160ms cubic-bezier(.16,1,.3,1),border-color 180ms ease,box-shadow 220ms ease}
.fr-inv3a-join:hover{transform:translateY(-1px);border-color:rgba(196,181,253,.68);box-shadow:0 8px 24px rgba(123,91,245,.35)}
.fr-inv3a-join:active{transform:translateY(0) scale(.98)}
.fr-inv3a-join.is-full{border-color:rgba(196,181,253,.72);box-shadow:0 0 22px rgba(123,91,245,.52)}
.fr-inv3a-fill{position:absolute;inset:0;width:100%;transform-origin:left center;transform:scaleX(0);background:linear-gradient(135deg,#5b42f3 0%,#7b5bf5 55%,#9d7bff 100%);z-index:1;will-change:transform;pointer-events:none}
.fr-inv3a-label{position:relative;z-index:2;display:inline-flex;align-items:center;gap:7px;text-shadow:0 1px 4px rgba(0,0,0,.38);pointer-events:none}
.fr-inv3a-close{flex:none;width:40px;height:40px;padding:0;border-radius:12px;border:1px solid rgba(255,255,255,.11);background:rgba(255,255,255,.075);color:rgba(255,255,255,.78);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background 150ms ease,color 150ms ease,border-color 150ms ease}
.fr-inv3a-close:hover{background:rgba(255,255,255,.14);color:#fff;border-color:rgba(255,255,255,.22)}
.fr-inv3a-close svg{pointer-events:none}
.fr-list{gap:10px}
.fr-row{padding:11px 12px;border-radius:14px;background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.025));border:1px solid rgba(255,255,255,.08);box-shadow:0 4px 14px rgba(0,0,0,.18);transition:border-color .15s,background .15s}
.fr-row:hover{border-color:rgba(167,139,250,.35)}
.fr-row .fr-av{width:38px;height:38px;font-size:14px;box-shadow:0 0 0 1.5px rgba(255,255,255,.12)}
.fr-row .fr-st{width:11px;height:11px;right:-2px;bottom:-2px}
.fr-row .fr-name{font-size:14px;font-weight:700;letter-spacing:-.01em}
.fr-row .fr-sub{font-size:11.5px}
.fr-row .fr-btn{border-radius:999px;padding:6px 14px}
.fr-btn.menu{background:rgba(255,255,255,.07);color:var(--ss-dim);padding:5px 9px;font-size:15px;line-height:1;letter-spacing:1px}
.fr-btn.menu:hover{background:rgba(255,255,255,.14);color:#fff}
.fr-btn.danger{background:rgba(239,68,68,.14);color:#fca5a5}
.fr-btn.danger:hover{background:rgba(239,68,68,.28);color:#fff}
.fr-menu-strip{display:flex;gap:8px;padding-top:9px;border-top:1px solid rgba(255,255,255,.07)}
.fr-menu-strip .fr-btn{flex:1}
.fr-me-bar{padding:10px 12px;border-radius:14px;background:linear-gradient(135deg,rgba(123,91,245,.22),rgba(123,91,245,.08));border:1px solid rgba(167,139,250,.35)}
.fr-me-left{display:flex;align-items:center;gap:11px;min-width:0}
.fr-me-av{position:relative;width:40px;height:40px;border-radius:50%;padding:0;border:0;background:rgba(255,255,255,.08);cursor:pointer;overflow:hidden;flex:none;box-shadow:0 0 0 2px rgba(167,139,250,.5)}
.fr-me-av img{width:100%;height:100%;object-fit:cover;display:block}
.fr-me-cam{position:absolute;inset:0;display:grid;place-items:center;background:rgba(10,8,20,.62);color:#fff;opacity:0;transition:opacity .15s}
.fr-me-av:hover .fr-me-cam{opacity:1}
/* Option B: Ambient Profile Header + Underline Tabs + Online/Offline Grouping */
.ss-prof-head{position:relative;margin:-20px -20px 0;padding:16px 18px 13px;border-radius:24px 24px 0 0;background:radial-gradient(120% 100% at 15% 0%,color-mix(in srgb,var(--ss-accent) 28%,transparent) 0%,transparent 72%);display:flex;align-items:center;gap:12px}
.ss-prof-av{position:relative;width:48px;height:48px;border-radius:50%;padding:0;border:0;background:linear-gradient(135deg,var(--ss-accent),#2b235a);color:#fff;font-weight:700;font-size:15px;display:grid;place-items:center;cursor:pointer;overflow:hidden;flex:none;box-shadow:0 0 0 2px var(--ss-accent),0 8px 20px color-mix(in srgb,var(--ss-accent) 24%,transparent)}
.ss-prof-av img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.ss-prof-av .fr-me-cam{position:absolute;inset:0;display:grid;place-items:center;background:rgba(10,8,22,.68);color:#fff;opacity:0;transition:opacity .16s ease}
.ss-prof-av:hover .fr-me-cam{opacity:1}
.ss-prof-meta{flex:1;min-width:0}
.ss-prof-name{font-size:15px;font-weight:700;color:#fff;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-prof-sub{display:flex;align-items:center;gap:6px;margin-top:2px;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-prof-handle{color:#b7a3ff;font-weight:600;overflow:hidden;text-overflow:ellipsis}
.ss-prof-sep{color:rgba(255,255,255,.22)}
.ss-prof-online{display:inline-flex;align-items:center;gap:4px;font-size:11px;color:#34d399;font-weight:600;flex:none}
.ss-prof-dot{width:6px;height:6px;border-radius:50%;background:#34d399;box-shadow:0 0 6px rgba(52,211,153,.6)}
.ss-prof-acts{display:flex;align-items:center;gap:6px;flex:none}
.ss-edit-pill{height:28px;padding:0 11px;border-radius:999px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.08);color:rgba(255,255,255,.88);font-size:11.5px;font-weight:600;cursor:pointer;transition:background-color .15s,border-color .15s}
.ss-edit-pill:hover{background:rgba(255,255,255,.15);border-color:rgba(255,255,255,.18)}
.ss-edit-pill.on{background:color-mix(in srgb,var(--ss-accent) 26%,transparent);border-color:color-mix(in srgb,var(--ss-accent) 55%,transparent);color:#fff}
.ss-prof-drawer{margin:0 -6px 10px;padding:11px;border-radius:18px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);display:flex;flex-direction:column;gap:8px}
.ss-prof-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ss-prof-drawer input{height:34px;border-radius:999px;background:rgba(0,0,0,.3);border:1px solid rgba(255,255,255,.11);font-size:12px;padding:0 13px}
.ss-prof-drawer-acts{display:flex;align-items:center;justify-content:space-between;gap:6px}
.ss-prof-drawer-left{display:flex;align-items:center;gap:6px}
.ss-mini-btn{height:28px;padding:0 12px;border-radius:999px;border:0;background:rgba(255,255,255,.08);color:rgba(255,255,255,.85);font-size:11.5px;font-weight:600;cursor:pointer;transition:background-color .15s}
.ss-mini-btn:hover{background:rgba(255,255,255,.15)}
.ss-mini-btn.subtle{background:transparent;color:rgba(255,255,255,.5);padding:0 9px}
.ss-mini-btn.subtle:hover{color:rgba(255,255,255,.88);background:rgba(255,255,255,.06)}
.ss-mini-btn.primary{background:var(--ss-accent);color:#fff;padding:0 14px}
.ss-mini-btn.primary:hover{filter:brightness(1.12)}
.ss-utabs{display:grid;grid-template-columns:repeat(3,1fr);margin:0 -20px 14px;padding:0 12px;border-bottom:1px solid rgba(255,255,255,.08)}
.ss-utabs button{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:5px;height:38px;border:0;border-bottom:2px solid transparent;margin-bottom:-1px;background:none;color:rgba(255,255,255,.5);font-size:12.5px;font-weight:600;cursor:pointer;transition:color .15s,border-color .15s}
.ss-utabs button:hover{color:rgba(255,255,255,.86)}
.ss-utabs button.on{color:#fff;border-bottom-color:var(--ss-accent)}
.ss-tab-cnt{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:17px;padding:0 5px;border-radius:999px;background:color-mix(in srgb,var(--ss-accent) 24%,transparent);color:#c7b8ff;font-size:10.5px;font-weight:700;line-height:1}
.ss-search-wrap{position:relative;display:flex;align-items:center}
.ss-search-ic{position:absolute;left:13px;width:14px;height:14px;color:rgba(255,255,255,.4);pointer-events:none}
.ss-search-wrap input{height:38px;padding:0 76px 0 36px;border-radius:999px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.09);font-size:12.5px}
.ss-search-wrap input:focus{border-color:var(--ss-accent);background:rgba(255,255,255,.075)}
.ss-search-btn{position:absolute;right:5px;height:28px;padding:0 12px;border:0;border-radius:999px;background:color-mix(in srgb,var(--ss-accent) 24%,transparent);color:#d8ccff;font-size:11.5px;font-weight:700;cursor:pointer;transition:background-color .15s,color .15s}
.ss-search-btn:hover{background:var(--ss-accent);color:#fff}
.fr-grp-hd{font-size:10.5px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:rgba(255,255,255,.38);margin:14px 0 6px;padding-left:4px}
.fr-grp-hd.online{color:rgba(52,211,153,.82)}
.fr-row.fr-clean{position:relative;padding:7px 9px;border-radius:15px;background:transparent;border:1px solid transparent;box-shadow:none;transition:background-color .15s,border-color .15s,opacity .15s}
.fr-row.fr-clean:hover{background:rgba(255,255,255,.055);border-color:rgba(255,255,255,.065)}
.fr-row.fr-clean.is-offline{opacity:.8}
.fr-row.fr-clean.is-offline:hover{opacity:1}
.fr-row.fr-clean.menu-open{opacity:1;z-index:50;background:rgba(255,255,255,.06);border-color:rgba(167,139,250,.22)}
.fr-row.fr-clean .fr-av{width:36px;height:36px;font-size:13px;transition:box-shadow .16s ease,transform .16s ease}
.fr-prof-hit{display:flex;align-items:center;gap:10px;flex:1;min-width:0;padding:0;border:0;background:none;text-align:left;cursor:pointer;color:inherit;outline:none}
.fr-prof-hit:hover .fr-av{box-shadow:0 0 0 2px #a78bfa;transform:scale(1.04)}
.fr-prof-hit:hover .fr-nick{color:#c4b5fd}
.fr-name-line{display:flex;align-items:baseline;gap:5px;min-width:0;white-space:nowrap;overflow:hidden}
.fr-nick{font-size:13.5px;font-weight:700;color:var(--ss-fg);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;transition:color .15s}
.fr-name-line>.fr-nick{flex:0 0 auto;max-width:100%}
.fr-user{font-size:11.5px;font-weight:500;color:rgba(255,255,255,.44);flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
.fr-row.fr-clean .fr-sub{font-size:11px}
.fr-row.fr-clean .fr-btn.off-inv{background:rgba(255,255,255,.08);color:rgba(255,255,255,.85)}
.fr-row.fr-clean .fr-btn.off-inv:hover{background:var(--ss-accent);color:#fff;opacity:1}
.fr-row.fr-clean:not(.is-room-row) .fr-acts{gap:0}
.fr-row.fr-clean:not(.is-room-row) .fr-acts.is-idle-empty{margin-left:-10px;transition:margin-left .16s cubic-bezier(.22,1,.36,1)}
.fr-row.fr-clean:not(.is-room-row):hover .fr-acts.is-idle-empty,.fr-row.fr-clean:not(.is-room-row):focus-within .fr-acts.is-idle-empty,.fr-row.fr-clean:not(.is-room-row).is-invited .fr-acts.is-idle-empty{margin-left:0}
.fr-row.fr-clean:not(.is-room-row) .fr-btn.inv-hover{max-width:0;padding-left:0;padding-right:0;opacity:0;overflow:hidden;pointer-events:none;white-space:nowrap;transition:max-width .16s cubic-bezier(.22,1,.36,1),padding .16s cubic-bezier(.22,1,.36,1),opacity .13s ease,margin-left .16s cubic-bezier(.22,1,.36,1),background-color .15s,color .15s}
.fr-row.fr-clean:not(.is-room-row):hover .fr-btn.inv-hover,.fr-row.fr-clean:not(.is-room-row):focus-within .fr-btn.inv-hover,.fr-row.fr-clean:not(.is-room-row).is-invited .fr-btn.inv-hover{max-width:110px;padding-left:14px;padding-right:14px;opacity:1;pointer-events:auto}
.fr-row.fr-clean:not(.is-room-row):hover .fr-btn.chat-ic-unread+.fr-btn.inv-hover,.fr-row.fr-clean:not(.is-room-row):focus-within .fr-btn.chat-ic-unread+.fr-btn.inv-hover,.fr-row.fr-clean:not(.is-room-row).is-invited .fr-btn.chat-ic-unread+.fr-btn.inv-hover{margin-left:6px}
@keyframes frDdIn{from{opacity:0;transform:translateY(-4px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}
.fr-dd-pill{position:fixed;z-index:2147483004;width:214px;padding:6px;border-radius:20px;background:#1b1834;border:1px solid rgba(167,139,250,.22);box-shadow:0 18px 44px rgba(0,0,0,.78);display:flex;flex-direction:column;gap:3px;animation:frDdIn 130ms cubic-bezier(.16,1,.3,1)}
.fr-dd-item{display:flex;align-items:center;gap:9px;width:100%;padding:8px 13px;border:0;border-radius:999px;background:transparent;color:rgba(255,255,255,.88);font-size:12px;font-weight:600;cursor:pointer;text-align:left;transition:background-color .13s,color .13s;outline:none}
.fr-dd-item:hover{background:rgba(139,92,246,.26);color:#fff}
.fr-dd-item.danger{color:#fda4af}
.fr-dd-item.danger:hover{background:rgba(244,63,94,.22);color:#fff}
.fr-dd-item svg{width:14px;height:14px;flex:none;pointer-events:none}
.ss-dd-wrap{position:relative}
.ss-dd-trigger{width:100%;height:40px;padding:0 16px;border-radius:999px;border:1px solid var(--ss-line);background:var(--ss-surface);color:var(--ss-fg);font-size:13.5px;font-weight:500;display:flex;align-items:center;justify-content:space-between;gap:10px;cursor:pointer;outline:none;transition:border-color var(--ss-ease),background-color var(--ss-ease)}
.ss-dd-trigger:hover,.ss-dd-trigger.open{border-color:var(--ss-accent);background:rgba(255,255,255,.075)}
.ss-dd-trigger svg{width:14px;height:14px;color:var(--ss-dim);transition:transform 150ms ease;flex:none}
.ss-dd-trigger.open svg{transform:rotate(180deg);color:#fff}
.ss-dd-menu{margin-top:6px;padding:6px;border-radius:18px;background:#1b1834;border:1px solid rgba(167,139,250,.22);box-shadow:0 16px 36px rgba(0,0,0,.68);display:flex;flex-direction:column;gap:3px;animation:frDdIn 130ms cubic-bezier(.16,1,.3,1)}
.ss-dd-opt{display:flex;align-items:center;justify-content:space-between;width:100%;padding:8px 13px;border:0;border-radius:999px;background:transparent;color:rgba(255,255,255,.84);font-size:12.5px;font-weight:600;text-align:left;cursor:pointer;transition:background-color .13s,color .13s;outline:none}
.ss-dd-opt:hover{background:rgba(255,255,255,.08);color:#fff}
.ss-dd-opt.on{background:rgba(123,91,245,.26);color:#ede9fe}
.fr-row.fr-clean .fr-btn.chat-ic-unread{position:relative;width:28px;height:28px;padding:0;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:rgba(123,91,245,.14);border:1px solid rgba(167,139,250,.28);color:#e2d9ff;transition:background-color .14s,border-color .14s,color .14s}
.fr-row.fr-clean .fr-btn.chat-ic-unread:hover{background:rgba(123,91,245,.34);border-color:rgba(196,181,253,.65);color:#fff;opacity:1}
.fr-row.fr-clean .fr-btn.chat-ic-unread svg{width:14px;height:14px;display:block;pointer-events:none}
.fr-chat-dot{position:absolute;top:-1px;right:-1px;width:8px;height:8px;border-radius:50%;background:#8b5cf6;box-shadow:0 0 0 2px var(--ss-modal,#141320),0 0 8px rgba(139,92,246,.85);pointer-events:none}
/* 1B Stacked Dual Party Tab */
.ss-party-card{padding:13px;border-radius:16px;background:linear-gradient(135deg,rgba(123,91,245,.16),rgba(123,91,245,.05));border:1px solid rgba(167,139,250,.28)}
.ss-party-card-hd{font-size:13px;font-weight:800;color:#fff;margin-bottom:8px;display:flex;align-items:center;justify-content:space-between}
.ss-party-card .btn{margin-top:12px}
.ss-party-or{display:flex;align-items:center;gap:10px;margin:14px 0 12px;font-size:10.5px;font-weight:800;letter-spacing:.08em;color:rgba(255,255,255,.36);text-transform:uppercase}
.ss-party-or::before,.ss-party-or::after{content:"";flex:1;height:1px;background:rgba(255,255,255,.09)}
.ss-party-join-card{padding:13px;border-radius:16px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.08)}
.ss-party-join-card .btn{margin-top:10px}
/* 2A Seamless Chat Inbox & Slide-In Thread */
.ss-chat-empty{padding:24px 12px;text-align:center;color:var(--ss-dim);font-size:12.5px;line-height:1.5}
.ss-chat-row-time{font-size:10.5px;color:rgba(255,255,255,.42);flex:none;font-variant-numeric:tabular-nums}
.ss-chat-row-prev{font-size:11.5px;color:var(--ss-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
.ss-chat-row-prev.live{color:#86efac;font-weight:600}
.ss-chat-row-prev.unread{color:#e9e4ff;font-weight:600}
.ss-chat-unread-dot{width:8px;height:8px;border-radius:50%;background:var(--ss-accent,#7b5bf5);flex:none;box-shadow:0 0 8px rgba(123,91,245,.65)}
.ss-chat-thread{display:flex;flex-direction:column;height:390px;margin:0 -6px}
.ss-chat-hd{display:flex;align-items:center;gap:8px;padding:0 6px 10px;border-bottom:1px solid rgba(255,255,255,.08);flex:none}
.ss-chat-back{width:28px;height:28px;border-radius:50%;border:0;background:rgba(255,255,255,.07);color:#fff;display:grid;place-items:center;cursor:pointer;flex:none;transition:background .14s}
.ss-chat-back:hover{background:rgba(255,255,255,.15)}
.ss-chat-clear{height:28px;min-width:28px;padding:0;border-radius:999px;border:1px solid transparent;background:rgba(255,255,255,.06);color:rgba(255,255,255,.62);display:inline-flex;align-items:center;justify-content:center;gap:4px;cursor:pointer;flex:none;transition:background .14s,color .14s,border-color .14s,padding .14s}
.ss-chat-clear:hover{background:rgba(248,113,113,.16);color:#fca5a5}
.ss-chat-clear.armed{padding:0 10px;background:rgba(239,68,68,.22);border-color:rgba(248,113,113,.52);color:#fecaca;font-size:11px;font-weight:700}
.ss-chat-clear[hidden]{display:none}
.ss-chat-hd-info{flex:1;min-width:0}
.ss-chat-hd-name{font-size:13.5px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-chat-hd-sub{font-size:11px;color:var(--ss-dim)}
.ss-chat-msgs{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:10px 6px;display:flex;flex-direction:column;gap:8px;scrollbar-width:thin}
.ss-msg-wrap{display:flex;flex-direction:column;max-width:88%}
.ss-msg-wrap.me{align-self:flex-end;align-items:flex-end}
.ss-msg-wrap.them{align-self:flex-start;align-items:flex-start}
.ss-msg-wrap.card-msg{width:100%;max-width:100%}
.ss-msg-bub{padding:8px 12px;border-radius:16px;font-size:12.5px;line-height:1.4;word-break:break-word;white-space:pre-wrap}
.ss-msg-wrap.me .ss-msg-bub{background:var(--ss-accent,#7b5bf5);color:#fff;border-bottom-right-radius:5px}
.ss-msg-wrap.them .ss-msg-bub{background:rgba(255,255,255,.08);color:var(--ss-fg);border-bottom-left-radius:5px}
.ss-msg-ts{font-size:10px;color:rgba(255,255,255,.38);margin-top:3px;padding:0 4px}
/* 3B Cinematic Banner Movie/Show Embed Card */
.ss-media-card{position:relative;width:100%;border-radius:16px;overflow:hidden;border:1px solid rgba(196,181,253,.28);background:#151226;cursor:pointer;text-align:left;padding:0;color:#fff;font-family:inherit;display:block;transition:transform .14s ease,border-color .16s ease,box-shadow .16s ease}
.ss-media-card:hover{transform:translateY(-1px);border-color:rgba(196,181,253,.62);box-shadow:0 10px 26px rgba(0,0,0,.48)}
.ss-media-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.42;filter:blur(1.5px) saturate(1.2);transform:scale(1.06);pointer-events:none}
.ss-media-scrim{position:absolute;inset:0;background:linear-gradient(135deg,rgba(16,13,32,.92) 0%,rgba(28,20,58,.72) 55%,rgba(16,13,32,.88) 100%);pointer-events:none}
.ss-media-body{position:relative;z-index:2;padding:11px;display:flex;flex-direction:column;gap:9px}
.ss-media-top{display:flex;align-items:center;gap:10px;min-width:0}
.ss-media-poster{width:40px;height:58px;border-radius:7px;object-fit:cover;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);flex:none}
.ss-media-meta{flex:1;min-width:0}
.ss-media-title{font-size:13.5px;font-weight:800;color:#fff;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-media-sub{font-size:11px;color:rgba(255,255,255,.76);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-media-open{width:100%;padding:6px 10px;border-radius:999px;background:rgba(255,255,255,.15);backdrop-filter:blur(8px);text-align:center;font-size:11.5px;font-weight:700;color:#fff;transition:background .15s}
.ss-media-card:hover .ss-media-open{background:var(--ss-accent,#7b5bf5)}
/* 4A In-Chat Invite Card (reuses .fr-inv3a + dimmed expired state) */
.ss-chat-inv{width:100%;border-radius:18px;overflow:hidden;background:#100d20;border:1px solid rgba(196,181,253,.26);box-shadow:0 10px 26px rgba(0,0,0,.48)}
.ss-chat-inv .fr-inv3a-hero{height:126px}
.ss-chat-inv .fr-inv3a-title{font-size:16.5px}
.ss-chat-inv .fr-inv3a-acts{padding:8px 12px 12px}
.ss-chat-inv .fr-inv3a-join{height:36px;font-size:12.5px}
.ss-chat-inv .fr-inv3a-close{width:36px;height:36px}
.ss-chat-inv .fr-inv3a-fill{transform:scaleX(1)}
.ss-chat-inv.is-expired{opacity:.62;filter:grayscale(.85);border-color:rgba(255,255,255,.1);box-shadow:none}
.ss-chat-inv.is-expired .fr-inv3a-hero{height:106px}
.ss-chat-inv-expired-btn{width:100%;height:34px;border-radius:10px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.06);color:rgba(255,255,255,.48);font-size:11.5px;font-weight:700;display:grid;place-items:center}
/* Chat Composer + Paste-to-Embed Bar */
.ss-chat-paste-bar{margin:6px 6px 0;padding:7px 9px;border-radius:12px;background:rgba(123,91,245,.16);border:1px solid rgba(167,139,250,.38);display:flex;align-items:center;gap:8px;flex:none}
.ss-chat-paste-thumb{width:28px;height:40px;border-radius:5px;object-fit:cover;background:rgba(255,255,255,.08);flex:none}
.ss-chat-paste-info{flex:1;min-width:0}
.ss-chat-paste-kicker{font-size:9.5px;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#c4b5fd}
.ss-chat-paste-title{font-size:12px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-chat-paste-x{width:22px;height:22px;border-radius:50%;border:0;background:rgba(255,255,255,.1);color:#fff;font-size:11px;cursor:pointer;flex:none;display:grid;place-items:center}
.ss-chat-compose{display:flex;align-items:center;gap:6px;padding:8px 6px 2px;border-top:1px solid rgba(255,255,255,.08);flex:none}
.ss-chat-compose input{flex:1;min-width:0;height:36px;padding:0 13px;border-radius:999px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);font-size:12.5px}
.ss-chat-compose input:focus{border-color:var(--ss-accent)}
.ss-chat-send{width:34px;height:34px;border-radius:50%;border:0;background:var(--ss-accent,#7b5bf5);color:#fff;display:grid;place-items:center;cursor:pointer;flex:none;transition:filter .14s}
.ss-chat-send:hover{filter:brightness(1.14)}
/* Incoming DM Notification Popup (with smooth timeout bar, hover-pause, clean slide-out) */
.fr-pop.fr-dm-pop{position:relative;overflow:hidden;padding:13px 14px 15px;border-radius:20px;background:color-mix(in srgb,#131024 94%,transparent);border:1px solid rgba(196,181,253,.28);box-shadow:0 2px 10px rgba(0,0,0,.45),0 20px 48px rgba(0,0,0,.76),inset 0 1px 0 rgba(255,255,255,.12);animation:ssEnterSlideRight 360ms cubic-bezier(.16,1,.3,1) forwards}
.fr-pop.fr-dm-pop.is-exiting{pointer-events:none;animation:ssExitSlideOut 320ms cubic-bezier(.4,0,.2,1) forwards}
.fr-dm-hd{display:flex;align-items:center;gap:10px;min-width:0}
.fr-dm-open-hit{display:block;width:100%;padding:0;border:0;background:none;color:inherit;text-align:left;cursor:pointer;font-family:inherit;outline:none}
.fr-dm-open-hit:hover .fr-dm-name{color:#c4b5fd}
.fr-dm-meta{flex:1;min-width:0}
.fr-dm-top{display:flex;align-items:center;gap:6px;min-width:0}
.fr-dm-name{font-size:13px;font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:color .14s}
.fr-dm-tag{font-size:10px;font-weight:700;padding:1.5px 7px;border-radius:999px;background:rgba(123,91,245,.26);color:#d8ccff;flex:none}
.fr-dm-msgs{display:flex;flex-direction:column;gap:2px;margin-top:3px}
.fr-dm-text{font-size:12.5px;color:rgba(255,255,255,.9);line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
.fr-dm-text.older{font-size:12px;color:rgba(255,255,255,.52);-webkit-line-clamp:1}
.fr-dm-media{margin-top:8px;padding:7px 9px;border-radius:12px;background:rgba(255,255,255,.06);border:1px solid rgba(196,181,253,.22);display:flex;align-items:center;gap:9px;min-width:0}
.fr-dm-poster{width:30px;height:44px;border-radius:5px;object-fit:cover;background:rgba(255,255,255,.08);flex:none}
.fr-dm-mtitle{font-size:12.5px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fr-dm-msub{font-size:11px;color:rgba(255,255,255,.62);margin-top:1px}
.fr-dm-acts{display:flex;align-items:center;gap:6px;margin-top:10px}
.fr-dm-input{flex:1;min-width:0;height:32px;padding:0 12px;border-radius:999px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.07);color:#fff;font-size:12px;outline:none;transition:border-color .15s,background .15s}
.fr-dm-input::placeholder{color:rgba(255,255,255,.45)}
.fr-dm-input:focus{border-color:#a78bfa;background:rgba(255,255,255,.1)}
.fr-dm-send{width:32px;height:32px;border-radius:999px;border:0;background:linear-gradient(135deg,#6347f5,#8b6cf8);color:#fff;display:grid;place-items:center;cursor:pointer;flex:none;transition:filter .14s,transform .12s}
.fr-dm-send:hover{filter:brightness(1.14);transform:translateY(-1px)}
@keyframes frDmBubIn{from{opacity:0;transform:translateY(6px) scale(.96)}to{opacity:1;transform:translateY(0) scale(1)}}
.fr-dm-acts.is-sent{justify-content:flex-end;margin-top:9px}
.fr-dm-sent-bub{max-width:88%;padding:5.5px 11px;border-radius:14px 14px 4px 14px;background:linear-gradient(135deg,#6347f5,#8b6cf8);color:#fff;font-size:12px;font-weight:500;line-height:1.35;display:inline-flex;align-items:center;gap:6px;box-shadow:0 4px 14px rgba(99,71,245,.36);animation:frDmBubIn .2s cubic-bezier(.22,1,.36,1)}
.fr-dm-sent-bub span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fr-dm-sent-bub svg{flex:none;opacity:.88}
.fr-dm-x{width:32px;height:32px;border-radius:999px;border:1px solid rgba(255,255,255,.11);background:rgba(255,255,255,.07);color:rgba(255,255,255,.75);display:grid;place-items:center;cursor:pointer;flex:none;transition:background .14s,color .14s}
.fr-dm-x:hover{background:rgba(255,255,255,.16);color:#fff}
.fr-dm-bar{position:absolute;left:0;right:0;bottom:0;height:3px;background:rgba(255,255,255,.08)}
.fr-dm-bar i{display:block;width:100%;height:100%;background:linear-gradient(90deg,#7b5bf5,#c4b5fd);transform-origin:left center;transform:scaleX(1);will-change:transform}
`;
    let root, pill, panel, frCtxMenu, toasts, frPopups, uiBuilt = false, lastView = "", createModeMenuOpen = false;
    let chatForceScrollBottom = false, chatAutoFocusPending = false, chatClearConfirmPub = "", chatClearConfirmTimer = 0;
    const Friends = (function() {
      const KIND = 20692;
      const DIR_KIND = 30078;
      const TAG = "ss-friends-v1";
      const DIR_TAG = "ss-user-v1";
      const INBOX_TAG = "ss-inbox-v1";
      const CAL_STORED_TAG = "ss-cal-v1";
      const SOCIAL_RELAYS = [
        "wss://nos.lol",
        "wss://relay.primal.net",
        "wss://nostr.mom",
        "wss://relay.snort.social",
        "wss://relay.ditto.pub",
        "wss://offchain.pub"
      ];
      const HEX64 = /^[0-9a-f]{64}$/;
      const ONLINE_TTL = 18e3;
      const INVITE_TTL = 10 * 60e3;
      const sockets = new Map();
      const inboxSubIds = new Map(); // ws -> active inbox subId
      const lastPersistAt = new Map(); // pub -> ms timestamp of last stored 30078 persist
      let lastPresenceAt = 0;
      let presencePushTimer = null;
      const seenEvents = new Map();
      const online = new Map(); // pub -> { at, name, username, avatar, watching, watchingKey, watchingType, watchingEp, watchingPoster, inRoom }
      const incomingInvites = new Map(); // id -> { id, pub, name, avatar, invite, title, at }
      const dismissedPopups = new Set();
      const invitedAt = new Map(); // pub -> ms timestamp
      const pendingInvitePubs = new Set();
      const pendingCalendar = new Map(); // request id -> { pub, parts, total, encoding, timer }
      let openFriendMenuPub = null;
      let openFriendMenuPos = null;
      const pendingStoredCal = new Map(); // subId -> { pub, bestEv, bestAt, doneCount, total, timer }
      const batchCalSeen = new Map(); // pub -> newest created_at processed by background prefetch
      let batchCalSub = "";
      let lastPresenceReplyAt = new Map();
      const lastCalendarRequestAt = new Map();
      const lastStoredCalPushAt = new Map(); // pub -> ms
      let storedCalPushTimer = null;
      let storedCalInFlight = false;

      // ---- E2E Friend Chat, 3B Movie/Show Embeds & 4A Expiring Chat Invites ----
      const CHAT_STORAGE_KEY = "stremiosync_chat_v1";
      const MAX_CHAT_PER_FRIEND = 80;
      const CHAT_POPUP_TTL_MS = 6500;
      const incomingChatPopups = new Map(); // pub -> { pub, msgId, name, username, avatar, text, media, at }
      let activeChatPub = "";
      let pendingChatEmbed = null; // { type, id, imdb, title, year, rating, poster, backdrop }
      let chatDraftText = "";
      const sentRoomInvites = new Map(); // roomCode -> Set<pub>
      const mediaMetaCache = new Map(); // "type:id" -> resolved meta
      let chatStore = (() => {
        try {
          const raw = localStorage.getItem(CHAT_STORAGE_KEY);
          const parsed = raw ? JSON.parse(raw) : null;
          if (parsed && typeof parsed === "object" && parsed.threads && typeof parsed.threads === "object") {
            return {
              threads: parsed.threads,
              unread: parsed.unread && typeof parsed.unread === "object" ? parsed.unread : {},
              clearedAt: parsed.clearedAt && typeof parsed.clearedAt === "object" ? parsed.clearedAt : {}
            };
          }
        } catch {}
        return { threads: {}, unread: {}, clearedAt: {} };
      })();

      function saveChatStore() {
        try {
          localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(chatStore));
        } catch {}
      }

      function getThread(pub) {
        if (!pub) return [];
        if (!Array.isArray(chatStore.threads[pub])) chatStore.threads[pub] = [];
        return chatStore.threads[pub];
      }

      function appendChatMsg(pub, msgObj, isIncoming, isStored) {
        if (!pub || !msgObj || !msgObj.id) return false;
        const clearedTs = Number(chatStore.clearedAt && chatStore.clearedAt[pub]) || 0;
        if (clearedTs && msgObj.ts && (isStored || (isIncoming && Date.now() - Number(msgObj.ts) > 3e4)) && Number(msgObj.ts) <= clearedTs) {
          return false;
        }
        const list = getThread(pub);
        if (list.some((m) => m && m.id === msgObj.id)) return false;
        list.push(msgObj);
        list.sort((a, b) => (a.ts || 0) - (b.ts || 0));
        if (list.length > MAX_CHAT_PER_FRIEND) {
          list.splice(0, list.length - MAX_CHAT_PER_FRIEND);
        }
        if (isIncoming) {
          const viewingThisThread = S.open && settings.tab === "chat" && activeChatPub === pub;
          if (!viewingThisThread) {
            chatStore.unread[pub] = (Number(chatStore.unread[pub]) || 0) + 1;
          }
        }
        saveChatStore();
        return true;
      }

      function markChatRead(pub) {
        if (!pub) return;
        if (chatStore.unread[pub]) {
          delete chatStore.unread[pub];
          saveChatStore();
        }
      }

      function unreadChatFor(pub) {
        return Number(chatStore.unread[pub]) || 0;
      }

      function unreadChatCount() {
        let sum = 0;
        for (const pub of Object.keys(chatStore.unread)) {
          if (settings.friends.some((f) => f.pub === pub && f.status === "friend")) {
            sum += Number(chatStore.unread[pub]) || 0;
          }
        }
        return sum;
      }

      function formatRelTime(ts) {
        const diff = Math.max(0, Date.now() - (Number(ts) || 0));
        if (diff < 60e3) return "now";
        if (diff < 3600e3) return Math.floor(diff / 60e3) + "m";
        if (diff < 86400e3) return Math.floor(diff / 3600e3) + "h";
        return Math.floor(diff / 86400e3) + "d";
      }

      function parseStreamUrlForChat(rawText) {
        const s = String(rawText || "").trim();
        if (!s) return null;
        const urlMatch = s.match(/(?:https?:\/\/\S+|magnet:\?\S+)/i);
        if (!urlMatch) return null;
        const matchedUrl = urlMatch[0];
        let rawName = "";
        let isStreamLike = false;

        if (/^magnet:\?/i.test(matchedUrl)) {
          isStreamLike = true;
          const dnMatch = matchedUrl.match(/[?&]dn=([^&]+)/i);
          if (dnMatch) {
            try { rawName = decodeURIComponent(dnMatch[1].replace(/\+/g, " ")); } catch { rawName = dnMatch[1]; }
          }
        } else {
          let u;
          try { u = new URL(matchedUrl); } catch { return null; }
          const host = (u.hostname || "").toLowerCase();
          const pathname = u.pathname || "";
          const segments = pathname.split("/").filter(Boolean);
          const lastSegRaw = segments.length ? segments[segments.length - 1] : "";
          let lastSeg = lastSegRaw;
          try { lastSeg = decodeURIComponent(lastSegRaw.replace(/\+/g, " ")); } catch {}
          const hasVideoExt = /\.(mkv|mp4|avi|m4v|mov|webm|ts|m2ts)$/i.test(lastSeg);
          const isAddonOrDebrid = /(?:torrentio|strem\.fun|mediafusion|comet|jackettio|debridio|stremthru|elfhosted|real-debrid|alldebrid|premiumize|torbox|rdeb\.io|debrid)/i.test(host) ||
            /\/(?:resolve|playback|stream|download)\//i.test(pathname) ||
            /^(?:127\.0\.0\.1|localhost)$/i.test(host);
          if (!hasVideoExt && !isAddonOrDebrid) return null;
          isStreamLike = true;
          rawName = lastSeg.replace(/\.(mkv|mp4|avi|m4v|mov|webm|ts|m2ts)$/i, "");
        }

        if (!isStreamLike) return null;

        let cleaned = String(rawName || "")
          .replace(/^\[[^\]]+\]\s*/, "")
          .replace(/^\([^)]+\)\s*/, "")
          .trim();

        let type = "movie";
        let year = "";
        let season = 0;
        let episode = 0;
        let cutIdx = cleaned.length;

        const seMatch = cleaned.match(/(?:^|[._\s-])S(\d{1,2})[._\s-]*E(\d{1,3})\b/i) ||
          cleaned.match(/(?:^|[._\s-])(\d{1,2})x(\d{1,3})\b/i);
        if (seMatch) {
          season = parseInt(seMatch[1], 10) || 0;
          episode = parseInt(seMatch[2], 10) || 0;
        }
        const qMatch = cleaned.match(/(?:^|[._\s-(\[])(2160p|1080p|720p|480p|4K)(?:[._\s-)\]]|$)/i);
        const streamQuality = qMatch ? qMatch[1].toUpperCase().replace("P", "p") : "";

        const epMatch = cleaned.match(/(?:^|[._\s-])(?:S\d{1,2}[._\s-]*E\d{1,3}|Season[._\s-]+\d{1,2}|\d{1,2}x\d{1,3}|(?:Episode|Ep)[._\s-]+\d{1,4}|S\d{1,2}(?=[._\s-]+(?:Complete|Pack|2160p|1080p|720p|480p|WEB|BluRay|HDTV)))/i);
        if (epMatch && typeof epMatch.index === "number" && epMatch.index > 0) {
          type = "series";
          cutIdx = Math.min(cutIdx, epMatch.index);
        }

        const techRe = /(?:^|[._\s-(\[])(2160p|1080p|720p|480p|4K|UHD|HDR\d*|SDR|DV|DoVi|WEB[._-]?DL|WEBRip|Blu[._-]?Ray|BDRip|BRRip|REMUX|HDTV|DVDRip|HDCAM|CAM|TS|TELESYNC|DCP|x264|x265|H\.?264|H\.?265|HEVC|AVC|AV1|AAC|AC3|EAC3|DDP|DTS|TrueHD|Atmos|FLAC|10bit|NF|AMZN|ATVP|DSNP|HMAX|PROPER|REPACK|EXTENDED|UNRATED|IMAX|MULTI|DUAL)(?:[._\s-)\]]|$)/i;
        const techMatch = cleaned.slice(0, cutIdx).match(techRe);
        if (techMatch && typeof techMatch.index === "number" && techMatch.index > 0) {
          cutIdx = Math.min(cutIdx, techMatch.index);
        }

        let head = cleaned.slice(0, cutIdx);
        const yearMatches = Array.from(head.matchAll(/(?:^|[._\s(\[-])(19\d{2}|20[0-3]\d)(?:[._\s)\]-]|$)/g));
        if (yearMatches.length) {
          const picked = yearMatches[yearMatches.length - 1];
          const yIdx = typeof picked.index === "number" ? picked.index : -1;
          if (yIdx > 0) {
            year = picked[1];
            head = head.slice(0, yIdx);
          }
        }

        const query = head
          .replace(/\[[^\]]*\]/g, " ")
          .replace(/[._]+/g, " ")
          .replace(/[\s-]+$/g, "")
          .replace(/\s+/g, " ")
          .trim();

        const safeStreamUrl = /^(?:https?:\/\/|magnet:\?)/i.test(matchedUrl) ? matchedUrl.slice(0, 1500) : "";
        const isGeneric = !query || query.length < 2 || /^(?:video|stream|file|movie|episode|index|playlist|master|null|\d+)$/i.test(query);
        if (isGeneric) {
          const curHash = String(window.location && window.location.hash || "");
          const curDetail = curHash.match(/^#\/detail\/(movie|series)\/([^/?#]+)/i);
          if (curDetail) {
            const dtype = curDetail[1].toLowerCase();
            const did = decodeURIComponent(curDetail[2]);
            const dimdbMatch = did.match(/(tt\d{6,10})/i);
            const dimdb = dimdbMatch ? dimdbMatch[1].toLowerCase() : "";
            return {
              type: dtype,
              id: did,
              imdb: dimdb,
              title: dimdb || did,
              year: "",
              rating: "",
              poster: dimdb ? "https://images.metahub.space/poster/small/" + dimdb + "/img" : "",
              backdrop: dimdb ? "https://images.metahub.space/background/large/" + dimdb + "/img" : "",
              streamUrl: safeStreamUrl,
              streamQuality,
              season,
              episode,
              _matchedUrl: matchedUrl,
              _isStreamUrl: true
            };
          }
          if (safeStreamUrl && (/\.(mkv|mp4|avi|m4v|mov|webm|ts|m2ts)(?:[?#]|$)/i.test(safeStreamUrl) || /^magnet:\?/i.test(safeStreamUrl))) {
            return {
              type: "movie",
              id: "",
              imdb: "",
              title: rawName || "Direct Stream",
              year: "",
              rating: "",
              poster: "",
              backdrop: "",
              streamUrl: safeStreamUrl,
              streamQuality,
              season,
              episode,
              _matchedUrl: matchedUrl,
              _isStreamUrl: true
            };
          }
          return null;
        }

        return {
          type,
          id: "",
          imdb: "",
          title: query,
          year,
          rating: "",
          poster: "",
          backdrop: "",
          searchQuery: query,
          searchYear: year,
          streamUrl: safeStreamUrl,
          streamQuality,
          season,
          episode,
          _matchedUrl: matchedUrl,
          _isStreamUrl: true
        };
      }

      function parseMediaUrlForChat(rawText) {
        const s = String(rawText || "").trim();
        if (!s) return null;
        // Stremio detail URL or deep link: web.stremio.com/#/detail/movie/tt1234567 or stremio:///detail/series/tt1234567
        const mStremio = s.match(/(?:stremio:\/\/\/|#\/)detail\/(movie|series)\/([^/?#\s]+)/i);
        if (mStremio) {
          const type = mStremio[1].toLowerCase();
          const id = decodeURIComponent(mStremio[2]);
          const imdbMatch = id.match(/(tt\d{6,10})/i);
          const imdb = imdbMatch ? imdbMatch[1].toLowerCase() : "";
          return {
            type,
            id,
            imdb,
            title: imdb || id,
            year: "",
            rating: "",
            poster: imdb ? "https://images.metahub.space/poster/small/" + imdb + "/img" : "",
            backdrop: imdb ? "https://images.metahub.space/background/large/" + imdb + "/img" : ""
          };
        }
        // IMDb URL or bare tt1234567
        const mImdb = s.match(/(?:imdb\.com\/title\/|\b)(tt\d{6,10})\b/i);
        if (mImdb) {
          const imdb = mImdb[1].toLowerCase();
          return {
            type: "movie",
            id: imdb,
            imdb,
            title: imdb,
            year: "",
            rating: "",
            poster: "https://images.metahub.space/poster/small/" + imdb + "/img",
            backdrop: "https://images.metahub.space/background/large/" + imdb + "/img"
          };
        }
        // TMDb URL: themoviedb.org/(movie|tv)/12345-slug
        const mTmdb = s.match(/themoviedb\.org\/(movie|tv)\/(\d+)(?:-([a-z0-9-]+))?/i);
        if (mTmdb) {
          const type = mTmdb[1].toLowerCase() === "tv" ? "series" : "movie";
          const slug = (mTmdb[3] || "").replace(/-/g, " ").trim();
          return { type, id: "tmdb:" + mTmdb[2], imdb: "", title: slug || (type === "series" ? "TV Series" : "Movie"), year: "", rating: "", poster: "", backdrop: "", searchQuery: slug };
        }
        // Trakt or Letterboxd URL
        const mTrakt = s.match(/trakt\.tv\/(movies|shows)\/([a-z0-9-]+)/i);
        if (mTrakt) {
          const type = mTrakt[1].toLowerCase() === "shows" ? "series" : "movie";
          const slug = mTrakt[2].replace(/-\d{4}$/, "").replace(/-/g, " ").trim();
          return { type, id: "", imdb: "", title: slug || "Title", year: "", rating: "", poster: "", backdrop: "", searchQuery: slug };
        }
        const mLb = s.match(/letterboxd\.com\/film\/([a-z0-9-]+)/i);
        if (mLb) {
          const slug = mLb[1].replace(/-/g, " ").trim();
          return { type: "movie", id: "", imdb: "", title: slug || "Movie", year: "", rating: "", poster: "", backdrop: "", searchQuery: slug };
        }
        // Copied streaming / debrid / addon resolve / magnet URLs
        const mStream = parseStreamUrlForChat(s);
        if (mStream) return mStream;
        return null;
      }

      function pickBestCinemetaMatch(metas, query, targetYear) {
        if (!Array.isArray(metas) || !metas.length) return null;
        const norm = (str) => String(str || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        const qNorm = norm(query);
        let best = null;
        let bestScore = -1;
        for (let i = 0; i < Math.min(metas.length, 12); i++) {
          const item = metas[i];
          if (!item || !item.id || !item.name) continue;
          let score = Math.max(0, 12 - i);
          const nNorm = norm(item.name);
          if (nNorm === qNorm) score += 120;
          else if (nNorm.startsWith(qNorm) || qNorm.startsWith(nNorm)) score += 65;
          else if (nNorm.includes(qNorm)) score += 35;
          if (targetYear) {
            const rel = String(item.releaseInfo || item.year || "");
            if (rel.includes(String(targetYear))) score += 55;
          }
          if (/^tt\d+$/i.test(item.id)) score += 15;
          if (score > bestScore) {
            bestScore = score;
            best = { item, score };
          }
        }
        return best;
      }

      async function hydrateMediaMeta(media) {
        if (!media || typeof media !== "object") return media;
        const key = (media.type || "movie") + ":" + (media.imdb || media.id || media.searchQuery || media.title || "") + ":" + (media.searchYear || "");
        const cached = mediaMetaCache.get(key);
        if (cached) {
          Object.assign(media, cached);
          return media;
        }
        try {
          if (media.imdb && /^tt\d{6,10}$/i.test(media.imdb)) {
            const order = media.type === "series" ? ["series", "movie"] : ["movie", "series"];
            for (const kind of order) {
              const r = await fetch("https://v3-cinemeta.strem.io/meta/" + kind + "/" + encodeURIComponent(media.imdb) + ".json");
              if (!r.ok) continue;
              const j = await r.json();
              const m = j && j.meta;
              if (m && m.name) {
                const resolved = {
                  type: kind,
                  id: media.imdb,
                  imdb: media.imdb,
                  title: String(m.name).slice(0, 100),
                  year: String(m.releaseInfo || m.year || "").slice(0, 16),
                  rating: m.imdbRating ? String(m.imdbRating).slice(0, 6) : "",
                  poster: (typeof m.poster === "string" && /^https:\/\//i.test(m.poster)) ? m.poster : "https://images.metahub.space/poster/small/" + media.imdb + "/img",
                  backdrop: (typeof m.background === "string" && /^https:\/\//i.test(m.background)) ? m.background : "https://images.metahub.space/background/large/" + media.imdb + "/img"
                };
                mediaMetaCache.set(key, resolved);
                Object.assign(media, resolved);
                return media;
              }
            }
          } else if (media.searchQuery) {
            const order = media.type === "series" ? ["series", "movie"] : ["movie", "series"];
            let winning = null;
            for (const kind of order) {
              const r = await fetch("https://v3-cinemeta.strem.io/catalog/" + kind + "/top/search=" + encodeURIComponent(media.searchQuery) + ".json");
              if (!r.ok) continue;
              const j = await r.json();
              const cand = pickBestCinemetaMatch(j && j.metas, media.searchQuery, media.searchYear || media.year);
              if (cand && (!winning || cand.score > winning.score)) {
                winning = { kind, item: cand.item, score: cand.score };
              }
              if (winning && winning.score >= 130) break;
            }
            if (winning && winning.item && winning.item.id) {
              const first = winning.item;
              const kind = winning.kind;
              const imdb = /^tt\d+$/i.test(first.id) ? first.id : "";
              const resolved = {
                type: kind,
                id: first.id,
                imdb,
                title: String(first.name || media.title || first.id).slice(0, 100),
                year: String(first.releaseInfo || first.year || media.searchYear || "").slice(0, 16),
                rating: first.imdbRating ? String(first.imdbRating).slice(0, 6) : "",
                poster: (typeof first.poster === "string" && /^https:\/\//i.test(first.poster)) ? first.poster : (imdb ? "https://images.metahub.space/poster/small/" + imdb + "/img" : ""),
                backdrop: (typeof first.background === "string" && /^https:\/\//i.test(first.background)) ? first.background : (imdb ? "https://images.metahub.space/background/large/" + imdb + "/img" : "")
              };
              mediaMetaCache.set(key, resolved);
              Object.assign(media, resolved);
              return media;
            }
          }
        } catch {}
        return media;
      }

      function expireInvitesInChat(pub, matchFn, reason) {
        const list = getThread(pub);
        let changed = false;
        for (const m of list) {
          if (m && m.kind === "invite" && !m.expired && matchFn(m)) {
            m.expired = true;
            m.expiredReason = reason || "Lobby ended";
            changed = true;
          }
        }
        if (changed) {
          saveChatStore();
          renderSoon();
        }
        return changed;
      }

      function expireOutgoingInvitesForRoom(code, reason) {
        if (!code) return;
        const cleanCode = String(code).trim();
        const invitedPubs = sentRoomInvites.get(cleanCode);
        if (invitedPubs) {
          for (const pub of invitedPubs) {
            sendDirect(pub, { t: "room_invite_expire", roomCode: cleanCode, reason: reason || "Lobby ended" }, "ss-invexp-" + cleanCode.slice(0, 8));
            expireInvitesInChat(pub, (m) => m.fromMe && (!m.roomCode || m.roomCode === cleanCode), reason || "Lobby ended");
          }
          sentRoomInvites.delete(cleanCode);
        } else {
          // Also expire any local outgoing live invite matching this roomCode
          for (const pub of Object.keys(chatStore.threads)) {
            expireInvitesInChat(pub, (m) => m.fromMe && m.roomCode === cleanCode, reason || "Lobby ended");
          }
        }
      }

      function sendChatMessage(pub, rawText, explicitMedia) {
        const f = settings.friends.find((x) => x.pub === pub && x.status === "friend");
        if (!f) return { ok: false, error: "Friend not found" };
        let text = String(rawText || "").trim();
        let media = explicitMedia ? Object.assign({}, explicitMedia) : (pendingChatEmbed ? Object.assign({}, pendingChatEmbed) : null);
        if (!media && text) {
          const parsed = parseMediaUrlForChat(text);
          if (parsed) {
            media = parsed;
            if (/^https?:\/\/\S+$|^stremio:\/\/\/\S+$|^magnet:\?\S+$|^tt\d{6,10}$/i.test(text)) {
              text = "";
            } else if (parsed._isStreamUrl && parsed._matchedUrl) {
              text = text.split(parsed._matchedUrl).join("").replace(/\s+/g, " ").trim();
            }
          }
        }
        if (media) {
          delete media._matchedUrl;
          delete media._isStreamUrl;
        }
        if (!text && !media) return { ok: false, error: "Empty message" };
        const msgId = "dm_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
        const now = Date.now();
        const entry = {
          id: msgId,
          kind: media ? "media" : "text",
          fromMe: true,
          text: text.slice(0, 1000),
          media: media || null,
          ts: now
        };
        appendChatMsg(pub, entry, false);
        pendingChatEmbed = null;
        chatDraftText = "";
        renderSoon();

        const finalizeAndSend = async () => {
          if (entry.media && (!entry.media.imdb || !entry.media.title || /^tt\d+$/i.test(entry.media.title) || !entry.media.backdrop)) {
            await hydrateMediaMeta(entry.media);
            saveChatStore();
            renderSoon();
          }
          const prof = myProfilePayload();
          sendDirect(pub, {
            t: "chat_msg",
            id: entry.id,
            text: entry.text,
            media: entry.media ? {
              type: entry.media.type || "movie",
              id: entry.media.id || entry.media.imdb || "",
              imdb: entry.media.imdb || "",
              title: String(entry.media.title || "").slice(0, 100),
              year: String(entry.media.year || "").slice(0, 16),
              rating: String(entry.media.rating || "").slice(0, 6),
              poster: entry.media.poster || "",
              backdrop: entry.media.backdrop || "",
              streamUrl: entry.media.streamUrl || "",
              streamQuality: entry.media.streamQuality || "",
              season: Number(entry.media.season) || 0,
              episode: Number(entry.media.episode) || 0
            } : null,
            ts: entry.ts,
            username: prof.username,
            name: prof.name,
            avatar: prof.avatar
          }, "ss-dm-" + entry.id);
        };
        void finalizeAndSend();
        return { ok: true, id: msgId, friendName: displayLabel(f), displayText: entry.text || (entry.media ? entry.media.title : "") };
      }

      function openChatWith(pub) {
        if (!pub) return;
        activeChatPub = pub;
        pendingChatEmbed = null;
        chatDraftText = "";
        chatClearConfirmPub = "";
        clearTimeout(chatClearConfirmTimer);
        chatForceScrollBottom = true;
        chatAutoFocusPending = true;
        markChatRead(pub);
        dismissChatPopup(pub, true);
        if (!S.open) toggle();
        settings.tab = "chat";
        save();
        lastView = "";
        render();
      }

      function closeChatThread() {
        activeChatPub = "";
        pendingChatEmbed = null;
        chatDraftText = "";
        chatClearConfirmPub = "";
        clearTimeout(chatClearConfirmTimer);
        chatAutoFocusPending = false;
        lastView = "";
        render();
      }

      function clearChatThread(pub) {
        if (!pub) return;
        chatStore.threads[pub] = [];
        delete chatStore.unread[pub];
        if (!chatStore.clearedAt || typeof chatStore.clearedAt !== "object") chatStore.clearedAt = {};
        chatStore.clearedAt[pub] = Date.now();
        chatClearConfirmPub = "";
        clearTimeout(chatClearConfirmTimer);
        dismissChatPopup(pub, true);
        saveChatStore();
        renderSoon();
      }

      function hasChatMessages(pub) {
        return getThread(pub).length > 0;
      }

      function setPendingChatEmbedFromText(raw) {
        const parsed = parseMediaUrlForChat(raw);
        if (!parsed) return false;
        pendingChatEmbed = parsed;
        renderSoon();
        void hydrateMediaMeta(parsed).then(() => {
          if (pendingChatEmbed === parsed) renderSoon();
        });
        return true;
      }

      function clearPendingChatEmbed() {
        pendingChatEmbed = null;
        renderSoon();
      }
      const searchSubs = new Map(); // subId -> { query, results: Map<pub, entry>, doneCount, total }
      let searchState = { query: "", loading: false, results: [], error: "" };
      let editingUsername = false;
      let mySk = null, myPub = "", started = false;
      const enc = new TextEncoder();

      function normalizeUsername(raw) {
        return String(raw || "")
          .trim()
          .replace(/^@+/, "")
          .toLowerCase()
          .replace(/\s+/g, "_")
          .replace(/[^\p{L}\p{N}._-]/gu, "")
          .slice(0, 24);
      }

      function suggestedUsername() {
        const base = normalizeUsername(settings.name || suggestedWelcomeName());
        return base.length >= 2 ? base : "";
      }

      function parseFriendId(raw) {
        const s = String(raw || "").trim();
        const cleaned = s.replace(/^ss-/i, "").replace(/\s+/g, "").toLowerCase();
        return HEX64.test(cleaned) ? cleaned : null;
      }

      function formatFriendId(pub) {
        return pub ? "SS-" + pub : "";
      }

      function shortId(pub) {
        return pub ? "SS-" + pub.slice(0, 8) + "…" + pub.slice(-6) : "";
      }

      async function initKeys() {
        if (mySk && myPub) return;
        const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode("stremiosync/friends/v1|" + settings.nostrSeed)));
        mySk = hash;
        myPub = getPublicKey(mySk);
      }

      function findFriend(pub) {
        return settings.friends.find((f) => f.pub === pub) || null;
      }

      function upsertFriend(pub, patch) {
        let f = findFriend(pub);
        if (!f) {
          f = {
            pub,
            username: patch.username || "",
            name: patch.name || (patch.username ? "@" + patch.username : "Friend"),
            avatar: patch.avatar ?? null,
            status: patch.status || "outgoing",
            addedAt: Date.now()
          };
          settings.friends.push(f);
        } else {
          if (patch.username) f.username = patch.username;
          if (patch.name) f.name = patch.name;
          if (patch.avatar !== undefined && patch.avatar !== null) f.avatar = patch.avatar;
          if (patch.status) f.status = patch.status;
        }
        save();
        if (typeof syncWatchPollTimer === "function") syncWatchPollTimer();
        return f;
      }

      function removeFriendLocal(pub) {
        settings.friends = settings.friends.filter((f) => f.pub !== pub);
        settings.removedFriends[pub] = Math.floor(Date.now() / 1e3);
        online.delete(pub);
        for (const [id, inv] of incomingInvites) {
          if (inv.pub === pub) incomingInvites.delete(id);
        }
        save();
        if (typeof syncWatchPollTimer === "function") syncWatchPollTimer();
      }

      function relaysList() {
        const list = [...SOCIAL_RELAYS];
        const raw = (settings.server || "").trim();
        if (raw && /wss?:\/\//i.test(raw)) {
          for (const part of raw.split(",")) {
            const u = part.trim();
            if (/^wss?:\/\//i.test(u) && !list.includes(u)) list.push(u);
          }
        }
        return list.slice(0, 7);
      }

      function broadcastEvent(ev) {
        const frame = JSON.stringify(["EVENT", ev]);
        let sent = 0;
        for (const ws2 of sockets.values()) {
          if (ws2 && ws2.readyState === 1) {
            try { ws2.send(frame); sent++; } catch (e) {}
          }
        }
        return sent > 0;
      }

      function sendDirect(targetPub, payload, persistTag, targetWs) {
        if (!mySk || !myPub || !HEX64.test(targetPub) || targetPub === myPub) return false;
        try {
          const cleanPayload = Object.assign({}, payload);
          if ((cleanPayload.t === "friend_req" || cleanPayload.t === "friend_acc" || cleanPayload.t === "presence") && !cleanPayload.name) {
            cleanPayload.name = cleanPayload.username || "Friend";
          }
          const ck = getConversationKey(mySk, targetPub);
          const content = v2.encrypt(JSON.stringify(cleanPayload), ck);
          const nowSec = Math.floor(Date.now() / 1e3);
          const evLive = finalizeEvent({
            created_at: nowSec,
            kind: KIND,
            tags: [["p", targetPub], ["t", TAG]],
            content
          }, mySk);
          const sendEv = (ev) => {
            if (targetWs) {
              if (targetWs.readyState === 1) {
                try { targetWs.send(JSON.stringify(["EVENT", ev])); return true; } catch (e) { return false; }
              }
              return false;
            }
            return broadcastEvent(ev);
          };
          let ok = sendEv(evLive);
          if (persistTag) {
            // Unified relationship d-tag ensures newer req/acc/rem atomically overwrites stale relay events
            const dTag = (persistTag === "ss-req" || persistTag === "ss-acc" || persistTag === "ss-rem")
              ? "ss-rel-" + targetPub
              : persistTag + "-" + targetPub;
            const evStored = finalizeEvent({
              created_at: nowSec,
              kind: DIR_KIND,
              tags: [["d", dTag], ["p", targetPub], ["t", INBOX_TAG]],
              content
            }, mySk);
            ok = sendEv(evStored) || ok;
          }
          return ok;
        } catch (err) {
          log.warn("Friends sendDirect failed:", err);
          return false;
        }
      }

      async function packCalendar(snapshot) {
        let bytes = enc.encode(JSON.stringify(snapshot));
        if (bytes.length > 3e6) throw new Error("Calendar is too large to share");
        let encoding = "json";
        if (typeof CompressionStream === "function") {
          const stream = new CompressionStream("gzip");
          const writer = stream.writable.getWriter();
          const output = new Response(stream.readable).arrayBuffer();
          await writer.write(bytes);
          await writer.close();
          bytes = new Uint8Array(await output);
          encoding = "gzip";
        }
        let binary = "";
        for (let i = 0; i < bytes.length; i += 8192) {
          binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
        }
        return { encoding, data: btoa(binary) };
      }

      async function unpackCalendar(data, encoding) {
        if (data.length > 4e6) throw new Error("Calendar reply is too large");
        const binary = atob(data);
        let bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
        if (encoding === "gzip") {
          if (typeof DecompressionStream !== "function") throw new Error("Compressed calendar not supported");
          const stream = new DecompressionStream("gzip");
          const writer = stream.writable.getWriter();
          const output = new Response(stream.readable).arrayBuffer();
          await writer.write(bytes);
          await writer.close();
          bytes = new Uint8Array(await output);
        } else if (encoding !== "json") {
          throw new Error("Unknown calendar format");
        }
        if (bytes.length > 3e6) throw new Error("Calendar reply is too large");
        return JSON.parse(new TextDecoder().decode(bytes));
      }

      async function sendCalendarSnapshot(pub, id) {
        try {
          const bridge = window.TVTimeCalendarFriendBridge;
          if (!bridge?.getSnapshot) throw new Error("TVTime Calendar is not installed or enabled");
          const snapshot = await bridge.getSnapshot();
          if (findFriend(pub)?.status !== "friend" || settings.shareCalendar === false) return;
          const packed = await packCalendar(snapshot);
          const size = 6000;
          const total = Math.ceil(packed.data.length / size);
          if (!total || total > 120) throw new Error("Calendar reply exceeds the relay limit");
          log.info("Friends calendar reply prepared in " + total + " encrypted chunks");
          for (let index = 0; index < total; index++) {
            const chunk = packed.data.slice(index * size, (index + 1) * size);
            if (!sendDirect(pub, { t: "calendar_chunk", id, index, total, encoding: packed.encoding, data: chunk })) {
              throw new Error("Could not send calendar reply");
            }
            if (index + 1 < total) await new Promise((resolve) => setTimeout(resolve, 90));
          }
        } catch (err) {
          log.warn("Friends calendar reply failed:", err);
          sendDirect(pub, { t: "calendar_error", id, message: String(err?.message || err).slice(0, 120) });
        }
      }

      function handleBatchCalEvent(ev) {
        if (!ev || ev.kind !== DIR_KIND || !ev.pubkey || ev.pubkey === myPub) return;
        const f = findFriend(ev.pubkey);
        if (!f || f.status !== "friend") return;
        const ts = Number(ev.created_at || 0);
        if (ts <= (batchCalSeen.get(ev.pubkey) || 0)) return;
        try {
          if (!verifyEvent(ev)) return;
          const ck = getConversationKey(mySk, ev.pubkey);
          const msg = JSON.parse(v2.decrypt(String(ev.content || ""), ck));
          if (!msg || msg.t !== "calendar_stored" || typeof msg.data !== "string") return;
          batchCalSeen.set(ev.pubkey, ts);
          const pub = ev.pubkey;
          const updatedAt = Number(msg.fetchedAt) || ts * 1000;
          unpackCalendar(msg.data, msg.encoding || "json")
            .then((snap) => window.TVTimeCalendarFriendBridge?.cacheSnapshot?.(pub, snap, { offline: true, updatedAt }))
            .catch(() => {});
        } catch (e) {}
      }

      function prefetchAllFriendsStoredCalendars() {
        if (!started || !mySk || !myPub) return;
        const pubs = settings.friends.filter((f) => f.status === "friend").map((f) => f.pub);
        if (!pubs.length) return;
        const openSockets = [...sockets.values()].filter((ws2) => ws2 && ws2.readyState === 1);
        if (!openSockets.length) return;
        if (batchCalSub) {
          const closeFrame = JSON.stringify(["CLOSE", batchCalSub]);
          for (const ws2 of openSockets) try { ws2.send(closeFrame); } catch (e) {}
        }
        batchCalSub = "ssb-" + Math.random().toString(36).slice(2, 8);
        const frame = JSON.stringify(["REQ", batchCalSub, { kinds: [DIR_KIND], authors: pubs, "#p": [myPub], "#t": [CAL_STORED_TAG], limit: 40 }]);
        for (const ws2 of openSockets) try { ws2.send(frame); } catch (e) {}
      }

      function sendOfflineNow() {
        try {
          if (!mySk || !myPub) return;
          for (const f of settings.friends) {
            if (f.status === "friend") sendDirect(f.pub, { t: "offline" });
          }
        } catch (e) {}
      }

      function stripDefaultPoster(item) {
        if (!item || typeof item !== "object") return item;
        const defUrl = item.imdb ? "https://images.metahub.space/poster/small/" + item.imdb + "/img" : "";
        if (defUrl && item.poster === defUrl) {
          const copy = Object.assign({}, item);
          delete copy.poster;
          return copy;
        }
        return item;
      }

      function makeCompactSnapshot(snapshot) {
        const nowMs = Date.now();
        const upcomingEps = Array.isArray(snapshot.episodes)
          ? snapshot.episodes.filter((ep) => {
              const t = new Date(ep.airDate).getTime();
              return Number.isFinite(t) && t >= nowMs - 86400e3;
            }).slice(0, 120)
          : [];
        const compactStats = snapshot.stats ? Object.assign({}, snapshot.stats, {
          recentFeed: Array.isArray(snapshot.stats.recentFeed) ? snapshot.stats.recentFeed.slice(0, 15) : [],
          topShows: Array.isArray(snapshot.stats.topShows) ? snapshot.stats.topShows.slice(0, 12) : []
        }) : null;
        return {
          version: 1,
          fetchedAt: snapshot.fetchedAt || nowMs,
          traktUsername: snapshot.traktUsername || "",
          episodes: upcomingEps,
          shows: Array.isArray(snapshot.shows) ? snapshot.shows.slice(0, 500).map(stripDefaultPoster) : [],
          movies: Array.isArray(snapshot.movies) ? snapshot.movies.slice(0, 600).map(stripDefaultPoster) : [],
          stats: compactStats,
          customLists: Array.isArray(snapshot.customLists) ? snapshot.customLists : [],
          statsOrder: Array.isArray(snapshot.statsOrder) ? snapshot.statsOrder : []
        };
      }

      function publishStoredCalendarToFriend(pub, packed, fetchedAt) {
        if (!mySk || !myPub || !HEX64.test(pub) || pub === myPub) return false;
        try {
          const ck = getConversationKey(mySk, pub);
          const content = v2.encrypt(JSON.stringify({
            t: "calendar_stored",
            v: 1,
            fetchedAt: fetchedAt || Date.now(),
            encoding: packed.encoding,
            data: packed.data
          }), ck);
          const ev = finalizeEvent({
            created_at: Math.floor(Date.now() / 1e3),
            kind: DIR_KIND,
            tags: [["d", "ss-cal-snap-" + pub], ["p", pub], ["t", CAL_STORED_TAG]],
            content
          }, mySk);
          return broadcastEvent(ev);
        } catch (err) {
          log.warn("Friends stored calendar publish failed:", err);
          return false;
        }
      }

      async function publishStoredCalendarToAllFriends(force) {
        if (!started || !mySk || !myPub || settings.shareCalendar === false) return;
        if (storedCalInFlight) return;
        const accepted = settings.friends.filter((f) => f.status === "friend");
        if (!accepted.length) return;
        const openSockets = [...sockets.values()].filter((ws2) => ws2 && ws2.readyState === 1);
        if (!openSockets.length) return;
        const bridge = window.TVTimeCalendarFriendBridge;
        if (!bridge?.getSnapshot) return;
        const now = Date.now();
        const due = accepted.filter((f) => force || (now - (lastStoredCalPushAt.get(f.pub) || 0) >= 10 * 60e3));
        if (!due.length) return;
        storedCalInFlight = true;
        try {
          let snapshot = await bridge.getSnapshot();
          if (!snapshot) return;
          let packed = await packCalendar(snapshot);
          if (packed.data.length > 42000) {
            snapshot = makeCompactSnapshot(snapshot);
            packed = await packCalendar(snapshot);
          }
          if (packed.data.length > 52000 && (snapshot.shows || snapshot.movies)) {
            snapshot = Object.assign({}, snapshot, {
              shows: (snapshot.shows || []).slice(0, 220),
              movies: (snapshot.movies || []).slice(0, 250),
              episodes: (snapshot.episodes || []).slice(0, 60)
            });
            packed = await packCalendar(snapshot);
          }
          if (packed.data.length > 56000) {
            snapshot = Object.assign({}, snapshot, { shows: [], movies: [], episodes: [] });
            packed = await packCalendar(snapshot);
          }
          if (packed.data.length > 58000) return;
          for (const f of due) {
            if (publishStoredCalendarToFriend(f.pub, packed, snapshot.fetchedAt)) {
              lastStoredCalPushAt.set(f.pub, Date.now());
            }
          }
          log.info("Published offline calendar snapshot to " + due.length + " friend(s)");
        } catch (err) {
          log.warn("Failed publishing offline calendar snapshot:", err);
        } finally {
          storedCalInFlight = false;
        }
      }

      function scheduleStoredCalendarPublish() {
        if (storedCalPushTimer) clearTimeout(storedCalPushTimer);
        storedCalPushTimer = setTimeout(() => {
          storedCalPushTimer = null;
          void publishStoredCalendarToAllFriends(true);
        }, 4e3);
      }

      function handleStoredCalEvent(subId, ev) {
        const job = pendingStoredCal.get(subId);
        if (!job || !ev || ev.kind !== DIR_KIND || ev.pubkey !== job.pub) return;
        const ts = Number(ev.created_at || 0);
        if (ts >= job.bestAt) {
          try { if (!verifyEvent(ev)) return; } catch (e) { return; }
          job.bestAt = ts;
          job.bestEv = ev;
        }
      }

      function finishStoredCal(subId) {
        const job = pendingStoredCal.get(subId);
        if (!job) return;
        pendingStoredCal.delete(subId);
        clearTimeout(job.timer);
        const closeFrame = JSON.stringify(["CLOSE", subId]);
        for (const ws2 of sockets.values()) {
          if (ws2 && ws2.readyState === 1) try { ws2.send(closeFrame); } catch (e) {}
        }
        const bridge = window.TVTimeCalendarFriendBridge;
        if (!job.bestEv) {
          bridge?.showError(job.pub, "Your friend is offline and hasn't synced a saved snapshot yet. Once they open iMBerio with the updated plugins, their stats will stay available offline.");
          return;
        }
        try {
          const ck = getConversationKey(mySk, job.pub);
          const msg = JSON.parse(v2.decrypt(String(job.bestEv.content || ""), ck));
          if (!msg || msg.t !== "calendar_stored" || typeof msg.data !== "string") {
            throw new Error("Invalid saved calendar snapshot");
          }
          const updatedAt = Number(msg.fetchedAt) || (Number(job.bestEv.created_at || 0) * 1000) || Date.now();
          unpackCalendar(msg.data, msg.encoding || "json")
            .then((snapshot) => bridge?.receiveSnapshot(job.pub, snapshot, { offline: true, updatedAt }))
            .catch((err) => bridge?.showError(job.pub, String(err?.message || err)));
        } catch (err) {
          log.warn("Failed reading stored friend calendar:", err);
          bridge?.showError(job.pub, "Could not decrypt friend's saved snapshot.");
        }
      }

      function fetchStoredCalendar(pub) {
        const bridge = window.TVTimeCalendarFriendBridge;
        const openSockets = [...sockets.values()].filter((ws2) => ws2 && ws2.readyState === 1);
        if (!openSockets.length) {
          bridge?.showError(pub, "Not connected to a Nostr relay. Showing cached data if available.");
          return false;
        }
        for (const [oldSub, oldJob] of pendingStoredCal) {
          if (oldJob.pub === pub) {
            clearTimeout(oldJob.timer);
            pendingStoredCal.delete(oldSub);
            const closeFrame = JSON.stringify(["CLOSE", oldSub]);
            for (const ws2 of openSockets) {
              try { ws2.send(closeFrame); } catch (e) {}
            }
          }
        }
        const subId = "ssc-" + Math.random().toString(36).slice(2, 8);
        const timer = setTimeout(() => finishStoredCal(subId), 6e3);
        pendingStoredCal.set(subId, { pub, bestEv: null, bestAt: -1, doneCount: 0, total: openSockets.length, timer });
        const frame = JSON.stringify(["REQ", subId, { kinds: [DIR_KIND], authors: [pub], "#p": [myPub], "#t": [CAL_STORED_TAG], limit: 5 }]);
        for (const ws2 of openSockets) {
          try { ws2.send(frame); } catch (e) {}
        }
        return true;
      }

      function requestCalendar(pub) {
        const friend = findFriend(pub);
        if (!friend || friend.status !== "friend") return false;
        const bridge = window.TVTimeCalendarFriendBridge;
        if (!bridge?.openFriend) {
          toast("Enable TVTime Calendar to view friends' stats", true);
          return false;
        }
        for (const [oldId, old] of pendingCalendar) {
          clearTimeout(old.timer);
          pendingCalendar.delete(oldId);
        }
        const id = crypto.randomUUID().replace(/-/g, "");
        bridge.openFriend(pub, displayLabel(friend));
        const friendState = online.get(pub);
        const isOnline = friendState && Date.now() - friendState.at < ONLINE_TTL && friendState.calendarV !== 0;
        if (!isOnline) {
          fetchStoredCalendar(pub);
          return true;
        }
        const timer = setTimeout(() => {
          pendingCalendar.delete(id);
          log.warn("Friends calendar live reply timed out; trying stored offline snapshot");
          fetchStoredCalendar(pub);
        }, 20e3);
        pendingCalendar.set(id, { pub, parts: [], total: 0, encoding: "", timer });
        if (!sendDirect(pub, { t: "calendar_req", id })) {
          clearTimeout(timer);
          pendingCalendar.delete(id);
          fetchStoredCalendar(pub);
        } else {
          log.info("Friends calendar request sent through connected Nostr relays");
        }
        return true;
      }

      function publishProfile() {
        const u = normalizeUsername(settings.username);
        if (!mySk || !myPub || u.length < 2) return false;
        try {
          const tags = [
            ["d", "stremiosync-profile-v1"],
            ["t", DIR_TAG],
            ["t", "ss-u-" + u]
          ];
          const chars = Array.from(u);
          if (chars.length >= 2) tags.push(["t", "ss-p-" + chars.slice(0, 2).join("")]);
          if (chars.length >= 3) tags.push(["t", "ss-p-" + chars.slice(0, 3).join("")]);
          const ev = finalizeEvent({
            created_at: Math.floor(Date.now() / 1e3),
            kind: DIR_KIND,
            tags,
            content: JSON.stringify({
              u,
              n: String(settings.name || u).slice(0, 32),
              a: myFriendAvatar(),
              v: 1
            })
          }, mySk);
          return broadcastEvent(ev);
        } catch (err) {
          log.warn("Friends publishProfile failed:", err);
          return false;
        }
      }

      function setUsername(raw) {
        const u = normalizeUsername(raw);
        if (u.length < 2) return { err: "Username must be at least 2 characters (letters, numbers, . _ -)" };
        settings.username = u;
        if (!settings.name || isPlaceholderName(settings.name)) settings.name = String(raw || u).trim().slice(0, 24);
        settings.nameConfirmed = true;
        editingUsername = false;
        save();
        publishProfile();
        broadcastPresence();
        toast("Username saved: @" + u, true);
        lastView = "";
        renderSoon();
        return { ok: true, username: u };
      }

      function startEditUsername() {
        editingUsername = true;
        lastView = "";
        render();
      }

      function cancelEditUsername() {
        editingUsername = false;
        lastView = "";
        render();
      }

      function renderFriendCtxMenu() {
        if (!frCtxMenu) return;
        if (!openFriendMenuPub || !S.open) {
          if (frCtxMenu.innerHTML) frCtxMenu.innerHTML = "";
          return;
        }
        const f = settings.friends.find((x) => x.pub === openFriendMenuPub && x.status === "friend");
        if (!f) {
          openFriendMenuPub = null;
          openFriendMenuPos = null;
          if (frCtxMenu.innerHTML) frCtxMenu.innerHTML = "";
          return;
        }
        const CAL_IC = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>`;
        const CHAT_IC = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`;
        const INV_IC = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>`;
        const TRASH_IC = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>`;
        frCtxMenu.innerHTML = `<div class="fr-dd-pill" role="menu">
          <button type="button" class="fr-dd-item" data-a="friendcalendar" data-pub="${esc(f.pub)}">${CAL_IC}<span>View Stats &amp; Calendar</span></button>
          <button type="button" class="fr-dd-item" data-a="openchat" data-pub="${esc(f.pub)}">${CHAT_IC}<span>Open Chat</span></button>
          <button type="button" class="fr-dd-item" data-a="invitefriend" data-pub="${esc(f.pub)}">${INV_IC}<span>Invite to Watch Party</span></button>
          <button type="button" class="fr-dd-item danger" data-a="removefriend" data-pub="${esc(f.pub)}">${TRASH_IC}<span>Remove Friend</span></button>
        </div>`;
        const menu = frCtxMenu.firstElementChild;
        if (!menu) return;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const mw = menu.offsetWidth || 214;
        const mh = menu.offsetHeight || 164;
        let x = openFriendMenuPos ? openFriendMenuPos.x : Math.round(vw / 2 - mw / 2);
        let y = openFriendMenuPos ? openFriendMenuPos.y : Math.round(vh / 2 - mh / 2);
        if (x + mw + 10 > vw) x = Math.max(10, x - mw);
        if (y + mh + 10 > vh) y = Math.max(10, y - mh);
        x = Math.max(10, Math.min(vw - mw - 10, x));
        y = Math.max(10, Math.min(vh - mh - 10, y));
        menu.style.left = x + "px";
        menu.style.top = y + "px";
      }

      function openFriendMenu(pub, x, y) {
        if (!pub) return;
        openFriendMenuPub = pub;
        openFriendMenuPos = typeof x === "number" && typeof y === "number" ? { x, y } : null;
        renderFriendCtxMenu();
        render();
      }

      function toggleFriendMenu(pub) {
        openFriendMenuPub = openFriendMenuPub === pub ? null : pub;
        openFriendMenuPos = null;
        renderFriendCtxMenu();
        render();
      }

      function closeFriendMenu(silent) {
        if (!openFriendMenuPub) return false;
        openFriendMenuPub = null;
        openFriendMenuPos = null;
        renderFriendCtxMenu();
        if (!silent) {
          render();
        }
        return true;
      }

      function myFriendAvatar() {
        return typeof settings.customAvatar === "string" && /^data:image\/jpeg;base64,/i.test(settings.customAvatar) ? settings.customAvatar : myAvatar();
      }

      function pickAvatar() {
        const inp = document.createElement("input");
        inp.type = "file";
        inp.accept = "image/*";
        inp.onchange = () => {
          const file = inp.files && inp.files[0];
          if (!file) return;
          const url = URL.createObjectURL(file);
          const img = new Image();
          img.onload = () => {
            try {
              let out = "";
              for (const [size, q] of [[96, 0.78], [96, 0.65], [80, 0.6], [64, 0.6]]) {
                const c = document.createElement("canvas");
                c.width = c.height = size;
                const ctx = c.getContext("2d");
                const s = Math.min(img.naturalWidth, img.naturalHeight);
                const sx = (img.naturalWidth - s) / 2, sy = (img.naturalHeight - s) / 2;
                ctx.drawImage(img, sx, sy, s, s, 0, 0, size, size);
                out = c.toDataURL("image/jpeg", q);
                if (out.length <= 12000) break;
              }
              URL.revokeObjectURL(url);
              if (out.length > 12000) { toast("That image is too detailed, try another", true); return; }
              settings.customAvatar = out;
              save();
              publishProfile();
              broadcastPresence(true);
              lastView = "";
              render();
              refreshAvatarUI();
              toast("Profile photo updated!", true);
            } catch (e) {
              toast("Could not read that image", true);
            }
          };
          img.onerror = () => { URL.revokeObjectURL(url); toast("Could not read that image", true); };
          img.src = url;
        };
        inp.click();
      }

      function resetAvatar() {
        settings.customAvatar = "";
        save();
        publishProfile();
        broadcastPresence(true);
        lastView = "";
        render();
        refreshAvatarUI();
        toast("Profile photo reset", true);
      }

      function myProfilePayload() {
        const share = settings.shareWatching !== false;
        const w = share ? currentWatchingInfo() : { watching: "", watchingKey: "", watchingType: "", watchingEp: "", watchingPoster: "" };
        return {
          username: normalizeUsername(settings.username),
          name: settings.name || settings.username || "Friend",
          avatar: myFriendAvatar(),
          watching: w.watching,
          watchingKey: w.watchingKey,
          watchingType: w.watchingType,
          watchingEp: w.watchingEp,
          watchingPoster: w.watchingPoster,
          inRoom: !!(share && inRoom() && S.conn === "connected")
        };
      }

      function notifyWatchingChanged() {
        if (!started || !mySk || !myPub) return;
        if (presencePushTimer) return;
        presencePushTimer = setTimeout(() => {
          presencePushTimer = null;
          broadcastPresence(true);
        }, 1200);
      }

      function broadcastPresence(force, targetWs) {
        if (!mySk || !myPub) return;
        const now = Date.now();
        const sendPresenceNow = force || !!targetWs || (now - lastPresenceAt >= 8e3);
        if (sendPresenceNow && !targetWs) lastPresenceAt = now;
        const prof = myProfilePayload();
        const full = !!(force || targetWs);
        const beat = full || typeof prof.avatar !== "string" || !prof.avatar.startsWith("data:") ? prof : Object.assign({}, prof, { avatar: undefined });
        for (const f of settings.friends) {
          if (f.status === "friend") {
            if (sendPresenceNow) {
              sendDirect(f.pub, { t: "presence", ...beat, needReply: full, calendarV: typeof window.TVTimeCalendarFriendBridge?.getSnapshot === "function" ? 1 : 0 }, null, targetWs);
            }
          } else if (f.status === "outgoing") {
            // Always send live KIND 20692 (so older v1.5.0 clients receive immediately when online)
            // AND periodically re-persist DIR_KIND 30078 (so offline v1.6.0+ clients never miss it)
            const lastP = lastPersistAt.get(f.pub) || 0;
            const shouldPersist = !!targetWs || (now - lastP >= 120e3);
            if (shouldPersist && !targetWs) lastPersistAt.set(f.pub, now);
            sendDirect(
              f.pub,
              { t: "friend_req", username: prof.username, name: prof.name, avatar: prof.avatar },
              shouldPersist ? "ss-req" : null,
              targetWs
            );
          }
        }
      }

      function handleSearchEvent(subId, ev) {
        const job = searchSubs.get(subId);
        if (!job || !ev || ev.kind !== DIR_KIND || !ev.pubkey || ev.pubkey === myPub) return;
        try { if (!verifyEvent(ev)) return; } catch (e) { return; }
        let data;
        try { data = JSON.parse(String(ev.content || "")); } catch (e) { return; }
        if (!data || typeof data.u !== "string") return;
        const u = normalizeUsername(data.u);
        const n = String(data.n || u).slice(0, 32);
        const q = job.query;
        if (!u || (!u.includes(q) && !n.toLowerCase().includes(q))) return;
        const prev = job.results.get(ev.pubkey);
        if (prev && prev.createdAt >= (ev.created_at || 0)) return;
        job.results.set(ev.pubkey, {
          pub: ev.pubkey,
          username: u,
          name: n,
          avatar: data.a !== undefined ? data.a : null,
          createdAt: ev.created_at || 0
        });
        updateSearchStateFromJob(job, false);
      }

      function updateSearchStateFromJob(job, done) {
        if (searchState.query !== job.rawQuery) return;
        const q = job.query;
        const sorted = [...job.results.values()].sort((a, b) => {
          const aExact = a.username === q ? 2 : a.username.startsWith(q) ? 1 : 0;
          const bExact = b.username === q ? 2 : b.username.startsWith(q) ? 1 : 0;
          if (bExact !== aExact) return bExact - aExact;
          return b.createdAt - a.createdAt;
        });
        searchState = {
          query: job.rawQuery,
          loading: !done,
          results: sorted.slice(0, 12),
          error: ""
        };
        renderSoon();
      }

      function searchUsers(rawQuery) {
        const trimmed = String(rawQuery || "").trim();
        if (!trimmed) {
          searchState = { query: "", loading: false, results: [], error: "" };
          renderSoon();
          return;
        }
        // Still allow pasting an SS-... Friend ID directly into search!
        const directPub = parseFriendId(trimmed);
        if (directPub) {
          const res = addFriendByPub(directPub, "", "");
          if (res.err) {
            searchState = { query: trimmed, loading: false, results: [], error: res.err };
          } else {
            searchState = { query: "", loading: false, results: [], error: "" };
            toast(res.msg || "Friend request sent!", true);
          }
          renderSoon();
          return;
        }

        const q = normalizeUsername(trimmed);
        if (q.length < 2) {
          searchState = { query: trimmed, loading: false, results: [], error: "Type at least 2 letters to search." };
          renderSoon();
          return;
        }

        // Cancel previous search subs
        for (const [oldId] of searchSubs) {
          searchSubs.delete(oldId);
          const closeFrame = JSON.stringify(["CLOSE", oldId]);
          for (const ws2 of sockets.values()) {
            if (ws2 && ws2.readyState === 1) try { ws2.send(closeFrame); } catch (e) {}
          }
        }

        const openRelays = [...sockets.values()].filter((w) => w && w.readyState === 1);
        if (openRelays.length === 0) {
          searchState = { query: trimmed, loading: false, results: [], error: "Connecting to relays… try again in a second." };
          renderSoon();
          return;
        }

        const subId = "ssq-" + Math.random().toString(36).slice(2, 8);
        const chars = Array.from(q);
        const tags = ["ss-u-" + q, DIR_TAG];
        if (chars.length >= 2) tags.push("ss-p-" + chars.slice(0, 2).join(""));
        if (chars.length >= 3) tags.push("ss-p-" + chars.slice(0, 3).join(""));

        const job = { rawQuery: trimmed, query: q, results: new Map(), doneCount: 0, total: openRelays.length };
        searchSubs.set(subId, job);
        searchState = { query: trimmed, loading: true, results: [], error: "" };
        renderSoon();

        const reqFrame = JSON.stringify(["REQ", subId, { kinds: [DIR_KIND], "#t": tags, limit: 80 }]);
        for (const ws2 of openRelays) {
          try { ws2.send(reqFrame); } catch (e) {}
        }

        setTimeout(() => {
          const cur = searchSubs.get(subId);
          if (!cur) return;
          searchSubs.delete(subId);
          const closeFrame = JSON.stringify(["CLOSE", subId]);
          for (const ws2 of sockets.values()) {
            if (ws2 && ws2.readyState === 1) try { ws2.send(closeFrame); } catch (e) {}
          }
          updateSearchStateFromJob(cur, true);
        }, 3200);
      }

      function handleEvent(ev) {
        if (!ev || (ev.kind !== KIND && ev.kind !== DIR_KIND) || !ev.id || ev.pubkey === myPub) return;
        if (seenEvents.has(ev.id)) return;
        seenEvents.set(ev.id, Date.now());
        if (seenEvents.size > 500) {
          const now = Date.now();
          for (const [k, ts] of seenEvents) if (now - ts > 120e3) seenEvents.delete(k);
        }
        const isStored = ev.kind === DIR_KIND;
        if (!isStored && Math.abs(Date.now() / 1e3 - (ev.created_at || 0)) > 600) return;
        try { if (!verifyEvent(ev)) return; } catch (e) { return; }

        let msg;
        try {
          const ck = getConversationKey(mySk, ev.pubkey);
          msg = JSON.parse(v2.decrypt(String(ev.content || ""), ck));
        } catch (e) {
          return;
        }
        if (!msg || typeof msg.t !== "string") return;

        const from = ev.pubkey;
        const evSec = Number(ev.created_at || 0);
        const removedAt = Number(settings.removedFriends[from] || 0);
        if (isStored && removedAt && evSec <= removedAt) return;

        const fromUser = normalizeUsername(msg.username || "");
        const fromName = String(msg.name || (fromUser ? "@" + fromUser : "Friend")).slice(0, 32);
        const fromAvatar = msg.avatar !== undefined ? msg.avatar : null;
        const existing = findFriend(from);

        if (msg.t === "calendar_req") {
          if (isStored || !existing || existing.status !== "friend" || !/^[0-9a-f]{32}$/.test(msg.id)) return;
          log.info("Friends calendar request received");
          if (settings.shareCalendar === false) {
            sendDirect(from, { t: "calendar_error", id: msg.id, message: "Your friend has disabled calendar sharing." });
            return;
          }
          const last = lastCalendarRequestAt.get(from) || 0;
          if (Date.now() - last < 5e3) return;
          lastCalendarRequestAt.set(from, Date.now());
          void sendCalendarSnapshot(from, msg.id);
          return;
        }

        if (msg.t === "calendar_chunk") {
          if (isStored || !existing || existing.status !== "friend") return;
          const pending = pendingCalendar.get(msg.id);
          if (!pending || pending.pub !== from) return;
          const total = Number(msg.total), index = Number(msg.index);
          if (!Number.isInteger(total) || total < 1 || total > 120 ||
              !Number.isInteger(index) || index < 0 || index >= total ||
              typeof msg.data !== "string" || msg.data.length > 6000 ||
              !["gzip", "json"].includes(msg.encoding)) return;
          if (!pending.total) {
            pending.total = total;
            pending.encoding = msg.encoding;
            pending.parts = new Array(total);
            pending.received = 0;
          }
          if (pending.total !== total || pending.encoding !== msg.encoding) return;
          if (!pending.parts[index]) {
            pending.parts[index] = msg.data;
            pending.received++;
          }
          if (pending.received === total) {
            clearTimeout(pending.timer);
            pendingCalendar.delete(msg.id);
            log.info("Friends calendar reply received in " + total + " encrypted chunks");
            const bridge = window.TVTimeCalendarFriendBridge;
            unpackCalendar(pending.parts.join(""), pending.encoding)
              .then((snapshot) => bridge?.receiveSnapshot(from, snapshot))
              .catch((err) => bridge?.showError(from, String(err?.message || err)));
          }
          return;
        }

        if (msg.t === "calendar_error") {
          if (isStored || !existing || existing.status !== "friend") return;
          const pending = pendingCalendar.get(msg.id);
          if (!pending || pending.pub !== from) return;
          clearTimeout(pending.timer);
          pendingCalendar.delete(msg.id);
          window.TVTimeCalendarFriendBridge?.showError(from, String(msg.message || "Calendar unavailable").slice(0, 160));
          return;
        }

        if (msg.t === "friend_req") {
          if (!isStored) online.set(from, { at: Date.now(), username: fromUser, name: fromName, avatar: fromAvatar, watching: "", inRoom: false });
          if (existing && existing.status === "friend") {
            const prof = myProfilePayload();
            if (!isStored) sendDirect(from, { t: "friend_acc", username: prof.username, name: prof.name, avatar: prof.avatar }, "ss-acc");
            if (fromUser && existing.username !== fromUser) { existing.username = fromUser; save(); }
            if (fromName && existing.name !== fromName) { existing.name = fromName; save(); }
            return;
          }
          if (existing && existing.status === "outgoing") {
            upsertFriend(from, { username: fromUser, name: fromName, avatar: fromAvatar, status: "friend" });
            const prof = myProfilePayload();
            sendDirect(from, { t: "friend_acc", username: prof.username, name: prof.name, avatar: prof.avatar }, "ss-acc");
            toast((fromUser ? "@" + fromUser : fromName) + " is now your friend!", true);
            renderPopups();
            renderSoon();
            return;
          }
          if (!existing) {
            upsertFriend(from, { username: fromUser, name: fromName, avatar: fromAvatar, status: "incoming" });
            toast("Friend request from " + (fromUser ? "@" + fromUser : fromName), true);
            renderPopups();
            renderSoon();
          } else {
            if (fromUser) existing.username = fromUser;
            existing.name = fromName;
            if (fromAvatar !== null) existing.avatar = fromAvatar;
            save();
            renderPopups();
            renderSoon();
          }
          return;
        }

        if (msg.t === "friend_acc") {
          if (!isStored) online.set(from, { at: Date.now(), username: fromUser, name: fromName, avatar: fromAvatar, watching: "", inRoom: false });
          if (existing && existing.status !== "friend") {
            upsertFriend(from, { username: fromUser, name: fromName, avatar: fromAvatar, status: "friend" });
            toast((fromUser ? "@" + fromUser : fromName) + " accepted your friend request!", true);
            broadcastPresence();
            renderPopups();
            renderSoon();
          }
          return;
        }

        if (msg.t === "friend_rem") {
          if (existing && (!isStored || evSec > Math.floor((existing.addedAt || 0) / 1e3))) {
            removeFriendLocal(from);
            renderPopups();
            renderSoon();
          }
          return;
        }

        if (msg.t === "offline") {
          if (isStored || !existing || existing.status !== "friend") return;
          for (const [k, v2inv] of incomingInvites) if (v2inv.pub === from) incomingInvites.delete(k);
          expireInvitesInChat(from, (m) => !m.fromMe, "Host went offline");
          if (online.delete(from)) {
            renderPopups();
            renderSoon();
          }
          return;
        }

        if (msg.t === "chat_msg") {
          if (!existing || existing.status !== "friend") return;
          const msgId = String(msg.id || ev.id.slice(0, 16));
          const safeText = typeof msg.text === "string" ? msg.text.slice(0, 1000) : "";
          let safeMedia = null;
          if (msg.media && typeof msg.media === "object") {
            const mt = msg.media.type === "series" ? "series" : "movie";
            const mid = String(msg.media.id || msg.media.imdb || "").slice(0, 80);
            const mimdb = typeof msg.media.imdb === "string" && /^tt\d{6,10}$/i.test(msg.media.imdb) ? msg.media.imdb.toLowerCase() : "";
            const mp = typeof msg.media.poster === "string" && /^https:\/\//i.test(msg.media.poster) ? msg.media.poster.slice(0, 300) : (mimdb ? "https://images.metahub.space/poster/small/" + mimdb + "/img" : "");
            const mb = typeof msg.media.backdrop === "string" && /^https:\/\//i.test(msg.media.backdrop) ? msg.media.backdrop.slice(0, 300) : (mimdb ? "https://images.metahub.space/background/large/" + mimdb + "/img" : "");
            const msu = typeof msg.media.streamUrl === "string" && /^(?:https?:\/\/|magnet:\?)/i.test(msg.media.streamUrl) ? msg.media.streamUrl.slice(0, 1500) : "";
            const msq = typeof msg.media.streamQuality === "string" ? msg.media.streamQuality.slice(0, 16) : "";
            const mseason = Number.isInteger(Number(msg.media.season)) && Number(msg.media.season) > 0 ? Number(msg.media.season) : 0;
            const mepisode = Number.isInteger(Number(msg.media.episode)) && Number(msg.media.episode) > 0 ? Number(msg.media.episode) : 0;
            if (mid || mimdb || msg.media.title || msu) {
              safeMedia = {
                type: mt,
                id: mid || mimdb,
                imdb: mimdb,
                title: String(msg.media.title || mimdb || mid || "Direct Stream").slice(0, 100),
                year: String(msg.media.year || "").slice(0, 16),
                rating: String(msg.media.rating || "").slice(0, 6),
                poster: mp,
                backdrop: mb,
                streamUrl: msu,
                streamQuality: msq,
                season: mseason,
                episode: mepisode
              };
            }
          }
          if (!safeText && !safeMedia) return;
          const tsVal = typeof msg.ts === "number" && Number.isFinite(msg.ts) ? msg.ts : evSec * 1e3;
          const entry = {
            id: msgId,
            kind: safeMedia ? "media" : "text",
            fromMe: false,
            text: safeText,
            media: safeMedia,
            ts: tsVal
          };
          const added = appendChatMsg(from, entry, true, isStored);
          if (added) {
            if (entry.media && (!entry.media.title || /^tt\d+$/i.test(entry.media.title) || !entry.media.backdrop)) {
              void hydrateMediaMeta(entry.media).then(() => { saveChatStore(); renderSoon(); });
            }
            if (!isStored && !(S.open && settings.tab === "chat" && activeChatPub === from)) {
              queueChatPopupNotification(from, {
                msgId: entry.id,
                name: fromName,
                username: fromUser || existing.username || "",
                avatar: fromAvatar !== null ? fromAvatar : (existing.avatar ?? null),
                text: safeText,
                media: safeMedia
              });
            }
            renderSoon();
          }
          return;
        }

        if (msg.t === "room_invite_expire") {
          if (!existing || existing.status !== "friend") return;
          const rc = String(msg.roomCode || "").trim();
          const reason = String(msg.reason || "Lobby ended").slice(0, 60);
          for (const [k, v2inv] of incomingInvites) {
            if (v2inv.pub === from && (!rc || !v2inv.roomCode || v2inv.roomCode === rc)) {
              incomingInvites.delete(k);
            }
          }
          expireInvitesInChat(from, (m) => !m.fromMe && (!rc || !m.roomCode || m.roomCode === rc), reason);
          renderPopups();
          renderSoon();
          return;
        }

        if (msg.t === "presence") {
          if (!existing || existing.status !== "friend") return;
          if (!isStored && msg.needReply === true && Date.now() - (lastPresenceReplyAt.get(from) || 0) > 3e3) {
            lastPresenceReplyAt.set(from, Date.now());
            sendDirect(from, { t: "presence", ...myProfilePayload(), calendarV: typeof window.TVTimeCalendarFriendBridge?.getSnapshot === "function" ? 1 : 0 });
          }
          const rawKey = typeof msg.watchingKey === "string" ? msg.watchingKey.trim() : "";
          const safeKey = titleKey(rawKey) ? rawKey : "";
          const rawPoster = typeof msg.watchingPoster === "string" ? msg.watchingPoster.trim() : "";
          const safePoster = /^https:\/\//i.test(rawPoster) ? rawPoster.slice(0, 300) : "";
          const safeType = msg.watchingType === "movie" || msg.watchingType === "series" ? msg.watchingType : "";
          const safeEp = String(msg.watchingEp || "").slice(0, 16);
          online.set(from, {
            at: Date.now(),
            username: fromUser || existing.username || "",
            name: fromName,
            avatar: fromAvatar,
            watching: String(msg.watching || "").slice(0, 80),
            watchingKey: safeKey,
            watchingType: safeType,
            watchingEp: safeEp,
            watchingPoster: safePoster,
            calendarV: msg.calendarV === 1 ? 1 : msg.calendarV === 0 ? 0 : null,
            inRoom: !!msg.inRoom
          });
          if (fromUser && existing.username !== fromUser) { existing.username = fromUser; save(); }
          if (fromName && existing.name !== fromName) { existing.name = fromName; save(); }
          if (fromAvatar !== null && existing.avatar !== fromAvatar) { existing.avatar = fromAvatar; save(); }
          if (!isStored && !msg.inRoom) {
            // Host is no longer in a room — expire any older live invites from this friend
            const nowMs = Date.now();
            for (const [k, v2inv] of incomingInvites) {
              if (v2inv.pub === from && nowMs - (v2inv.at || 0) > 6e3) incomingInvites.delete(k);
            }
            expireInvitesInChat(from, (m) => !m.fromMe && nowMs - (m.ts || 0) > 6e3, "Host left lobby");
            renderPopups();
          }
          renderSoon();
          return;
        }

        if (msg.t === "room_invite") {
          if (!existing || existing.status !== "friend") return;
          const invStr = String(msg.invite || "").trim();
          if (!invStr || !readInvite(invStr, true)) return;
          const invId = from.slice(0, 12) + ":" + String(msg.nonce || ev.id.slice(0, 12));
          if (incomingInvites.has(invId)) return;
          const prevOnline = online.get(from) || null;
          const rawKey = typeof msg.mediaKey === "string" ? msg.mediaKey.trim() : "";
          const safeKey = titleKey(rawKey) ? rawKey : (prevOnline && prevOnline.watchingKey) || "";
          const wk = parseWatchKeyInfo(safeKey);
          const rawBackdrop = typeof msg.backdrop === "string" ? msg.backdrop.trim() : "";
          const safeBackdrop = /^https:\/\//i.test(rawBackdrop) ? rawBackdrop.slice(0, 300) : (wk.backdrop || "");
          const rawPoster = typeof msg.poster === "string" ? msg.poster.trim() : "";
          const safePoster = /^https:\/\//i.test(rawPoster) ? rawPoster.slice(0, 300) : ((prevOnline && prevOnline.watchingPoster) || wk.poster || "");
          const safeType = msg.mediaType === "movie" || msg.mediaType === "series" ? msg.mediaType : (wk.type || (prevOnline && prevOnline.watchingType) || "");
          const safeEp = String(msg.ep || wk.ep || (prevOnline && prevOnline.watchingEp) || "").slice(0, 20);
          const safeTitle = String(msg.title || (prevOnline && prevOnline.watching) || "").slice(0, 120);
          const safeAvatar = fromAvatar !== null ? fromAvatar : (existing.avatar ?? null);
          online.set(from, {
            ...(prevOnline || {}),
            at: Date.now(),
            username: fromUser || existing.username || "",
            name: fromName,
            avatar: safeAvatar,
            watching: safeTitle.slice(0, 80),
            watchingKey: safeKey || (prevOnline && prevOnline.watchingKey) || "",
            watchingType: safeType || (prevOnline && prevOnline.watchingType) || "",
            watchingEp: safeEp || (prevOnline && prevOnline.watchingEp) || "",
            watchingPoster: safePoster || (prevOnline && prevOnline.watchingPoster) || "",
            inRoom: true
          });
          for (const [k, v2inv] of incomingInvites) if (v2inv.pub === from) incomingInvites.delete(k);
          expireInvitesInChat(from, (m) => !m.fromMe, "Host opened another lobby");
          const invObj = {
            id: invId,
            pub: from,
            roomCode: String(msg.roomCode || "").trim(),
            username: fromUser || existing.username || "",
            name: fromName,
            avatar: safeAvatar,
            invite: invStr,
            title: safeTitle,
            mediaKey: safeKey,
            mediaType: safeType,
            ep: safeEp,
            backdrop: safeBackdrop,
            poster: safePoster,
            at: Date.now()
          };
          incomingInvites.set(invId, invObj);
          dismissedPopups.delete(invId);
          appendChatMsg(from, {
            id: "inv_" + invId,
            kind: "invite",
            invId,
            roomCode: invObj.roomCode,
            fromMe: false,
            pub: from,
            username: invObj.username,
            name: invObj.name,
            avatar: invObj.avatar,
            invite: invObj.invite,
            title: invObj.title,
            mediaKey: invObj.mediaKey,
            mediaType: invObj.mediaType,
            ep: invObj.ep,
            backdrop: invObj.backdrop,
            poster: invObj.poster,
            expired: false,
            expiredReason: "",
            ts: invObj.at
          }, true);
          renderPopups();
          resolveInviteArtwork(invObj);
          renderSoon();
        }
      }

      function refreshInboxOnSocket(ws2) {
        if (!ws2 || ws2.readyState !== 1 || !myPub) return;
        const prevSub = inboxSubIds.get(ws2);
        if (prevSub) {
          try { ws2.send(JSON.stringify(["CLOSE", prevSub])); } catch (e) {}
        }
        const subInbox = "ssi-" + Math.random().toString(36).slice(2, 8);
        inboxSubIds.set(ws2, subInbox);
        try {
          ws2.send(JSON.stringify(["REQ", subInbox, { kinds: [DIR_KIND], "#p": [myPub], "#t": [INBOX_TAG], limit: 80 }]));
        } catch (e) {}
      }

      const RELAY_BACKOFF_MIN_MS = 6e3;
      const RELAY_BACKOFF_MAX_MS = 60e3;
      const relayBackoffMs = new Map();
      const relayReconnectTimers = new Map();
      let calPrefetchTimer1 = null;
      let calPrefetchTimer2 = null;
      let calPrefetchInterval = null;
      let onlinePruneInterval = null;
      let presenceInterval = null;
      let inboxRefreshInterval = null;

      function scheduleRelayReconnect(url) {
        if (!started || !alive) return;
        if (relayReconnectTimers.has(url)) return;
        if (typeof navigator !== "undefined" && navigator.onLine === false) return;
        const delay = relayBackoffMs.get(url) || RELAY_BACKOFF_MIN_MS;
        relayBackoffMs.set(url, Math.min(RELAY_BACKOFF_MAX_MS, delay * 2));
        const tid = setTimeout(() => {
          relayReconnectTimers.delete(url);
          if (!started || !alive) return;
          if (typeof navigator !== "undefined" && navigator.onLine === false) return;
          connectRelay(url);
        }, delay);
        relayReconnectTimers.set(url, tid);
      }

      function onRelaysOnline() {
        if (!started || !alive) return;
        for (const r of relaysList()) {
          relayBackoffMs.set(r, RELAY_BACKOFF_MIN_MS);
          const tid = relayReconnectTimers.get(r);
          if (tid) {
            clearTimeout(tid);
            relayReconnectTimers.delete(r);
          }
          if (!sockets.has(r)) connectRelay(r);
        }
      }

      function connectRelay(url) {
        if (!started || !alive || sockets.has(url)) return;
        if (typeof navigator !== "undefined" && navigator.onLine === false) return;
        let ws2;
        try { ws2 = new WebSocket(url); } catch (e) { scheduleRelayReconnect(url); return; }
        sockets.set(url, ws2);
        const subLive = "ssf-" + Math.random().toString(36).slice(2, 8);
        ws2.onopen = () => {
          if (!started || !alive) {
            try { ws2.close(); } catch (e) {}
            return;
          }
          relayBackoffMs.set(url, RELAY_BACKOFF_MIN_MS);
          try {
            ws2.send(JSON.stringify(["REQ", subLive, { kinds: [KIND], "#p": [myPub] }]));
          } catch (e) {}
          refreshInboxOnSocket(ws2);
          setTimeout(() => {
            if (!started || !alive) return;
            if (settings.username) publishProfile();
            broadcastPresence(false, ws2);
          }, 400);
        };
        ws2.onmessage = (m) => {
          if (!started || !alive) return;
          try {
            const arr = JSON.parse(m.data);
            if (!Array.isArray(arr)) return;
            if (arr[0] === "EVENT" && arr[2]) {
              if (typeof arr[1] === "string" && arr[1].startsWith("ssq-")) {
                handleSearchEvent(arr[1], arr[2]);
              } else if (typeof arr[1] === "string" && arr[1].startsWith("ssc-")) {
                handleStoredCalEvent(arr[1], arr[2]);
              } else if (typeof arr[1] === "string" && arr[1].startsWith("ssb-")) {
                handleBatchCalEvent(arr[2]);
              } else {
                handleEvent(arr[2]);
              }
            } else if (arr[0] === "EOSE" && typeof arr[1] === "string" && pendingStoredCal.has(arr[1])) {
              const job = pendingStoredCal.get(arr[1]);
              job.doneCount++;
              if (job.doneCount >= job.total) finishStoredCal(arr[1]);
            } else if (arr[0] === "EOSE" && typeof arr[1] === "string" && searchSubs.has(arr[1])) {
              const job = searchSubs.get(arr[1]);
              job.doneCount++;
              if (job.doneCount >= job.total) {
                searchSubs.delete(arr[1]);
                updateSearchStateFromJob(job, true);
              }
            }
          } catch (e) {}
        };
        ws2.onclose = () => {
          inboxSubIds.delete(ws2);
          if (sockets.get(url) === ws2) sockets.delete(url);
          if (started && alive) scheduleRelayReconnect(url);
        };
        ws2.onerror = () => { try { ws2.close(); } catch (e) {} };
      }

      async function start() {
        if (started || !alive) return;
        started = true;
        await initKeys();
        if (!started || !alive) return;
        for (const r of relaysList()) {
          relayBackoffMs.set(r, RELAY_BACKOFF_MIN_MS);
          connectRelay(r);
        }
        window.addEventListener("tvtc:snapshot-updated", scheduleStoredCalendarPublish);
        window.addEventListener("beforeunload", sendOfflineNow);
        window.addEventListener("pagehide", sendOfflineNow);
        window.addEventListener("online", onRelaysOnline);
        calPrefetchTimer1 = setTimeout(() => {
          calPrefetchTimer1 = null;
          if (!started || !alive) return;
          void publishStoredCalendarToAllFriends(false);
          prefetchAllFriendsStoredCalendars();
        }, 5e3);
        calPrefetchTimer2 = setTimeout(() => {
          calPrefetchTimer2 = null;
          if (!started || !alive) return;
          prefetchAllFriendsStoredCalendars();
        }, 14e3);
        calPrefetchInterval = setInterval(() => {
          if (started && alive) prefetchAllFriendsStoredCalendars();
        }, 5 * 60e3);
        onlinePruneInterval = setInterval(() => {
          if (!started || !alive) return;
          const nowMs = Date.now();
          let changed = false;
          for (const [pub, st] of online) {
            if (nowMs - st.at >= ONLINE_TTL) { online.delete(pub); changed = true; }
          }
          if (changed) renderSoon();
        }, 3e3);
        presenceInterval = setInterval(() => {
          if (!started || !alive) return;
          const now = Date.now();
          for (const [id, inv] of incomingInvites) {
            if (now - inv.at > INVITE_TTL) incomingInvites.delete(id);
          }
          broadcastPresence(false);
          flushPendingInvites();
          renderPopups();
        }, 6e3);
        inboxRefreshInterval = setInterval(() => {
          if (!started || !alive) return;
          for (const ws2 of sockets.values()) refreshInboxOnSocket(ws2);
          void publishStoredCalendarToAllFriends(false);
        }, 45e3);
      }

      function stop() {
        started = false;
        window.removeEventListener("tvtc:snapshot-updated", scheduleStoredCalendarPublish);
        window.removeEventListener("beforeunload", sendOfflineNow);
        window.removeEventListener("pagehide", sendOfflineNow);
        window.removeEventListener("online", onRelaysOnline);
        if (calPrefetchTimer1) { clearTimeout(calPrefetchTimer1); calPrefetchTimer1 = null; }
        if (calPrefetchTimer2) { clearTimeout(calPrefetchTimer2); calPrefetchTimer2 = null; }
        if (calPrefetchInterval) { clearInterval(calPrefetchInterval); calPrefetchInterval = null; }
        if (onlinePruneInterval) { clearInterval(onlinePruneInterval); onlinePruneInterval = null; }
        if (presenceInterval) { clearInterval(presenceInterval); presenceInterval = null; }
        if (inboxRefreshInterval) { clearInterval(inboxRefreshInterval); inboxRefreshInterval = null; }
        if (pendingInviteTimer) { clearInterval(pendingInviteTimer); pendingInviteTimer = null; }
        if (presencePushTimer) { clearTimeout(presencePushTimer); presencePushTimer = null; }
        if (storedCalPushTimer) { clearTimeout(storedCalPushTimer); storedCalPushTimer = null; }
        for (const tid of relayReconnectTimers.values()) clearTimeout(tid);
        relayReconnectTimers.clear();
        for (const job of pendingCalendar.values()) clearTimeout(job.timer);
        pendingCalendar.clear();
        for (const job of pendingStoredCal.values()) clearTimeout(job.timer);
        pendingStoredCal.clear();
        for (const job of searchSubs.values()) clearTimeout(job.timer);
        searchSubs.clear();
        for (const key of [...popupControllers.keys()]) stopPopupTimer(key);
        try { sendOfflineNow(); } catch (e) {}
        for (const ws2 of sockets.values()) {
          if (!ws2) continue;
          ws2.onopen = ws2.onmessage = ws2.onclose = ws2.onerror = null;
          try { ws2.close(); } catch (e) {}
        }
        sockets.clear();
        inboxSubIds.clear();
      }

      let pendingInviteTimer = null;
      function ensurePendingInviteTimer() {
        if (pendingInviteTimer || pendingInvitePubs.size === 0) return;
        pendingInviteTimer = setInterval(() => {
          flushPendingInvites();
          if (pendingInvitePubs.size === 0 && pendingInviteTimer) {
            clearInterval(pendingInviteTimer);
            pendingInviteTimer = null;
          }
        }, 1200);
      }

      function flushPendingInvites() {
        if (pendingInvitePubs.size === 0) {
          if (pendingInviteTimer) {
            clearInterval(pendingInviteTimer);
            pendingInviteTimer = null;
          }
          return;
        }
        if (!inRoom() || S.conn !== "connected") return;
        for (const pub of [...pendingInvitePubs]) {
          pendingInvitePubs.delete(pub);
          inviteFriend(pub);
        }
        if (pendingInvitePubs.size === 0 && pendingInviteTimer) {
          clearInterval(pendingInviteTimer);
          pendingInviteTimer = null;
        }
      }

      function addFriendByPub(pub, username, displayName, avatar) {
        if (!HEX64.test(pub)) return { err: "Invalid user." };
        if (pub === myPub) return { err: "You can't add yourself!" };
        const ex = findFriend(pub);
        if (ex && ex.status === "friend") return { err: "Already in your friends list." };
        if (ex && ex.status === "incoming") {
          acceptFriend(pub);
          return { ok: true, msg: "Accepted friend request!" };
        }
        delete settings.removedFriends[pub];
        const u = normalizeUsername(username || "");
        const nm = displayName || (u ? "@" + u : "Pending (" + pub.slice(0, 6) + ")");
        upsertFriend(pub, { username: u, name: nm, avatar: avatar ?? null, status: "outgoing" });
        const prof = myProfilePayload();
        lastPersistAt.set(pub, Date.now());
        sendDirect(pub, { t: "friend_req", username: prof.username, name: prof.name, avatar: prof.avatar }, "ss-req");
        renderSoon();
        return { ok: true, msg: "Friend request sent to " + (u ? "@" + u : nm) + "!" };
      }

      function acceptFriend(pub) {
        const f = findFriend(pub);
        if (!f) return;
        delete settings.removedFriends[pub];
        upsertFriend(pub, { status: "friend" });
        const prof = myProfilePayload();
        sendDirect(pub, { t: "friend_acc", username: prof.username, name: prof.name, avatar: prof.avatar }, "ss-acc");
        sendDirect(pub, { t: "presence", ...prof, calendarV: typeof window.TVTimeCalendarFriendBridge?.getSnapshot === "function" ? 1 : 0 });
        scheduleStoredCalendarPublish();
        toast("Added " + (f.username ? "@" + f.username : f.name) + " as a friend", true);
        renderPopups();
        renderSoon();
      }

      function declineFriend(pub) {
        removeFriendLocal(pub);
        sendDirect(pub, { t: "friend_rem" }, "ss-rem");
        renderPopups();
        renderSoon();
      }

      function removeFriend(pub) {
        const f = findFriend(pub);
        removeFriendLocal(pub);
        sendDirect(pub, { t: "friend_rem" }, "ss-rem");
        if (f) toast("Removed " + (f.username ? "@" + f.username : f.name));
        renderPopups();
        renderSoon();
      }

      function inviteFriend(pub) {
        const f = findFriend(pub);
        if (!f || f.status !== "friend") return false;
        const label = f.username ? "@" + f.username : f.name;
        if (!inRoom() || S.conn !== "connected") {
          pendingInvitePubs.add(pub);
          ensurePendingInviteTimer();
          if (!S.session) {
            toast("Creating room & inviting " + label + "…", true);
            resolveTarget(settings.server).then((u) => {
              if (u.err) {
                pendingInvitePubs.delete(pub);
                toast(u.err, true);
                return;
              }
              startSession(u.nostr ? Object.assign(nostrSession("", u.relays), { create: true, mode: settings.createMode }, newRoomRules()) : { url: u.url, label: u.label, code: Nostr.newCode(), create: true, mode: settings.createMode });
            });
          } else {
            toast("Will invite " + label + " as soon as the room connects…", true);
          }
          return true;
        }
        const code = roomCode();
        if (!code || !S.session) return false;
        const inv = makeInvite(S.session, code);
        const rm = S.room && S.room.media;
        const w = currentWatchingInfo();
        const rawTitle = (rm && rm.title ? String(rm.title) : w.watching || "").trim();
        const mKey = (rm && rm.key && titleKey(rm.key)) ? rm.key : (w.watchingKey || "");
        const wk = parseWatchKeyInfo(mKey);
        const meta = wk.type && wk.imdb ? ensureWatchMeta(wk.type, wk.imdb) : null;
        const backdropUrl = (meta && meta.backdrop) || wk.backdrop || "";
        const posterUrl = (meta && meta.poster) || w.watchingPoster || wk.poster || "";
        const prof = myProfilePayload();
        const curCode = roomCode();
        const invNonce = Math.random().toString(36).slice(2, 10);
        const ok = sendDirect(pub, {
          t: "room_invite",
          invite: INVITE_PAGE + inv,
          roomCode: curCode,
          title: rawTitle.slice(0, 120),
          mediaKey: mKey,
          mediaType: wk.type || w.watchingType || "",
          ep: wk.ep || w.watchingEp || "",
          backdrop: backdropUrl && /^https:\/\//i.test(backdropUrl) ? backdropUrl.slice(0, 300) : "",
          poster: posterUrl && /^https:\/\//i.test(posterUrl) ? posterUrl.slice(0, 300) : "",
          username: prof.username,
          name: prof.name,
          avatar: prof.avatar,
          nonce: invNonce
        });
        if (curCode) {
          let set = sentRoomInvites.get(curCode);
          if (!set) { set = new Set(); sentRoomInvites.set(curCode, set); }
          set.add(pub);
        }
        expireInvitesInChat(pub, (m) => m.fromMe && (!curCode || m.roomCode !== curCode), "Host opened another lobby");
        appendChatMsg(pub, {
          id: "inv_out_" + invNonce,
          kind: "invite",
          invId: "out:" + invNonce,
          roomCode: curCode,
          fromMe: true,
          pub: myPub,
          username: prof.username,
          name: prof.name,
          avatar: prof.avatar,
          invite: INVITE_PAGE + inv,
          title: rawTitle.slice(0, 120),
          mediaKey: mKey,
          mediaType: wk.type || w.watchingType || "",
          ep: wk.ep || w.watchingEp || "",
          backdrop: backdropUrl && /^https:\/\//i.test(backdropUrl) ? backdropUrl.slice(0, 300) : "",
          poster: posterUrl && /^https:\/\//i.test(posterUrl) ? posterUrl.slice(0, 300) : "",
          expired: false,
          expiredReason: "",
          ts: Date.now()
        }, false);
        invitedAt.set(pub, Date.now());
        toast(ok ? "Invited " + label + " to your room!" : "Reconnecting to relays — try again in a moment", true);
        renderSoon();
        setTimeout(renderSoon, 4200);
        return ok;
      }

      function acceptInvite(invId) {
        const inv = incomingInvites.get(invId);
        if (!inv) return;
        stopPopupTimer("inv:" + invId);
        incomingInvites.delete(invId);
        dismissedPopups.delete(invId);
        renderPopups();
        toast("Joining " + (inv.username ? "@" + inv.username : inv.name) + "'s room…", true);
        useInvite(inv.invite);
        renderSoon();
      }

      function declineInvite(invId) {
        const popKey = "inv:" + invId;
        const ctrl = popupControllers.get(popKey);
        if (ctrl && ctrl.el && ctrl.el.isConnected && !ctrl.exiting) {
          ctrl.exiting = true;
          cancelAnimationFrame(ctrl.raf);
          clearTimeout(ctrl.exitTimer);
          ctrl.el.classList.add("is-exiting");
          ctrl.exitTimer = setTimeout(() => {
            popupControllers.delete(popKey);
            if (ctrl.el && ctrl.el.parentNode) ctrl.el.remove();
            incomingInvites.delete(invId);
            dismissedPopups.delete(invId);
            renderPopups();
            renderSoon();
          }, 340);
          return;
        }
        stopPopupTimer(popKey);
        incomingInvites.delete(invId);
        dismissedPopups.delete(invId);
        renderPopups();
        renderSoon();
      }

      function isOnline(pub) {
        const st = online.get(pub);
        return !!(st && Date.now() - st.at < ONLINE_TTL);
      }

      function statusOf(pub) {
        const st = online.get(pub);
        if (!st || Date.now() - st.at >= ONLINE_TTL) {
          return { online: false, label: "Offline", cls: "", watching: "", watchingKey: "", watchingType: "", watchingEp: "", watchingPoster: "", inRoom: false };
        }
        const base = {
          online: true,
          watching: st.watching || "",
          watchingKey: st.watchingKey || "",
          watchingType: st.watchingType || "",
          watchingEp: st.watchingEp || "",
          watchingPoster: st.watchingPoster || "",
          inRoom: !!st.inRoom
        };
        if (st.watching) return { ...base, label: "Watching " + st.watching, cls: "watch" };
        if (st.inRoom) return { ...base, label: "In a Watch Room", cls: "watch" };
        return { ...base, label: "Online", cls: "on" };
      }

      function friendWatchCardHTML(st) {
        if (!st.online || !st.watching) return "";
        const href = st.watchingKey ? titlePage(st.watchingKey) : "";
        let titleText = st.watching;
        let epText = st.watchingEp || "";
        if (epText) {
          const suffix = " · " + epText;
          if (titleText.endsWith(suffix)) titleText = titleText.slice(0, -suffix.length);
        }
        const typeLabel = st.watchingType === "movie" ? "Movie" : st.watchingType === "series" ? "Series" : "";
        const kicker = st.inRoom ? "In Watch Room" : "Now Watching";
        const posterUrl = st.watchingPoster || (st.watchingKey ? parseWatchKeyInfo(st.watchingKey).poster : "");
        const tag = href ? "button" : "div";
        const attrs = href
          ? `type="button" class="fr-watch-card${st.inRoom ? " room" : ""}" data-a="openwatch" data-href="${esc(href)}" title="Open in Stremio"`
          : `class="fr-watch-card static${st.inRoom ? " room" : ""}"`;
        return `<${tag} ${attrs}>
          ${posterUrl ? `<img class="fr-watch-poster" src="${esc(posterUrl)}" referrerpolicy="no-referrer" alt="">` : ""}
          <div class="fr-watch-meta">
            <div class="fr-watch-kicker"><span class="fr-watch-dot"></span><span>${esc(kicker)}</span></div>
            <div class="fr-watch-title" title="${esc(titleText)}">${esc(titleText)}</div>
            ${(epText || typeLabel) ? `<div class="fr-watch-sub">${epText ? `<span class="fr-watch-badge">${esc(epText)}</span>` : ""}${typeLabel ? `<span>${esc(typeLabel)}</span>` : ""}</div>` : ""}
          </div>
          ${href ? `<span class="fr-watch-go">›</span>` : ""}
        </${tag}>`;
      }

      function unreadCount() {
        const reqs = settings.friends.filter((f) => f.status === "incoming").length;
        return reqs + incomingInvites.size;
      }

      function sameNameAndUser(rawNick, rawUser) {
        const aRaw = String(rawNick || "").trim().toLowerCase();
        const bRaw = String(rawUser || "").trim().toLowerCase();
        if (!aRaw || !bRaw) return false;
        if (aRaw === bRaw) return true;
        const a = aRaw.replace(/[^a-z0-9]/g, "");
        const b = bRaw.replace(/[^a-z0-9]/g, "");
        return !!(a && b && a === b);
      }

      function displayLabel(f) {
        const live = f && f.pub ? online.get(f.pub) : null;
        const rawNick = String((live && live.name) || f.name || "").replace(/^@+/, "").trim();
        const rawUser = String((live && live.username) || f.username || "").replace(/^@+/, "").trim();
        if (rawUser && rawNick && !sameNameAndUser(rawNick, rawUser)) {
          return rawNick + " (@" + rawUser + ")";
        }
        return rawNick || (rawUser ? "@" + rawUser : shortId(f.pub));
      }

      function displayLabelHTML(f) {
        const live = f && f.pub ? online.get(f.pub) : null;
        const rawNick = String((live && live.name) || f.name || "").replace(/^@+/, "").trim();
        const rawUser = String((live && live.username) || f.username || "").replace(/^@+/, "").trim();
        const nick = rawNick || rawUser || shortId(f.pub);
        if (rawUser && rawNick && !sameNameAndUser(rawNick, rawUser)) {
          return `<span class="fr-name-line"><span class="fr-nick">${esc(nick)}</span><span class="fr-user">(@${esc(rawUser)})</span></span>`;
        }
        return `<span class="fr-name-line"><span class="fr-nick">${esc(nick)}</span></span>`;
      }

      const INVITE_POPUP_FILL_MS = 10000;
      const INVITE_POPUP_HOLD_MS = 1000;
      const INVITE_POPUP_EXIT_MS = 360;
      const popupControllers = new Map();
      const inviteArtCache = new Map();

      function stopPopupTimer(popKey) {
        const ctrl = popupControllers.get(popKey);
        if (!ctrl) return;
        cancelAnimationFrame(ctrl.raf);
        clearTimeout(ctrl.exitTimer);
        popupControllers.delete(popKey);
      }

      function formatEpBadge(season, episode) {
        const s = Number(season);
        const e = Number(episode);
        if (!Number.isFinite(s) || !Number.isFinite(e) || e <= 0) return "";
        return "S" + String(s).padStart(2, "0") + " · E" + String(e).padStart(2, "0");
      }

      function normalizeEpBadge(rawEp) {
        const txt = String(rawEp || "").trim();
        if (!txt) return "";
        const m = txt.match(/S?(\d+)\s*[x×·:\sE]+\s*E?(\d+)/i);
        return m ? formatEpBadge(m[1], m[2]) : txt;
      }

      function parseInviteDisplay(inv) {
        let raw = String(inv && inv.title || "").replace(/\s+/g, " ").trim();
        let show = raw;
        let epBadge = normalizeEpBadge(inv && inv.ep);
        let epName = "";

        if (raw) {
          // Format 1: "Yellowjackets - Feed on the Weak (4×5)" or "(4x5)" or "(S4E5)"
          const mParen = raw.match(/^(.*?)\s*[-–—]\s*(.*?)\s*\(\s*(?:S?(\d+)\s*[x×E]\s*(\d+))\s*\)\s*$/i);
          if (mParen) {
            show = mParen[1].trim();
            epName = mParen[2].trim();
            epBadge = formatEpBadge(mParen[3], mParen[4]) || epBadge;
          } else {
            // Format 2: "Dexter: Resurrection - 2x8 - Rule Number One" or "S02E08 - Rule Number One"
            const mMid = raw.match(/^(.*?)\s*[-–—]\s*(?:S?(\d+)\s*[x×E]\s*(\d+))\s*(?:[-–—]\s*(.*))?$/i);
            if (mMid) {
              show = mMid[1].trim();
              epBadge = formatEpBadge(mMid[2], mMid[3]) || epBadge;
              epName = (mMid[4] || "").trim();
            } else {
              // Format 3: "Yellowjackets · S4 E5"
              const mDot = raw.match(/^(.*?)\s*[·•]\s*S?(\d+)\s*[x×\sE]+\s*E?(\d+)\s*$/i);
              if (mDot) {
                show = mDot[1].trim();
                epBadge = formatEpBadge(mDot[2], mDot[3]) || epBadge;
              } else {
                const mTrail = raw.match(/^(.*?)\s*\(\s*(?:S?(\d+)\s*[x×E]\s*(\d+))\s*\)\s*$/i);
                if (mTrail) {
                  show = mTrail[1].trim();
                  epBadge = formatEpBadge(mTrail[2], mTrail[3]) || epBadge;
                }
              }
            }
          }
        }

        if (!show) {
          show = "Open Room";
          if (!epName && !epBadge) epName = "Ready to watch together";
        } else if (!epBadge && !epName && inv && inv.mediaType === "movie") {
          epBadge = "Movie";
        }
        return { show, epBadge, epName };
      }

      function senderShortName(inv) {
        const live = inv && inv.pub ? online.get(inv.pub) : null;
        const rawNick = String((live && live.name) || (inv && inv.name) || "").replace(/^@+/, "").trim();
        const rawUser = String((live && live.username) || (inv && inv.username) || "").replace(/^@+/, "").trim();
        return rawNick || rawUser || shortId(inv && inv.pub);
      }

      function applyCardArtwork(cardEl, primaryUrl, fallbackUrl) {
        if (!cardEl) return;
        const img = cardEl.querySelector(".fr-inv3a-bg");
        if (!img) return;
        const url = primaryUrl || fallbackUrl || "";
        if (!url || img.dataset.artUrl === url) return;
        img.dataset.artUrl = url;
        img.dataset.fallbackUrl = (primaryUrl && fallbackUrl && fallbackUrl !== primaryUrl) ? fallbackUrl : "";
        img.classList.remove("is-loaded");
        img.style.display = "";
        img.onload = () => {
          img.classList.add("is-loaded");
        };
        img.onerror = () => {
          const fb = img.dataset.fallbackUrl || "";
          if (fb && img.src !== fb) {
            img.dataset.fallbackUrl = "";
            img.src = fb;
          } else {
            img.classList.remove("is-loaded");
            img.style.display = "none";
          }
        };
        img.src = url;
        if (img.complete && img.naturalWidth > 0) img.classList.add("is-loaded");
      }

      function resolveInviteArtwork(inv) {
        if (!inv) return;
        if (inv.backdrop) return;
        const parsed = parseInviteDisplay(inv);
        const query = parsed.show;
        if (!query || query === "Open Room") return;
        const qKey = query.toLowerCase();
        const cached = inviteArtCache.get(qKey);
        if (cached && cached.done) {
          if (cached.backdrop || cached.poster) {
            inv.backdrop = cached.backdrop || inv.backdrop;
            inv.poster = cached.poster || inv.poster;
            const ctrl = popupControllers.get("inv:" + inv.id);
            if (ctrl && ctrl.el) applyCardArtwork(ctrl.el, inv.backdrop, inv.poster);
          }
          return;
        }
        const preferred = inv.mediaType === "movie" ? ["movie", "series"] : parsed.epBadge && parsed.epBadge !== "Movie" ? ["series", "movie"] : ["series", "movie"];
        (async () => {
          let foundBackdrop = "";
          let foundPoster = "";
          for (const kind of preferred) {
            try {
              const r = await fetch("https://v3-cinemeta.strem.io/catalog/" + kind + "/top/search=" + encodeURIComponent(query) + ".json");
              if (!r.ok) continue;
              const data = await r.json();
              const metas = data && Array.isArray(data.metas) ? data.metas : [];
              const exact = metas.find((m) => m && typeof m.name === "string" && m.name.trim().toLowerCase() === qKey) || metas[0];
              if (exact) {
                const imdb = typeof exact.id === "string" && /^tt\d+$/i.test(exact.id) ? exact.id : "";
                if (imdb) foundBackdrop = "https://images.metahub.space/background/large/" + imdb + "/img";
                else if (typeof exact.background === "string" && /^https:\/\//i.test(exact.background)) foundBackdrop = exact.background;
                if (typeof exact.poster === "string" && /^https:\/\//i.test(exact.poster)) foundPoster = exact.poster;
                else if (imdb) foundPoster = "https://images.metahub.space/poster/small/" + imdb + "/img";
                if (foundBackdrop || foundPoster) break;
              }
            } catch (e) {}
          }
          inviteArtCache.set(qKey, { done: true, backdrop: foundBackdrop, poster: foundPoster });
          if (foundBackdrop || foundPoster) {
            inv.backdrop = foundBackdrop || inv.backdrop;
            inv.poster = foundPoster || inv.poster;
            const ctrl = popupControllers.get("inv:" + inv.id);
            if (ctrl && ctrl.el && ctrl.el.isConnected) {
              applyCardArtwork(ctrl.el, inv.backdrop, inv.poster);
            }
          }
        })();
      }

      function attachInviteCardTimer(cardEl, invId) {
        const popKey = "inv:" + invId;
        stopPopupTimer(popKey);
        const btn = cardEl.querySelector(".fr-inv3a-join");
        const fill = cardEl.querySelector(".fr-inv3a-fill");
        const ctrl = {
          el: cardEl,
          elapsed: 0,
          holdElapsed: 0,
          phase: "fill",
          paused: false,
          exiting: false,
          raf: 0,
          exitTimer: 0,
          lastTs: performance.now()
        };
        cardEl.addEventListener("mouseenter", () => {
          ctrl.paused = true;
        });
        cardEl.addEventListener("mouseleave", () => {
          ctrl.paused = false;
          ctrl.lastTs = performance.now();
        });
        const tick = (now) => {
          if (ctrl.exiting || !cardEl.isConnected) return;
          const dt = Math.min(64, Math.max(0, now - ctrl.lastTs));
          ctrl.lastTs = now;
          if (!ctrl.paused) {
            if (ctrl.phase === "fill") {
              ctrl.elapsed += dt;
              const p = Math.min(1, ctrl.elapsed / INVITE_POPUP_FILL_MS);
              if (fill) fill.style.transform = "scaleX(" + p.toFixed(4) + ")";
              if (p >= 1) {
                ctrl.phase = "hold";
                ctrl.holdElapsed = 0;
                if (btn) btn.classList.add("is-full");
              }
            } else if (ctrl.phase === "hold") {
              ctrl.holdElapsed += dt;
              if (ctrl.holdElapsed >= INVITE_POPUP_HOLD_MS) {
                ctrl.exiting = true;
                cardEl.classList.add("is-exiting");
                ctrl.exitTimer = setTimeout(() => {
                  popupControllers.delete(popKey);
                  if (cardEl.parentNode) cardEl.remove();
                  dismissedPopups.add(invId);
                }, INVITE_POPUP_EXIT_MS);
                return;
              }
            }
          }
          ctrl.raf = requestAnimationFrame(tick);
        };
        popupControllers.set(popKey, ctrl);
        ctrl.raf = requestAnimationFrame(tick);
      }

      function buildInviteCardEl(inv) {
        const who = senderShortName(inv);
        const parsed = parseInviteDisplay(inv);
        const subBits = [];
        if (parsed.epBadge) subBits.push(`<span class="fr-inv3a-ep">${esc(parsed.epBadge)}</span>`);
        if (parsed.epBadge && parsed.epName) subBits.push(`<span class="fr-inv3a-dot">·</span>`);
        if (parsed.epName) subBits.push(`<span class="fr-inv3a-epname">${esc(parsed.epName)}</span>`);
        const el = document.createElement("div");
        el.className = "fr-pop fr-inv3a";
        el.dataset.popId = "inv:" + inv.id;
        el.innerHTML = `<div class="fr-inv3a-hero">
            <img class="fr-inv3a-bg" style="display:none" referrerpolicy="no-referrer" alt="">
            <div class="fr-inv3a-scrim"></div>
            <div class="fr-inv3a-meta">
              <div class="fr-inv3a-sender">
                <span class="fr-inv3a-av" style="background:${colorFor(inv.pub)}">${esc((who || "?")[0].toUpperCase())}<img src="${esc(pictureFor(inv.avatar))}" alt=""></span>
                <span class="fr-inv3a-who">${esc(who)}</span>
                <span class="fr-inv3a-invtxt">invited you</span>
              </div>
              <div class="fr-inv3a-title" title="${esc(parsed.show)}">${esc(parsed.show)}</div>
              ${subBits.length ? `<div class="fr-inv3a-sub">${subBits.join("")}</div>` : ""}
            </div>
          </div>
          <div class="fr-inv3a-acts">
            <button type="button" class="fr-inv3a-join" data-a="acceptinvite" data-id="${esc(inv.id)}">
              <span class="fr-inv3a-fill"></span>
              <span class="fr-inv3a-label"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg> Join</span>
            </button>
            <button type="button" class="fr-inv3a-close" data-a="declineinvite" data-id="${esc(inv.id)}" title="Decline" aria-label="Decline">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          </div>`;
        applyCardArtwork(el, inv.backdrop, inv.poster);
        return el;
      }

      function buildFriendReqCardEl(f) {
        const who = displayLabel(f);
        const el = document.createElement("div");
        el.className = "fr-pop";
        el.dataset.popId = "req:" + f.pub;
        el.innerHTML = `<div class="fr-pop-hd">
            <div class="fr-av" style="background:${colorFor(f.pub)}33;color:${colorFor(f.pub)}">${esc((f.name || f.username || "?")[0].toUpperCase())}<img src="${esc(pictureFor(f.avatar))}" alt=""></div>
            <div class="fr-info">
              <div class="fr-pop-title">Friend request from ${esc(who)}</div>
              <div class="fr-pop-sub">Accept to invite each other directly in-app</div>
            </div>
          </div>
          <div class="fr-pop-acts">
            <button class="fr-btn ok" data-a="acceptfriend" data-pub="${esc(f.pub)}">Accept</button>
            <button class="fr-btn ghost" data-a="declinefriend" data-pub="${esc(f.pub)}">Decline</button>
          </div>`;
        return el;
      }

      function dismissChatPopup(pub, immediate) {
        const popKey = "dm:" + pub;
        incomingChatPopups.delete(pub);
        const ctrl = popupControllers.get(popKey);
        if (!immediate && ctrl && ctrl.el && ctrl.el.isConnected && !ctrl.exiting) {
          ctrl.exiting = true;
          cancelAnimationFrame(ctrl.raf);
          clearTimeout(ctrl.exitTimer);
          ctrl.el.classList.add("is-exiting");
          ctrl.exitTimer = setTimeout(() => {
            popupControllers.delete(popKey);
            if (ctrl.el && ctrl.el.parentNode) ctrl.el.remove();
          }, 320);
          return;
        }
        stopPopupTimer(popKey);
        if (frPopups) {
          const el = frPopups.querySelector('[data-pop-id="' + popKey + '"]');
          if (el) el.remove();
        }
      }

      function attachChatPopupTimer(cardEl, pub) {
        const popKey = "dm:" + pub;
        stopPopupTimer(popKey);
        const bar = cardEl.querySelector(".fr-dm-bar i");
        const input = cardEl.querySelector(".fr-dm-input");
        const ctrl = {
          el: cardEl,
          elapsed: 0,
          hovering: false,
          focused: false,
          exiting: false,
          raf: 0,
          exitTimer: 0,
          lastTs: performance.now()
        };
        const isPaused = () => ctrl.hovering || ctrl.focused || (input && input.value.trim().length > 0);
        cardEl.addEventListener("mouseenter", () => { ctrl.hovering = true; });
        cardEl.addEventListener("mouseleave", () => { ctrl.hovering = false; ctrl.lastTs = performance.now(); });
        if (input) {
          input.addEventListener("focus", () => { ctrl.focused = true; });
          input.addEventListener("blur", () => { ctrl.focused = false; ctrl.lastTs = performance.now(); });
          input.addEventListener("click", (ev) => ev.stopPropagation());
          input.addEventListener("keydown", (ev) => {
            ev.stopPropagation();
            if (ev.key === "Enter") {
              ev.preventDefault();
              sendQuickReplyFromPopup(cardEl, pub);
            } else if (ev.key === "Escape") {
              ev.preventDefault();
              dismissChatPopup(pub, false);
            }
          });
        }
        const tick = (now) => {
          if (ctrl.exiting || !cardEl.isConnected) return;
          const dt = Math.min(64, Math.max(0, now - ctrl.lastTs));
          ctrl.lastTs = now;
          if (!isPaused()) {
            ctrl.elapsed += dt;
            const rem = Math.max(0, 1 - ctrl.elapsed / CHAT_POPUP_TTL_MS);
            if (bar) bar.style.transform = "scaleX(" + rem.toFixed(4) + ")";
            if (ctrl.elapsed >= CHAT_POPUP_TTL_MS) {
              dismissChatPopup(pub, false);
              return;
            }
          }
          ctrl.raf = requestAnimationFrame(tick);
        };
        popupControllers.set(popKey, ctrl);
        ctrl.raf = requestAnimationFrame(tick);
      }

      function sendQuickReplyFromPopup(cardEl, pub) {
        if (!cardEl || !pub) return;
        const input = cardEl.querySelector(".fr-dm-input");
        const txt = input ? input.value.trim() : "";
        if (!txt) {
          if (input) input.focus();
          return;
        }
        const res = sendChatMessage(pub, txt, null);
        if (!res || !res.ok) return;
        markChatRead(pub);
        const acts = cardEl.querySelector(".fr-dm-acts");
        if (acts) {
          const shown = res.displayText || txt;
          acts.classList.add("is-sent");
          acts.innerHTML = `<div class="fr-dm-sent-bub"><span>${esc(shown)}</span><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></div>`;
        }
        const popKey = "dm:" + pub;
        const ctrl = popupControllers.get(popKey);
        if (ctrl) {
          cancelAnimationFrame(ctrl.raf);
          clearTimeout(ctrl.exitTimer);
        }
        setTimeout(() => dismissChatPopup(pub, false), 720);
      }

      function queueChatPopupNotification(pub, info) {
        if (!pub || !info) return;
        const popKey = "dm:" + pub;
        const ctrl = popupControllers.get(popKey);
        const prev = (!ctrl || !ctrl.exiting) ? incomingChatPopups.get(pub) : null;
        const nextLines = prev && Array.isArray(prev.lines) ? prev.lines.slice(-2) : [];
        if (info.text) nextLines.push(info.text);
        const nextCount = prev ? (prev.count || 1) + 1 : 1;
        incomingChatPopups.set(pub, {
          pub,
          msgId: info.msgId || ("dm_" + Date.now() + "_" + nextCount),
          name: info.name || (prev && prev.name) || "Friend",
          username: info.username || (prev && prev.username) || "",
          avatar: info.avatar !== undefined && info.avatar !== null ? info.avatar : (prev ? prev.avatar : null),
          text: info.text || "",
          lines: nextLines,
          count: nextCount,
          media: info.media || (prev ? prev.media : null),
          at: Date.now()
        });
        renderPopups();
      }

      function chatPopupBodyHTML(n) {
        const who = senderShortName(n);
        const count = n.count || 1;
        const tag = count > 1
          ? `${count} new messages`
          : (n.media ? (n.media.type === "series" ? "Shared a show" : "Shared a movie") : "New message");
        const lines = Array.isArray(n.lines) && n.lines.length ? n.lines.slice(-3) : (n.text ? [n.text] : []);
        const msgsHtml = lines.length
          ? `<div class="fr-dm-msgs">${lines.map((line, i) => `<div class="fr-dm-text${i < lines.length - 1 ? " older" : ""}">${esc(line)}</div>`).join("")}</div>`
          : "";
        const mediaHtml = n.media ? `<div class="fr-dm-media">
            ${n.media.poster ? `<img class="fr-dm-poster" src="${esc(n.media.poster)}" referrerpolicy="no-referrer" alt="">` : ""}
            <div style="flex:1;min-width:0">
              <div class="fr-dm-mtitle">${esc(n.media.title || n.media.imdb || "Open Title")}</div>
              <div class="fr-dm-msub">${esc([n.media.type === "series" ? "Series" : "Movie", n.media.year, n.media.rating ? "★ " + n.media.rating : ""].filter(Boolean).join(" · "))}</div>
            </div>
          </div>` : "";
        return `<div class="fr-dm-hd">
            <div class="fr-av" style="width:34px;height:34px;background:${colorFor(n.pub)}33;color:${colorFor(n.pub)}">${esc((who || "?")[0].toUpperCase())}<img src="${esc(pictureFor(n.avatar))}" alt=""><span class="fr-st on"></span></div>
            <div class="fr-dm-meta">
              <div class="fr-dm-top"><span class="fr-dm-name">${esc(who)}</span><span class="fr-dm-tag">${esc(tag)}</span></div>
              ${msgsHtml}
            </div>
          </div>
          ${mediaHtml}`;
      }

      function buildChatPopupEl(n) {
        const who = senderShortName(n);
        const el = document.createElement("div");
        el.className = "fr-pop fr-dm-pop";
        el.dataset.popId = "dm:" + n.pub;
        el.dataset.msgId = n.msgId || "";
        el.innerHTML = `<button type="button" class="fr-dm-open-hit" data-a="openchatpop" data-pub="${esc(n.pub)}" title="Open full chat with ${esc(who)}">
            ${chatPopupBodyHTML(n)}
          </button>
          <div class="fr-dm-acts">
            <input type="text" class="fr-dm-input" placeholder="Reply to ${esc(who)}…" spellcheck="true" autocomplete="off">
            <button type="button" class="fr-dm-send" data-a="sendchatpop" data-pub="${esc(n.pub)}" title="Send reply" aria-label="Send reply">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>
            </button>
            <button type="button" class="fr-dm-x" data-a="dismisschatpop" data-pub="${esc(n.pub)}" title="Dismiss" aria-label="Dismiss">✕</button>
          </div>
          <div class="fr-dm-bar"><i></i></div>`;
        return el;
      }

      function renderPopups() {
        if (!frPopups) return;
        const wanted = new Set();
        const existingMap = new Map();
        for (const child of Array.from(frPopups.children)) {
          const pid = child.dataset && child.dataset.popId;
          if (pid) existingMap.set(pid, child);
          else child.remove();
        }

        for (const inv of incomingInvites.values()) {
          if (dismissedPopups.has(inv.id)) continue;
          const popKey = "inv:" + inv.id;
          wanted.add(popKey);
          const cur = existingMap.get(popKey);
          if (cur) {
            if (inv.backdrop || inv.poster) applyCardArtwork(cur, inv.backdrop, inv.poster);
            continue;
          }
          const cardEl = buildInviteCardEl(inv);
          frPopups.appendChild(cardEl);
          attachInviteCardTimer(cardEl, inv.id);
        }

        for (const f of settings.friends) {
          if (f.status !== "incoming") continue;
          const pid = "req:" + f.pub;
          if (dismissedPopups.has(pid)) continue;
          wanted.add(pid);
          if (existingMap.has(pid)) continue;
          frPopups.appendChild(buildFriendReqCardEl(f));
        }

        for (const [pub, n] of incomingChatPopups) {
          const popKey = "dm:" + pub;
          wanted.add(popKey);
          const cur = existingMap.get(popKey);
          const ctrl = popupControllers.get(popKey);
          if (cur && (!ctrl || !ctrl.exiting)) {
            if (cur.dataset.msgId !== String(n.msgId || "")) {
              cur.dataset.msgId = String(n.msgId || "");
              const hit = cur.querySelector(".fr-dm-open-hit");
              if (hit) hit.innerHTML = chatPopupBodyHTML(n);
              if (ctrl) {
                ctrl.elapsed = 0;
                ctrl.lastTs = performance.now();
                const bar = cur.querySelector(".fr-dm-bar i");
                if (bar) bar.style.transform = "scaleX(1)";
              }
            }
            continue;
          }
          if (cur) {
            stopPopupTimer(popKey);
            cur.remove();
          }
          const cardEl = buildChatPopupEl(n);
          frPopups.appendChild(cardEl);
          attachChatPopupTimer(cardEl, pub);
        }

        for (const [pid, el] of existingMap) {
          if (wanted.has(pid)) continue;
          const ctrl = popupControllers.get(pid);
          if (ctrl && ctrl.exiting) continue;
          stopPopupTimer(pid);
          el.remove();
        }
      }

      function searchResultsHTML() {
        if (!searchState.query && !searchState.error) return "";
        if (searchState.error) return `<div class="note" style="margin-top:6px;color:#f87171">${esc(searchState.error)}</div>`;
        if (searchState.loading && searchState.results.length === 0) {
          return `<div class="note" style="margin-top:8px">Searching for "${esc(searchState.query)}"…</div>`;
        }
        if (!searchState.loading && searchState.results.length === 0) {
          return `<div class="note" style="margin-top:8px">No user found for "${esc(searchState.query)}". Make sure your friend set their username in the Friends tab.</div>`;
        }
        return `<div class="fr-list" style="margin-top:8px">` +
          searchState.results.map((r) => {
            const ex = findFriend(r.pub);
            let btn;
            if (ex && ex.status === "friend") btn = `<button class="fr-btn ok" disabled>Friends ✓</button>`;
            else if (ex && ex.status === "outgoing") btn = `<button class="fr-btn ghost" disabled>Sent</button>`;
            else if (ex && ex.status === "incoming") btn = `<button class="fr-btn ok" data-a="acceptfriend" data-pub="${esc(r.pub)}">Accept</button>`;
            else btn = `<button class="fr-btn" data-a="addfound" data-pub="${esc(r.pub)}" data-u="${esc(r.username)}" data-n="${esc(r.name)}" data-av="${esc(r.avatar == null ? "" : String(r.avatar))}">Add</button>`;
            return `<div class="fr-row"><div class="fr-row-top">
              <div class="fr-av" style="background:${colorFor(r.pub)}33;color:${colorFor(r.pub)}">${esc((r.name || r.username || "?")[0].toUpperCase())}<img src="${esc(pictureFor(r.avatar))}" alt=""></div>
              <div class="fr-info"><div class="fr-name">${displayLabelHTML(r)}</div><div class="fr-sub">StremioSync user</div></div>
              <div class="fr-acts">${btn}</div>
            </div></div>`;
          }).join("") + `</div>`;
      }

      function friendsSectionHTML(compactForRoom) {
        const accepted = settings.friends
          .filter((f) => f.status === "friend")
          .sort((a, b) => {
            const sa = statusOf(a.pub), sb = statusOf(b.pub);
            const ra = sa.online ? 1 : 0;
            const rb = sb.online ? 1 : 0;
            return rb - ra || displayLabel(a).localeCompare(displayLabel(b));
          });
        const incoming = settings.friends.filter((f) => f.status === "incoming");
        const outgoing = settings.friends.filter((f) => f.status === "outgoing");
        const invs = [...incomingInvites.values()];
        let out = "";

        if (!compactForRoom) {
          out += searchResultsHTML();
        }

        if (!compactForRoom && invs.length) {
          out += `<div class="sec" style="margin-top:12px">Room invites (${invs.length})</div><div class="fr-list">` +
            invs.map((inv) => `<div class="fr-row"><div class="fr-row-top">
              <div class="fr-av" style="background:${colorFor(inv.pub)}33;color:${colorFor(inv.pub)}">${esc((inv.name || inv.username || "?")[0].toUpperCase())}<img src="${esc(pictureFor(inv.avatar))}" alt=""><span class="fr-st watch"></span></div>
              <div class="fr-info"><div class="fr-name">${displayLabelHTML(inv)}</div><div class="fr-sub">${inv.title ? esc(inv.title) : "Invited you to a room"}</div></div>
              <div class="fr-acts"><button class="fr-btn ok" data-a="acceptinvite" data-id="${esc(inv.id)}">Join</button><button class="fr-btn del" data-a="declineinvite" data-id="${esc(inv.id)}" aria-label="Dismiss">✕</button></div>
            </div></div>`).join("") + `</div>`;
        }

        if (!compactForRoom && incoming.length) {
          out += `<div class="sec" style="margin-top:14px">Friend requests (${incoming.length})</div><div class="fr-list">` +
            incoming.map((f) => `<div class="fr-row"><div class="fr-row-top">
              <div class="fr-av" style="background:${colorFor(f.pub)}33;color:${colorFor(f.pub)}">${esc((f.name || f.username || "?")[0].toUpperCase())}<img src="${esc(pictureFor(f.avatar))}" alt=""></div>
              <div class="fr-info"><div class="fr-name">${displayLabelHTML(f)}</div><div class="fr-sub">Wants to be friends</div></div>
              <div class="fr-acts"><button class="fr-btn ok" data-a="acceptfriend" data-pub="${esc(f.pub)}">Accept</button><button class="fr-btn del" data-a="declinefriend" data-pub="${esc(f.pub)}" aria-label="Decline">✕</button></div>
            </div></div>`).join("") + `</div>`;
        }

        if (accepted.length) {
          const CHAT_IC = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`;
          const renderRow = (f) => {
            const st = statusOf(f.pub);
            const recentlyInvited = Date.now() - (invitedAt.get(f.pub) || 0) < 4e3;
            const topSub = st.online ? (st.inRoom ? "In a Watch Room" : st.watching ? "Watching now" : "Active now") : "Offline";
            const menuOpen = !compactForRoom && openFriendMenuPub === f.pub;
            const invCls = recentlyInvited ? " ok" : (!st.online && !compactForRoom ? " off-inv" : "");
            const unreadDm = unreadChatFor(f.pub);
            const watchCard = st.online && st.watching ? friendWatchCardHTML(st) : "";
            const rowAria = `View ${displayLabel(f)} profile`;
            const rowTitle = compactForRoom ? "" : ` title="Click for profile · Middle-click to chat · Right-click for options"`;
            const actsCls = compactForRoom ? "fr-acts" : `fr-acts${unreadDm > 0 ? "" : " is-idle-empty"}`;
            const unreadBtn = !compactForRoom && unreadDm > 0
              ? `<button type="button" class="fr-btn chat-ic-unread" data-a="openchat" data-pub="${esc(f.pub)}" title="${unreadDm} unread message${unreadDm > 1 ? "s" : ""} — click to chat" aria-label="Chat with ${esc(displayLabel(f))} (${unreadDm} unread)">${CHAT_IC}<span class="fr-chat-dot"></span></button>`
              : "";
            return `<div class="fr-row fr-clean${compactForRoom ? " is-room-row" : ""}${st.online ? "" : " is-offline"}${menuOpen ? " menu-open" : ""}${recentlyInvited ? " is-invited" : ""}${watchCard ? " has-watch" : ""}"${compactForRoom ? "" : ` data-friend-pub="${esc(f.pub)}"`}>
              <div class="fr-row-top">
                <button type="button" class="fr-prof-hit" data-a="friendcalendar" data-pub="${esc(f.pub)}" aria-label="${esc(rowAria)}"${rowTitle}>
                  <span class="fr-av" style="background:${colorFor(f.pub)}33;color:${colorFor(f.pub)}">${esc((f.name || f.username || "?")[0].toUpperCase())}<img src="${esc(pictureFor(f.avatar))}" alt="">${st.online ? `<span class="fr-st ${st.watching ? "watch" : "on"}"></span>` : ""}</span>
                  <span class="fr-info">${displayLabelHTML(f)}<div class="fr-sub">${esc(topSub)}</div></span>
                </button>
                <div class="${actsCls}">${unreadBtn}<button class="fr-btn${compactForRoom ? "" : " inv-hover"}${invCls}" data-a="invitefriend" data-pub="${esc(f.pub)}"${recentlyInvited ? " disabled" : ""}>${recentlyInvited ? "Invited ✓" : "Invite"}</button></div>
              </div>
              ${watchCard}
            </div>`;
          };
          if (compactForRoom) {
            out += `<div class="fr-list" style="gap:4px">` + accepted.map((f) => renderRow(f)).join("") + `</div>`;
          } else {
            const onlineFriends = accepted.filter((f) => statusOf(f.pub).online);
            const offlineFriends = accepted.filter((f) => !statusOf(f.pub).online);
            if (onlineFriends.length) {
              out += `<div class="fr-grp-hd online">Online — ${onlineFriends.length}</div><div class="fr-list" style="gap:3px">` + onlineFriends.map((f) => renderRow(f)).join("") + `</div>`;
            }
            if (offlineFriends.length) {
              out += `<div class="fr-grp-hd">Offline — ${offlineFriends.length}</div><div class="fr-list" style="gap:3px">` + offlineFriends.map((f) => renderRow(f)).join("") + `</div>`;
            }
          }
        } else {
          out += `<div class="note" style="margin-top:10px">${compactForRoom ? "Add friends in the Friends tab to invite them with 1 click." : "Search for a friend's username above to add them!"}</div>`;
        }

        if (!compactForRoom && outgoing.length) {
          out += `<div class="sec" style="margin-top:14px">Sent requests (${outgoing.length})</div><div class="fr-list">` +
            outgoing.map((f) => `<div class="fr-row"><div class="fr-row-top">
              <div class="fr-av" style="background:${colorFor(f.pub)}33;color:${colorFor(f.pub)}">${esc((f.name || f.username || "?")[0].toUpperCase())}<img src="${esc(pictureFor(f.avatar))}" alt=""></div>
              <div class="fr-info"><div class="fr-name">${displayLabelHTML(f)}</div><div class="fr-sub">Waiting for them to accept…</div></div>
              <div class="fr-acts"><button class="fr-btn del" data-a="removefriend" data-pub="${esc(f.pub)}" aria-label="Cancel request">✕</button></div>
            </div></div>`).join("") + `</div>`;
        }

        return out;
      }

      async function encodeStreamSegment(streamObj) {
        const json = JSON.stringify(streamObj);
        if (typeof CompressionStream === "function") {
          const cs = new CompressionStream("deflate");
          const w = cs.writable.getWriter();
          w.write(new TextEncoder().encode(json));
          w.close();
          const buf = new Uint8Array(await new Response(cs.readable).arrayBuffer());
          let bin = "";
          for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
          return encodeURIComponent(btoa(bin));
        }
        return encodeURIComponent(btoa(unescape(encodeURIComponent(json))));
      }

      async function playChatMediaById(pub, msgId) {
        if (!pub || !msgId) return false;
        const msg = getThread(pub).find((m) => m && m.id === msgId);
        const m = msg && msg.media;
        if (!m || !m.streamUrl || !/^(?:https?:\/\/|magnet:\?)/i.test(m.streamUrl)) return false;
        const streamUrl = m.streamUrl;
        let streamObj = null;
        if (/^magnet:\?/i.test(streamUrl)) {
          const ih = streamUrl.match(/xt=urn:btih:([0-9a-f]{40})/i);
          if (!ih) {
            if (S.open) toggle();
            location.hash = "#/search?search=" + encodeURIComponent(streamUrl);
            return true;
          }
          streamObj = { infoHash: ih[1].toLowerCase(), title: m.title || "Direct Stream" };
        } else {
          streamObj = {
            url: streamUrl,
            name: m.streamQuality ? ("Direct Stream · " + m.streamQuality) : "Direct Stream",
            description: m.title || ""
          };
        }
        const enc = await encodeStreamSegment(streamObj);
        const imdb = (m.imdb && /^tt\d{6,10}$/i.test(m.imdb)) ? m.imdb : ((m.id && /^tt\d{6,10}$/i.test(m.id)) ? m.id : "");
        const type = m.type === "series" ? "series" : "movie";
        if (S.open) toggle();
        if (imdb) {
          const mt = encodeURIComponent("https://v3-cinemeta.strem.io/manifest.json");
          const videoId = (type === "series" && m.season > 0 && m.episode > 0) ? (imdb + ":" + m.season + ":" + m.episode) : imdb;
          location.hash = "#/player/" + enc + "/" + mt + "/" + mt + "/" + type + "/" + encodeURIComponent(imdb) + "/" + encodeURIComponent(videoId);
        } else {
          location.hash = "#/player/" + enc;
        }
        return true;
      }

      function renderMediaEmbedCardHTML(m, msgId) {
        if (!m) return "";
        const type = m.type === "series" ? "series" : "movie";
        const id = m.id || m.imdb || "";
        const href = id ? "#/detail/" + type + "/" + encodeURIComponent(id) : "";
        const isDirectStream = Boolean(m.streamUrl && /^(?:https?:\/\/|magnet:\?)/i.test(m.streamUrl));
        const title = m.title || m.imdb || id || (isDirectStream ? "Direct Stream" : "Open Title");
        const subBits = [type === "series" ? "Series" : "Movie"];
        if (type === "series" && m.season > 0 && m.episode > 0) {
          subBits.push("S" + String(m.season).padStart(2, "0") + "E" + String(m.episode).padStart(2, "0"));
        }
        if (m.year) subBits.push(m.year);
        if (isDirectStream) subBits.push(m.streamQuality || "Direct Stream");
        else if (m.rating) subBits.push("★ " + m.rating);
        const bgUrl = m.backdrop || m.poster || "";
        const posterUrl = m.poster || "";
        const actionAttr = isDirectStream && msgId
          ? `data-a="playchatstream" data-msgid="${esc(msgId)}" data-href="${esc(href)}" title="Play ${esc(title)} directly in iMBerio"`
          : `data-a="openchatmedia" data-href="${esc(href)}" title="Open ${esc(title)} in iMBerio"`;
        const ctaText = isDirectStream ? "▶ Play Stream" : "▶ Open in iMBerio";
        return `<button type="button" class="ss-media-card" ${actionAttr}>
          ${bgUrl ? `<img class="ss-media-bg" src="${esc(bgUrl)}" referrerpolicy="no-referrer" alt="">` : ""}
          <div class="ss-media-scrim"></div>
          <div class="ss-media-body">
            <div class="ss-media-top">
              ${posterUrl ? `<img class="ss-media-poster" src="${esc(posterUrl)}" referrerpolicy="no-referrer" alt="">` : ""}
              <div class="ss-media-meta">
                <div class="ss-media-title">${esc(title)}</div>
                <div class="ss-media-sub">${esc(subBits.join(" · "))}</div>
              </div>
            </div>
            <div class="ss-media-open">${ctaText}</div>
          </div>
        </button>`;
      }

      function renderChatInviteCardHTML(msg, friendObj) {
        const parsed = parseInviteDisplay(msg);
        const expired = !!msg.expired || (Date.now() - (msg.ts || 0) > INVITE_TTL * 6);
        const who = msg.fromMe ? "You" : senderShortName(msg);
        const invTxt = msg.fromMe ? ("invited " + (friendObj ? displayLabel(friendObj) : "friend")) : "invited you";
        const subBits = [];
        if (parsed.epBadge) subBits.push(`<span class="fr-inv3a-ep">${esc(parsed.epBadge)}</span>`);
        if (parsed.epBadge && parsed.epName) subBits.push(`<span class="fr-inv3a-dot">·</span>`);
        if (parsed.epName) subBits.push(`<span class="fr-inv3a-epname">${esc(parsed.epName)}</span>`);
        if (expired) {
          subBits.push(`<span class="fr-inv3a-dot">·</span><span class="fr-inv3a-epname">${esc(msg.expiredReason || "Lobby ended")}</span>`);
        }
        const bgUrl = msg.backdrop || msg.poster || "";
        const avPub = msg.fromMe ? myPub : msg.pub;
        const avPic = msg.fromMe ? pictureFor(myAvatar()) : pictureFor(msg.avatar);
        const actsHtml = expired
          ? `<div class="ss-chat-inv-expired-btn">Expired</div>`
          : msg.fromMe
            ? `<div class="ss-chat-inv-expired-btn" style="color:#86efac;border-color:rgba(52,211,153,.35);background:rgba(52,211,153,.1)">● Live Lobby Invite</div>`
            : `<button type="button" class="fr-inv3a-join" data-a="acceptchatinvite" data-msgid="${esc(msg.id)}" data-pub="${esc(msg.pub)}" data-invite="${esc(msg.invite || "")}">
                <span class="fr-inv3a-fill"></span>
                <span class="fr-inv3a-label"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg> Join</span>
              </button>
              <button type="button" class="fr-inv3a-close" data-a="declinechatinvite" data-msgid="${esc(msg.id)}" data-pub="${esc(msg.pub)}" title="Decline" aria-label="Decline">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
              </button>`;
        return `<div class="ss-chat-inv${expired ? " is-expired" : ""}">
          <div class="fr-inv3a-hero">
            ${bgUrl ? `<img class="fr-inv3a-bg is-loaded" src="${esc(bgUrl)}" referrerpolicy="no-referrer" alt="">` : ""}
            <div class="fr-inv3a-scrim"></div>
            <div class="fr-inv3a-meta">
              <div class="fr-inv3a-sender">
                <span class="fr-inv3a-av" style="background:${colorFor(avPub)}">${esc((who || "?")[0].toUpperCase())}<img src="${esc(avPic)}" alt=""></span>
                <span class="fr-inv3a-who">${esc(who)}</span>
                <span class="fr-inv3a-invtxt">${esc(invTxt)}</span>
              </div>
              <div class="fr-inv3a-title" title="${esc(parsed.show)}">${esc(parsed.show)}</div>
              ${subBits.length ? `<div class="fr-inv3a-sub">${subBits.join("")}</div>` : ""}
            </div>
          </div>
          <div class="fr-inv3a-acts">${actsHtml}</div>
        </div>`;
      }

      function chatMessagesHTML(pub) {
        const f = settings.friends.find((x) => x.pub === pub && x.status === "friend");
        const list = getThread(pub);
        if (!list.length) {
          return `<div class="ss-chat-empty">No messages yet.<br>Say hi, paste a movie URL, or right-click any poster → <b>Send to Friend</b>.</div>`;
        }
        return list.map((m) => {
          const side = m.fromMe ? "me" : "them";
          const ts = `<div class="ss-msg-ts">${esc(formatRelTime(m.ts))}</div>`;
          if (m.kind === "invite") {
            return `<div class="ss-msg-wrap ${side} card-msg">${renderChatInviteCardHTML(m, f)}${ts}</div>`;
          }
          if (m.kind === "media" && m.media) {
            return `<div class="ss-msg-wrap ${side} card-msg">${m.text ? `<div class="ss-msg-bub" style="margin-bottom:5px">${esc(m.text)}</div>` : ""}${renderMediaEmbedCardHTML(m.media, m.id)}${ts}</div>`;
          }
          return `<div class="ss-msg-wrap ${side}"><div class="ss-msg-bub">${esc(m.text || "")}</div>${ts}</div>`;
        }).join("");
      }

      function chatPastePreviewHTML() {
        if (!pendingChatEmbed) return "";
        const m = pendingChatEmbed;
        return `<div class="ss-chat-paste-bar">
          ${m.poster ? `<img class="ss-chat-paste-thumb" src="${esc(m.poster)}" referrerpolicy="no-referrer" alt="">` : ""}
          <div class="ss-chat-paste-info">
            <div class="ss-chat-paste-kicker">${m.streamUrl ? "Direct Stream Ready" : (m.type === "series" ? "Series Embed Ready" : "Movie Embed Ready")}</div>
            <div class="ss-chat-paste-title">${esc(m.title || m.imdb || m.id || "Title")}</div>
          </div>
          <button type="button" class="ss-chat-paste-x" data-a="clearembed" title="Remove embed">✕</button>
        </div>`;
      }

      function chatInboxHTML() {
        const accepted = settings.friends.filter((f) => f.status === "friend");
        if (!accepted.length) {
          return `<div class="ss-chat-empty">Add friends in the <b>Friends</b> tab to start chatting and sharing movies.</div>`;
        }
        const withMsgs = [];
        const withoutMsgs = [];
        for (const f of accepted) {
          const list = getThread(f.pub);
          if (list.length) withMsgs.push({ f, last: list[list.length - 1], unread: unreadChatFor(f.pub) });
          else withoutMsgs.push(f);
        }
        withMsgs.sort((a, b) => (b.last.ts || 0) - (a.last.ts || 0));
        let out = "";
        if (withMsgs.length) {
          out += `<div class="fr-grp-hd" style="margin-top:4px">Recent Conversations</div><div class="fr-list" style="gap:3px">` +
            withMsgs.map(({ f, last, unread }) => {
              const st = statusOf(f.pub);
              let prev = "";
              let prevCls = unread > 0 ? " unread" : "";
              if (last.kind === "invite") {
                const live = !last.expired && (Date.now() - (last.ts || 0) <= INVITE_TTL * 6);
                prev = live ? ("● Live Party Invite · " + (last.title || "Watch Room")) : ("Invite ended · " + (last.title || "Watch Room"));
                if (live) prevCls = " live";
              } else if (last.kind === "media" && last.media) {
                prev = (last.fromMe ? "You sent " : "Sent ") + (last.media.title || "a title");
              } else {
                prev = (last.fromMe ? "You: " : "") + (last.text || "");
              }
              return `<div class="fr-row fr-clean${openFriendMenuPub === f.pub ? " menu-open" : ""}" data-friend-pub="${esc(f.pub)}">
                <div class="fr-row-top">
                  <button type="button" class="fr-prof-hit" data-a="openchat" data-pub="${esc(f.pub)}">
                    <span class="fr-av" style="background:${colorFor(f.pub)}33;color:${colorFor(f.pub)}">${esc((f.name || f.username || "?")[0].toUpperCase())}<img src="${esc(pictureFor(f.avatar))}" alt="">${st.online ? `<span class="fr-st on"></span>` : ""}</span>
                    <span class="fr-info">
                      <div style="display:flex;align-items:baseline;justify-content:space-between;gap:6px"><span class="fr-nick">${esc(displayLabel(f))}</span><span class="ss-chat-row-time">${esc(formatRelTime(last.ts))}</span></div>
                      <div class="ss-chat-row-prev${prevCls}">${esc(prev)}</div>
                    </span>
                  </button>
                  ${unread > 0 ? `<span class="ss-chat-unread-dot"></span>` : ""}
                </div>
              </div>`;
            }).join("") + `</div>`;
        }
        if (withoutMsgs.length) {
          out += `<div class="fr-grp-hd" style="margin-top:${withMsgs.length ? "14px" : "4px"}">Start a Chat</div><div class="fr-list" style="gap:3px">` +
            withoutMsgs.map((f) => {
              const st = statusOf(f.pub);
              return `<div class="fr-row fr-clean${st.online ? "" : " is-offline"}${openFriendMenuPub === f.pub ? " menu-open" : ""}" data-friend-pub="${esc(f.pub)}">
                <div class="fr-row-top">
                  <button type="button" class="fr-prof-hit" data-a="openchat" data-pub="${esc(f.pub)}">
                    <span class="fr-av" style="background:${colorFor(f.pub)}33;color:${colorFor(f.pub)}">${esc((f.name || f.username || "?")[0].toUpperCase())}<img src="${esc(pictureFor(f.avatar))}" alt="">${st.online ? `<span class="fr-st on"></span>` : ""}</span>
                    <span class="fr-info">${displayLabelHTML(f)}<div class="fr-sub">${st.online ? "Active now · Tap to message" : "Offline · Tap to message"}</div></span>
                  </button>
                </div>
              </div>`;
            }).join("") + `</div>`;
        }
        return out;
      }

      function acceptChatInvite(pub, msgId, invStr) {
        const list = getThread(pub);
        const entry = list.find((m) => m && m.id === msgId);
        if (entry && entry.expired) return;
        const targetInvite = (entry && entry.invite) || invStr;
        if (!targetInvite) return;
        if (entry && entry.invId && incomingInvites.has(entry.invId)) {
          acceptInvite(entry.invId);
          return;
        }
        toast("Joining room…", true);
        useInvite(targetInvite);
      }

      function declineChatInvite(pub, msgId) {
        const list = getThread(pub);
        const entry = list.find((m) => m && m.id === msgId);
        if (entry) {
          entry.expired = true;
          entry.expiredReason = "Declined";
          saveChatStore();
          if (entry.invId && incomingInvites.has(entry.invId)) {
            declineInvite(entry.invId);
          }
          renderSoon();
        }
      }

      function listAcceptedFriendsForBridge() {
        return settings.friends
          .filter((f) => f.status === "friend")
          .map((f) => {
            const st = statusOf(f.pub);
            return {
              pub: f.pub,
              name: displayLabel(f),
              username: f.username || "",
              avatar: pictureFor(f.avatar),
              online: !!st.online
            };
          })
          .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
      }

      return {
        start,
        stop,
        myId: () => formatFriendId(myPub),
        myShortId: () => shortId(myPub),
        myUsername: () => normalizeUsername(settings.username),
        normalizeUsername,
        suggestedUsername,
        isEditingUsername: () => editingUsername || !normalizeUsername(settings.username),
        setUsername,
        startEditUsername,
        cancelEditUsername,
        publishProfile,
        pickAvatar,
        resetAvatar,
        openFriendMenu,
        toggleFriendMenu,
        closeFriendMenu,
        renderFriendCtxMenu,
        searchUsers,
        addFriendByPub,
        acceptFriend,
        declineFriend,
        removeFriend,
        inviteFriend,
        acceptInvite,
        declineInvite,
        unreadCount,
        unreadChatCount,
        unreadChatFor,
        getActiveChatPub: () => activeChatPub,
        openChatWith,
        closeChatThread,
        clearChatThread,
        hasChatMessages,
        sendChatMessage,
        setPendingChatEmbedFromText,
        clearPendingChatEmbed,
        chatInboxHTML,
        chatMessagesHTML,
        chatPastePreviewHTML,
        acceptChatInvite,
        declineChatInvite,
        playChatMediaById,
        dismissChatPopup,
        sendQuickReplyFromPopup,
        previewChatNotification: (pub, text, media) => {
          const f = settings.friends.find((x) => x.pub === pub && x.status === "friend");
          queueChatPopupNotification(pub, {
            msgId: "prev_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
            name: f ? f.name : "Friend",
            username: f ? f.username : "",
            avatar: f ? f.avatar : null,
            text: text || "",
            media: media || null
          });
        },
        expireOutgoingInvitesForRoom,
        listAcceptedFriendsForBridge,
        getFriendByPub: (pub) => settings.friends.find((f) => f.pub === pub && f.status === "friend") || null,
        statusOf,
        displayLabel,
        pictureFor,
        notifyWatchingChanged,
        broadcastPresence,
        renderPopups,
        friendsSectionHTML,
        requestCalendar
      };
    })();
    window.StremioSyncCalendarBridge = { request: (pub) => Friends.requestCalendar(pub) };
    window.StremioSyncInviteBridge = { open: () => { if (!S.open) toggle(); } };
    window.__imberioStremioSyncClosePanel = () => { if (S.open) toggle(); };
    window.StremioSyncChatBridge = {
      getFriends: () => Friends.listAcceptedFriendsForBridge(),
      sendMediaCard: (pub, media) => Friends.sendChatMessage(pub, "", media),
      openChat: (pub) => Friends.openChatWith(pub),
      previewNotification: (pub, text, media) => Friends.previewChatNotification(pub, text, media)
    };
    const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
    const COLORS = ["#7b5bf5", "#3ddc84", "#ff6b9a", "#4cc9f0", "#b388ff", "#2ec4b6", "#a3e635", "#f472b6"];
    const colorFor = (id) => {
      let h = 0;
      for (const c of String(id)) h = h * 31 + c.charCodeAt(0) | 0;
      return COLORS[Math.abs(h) % COLORS.length];
    };
    let hostEl = null, dock = null, lastDockDotState = { color: "", text: "Watch together" };
    let noDockSince = 0;
    const hasClass = (el, prefix) => !!el && !!el.classList && [...el.classList].some((c) => c.startsWith(prefix));
    const isDockEl = (el) => !!(el && el.dataset && el.dataset.stremiosyncDock === "1");
    const allDocks = () => Array.from(document.querySelectorAll('[data-stremiosync-dock="1"]'));
    const shown = (el) => {
      if (!el || !el.isConnected) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      let cur = el;
      while (cur && cur !== document.documentElement) {
        const cs = getComputedStyle(cur);
        if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) <= 0.01) return false;
        cur = cur.parentElement;
      }
      return true;
    };
    function findNavButtonsContainer(nav) {
      return [...nav.children].find((c) => hasClass(c, "buttons-container-")) || null;
    }
    function findNavBeforeAnchor(box) {
      return [...box.children].find((c) => !isDockEl(c) && (hasClass(c, "menu-button-container-") || hasClass(c, "label-container-"))) || null;
    }
    function findNavSample(box, beforeEl) {
      return [...box.children].find((c) => hasClass(c, "button-container-") && !isDockEl(c) && c !== beforeEl) || null;
    }
    function paintDockEl(el) {
      if (!el) return;
      el.classList.toggle("active", !!S.open && el.dataset.kind === "nav");
      const d = el.lastElementChild;
      if (d) {
        const color = lastDockDotState.color;
        d.style.display = color ? "block" : "none";
        d.style.background = color || "";
        d.style.boxShadow = color ? "0 0 6px " + color : "";
      }
      el.removeAttribute("title");
      el.setAttribute("aria-label", lastDockDotState.text === "Watch together" ? lastDockDotState.text : "Watch together: " + lastDockDotState.text);
    }
    const GROUP_ICON = "M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z";
    function makeDock(t) {
      const el = document.createElement("div");
      el.dataset.stremiosyncDock = "1";
      el.dataset.kind = t.kind;
      el.setAttribute("role", "button");
      el.tabIndex = -1;
      const iconEl = t.sample && t.sample.querySelector("svg");
      const iconCls = iconEl ? iconEl.getAttribute("class") || "" : "";
      if (t.sample) el.className = t.sample.className.split(/\s+/).filter((c) => c && !/^(disabled|active|selected|open)$/.test(c)).concat("stremiosync-dock").join(" ");
      else {
        el.className = "stremiosync-dock";
        el.style.cssText = "display:flex;align-items:center;justify-content:center;width:3rem;height:3rem;cursor:pointer;color:#fff;";
      }
      el.style.position = "relative";
      el.innerHTML = `<svg viewBox="0 0 24 24" class="${esc(iconCls)}"${iconCls ? "" : ' style="width:1.5rem;height:1.5rem"'}><path fill="currentColor" d="${GROUP_ICON}"/></svg><span style="position:absolute;top:22%;right:20%;width:7px;height:7px;border-radius:50%;pointer-events:none;display:none"></span>`;
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        dock = el;
        toggle();
      });
      paintDockEl(el);
      return el;
    }
    let paceEl = null;
    function makePaceEl() {
      const el = document.createElement("div");
      el.id = "stremiosync-gap";
      el.style.cssText = "display:none;align-self:center;flex:none;min-width:5.4em;padding:0 .35rem;text-align:right;font-size:1rem;font-weight:600;line-height:1;font-variant-numeric:tabular-nums;color:inherit;white-space:nowrap;pointer-events:auto;cursor:pointer;user-select:none;transition:color 600ms ease";
      bindGap(el);
      return el;
    }
    function isOnAuthScreen() {
      const h = String(location.hash || "").toLowerCase();
      if (h === "#/intro" || h.startsWith("#/intro/") || h.startsWith("#/intro?")) return true;
      for (const el of document.querySelectorAll('[class*="intro-container-"], [class*="login-form-"], [class*="credentials-container-"]')) {
        if (shown(el)) return true;
      }
      return false;
    }
    function removeAllDocks() {
      for (const el of allDocks()) el.remove();
      dock = null;
    }
    function syncDock() {
      if (isOnAuthScreen()) {
        removeAllDocks();
        if (paceEl && paceEl.isConnected) paceEl.remove();
        if (pill) pill.hidden = true;
        if (panel && !panel.hidden) {
          panel.hidden = true;
          S.open = false;
        }
        if (hostEl) hostEl.style.display = "none";
        return;
      }
      if (hostEl && hostEl.style.display === "none") hostEl.style.display = "";
      if (settings.dock === "floating") {
        removeAllDocks();
        if (paceEl && paceEl.isConnected) paceEl.remove();
        if (pill && pill.hidden) {
          pill.hidden = false;
          render();
        }
        return;
      }

      // 1. Keep a persistent Watch Party button mounted inside EVERY horizontal navbar
      //    so switching tabs never destroys, reloads, or hides the button.
      let activeNavDock = null;
      const navs = Array.from(document.querySelectorAll('[class*="horizontal-nav-bar-container-"]'));
      for (let i = navs.length - 1; i >= 0; i--) {
        const nav = navs[i];
        if (!hasClass(nav, "horizontal-nav-bar-container-")) continue;
        const box = findNavButtonsContainer(nav);
        if (!box) continue;
        const before = findNavBeforeAnchor(box);
        let existing = box.querySelector(':scope > [data-stremiosync-dock="1"]');
        if (!existing) {
          existing = makeDock({ box, kind: "nav", sample: findNavSample(box, before) });
          box.insertBefore(existing, before);
        } else if (before && existing.nextSibling !== before && !before.previousElementSibling?.isSameNode?.(existing)) {
          // Keep positioned right before profile menu only when misaligned (never detach unnecessarily)
          const children = Array.from(box.children);
          if (children.indexOf(existing) > children.indexOf(before)) {
            box.insertBefore(existing, before);
          }
        }
        if (!activeNavDock && shown(nav)) {
          activeNavDock = existing;
        }
      }

      // 2. Player control bar dock when inside Player
      let activePlayerDock = null;
      if (isPlayer()) {
        const pBoxes = Array.from(document.querySelectorAll('[class*="control-bar-buttons-menu-container-"]'));
        for (let i = pBoxes.length - 1; i >= 0; i--) {
          const box = pBoxes[i];
          if (!hasClass(box, "control-bar-buttons-menu-container-")) continue;
          let existing = box.querySelector(':scope > [data-stremiosync-dock="1"]');
          if (!existing) {
            const sample = [...box.children].find((c) => hasClass(c, "control-bar-button-") && !isDockEl(c));
            existing = makeDock({ box, kind: "player", sample });
            box.insertBefore(existing, box.firstChild);
          }
          if (!activePlayerDock) activePlayerDock = existing;
        }
      }

      const nextActive = activePlayerDock || activeNavDock;
      if (nextActive) {
        dock = nextActive;
        noDockSince = 0;
        if (pill && !pill.hidden) pill.hidden = true;
      } else {
        // Keep existing mounted docks intact during transient Ctrl+R / route renders;
        // only reveal floating fallback pill if truly no navbar/player exists for >600ms.
        const anyMounted = allDocks();
        if (anyMounted.length > 0) {
          dock = anyMounted[anyMounted.length - 1];
          if (pill && !pill.hidden) pill.hidden = true;
        } else {
          dock = null;
          if (!noDockSince) noDockSince = Date.now();
          if (Date.now() - noDockSince > 600 && pill && pill.hidden) {
            pill.hidden = false;
            render();
          }
        }
      }

      if (activePlayerDock && activePlayerDock.parentNode) {
        if (!paceEl) paceEl = makePaceEl();
        if (paceEl.parentNode !== activePlayerDock.parentNode || paceEl.nextSibling !== activePlayerDock) {
          activePlayerDock.parentNode.insertBefore(paceEl, activePlayerDock);
          paintPace();
        }
      } else if (paceEl && paceEl.isConnected) {
        paceEl.remove();
      }
    }
    const anchor = () => dock && dock.isConnected ? dock : pill;
    function buildUI() {
      const host = document.createElement("div");
      host.id = "stremiosync-root";
      hostEl = host;
      document.documentElement.appendChild(host);
      root = host.attachShadow({ mode: "open" });
      host.addEventListener("mousedown", (e) => e.stopPropagation());
      root.innerHTML = `<style>${CSS}</style><div class="pill" id="pill" hidden><span class="dot" id="pdot"></span><span id="plabel">Watch together</span><span class="pace" id="ppace" hidden>0.0s</span></div><div class="panel" id="panel" hidden></div><div id="frCtxMenu"></div><div class="toasts" id="toasts"></div><div class="fr-popups" id="frPopups"></div><div class="wait" id="wait" role="status" aria-live="polite" hidden></div><div class="cover" id="cover" hidden><div class="cover-card" role="status" aria-live="polite"><div class="cover-spin" aria-hidden="true"></div><div class="cover-title"></div><div class="cover-sub"></div><button class="btn ghost" data-a="showsources">Show sources</button></div></div>`;
      pill = root.getElementById("pill");
      panel = root.getElementById("panel");
      frCtxMenu = root.getElementById("frCtxMenu");
      panel.addEventListener("scroll", () => Friends.closeFriendMenu(), { passive: true });
      onGlobal(window, "keydown", (e) => {
        if (alive && e.key === "Escape" && Friends.closeFriendMenu()) {
          e.preventDefault();
          e.stopPropagation();
        }
      }, true);
      panel.addEventListener("animationend", (e) => {
        if (e.target === panel) panel.classList.remove("opening");
      });
      toasts = root.getElementById("toasts");
      frPopups = root.getElementById("frPopups");
      placePill();
      makeDraggable();
      uiBuilt = true;
      let lastMove = Date.now(), lastKeepAwake = 0;
      onGlobal(document, "mousemove", () => {
        if (!alive || (!isPlayer() && !S.open)) return;
        const now = Date.now();
        if (now - lastMove < 120) return;
        lastMove = now;
        syncIdle();
      }, true);
      const syncIdle = () => {
        if (!alive) return;
        let hide = false;
        const playerEl = isPlayer() ? document.querySelector('[class*="player-container"]') : null;
        const overlayHidden = Boolean(
          playerEl && (
            (typeof playerEl.className === "string" && (playerEl.className.includes("overlayHidden") || playerEl.className.includes("immersed"))) ||
            document.querySelector('[class*="player-container"][class*="overlayHidden"],[class*="player-container"][class*="immersed"]')
          )
        );
        if (!S.open && isPlayer()) {
          hide = playerEl ? overlayHidden : Date.now() - lastMove > 3e3;
        }
        pill.classList.toggle("dim", hide);
        pill.classList.toggle("gone", hide && settings.idleLook === "invisible");
        panel.classList.toggle("ohide", S.open && inPlayerDock() && overlayHidden);
        const pc = inPlayerDock() ? (playerEl && hasClass(playerEl, "player-container-") ? playerEl : [...document.querySelectorAll('[class*="player-container-"]')].find((e) => hasClass(e, "player-container-"))) : null;
        const home = pc || document.documentElement;
        if (hostEl.parentNode !== home) home.appendChild(hostEl);
        if (pc && S.open && Date.now() - lastKeepAwake > 1e3) {
          lastKeepAwake = Date.now();
          pc.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
        }
      };
      const scheduleSyncIdle = () => {
        if (syncIdleTimerRef) clearTimeout(syncIdleTimerRef);
        if (!alive) return;
        const fast = isPlayer() || S.open;
        syncIdleTimerRef = setTimeout(() => {
          syncIdleTimerRef = null;
          if (!alive) return;
          if (!document.hidden || fast) syncIdle();
          scheduleSyncIdle();
        }, fast ? 150 : 2500);
      };
      let dockMicroQueued = false;
      const queueImmediateDockSync = () => {
        if (!alive || dockMicroQueued) return;
        dockMicroQueued = true;
        Promise.resolve().then(() => {
          dockMicroQueued = false;
          if (alive) syncDock();
        });
      };
      const dockObserver = trackObserver(new MutationObserver((mutations) => {
        if (!alive) return;
        for (let i = 0; i < mutations.length; i++) {
          const added = mutations[i].addedNodes;
          for (let j = 0; j < added.length; j++) {
            const node = added[j];
            if (!(node instanceof Element) || isDockEl(node)) continue;
            const cls = typeof node.className === "string" ? node.className : "";
            if (
              cls.includes("route-container") ||
              cls.includes("horizontal-nav-bar-container-") ||
              cls.includes("buttons-container-") ||
              cls.includes("control-bar-buttons-menu-container-") ||
              cls.includes("intro-container-") ||
              node.querySelector?.('[class*="horizontal-nav-bar-container-"], [class*="control-bar-buttons-menu-container-"]')
            ) {
              queueImmediateDockSync();
              return;
            }
          }
        }
      }));
      dockObserver.observe(document.getElementById("app") || document.body || document.documentElement, { childList: true, subtree: true });
      syncDock();
      scheduleSyncIdle();
      onGlobal(window, "hashchange", () => {
        if (!alive) return;
        syncIdle();
        queueImmediateDockSync();
        scheduleSyncIdle();
      });
      const leftWindow = (e) => {
        if (alive && S.open && inPlayerDock() && !e.relatedTarget) e.stopImmediatePropagation();
      };
      ["mouseout", "mouseleave", "pointerout", "pointerleave"].forEach((t) => onGlobal(window, t, leftWindow, true));
      onGlobal(window, "resize", () => {
        if (!alive) return;
        placePill();
        placePanel();
      });
      onGlobal(document, "mousedown", (e) => {
        if (!alive || !S.open) return;
        const path = e.composedPath();
        if (path.includes(hostEl) || path.some((n) => isDockEl(n))) return;
        const onControls = path.some((el) => el.classList && [...el.classList].some((c) => /^(control-bar-|nav-bar-layer|horizontal-nav-bar-|menu-layer|side-drawer|buttons-container)/.test(c)));
        if (inPlayerDock() && !onControls) swallowNextClick();
        toggle();
      }, true);
      function swallowNextClick() {
        const until = Date.now() + 700;
        const eat = (ev) => {
          if (Date.now() > until) {
            off();
            return;
          }
          ev.stopPropagation();
          ev.preventDefault();
          if (ev.type === "click") setTimeout(off, 350);
        };
        const off = () => ["click", "dblclick"].forEach((t) => window.removeEventListener(t, eat, true));
        ["click", "dblclick"].forEach((t) => window.addEventListener(t, eat, true));
        setTimeout(off, 750);
      }
    }
    function placePill() {
      const p = settings.pill;
      const w = pill.offsetWidth || 150, h = 36;
      let x = p ? p.x : window.innerWidth - w - 24;
      let y = p ? p.y : 76;
      x = Math.max(8, Math.min(window.innerWidth - w - 8, x));
      y = Math.max(8, Math.min(window.innerHeight - h - 8, y));
      pill.style.left = x + "px";
      pill.style.top = y + "px";
    }
    const inPlayerDock = () => !!(dock && dock.isConnected && dock.dataset.kind === "player");
    function placePanel() {
      if (!S.open) return;
      const player = inPlayerDock();
      panel.classList.toggle("inplayer", player);
      if (player) {
        const r2 = dock.getBoundingClientRect(), pw2 = panel.offsetWidth || 340;
        const x2 = Math.min(window.innerWidth - pw2 - 16, Math.max(16, r2.left + r2.width / 2 - pw2 / 2));
        panel.style.left = x2 + "px";
        panel.style.right = panel.style.top = "auto";
        panel.style.bottom = "calc(7.5rem + var(--safe-area-inset-bottom, 0px))";
        return;
      }
      panel.style.right = "auto";
      const r = anchor().getBoundingClientRect();
      const pw = 340;
      let x = Math.min(window.innerWidth - pw - 10, Math.max(10, r.right - pw));
      const below = window.innerHeight - r.bottom;
      panel.style.left = x + "px";
      if (below > 300 || below > r.top) {
        panel.style.top = r.bottom + 8 + "px";
        panel.style.bottom = "auto";
      } else {
        panel.style.bottom = window.innerHeight - r.top + 8 + "px";
        panel.style.top = "auto";
      }
    }
    function makeDraggable() {
      let sx, sy, ox, oy, moved = false, down = false;
      pill.addEventListener("pointerdown", (e) => {
        down = true;
        moved = false;
        sx = e.clientX;
        sy = e.clientY;
        const r = pill.getBoundingClientRect();
        ox = r.left;
        oy = r.top;
        pill.setPointerCapture(e.pointerId);
      });
      pill.addEventListener("pointermove", (e) => {
        if (!down) return;
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (!moved && Math.hypot(dx, dy) < 5) return;
        moved = true;
        settings.pill = { x: ox + dx, y: oy + dy };
        placePill();
        placePanel();
      });
      pill.addEventListener("pointerup", () => {
        down = false;
        if (moved) save();
        else toggle();
      });
    }
    let panelAnim = 0;
    function toggle() {
      pill.classList.remove("dim", "gone");
      S.open = !S.open;
      const quick = inPlayerDock(), mine = ++panelAnim;
      panel.classList.remove("opening", "closing");
      if (S.open) {
        if (!inRoom() && !S.session && !S.prefsOpen) {
          settings.tab = "friends";
        }
        panel.hidden = false;
        void panel.offsetWidth;
        panel.classList.toggle("quick", quick);
        panel.classList.add("opening");
      } else if (quick && !panel.hidden) {
        panel.classList.add("closing");
        setTimeout(() => {
          if (mine === panelAnim && !S.open) {
            panel.hidden = true;
            panel.classList.remove("closing");
          }
        }, 100);
      } else panel.hidden = true;
      if (!S.open) {
        createModeMenuOpen = false;
        Friends.closeFriendMenu(true);
      }
      lastView = "";
      render();
      placePanel();
      note("panel", S.open ? "opened" : "closed", "(" + (dock && dock.isConnected ? "docked in " + dock.dataset.kind : "floating") + ", " + view() + ")");
    }
    function toast(msg, important) {
      if (!uiBuilt || !important && settings.toasts === false) return;
      const t = document.createElement("div");
      t.className = "toast";
      t.textContent = msg;
      toasts.appendChild(t);
      while (toasts.children.length > 3) toasts.firstElementChild.remove();
      setTimeout(() => t.remove(), 2800);
    }
    let copied = { text: null, until: 0 };
    let decoy = "";
    const decoyCode = () => decoy || (decoy = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[b % 31]).join("").replace(/(.{4})(?=.)/g, "$1-"));
    const copyLabel = (text, label) => copied.text === text && Date.now() < copied.until ? "Copied" : label;
    function copy(text) {
      const done = () => {
        copied = { text, until: Date.now() + 1500 };
        render();
        setTimeout(render, 1600);
      };
      if (!navigator.clipboard || !navigator.clipboard.writeText) fallbackCopy(text, done);
      else navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
    }
    function fallbackCopy(text, done) {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        done();
      } catch (e) {
      }
      ta.remove();
    }
    let renderQueued = false;
    function renderSoon() {
      if (!renderQueued) {
        renderQueued = true;
        requestAnimationFrame(() => {
          renderQueued = false;
          render();
        });
      }
    }
    const BUSY_AFTER = 600;
    function view() {
      if (S.prefsOpen) return "prefs";
      if (inRoom()) return "room";
      if (S.session && Date.now() - (S.sessionAt || 0) < BUSY_AFTER && lastView.startsWith("idle")) return lastView;
      if (S.session) return "busy";
      if (!isNameConfirmed()) return "welcome";
      return "idle:" + settings.tab + (settings.tab === "chat" ? ":" + Friends.getActiveChatPub() : "");
    }
    let swapT = 0;
    function swapIn(from) {
      const quick = inPlayerDock(), still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
      clearTimeout(swapT);
      panel.classList.remove("swap");
      void panel.offsetWidth;
      panel.classList.toggle("quick", quick);
      panel.classList.add("swap");
      const to = panel.offsetHeight;
      if (!quick && !still && from > 0 && Math.abs(to - from) > 2) {
        panel.style.transition = "none";
        panel.style.height = from + "px";
        void panel.offsetHeight;
        panel.style.transition = "height 150ms cubic-bezier(.2,0,0,1)";
        panel.style.height = to + "px";
      }
      swapT = setTimeout(() => {
        panel.style.height = "";
        panel.style.transition = "";
        panel.classList.remove("swap");
      }, 400);
    }
    function render() {
      if (!uiBuilt) return;
      if (isOnAuthScreen()) {
        syncDock();
        return;
      }
      for (const el of allDocks()) {
        el.classList.toggle("active", !!S.open && el.dataset.kind === "nav");
      }
      syncSpeedButton();
      const dot = root.getElementById("pdot"), label = root.getElementById("plabel");
      let cls = "dot", text = "Watch together";
      if (inRoom() && S.conn === "connected") {
        cls += " ok";
        const n = S.room.members.length, w = S.room.members.filter((m) => m.inPlayer && m.same).length;
        text = n + " in the room" + (w ? ", " + w + " watching" : "");
      } else if (S.session) {
        cls += " wait";
        text = S.conn === "reconnecting" ? "Reconnecting…" : "Connecting…";
      } else if (S.conn === "error") {
        cls += " bad";
      } else if (Friends.unreadCount() > 0) {
        cls += " wait";
        text = Friends.unreadCount() + " new invite/request";
      }
      dot.className = cls;
      label.textContent = text;
      const color = { ok: "var(--action-color, rgba(34,179,101,1))", wait: "var(--warning-color, rgba(255,165,0,1))", bad: "var(--danger-color, rgba(220,38,38,1))" }[cls.split(" ")[1]] || "";
      lastDockDotState = { color, text };
      for (const el of allDocks()) {
        paintDockEl(el);
      }
      paintPace();
      placePill();
      if (!S.open) return;
      const v = view();
      if (v !== lastView) {
        const swap = lastView !== "" && !panel.hidden, from = panel.offsetHeight;
        lastView = v;
        buildView(v);
        updateDynamic(v);
        placePanel();
        if (swap) swapIn(from);
      }
      updateDynamic(v);
      placePanel();
      if (chatAutoFocusPending) {
        const inp = root.getElementById("chatInput");
        if (inp) {
          chatAutoFocusPending = false;
          const focusChatInput = () => {
            if (!inp.isConnected) return;
            try { inp.focus({ preventScroll: true }); } catch { inp.focus(); }
            const len = inp.value.length;
            try { inp.setSelectionRange(len, len); } catch {}
          };
          focusChatInput();
          requestAnimationFrame(focusChatInput);
        }
      }
    }
    const PREFS = [
      {
        key: "pauseWhen",
        type: "select",
        label: "Room: Pause when someone drops out",
        def: "anyone",
        options: [{ label: "Anyone", value: "anyone" }, { label: "Only the host", value: "host" }, { label: "Off", value: "off" }],
        description: "The host's choice applies to everyone in the room; yours, to rooms you host. Pause everyone when someone who was watching leaves the video, closes Stremio, crashes or loses their connection. People who haven't started watching yet don't count."
      },
      {
        key: "waitFor",
        type: "select",
        label: "Room: Wait for clients to load",
        def: "off",
        options: [{ label: "Everyone", value: "everyone" }, { label: "Only the host", value: "host" }, { label: "Off", value: "off" }],
        description: "The host's choice applies to everyone in the room; yours, to rooms you host. When the room starts a title, jumps, or plays from a pause, it waits paused until those players have loaded that point, then starts them together. Everyone: every player, and anyone opening the title while it plays; whoever is still loading after 30 s is left to catch up. Only the host: just the host's player. Off: only a moment, for whoever pressed. Players that load later start where the room is."
      },
      {
        key: "rememberHost",
        type: "toggle",
        label: "Room: Remember the host",
        def: false,
        description: "The host's choice applies to everyone in the room; yours, to rooms you host. When the host leaves or disconnects, nobody else becomes host. Where nobody else can control playback (rooms without a server, and rooms where only the host controls it), the room pauses until the host is back, and after 5 minutes it stops its video. The host gets the room back by joining again with the invite. WARNING: in rooms without a server, this is only secure if it was on before anyone else joined, and stayed on. Otherwise, while the host is away, someone who was in the room earlier can show people joining for the first time a room they run instead."
      },
      {
        key: "maxDiff",
        type: "select",
        label: "Room: Max time difference",
        def: "0",
        options: [{ label: "Off", value: "0" }, { label: "2 seconds", value: "2" }, { label: "5 seconds", value: "5" }, { label: "10 seconds", value: "10" }, { label: "30 seconds", value: "30" }],
        description: "The host's choice applies to everyone in the room; yours, to rooms you host. When someone falls further behind than this, everyone else pauses where they are while that person catches up (playing a little faster), then all continue together. Small gaps are caught up without pausing. Start now or play goes on without them until they're back within it."
      },
      {
        key: "catchupAt",
        type: "select",
        label: "Room: Catch up when behind by more than",
        def: "0.75",
        options: [{ label: "0.5 seconds", value: "0.5" }, { label: "0.75 seconds", value: "0.75" }, { label: "1 second", value: "1" }, { label: "2 seconds", value: "2" }, { label: "3 seconds", value: "3" }, { label: "5 seconds", value: "5" }],
        description: "The host's choice applies to everyone in the room; yours, to rooms you host. Up to this far behind the room, players play normally; further behind (for more than a moment), a player plays a little faster until it's back in step, and your gap turns from white to colour while it does. After you click your gap to jump to the room, your player also closes smaller gaps this way."
      },
      {
        key: "aheadAt",
        type: "select",
        label: "Room: Slow down when ahead by more than",
        def: "0.25",
        options: [{ label: "0.1 seconds", value: "0.1" }, { label: "0.25 seconds", value: "0.25" }, { label: "0.5 seconds", value: "0.5" }, { label: "1 second", value: "1" }, { label: "2 seconds", value: "2" }],
        description: "The host's choice applies to everyone in the room; yours, to rooms you host. Up to this far ahead of the room, players play normally; further ahead (for more than a moment), a player plays a little slower until it's back in step, and your gap turns from white to colour while it does."
      },
      {
        key: "server",
        type: "input",
        label: "Server",
        def: "",
        description: "Just for you. Where new rooms go. Leave empty to meet through public Nostr relays: end-to-end encrypted, nothing to set up. Or enter your own StremioSync server (e.g. watch.example.org) or your own Nostr relays (e.g. wss://relay.example.com, several separated by commas); the plugin checks which it is. Invites always open their room wherever it is. (Normally this page shows a Servers list here instead, with a password for each server.)"
      },
      {
        key: "autoFollow",
        type: "toggle",
        label: "Open what the host plays",
        def: true,
        description: "Just for you. When you join a room, and when the host starts a title or the next episode, open it here too."
      },
      {
        key: "autoSource",
        type: "toggle",
        label: "Play the room's file automatically",
        def: true,
        description: "Just for you. On the title you open from the room, play the first of your own sources that has the room's file. Turn off to pick yourself: sources with the room's file are marked."
      },
      {
        key: "leaveOnClose",
        type: "toggle",
        label: "Leave the room when Stremio closes",
        def: true,
        description: "Just for you. Turn off to rejoin your last room when Stremio starts again (within 6 hours)."
      },
      {
        key: "jumpBehind",
        type: "select",
        label: "Jump ahead when behind by more than",
        def: "0",
        options: [{ label: "Off (always catch up)", value: "0" }, { label: "10 seconds", value: "10" }, { label: "15 seconds", value: "15" }, { label: "30 seconds", value: "30" }, { label: "60 seconds", value: "60" }],
        description: "Just for you. When your player falls behind the room (a stall, slow loading), it catches up by playing a little faster. With a limit, it jumps to the room's position instead when you're further behind than that: quicker, but it has to load there. The room moving (a skip, a new title, a pause) always moves you with it."
      },
      {
        key: "showGap",
        type: "select",
        label: "Show your gap to the room",
        def: "always",
        options: [{ label: "Always", value: "always" }, { label: "While catching up", value: "catchup" }, { label: "Never", value: "never" }],
        description: "Just for you. In the player, a number left of the Watch together button shows how far your player is from the room, measured (e.g. +0.2s behind, −0.1s ahead), in white; while it catches up (see Room: Catch up when behind by more than), shading from white through yellow and orange to red the further off you are."
      },
      {
        key: "toasts",
        type: "toggle",
        label: "Notifications",
        def: true,
        description: "Just for you. Pop-ups when others play, pause or seek. Errors always show."
      },
      {
        key: "shareWatching",
        type: "toggle",
        label: "Share what I'm watching",
        def: true,
        description: "Just for you. Let your friends see the movie or series episode you're currently watching in the Friends list."
      },
      {
        key: "shareCalendar",
        type: "toggle",
        label: "Share my TVTime Calendar",
        def: true,
        description: "Accepted friends can view your shows, upcoming episodes, and watch stats through end-to-end encrypted requests. No account tokens are shared."
      },
      {
        key: "hideCode",
        type: "toggle",
        label: "Hide the room code",
        def: false,
        description: "Just for you. For streaming or recording: the room code is masked, and room codes and invites typed or pasted into Join show as dots. Copy invite still works."
      },
      {
        key: "inviteLine",
        type: "toggle",
        label: "Fun line in invites",
        def: true,
        description: 'Just for you. Copy invite adds a random line after the link, like "Hope you brought popcorn." Turn off for just the text and the link.'
      },
      {
        key: "dock",
        type: "select",
        label: "Watch together button",
        def: "bars",
        options: [{ label: "In Stremio's bars", value: "bars" }, { label: "Floating (drag to move)", value: "floating" }],
        description: "Just for you."
      },
      {
        key: "idleLook",
        type: "select",
        label: "Floating button while Stremio hides its controls",
        def: "transparent",
        options: [{ label: "Fade out", value: "transparent" }, { label: "Hide", value: "invisible" }],
        description: "Just for you."
      },
      {
        key: "logLevel",
        type: "select",
        label: "Console log",
        def: "warn",
        options: [{ label: "Problems only", value: "warn" }, { label: "What it does", value: "info" }, { label: "Everything (for troubleshooting)", value: "debug" }],
        description: "Just for you. How much StremioSync writes to the developer tools console. Errors always show. Never includes room codes, invites or passwords."
      },
      // advanced: details most people never need
      {
        key: "roomSize",
        type: "select",
        label: "Advanced room: Room size",
        def: "max",
        options: [{ label: "Largest allowed", value: "max" }, { label: "2 people", value: "2" }, { label: "4 people", value: "4" }, { label: "6 people", value: "6" }, { label: "8 people", value: "8" }, { label: "12 people", value: "12" }, { label: "16 people", value: "16" }],
        description: "The host's choice applies to everyone in the room; yours, to rooms you host. The most people the room lets in. Rooms without a server take up to 24; on a server, never more than that server allows, whatever is chosen here. Making it smaller never removes anyone already in the room."
      },
      {
        key: "floodGuard",
        type: "toggle",
        label: "Advanced room: Limits against floods",
        def: true,
        description: "The host's choice applies to everyone in the room; yours, to rooms you host. Slows down someone trying to flood the room. Without a server: up to 10 people join at once, then 6 a minute, and anyone sending more than 20 messages a second has the rest ignored. On a server: at most 8 people from one network (an IPv6 /64 counts as one). A server that sets its own limit always applies it, whatever is chosen here."
      }
    ];
    const seAPI = typeof StremioEnhancedAPI !== "undefined" && StremioEnhancedAPI && typeof StremioEnhancedAPI.registerSettings === "function" ? StremioEnhancedAPI : null;
    let prefsInPanel = !seAPI;
    function prefValue(p, v) {
      if (v === void 0 || v === null) return void 0;
      if (p.type === "toggle") return v === true || v === "true";
      if (p.type === "input") return String(v).trim();
      return p.options.some((o) => o.value === v) ? v : void 0;
    }
    function applyPrefs(values) {
      let changed = false;
      const ruleBefore = roomRules();
      for (const p of PREFS) {
        const v = prefValue(p, values[p.key]);
        if (v !== void 0 && settings[p.key] !== v) {
          settings[p.key] = v;
          changed = true;
        }
      }
      if (!changed) return;
      applyLogLevel();
      if (settings.server) addServer(settings.server);
      save();
      redrawServers();
      syncWatchPollTimer();
      void pollPlayerWatchState();
      if (typeof Friends === "object" && Friends && typeof Friends.broadcastPresence === "function") {
        Friends.broadcastPresence(true);
      }
      if (roomRules() !== ruleBefore) applyRoomRule();
      if (uiBuilt) {
        syncDock();
        lastView = "";
        render();
      }
    }
    const myMaxDiff = () => {
      const n = Number(settings.maxDiff);
      return isFinite(n) && n > 0 ? n : 0;
    };
    const myCatchupAt = () => {
      const n = Number(settings.catchupAt);
      return isFinite(n) && n > 0 ? n : 0.75;
    };
    const myAheadAt = () => {
      const n = Number(settings.aheadAt);
      return isFinite(n) && n > 0 ? n : 0.25;
    };
    const myWait = () => /^(everyone|host|off)$/.test(settings.waitFor) ? settings.waitFor : "off";
    const mySize = () => {
      const n = Number(settings.roomSize);
      return Number.isInteger(n) && n >= 2 ? n : 1e4;
    };
    const newRoomRules = () => ({ pauseWhen: settings.pauseWhen, wait: myWait(), maxDiff: myMaxDiff(), catchupAt: myCatchupAt(), aheadAt: myAheadAt(), rememberHost: !!settings.rememberHost, size: mySize(), guard: settings.floodGuard !== false });
    const roomRules = () => JSON.stringify(newRoomRules());
    function applyRoomRule() {
      if (!isHost() || !inRoom() || !S.room) return;
      for (const [k, v] of Object.entries(newRoomRules())) if (S.room[k] !== v) send({ t: k, [k]: v });
    }
    async function initPrefs() {
      if (!seAPI) return;
      try {
        await seAPI.registerSettings(PREFS.map((p) => {
          const o = { key: p.key, type: p.type, label: p.label, defaultValue: p.def };
          if (p.description) o.description = p.description;
          if (p.options) o.options = p.options;
          return o;
        }));
      } catch (e) {
        if (!/already/i.test(String(e && e.message || e))) {
          log.warn("Stremio Enhanced's settings page is unavailable, settings are in the menu instead:", e);
          prefsInPanel = true;
          lastView = "";
          render();
          return;
        }
      }
      try {
        const values = {};
        for (const p of PREFS) {
          const v = await seAPI.getSetting(p.key);
          if (v === null || v === void 0 || p.key in movedPrefs && v === movedPrefs[p.key]) await seAPI.saveSetting(p.key, settings[p.key]);
          else values[p.key] = v;
        }
        applyPrefs(values);
        if (typeof seAPI.onSettingsSaved === "function") {
          const unsub = seAPI.onSettingsSaved((all) => { if (alive) applyPrefs(all || {}); });
          if (typeof unsub === "function") settingsSavedUnsub = unsub;
        }
      } catch (e) {
        log.warn("couldn't read the plugin settings:", e);
      }
    }
    function serversHTML() {
      const rows = [{ addr: "", title: "Public Nostr relays", sub: "End-to-end encrypted, nothing to set up" }].concat(settings.servers.map((x) => ({ addr: x.addr })));
      return `<div class="ssv-note">Pick where new rooms go. Invites open their room wherever it is. A server that needs a password asks for it here, once. It's kept for that server and never sent: the plugin proves it.</div>` + rows.map((r) => {
        const on = (settings.server || "") === r.addr;
        let sub = esc(r.sub || ""), bad = false, pass = "", why = "", checking = false;
        if (r.addr) {
          const t = knownTarget(r.addr);
          if (!t) {
            sub = "Checking…";
            why = "Still checking this server";
            resolveTarget(r.addr).then(() => redrawServers(), () => redrawServers());
          } else if (t.err) {
            sub = esc(t.err);
            bad = true;
            why = "Can't be used: see below its name";
          } else if (t.nostr) sub = "Your Nostr relays, end-to-end encrypted";
          else {
            const kind = `<span class="ssv-kind">StremioSync server</span>`;
            let st = serverTests.get(t.url);
            if (!st || st.at && Date.now() - st.at > 6e4) {
              retestServer(t.url, true);
              st = serverTests.get(t.url);
            }
            const field = (ph) => `<div class="ssv-pass"><input type="password" data-ssv-pass="${esc(t.url)}" data-label="${esc(t.label)}" autocomplete="new-password" spellcheck="false" placeholder="${ph}" aria-label="Password for ${esc(t.label)}"><button type="button" class="ssv-eye" data-ssv="eye" aria-pressed="false" aria-label="Show password" title="Show password">${EYE}</button></div>`;
            const forget = `<div class="ssv-pass"><button class="ssv-btn" data-ssv="forget" data-url="${esc(t.url)}">Forget the password</button></div>`;
            why = {
              open: "",
              ok: "",
              checking: "Still checking this server",
              needs: "Enter its password first",
              wrong: "Enter the right password first",
              busy: "Enter its password again in a minute"
            }[st.state] ?? "Can't be used: see below its name";
            ({
              checking: () => {
                sub = kind + "Checking…";
              },
              open: () => {
                sub = kind + "No password needed";
              },
              ok: () => {
                sub = kind + "Password saved";
                pass = forget;
              },
              needs: () => {
                sub = kind + "Needs a password";
                pass = field("Password");
              },
              wrong: () => {
                sub = kind + "That password didn't work";
                bad = true;
                pass = field("Password");
              },
              busy: () => {
                sub = kind + "Too many wrong passwords were tried on this server: try again in a minute";
                bad = true;
                pass = field("Password");
              },
              version: () => {
                sub = kind + "Runs a different StremioSync release: update the plugin or the server";
                bad = true;
              },
              unsound: () => {
                sub = kind + "Doesn't log in safely: not trusted";
                bad = true;
              },
              unreachable: () => {
                sub = "Can't reach it over wss://: check the address and its HTTPS certificate";
                bad = true;
              }
            }[st.state === "checking" && st.was ? st.was : st.state] || (() => {
            }))();
            checking = st.state === "checking";
            const tagged = sub.startsWith(kind);
            sub = (tagged ? kind : "") + `<span class="ssv-st">${tagged ? sub.slice(kind.length) : sub}</span>`;
          }
        }
        const locked = !!why && !on;
        return `<div class="ssv-row${on ? " on" : ""}${locked ? " locked" : ""}${checking ? " checking" : ""}"><div class="ssv-top"><button class="ssv-pick" data-ssv="use" data-addr="${esc(r.addr)}" role="radio" aria-checked="${on}"${locked ? ` aria-disabled="true"` : ""} title="${locked ? esc(why) : "Use for new rooms"}"></button><div class="ssv-name" data-ssv="use" data-addr="${esc(r.addr)}"${locked ? ` title="${esc(why)}"` : ""}><div class="ssv-addr">${esc(r.title || r.addr)}</div><div class="ssv-sub${bad ? " err" : ""}">${sub}</div></div>` + (r.addr ? `<button class="ssv-btn" data-ssv="remove" data-addr="${esc(r.addr)}">Remove</button>` : "") + `</div>${pass}</div>`;
      }).join("") + `<div class="ssv-add"><input data-ssv-new placeholder="Add a server, or wss:// relays" spellcheck="false" autocomplete="off"><button class="ssv-btn" data-ssv="add">Add</button></div>`;
    }
    const serverBoxes = /* @__PURE__ */ new Set();
    function mountServers(box) {
      box.classList.add("ssv");
      box.innerHTML = serversHTML();
      serverBoxes.add(box);
      box.addEventListener("click", (e) => {
        const b = e.target.closest("[data-ssv]");
        if (!b || !box.contains(b)) return;
        e.preventDefault();
        e.stopPropagation();
        const act = b.dataset.ssv;
        if (act === "eye") {
          const f = b.parentElement.querySelector("input"), show = f.type === "password";
          f.type = show ? "text" : "password";
          b.setAttribute("aria-pressed", String(show));
          b.title = show ? "Hide password" : "Show password";
          b.setAttribute("aria-label", b.title);
          b.innerHTML = show ? EYE_OFF : EYE;
          f.focus();
          return;
        }
        if (act === "use") {
          const row = b.closest(".ssv-row");
          if (row && row.classList.contains("locked")) {
            const f = row.querySelector("[data-ssv-pass]");
            if (f) f.focus();
            row.classList.remove("nudge");
            void row.offsetWidth;
            row.classList.add("nudge");
            return;
          }
          useServer(b.dataset.addr);
        } else if (act === "remove") {
          removeServer(b.dataset.addr);
          redrawServers();
        } else if (act === "forget") forgetPassword(b.dataset.url).then(() => note("a saved server password was forgotten"));
        else if (act === "add") addTyped(box);
      });
      box.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        if (e.target.matches("[data-ssv-new]")) {
          e.preventDefault();
          addTyped(box);
        } else if (e.target.matches("[data-ssv-pass]")) {
          e.preventDefault();
          savePass(e.target);
        }
      });
      box.addEventListener("mousedown", (e) => {
        if (e.target.closest(".ssv-eye")) e.preventDefault();
      });
      box.addEventListener("focusout", (e) => {
        if (!e.target.matches("[data-ssv-pass]")) return;
        if (e.relatedTarget && e.relatedTarget.parentElement === e.target.parentElement) return;
        savePass(e.target);
      });
      ["keydown", "keyup", "keypress"].forEach((ev) => box.addEventListener(ev, (e) => {
        if (e.target && e.target.tagName === "INPUT") e.stopPropagation();
      }));
    }
    function savePass(input) {
      const pw = input.value;
      input.value = "";
      if (!pw) return;
      setPassword(input.dataset.ssvPass, pw).then((r) => note("password for", input.dataset.label + ":", r.state), (e) => {
        log.warn("couldn't check the password:", e);
        retestServer(input.dataset.ssvPass);
      });
    }
    function addTyped(box) {
      const el = box.querySelector("[data-ssv-new]"), v = el ? el.value.trim() : "";
      if (!v) return;
      el.value = "";
      addServer(v);
      redrawServers();
    }
    function redrawServers() {
      for (const box of [...serverBoxes]) {
        if (!box.isConnected) {
          serverBoxes.delete(box);
          continue;
        }
        const ae = box.getRootNode().activeElement;
        if (ae && box.contains(ae) && ae.tagName === "INPUT" && ae.value) {
          setTimeout(redrawServers, 1e3);
          continue;
        }
        box.innerHTML = serversHTML();
      }
    }
    // ---- Custom profile photo: replace Stremio's own avatar everywhere + upload control in Manage Profiles ----
    const AVATAR_EXTRA_SPOTS = '[class*="account-row"] img, [class*="profile-card"] img, [class*="avatar-container-"] img';
    const CUSTOM_AVATAR_STYLE_ID = "stremiosync-custom-avatar-css";
    function validCustomAvatar() {
      return typeof settings.customAvatar === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{16,36000}$/.test(settings.customAvatar) ? settings.customAvatar : "";
    }
    function syncCustomAvatarStyle(custom) {
      let st = document.getElementById(CUSTOM_AVATAR_STYLE_ID);
      if (!custom) {
        if (st) st.remove();
        return;
      }
      const css = [
        '[class*="horizontal-nav-bar-container-"] [class*="menu-button-container-"] img:not([src*="anonymous"])',
        '[class*="horizontal-nav-bar-container-"] [class*="menu-toggle-"] img:not([src*="anonymous"])',
        '[class*="trigger-avatar-"] img:not([src*="anonymous"])',
        '[class*="user-info-container-"] [class*="avatar-container-"] img:not([src*="anonymous"])',
        '[class*="user-info-container-"] [class*="avatar-"] img:not([src*="anonymous"])',
        '[class*="profile-header-"] [class*="profile-avatar-"] img:not([src*="anonymous"])',
        '[class*="profile-row-selected-"] img:not([src*="anonymous"])',
        '[class*="account-row"] [class*="avatar-"] img:not([src*="anonymous"])',
        '.enhanced-profile-card.selected .enhanced-profile-avatar img:not([src*="anonymous"])'
      ].join(",\n") + ` {\n  content: url("${custom}") !important;\n  object-fit: cover !important;\n}`;
      if (!st) {
        st = document.createElement("style");
        st.id = CUSTOM_AVATAR_STYLE_ID;
        (document.head || document.documentElement).appendChild(st);
      }
      if (st.textContent !== css) st.textContent = css;
    }
    function inAvatarPicker(img) {
      if (!img || img.closest('[class*="horizontal-nav-bar"], .enhanced-profiles-grid')) return false;
      if (!location.hash.startsWith("#/settings") && !document.getElementById("ss-custom-avatar-bar")) return false;
      let el = img.parentElement;
      for (let i = 0; i < 3 && el; i++, el = el.parentElement) {
        let n = 0;
        for (const c of el.children) if (c.querySelector && (c.querySelector("img") || c.tagName === "IMG")) n++;
        if (n >= 5) return true;
      }
      return false;
    }
    function applyCustomAvatarToStremioUI() {
      const custom = validCustomAvatar();
      syncCustomAvatarStyle(custom);
      if (!custom) {
        for (const img of document.querySelectorAll("img[data-ss-orig-src]")) {
          img.src = img.dataset.ssOrigSrc;
          delete img.dataset.ssOrigSrc;
        }
        return;
      }
      const main = new Set(document.querySelectorAll(CURRENT_AVATAR_SPOTS));
      const profileCards = document.querySelectorAll('[class*="profile-card"]');
      const hasMultiProfileCards = profileCards.length > 1 && Number.isInteger(settings.avatar);
      const ownAvatarNeedle = hasMultiProfileCards ? `/images/avatars/avatar-${settings.avatar}.png` : "";
      for (const img of document.querySelectorAll(CURRENT_AVATAR_SPOTS + "," + AVATAR_EXTRA_SPOTS)) {
        if (img.closest("#ss-custom-avatar-bar") || img.closest("#stremiosync-root")) continue;
        if (!main.has(img) && inAvatarPicker(img)) continue;
        const cur = img.getAttribute("src") || "";
        if (cur === custom) continue;
        if (!/\/images\/avatars\/avatar-\d|default_avatar|anonymous/.test(cur)) continue;
        if (/anonymous/.test(cur)) continue;
        if (hasMultiProfileCards && !main.has(img) && img.closest('[class*="profile-card"]') && !cur.includes(ownAvatarNeedle)) continue;
        img.dataset.ssOrigSrc = cur;
        img.src = custom;
        img.style.objectFit = "cover";
      }
    }
    function enhanceManageProfilesPage() {
      let label = null;
      for (const el of document.querySelectorAll("div,span,h3,h4,label,p")) {
        if (el.children.length === 0 && (el.textContent || "").trim() === "Select profile avatar") { label = el; break; }
      }
      const old = document.getElementById("ss-custom-avatar-bar");
      if (!label) { if (old && !document.body.contains(old)) old.remove(); return; }
      if (old && old.previousElementSibling === label && old.dataset.has === (validCustomAvatar() ? "1" : "0")) return;
      if (old) old.remove();
      const has = !!validCustomAvatar();
      const bar = document.createElement("div");
      bar.id = "ss-custom-avatar-bar";
      bar.dataset.has = has ? "1" : "0";
      bar.style.cssText = "display:flex;align-items:center;gap:12px;margin:10px 0 14px;padding:10px 12px;border-radius:12px;background:rgba(123,91,245,.12);border:1px solid rgba(167,139,250,.35);";
      const btn = "border:0;cursor:pointer;border-radius:999px;padding:7px 16px;font-size:13px;font-weight:700;color:#fff;font-family:inherit;";
      bar.innerHTML = (has ? `<img src="${validCustomAvatar()}" alt="" style="width:38px;height:38px;border-radius:50%;object-fit:cover;box-shadow:0 0 0 2px rgba(167,139,250,.6)">` : "") +
        `<div style="flex:1;min-width:0"><div style="font-size:13.5px;font-weight:700;color:#fff">Custom photo</div><div style="font-size:11.5px;color:rgba(255,255,255,.6)">Shown across iMBerio and to your friends</div></div>` +
        `<button data-ss-av="pick" style="${btn}background:#7b5bf5">Upload photo</button>` +
        (has ? `<button data-ss-av="reset" style="${btn}background:rgba(255,255,255,.12)">Reset</button>` : "");
      bar.addEventListener("click", (e) => {
        const b = e.target.closest("button[data-ss-av]");
        if (!b) return;
        e.stopPropagation();
        if (b.dataset.ssAv === "pick") Friends.pickAvatar();
        else Friends.resetAvatar();
      });
      label.after(bar);
    }
    function refreshAvatarUI() {
      applyCustomAvatarToStremioUI();
      enhanceManageProfilesPage();
    }
    onGlobal(document, "click", (e) => {
      if (!alive) return;
      const img = e.target && e.target.closest ? e.target.closest('img[src*="/images/avatars/avatar-"]') : null;
      if (!img || !validCustomAvatar() || !inAvatarPicker(img)) return;
      settings.customAvatar = "";
      save();
      Friends.publishProfile();
      Friends.broadcastPresence(true);
      setTimeout(() => { if (alive) refreshAvatarUI(); }, 50);
    }, true);
    function enhanceSettingsPage() {
      const field = document.querySelector('input.plugin-setting-input[data-key="server"]');
      if (!field || field.dataset.ssv) return;
      const page2 = field.closest('[id$="-settings-modal"]');
      if (!page2 || !page2.querySelector('[data-key="autoSource"]')) return;
      const row = field.closest(".enhanced-option");
      if (!row) return;
      field.dataset.ssv = "1";
      if (!document.getElementById("stremiosync-servers-css")) {
        const st = document.createElement("style");
        st.id = "stremiosync-servers-css";
        st.textContent = SERVERS_CSS;
        document.head.appendChild(st);
      }
      field.value = settings.server || "";
      const wrap = document.createElement("div");
      wrap.className = "enhanced-option";
      wrap.style.cssText = "display:block;margin-bottom:20px";
      wrap.innerHTML = `<div class="enhanced-option-label" style="font-size:1.1em;line-height:1.4;margin-bottom:8px">Servers</div>`;
      const box = document.createElement("div");
      wrap.appendChild(box);
      mountServers(box);
      row.after(wrap);
      row.style.display = "none";
    }
    const header = (title) => `<div class="hd"><h3>${title}</h3>` + (prefsInPanel && !S.prefsOpen ? `<button class="x" data-a="prefs" title="Settings">⚙</button>` : "") + `</div>`;
    function whereText() {
      const raw = (settings.server || "").trim();
      if (!raw) return "Rooms go through public Nostr relays, end-to-end encrypted.";
      const r = knownTarget(raw);
      if (!r) {
        resolveTarget(raw).then(renderSoon, renderSoon);
        return "Checking " + esc(raw) + "…";
      }
      if (r.err) return `<span class="err">${esc(r.err)}</span>`;
      if (r.nostr) return `Rooms go through ${r.relays.length === 1 ? "the Nostr relay" : "your Nostr relays"} <b>${esc(r.relays.map((u) => new URL(u).host).join(", "))}</b>, end-to-end encrypted.`;
      return `Rooms are on <b>${esc(r.label)}</b>.`;
    }
    function whereNote() {
      const how = seAPI && !prefsInPanel ? "Change it under Settings → Plugins → StremioSync." : "Change it in ⚙ Settings.";
      return `<div class="note where" title="${how}">${whereText()}</div>`;
    }
    function buildView(v) {
      if (v === "prefs") {
        panel.innerHTML = header("Settings") + PREFS.map((p) => {
          const text = `<div class="pl"><div>${esc(p.label)}</div>${p.description ? `<div class="note" style="margin-top:3px">${esc(p.description)}</div>` : ""}</div>`;
          if (p.type === "toggle") return `<div class="pref row-pref">${text}<button class="tg${settings[p.key] ? " on" : ""}" data-pref="${p.key}"></button></div>`;
          if (p.type === "select") return `<div class="pref">${text}<select data-pref="${p.key}">${p.options.map((o) => `<option value="${esc(o.value)}"${settings[p.key] === o.value ? " selected" : ""}>${esc(o.label)}</option>`).join("")}</select></div>`;
          if (p.key === "server") return `<div class="pref"><div class="pl"><div>Servers</div></div><div data-ssv-box></div></div>`;
          return `<div class="pref">${text}<input data-pref="${p.key}" value="${esc(settings[p.key])}" placeholder="Empty: public Nostr relays" spellcheck="false"></div><div class="note where">${whereText()}</div>`;
        }).join("") + `<button class="btn ghost" data-a="prefsdone">Done</button>`;
        panel.querySelectorAll("select[data-pref],input[data-pref]").forEach((el) => el.addEventListener("change", () => applyPrefs({ [el.dataset.pref]: el.value })));
        panel.querySelectorAll("[data-ssv-box]").forEach(mountServers);
      } else if (v === "busy") {
        panel.innerHTML = header("Watch Together") + `<div class="card"><div style="font-weight:700" id="busyText"></div><div class="note" id="busySub"></div></div>
              <button class="btn ghost" data-a="leave">Cancel</button>`;
      } else if (v === "welcome") {
        const prefill = suggestedWelcomeName();
        panel.innerHTML = header("Watch Together") + `
              <div class="fr-setup" style="margin-top:4px">
                <div class="fr-setup-title">Welcome to Watch Together</div>
                <div class="note" style="margin-bottom:10px">Pick your username to get started. Nothing is saved until you confirm.</div>
                <label style="margin-top:4px">Username</label>
                <input id="welcomeNameInput" maxlength="24" placeholder="Enter your username" value="${esc(prefill)}" spellcheck="false" autocomplete="off">
                <button class="btn" style="margin-top:12px" data-a="confirmwelcome">Save &amp; Continue</button>
              </div>
              <div id="err"></div>`;
        const wInput = root.getElementById("welcomeNameInput");
        if (wInput) {
          wInput.addEventListener("input", clearError);
          wInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
              const btn2 = panel.querySelector("[data-a=confirmwelcome]");
              if (btn2) btn2.click();
            }
          });
        }
      } else if (v.startsWith("idle")) {
        const tab = settings.tab === "chat" ? "chat" : (settings.tab === "party" || settings.tab === "create" || settings.tab === "join") ? "party" : "friends";
        const unread = Friends.unreadCount();
        const chatUnread = Friends.unreadChatCount();
        const acceptedCount = settings.friends.filter((f) => f.status === "friend").length;
        const tabCountBadge = unread > 0
          ? `<span class="badge-cnt">${unread}</span>`
          : acceptedCount > 0
          ? `<span class="ss-tab-cnt">${acceptedCount}</span>`
          : "";
        const chatCountBadge = chatUnread > 0 ? `<span class="badge-cnt">${chatUnread}</span>` : "";
        const activePub = Friends.getActiveChatPub();
        const activeFriend = activePub ? Friends.getFriendByPub(activePub) : null;
        const activeFriendSt = activeFriend ? Friends.statusOf(activeFriend.pub) : null;
        const editingProfile = Friends.isEditingUsername();
        const myName = settings.name || Friends.myUsername() || "Viewer";
        const myUser = Friends.myUsername();
        const avatarSrc = pictureFor(settings.customAvatar || myAvatar());
        const initials = (myName || "?").slice(0, 2).toUpperCase();
        panel.innerHTML = `
              <div class="ss-prof-head">
                <button type="button" class="ss-prof-av" data-a="pickavatar" title="Change profile photo">
                  <span>${esc(initials)}</span>
                  <img src="${esc(avatarSrc)}" alt="">
                  <span class="fr-me-cam"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg></span>
                </button>
                <div class="ss-prof-meta">
                  <div class="ss-prof-name">${esc(myName)}</div>
                  <div class="ss-prof-sub">
                    <span class="ss-prof-handle">${myUser ? "@" + esc(myUser) : "Set @username"}</span>
                    <span class="ss-prof-sep">·</span>
                    <span class="ss-prof-online"><span class="ss-prof-dot"></span>Online</span>
                  </div>
                </div>
                <div class="ss-prof-acts">
                  <button type="button" class="ss-edit-pill${editingProfile ? " on" : ""}" data-a="${editingProfile ? "cancelusername" : "editusername"}">${editingProfile ? "Close" : "Edit"}</button>
                  ${prefsInPanel && !S.prefsOpen ? `<button type="button" class="x" data-a="prefs" title="Settings" style="font-size:15px;padding:4px 5px">⚙</button>` : ""}
                </div>
              </div>
              ${editingProfile ? `
              <div class="ss-prof-drawer">
                <div class="ss-prof-grid">
                  <input id="name" maxlength="24" placeholder="Display name" value="${esc(settings.name)}" spellcheck="false">
                  <input id="usernameInput" maxlength="24" placeholder="@username" value="${esc(myUser || Friends.suggestedUsername())}" spellcheck="false">
                </div>
                <div class="ss-prof-drawer-acts">
                  <div class="ss-prof-drawer-left">
                    <button type="button" class="ss-mini-btn" data-a="pickavatar">Photo</button>
                    ${settings.customAvatar ? `<button type="button" class="ss-mini-btn subtle" data-a="resetavatar">Reset</button>` : ""}
                  </div>
                  <button type="button" class="ss-mini-btn primary" data-a="saveprofile">Save</button>
                </div>
              </div>` : ""}
              <div class="ss-utabs">
                <button type="button" data-tab="friends" class="${tab === "friends" ? "on" : ""}">Friends${tabCountBadge}</button>
                <button type="button" data-tab="chat" class="${tab === "chat" ? "on" : ""}">Chat${chatCountBadge}</button>
                <button type="button" data-tab="party" class="${tab === "party" ? "on" : ""}">Party</button>
              </div>
              ${tab === "party" ? `
                <div class="ss-party-card">
                  <div class="ss-party-card-hd"><span>Start a Watch Party</span></div>
                  <label style="margin-top:2px">Who controls playback</label>
                  <div class="ss-dd-wrap">
                    <input type="hidden" id="mode" value="${esc(settings.createMode || "shared")}">
                    <button type="button" class="ss-dd-trigger${createModeMenuOpen ? " open" : ""}" data-a="togglecreatemode">
                      <span>${settings.createMode === "host" ? "Only me (host)" : "Everyone"}</span>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
                    </button>
                    ${createModeMenuOpen ? `<div class="ss-dd-menu" role="listbox">
                      <button type="button" class="ss-dd-opt${settings.createMode !== "host" ? " on" : ""}" data-a="setcreatemode" data-val="shared"><span>Everyone</span>${settings.createMode !== "host" ? "<span>✓</span>" : ""}</button>
                      <button type="button" class="ss-dd-opt${settings.createMode === "host" ? " on" : ""}" data-a="setcreatemode" data-val="host"><span>Only me (host)</span>${settings.createMode === "host" ? "<span>✓</span>" : ""}</button>
                    </div>` : ""}
                  </div>
                  <button class="btn" data-a="create">+ Create Room</button>
                </div>
                <div class="ss-party-or"><span>OR JOIN</span></div>
                <div class="ss-party-join-card">
                  <div class="addr"><input id="invite" placeholder="Paste room link or invite…" value="${settings.hideCode ? "" : esc(S.lastInvite || "")}" spellcheck="false"${settings.hideCode ? ' class="masked"' : ""}><button class="copy" data-a="pasteinvite">Paste</button></div>
                  <button class="btn ghost" data-a="joininvite">Join Room</button>
                  <button class="linkbtn" style="margin-top:10px" data-a="showcode">Have a room code instead?</button>
                  <div id="codeRow"${S.codeOpen ? "" : " hidden"}>
                    <input id="code" maxlength="24" value="${settings.hideCode ? "" : esc(S.lastCode)}"${settings.hideCode ? ' class="masked"' : ""} placeholder="e.g. ABCD-EFGH-JKMN-PQRS" spellcheck="false" style="margin-top:8px;text-transform:uppercase;letter-spacing:2px;font-weight:700">
                    ${whereNote()}
                    <button class="btn ghost" data-a="join">Join with code</button>
                  </div>
                </div>` : tab === "chat" ? (activeFriend ? `
                <div class="ss-chat-thread">
                  <div class="ss-chat-hd">
                    <button type="button" class="ss-chat-back" data-a="chatback" title="Back to conversations" aria-label="Back">←</button>
                    <span class="fr-av" style="width:30px;height:30px;font-size:12px;background:${colorFor(activeFriend.pub)}33;color:${colorFor(activeFriend.pub)}">${esc((activeFriend.name || activeFriend.username || "?")[0].toUpperCase())}<img src="${esc(pictureFor(activeFriend.avatar))}" alt="">${activeFriendSt && activeFriendSt.online ? `<span class="fr-st on"></span>` : ""}</span>
                    <div class="ss-chat-hd-info">
                      <div class="ss-chat-hd-name">${esc(Friends.displayLabel(activeFriend))}</div>
                      <div class="ss-chat-hd-sub">${activeFriendSt && activeFriendSt.online ? "Active now" : "Offline"}</div>
                    </div>
                    <button type="button" id="chatClearBtn" class="ss-chat-clear" data-a="armclearchat" data-pub="${esc(activeFriend.pub)}" title="Clear chat" aria-label="Clear chat"${Friends.hasChatMessages(activeFriend.pub) ? "" : " hidden"}><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>
                    <button type="button" class="fr-btn" style="padding:5px 11px;font-size:11px" data-a="invitefriend" data-pub="${esc(activeFriend.pub)}">Invite</button>
                  </div>
                  <div class="ss-chat-msgs" id="chatMsgsBox"></div>
                  <div id="chatPasteBox"></div>
                  <div class="ss-chat-compose">
                    <input id="chatInput" placeholder="Message ${esc(Friends.displayLabel(activeFriend))} or paste movie URL…" spellcheck="true" autocomplete="off">
                    <button type="button" class="ss-chat-send" data-a="sendchat" title="Send" aria-label="Send">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>
                    </button>
                  </div>
                </div>` : `
                <div id="chatInboxBody"></div>`) : `
                <div class="ss-search-wrap">
                  <svg class="ss-search-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                  <input id="friendSearchInput" placeholder="Find or add @username…" spellcheck="false">
                  <button type="button" class="ss-search-btn" data-a="searchfriend">Search</button>
                </div>
                <div id="friendsBody"></div>`}
              <div id="err"></div>`;
        const chatIn = root.getElementById("chatInput");
        if (chatIn) {
          chatIn.addEventListener("paste", (e) => {
            const pasted = e.clipboardData && e.clipboardData.getData("text/plain");
            if (pasted && Friends.setPendingChatEmbedFromText(pasted)) {
              if (/^https?:\/\/\S+$|^stremio:\/\/\/\S+$|^magnet:\?\S+$|^tt\d{6,10}$/i.test(pasted.trim())) {
                e.preventDefault();
                chatIn.value = "";
              }
            }
          });
          chatIn.addEventListener("input", () => {
            const v = chatIn.value.trim();
            if (/^https?:\/\/\S+$|^stremio:\/\/\/\S+$|^magnet:\?\S+$|^tt\d{6,10}$/i.test(v)) {
              Friends.setPendingChatEmbedFromText(v);
            }
          });
        }
        const sel = root.getElementById("mode");
        if (sel) {
          sel.value = settings.createMode;
          sel.addEventListener("change", () => {
            settings.createMode = sel.value;
            save();
          });
        }
        const n = root.getElementById("name");
        if (n) {
          n.addEventListener("change", () => {
            const typed = n.value.trim();
            if (typed && !isPlaceholderName(typed)) {
              settings.nameAuto = false;
              settings.nameConfirmed = true;
              settings.name = typed;
              save();
            } else {
              n.value = settings.name || suggestedWelcomeName();
            }
          });
        }
        ["invite", "code"].forEach((id) => {
          const el = root.getElementById(id);
          if (!el) return;
          el.addEventListener("input", (e) => {
            const bare = id === "invite" && /^insertFrom/.test(e.inputType || "");
            if (readInvite(el.value, bare)) useInvite(el.value);
          });
          const raw = (e, text) => {
            const one = String(text || "").trim().replace(/\s*[\r\n]+\s*/g, " ");
            if (!readInvite(one, id === "invite")) return;
            e.preventDefault();
            el.value = id === "invite" ? inviteToken(one) || one : one;
            useInvite(one);
          };
          el.addEventListener("paste", (e) => raw(e, e.clipboardData && e.clipboardData.getData("text/plain")));
          el.addEventListener("drop", (e) => raw(e, e.dataTransfer && e.dataTransfer.getData("text/plain")));
        });
        panel.querySelectorAll("input").forEach((i2) => i2.addEventListener("input", clearError));
        const enter = (e) => {
          if (e.key !== "Enter") return;
          const id = e.target.id;
          if (id === "usernameInput" || id === "name") {
            const b = panel.querySelector("[data-a=saveprofile]");
            if (b) b.click();
            return;
          }
          if (id === "friendSearchInput") {
            const b = panel.querySelector("[data-a=searchfriend]");
            if (b) b.click();
            return;
          }
          if (id === "chatInput") {
            const b = panel.querySelector("[data-a=sendchat]");
            if (b) b.click();
            return;
          }
          const btn2 = panel.querySelector(id === "code" ? "[data-a=join]" : "[data-a=joininvite],[data-a=create]");
          if (btn2) btn2.click();
        };
        panel.querySelectorAll("input").forEach((i2) => i2.addEventListener("keydown", enter));
      } else if (v === "room") {
        panel.innerHTML = header("Watch Together") + `
              <div id="conn"></div>
              <div id="now"><div id="nowTitle"></div><div id="nowHow"></div><div id="nowWhere"></div><div id="nowOpen"></div></div>
              <div id="share"></div>
              <div class="sec">Invite Friends</div><div id="roomFriends"></div>
              <div class="sec">Room</div><div id="rules"></div>
              <div class="sec">People</div><div id="mems"></div>`;
      }
    }
    function setHTML(el, html) {
      if (!el || el.__html === html) return;
      el.innerHTML = html;
      el.__html = html;
    }
    function updateDynamic(v) {
      if (v === "prefs") {
        const w = whereText();
        panel.querySelectorAll(".where").forEach((el) => {
          if (el.innerHTML !== w) el.innerHTML = w;
        });
        return;
      }
      if (v === "busy") {
        const s = S.session || {};
        const a = awayInfo();
        root.getElementById("busyText").textContent = a && a.joining ? "The host disconnected" : (s.code ? settings.hideCode ? "Joining the room" : "Joining room " + Nostr.showCode(s.code) : "Creating a room") + "…";
        const rb = s.nostr ? relayNow(s) : null;
        root.getElementById("busySub").textContent = a && a.joining ? "You'll join once they're back." : s.nostr ? "via " + (rb.primary ? rb.kind + " " + rb.primary : s.label) : "on " + (s.label || "");
        return;
      }
      if (v === "welcome") {
        if (S.conn === "error" && S.connMsg) {
          if (S.errShown !== S.connMsg) {
            S.errShown = S.connMsg;
            S.errAt = Date.now();
          } else if (Date.now() - S.errAt > ERROR_MS) clearError();
        }
        const err = root.getElementById("err");
        if (err) setHTML(err, S.conn === "error" && S.connMsg ? `<div class="banner err-box">${esc(S.connMsg)}</div>` : "");
        const wInput = root.getElementById("welcomeNameInput");
        if (wInput && !wInput.value && root.activeElement !== wInput) {
          const sug = suggestedWelcomeName();
          if (sug) wInput.value = sug;
        }
        return;
      }
      if (v.startsWith("idle")) {
        if (S.conn === "error" && S.connMsg) {
          if (S.errShown !== S.connMsg) {
            S.errShown = S.connMsg;
            S.errAt = Date.now();
          } else if (Date.now() - S.errAt > ERROR_MS) clearError();
        }
        const err = root.getElementById("err");
        if (err) setHTML(err, S.conn === "error" && S.connMsg ? `<div class="banner err-box">${esc(S.connMsg)}</div>` : "");
        const fb = root.getElementById("friendsBody");
        if (fb) {
          setHTML(fb, Friends.friendsSectionHTML(false));
        }
        const cib = root.getElementById("chatInboxBody");
        if (cib) {
          setHTML(cib, Friends.chatInboxHTML());
        }
        const cmb = root.getElementById("chatMsgsBox");
        const curChatPub = Friends.getActiveChatPub();
        if (cmb && curChatPub) {
          const prevHtml = cmb.__html;
          const nextHtml = Friends.chatMessagesHTML(curChatPub);
          if (prevHtml !== nextHtml) {
            const isInitial = prevHtml === undefined;
            const distFromBottom = cmb.scrollHeight - cmb.scrollTop - cmb.clientHeight;
            const wasNearBottom = distFromBottom <= 36;
            const savedTop = cmb.scrollTop;
            setHTML(cmb, nextHtml);
            if (isInitial || chatForceScrollBottom || wasNearBottom) {
              chatForceScrollBottom = false;
              cmb.scrollTop = cmb.scrollHeight;
            } else {
              cmb.scrollTop = savedTop;
            }
          }
        }
        const ccb = root.getElementById("chatClearBtn");
        if (ccb && curChatPub) {
          const hasMsgs = Friends.hasChatMessages(curChatPub);
          ccb.hidden = !hasMsgs;
          const armed = hasMsgs && chatClearConfirmPub === curChatPub;
          ccb.classList.toggle("armed", armed);
          ccb.dataset.a = armed ? "confirmclearchat" : "armclearchat";
          ccb.title = armed ? "Click again to clear all messages" : "Clear chat";
          const wantIcon = armed
            ? "Clear?"
            : '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';
          if (ccb.innerHTML !== wantIcon) ccb.innerHTML = wantIcon;
        }
        const cpb = root.getElementById("chatPasteBox");
        if (cpb) {
          setHTML(cpb, Friends.chatPastePreviewHTML());
        }
        const fTab = panel.querySelector('button[data-tab="friends"]');
        if (fTab) {
          const unread = Friends.unreadCount();
          const acceptedCount = settings.friends.filter((f) => f.status === "friend").length;
          const want = "Friends" + (unread > 0 ? `<span class="badge-cnt">${unread}</span>` : acceptedCount > 0 ? `<span class="ss-tab-cnt">${acceptedCount}</span>` : "");
          if (fTab.innerHTML !== want) fTab.innerHTML = want;
        }
        const cTab = panel.querySelector('button[data-tab="chat"]');
        if (cTab) {
          const chatUnread = Friends.unreadChatCount();
          const want = "Chat" + (chatUnread > 0 ? `<span class="badge-cnt">${chatUnread}</span>` : "");
          if (cTab.innerHTML !== want) cTab.innerHTML = want;
        }
        const w = whereText();
        panel.querySelectorAll(".where").forEach((el) => {
          if (el.innerHTML !== w) el.innerHTML = w;
        });
        const busy = !!S.session || !!S.resolving;
        panel.querySelectorAll('[data-a="create"],[data-a="join"],[data-a="joininvite"]').forEach((b) => {
          if (!b.dataset.label) b.dataset.label = b.textContent;
          const mine = busy && S.pressed === b.dataset.a;
          b.disabled = busy;
          const t = mine ? "Connecting…" : b.dataset.label;
          if (b.textContent !== t) b.textContent = t;
        });
        return;
      }
      if (v !== "room") return;
      const sess = S.session || {};
      const away = awayInfo();
      setHTML(root.getElementById("conn"), S.conn !== "reconnecting" ? away ? `<div class="banner" style="margin:0 0 14px">${esc(awayLine(away))}</div>` : "" : restarting() ? `<div class="banner" style="margin:0 0 14px">${esc(sess.label)} is restarting, back in a moment…</div>` : `<div class="banner" style="margin:0 0 14px">Connection lost, reconnecting to ${esc(sess.nostr ? (sess.relays || []).map(hostOf).join(", ") : sess.label)}…</div>`);
      const rn = sess.nostr ? relayNow(sess) : null;
      const where = sess.nostr ? `<div class="note" title="${esc(rn.tip)}">via ${rn.primary ? `${rn.kind} <b>${esc(rn.primary)}</b>` : esc(sess.label)}, E2EE</div>` : `<div class="note">on <b>${esc(sess.label)}</b></div>`;
      const rm = S.room && S.room.media;
      const host = (S.room && S.room.members || []).find((m) => m.host);
      let what, how;
      if ((!rm || !rm.key) && (roomEnded || away && away.dropped)) {
        what = `<div class="now idle">No video</div>`;
        how = isHost() ? "The room stopped its video while you were gone. Open any title: everyone else will follow." : "The host was gone for 5 minutes, so the room stopped its video.";
      } else if (!rm || !rm.key) {
        what = `<div class="now idle">Nothing playing yet</div>`;
        how = isHost() ? "Open any title: everyone else will follow." : "Waiting for the host to pick something…";
      } else {
        what = `<div class="now" title="${esc(rm.title)}">${esc(rm.title || "A title")}</div>`;
        const bit = (icon, tip, text2 = "") => `<span class="bit" title="${tip}" aria-label="${tip}">${icon}${esc(text2)}</span>`;
        const at = S.rs ? fmt(expectedPos(Clock.mono())) : "";
        const bits = !S.rs ? [] : shownHold() ? [`<span>${S.rs.catchup ? "Waiting for someone to catch up at " : "Waiting for everyone to load at "}${esc(at)}</span>`] : [S.rs.paused ? bit(ICON.pause, "Paused", at) : bit(ICON.play, "Playing", at)];
        if (host && !host.inPlayer && host.id !== S.you && !away) bits.push(bit(ICON.away, "The host isn't watching"));
        const same2 = sameFileAsHost();
        if (same2 !== null) bits.push(same2 ? bit(ICON.same, "You're playing the room's file") : bit(ICON.other, "You're playing a different file from the room's"));
        how = bits.join("");
      }
      const cant = !!(rm && cantOpen && cantOpen.key === rm.key && mediaKey() !== rm.key);
      let open = rm && titlePage(rm.key) && mediaKey() !== rm.key && (cant || !onTitlePage(rm.key)) ? `<button class="btn${cant ? " ghost" : ""}" data-a="open"${cant ? " disabled" : ""} title="${cant ? "None of your add-ons can open this title" : "Opens it in your Stremio and plays it from your own sources"}">Open room's title</button>` : "";
      if (cant) open += `<div class="note">None of your add-ons can open this title.</div>`;
      if (shownHold() && canControl() && (S.room && S.room.waiting || []).length)
        open += `<button class="btn ghost" data-a="go" title="Start playing now; whoever is still loading catches up">Start now</button>`;
      setHTML(root.getElementById("nowTitle"), what);
      setHTML(root.getElementById("nowHow"), how ? `<div class="note how">${how.startsWith("<") ? how : esc(how)}</div>` : "");
      setHTML(root.getElementById("nowWhere"), where);
      setHTML(root.getElementById("nowOpen"), open);
      const code = roomCode();
      const invite = makeInvite(sess, code), link = INVITE_PAGE + invite;
      const msg = inviteMessage(sess);
      const text = [msg.text, link].filter(Boolean).join(" ") + "\nOr paste this code in StremioSync: " + invite + (msg.line ? "\n" + msg.line : "");
      setHTML(root.getElementById("share"), `<div class="card invite">
            <div class="invite-acts"><button class="btn" data-copy="${esc(text)}">${copyLabel(text, "Copy invite")}</button><button class="btn danger" data-a="leave">Leave</button></div>
            <div class="code-line"><span>Room code</span>${settings.hideCode ? `<span class="code hid" role="img" aria-label="Room code hidden" title="Hidden. Copy invite still works."><span aria-hidden="true">${decoyCode()}</span></span>` : `<span class="code">${esc(Nostr.showCode(code))}</span>`}</div></div>`);
      setHTML(root.getElementById("roomFriends"), Friends.friendsSectionHTML(true));
      const mode = S.room && S.room.mode || "shared";
      const seg = (attr, value, opts) => `<div class="seg rule-seg">${opts.map(([k, l]) => `<button data-${attr}="${k}" class="${value === k ? "on" : ""}">${l}</button>`).join("")}</div>`;
      setHTML(root.getElementById("rules"), isHost() ? `<div class="rule-label">Playback control</div>${seg("mode", mode, [["shared", "Everyone"], ["host", "Only the host"]])}` : `<div class="rule"><span>Playback control</span><span class="rule-val">${mode === "host" ? "Only the host" : "Everyone"}</span></div>`);
      let list = S.room && S.room.members || [];
      if (away && lastHost && S.room && lastHost.id === S.room.hostId && !list.some((m) => m.id === lastHost.id)) list = [{ ...lastHost, host: true }].concat(list);
      setHTML(root.getElementById("mems"), list.map((m) => {
        const gone = !!(away && m.host);
        const drift = typeof m.drift === "number" && Math.abs(m.drift) >= 0.15 ? m.drift : null;
        const waited = shownHold() && (S.room && S.room.waiting || []).includes(m.id);
        const [icon, tip, extra, cls] = gone ? [ICON.away, "The host disconnected", "Disconnected", " gone"] : waited ? (S.rs.catchup ? [ICON.ahead, "Catching up: the room waits for them"] : m.pick ? [ICON.pick, "Choosing a source: the room waits for them"] : [ICON.wait, "Loading: the room waits for them"]).concat("", " wait") : m.cant === "play" ? [ICON.cant, "Their player can't play this title's stream"] : m.cant ? [ICON.cant, "None of their add-ons can open this title"] : m.pick ? [ICON.pick, "Choosing a source"] : !m.inPlayer ? [ICON.away, "Not watching: browsing Stremio"] : !m.same ? [ICON.other, "Watching another title"] : m.buf ? [ICON.wait, "Loading"] : [
          m.paused ? ICON.pause : ICON.play,
          (m.paused ? "Paused" : "Playing") + (drift === null ? ", in step with the room" : ", " + Math.abs(drift).toFixed(1) + " s " + (drift > 0 ? "behind" : "ahead of") + " the room"),
          drift === null ? "" : (drift > 0 ? "+" : "−") + Math.abs(drift).toFixed(1) + "s"
        ];
        const me = m.id === S.you, canPromote = isHost() && !m.host;
        return `<div class="mem${m.host ? " host" : ""}${gone ? " gone" : ""}${canPromote ? " can" : ""}">
              <div class="av" style="background:${colorFor(m.id)}33;color:${colorFor(m.id)}"${m.host ? ' title="Host: controls the room"' : ""}>${esc((m.name || "?")[0].toUpperCase())}<img src="${esc(pictureFor(m.avatar))}" alt=""></div>
              <div class="nm"><span class="who">${esc(m.name)}</span>${me ? '<span class="you">you</span>' : ""}</div>
              <div class="right"><span class="tag${cls || ""}" title="${esc(tip)}" aria-label="${esc(tip)}">${icon}${extra ? `<span>${esc(extra)}</span>` : ""}</span>${canPromote ? `<button class="mk" data-promote="${esc(m.id)}" title="Give ${esc(m.name)} control of the room">Make host</button>` : ""}</div></div>`;
      }).join("") || `<div class="muted">Just you so far.</div>`);
    }
    const ERROR_MS = 6e3;
    function clearError() {
      if (S.conn !== "error") return;
      S.conn = "idle";
      S.connMsg = "";
      S.errShown = null;
      const err = root && root.getElementById("err");
      if (err) setHTML(err, "");
      render();
    }
    function useInvite(text) {
      const inv = readInvite(text, true);
      if (!inv) {
        S.conn = "error";
        S.connMsg = "That's not a valid invite";
        render();
        return false;
      }
      S.lastInvite = inviteToken(text) || text.trim();
      const box = root.getElementById("invite");
      if (box) box.value = S.lastInvite;
      const nameEl = root.getElementById("name");
      if (nameEl && nameEl.value.trim()) settings.name = nameEl.value.trim();
      settings.tab = "join";
      save();
      if (inv.nostr) {
        startSession(inv);
        return true;
      }
      S.lastCode = inv.code;
      startSession({ url: inv.url, label: inv.label, code: inv.code });
      return true;
    }
    function joinFromLink() {
      const m = /^#\/?\?(?:.*&)?ss=([A-Za-z0-9._-]+)/.exec(location.hash);
      if (!m) return;
      history.replaceState(null, "", location.href.split("#")[0] + "#/");
      const text = INVITE_PAGE + m[1], inv = readInvite(text);
      if (!inv) {
        toast("That invite link isn't complete", true);
        return;
      }
      const s = S.session;
      if (s && s.code === inv.code && (inv.nostr ? s.nostr && [...s.relays].sort().join() === [...inv.relays].sort().join() : s.url === inv.url)) {
        toast("You're already in this room");
        return;
      }
      log.info("joining from an invite link");
      toast("Joining the room from the invite");
      useInvite(text);
    }
    function onClick(e) {
      const t = e.target.closest("button");
      note("panel click:", t ? t.dataset.a || (t.dataset.mode ? "mode " + t.dataset.mode : t.dataset.promote ? "make host" : t.dataset.copy ? "copy" : t.dataset.tab ? "tab " + t.dataset.tab : t.textContent.trim().slice(0, 20)) : "(not a button: " + (e.target.tagName || "?") + ")");
      if (!t) {
        if (createModeMenuOpen) {
          createModeMenuOpen = false;
          lastView = "";
          render();
        }
        Friends.closeFriendMenu();
        return;
      }
      if (t.dataset.a !== "friendmenu" && !t.closest(".fr-dd-pill")) {
        Friends.closeFriendMenu();
      }
      if (t.dataset.a !== "togglecreatemode" && t.dataset.a !== "setcreatemode" && createModeMenuOpen) {
        createModeMenuOpen = false;
      }
      const val = (id) => {
        const el = root.getElementById(id);
        return el ? el.value.trim() : "";
      };
      if (t.dataset.tab) {
        Friends.closeFriendMenu(true);
        settings.tab = t.dataset.tab;
        save();
        lastView = "";
        render();
        return;
      }
      if (t.dataset.copy) {
        copy(t.dataset.copy);
        return;
      }
      if (t.dataset.mode) {
        if (isHost()) {
          send({ t: "mode", mode: t.dataset.mode });
          settings.createMode = t.dataset.mode;
          save();
        }
        return;
      }
      if (t.dataset.promote) {
        send({ t: "promote", id: t.dataset.promote });
        return;
      }
      if (t.dataset.pref) {
        applyPrefs({ [t.dataset.pref]: !settings[t.dataset.pref] });
        return;
      }
      const readForm = () => {
        const n = val("name");
        if (n) settings.name = n;
        save();
      };
      const withTarget = (go) => {
        S.conn = "idle";
        S.connMsg = "";
        S.resolving = true;
        render();
        resolveTarget(settings.server).then((u) => {
          S.resolving = false;
          if (u.err) {
            S.conn = "error";
            S.connMsg = u.err;
            render();
            return;
          }
          go(u);
        });
      };
      if (/^(create|join|joininvite)$/.test(t.dataset.a || "")) S.pressed = t.dataset.a;
      switch (t.dataset.a) {
        case "prefs":
          S.prefsOpen = true;
          lastView = "";
          render();
          break;
        case "prefsdone":
          S.prefsOpen = false;
          lastView = "";
          render();
          break;
        case "showcode": {
          S.codeOpen = !S.codeOpen;
          const row = root.getElementById("codeRow");
          if (row) row.hidden = !S.codeOpen;
          if (S.codeOpen) {
            const c = root.getElementById("code");
            if (c) c.focus();
          }
          placePanel();
          break;
        }
        case "joininvite": {
          readForm();
          const text = val("invite");
          if (!text) {
            S.conn = "error";
            S.connMsg = "Paste the invite a friend sent you";
            render();
            return;
          }
          useInvite(text);
          break;
        }
        case "join": {
          readForm();
          const code = val("code").toUpperCase().replace(/[^A-Z0-9]/g, "");
          if (!code) {
            S.conn = "error";
            S.connMsg = "Enter the room code your friend sent you";
            render();
            return;
          }
          S.lastCode = code;
          withTarget((u) => {
            if (!Nostr.validCode(code)) {
              S.conn = "error";
              S.connMsg = "Room codes have 16 characters, like ABCD-EFGH-JKMN-PQRS";
              render();
              return;
            }
            startSession(u.nostr ? nostrSession(code, u.relays) : { url: u.url, label: u.label, code });
          });
          break;
        }
        case "create": {
          readForm();
          settings.createMode = val("mode") || "shared";
          save();
          withTarget((u) => startSession(u.nostr ? Object.assign(nostrSession("", u.relays), { create: true, mode: settings.createMode }, newRoomRules()) : { url: u.url, label: u.label, code: Nostr.newCode(), create: true, mode: settings.createMode }));
          break;
        }
        case "pasteinvite":
          if (navigator.clipboard && navigator.clipboard.readText) {
            navigator.clipboard.readText().then((x) => useInvite(x), () => toast("Couldn't read the clipboard: paste with Ctrl+V into the Invite field", true));
          } else toast("Paste with Ctrl+V into the Invite field", true);
          break;
        case "leave":
          leave(false);
          break;
        case "go":
          send({ t: "go" });
          break;
        case "open":
          if (S.room && S.room.media && titlePage(S.room.media.key)) openTitle(S.room.media.key);
          else note("Open room's title: the room has nothing to open");
          break;
        case "confirmwelcome": {
          const raw = val("welcomeNameInput");
          if (!raw || isPlaceholderName(raw)) {
            S.conn = "error";
            S.connMsg = "Enter a valid username (at least 2 characters)";
            render();
            break;
          }
          const norm = Friends.normalizeUsername(raw);
          if (norm.length < 2) {
            S.conn = "error";
            S.connMsg = "Username must be at least 2 characters (letters, numbers, . _ -)";
            render();
            break;
          }
          settings.name = raw.slice(0, 24);
          settings.nameAuto = false;
          settings.nameConfirmed = true;
          const res = Friends.setUsername(norm);
          if (res.err) {
            S.conn = "error";
            S.connMsg = res.err;
            render();
          } else {
            lastView = "";
            render();
          }
          break;
        }
        case "saveprofile": {
          const typedName = val("name");
          if (typedName && !isPlaceholderName(typedName)) {
            settings.nameAuto = false;
            settings.nameConfirmed = true;
            settings.name = typedName;
            save();
          }
          const u = val("usernameInput");
          if (u) {
            const res = Friends.setUsername(u);
            if (res.err) {
              S.conn = "error";
              S.connMsg = res.err;
              render();
              break;
            }
          } else {
            Friends.cancelEditUsername();
          }
          lastView = "";
          render();
          break;
        }
        case "saveusername": {
          const u = val("usernameInput");
          const res = Friends.setUsername(u);
          if (res.err) {
            S.conn = "error";
            S.connMsg = res.err;
            render();
          }
          break;
        }
        case "editusername":
          Friends.startEditUsername();
          break;
        case "cancelusername":
          Friends.cancelEditUsername();
          break;
        case "searchfriend": {
          const q = val("friendSearchInput");
          Friends.searchUsers(q);
          break;
        }
        case "addfound": {
          if (!t.dataset.pub) break;
          const avRaw = t.dataset.av;
          const av = avRaw === "" ? null : /^\d+$/.test(avRaw) ? +avRaw : avRaw;
          const res = Friends.addFriendByPub(t.dataset.pub, t.dataset.u || "", t.dataset.n || "", av);
          if (res.err) toast(res.err, true);
          else toast(res.msg || "Friend request sent!", true);
          render();
          break;
        }
        case "copyfriendid":
          if (Friends.myId()) copy(Friends.myId());
          else toast("Friend ID still initializing…", true);
          break;
        case "acceptfriend":
          if (t.dataset.pub) Friends.acceptFriend(t.dataset.pub);
          break;
        case "declinefriend":
          if (t.dataset.pub) Friends.declineFriend(t.dataset.pub);
          break;
        case "removefriend":
          Friends.closeFriendMenu(true);
          if (t.dataset.pub) Friends.removeFriend(t.dataset.pub);
          break;
        case "invitefriend":
          Friends.closeFriendMenu(true);
          if (t.dataset.pub) Friends.inviteFriend(t.dataset.pub);
          break;
        case "openchat":
          Friends.closeFriendMenu(true);
          if (t.dataset.pub) Friends.openChatWith(t.dataset.pub);
          break;
        case "openchatpop":
          e.stopPropagation();
          if (t.dataset.pub) Friends.openChatWith(t.dataset.pub);
          break;
        case "sendchatpop":
          e.stopPropagation();
          if (t.dataset.pub) Friends.sendQuickReplyFromPopup(t.closest(".fr-dm-pop"), t.dataset.pub);
          break;
        case "dismisschatpop":
          e.stopPropagation();
          if (t.dataset.pub) Friends.dismissChatPopup(t.dataset.pub, false);
          break;
        case "chatback":
          Friends.closeChatThread();
          break;
        case "armclearchat": {
          const targetPub = t.dataset.pub || Friends.getActiveChatPub();
          if (!targetPub) break;
          chatClearConfirmPub = targetPub;
          clearTimeout(chatClearConfirmTimer);
          chatClearConfirmTimer = setTimeout(() => {
            if (chatClearConfirmPub === targetPub) {
              chatClearConfirmPub = "";
              renderSoon();
            }
          }, 4e3);
          render();
          break;
        }
        case "confirmclearchat": {
          const targetPub = t.dataset.pub || Friends.getActiveChatPub();
          if (!targetPub) break;
          Friends.clearChatThread(targetPub);
          const inp = root.getElementById("chatInput");
          if (inp) inp.focus();
          break;
        }
        case "sendchat": {
          const activePub = Friends.getActiveChatPub();
          if (!activePub) break;
          const inp = root.getElementById("chatInput");
          const txt = inp ? inp.value : "";
          chatForceScrollBottom = true;
          const res = Friends.sendChatMessage(activePub, txt, null);
          if (res && res.ok && inp) {
            inp.value = "";
            inp.focus();
          } else {
            chatForceScrollBottom = false;
          }
          break;
        }
        case "clearembed":
          Friends.clearPendingChatEmbed();
          break;
        case "playchatstream": {
          const activePub = Friends.getActiveChatPub();
          const mid = t.dataset.msgid || "";
          if (activePub && mid) {
            void Friends.playChatMediaById(activePub, mid);
          }
          break;
        }
        case "openchatmedia": {
          const href = t.dataset.href || "";
          if (href && /^#\/detail\//.test(href)) {
            if (S.open) toggle();
            location.hash = href;
          }
          break;
        }
        case "acceptchatinvite":
          if (t.dataset.pub && t.dataset.msgid) {
            Friends.acceptChatInvite(t.dataset.pub, t.dataset.msgid, t.dataset.invite || "");
          }
          break;
        case "declinechatinvite":
          if (t.dataset.pub && t.dataset.msgid) {
            Friends.declineChatInvite(t.dataset.pub, t.dataset.msgid);
          }
          break;
        case "friendmenu":
          if (t.dataset.pub) Friends.toggleFriendMenu(t.dataset.pub);
          break;
        case "togglecreatemode":
          createModeMenuOpen = !createModeMenuOpen;
          lastView = "";
          render();
          break;
        case "setcreatemode":
          settings.createMode = t.dataset.val === "host" ? "host" : "shared";
          createModeMenuOpen = false;
          save();
          lastView = "";
          render();
          break;
        case "pickavatar":
          Friends.pickAvatar();
          break;
        case "resetavatar":
          Friends.resetAvatar();
          break;
        case "friendcalendar":
          Friends.closeFriendMenu(true);
          if (t.dataset.pub && Friends.requestCalendar(t.dataset.pub) && S.open) toggle();
          break;
        case "acceptinvite":
          if (t.dataset.id) Friends.acceptInvite(t.dataset.id);
          break;
        case "openwatch":
          if (t.dataset.href && /^#\/detail\//.test(t.dataset.href)) {
            location.hash = t.dataset.href;
            if (S.open) toggle();
          }
          break;
        case "declineinvite":
          if (t.dataset.id) Friends.declineInvite(t.dataset.id);
          break;
      }
    }
    function keepHosted(code, snap) {
      const h = settings.hosted && typeof settings.hosted === "object" ? settings.hosted : {};
      if (snap) h[code] = snap;
      else delete h[code];
      const keep = Object.entries(h).filter(([, s]) => s && Date.now() - s.savedAt < 24 * 3600 * 1e3).sort((a, b) => b[1].savedAt - a[1].savedAt).slice(0, 10);
      settings.hosted = Object.fromEntries(keep);
    }
    function cleanup() {
      if (!alive) return;
      alive = false;
      try { Friends.stop(); } catch (e) {}
      try { closeLinks(true); } catch (e) {}
      if (watchPollTimer) { clearInterval(watchPollTimer); watchPollTimer = null; }
      if (coverTimer) { clearInterval(coverTimer); coverTimer = null; }
      if (tickTimer) { clearTimeout(tickTimer); tickTimer = null; }
      if (syncIdleTimerRef) { clearTimeout(syncIdleTimerRef); syncIdleTimerRef = null; }
      if (manageProfilesTimerRef) { clearTimeout(manageProfilesTimerRef); manageProfilesTimerRef = 0; }
      if (waitPulseT) { clearTimeout(waitPulseT); waitPulseT = null; }
      if (typeof swapT !== "undefined" && swapT) { clearTimeout(swapT); swapT = null; }
      for (const id of _intervals) clearInterval(id);
      _intervals.length = 0;
      for (const obs of _observers) {
        try { obs.disconnect(); } catch (e) {}
      }
      _observers.length = 0;
      for (const [target, type, fn, opts] of _globalListeners) {
        try { target.removeEventListener(type, fn, opts); } catch (e) {}
      }
      _globalListeners.length = 0;
      if (typeof settingsSavedUnsub === "function") {
        try { settingsSavedUnsub(); } catch (e) {}
        settingsSavedUnsub = null;
      }
      if (mpvShell && typeof mpvShell.destroy === "function") {
        try { mpvShell.destroy(); } catch (e) {}
      }
      try { disarmTrap(); } catch (e) {}
      if (gapTrapSetter) {
        const d = Object.getOwnPropertyDescriptor(Object.prototype, "gapController");
        if (d && d.set === gapTrapSetter) {
          try { delete Object.prototype.gapController; } catch (e) {}
        }
        gapTrapSetter = null;
      }
      if (MEDIA && rawTime) {
        try { Object.defineProperty(MEDIA, "currentTime", rawTime); } catch (e) {}
      }
      for (const [proto, key, orig, wrapped] of _wrappedProtos) {
        try {
          if (proto && proto[key] === wrapped) proto[key] = orig;
        } catch (e) {}
      }
      _wrappedProtos.length = 0;
      if (ctl && ctl.dispatch && ctl.dispatch.__stremiosyncOrig) {
        try {
          Object.defineProperty(ctl, "dispatch", { configurable: true, writable: true, enumerable: true, value: ctl.dispatch.__stremiosyncOrig });
        } catch (e) {}
      }
      ctl = null;
      ctlDispatch = null;
      for (const [obj, name, orig, wrapped] of _wrappedShellChannels) {
        try {
          if (obj && obj[name] === wrapped) obj[name] = orig;
        } catch (e) {}
      }
      _wrappedShellChannels.length = 0;

      S.open = false;
      S.session = null;
      S.room = null;
      S.rs = null;
      removeAllDocks();
      if (paceEl) { paceEl.remove(); paceEl = null; }
      if (hostBtn) { hostBtn.remove(); hostBtn = null; }
      if (hostEl) { hostEl.remove(); hostEl = null; }
      document.getElementById("stremiosync-root")?.remove();
      document.getElementById("stremiosync-speed")?.remove();
      document.getElementById("stremiosync-lock")?.remove();
      document.getElementById("stremiosync-marks")?.remove();
      document.getElementById("stremiosync-servers-css")?.remove();
      document.getElementById(CUSTOM_AVATAR_STYLE_ID)?.remove();
      document.getElementById("ss-custom-avatar-bar")?.remove();
      speedStyle = null;
      lockStyle = null;
      for (const img of document.querySelectorAll("img[data-ss-orig-src]")) {
        img.src = img.dataset.ssOrigSrc;
        delete img.dataset.ssOrigSrc;
      }

      window.__stremioSync = false;
      delete window.__imberioStremioSyncClosePanel;
      delete window.StremioSyncCalendarBridge;
      delete window.StremioSyncInviteBridge;
      delete window.StremioSyncChatBridge;
      delete window.StremioSyncDebug;
      if (window.__imberioStremioSyncCleanup === cleanup) {
        delete window.__imberioStremioSyncCleanup;
      }
    }
    window.__imberioStremioSyncCleanup = cleanup;
    onGlobal(window, "imberio:plugins-changed", (e) => {
      const d = e && e.detail;
      if (d && d.pluginName === PLUGIN_FILENAME && d.loaded === false) cleanup();
    });

    function init() {
      if (!alive) return;
      bootKey = mediaKey() || null;
      buildUI();
      initPrefs();
      trackObserver(new MutationObserver(() => { if (alive) enhanceSettingsPage(); })).observe(document.body, { childList: true });
      let avatarMicroQueued = false;
      const queueImmediateAvatarApply = () => {
        if (!alive || avatarMicroQueued) return;
        avatarMicroQueued = true;
        Promise.resolve().then(() => {
          avatarMicroQueued = false;
          if (alive) applyCustomAvatarToStremioUI();
        });
      };
      trackObserver(new MutationObserver((records) => {
        if (!alive) return;
        if (validCustomAvatar()) {
          let relevant = false;
          for (let i = 0; i < records.length; i++) {
            const r = records[i];
            if (r.type === "childList") { relevant = true; break; }
            if (r.type === "attributes" && r.target && r.target.nodeName === "IMG") {
              const src = r.target.getAttribute("src") || "";
              if (/\/images\/avatars\/avatar-\d|default_avatar/.test(src)) { relevant = true; break; }
            }
          }
          if (relevant) queueImmediateAvatarApply();
        }
        if (location.hash.startsWith("#/settings")) {
          if (!manageProfilesTimerRef) {
            manageProfilesTimerRef = setTimeout(() => { manageProfilesTimerRef = 0; if (alive) enhanceManageProfilesPage(); }, 80);
          }
        }
      })).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] });
      refreshAvatarUI();
      root.addEventListener("click", onClick);
      root.addEventListener("mousedown", (e) => {
        if (e.button !== 1) return;
        const row = e.target && e.target.closest ? e.target.closest(".fr-row.fr-clean[data-friend-pub]") : null;
        if (row && !e.target.closest(".fr-watch-card")) {
          e.preventDefault();
        }
      });
      root.addEventListener("auxclick", (e) => {
        if (e.button !== 1) return;
        const row = e.target && e.target.closest ? e.target.closest(".fr-row.fr-clean[data-friend-pub]") : null;
        if (!row || e.target.closest(".fr-watch-card")) return;
        e.preventDefault();
        e.stopPropagation();
        Friends.closeFriendMenu(true);
        if (row.dataset.friendPub) Friends.openChatWith(row.dataset.friendPub);
      });
      root.addEventListener("contextmenu", (e) => {
        const row = e.target && e.target.closest ? e.target.closest(".fr-row.fr-clean[data-friend-pub]") : null;
        if (!row) {
          Friends.closeFriendMenu();
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        Friends.openFriendMenu(row.dataset.friendPub, e.clientX, e.clientY);
      });
      root.addEventListener("error", (e) => {
        if (e.target && e.target.classList && e.target.classList.contains("fr-watch-poster")) {
          e.target.style.display = "none";
        }
      }, true);
      ["keydown", "keyup", "keypress"].forEach((ev) => root.addEventListener(ev, (e) => {
        if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) e.stopPropagation();
      }));
      render();
      let idleLoopCounter = 0;
      addInterval(() => {
        const activeNow = inRoom() || !!S.session || S.open;
        idleLoopCounter++;
        if (!activeNow && (document.hidden || idleLoopCounter % 10 !== 0)) {
          return;
        }
        const av = readAvatar();
        if (av !== null && av !== settings.avatar) {
          settings.avatar = av;
          save();
          if (inRoom() && S.conn === "connected") {
            send({ t: "profile", avatar: av });
            note("picture changed → sent to the room");
          }
        }
        readDefaultPicture();
        const pn = readProfileName();
        if (pn && !isPlaceholderName(pn) && pn !== settings.profileName) {
          settings.profileName = pn;
          save();
        }
        if (pn && !isPlaceholderName(pn) && isNameConfirmed() && settings.nameAuto && pn !== settings.name) {
          settings.name = pn;
          save();
          const box = root.getElementById("name");
          if (box && root.activeElement !== box) box.value = pn;
          if (inRoom() && S.conn === "connected") {
            send({ t: "profile", avatar: myAvatar(), name: pn });
            note("name follows your Stremio profile → sent to the room");
          }
        }
        if (inRoom() && S.conn === "connected" && settings.active) {
          settings.active.at = Date.now();
          const snap = nl ? nl.snapshot() : null;
          if (snap) snap.savedAt = Date.now();
          settings.active.snap = snap;
          if (snap && S.session.code) keepHosted(S.session.code, snap.rememberHost ? snap : null);
          save();
        }
        render();
      }, 1e3);
      let fresh = true;
      try {
        fresh = !sessionStorage.getItem("stremiosync:alive");
        sessionStorage.setItem("stremiosync:alive", "1");
      } catch (e) {
      }
      const a = settings.active;
      const maxAge = fresh ? settings.leaveOnClose ? -1 : 6 * 3600 * 1e3 : 6e4;
      if (a && (a.url || a.nostr) && a.code && Date.now() - a.at < maxAge) {
        log.info("rejoining the room after " + (fresh ? "a restart" : "a reload"));
        if (a.nostr) startSession(Object.assign(nostrSession(a.code, a.relays), { snap: a.snap || null }));
        else startSession({ url: a.url, label: a.label, code: a.code, slot: a.slot });
      } else if (a) {
        settings.active = null;
        save();
      }
      joinFromLink();
      onGlobal(window, "hashchange", () => {
        if (!alive) return;
        syncDock();
        applyCustomAvatarToStremioUI();
        render();
        joinFromLink();
      });
      syncWatchPollTimer();
      Friends.start();
      log.info("loaded");
    }
    window.StremioSyncDebug = () => ({
      conn: S.conn,
      connMsg: S.connMsg,
      room: S.room ? roomCode() : null,
      you: S.you,
      host: isHost(),
      log: timeline.slice(),
      isHost: isHost(),
      profileName: {
        using: settings.name,
        followsProfile: settings.nameAuto,
        lastSeen: nameSeen.name,
        where: nameSeen.spot,
        secondsAgo: nameSeen.at ? Math.round((Date.now() - nameSeen.at) / 1e3) : null,
        skipped: nameSeen.skipped,
        spotsNow: document.querySelectorAll(PROFILE_NAME_SPOTS).length,
        pluginBuild: "profile-name-2"
      },
      myPicture: { detected: readAvatar(), remembered: settings.avatar, inRoom: (S.room && S.room.members || []).filter((m) => m.id === S.you).map((m) => m.avatar)[0] },
      members: (S.room && S.room.members || []).map((m) => m.name + (m.id === S.you ? " (you)" : "") + (m.host ? " (host)" : "")),
      roomVersion: roomRv,
      traffic: nl && nl.traffic ? nl.traffic() : null,
      waitingFor: waitIds().map((id) => {
        const m = (S.room && S.room.members || []).find((x) => x.id === id);
        return m ? m.name + (id === S.you ? " (you)" : "") : id;
      }),
      transport: viaNostr() ? "nostr" : S.session ? "server" : null,
      cantOpen: cantOpen ? cantOpen.key : null,
      hostingNostr: !!(nl && nl.hosting()),
      relays: nl ? nl.relays() : null,
      mode: S.room && S.room.mode,
      rules: S.room && { pauseWhen: S.room.pauseWhen, wait: S.room.wait, maxDiff: S.room.maxDiff, catchupAt: S.room.catchupAt, aheadAt: S.room.aheadAt, rememberHost: S.room.rememberHost },
      away: awayInfo(),
      hostLocked: hostLocked(),
      roomKey: S.room && S.room.media && S.room.media.key,
      roomTitle: S.room && S.room.media && S.room.media.title,
      myKey: curKey,
      sameMedia: sameMedia(),
      gap: +measuredGap().toFixed(2),
      rs: S.rs,
      source: { mine: mySrc.prints, host: S.room && S.room.media && S.room.media.src, sameFile: sameFileAsHost() },
      clock: clock.info(),
      rtt: S.rtt,
      player: (getVideo(), playerKind),
      file: (() => {
        const v = getVideo();
        return openFile(v) || (v && v.duration > 0 ? { bytes: null, dur: v.duration } : null);
      })(),
      playerTime: (() => {
        const v = getVideo();
        return v ? Math.round(v.currentTime * 10) / 10 : null;
      })(),
      visit: { title: visit.key, joinedRoomTitle: visit.joined, hostSettled: visit.settled, secondsIn: Math.round((Date.now() - visit.since) / 1e3) }
    });
    if (document.body) init();
    else onGlobal(document, "DOMContentLoaded", init);
  })();
})();
/*! Bundled license information:

@noble/hashes/utils.js:
  (*! noble-hashes - MIT License (c) 2022 Paul Miller (paulmillr.com) *)

@noble/curves/utils.js:
@noble/curves/abstract/modular.js:
@noble/curves/abstract/curve.js:
@noble/curves/abstract/weierstrass.js:
@noble/curves/secp256k1.js:
  (*! noble-curves - MIT License (c) 2022 Paul Miller (paulmillr.com) *)

@noble/ciphers/utils.js:
  (*! noble-ciphers - MIT License (c) 2023 Paul Miller (paulmillr.com) *)

@scure/base/index.js:
  (*! scure-base - MIT License (c) 2022 Paul Miller (paulmillr.com) *)
*/
