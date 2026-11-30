// Fake-DOM test for Word Forge II: runs the real page script (rules, stage and screens), pumps animation frames
// so the canvas code really draws, and plays whole runs by "clicking" only buttons the page shows, plus typed keys.
// Usage: node tests/ui.js [runs] [-v]   (W=380 env for a phone-width layout)
const fs = require('fs'), vm = require('vm'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'word-forge-2.html'), 'utf8');
let code = html.split('<script>')[1].split('</script>')[0];
// surface drawing errors instead of swallowing them
const guarded = 'try { draw(rdt); } catch (e) { /* keep animating even if one frame fails */ }';
if (!code.includes(guarded)) throw new Error('frame guard not found');
code = code.replace(guarded, 'draw(rdt);');
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); };
const noop = () => {};
let drawCalls = 0;
const badNums = [];
const ctx2d = new Proxy({}, { get(t, k) {
  if (k === 'measureText') return s => ({ width: String(s).length * 8 });
  if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern') return () => ({ addColorStop: noop });
  if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
  if (k in t) return t[k];
  return (...a) => { drawCalls++; for (const x of a) if (typeof x === 'number' && !isFinite(x)) badNums.push(k); };
}, set(t, k, v) { t[k] = v; return true; } });
const PW = +(process.env.W || 900);
function mkEl(id) {
  const listeners = {};
  return { id, hidden: false, textContent: '', innerHTML: '', value: '', style: {}, dataset: {}, width: 820, height: 360, className: '', clientWidth: PW, clientHeight: 400, offsetHeight: 120,
    parentElement: { clientWidth: PW }, addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); }, listeners, getContext: () => ctx2d,
    getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height }; }, scrollIntoView: noop };
}
const els = {};
for (const m of html.matchAll(/\sid="([^"]+)"/g)) els[m[1]] = mkEl(m[1]);
const docL = {};
const document = { body: { className: '' }, querySelector: s => els[s.replace('#', '')] || (els[s.replace('#', '')] = mkEl(s)), addEventListener(t, f) { (docL[t] = docL[t] || []).push(f); }, createElement: () => mkEl('offscreen'), fonts: { ready: Promise.resolve() } };
const store = {};
let rafFn = null;
const window = { devicePixelRatio: 1, innerWidth: PW, addEventListener: noop, matchMedia: () => ({ matches: false }), scrollTo: noop };
const sandbox = { document, window, navigator: {}, console, Math, Object, Array, String, Number, Set, Map, JSON, Infinity, NaN, Promise, Date, parseInt, parseFloat, isFinite, Uint8ClampedArray,
  requestAnimationFrame: f => { rafFn = f; }, setTimeout: () => 0, clearTimeout: noop, setInterval: () => 0, clearInterval: noop,
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } } };
vm.createContext(sandbox); vm.runInContext(code, sandbox);
const W = window.__wf; const WF = vm.runInContext('WF', sandbox); const Stage = W.Stage;
let now = 0;
function pump(sec) { const n = Math.ceil(sec / 0.05); for (let i = 0; i < n; i++) { now += 50; const f = rafFn; rafFn = null; if (f) { try { f(now); } catch (e) { fails.push('draw threw: ' + e.message + ' ' + (e.stack || '').split('\n')[1]); return; } } } }
const visible = () => [els.bench, els.dock, els.hud, els.relics, els.sheet.hidden ? null : els.sheetBody].filter(Boolean).map(e => e.innerHTML).join('\n');
function buttons(a) {
  const out = [];
  for (const m of visible().matchAll(/<button([^>]*)>/g)) {
    const attrs = m[1]; const am = attrs.match(/data-act="([^"]*)"/); if (!am || am[1] !== a) continue;
    const ds = {}; for (const x of attrs.matchAll(/data-(\w+)="([^"]*)"/g)) if (x[1] !== 'act') ds[x[1]] = x[2];
    out.push({ ds, disabled: /\sdisabled(\s|>|$)/.test(attrs) });
  }
  return out;
}
const enabled = a => buttons(a).filter(b => !b.disabled);
function click(a, pick) { const bs = enabled(a); const b = pick ? bs.find(pick) : bs[0]; if (!b) { fails.push('no enabled button ' + a + ' in mode ' + (W.S ? W.S.mode : 'title')); return false; } W.act(a, b.ds); return true; }
function key(k, extra) { for (const f of docL.keydown || []) f(Object.assign({ key: k, target: { tagName: 'BODY', closest: () => null }, preventDefault: noop }, extra || {})); }
function noNested(where) { for (const chunk of visible().split('</button>')) if ((chunk.match(/<button/g) || []).length > 1) { fails.push('nested button on ' + where); return; } }
function pickTiles() { const ts = enabled('tsel'); if (ts.length) { W.act('tsel', ts[0].ds); click('tok'); } if (W.ui.target) click('tcancel'); }

