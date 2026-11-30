// Standalone build: two to three real pages linked through a stand-in for PeerJS (no network).
// Checks starting and joining by code, a full duel, a third player turned away, a wrong code and a drop-out.
const fs = require('fs'), vm = require('vm'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'standalone', 'index.html'), 'utf8');
let code = html.split('<script>')[1].split('</script>')[0];
const guarded = 'try { draw(rdt); } catch (e) { /* keep animating even if one frame fails */ }';
if (!code.includes(guarded)) throw new Error('frame guard not found');
code = code.replace(guarded, 'draw(rdt);');
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); };
const noop = () => {};
const ctx2d = new Proxy({}, { get(t, k) {
  if (k === 'measureText') return s => ({ width: String(s).length * 8 });
  if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern') return () => ({ addColorStop: noop });
  if (k in t) return t[k];
  return noop;
}, set(t, k, v) { t[k] = v; return true; } });
// ---- fake PeerJS ----
const later = f => setImmediate(f);
const broker = new Map(); let rid = 0; const sent = [];
function Em() { this.h = {}; }
Em.prototype.on = function (e, f) { (this.h[e] = this.h[e] || []).push(f); };
Em.prototype.emit = function (e, ...a) { for (const f of this.h[e] || []) f(...a); };
function mkConn() {
  const a = new Em(), b = new Em(); a.other = b; b.other = a;
  for (const c of [a, b]) {
    c.open = false; c.closed = false;
    c.send = m => { if (!c.open) return; sent.push(JSON.stringify(m)); const o = c.other; const copy = JSON.parse(JSON.stringify(m)); later(() => { if (o.open) o.emit('data', copy); }); };
    c.close = () => { if (c.closed) return; for (const x of [c, c.other]) { x.closed = true; x.open = false; } later(() => { c.emit('close'); c.other.emit('close'); }); };
  }
  return [a, b];
}
class FakePeer extends Em {
  constructor(id) {
    super(); if (typeof id !== 'string') id = 'rnd' + (++rid); this.id = id; this.conns = [];
    later(() => { if (broker.has(id)) this.emit('error', { type: 'unavailable-id' }); else { broker.set(id, this); this.emit('open', id); } });
  }
  connect(target) {
    const [a, b] = mkConn(); this.conns.push(a);
    later(() => {
      const t = broker.get(target);
      if (!t) { this.emit('error', { type: 'peer-unavailable' }); return; }
      t.conns.push(b); t.emit('connection', b);
      later(() => { if (a.closed) return; a.open = b.open = true; b.emit('open'); a.emit('open'); });
    });
    return a;
  }
  destroy() { if (broker.get(this.id) === this) broker.delete(this.id); for (const c of this.conns) c.close(); }
  reconnect() {}
}
async function flush(times) { for (let i = 0; i < (times || 8) * 3; i++) await new Promise(r => setImmediate(r)); }
function roomOf() { return null; }
// ---- a page ----
function makePage(me) {
  function mkEl(id) {
    const listeners = {};
    return { id, hidden: false, textContent: '', innerHTML: '', value: '', style: {}, dataset: {}, width: 820, height: 360, className: '', clientWidth: 900, clientHeight: 400, offsetHeight: 120,
      parentElement: { clientWidth: 900 }, addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); }, listeners, getContext: () => ctx2d,
      getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height }; }, scrollIntoView: noop };
  }
  const els = {};
  for (const m of html.matchAll(/\sid="([^"]+)"/g)) els[m[1]] = mkEl(m[1]);
  const docL = {};
  const document = { body: { className: '' }, getElementById: id => null, querySelector: s => els[s.replace('#', '')] || (els[s.replace('#', '')] = mkEl(s)), addEventListener(t, f) { (docL[t] = docL[t] || []).push(f); }, createElement: () => mkEl('offscreen'), fonts: { ready: Promise.resolve() } };
  const store = {}; let rafFn = null;
  const window = { devicePixelRatio: 1, innerWidth: 900, addEventListener: noop, matchMedia: () => ({ matches: false }), scrollTo: noop };
  const sb = { Peer: FakePeer, document, window, navigator: {}, console, Math, Object, Array, String, Number, Set, Map, JSON, Infinity, NaN, Promise, Date, parseInt, parseFloat, isFinite, Uint8ClampedArray,
    requestAnimationFrame: f => { rafFn = f; }, setTimeout: () => 0, clearTimeout: noop, setInterval: () => 0, clearInterval: noop,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } } };
  vm.createContext(sb); vm.runInContext(code, sb);
  const W = window.__wf; let now = 0;
  const P = {
    me, W, els, DU: W.DU,
    html: () => [els.bench, els.dock, els.hud].map(e => e.innerHTML).join('\n'),
    pump(sec) { const n = Math.ceil(sec / 0.05); for (let i = 0; i < n; i++) { now += 50; const f = rafFn; rafFn = null; if (f) { try { f(now); } catch (e) { fails.push(me + ' draw threw: ' + e.message); return; } } } },
    btn(a) { for (const m of P.html().matchAll(/<button([^>]*)>/g)) { const at = m[1]; const am = at.match(/data-act="([^"]*)"/); if (!am || am[1] !== a || /\sdisabled(\s|>|$)/.test(at)) continue; const ds = {}; for (const x of at.matchAll(/data-(\w+)="([^"]*)"/g)) if (x[1] !== 'act') ds[x[1]] = x[2]; return ds; } return null; },
    click(a, need) { const ds = P.btn(a); if (!ds) { if (need !== false) fails.push(me + ': no enabled button ' + a + ' in phase ' + P.DU.phase); return false; } W.act(a, ds); return true; },
    key(k, extra) { for (const f of docL.keydown || []) f(Object.assign({ key: k, target: { tagName: 'BODY', closest: () => null }, preventDefault: noop }, extra || {})); },
    input(id, value) { for (const f of els.app.listeners.input || []) f({ target: { id, value } }); },
  };
  return P;
}
function pickWords(rack, slots, skip) {
  const words = []; const used = new Set();
  const list = [...WFg.ENABLE].filter(w => w.length >= 3 && w.length <= 6);
  for (let k = skip; k < list.length && words.length < slots; k += 53) {
    const w = list[k]; const u2 = new Set(used); let okw = true;
    for (let i = 0; i < w.length; i++) { let ch = w[i]; if (ch === 'q') { if (w[i + 1] !== 'u') { okw = false; break; } i++; } const t = rack.findIndex((t, j) => t.ch === ch && !u2.has(j)); if (t < 0) { okw = false; break; } u2.add(t); }
    if (okw) { words.push(w); for (const x of u2) used.add(x); }
  }
  return words;
}
let WFg;
(async () => {
  WFg = require('./load')();
  const A = makePage('A'), B = makePage('B');
  A.pump(1); B.pump(1);
  A.click('duel'); B.click('duel'); await flush();
  ok(/send the code to your friend/.test(A.els.bench.innerHTML) && !/Open duels/.test(A.els.bench.innerHTML), 'standalone lobby text');
  A.input('duelNick', 'Ana'); B.input('duelNick', 'Ben');
  B.input('duelCode', 'zzzzz'); B.click('d_join'); await flush();
  ok(/No duel with that code/.test(B.DU.status), 'wrong code explained: ' + B.DU.status);
  A.click('d_create'); await flush();
  ok(A.DU.phase === 'wait' && broker.has('wordforge2-duel-wf2-' + A.DU.code), 'A registered the code');
  B.input('duelCode', A.DU.code.toUpperCase()); B.click('d_join'); await flush(12);
  ok(A.DU.phase === 'draft' && B.DU.phase === 'draft' && A.DU.seed === B.DU.seed, 'both draft with one seed: ' + A.DU.phase + ' ' + B.DU.phase);
  ok(A.DU.oppNick === 'Ben' && B.DU.oppNick === 'Ana', 'names cross');
  let guard = 0; const rounds = [];
  while (guard++ < 8 && A.DU.phase !== 'end') {
    const slots = WFg.duel.rules(A.DU.round).slots, r = A.DU.round;
    for (let k = 0; k < 3; k++) { A.key(String(1 + (r + k) % 3)); B.W.act('d_pick', { i: String(k % 3) }); }
    ok(A.DU.phase === 'forge' && B.DU.phase === 'forge', 'drafted r' + r);
    const aw = pickWords(A.DU.rack, slots, (r * 7) % 53);
    for (const w of aw) { for (const c of w) A.key(c); A.key('Enter'); }
    const bw = pickWords(B.DU.rack, slots, (r * 11 + 5) % 53);
    for (const w of bw) { for (const c of w) B.key(c); B.key('Enter'); }
    A.click('d_lock'); await flush();
    const before = sent.length;
    B.click('d_lock'); await flush(12);
    const wa = A.DU.last && A.DU.last.winner, wb = B.DU.last && B.DU.last.winner;
    ok((wa === 'me' && wb === 'opp') || (wa === 'opp' && wb === 'me') || (wa === 'draw' && wb === 'draw'), 'agree r' + r + ' ' + wa + ' ' + wb);
    rounds.push(wa);
    A.click('d_skip', false); B.click('d_skip', false); A.pump(1); B.pump(1);
    A.click('d_next'); B.click('d_next'); await flush(8);
  }
  ok(A.DU.phase === 'end' && B.DU.phase === 'end', 'match ends');
  ok(sent.every(m => m.length < 4200), 'messages stay small');
  // a third player is turned away
  const C = makePage('C'); C.click('duel'); await flush(); C.input('duelNick', 'Cy'); C.input('duelCode', A.DU.code); C.click('d_join'); await flush(12);
  ok(/already has two players/.test(C.DU.status) && C.DU.phase === 'lobby', 'third player turned away: ' + C.DU.status);
  ok(A.DU.phase === 'end' && B.DU.phase === 'end', 'players unaffected');
  // rematch still works
  A.click('d_rematch'); B.click('d_rematch'); await flush(12);
  ok(A.DU.phase === 'draft' && B.DU.phase === 'draft' && A.DU.round === 1, 'rematch');
  // the host leaves: the guest is told; the code is free again
  A.click('d_leave'); await flush(12);
  ok(B.DU.phase === 'lobby' && /other player left/.test(B.DU.status), 'guest told host left: ' + B.DU.phase + ' ' + B.DU.status);
  ok(![...broker.keys()].some(k => k.startsWith('wordforge2-duel-')), 'code released');
  // the guest leaves: the host waits for someone new, who gets a fresh match
  B.click('d_create'); await flush();
  C.input('duelCode', B.DU.code); C.click('d_join'); await flush(12);
  ok(B.DU.phase === 'draft' && C.DU.phase === 'draft', 'new pair plays');
  C.click('d_leave'); await flush(12);
  ok(B.DU.phase === 'wait' && /left the duel/.test(B.els.bench.innerHTML), 'host waits after guest leaves');
  const D2 = makePage('D'); D2.click('duel'); await flush(); D2.input('duelNick', 'Dee'); D2.input('duelCode', B.DU.code); D2.click('d_join'); await flush(12);
  ok(B.DU.phase === 'draft' && D2.DU.phase === 'draft' && B.DU.seed === D2.DU.seed, 'host takes a new rival');
  for (const p of [A, B, C, D2]) for (const chunk of p.html().split('</button>')) if ((chunk.match(/<button/g) || []).length > 1) fails.push(p.me + ' nested button');
  console.log('rounds', JSON.stringify(rounds));
  if (fails.length) { console.log([...new Set(fails)].slice(0, 30).join('\n')); console.log('result standalone duel FAILED', fails.length); process.exit(1); }
  console.log('result standalone duel ok');
})().catch(e => { console.log('crash', e.stack); process.exit(1); });
