// Race to the boss: two real pages in fake DOMs play act 1 from one seed, lock final squads, and fight once.
// Also checks the solo save is untouched, Muse is off in the final, the ink-drop game, rematch and a racer leaving.
const fs = require('fs'), vm = require('vm'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'word-forge-2.html'), 'utf8');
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

// ---- fake room hub ----
const hub = { rooms: {}, queue: [], n: 0 };
function roomOf(name) { return hub.rooms[name] || (hub.rooms[name] = { members: new Map(), subs: new Set() }); }
function snapshot(name, me) {
  const r = roomOf(name); const out = [];
  for (const [peer, m] of r.members) out.push(Object.freeze({ peer, by: null, isMe: peer === me, sameTab: peer === me, kind: 'viewer', guest: false, presence: Object.freeze(JSON.parse(JSON.stringify(m.presence))), updatedAt: m.t }));
  return Object.freeze(out);
}
function notify(name) { const r = roomOf(name); for (const s of r.subs) hub.queue.push(s); }
function api(name, me) {
  const r = roomOf(name);
  return {
    name,
    presence(patch) {
      if (!r.members.has(me)) r.members.set(me, { presence: {}, t: 0 });
      const m = r.members.get(me);
      for (const k in patch) { if (patch[k] === null) delete m.presence[k]; else m.presence[k] = patch[k]; }
      if (JSON.stringify(m.presence).length > 4096) return Promise.reject({ code: 'invalid_argument' });
      m.t = ++hub.n; notify(name); return Promise.resolve();
    },
    peers: () => snapshot(name, me),
    onPeers(fn) { const s = { me, fn: () => fn({ peers: snapshot(name, me) }), room: name }; r.subs.add(s); hub.queue.push(s); return () => r.subs.delete(s); },
    onConnection(fn) { Promise.resolve().then(() => fn(true)); return noop; },
    connected: () => true,
    leave() { r.members.delete(me); for (const s of [...r.subs]) if (s.me === me) r.subs.delete(s); notify(name); return Promise.resolve(); },
    emit: () => Promise.resolve(), on: () => noop,
  };
}
async function flush(times) { for (let i = 0; i < (times || 6); i++) { await new Promise(r => setImmediate(r)); const q = hub.queue.splice(0); const seen = new Set(); for (const s of q) { if (seen.has(s)) continue; seen.add(s); if (roomOf(s.room).subs.has(s)) s.fn(); } } }