// ---------- title ----------
pump(1.5);
ok(/New run/.test(els.dock.innerHTML) && /Daily run/.test(els.dock.innerHTML), 'title shows start buttons');
ok(Stage.scene.demo && Stage.scene.units.length >= 6, 'title demo battle plays on the stage');
pump(40); ok(Stage.scene.demo && Stage.scene.units.length, 'demo keeps looping');
click('guide'); ok(!els.sheet.hidden && /Letter traits/.test(els.sheetBody.innerHTML) && /Runes/.test(els.sheetBody.innerHTML), 'guide opens in the sheet'); click('close'); ok(els.sheet.hidden, 'sheet closes');
noNested('title');

const ends = {}; const seen = {}; let typed = 0, natural = 0;
const N = +(process.argv[2] || 6);
for (let run = 1; run <= N; run++) {
  if (W.S && enabled('title').length) click('title');
  click('diff', b => b.ds.n === String(run % 3));
  els.seedIn.value = String(run * 13 + 1);
  click('start');
  const S = W.S; ok(S && S.seed === run * 13 + 1 && S.diff === run % 3, 'seed and difficulty taken from the title');
  let steps = 0;
  while (steps++ < 4000 && !['won', 'over'].includes(S.mode)) {
    const h = els.bench.innerHTML;
    if (W.ui.target) { ok(/Pick (one tile|up to)/.test(h), 'bag picker shown'); pickTiles(); continue; }
    seen[S.mode] = (seen[S.mode] || 0) + 1;
    if (S.mode === 'map') {
      ok(/class="mapwrap"/.test(h) && /class="legend"/.test(h), 'map screen');
      const av = enabled('node'); ok(av.length >= 1, 'map has a choice');
      ok(JSON.stringify(av.map(b => +b.ds.c).sort()) === JSON.stringify(WF.mapChoices().slice().sort()), 'map buttons match the open nodes');
      if (steps % 4 === 0) key('1'); else W.act('node', av[(steps + run) % av.length].ds);
      continue;
    }
    if (S.mode === 'draft') { ok(/Draft a tile/.test(h), 'draft screen'); noNested('draft'); pump(0.1); if (steps % 2) click('draft', b => b.ds.i === String(steps % 3)); else key(String(1 + steps % 3)); continue; }
    if (S.mode === 'forge') {
      ok(/Forge your words/.test(h), 'forge screen');
      if (S.swaps > 0 && steps % 5 === 0) { click('swapmode'); const r = enabled('rack'); if (r.length) { W.act('rack', r[0].ds); click('swapgo'); } }
      if (S.muses > 0 && steps % 3 === 0) { click('muse'); if (enabled('forge').length) click('forge'); }
      let guard = 0;
      while (S.squad.length < S.slots && guard++ < 8) {
        const used = new Set(S.squad.map(e => WF.spellParts(e.parts)));
        const w = WF.findWords(S.rack, 30).find(x => !used.has(x.word));
        if (!w) break;
        for (const c of w.word) key(c);
        pump(0.05);
        if (!enabled('forge').length) { fails.push('typed ' + w.word + ' but Forge disabled: ' + (els.bench.innerHTML.match(/class="preview">([^]*?)<\/div>/) || [])[1]); key('Escape'); break; }
        ok(Stage.scene.ghost, 'ghost fighter previews a valid word');
        key('Enter'); typed++;
      }
      if (!S.squad.length) { if (enabled('swapmode').length) { click('swapmode'); for (const b of enabled('rack')) W.act('rack', b.ds); click('swapgo'); continue; } fails.push('cannot form any word'); break; }
      if (S.squad.length > 1) { click('down', b => b.ds.i === '0'); click('auto'); }
      ok(Stage.scene.units.filter(u => u.side === 'p').length === S.squad.length && Stage.scene.units.filter(u => u.side === 'e').length === S.foes.length, 'stage shows squad and foes while forging');
      ok(enabled('fight').length === 1, 'fight enabled');
      key('Enter', { ctrlKey: true });
      ok(S.mode === 'battle', 'ctrl+enter fights');
      continue;
    }
    if (S.mode === 'battle') {
      ok(/Battle/.test(h) && /Skip/.test(els.dock.innerHTML), 'battle screen');
      if (steps % 3 === 0) { // watch to the end at 4x
        click('speed', b => b.ds.n === '4'); let t = 0;
        pump(0.6);
        const hit = Stage.scene.units.find(u => u.alive);
        if (hit) { for (const f of els.cv.listeners.pointerdown) f({ clientX: hit.x, clientY: hit.y }); for (const f of els.cv.listeners.pointerup) f({ clientX: hit.x, clientY: hit.y }); ok(!els.pop.hidden && els.pop.innerHTML.includes('HP'), 'tapping a unit opens the inspect popover'); }
        while (!W.ui.battleDone && t++ < 800) pump(0.25);
        ok(W.ui.battleDone, 'battle playback ends on its own'); natural++;
      } else click('skip');
      pump(0.1);
      ok(/Continue/.test(els.dock.innerHTML), 'continue after the battle');
      if (steps % 2) click('cont'); else key('Enter');
      continue;
    }
    if (S.mode === 'reward') {
      ok(/Choose|soften|relics/.test(h), 'reward screen'); noNested('reward');
      const rs = enabled('rew');
      if (steps % 7 === 0 || !rs.length) { click('skiprew'); continue; }
      const b = rs[steps % rs.length]; const rw = S.rewards[+b.ds.i]; W.act('rew', b.ds);
      if (W.ui.target) { pickTiles(); if (S.mode === 'reward') click('skiprew'); }
      else ok(S.mode !== 'reward', 'reward ' + rw.k + ' taken');
      continue;
    }
    if (S.mode === 'shop') {
      ok(/The Stationer/.test(h), 'shop screen'); noNested('shop');
      const bs = enabled('buy');
      if (bs.length && steps % 3) { W.act('buy', bs[steps % bs.length].ds); if (W.ui.target) pickTiles(); else if (steps % 5 === 0) click('leave'); continue; }
      click('leave'); continue;
    }
    if (S.mode === 'rest') { ok(/Candle Nook/.test(h), 'rest screen'); const bs = enabled('rest'); W.act('rest', bs[steps % bs.length].ds); if (W.ui.target) { pickTiles(); if (S.mode === 'rest') W.act('rest', enabled('rest').find(x => !WF.needsTiles(S.restOpts[+x.ds.i])).ds); } continue; }
    if (S.mode === 'event') {
      ok(/class="event-art"/.test(h), 'event screen'); const bs = enabled('evt'); if (!bs.length) { fails.push('event with no enabled option ' + S.event.id); break; }
      W.act('evt', bs[steps % bs.length].ds);
      if (W.ui.target) { pickTiles(); if (S.mode === 'event') { const alt = enabled('evt').find(x => !S.event.opts[+x.ds.i].op); if (alt) W.act('evt', alt.ds); else { fails.push('event stuck ' + S.event.id); break; } } }
      continue;
    }
    if (S.mode === 'treasure') { ok(/Reliquary/.test(h), 'treasure screen'); click('treasure'); continue; }
    fails.push('stuck in ' + S.mode); break;
  }
  if (!['won', 'over'].includes(S.mode)) fails.push('run did not end');
  ok(/New run/.test(els.dock.innerHTML) && /Replay seed/.test(els.dock.innerHTML) && /class="stats"/.test(els.bench.innerHTML), 'end screen shown');
  ok(!store['wordforge2.run'], 'saved run cleared at the end');
  ends[S.mode] = (ends[S.mode] || 0) + 1; if (process.argv.includes('-v')) console.log(run, S.mode, 'act', S.act, 'score', S.score);
}
ok(store['wordforge2.best'], 'best score saved');

