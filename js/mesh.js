/* Jhingur mesh: what a message contains, and who should sing it on. */
(function (root) {
'use strict';
const KINDS = ['Note', 'Need help', 'Safe'], MAXHOP = 5, MAXTEXT = 120;
const enc = new TextEncoder(), dec = new TextDecoder();
function clip(s, n) { let out = ''; for (const c of s) { if (enc.encode(out + c).length > n) break; out += c; } return out; }

/* Body: id (3 bytes), hops so far, name length, name, text */
function pack(m) {
  const name = enc.encode(clip(m.from || '', 16)), text = enc.encode(clip(m.text, MAXTEXT)), b = new Uint8Array(5 + name.length + text.length);
  b.set([m.id >> 16 & 255, m.id >> 8 & 255, m.id & 255, m.hops, name.length]); b.set(name, 5); b.set(text, 5 + name.length); return b;
}
function unpack(kind, b) {
  if (b.length < 5 || 5 + b[4] > b.length) return null;
  return { kind: kind < KINDS.length ? kind : 0, id: b[0] << 16 | b[1] << 8 | b[2], hops: b[3], from: dec.decode(b.slice(5, 5 + b[4])), text: dec.decode(b.slice(5 + b[4])) };
}

/* One phone. The host supplies wait(fn, seconds), sing(message) and busy(), so the same
   rules run on a real phone and in the field demo. */
class Phone {
  constructor(host, random) { this.host = host; this.random = random || Math.random; this.seen = new Map(); this.relay = true; this.repeats = 2; }
  send(kind, from, text) {
    const m = { kind, from, text: clip(text, MAXTEXT), id: Math.floor(this.random() * 0xffffff) + 1 & 0xffffff, hops: 0 };
    const s = { m, mine: true, copies: 0, passed: false, sung: 0 }; this.seen.set(m.id, s);
    this.sing(s, m); return m;
  }
  sing(s, m) {
    // Listen before singing. If someone else is mid-song, wait a little and look again.
    if (this.host.busy()) return this.host.wait(() => this.sing(s, m), 0.4 + this.random() * 0.8);
    if (!s.mine && s.copies >= 2) { s.skipped = true; return; }        // the neighbours already covered it
    s.sung++; const secs = this.host.sing(m) || 0;
    // If nobody passes our own message on, try again.
    if (s.mine && s.sung <= this.repeats) this.host.wait(() => { if (!s.passed && !s.stop) this.sing(s, m); }, secs * 2.6 + 3 + this.random() * 2);
  }
  /* Returns 'new', 'passed' (our own message came back) or 'repeat'. */
  hear(m) {
    const s = this.seen.get(m.id);
    if (s) {
      if (s.mine) { if (m.hops > 0 && !s.passed) { s.passed = true; return 'passed'; } return 'repeat'; }
      s.copies++; return 'repeat';
    }
    const n = { m, mine: false, copies: 0, sung: 0 }; this.seen.set(m.id, n);
    if (this.relay && m.hops < MAXHOP) this.host.wait(() => this.sing(n, { ...m, hops: m.hops + 1 }), 0.3 + this.random() * 2.2);
    return 'new';
  }
}
root.JG = Object.assign(root.JG || {}, { KINDS, MAXHOP, MAXTEXT, clip, pack, unpack, Phone, bytes: s => enc.encode(s).length });
if (typeof module !== 'undefined') module.exports = root.JG;
})(typeof globalThis !== 'undefined' ? globalThis : this);
