/* The real thing: microphone in, speaker out, message log. */
{
const $ = id => document.getElementById(id), KEY = 'jhingur-1';
const NIGHT = '#072018', MOON = '#eff3cf', BANDS = ['#f2e36b', '#7fe0a1', '#ff8a6b'];
let log = [], kind = 0, ctx = null, mic = null, rx = null, an = null, wake = null, songs = [], singing = 0, t0 = 0;
try { const s = JSON.parse(localStorage.getItem(KEY)) || {}; log = s.log || []; $('name').value = s.name || ''; $('relay').checked = s.relay !== false; } catch (e) {}
const store = () => { try { localStorage.setItem(KEY, JSON.stringify({ log: log.slice(0, 60), name: $('name').value, relay: $('relay').checked })); } catch (e) {} };
const state = t => { $('state').textContent = t; };
const audio = () => { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state !== 'running') ctx.resume(); return ctx; };

/* ---------- one phone on the mesh ---------- */
const phone = new JG.Phone({
  busy: () => !!(rx && rx.busy) || performance.now() < singing,
  wait: (f, s) => { const id = setTimeout(() => { f(); }, s * 1000); return id; },
  sing: m => {
    const c = audio(), x = JG.modulate(m.kind, JG.pack(m), c.sampleRate), buf = c.createBuffer(1, x.length, c.sampleRate), s = c.createBufferSource(), secs = x.length / c.sampleRate;
    buf.copyToChannel(x, 0); s.buffer = buf; s.connect(c.destination); if (an) s.connect(an); s.start(); songs.push(s);
    singing = performance.now() + secs * 1000; t0 = performance.now(); $('quiet').disabled = false;
    if (m.hops) state(`Singing on ${m.from || 'someone'}’s message.`); else state('Singing…');
    if (!m.hops) animate(secs);
    s.onended = () => { songs = songs.filter(o => o !== s); if (songs.length) return; singing = 0; $('quiet').disabled = true; if (phone.hushed) return; state(m.hops ? 'Passed it on.' : mic ? 'Sent. Waiting to hear someone pass it on.' : 'Sent. Start listening to find out if someone passes it on.'); };
    return secs;
  }
});
function received(f, quiet) {
  if (f.lost) return quiet || performance.now() < singing ? null : (state('Heard a message but could not read it. Move closer or turn the sender’s volume up.'), null);
  const m = JG.unpack(f.kind, f.body); if (!m) return null;
  const was = quiet ? (log.some(l => l.id === m.id) ? 'repeat' : 'new') : phone.hear(m);
  if (was === 'passed') { const l = log.find(l => l.id === m.id); if (l) l.passed = true; state('Someone passed your message on.'); }
  if (was === 'new' && !log.some(l => l.id === m.id)) { log.unshift({ ...m, at: Date.now(), fixed: f.fixed, total: f.total }); state(`New message from ${m.from || 'someone'}.`); if (navigator.vibrate) navigator.vibrate(m.kind === 1 ? [200, 100, 200] : 120); }
  else if (was !== 'passed' && quiet) state('You already have that message.');
  show(); store(); return m;
}
function show() {
  const ul = $('log'); ul.textContent = '';
  if (!log.length) { const li = document.createElement('li'); li.className = 'none'; li.textContent = 'Nothing yet. Messages you send or hear are kept on this phone only.'; ul.append(li); return; }
  for (const l of log) {
    const li = document.createElement('li'); li.className = `k${l.kind}${l.mine ? ' me' : ''}`;
    const add = (tag, cls, t) => { const e = document.createElement(tag); e.className = cls; e.textContent = t; li.append(e); };
    add('b', '', `${l.mine ? 'You' : l.from || 'Someone'}${l.kind ? ': ' + (l.kind === 1 ? 'need help' : 'safe') : ''}`); add('span', 't', l.text);
    const d = new Date(l.at), when = (d.toDateString() === new Date().toDateString() ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ', ') + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    add('small', '', when + (l.mine ? (l.passed ? ', passed on' : ', not passed on yet') : `, ${l.hops ? `${l.hops + 1} hops` : 'heard directly'}${l.fixed ? `, ${l.fixed} of ${l.total} chirps repaired` : ''}`));
    ul.append(li);
  }
}