// ---------- save and continue ----------
function toForge(S) {
  let g = 0;
  while (S.mode !== 'forge' && g++ < 50) {
    if (S.mode === 'draft') click('draft'); else if (S.mode === 'map') click('node'); else if (S.mode === 'shop') click('leave'); else if (S.mode === 'treasure') click('treasure');
    else if (S.mode === 'rest') W.act('rest', enabled('rest').find(x => !WF.needsTiles(S.restOpts[+x.ds.i])).ds);
    else if (S.mode === 'event') W.act('evt', enabled('evt').find(x => !S.event.opts[+x.ds.i].op).ds);
    else break;
  }
}
click('new'); const S1 = W.S; toForge(S1);
ok(store['wordforge2.run'], 'run is saved while playing');
const savedMode = JSON.parse(JSON.parse(store['wordforge2.run'])).mode;
click('bag'); click('exit'); ok(/Continue/.test(els.dock.innerHTML), 'title offers Continue for a saved run');
click('continue'); ok(W.S && W.S.mode === savedMode && W.S.seed === S1.seed, 'Continue restores the run: ' + (W.S && W.S.mode) + ' vs ' + savedMode + ' seed ' + (W.S && W.S.seed) + ' vs ' + S1.seed);

// ---------- wild tile and Qu handling ----------
const S = W.S; toForge(S);
S.rack.push({ id: 9001, ch: '?', gild: 0, wild: true }, { id: 9002, ch: 'q', gild: 0, wild: false }, { id: 9003, ch: 'i', gild: 0 }, { id: 9004, ch: 't', gild: 0 });
W.render();
W.act('clear', {}); for (const c of 'quit') key(c);
ok(/QUIT/.test(els.bench.innerHTML) && enabled('forge').length, 'typing q-u-i-t uses the Qu tile: ' + (els.bench.innerHTML.match(/class="preview">([^]*?)<\/div>/) || [])[1]);
W.act('clear', {}); W.act('rack', { id: '9001' }); ok(/Pick a letter for the blank/.test(els.bench.innerHTML), 'blank opens picker'); W.act('wildch', { ch: 'z' }); ok(W.ui.builder[0] && W.ui.builder[0].ch === 'z', 'blank takes letter');
click('bag'); ok(!els.sheet.hidden && /Your bag/.test(els.sheetBody.innerHTML), 'bag sheet opens'); click('close');

// ---------- all foe sprites draw ----------
for (let a = 0; a < 3; a++) {
  Stage.setAct(a);
  const keys = Object.keys(WF.FOES);
  for (let i = 0; i < keys.length; i += 5) {
    const E = keys.slice(i, i + 5).map(k => WF.mkDef(Object.assign({}, WF.FOES[k], { kind: k })));
    Stage.showStatic([], E, 2, null, a); pump(0.2);
  }
}
ok(drawCalls > 10000, 'canvas drew (' + drawCalls + ' calls)');
ok(!badNums.length, 'no NaN or Infinity passed to the canvas: ' + [...new Set(badNums)].slice(0, 5).join(','));
for (const m of ['map', 'draft', 'forge', 'battle', 'reward']) ok(seen[m], 'visited ' + m);
console.log('width', PW, 'runs', JSON.stringify(ends), 'screens', JSON.stringify(seen), 'words typed', typed, 'battles watched', natural);
console.log('result', fails.length ? 'FAIL ' + [...new Set(fails)].slice(0, 12).join(' | ') : 'ui ok');
if (fails.length) process.exitCode = 1;
