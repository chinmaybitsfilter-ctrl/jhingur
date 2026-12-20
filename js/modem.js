/* Jhingur modem: bytes <-> sound.

   One byte is one chirp. A chirp is two notes at once, and each note is one of 16,
   so together they carry 4 + 4 bits. Chirps rotate through three pitch bands, so the
   echo of one chirp never lands on top of the next. Reed-Solomon parity repairs
   chirps that were lost, and a CRC rejects anything that is still wrong.

   Frame: [call: up-down sweep] [gap] [header 2 + 4 parity] [body + parity]        */
(function (root) {
'use strict';

/* ---------- Reed-Solomon over GF(256) ---------- */
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0;
const inv = a => EXP[255 - LOG[a]];
const pow = (a, n) => EXP[((LOG[a] * n) % 255 + 255) % 255];
// Polynomials are stored with the highest power first.
const pmul = (p, q) => { const r = new Uint8Array(p.length + q.length - 1); p.forEach((a, i) => q.forEach((b, j) => { r[i + j] ^= mul(a, b); })); return r; };
const peval = (p, x) => { let y = 0; for (const c of p) y = mul(y, x) ^ c; return y; };
const GEN = {};
const gen = n => GEN[n] || (GEN[n] = Array.from({ length: n }, (_, i) => i).reduce((g, i) => pmul(g, Uint8Array.of(1, EXP[i])), Uint8Array.of(1)));

function rsEncode(data, n) {
  const out = new Uint8Array(data.length + n), g = gen(n); out.set(data);
  for (let i = 0; i < data.length; i++) { const c = out[i]; if (c) for (let j = 1; j < g.length; j++) out[i + j] ^= mul(g[j], c); }
  out.set(data); return out;
}
/* Fixes e errors and f known-bad positions as long as 2e + f <= n. Returns null if it cannot. */
function rsDecode(msg, n, erased) {
  msg = Uint8Array.from(msg); erased = erased || [];
  if (erased.length > n) return null;
  const N = msg.length, synd = m => Array.from({ length: n }, (_, i) => peval(m, EXP[i]));
  const S = synd(msg);
  if (S.every(s => !s)) return { data: msg.slice(0, N - n), fixed: 0 };
  // Berlekamp-Massey, started from the erasure locator. Here the lowest power comes first.
  let L = erased.length, loc = [1];
  for (const p of erased) { const X = EXP[N - 1 - p], nx = loc.concat(0); for (let i = 0; i < loc.length; i++) nx[i + 1] ^= mul(loc[i], X); loc = nx; }
  let B = loc.slice(), b = 1, m = 1;
  for (let r = erased.length; r < n; r++) {
    let d = S[r]; for (let i = 1; i < loc.length; i++) if (r - i >= 0) d ^= mul(loc[i], S[r - i]);
    if (!d) { m++; continue; }
    const t = loc.slice(), q = mul(d, inv(b));
    while (loc.length < B.length + m) loc.push(0);
    for (let i = 0; i < B.length; i++) loc[i + m] ^= mul(q, B[i]);
    if (2 * L <= r + erased.length) { L = r + 1 + erased.length - L; B = t; b = d; m = 1; } else m++;
  }
  while (loc.length > 1 && !loc[loc.length - 1]) loc.pop();
  const deg = loc.length - 1, lowEval = (p, x) => { let y = 0; for (let i = p.length - 1; i >= 0; i--) y = mul(y, x) ^ p[i]; return y; };
  if (!deg || 2 * (deg - erased.length) + erased.length > n) return null;
  const om = Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j <= Math.min(i, deg); j++) om[i] ^= mul(loc[j], S[i - j]);
  let found = 0;
  for (let p = 0; p < N; p++) {
    const X = EXP[(N - 1 - p) % 255], Xi = inv(X); if (lowEval(loc, Xi)) continue;
    let dv = 0; for (let i = 1; i <= deg; i += 2) dv ^= mul(loc[i], pow(Xi, i - 1));
    if (!dv) return null;
    msg[p] ^= mul(X, mul(lowEval(om, Xi), inv(dv))); found++;
  }
  if (found !== deg || synd(msg).some(s => s)) return null;
  return { data: msg.slice(0, N - n), fixed: found };
}
function crc16(bytes) { let c = 0xffff; for (const b of bytes) { c ^= b << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? (c << 1 ^ 0x1021) & 0xffff : c << 1 & 0xffff; } return c; }

/* ---------- FFT ---------- */
const plans = {};
function plan(n) {
  if (plans[n]) return plans[n];
  const c = new Float64Array(n / 2), s = new Float64Array(n / 2), rev = new Uint32Array(n), bits = Math.log2(n);
  for (let i = 0; i < n / 2; i++) { c[i] = Math.cos(2 * Math.PI * i / n); s[i] = Math.sin(2 * Math.PI * i / n); }
  for (let i = 0; i < n; i++) rev[i] = rev[i >> 1] >> 1 | (i & 1) << bits - 1;
  return plans[n] = { c, s, rev };
}
function fft(re, im, dir) {            // dir -1 forward, 1 inverse (not scaled)
  const n = re.length, { c, s, rev } = plan(n);
  for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1, st = n / len;
    for (let i = 0; i < n; i += len) for (let k = 0, t = 0; k < h; k++, t += st) {
      const wr = c[t], wi = dir * s[t], a = i + k, b = a + h, xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
      re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
    }
  }
}

