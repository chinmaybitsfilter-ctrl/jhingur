// node test/run.js
const assert = require('assert'), JG = require('../js/modem.js'); require('../js/mesh.js'); require('../js/air.js');
const A = JG.air; let n = 0;
const ok = (name, f) => { try { f(); n++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; } };
const TEXT = 'Bridge is out. Need water at the school.';

ok('Reed-Solomon repairs everything inside its limit', () => {
  const r = A.rng(1), I = k => Math.floor(r() * k);
  for (let t = 0; t < 3000; t++) {
    const len = 2 + I(150), p = 4 + 2 * I(20), data = Uint8Array.from({ length: len }, () => I(256)), code = JG.rsEncode(data, p), bad = code.slice();
    const f = I(p + 1), e = I(Math.floor((p - f) / 2) + 1), pos = [...code.keys()].sort(() => r() - 0.5).slice(0, e + f);
    pos.forEach(i => { bad[i] ^= 1 + I(255); });
    const out = JG.rsDecode(bad, p, pos.slice(0, f)); assert(out, `gave up: len ${len} p ${p} e ${e} f ${f}`); assert.deepEqual(out.data, data);
  }
});
function trial(opt, seed) {
  const r = A.rng(seed), rate = opt.rate || 16000, m = { kind: 1, id: 1000 + seed, hops: 2, from: 'Asha', text: opt.text || TEXT };
  let x = JG.modulate(m.kind, JG.pack(m), rate);
  if (opt.phone) x = A.speaker(x, rate); const s = A.rms(x);
  const pad = new Float32Array(x.length + Math.round((1.4 + r()) * rate)); pad.set(x, Math.round((0.2 + r() * 0.9) * rate)); x = A.echoes(pad, rate, opt.echo, r);
  if (opt.ppm) x = A.drift(x, opt.ppm);
  // SNR is measured over the whole band up to 8 kHz.
  const k = opt.snr === undefined ? 1e-5 : s / 10 ** (opt.snr / 20) * Math.sqrt(rate / 16000); for (let i = 0; i < x.length; i++) x[i] += k * A.gauss(r);
  let got = null; const rx = new JG.Receiver(rate, f => { if (!f.lost) got = JG.unpack(f.kind, f.body); });
  for (let i = 0; i < x.length; i += 1024) rx.push(x.subarray(i, i + 1024)); rx.flush();
  if (got) assert.deepEqual(got, m); return !!got;
}
const rateOf = (opt, N = 20) => { let k = 0; for (let i = 0; i < N; i++) k += trial(opt, i + 1); return k / N; };
module.exports = { trial, rateOf };
if (require.main === module) {
  for (const rate of [16000, 44100, 48000]) ok('clean at ' + rate, () => assert.equal(rateOf({ rate }, 4), 1));
  ok('Hindi and emoji survive', () => assert(trial({ text: 'पानी चाहिए 💧 school के पास' }, 3)));
  ok('longest message', () => assert(trial({ text: 'x'.repeat(120) }, 4)));
  const need = (name, opt, min) => ok(name, () => { const k = rateOf(opt); console.log('  ' + name.padEnd(46), (k * 100).toFixed(0) + '%'); assert(k >= min, k + ' < ' + min); });
  need('noise as loud as the signal', { snr: 0 }, 1);
  need('noise 10 dB louder', { snr: -10 }, 0.95);
  need('small room echo, cheap speaker', { echo: { time: 0.4, level: 1 }, phone: 1, snr: 10 }, 1);
  need('hall with echoes louder than the direct sound', { echo: { time: 0.9, level: 2 }, phone: 1, snr: 10 }, 0.9);
  need('clocks 200 ppm apart', { ppm: 200, snr: 5 }, 1);
  need('all of it at once', { echo: { time: 0.6, level: 1 }, phone: 1, snr: -3, ppm: -100 }, 0.9);
  ok('two minutes of loud noise never makes a message', () => {
    const r = A.rng(9); let k = 0; const rx = new JG.Receiver(16000, f => { if (!f.lost) k++; });
    for (let i = 0; i < 120 * 16; i++) rx.push(Float32Array.from({ length: 1000 }, () => A.gauss(r) * 0.3)); assert.equal(k, 0);
  });
  ok('mesh: relays once, hears its own echo, ignores repeats', () => {
    const q = [], sung = []; const host = { busy: () => false, wait: f => q.push(f), sing: m => { sung.push(m); return 1; } };
    const a = new JG.Phone(host, A.rng(1)), b = new JG.Phone(host, A.rng(2)), m = a.send(0, 'A', 'hi'); q.length = 0;
    assert.equal(b.hear(m), 'new'); assert.equal(b.hear(m), 'repeat'); q.shift()(); assert.equal(sung[1].hops, 1); assert.equal(a.hear(sung[1]), 'passed'); assert.equal(q.length, 0);
    const c = new JG.Phone(host, A.rng(3)); c.hear(m); c.hear(m); c.hear(m); q.shift()(); assert.equal(sung.length, 2);
    c.hear({ ...m, id: 5, hops: JG.MAXHOP }); assert.equal(q.length, 0);
  });
  console.log(n + ' checks passed');
}
