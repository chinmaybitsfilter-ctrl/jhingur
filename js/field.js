/* The field demo. Every cricket is a Phone from mesh.js. Their songs are real modem
   audio, mixed with distance, echo and noise, and decoded by the real receiver. */
{
const $ = id => document.getElementById(id), A = JG.air, RATE = 16000, NEED = -9.5;
const field = $('field'), rnd = A.rng(Date.now());
const BUG = '<svg viewBox="0 0 74 50" aria-hidden="true"><path class="a" d="M60 20C66 8 72 4 80 0M58 18C60 8 62 2 68-6"/><path class="l" d="M30 32 20 12 8 46M42 34l6 12M50 33l9 12"/><path d="M8 30C18 18 46 14 60 20c8 3 8 14 0 16-16 5-40 4-52-6z"/><path class="w" d="M6 24C18 10 40 10 50 18 40 26 20 30 6 24z"/><circle cx="60" cy="25" r="2.4" fill="#06180f" stroke="none"/></svg>';
const bugs = [['Asha', .09, .50], ['Ravi', .27, .72], ['Meena', .33, .24], ['Imran', .50, .50], ['Tara', .66, .80], ['Joseph', .70, .20], ['Kiran', .84, .52], ['Noor', .95, .86]]
  .map(([name, x, y], i) => ({ name, x, y, i, ppm: (rnd() - .5) * 120, state: '', hops: null }));
let range = 27, speed = 1, now = 0, from = bugs[0], songs = [], waits = [], jobs = [], cur = null, running = false, ctx = null;

/* ---------- geometry ---------- */
const world = () => { const w = field.clientWidth, h = field.clientHeight, W = 62; return { w, h, W, H: W * h / w / .62 }; };
const dist = (a, b) => { const g = world(); return Math.max(1.5, Math.hypot((a.x - b.x) * g.W, (a.y - b.y) * g.H)); };
const snr = d => NEED + 20 * Math.log10(range / d);

/* ---------- drawing ---------- */
field.innerHTML = '<div id="rings"></div>' + bugs.map(b => `<button class="bug" data-i="${b.i}">${BUG}<span></span></button>`).join('');
const els = [...field.querySelectorAll('.bug')];
function paint() {
  const g = world(), rw = range / g.W * 200, rh = range / g.H * 200;
  const at = b => `left:${b.x * 100}%;top:${b.y * 100}%;width:${rw}%;height:${rh}%`;
  const sig = songs.map(s => s.b.i).join() + '|' + range + '|' + from.i + '|' + [from, ...songs.map(s => s.b)].map(b => b.x.toFixed(3) + b.y.toFixed(3)).join() + g.w;
  if (paint.sig !== sig) { paint.sig = sig; $('rings').innerHTML = songs.length ? songs.map(s => '<div>' + `<div class="wave" style="${at(s.b)}"></div>`.repeat(3) + '</div>').join('') : `<div class="ring" style="${at(from)}"></div>`; }
  bugs.forEach((b, i) => {
    const e = els[i], sing = songs.some(s => s.b === b);
    e.style.left = b.x * 100 + '%'; e.style.top = b.y * 100 + '%'; e.style.zIndex = Math.round(b.y * 100);
    e.className = 'bug' + (b === from ? ' from' : '') + (sing ? ' sing' : b.hops !== null ? ' has' : '');
    const t = b.name + (b === from ? ' (sender)' : b.hops !== null ? `, ${b.hops} hop${b.hops > 1 ? 's' : ''}` : '');
    if (e.lastChild.textContent !== t) e.lastChild.textContent = t;
  });
}
const tell = t => { if ($('news').textContent !== t) $('news').textContent = t; };
function news() {
  const got = bugs.filter(b => b !== from && b.hops !== null), far = Math.max(0, ...got.map(b => b.hops)), all = bugs.length - 1;
  const sing = songs.map(s => s.b.name).join(' and ');
  if (!cur) return tell('Tap a cricket to make it the sender, or drag one to move it. The dashed line is how far its song carries.');
  const reach = got.length ? `${got.length} of ${all} have it, up to ${far} hop${far > 1 ? 's' : ''} away.` : 'Nobody has it yet.';
  tell(running ? `${sing ? sing + (songs.length > 1 ? ' are' : ' is') + ' singing. ' : 'Listening. '}${reach}` : got.length === all ? `Delivered to all ${all}, up to ${far} hops away. One phone alone reached only ${bugs.filter(b => b.hops === 1).length}.` : `${reach} The rest are out of earshot. Drag a cricket into the gap and sing again.`);
}

/* ---------- simulation ---------- */
function makePhones() {
  bugs.forEach(b => {
    b.hops = null;
    b.phone = new JG.Phone({
      busy: () => songs.some(s => s.b === b || snr(dist(s.b, b)) > NEED - 3),
      wait: (f, s) => waits.push({ t: now + s, f }),
      sing: m => {
        const x = JG.modulate(m.kind, JG.pack(m), RATE); songs.push({ b, m, x, t0: now, t1: now + x.length / RATE });
        if (speed === 1) play(x); return x.length / RATE;
      }
    }, rnd);
    b.phone.repeats = 1;
  });
}
function play(x) {
  if (!ctx) return; const buf = ctx.createBuffer(1, x.length, RATE); buf.copyToChannel(x, 0);
  const s = ctx.createBufferSource(), g = ctx.createGain(); g.gain.value = .22; s.buffer = buf; s.connect(g).connect(ctx.destination); s.start(); play.on = (play.on || []).concat(s);
}
const hush = () => { (play.on || []).forEach(s => { try { s.stop(); } catch (e) {} }); play.on = []; };
/* What b hears of song s: every overlapping song, weakened by distance, plus noise. */
function listen(s, b, all) {
  const pad = Math.round(.25 * RATE), y = new Float32Array(s.x.length + 2 * pad), lvl = A.rms(s.x);
  for (const o of all) { const g = 1 / dist(o.b, b), k = Math.round((o.t0 - s.t0) * RATE) + pad; for (let i = Math.max(0, -k); i < o.x.length && i + k < y.length; i++) y[i + k] += g * o.x[i]; }
  let z = A.echoes(y, RATE, { time: .2, level: .25 }, rnd); const n = lvl / range / 10 ** (NEED / 20);
  for (let i = 0; i < z.length; i++) z[i] += n * A.gauss(rnd);
  z = A.drift(z, b.ppm); let got = false;
  const rx = new JG.Receiver(RATE, f => { if (f.lost) return; const m = JG.unpack(f.kind, f.body); if (m && m.id === s.m.id && m.hops === s.m.hops) got = true; });
  rx.push(z); rx.flush(); return got;
}
let last = 0;
function frame(t) {
  const dt = Math.min(.1, (t - last) / 1000 || 0); last = t;
  if (running) {
    if (!jobs.length) now += dt * speed;
    for (const s of songs.filter(s => s.t1 <= now)) {
      const all = songs.concat(frame.past || []).filter(o => o.t1 > s.t0 && o.t0 < s.t1);
      for (const b of bugs) if (b !== s.b && dist(s.b, b) < range * 1.5 && !all.some(o => o.b === b)) jobs.push({ s, b, all });
      songs = songs.filter(o => o !== s); frame.past = (frame.past || []).filter(o => o.t1 > now - 15).concat(s);
    }
    const j = jobs.shift();
    if (j && listen(j.s, j.b, j.all) && j.b.phone.hear(j.s.m) === 'new') j.b.hops = j.s.m.hops + 1;
    if (!jobs.length) { const due = waits.filter(w => w.t <= now); waits = waits.filter(w => w.t > now); due.forEach(w => w.f()); }
    const pend = bugs.some(b => b.phone.seen.size && [...b.phone.seen.values()].some(s => !s.mine && !s.sung && !s.skipped && s.m.hops < JG.MAXHOP)) || (from.phone.seen.size && [...from.phone.seen.values()].some(s => !s.passed && s.sung <= from.phone.repeats));
    if (!songs.length && !jobs.length && !pend) running = false;
  }
  paint(); news(); requestAnimationFrame(frame);
}
function reset() { hush(); songs = []; waits = []; jobs = []; frame.past = []; running = false; cur = null; makePhones(); }
function start() {
  const text = $('dtext').value.trim(); if (!text) return $('dtext').focus();
  reset(); now = 0;
  if (speed === 1) { try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); ctx.resume(); } catch (e) {} }
  cur = from.phone.send(1, from.name, text); running = true;
}
$('dsend').onclick = start; $('dtext').onkeydown = e => { if (e.key === 'Enter') start(); };
const seg = (id, f) => { $(id).onclick = e => { const b = e.target.closest('button'); if (!b) return; [...$(id).children].forEach(c => c.setAttribute('aria-pressed', c === b)); f(+b.dataset.v); }; };
seg('noise', v => { range = v; if (!running) reset(); }); seg('speed', v => { speed = v; if (v > 1) hush(); });