/* ---------- listening ---------- */
async function listen() {
  if (mic) { mic.getTracks().forEach(t => t.stop()); mic = null; rx = null; an = null; if (wake) wake.release().catch(() => {}); wake = null; ui(); return state('Stopped listening.'); }
  const c = audio(); state('Asking for the microphone…');
  try {
    if (!navigator.mediaDevices) throw 0;
    // Phones normally filter out anything that is not speech. All of that has to be off.
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    if (!c.mic) { await c.audioWorklet.addModule('js/mic.js'); c.mic = true; }
  } catch (e) {
    if (mic) mic.getTracks().forEach(t => t.stop()); mic = null; ui();
    return state(window.top !== window ? 'The microphone is blocked inside this viewer. You can still send, and read recordings. To listen live, open the hosted version in your browser.' : 'No microphone. Allow it for this page in your browser settings, then try again.');
  }
  const src = c.createMediaStreamSource(mic), node = new AudioWorkletNode(c, 'mic'); an = c.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0; an.minDecibels = -105; an.maxDecibels = -25;
  rx = new JG.Receiver(c.sampleRate, f => received(f), q => { if (performance.now() >= singing) state(`Hearing a message, about ${Math.ceil(q.seconds)} seconds…`); });
  const mine = rx; node.port.onmessage = e => { if (rx === mine) rx.push(e.data); };
  const mute = c.createGain(); mute.gain.value = 0; src.connect(node).connect(mute).connect(c.destination); src.connect(an);
  if (navigator.wakeLock) navigator.wakeLock.request('screen').then(w => { wake = w; }, () => {});
  ui(); state('Listening.'); requestAnimationFrame(fall);
}
function ui() { $('ear').setAttribute('aria-pressed', !!mic); $('ear').lastChild.textContent = mic ? 'Listening' : 'Start listening'; $('hear').hidden = !mic; }
async function readFile(f) {
  state('Reading the recording…');
  try {
    const b = await audio().decodeAudioData(await f.arrayBuffer()), x = b.getChannelData(0); let k = 0, lost = 0;
    const r = new JG.Receiver(b.sampleRate, q => { if (q.lost) lost++; else if (received(q, true)) k++; });
    for (let i = 0; i < x.length; i += 65536) { r.push(x.subarray(i, i + 65536)); await new Promise(s => setTimeout(s)); } r.flush();
    if (!k) state(lost ? 'There is a message in there, but too damaged to read.' : 'No Jhingur message in that recording.');
  } catch (e) { state('This browser cannot open that file as audio.'); }
}