// ---- a page ----
function makePage(me, withRoom) {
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
  const lobby = api('', me);
  const window = { devicePixelRatio: 1, innerWidth: 900, addEventListener: noop, matchMedia: () => ({ matches: false }), scrollTo: noop };
  if (withRoom) window.claude = { use: n => Promise.resolve(n === 'room' ? Object.assign(lobby, { join: nm => Promise.resolve(api(nm, me)) }) : null) };
  const sb = { document, window, navigator: {}, console, Math, Object, Array, String, Number, Set, Map, JSON, Infinity, NaN, Promise, Date, parseInt, parseFloat, isFinite, Uint8ClampedArray,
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
    presence(name) { const m = roomOf(name).members.get(me); return m ? m.presence : null; },
  };
  return P;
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
      if (moved) continue; fails.push(P.me + ' stuck in ' + S.mode); console.log('STUCK', JSON.stringify(S.event && S.event.opts), S.ink, S.hearts, S.relics.length); return; }
    fails.push(P.me + ' unexpected mode ' + S.mode); return;
  }
  fails.push(P.me + ' run did not finish');
}
(async () => {
  const A = makePage('raceA', true), B = makePage('raceB', true);
  WFg = require('./load')();
  A.pump(1); B.pump(1);
  // A has a solo run saved; the race must not touch it
  A.click('start'); A.click('node', false); A.W.act('bag'); A.W.act('exit');
  const solo = A.W.__store ? null : null;
  const savedBefore = (() => { A.W.render(); return A.html().includes('data-act="continue"'); })();
  ok(savedBefore, 'A has a saved solo run');
  A.click('duel'); B.click('duel'); await flush();
  A.input('duelNick', 'Ana'); B.input('duelNick', 'Ben');
  A.W.act('d_mode', { m: 'race' });
  ok(/Race to the boss/.test(A.html()) && /Start a race/.test(A.els.dock.innerHTML), 'race mode picked in the lobby');
  A.click('d_create'); await flush();
  ok(A.DU.phase === 'wait' && /Race to the boss/.test(A.els.bench.innerHTML), 'A waits for a race');
  ok(A.presence('').mode === 'race', 'open race advertised as a race');
  B.W.render(); await flush();
  ok(/race · /.test(B.els.bench.innerHTML), 'B sees it is a race');
  ok(B.DU.mode === 'quick', 'B left its own choice on quick');
  B.click('d_joinopen'); await flush(10);
  ok(A.W.ui.screen === 'game' && B.W.ui.screen === 'game', 'both are in the run: ' + A.W.ui.screen + ' ' + B.W.ui.screen);
  ok(B.DU.mode === 'race' && A.DU.phase === 'race' && B.DU.phase === 'race', 'B took the host race mode');
  ok(A.W.S.race && B.W.S.race && A.W.S.seed === B.W.S.seed && A.W.S.seed === A.DU.seed, 'same race seed');
  ok(JSON.stringify(A.W.S.map) === JSON.stringify(B.W.S.map), 'same map');
  ok(/raceChip/.test(A.els.hud.innerHTML) && /Ben/.test(A.els.hud.innerHTML), 'A sees the rival chip');
  // bag sheet offers leaving the race, not save and exit
  A.W.act('bag'); ok(!A.els.sheetBody.innerHTML.includes('data-act="exit"') && /Leave the race/.test(A.els.sheetBody.innerHTML), 'race bag sheet'); A.W.act('close');
  // A plays to its final and locks; B is still early
  B.click('node', false); await flush();
  const bp = B.presence('wf2-' + A.DU.code).prog; ok(bp && bp.r === 0, 'B progress shared: ' + JSON.stringify(bp));
  A.W.render(); ok(/stop 1 of/.test(A.els.hud.innerHTML), 'A sees B on stop 1');
  drive(A, false); await flush();
  ok(A.W.S && A.W.S.final, 'A reached the final');
  ok(/Forge your final squad/.test(A.els.bench.innerHTML) && /Lock in/.test(A.els.dock.innerHTML), 'final forge screen');
  ok(A.W.S.muses === 0, 'Muse off');
  const myWords = A.W.S.squad.map(e => WFg.spellParts(e.parts));
  A.key('Enter', { ctrlKey: true }); await flush(6);
  ok(A.DU.phase === 'rlocked' && A.W.ui.screen === 'duel', 'A locked and waits: ' + A.DU.phase);
  ok(/Ink drops/.test(A.els.bench.innerHTML) && /inkPond/.test(A.els.bench.innerHTML), 'ink game shown while waiting');
  const ap = A.presence('wf2-' + A.DU.code);
  ok(ap.commit && ap.commit.r === 0 && !ap.reveal, 'A shows only a seal');
  ok(myWords.every(w => !JSON.stringify(ap).includes('"' + w + '"')), 'no words leak');
  B.W.render(); ok(/locked in a final squad/.test(B.els.hud.innerHTML), 'B sees A is ready');
  // ink game: drops fall, taps score, upgrades cost ink
  const I = A.W.Ink; const before = I.state().ink;
  I.tick(3); ok(I.drops().length >= 2, 'drops fall: ' + I.drops().length);
  const d0 = I.drops()[0]; const v = I.tap(d0.id);
  ok(v >= 1 && I.state().ink === before + v && !I.drops().some(x => x.id === d0.id), 'tap catches a drop');
  ok(I.tap(d0.id) === 0, 'a drop counts once');
  I.state().ink = 0; ok(!I.buy('drip'), 'cannot buy without ink');
  I.state().ink = 60; const c = I.cost('drip'); ok(I.buy('drip') && I.state().up.drip === 1 && I.state().ink === 60 - c, 'buy an upgrade');
  I.state().up.sponge = 2; const k0 = I.state().ink; I.tick(2); ok(I.state().ink >= k0 + 3, 'sponge soaks ink');
  const jars = I.state().jars; I.state().ink = I.state().cap - 1; I.tap((I.tick(2), I.drops()[0] || { id: -1 }).id); ok(I.state().jars === jars + 1 || I.drops().length === 0, 'filling the jar shelves it');
  A.W.render(); ok(A.DU.phase === 'rlocked', 'still waiting');
  // B finishes and locks: both fight
  drive(B, true); await flush(10);
  ok(['battle', 'end'].includes(A.DU.phase) && ['battle', 'end'].includes(B.DU.phase), 'both fight: ' + A.DU.phase + ' ' + B.DU.phase);
  const wa = A.DU.last && A.DU.last.winner, wb = B.DU.last && B.DU.last.winner;
  ok((wa === 'me' && wb === 'opp') || (wa === 'opp' && wb === 'me') || (wa === 'draw' && wb === 'draw'), 'pages agree: ' + wa + ' ' + wb);
  ok(A.DU.last.mine.map(d => d.word).join() === myWords.join(), 'A fights with its own words');
  ok(B.DU.last.oppWords.join() === myWords.join(), 'B sees A words');
  ok(A.W.S === null && B.W.S === null, 'race runs end');
  for (let i = 0; i < 400 && A.DU.phase === 'battle'; i++) A.pump(0.5);
  B.click('d_skip', false); B.pump(1);
  ok(A.DU.phase === 'end' && B.DU.phase === 'end', 'race ends: ' + A.DU.phase + ' ' + B.DU.phase);
  ok(/wins the race|You win the race|draw/.test(A.els.bench.innerHTML), 'race result shown');
  A.click('d_back', false); A.W.render();
  // rematch: a new race on a new seed
  const old = A.DU.seed;
  B.click('d_rematch'); await flush();
  ok(/wants a rematch/.test(A.els.bench.innerHTML), 'A sees the rematch ask');
  A.click('d_rematch'); await flush(10);
  ok(A.W.ui.screen === 'game' && B.W.ui.screen === 'game' && A.DU.seed === B.DU.seed && A.DU.seed !== old && A.W.S.race, 'rematch starts a new race');
  // B leaves mid-race: A goes back to waiting, its race run ends
  B.W.act('bag'); B.W.act('abandon'); B.W.act('d_leave'); await flush(10);
  ok(B.W.ui.screen === 'duel' && B.DU.phase === 'lobby' && B.W.S === null, 'B back in the lobby');
  ok(A.W.ui.screen === 'duel' && A.DU.phase === 'wait' && A.W.S === null && /left the race/.test(A.els.bench.innerHTML), 'A told B left: ' + A.W.ui.screen + ' ' + A.DU.phase);
  // solo save still there
  A.click('d_leave'); A.click('d_back'); A.W.render();
  ok(A.W.ui.screen === 'title' && A.html().includes('data-act="continue"'), 'solo save survives the race');
  A.click('continue'); ok(A.W.S && !A.W.S.race && A.W.ui.screen === 'game', 'solo run continues');
  // a quick duel still works after a race
  const C = makePage('raceC', true), E = makePage('raceE', true);
  C.click('duel'); E.click('duel'); await flush(); C.input('duelNick', 'Cy'); E.input('duelNick', 'Eve');
  C.W.act('d_mode', { m: 'quick' }); C.click('d_create'); await flush(); E.input('duelCode', C.DU.code); E.click('d_join'); await flush(10);
  ok(C.DU.phase === 'forge' && E.DU.phase === 'forge' && E.DU.mode === 'quick', 'quick duel still starts');
  for (const p of [A, B, C, E]) for (const chunk of p.html().split('</button>')) if ((chunk.match(/<button/g) || []).length > 1) fails.push(p.me + ' nested button');
  if (fails.length) { console.log([...new Set(fails)].slice(0, 30).join('\n')); console.log('result race ui FAILED', fails.length); process.exit(1); }
  console.log('winner', wa, 'result race ui ok');
})().catch(e => { console.log([...new Set(fails)].slice(0, 30).join('\n')); console.log('crash', e.stack); process.exit(1); });