/* ---------- waveform ---------- */
const F0 = 1500, DF = 46.875, SYM = 0.064, WIN = 2 / DF, SKIP = 0.014, SWEEP = 0.12, GAP = 0.04, HEAD = 6, F1 = F0 + 96 * DF;
const note = (hop, hi, v) => F0 + DF * ((hop % 3) * 32 + (hi ? 16 : 0) + v);
const parity = len => Math.max(10, 2 * Math.ceil(len * 0.22));
const seconds = len => 2 * SWEEP + GAP + SYM * (HEAD + len + parity(len));

function sweep(rate) {
  const n = Math.round(SWEEP * rate), k = (F1 - F0) / SWEEP, out = new Float32Array(2 * n);
  for (let i = 0; i < n; i++) {
    const t = i / rate, w = Math.min(1, i / n * 12, (n - i) / n * 12);
    out[i] = w * Math.sin(2 * Math.PI * (F0 * t + k * t * t / 2)); out[n + i] = w * Math.sin(2 * Math.PI * (F1 * t - k * t * t / 2));
  }
  return out;
}
function frame(kind, body) {           // body: bytes, at most 180
  const len = body.length + 2, full = new Uint8Array(len), head = Uint8Array.of(0xa0 | kind & 15, len);
  full.set(body); const c = crc16([...head, ...body]); full[len - 2] = c >> 8; full[len - 1] = c & 255;
  const h = rsEncode(head, 4), b = rsEncode(full, parity(len)), out = new Uint8Array(h.length + b.length);
  out.set(h); out.set(b, h.length); return out;
}
function modulate(kind, body, rate) {
  const bytes = frame(kind, body), pre = sweep(rate), at = pre.length + Math.round(GAP * rate), n = SYM * rate;
  const out = new Float32Array(Math.ceil(at + bytes.length * n + 0.05 * rate)), edge = 0.007 * rate;
  out.set(pre.map(v => v * 0.85));
  bytes.forEach((b, s) => {
    const i0 = Math.round(at + s * n), i1 = Math.round(at + (s + 1) * n), wa = 2 * Math.PI * note(s, 0, b >> 4) / rate, wb = 2 * Math.PI * note(s, 1, b & 15) / rate;
    for (let i = i0; i < i1; i++) { const j = i - i0, e = Math.min(1, j / edge, (i1 - i) / edge), w = e * e * (3 - 2 * e); out[i] = w * 0.45 * (Math.sin(wa * j) + Math.sin(wb * j)); }
  });
  return out;
}

