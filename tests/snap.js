// Development helper: plays the built page in a fake DOM with a recording canvas and writes frames as JSON ops,
// which tests/raster.py turns into PNGs. Usage: node tests/snap.js outDir [W=900|380]
const fs = require('fs'), vm = require('vm'), path = require('path');
const { makeRecorder } = require('./canvas-rec');
const outDir = process.argv[2] || 'snaps';
fs.mkdirSync(outDir, { recursive: true });
const html = fs.readFileSync(path.join(__dirname, '..', 'word-forge-2.html'), 'utf8');
let code = html.split('<script>')[1].split('</script>')[0];
code = code.replace('try { draw(rdt); } catch (e) { /* keep animating even if one frame fails */ }', 'draw(rdt);');
const noop = () => {};
const PW = +(process.env.W || 900);
let mainRec = null;
function mkEl(id) {
  const listeners = {};
  const el = { id, hidden: false, textContent: '', innerHTML: '', value: '', style: {}, dataset: {}, width: 300, height: 150, className: '', clientWidth: PW, clientHeight: 400, offsetHeight: 120,
    parentElement: { clientWidth: PW }, addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); }, listeners, scrollIntoView: noop,
    getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height }; },
    getContext() { if (!el.__rec) { el.__rec = makeRecorder(el.width, el.height); if (id === 'cv') mainRec = el.__rec; } return el.__rec.ctx; } };
  return el;
}
const els = {};
for (const m of html.matchAll(/\sid="([^"]+)"/g)) els[m[1]] = mkEl(m[1]);
const docL = {};
const document = { body: { className: '' }, querySelector: s => els[s.replace('#', '')] || (els[s.replace('#', '')] = mkEl(s)), addEventListener(t, f) { (docL[t] = docL[t] || []).push(f); }, createElement: () => mkEl('off'), fonts: { ready: { then: noop } } };
const store = {};
let rafFn = null;
const window = { devicePixelRatio: 1, innerWidth: PW, addEventListener: noop, matchMedia: () => ({ matches: false }), scrollTo: noop };
let rnd = 12345; const seeded = () => { rnd = (rnd * 1103515245 + 12345) % 2147483648; return rnd / 2147483648; };
const M2 = Object.create(Math); M2.random = seeded;
const sandbox = { document, window, navigator: {}, console, Math: M2, Object, Array, String, Number, Set, Map, JSON, Infinity, NaN, Promise, Date, parseInt, parseFloat, isFinite, Uint8ClampedArray,
  requestAnimationFrame: f => { rafFn = f; }, setTimeout: () => 0, clearTimeout: noop, setInterval: () => 0, clearInterval: noop,
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } } };
vm.createContext(sandbox); vm.runInContext(code, sandbox);
const W = window.__wf; const WF = vm.runInContext('WF', sandbox); const Stage = W.Stage;
let now = 0;
function pump(sec) { const n = Math.ceil(sec / 0.05); for (let i = 0; i < n; i++) { now += 50; const f = rafFn; rafFn = null; if (f) f(now); } }
function snap(name) {
  now += 16; const f = rafFn; rafFn = null; mainRec.reset(); f(now);
  fs.writeFileSync(path.join(outDir, name + '.json'), JSON.stringify({ W: els.cv.width, H: els.cv.height, ops: mainRec.ops }));
  console.log('wrote', name, mainRec.ops.length, 'ops');
}
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const want = n => !only || only.includes(n);
// title demo
pump(2.2); if (want('title')) snap('title');
// a run up to the forge
W.act('start', {});
const S = W.S;
function toFight(act) {
  S.act = act; S.mode = 'map'; S.row = 1; S.col = 1; S.map[2][1].t = 'fight'; S.map[2][0].t = 'fight'; S.map[2][2].t = 'fight';
  W.act('node', { c: String(WF.mapChoices()[0]) });
  while (S.mode === 'draft') W.act('draft', { i: '0' });
}
for (const act of [0, 1, 2]) {
  toFight(act);
  const used = new Set();
  for (let k = 0; k < S.slots - 1; k++) { const w = WF.findWords(S.rack, 30).find(x => !used.has(x.word)); if (!w) break; used.add(w.word); WF.forge(w.parts); }
  const w = WF.findWords(S.rack, 30).find(x => !used.has(x.word)); if (w) W.ui.builder = w.parts.map(p => ({ id: p.id, ch: p.ch }));
  W.render(); pump(0.5);
  if (want('forge' + act)) snap('forge' + act);
  W.act('forge', {}); W.act('fight', {});
  for (const t of [0.4, 2.2, 4.5]) { pump(t - (t === 0.4 ? 0 : t === 2.2 ? 0.4 : 2.2)); if (want('battle' + act + '_' + t)) snap('battle' + act + '_' + t); }
  W.act('skip', {}); pump(1.2); if (want('end' + act)) snap('end' + act);
  W.act('cont', {}); if (S.mode === 'reward') WF.chooseReward(-1);
  if (S.mode === 'over') { W.act('new', {}); }
}
// foe gallery
const keys = Object.keys(WF.FOES);
for (let a = 0; a < 3; a++) {
  Stage.setAct(a); Stage.setMode('full');
  for (let i = 0; i < keys.length; i += 5) {
    const name = 'foes' + a + '_' + i;
    if (!want(name) && !(only && only.includes('foes'))) continue;
    const E = keys.slice(i, i + 5).map(k => WF.mkDef(Object.assign({}, WF.FOES[k], { kind: k })));
    Stage.showStatic([], E, 0, null, a); pump(0.4); snap(name);
  }
}
// duel: a round seen from the guest's page (rival words on the far side), plus the forge
if (!only || only.some(n => n.startsWith('duel'))) {
  W.act('duel', {});
  const D = WF.duel, seed = 424242, r = 2;
  const rk = D.rack(seed, r);
  const sqA = [], sqB = [];
  const list = [...WF.ENABLE].filter(w => w.length >= 3 && w.length <= 6);
  for (const [sq, start] of [[sqA, 101], [sqB, 7]]) {
    const used = new Set();
    for (let k = start; k < list.length && sq.length < 3; k += 97) {
      const w = list[k]; const ids = []; let okw = true;
      for (let i = 0; i < w.length; i++) { let ch = w[i]; if (ch === 'q') { if (w[i + 1] !== 'u') { okw = false; break; } i++; } const t = rk.findIndex((t, j) => t.ch === ch && !used.has(j) && !ids.includes(j)); if (t < 0) { okw = false; break; } ids.push(t); }
      if (okw) { sq.push([w, ids]); ids.forEach(i => used.add(i)); }
    }
  }
  console.log('duel squads', JSON.stringify(sqA), JSON.stringify(sqB));
  Object.assign(W.DU, { phase: 'forge', seed, round: r, rack: rk, squad: sqB.slice(0, 2).map(e => ({ word: e[0], ids: e[1] })), builder: [], oppNick: 'Ana', results: ['me'], deadline: Date.now() + 60000 });
  W.render(); pump(0.5); if (want('duel_forge')) snap('duel_forge');
  const res = D.round(seed, r, sqA, sqB, false);
  W.DU.phase = 'battle'; W.DU.last = res; Stage.setAct(0); Stage.setMode('full'); Stage.play(res.B); W.render();
  for (const t of [0.6, 2.4]) { pump(t === 0.6 ? 0.6 : 1.8); if (want('duel_battle_' + t)) snap('duel_battle_' + t); }
  fs.writeFileSync(path.join(outDir, 'duel_bench.html'), els.bench.innerHTML + '\n<!--dock-->\n' + els.dock.innerHTML);
}
