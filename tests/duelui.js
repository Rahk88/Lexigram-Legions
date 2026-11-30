// Two (and three) real pages in fake DOMs, joined through an in-memory stand-in for the room capability.
// Plays whole duels by clicking buttons and typing, and checks both pages agree on every round.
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
  const A = makePage('peerA', true), B = makePage('peerB', true);
  WFg = require('./load')();
  A.pump(1); B.pump(1);
  ok(A.btn('duel'), 'title has Duel a friend');
  A.click('duel'); B.click('duel'); await flush();
  ok(/Duel a friend/.test(A.els.bench.innerHTML) && A.btn('d_create'), 'lobby shows');
  A.click('d_create'); await flush();
  ok(/Pick a name first/.test(A.DU.status), 'needs a name');
  A.input('duelNick', 'Ana<b>'); B.input('duelNick', 'Ben');
  A.click('d_create'); await flush();
  ok(A.DU.phase === 'wait' && /^[a-z2-9]{5}$/.test(A.DU.code), 'A waits with a code');
  ok(A.els.bench.innerHTML.includes(A.DU.code.toUpperCase()), 'code shown');
  ok(A.presence('').open === A.DU.code, 'A advertises the open duel in the lobby');
  B.W.render(); await flush();
  ok(B.els.bench.innerHTML.includes('Anab') && !B.els.bench.innerHTML.includes('Ana<b'), 'B sees the open duel with a cleaned name');
  ok(B.btn('d_joinopen') && B.btn('d_joinopen').code === A.DU.code, 'B can join it');
  B.click('d_joinopen'); await flush(10);
  ok(A.DU.phase === 'draft' && B.DU.phase === 'draft', 'both draft: ' + A.DU.phase + ' ' + B.DU.phase);
  ok(A.DU.seed && A.DU.seed === B.DU.seed, 'same match seed');
  ok(A.DU.iAmHost && !B.DU.iAmHost, 'A hosts');
  ok(!A.presence('').open, 'open duel withdrawn once matched');
  const rounds = [];
  for (let g = 0; g < 2; g++) {
    let guard = 0;
    while (guard++ < 8 && A.DU.phase !== 'end') {
      ok(JSON.stringify(A.DU.rack) === JSON.stringify(B.DU.rack), 'same rack round ' + A.DU.round);
      const slots = WFg.duel.rules(A.DU.round).slots;
      const r = A.DU.round;
      // the draft: same offers on both pages, picks stay private
      ok(A.els.bench.innerHTML.includes('Draft a tile') && B.btn('d_pick'), 'draft shown r' + r);
      for (let k = 0; k < 3; k++) {
        ok(A.html().split('d_pick').length === B.html().split('d_pick').length && JSON.stringify(WFg.duel.offers(A.DU.seed, r, A.DU.picks.length)) === JSON.stringify(WFg.duel.offers(B.DU.seed, r, B.DU.picks.length)), 'shared offers r' + r);
        A.key(String(1 + (r + k + g) % 3)); B.W.act('d_pick', { i: String((r * 2 + k) % 3) });
      }
      ok(A.DU.phase === 'forge' && B.DU.phase === 'forge' && A.DU.rack.length === WFg.duel.rules(r).size + 3 && B.DU.rack.length === A.DU.rack.length, 'drafted r' + r);
      { const pr = A.presence('wf2-' + A.DU.code); ok(!(pr.reveal && pr.reveal.r === r) && !(pr.commit && pr.commit.r === r), 'picks not shown before lock'); }
      // A types its words; B clicks tiles for its words
      const aw = pickWords(A.DU.rack, slots, (r * 7 + g) % 53);
      for (const w of aw) { A.key(w[0]); A.key('Backspace'); for (const c of w) A.key(c); A.key('Enter'); }
      const bw = pickWords(B.DU.rack, slots, (r * 11 + 5 + g) % 53);
      for (const w of bw) { const used = new Set(); for (let i = 0; i < w.length; i++) { let ch = w[i]; if (ch === 'q') i++; const t = B.DU.rack.find(t => t.ch === ch && !used.has(t.id) && !B.DU.squad.some(e => e.ids.includes(t.id)) && !B.DU.builder.includes(t.id)); used.add(t.id); B.W.act('d_tile', { id: String(t.id) }); } B.click('d_add'); }
      ok(A.DU.squad.length === aw.length && B.DU.squad.length === bw.length, 'squads built r' + r + ' ' + A.DU.squad.length + ' ' + B.DU.squad.length);
      A.key('Enter', { ctrlKey: true }); await flush();
      ok(A.DU.phase === 'locked', 'A locked');
      const ap = A.presence('wf2-' + A.DU.code);
      ok(ap.commit && ap.commit.r === r && !(ap.reveal && ap.reveal.r === r), 'A shows only a seal before B locks');
      ok(!A.DU.squad[0] || !JSON.stringify(ap).includes(A.DU.squad[0].word) || (ap.reveal && ap.reveal.r !== r), 'no words leak before both lock');
      B.click('d_lock'); await flush(10);
      ok(['battle', 'result'].includes(A.DU.phase) && ['battle', 'result'].includes(B.DU.phase), 'both fight r' + r + ': ' + A.DU.phase + ' ' + B.DU.phase);
      const wa = A.DU.last && A.DU.last.winner, wb = B.DU.last && B.DU.last.winner;
      ok((wa === 'me' && wb === 'opp') || (wa === 'opp' && wb === 'me') || (wa === 'draw' && wb === 'draw'), 'pages agree on round ' + r + ': ' + wa + ' ' + wb);
      ok(A.DU.last.oppWords.join() === B.DU.squad.map(e => e.word).join(), 'A sees B words');
      if (A.Stage || true) { const units = A.W.Stage.scene.units; ok(units.filter(u => u.side === 'e').every(u => u.def.kind === 'word'), 'rival words on the far side'); }
      rounds.push(wa);
      for (let i = 0; i < 400 && A.DU.phase === 'battle'; i++) A.pump(0.5);
      ok(A.DU.phase === 'result', 'A battle finished');
      B.click('d_skip', false); B.pump(1);
      ok(B.DU.phase === 'result', 'B battle finished after skip');
      ok(/wins the round|You win the round|draw/i.test(A.els.bench.innerHTML), 'round result shown');
      A.key('Enter'); B.click('d_next'); await flush(10);
    }
    ok(A.DU.phase === 'end' && B.DU.phase === 'end', 'match ends ' + A.DU.phase + ' ' + B.DU.phase);
    const sa = WFg.duel.score(A.DU.results), sb2 = WFg.duel.score(B.DU.results);
    ok(sa.me === sb2.opp && sa.opp === sb2.me, 'scores mirror ' + JSON.stringify(sa) + JSON.stringify(sb2));
    ok(/wins the duel|You win the duel|draw/.test(A.els.bench.innerHTML), 'final shown');
    const old = A.DU.seed;
    B.click('d_rematch'); await flush();
    ok(/wants a rematch/.test(A.els.bench.innerHTML), 'A sees the rematch ask');
    A.click('d_rematch'); await flush(10);
    ok(A.DU.phase === 'draft' && B.DU.phase === 'draft' && A.DU.seed === B.DU.seed && A.DU.seed !== old && A.DU.round === 1, 'rematch starts a fresh match');
  }
  // a third page is turned away
  const C = makePage('peerC', true); C.click('duel'); await flush(); C.input('duelNick', 'Cy'); C.input('duelCode', A.DU.code.toUpperCase());
  C.click('d_join'); await flush(10);
  ok(C.DU.phase === 'full', 'third player sees the duel is full: ' + C.DU.phase);
  ok(A.DU.phase === 'draft' && B.DU.phase === 'draft', 'players unaffected');
  C.click('d_leave'); await flush();
  // A leaves: B is told and waits for someone new
  A.click('d_leave'); await flush(10);
  ok(B.DU.phase === 'wait' && /left the duel/.test(B.els.bench.innerHTML), 'B told A left: ' + B.DU.phase);
  ok(B.presence('').open === B.DU.code, 'B re-advertises the duel');
  // C takes the free seat; B (now host) starts a new match
  C.click('d_joinopen'); await flush(10);
  ok(B.DU.phase === 'draft' && C.DU.phase === 'draft' && B.DU.iAmHost && B.DU.seed === C.DU.seed, 'new rival gets a fresh match');
  // a tampered reveal fights as an empty squad
  for (let k = 0; k < 3; k++) { B.key('1'); C.key('2'); }
  C.DU.squad = []; B.DU.squad = [];
  const bw = pickWords(B.DU.rack, 3, 9);
  for (const w of bw) { for (const c of w.replace('qu', 'q')) B.key(c); B.key('Enter'); }
  B.click('d_lock'); C.click('d_lock'); await flush(2);
  const cr = roomOf('wf2-' + B.DU.code).members.get('peerC');
  if (cr.presence.reveal) cr.presence.reveal = Object.assign({}, cr.presence.reveal, { sq: [['zzzz', [0, 1, 2, 3]]] });
  notify('wf2-' + B.DU.code); await flush(10);
  ok(B.DU.last && B.DU.last.oppWords.length === 0, 'tampered reveal counts as no words');
  // no room capability: the page says so and stays playable
  const D2 = makePage('peerD', false); D2.click('duel'); await flush();
  D2.input('duelNick', 'Dee'); D2.click('d_create'); await flush();
  ok(/claude\.ai/.test(D2.DU.status), 'no-room message');
  D2.click('d_back'); ok(D2.W.ui.screen === 'title' && D2.btn('start'), 'back to the title');
  for (const p of [A, B, C, D2]) for (const chunk of p.html().split('</button>')) if ((chunk.match(/<button/g) || []).length > 1) fails.push(p.me + ' nested button');
  console.log('rounds played', rounds.length, JSON.stringify(rounds));
  if (fails.length) { console.log([...new Set(fails)].slice(0, 30).join('\n')); console.log('result duel ui FAILED', fails.length); process.exit(1); }
  console.log('result duel ui ok');
})().catch(e => { console.log('crash', e.stack); process.exit(1); });