/* Tap to choose the sender, drag to move, or use the arrow keys. */
els.forEach((e, i) => {
  const b = bugs[i]; let d = null;
  e.onpointerdown = p => { d = { x: p.clientX, y: p.clientY, bx: b.x, by: b.y, moved: false }; e.setPointerCapture(p.pointerId); };
  e.onpointermove = p => { if (!d) return; const dx = p.clientX - d.x, dy = p.clientY - d.y; if (Math.hypot(dx, dy) > 5) d.moved = true; if (d.moved) put(b, d.bx + dx / field.clientWidth, d.by + dy / field.clientHeight); };
  e.onpointerup = e.onpointercancel = () => { if (d && d.moved) e.dataset.drag = 1; d = null; };
  e.onclick = () => { if (e.dataset.drag) { delete e.dataset.drag; return; } if (b !== from) { from = b; reset(); } };
  e.onkeydown = k => { const v = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k.key]; if (v) { k.preventDefault(); put(b, b.x + v[0] * .02, b.y + v[1] * .03); } };
});
const put = (b, x, y) => { b.x = Math.max(.05, Math.min(.95, x)); b.y = Math.max(.16, Math.min(.94, y)); if (!running && cur) reset(); };

/* ---------- scenery ---------- */
const s = A.rng(4);
$('stars').innerHTML = Array.from({ length: 46 }, () => `<circle cx="${(s() * 1200).toFixed(0)}" cy="${(s() * 200).toFixed(0)}" r="${(.7 + s() * 1.2).toFixed(1)}" opacity="${(.3 + s() * .6).toFixed(2)}"/>`).join('');
$('grass').innerHTML = Array.from({ length: 230 }, () => { const y = 310 + s() ** .8 * 450, k = (y - 280) / 480, x = s() * 1200, h = 10 + 34 * k, l = (s() - .5) * 22 * k; return [y, `<path stroke="${['#2b8054', '#154a32', '#3a9563'][Math.floor(s() * 3)]}" stroke-width="${(1 + 2.4 * k).toFixed(1)}" d="M${x.toFixed(0)} ${y.toFixed(0)}q${(l / 3).toFixed(0)} ${(-h * .6).toFixed(0)} ${l.toFixed(0)} ${(-h).toFixed(0)}"/>`]; }).sort((a, b) => a[0] - b[0]).map(x => x[1]).join('');
if (innerWidth < 700) [[.14, .34], [.42, .52], [.80, .24], [.82, .56], [.30, .74], [.50, .19], [.66, .77], [.20, .93]].forEach(([x, y], i) => { bugs[i].x = x; bugs[i].y = y; });
makePhones(); requestAnimationFrame(frame);
JG.field = { bugs, get running() { return running; }, get range() { return range; } };
}