/* ---------- receiver ---------- */
class Receiver {
  constructor(rate, onFrame, onCall) {
    this.rate = rate; this.onFrame = onFrame; this.onCall = onCall || (() => {});
    const tpl = sweep(rate), L = this.L = tpl.length; let F = 1024; while (F < 2.4 * L) F *= 2; this.F = F; this.step = F - L;
    const re = new Float64Array(F), im = new Float64Array(F); let e = 0;
    for (let i = 0; i < L; i++) { re[i] = tpl[i]; e += tpl[i] * tpl[i]; }
    fft(re, im, -1); this.tr = re; this.ti = im; this.te = Math.sqrt(2 * e);
    this.lo = Math.floor((F0 - 80) / rate * F); this.hi = Math.ceil((F1 + 80) / rate * F);
    this.cap = Math.ceil(26 * rate); this.buf = new Float32Array(this.cap); this.n = 0; this.pos = 0; this.calls = []; this.last = -1e9;
    this.W = Math.round(WIN * rate); this.hann = Float32Array.from({ length: this.W }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / this.W));
  }
  get busy() { return this.calls.some(c => c.need); }
  push(x) {
    for (let i = 0; i < x.length; i++) this.buf[(this.n + i) % this.cap] = x[i];
    this.n += x.length;
    while (this.n - this.pos >= this.F) { this.search(); this.pos += this.step; }
    this.work();
  }
  flush() { this.push(new Float32Array(this.F + this.step)); }
  /* Matched filter: how much does each moment look like the call? 0 is nothing, 1 is identical. */
  search() {
    const { F, L } = this, re = new Float64Array(F), im = new Float64Array(F);
    for (let i = 0; i < F; i++) re[i] = this.buf[(this.pos + i) % this.cap];
    fft(re, im, -1);
    const cr = new Float64Array(F), ci = new Float64Array(F);
    for (let k = 0; k < F; k++) if (k < this.lo || k > this.hi) re[k] = im[k] = 0;
    for (let k = this.lo; k <= this.hi; k++) { cr[k] = re[k] * this.tr[k] + im[k] * this.ti[k]; ci[k] = im[k] * this.tr[k] - re[k] * this.ti[k]; }
    fft(re, im, 1); fft(cr, ci, 1);
    let e = 0; for (let i = 0; i < L; i++) e += re[i] * re[i] + im[i] * im[i];
    const sc = new Float32Array(this.step);
    for (let t = 0; t < this.step; t++) {
      sc[t] = e > 1e-9 * F ? Math.hypot(cr[t], ci[t]) / (Math.sqrt(e) * this.te) * Math.SQRT2 : 0;
      e += re[t + L] ** 2 + im[t + L] ** 2 - re[t] ** 2 - im[t] ** 2;
    }
    const near = Math.round(0.03 * this.rate);
    for (let t = 0; t < this.step; t++) {
      if (sc[t] < 0.15) continue;
      let m = t; for (let i = t; i < Math.min(this.step, t + 2 * near); i++) if (sc[i] > sc[m]) m = i;
      let first = m; for (let i = Math.max(0, m - near); i < m; i++) if (sc[i] > 0.6 * sc[m] && sc[i] >= (sc[i - 1] || 0) && sc[i] >= sc[i + 1]) { first = i; break; }
      const at = this.pos + first, c = { at, score: sc[m] }, twin = this.calls.find(o => Math.abs(o.at - at) < near);
      if (twin) { if (!twin.need && c.score > twin.score) Object.assign(twin, c); } else if (this.calls.length < 12) this.calls.push(c);
      t = m + near;
    }
  }
  /* Read one chirp: the loudest note in each half, and how clearly it won. */
  chirp(start, s) {
    const i0 = Math.round(start + (s * SYM + SKIP) * this.rate), out = { v: 0, conf: 9 };
    for (let hi = 0; hi < 2; hi++) {
      let best = 0, second = 1e-12, arg = 0;
      for (let v = 0; v < 16; v++) {
        const w = 2 * Math.cos(2 * Math.PI * note(s, hi, v) / this.rate); let a = 0, b = 0;
        for (let i = 0; i < this.W; i++) { const t = this.hann[i] * this.buf[(i0 + i) % this.cap] + w * a - b; b = a; a = t; }
        const p = a * a + b * b - w * a * b;
        if (p > best) { second = Math.max(second, best); best = p; arg = v; } else if (p > second) second = p;
      }
      out.v = out.v << 4 | arg; out.conf = Math.min(out.conf, Math.sqrt(best / second));
    }
    return out;
  }
  work() {
    const R = this.rate, shifts = [0, 0.005, -0.005, 0.011, -0.011];
    this.calls = this.calls.filter(c => {
      const base = c.at + this.L + GAP * R, end = n => base + (n * SYM + 0.02) * R;
      if (!c.need) {
        if (this.n < end(HEAD)) return true;
        for (const d of shifts) {
          const h = []; for (let s = 0; s < HEAD; s++) h.push(this.chirp(base + d * R, s));
          const bytes = h.map(x => x.v), weak = h.map((x, i) => [x.conf, i]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
          const r = rsDecode(bytes, 4) || rsDecode(bytes, 4, weak.slice(0, 2));
          if (r && (r.data[0] & 0xf0) === 0xa0 && r.data[1] >= 8 && r.data[1] <= 182) { c.kind = r.data[0] & 15; c.len = r.data[1]; c.need = HEAD + c.len + parity(c.len); c.d = d; break; }
        }
        if (!c.need) return false;
        this.onCall({ seconds: c.need * SYM, score: c.score });
      }
      if (this.n < end(c.need)) return true;
      const n = parity(c.len);
      for (const d of [c.d, ...shifts.filter(x => x !== c.d)]) {
        const got = []; for (let s = HEAD; s < c.need; s++) got.push(this.chirp(base + d * R, s));
        const bytes = got.map(x => x.v), weak = got.map((x, i) => [x.conf, i]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
        for (const f of [0, 0.25, 0.5, 0.75, 0.9]) {
          const r = rsDecode(bytes, n, weak.slice(0, Math.floor(n * f))); if (!r) continue;
          const body = r.data.slice(0, -2), crc = r.data[c.len - 2] << 8 | r.data[c.len - 1];
          if (crc16([0xa0 | c.kind, c.len, ...body]) !== crc) continue;
          const fixed = rsEncode(r.data, n).reduce((k, b, i) => k + (b !== bytes[i]), 0);
          this.onFrame({ kind: c.kind, body, fixed, total: bytes.length, at: c.at / R, score: c.score }); return false;
        }
      }
      this.onFrame({ lost: true, at: c.at / R }); return false;
    });
  }
}
root.JG = Object.assign(root.JG || {}, { rsEncode, rsDecode, crc16, frame, modulate, seconds, note, Receiver, SYM, HEAD, SWEEP, GAP, F0, F1 });
if (typeof module !== 'undefined') module.exports = root.JG;
})(typeof globalThis !== 'undefined' ? globalThis : this);
