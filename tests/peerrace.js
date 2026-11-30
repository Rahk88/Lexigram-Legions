// Standalone race: two pages joined through a fake PeerJS broker race act 1, lock final squads and fight once.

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
function drive(P, untilFinalLock) {
  // plays this page's race run through the real buttons until its final squad is locked
  for (let step = 0; step < 900; step++) {
    const S = P.W.S;
    if (!S || P.W.ui.screen !== 'game') return;
    if (P.W.ui.target) { P.W.act('tcancel'); continue; }
    if (S.mode === 'map') { if (!P.click('node', false)) { fails.push(P.me + ' no node'); return; } continue; }
    if (S.mode === 'draft') { P.click('draft'); continue; }
    if (S.mode === 'forge') {
      if (S.final) ok(!P.btn('muse'), P.me + ' no Muse button in the final');
      else ok(!!P.html().includes('data-act="muse"'), P.me + ' Muse is there in normal fights');
      for (let k = 0; k < 6 && S.squad.length < S.slots; k++) {
        const used = new Set(S.squad.map(e => WFg.spellParts(e.parts)));
        const w = WFg.findWords(S.rack, 40).find(x => !used.has(x.word)); if (!w) break;
        for (const p of w.parts) { const t = S.rack.find(t => t.id === p.id); P.W.act('rack', { id: String(p.id) }); if (t.wild) P.W.act('wildch', { ch: p.ch }); }
        P.W.act('forge');
      }
      if (!S.squad.length && !S.final) { if (S.swaps > 0) { P.W.act('swapmode'); for (const t of S.rack) P.W.act('rack', { id: String(t.id) }); P.W.act('swapgo'); continue; } fails.push(P.me + ' stuck with no words'); return; }
      if (S.final && !untilFinalLock) return;
      P.W.act('fight'); continue;
    }
    if (S.mode === 'battle') { P.W.act('skip'); P.W.act('cont'); continue; }
    if (S.mode === 'reward') { if (!P.click('skiprew', false)) P.click('rew'); continue; }
    if (['shop', 'rest', 'event', 'treasure'].includes(S.mode)) { if (P.click('leave', false)) continue; const act = S.mode === 'event' ? 'evt' : S.mode; const n = S.mode === 'event' ? S.event.opts.length : S.mode === 'rest' ? S.restOpts.length : S.mode === 'treasure' ? S.treasure.length : 0; let moved = false; const m0 = S.mode;
      for (let i = 0; i < n && !moved; i++) { P.W.act(act, { i: String(i) }); for (let k = 0; k < 6 && P.W.ui.target; k++) { const t = P.W.S.bag[k]; if (t) { P.W.act('tsel', { id: String(t.id) }); P.W.act('tok'); } } if (P.W.ui.target) P.W.act('tcancel'); moved = !P.W.S || P.W.S.mode !== m0 || P.W.S !== S; }
      if (moved) continue; fails.push(P.me + ' stuck in ' + S.mode); return; }
    fails.push(P.me + ' unexpected mode ' + S.mode); return;
  }
  fails.push(P.me + ' run did not finish');
}
(async () => {
  WFg = require('./load')();
  const A = makePage('A'), B = makePage('B');
  A.pump(1); B.pump(1);
  A.click('duel'); B.click('duel'); await flush();
  A.input('duelNick', 'Ana'); B.input('duelNick', 'Ben');
  A.W.act('d_mode', { m: 'race' });
  A.click('d_create'); await flush();
  ok(A.DU.phase === 'wait', 'A waits');
  B.input('duelCode', A.DU.code.toUpperCase()); B.click('d_join'); await flush(12);
  ok(A.W.ui.screen === 'game' && B.W.ui.screen === 'game' && A.W.S && B.W.S && A.W.S.seed === B.W.S.seed, 'both race one seed');
  drive(A, true); await flush(12);
  ok(A.DU.phase === 'rlocked', 'A waits with the ink game: ' + A.DU.phase);
  B.W.render(); ok(/locked in a final squad/.test(B.els.hud.innerHTML), 'B sees A is ready');
  drive(B, true); await flush(12);
  const wa = A.DU.last && A.DU.last.winner, wb = B.DU.last && B.DU.last.winner;
  ok((wa === 'me' && wb === 'opp') || (wa === 'opp' && wb === 'me') || (wa === 'draw' && wb === 'draw'), 'pages agree: ' + wa + ' ' + wb);
  ok(A.DU.last && B.DU.last && A.DU.last.mine.map(d => d.word).join() === B.DU.last.oppWords.join(), 'words cross');
  for (let i = 0; i < 400 && A.DU.phase === 'battle'; i++) A.pump(0.5);
  B.click('d_skip', false); B.pump(1);
  ok(A.DU.phase === 'end' && B.DU.phase === 'end', 'race ends');
  B.click('d_rematch'); await flush(6); A.click('d_rematch'); await flush(12);
  ok(A.W.ui.screen === 'game' && B.W.ui.screen === 'game' && A.DU.seed === B.DU.seed, 'rematch over the direct link');
  B.W.act('d_leave'); await flush(12);
  ok(A.W.ui.screen === 'duel' && A.DU.phase === 'wait' && A.W.S === null, 'host told the guest left: ' + A.DU.phase);
  if (fails.length) { console.log([...new Set(fails)].slice(0, 30).join('\n')); console.log('result standalone race FAILED', fails.length); process.exit(1); }
  console.log('winner', wa, 'result standalone race ok');
})().catch(e => { console.log([...new Set(fails)].slice(0, 30).join('\n')); console.log('crash', e.stack); process.exit(1); });