/* ---------- pictures ---------- */
function canvas(id) { const c = $(id), r = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * r), h = Math.round(c.clientHeight * r); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); return [g, c.clientWidth, c.clientHeight]; }
const Y = (f, h) => h - 10 - (f - JG.F0) / (JG.F1 - JG.F0) * (h - 20);
const message = () => ({ kind, from: $('name').value.trim(), text: $('text').value.trim(), id: 0x2f5a11, hops: 0 });
function score(pos) {
  const [g, w, h] = canvas('score'), m = message(); if (!m.text) m.text = $('text').placeholder;
  const b = JG.frame(m.kind, JG.pack(m)), pre = 2 * JG.SWEEP + JG.GAP, total = pre + b.length * JG.SYM, X = t => 14 + t / total * (w - 28);
  g.fillStyle = NIGHT; g.fillRect(0, 0, w, h); g.lineCap = 'round'; g.lineWidth = 4; g.strokeStyle = MOON;
  g.beginPath(); g.moveTo(X(0), Y(JG.F0, h)); g.lineTo(X(JG.SWEEP), Y(JG.F1, h)); g.lineTo(X(2 * JG.SWEEP), Y(JG.F0, h)); g.stroke();
  const sw = Math.max(1.5, (w - 28) / total * JG.SYM - 2), past = pos === undefined ? 1e9 : pos;
  b.forEach((v, s) => { const t = pre + s * JG.SYM; g.fillStyle = BANDS[s % 3]; g.globalAlpha = t <= past ? ($('text').value.trim() ? 1 : .4) : .28; for (const f of [JG.note(s, 0, v >> 4), JG.note(s, 1, v & 15)]) g.fillRect(X(t), Y(f, h) - 2, sw, 4); }); g.globalAlpha = 1;
  $('len').textContent = `${total.toFixed(1)} seconds, ${JG.bytes($('text').value)} of ${JG.MAXTEXT} bytes`;
}
function animate(secs) { const a = performance.now(); (function f() { const t = (performance.now() - a) / 1000; if (t > secs || !songs.length) return score(); score(t); requestAnimationFrame(f); })(); }
function fall() {
  if (!an) return; const [g, w, h] = canvas('fall'), c = $('fall'), r = c.width / w, d = fall.d = fall.d && fall.d.length === an.frequencyBinCount ? fall.d : new Uint8Array(an.frequencyBinCount);
  an.getByteFrequencyData(d); g.setTransform(1, 0, 0, 1, 0, 0); const step = Math.ceil(2 * r); g.drawImage(c, -step, 0); let top = 0;
  for (let y = 0; y < c.height; y += 2) { const f = JG.F0 + (c.height - y) / c.height * (JG.F1 - JG.F0), v = d[Math.round(f / ctx.sampleRate * an.fftSize)] / 255; top = Math.max(top, v); g.fillStyle = `rgb(${7 + 235 * v * v | 0},${32 + 200 * v | 0},${24 + 80 * v | 0})`; g.fillRect(c.width - step, y, step, 2); }
  const l = top > .95 ? 'Too loud, move back a little' : top < .08 ? 'Almost silent' : ''; if ($('lvl').textContent !== l) $('lvl').textContent = l;
  requestAnimationFrame(fall);
}

/* ---------- form ---------- */
$('quick').innerHTML = ['Need a doctor', 'Need water and food', 'Stuck, cannot move', 'All of us are fine'].map(t => `<button type="button">${t}</button>`).join('');
const pick = v => { kind = v; [...$('kinds').children].forEach(c => c.setAttribute('aria-pressed', +c.dataset.v === v)); score(); };
$('quick').onclick = e => { if (e.target.tagName !== 'BUTTON') return; $('text').value = e.target.textContent; pick(/fine/.test(e.target.textContent) ? 2 : 1); };
$('kinds').onclick = e => { if (e.target.dataset.v) pick(+e.target.dataset.v); };
$('text').oninput = () => { const t = $('text'), c = JG.clip(t.value, JG.MAXTEXT); if (c !== t.value) t.value = c; score(); };
$('name').oninput = () => { store(); score(); }; $('relay').onchange = () => { phone.relay = $('relay').checked; store(); }; phone.relay = $('relay').checked;
$('form').onsubmit = e => {
  e.preventDefault(); const m = message(); if (!m.text) { state('Write a message first.'); return $('text').focus(); }
  audio(); phone.hushed = false; phone.seen.forEach(s => { if (s.mine) s.stop = true; }); phone.repeats = mic ? 2 : 0;
  const sent = phone.send(kind, m.from, m.text); if (!singing) state('Waiting for a quiet moment…');
  log.unshift({ ...sent, mine: true, at: Date.now() }); show(); store();
};
$('quiet').onclick = () => { phone.hushed = true; phone.seen.forEach(s => { s.stop = true; }); songs.forEach(s => s.stop()); state('Stopped.'); };
$('ear').onclick = listen; $('file').onchange = e => { if (e.target.files[0]) readFile(e.target.files[0]); e.target.value = ''; };
$('wipe').onclick = () => { log = []; show(); store(); };
const ro = new ResizeObserver(() => { if (!songs.length) score(); }); ro.observe($('score'));
show(); score();
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) { hot.snapshot(() => ({ text: $('text').value, d: $('dtext').value, kind })); const back = d => { if (d && 'text' in d) { $('text').value = d.text; $('dtext').value = d.d; pick(d.kind); } }; hot.ready ? hot.ready(back) : back(hot.data); }
if ('serviceWorker' in navigator && window.top === window && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
JG.talk = { received, phone, get log() { return log; } };
}
