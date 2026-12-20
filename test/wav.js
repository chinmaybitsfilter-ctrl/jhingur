// node test/wav.js out.wav "message" [snr dB]   Writes a message as if recorded in a noisy room.
const fs = require('fs'), JG = require('../js/modem.js'); require('../js/mesh.js'); require('../js/air.js');
const [out, text, snr = '0'] = process.argv.slice(2), A = JG.air, R = 48000, r = A.rng(5);
let x = A.speaker(JG.modulate(1, JG.pack({ kind: 1, id: 777, hops: 1, from: 'Ravi', text }), R), R); const s = A.rms(x);
const y = new Float32Array(x.length + 4 * R); y.set(x, 1.5 * R); const z = A.echoes(y, R, { time: .5, level: 1 }, r), n = s / 10 ** (+snr / 20) * Math.sqrt(3);
let pk = 0; for (let i = 0; i < z.length; i++) { z[i] += n * A.gauss(r); pk = Math.max(pk, Math.abs(z[i])); }
const b = Buffer.alloc(44 + 2 * z.length); b.write('RIFF', 0); b.writeUInt32LE(36 + 2 * z.length, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(R, 24); b.writeUInt32LE(2 * R, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(2 * z.length, 40);
z.forEach((v, i) => b.writeInt16LE(Math.round(v / pk * 20000), 44 + 2 * i)); fs.writeFileSync(out, b);
