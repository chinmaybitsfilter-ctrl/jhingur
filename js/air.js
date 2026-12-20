/* Simulated air, used by the field demo and the tests: distance, echoes, noise,
   a small phone speaker, and two clocks that do not quite agree. */
(function (root) {
'use strict';
function rng(seed) { let h = seed | 0; return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
/* echo: {time: RT60 seconds, level: total echo energy relative to the direct sound} */
function echoes(x, rate, echo, r) {
  if (!echo || !echo.level) return x;
  const taps = []; let e = 0, t = 0.002 + r() * 0.004;
  while (t < echo.time && taps.length < 90) { const g = 10 ** (-3 * t / echo.time) * (r() < 0.5 ? -1 : 1) * (0.5 + r()); taps.push([Math.round(t * rate), g]); e += g * g; t += echo.time / 90 * (0.4 + 1.2 * r()); }
  const k = Math.sqrt(echo.level / e), y = Float32Array.from(x);
  for (const [d, g] of taps) for (let i = d; i < x.length; i++) y[i] += k * g * x[i - d];
  return y;
}
/* A cheap speaker: weak lows, weak highs, one resonance. */
function speaker(x, rate) {
  const y = new Float32Array(x.length), hp = Math.exp(-2 * Math.PI * 900 / rate), lp = 1 - Math.exp(-2 * Math.PI * 4200 / rate);
  const w = 2 * Math.PI * 2600 / rate, q = 0.96, a1 = 2 * q * Math.cos(w), a2 = -q * q; let h = 0, p = 0, l = 0, r1 = 0, r2 = 0;
  for (let i = 0; i < x.length; i++) { h = hp * (h + x[i] - p); p = x[i]; l += lp * (h - l); const r = 0.12 * l + a1 * r1 + a2 * r2; r2 = r1; r1 = r; y[i] = Math.tanh(l + 0.5 * r); }
  return y;
}
function drift(x, ppm) { const k = 1 + ppm / 1e6, y = new Float32Array(Math.floor(x.length / k) - 1); for (let i = 0; i < y.length; i++) { const t = i * k, j = Math.floor(t); y[i] = x[j] + (t - j) * (x[j + 1] - x[j]); } return y; }
const rms = x => Math.sqrt(x.reduce((a, b) => a + b * b, 0) / x.length);
root.JG = Object.assign(root.JG || {}, { air: { rng, gauss, echoes, speaker, drift, rms } });
if (typeof module !== 'undefined') module.exports = root.JG;
})(typeof globalThis !== 'undefined' ? globalThis : this);
