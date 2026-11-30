// Seeded auto-play: a greedy bot drives the real rules API through the map, shops, rests and events.
// Every run must reach an end screen.
const load = require('./load');
const N = +(process.argv[2] || 30), diff = process.argv[3] != null ? +process.argv[3] : 1, verbose = process.argv.includes('-v');
const fails = []; const out = []; const NK = {};
function bestDraft(WF, S) {
  let best = 0, bi = 0;
  S.offers.forEach((t, i) => { const w = WF.findWords(S.rack.concat([t]), 1)[0]; const p = w ? w.power : 0; if (p > best) { best = p; bi = i; } });
  return bi;
}
function tilePick(WF, S, rw) {
  const ok = S.bag.filter(t => WF.canTarget(rw, t));
  if (rw.k === 'gild') return ok.sort((a, b) => WF.tileVal(b) - WF.tileVal(a)).slice(0, rw.n).map(t => t.id);
  if (rw.k === 'burn') return S.bag.length - rw.n < 20 ? [] : S.bag.filter(t => 'uiv'.includes(t.ch)).slice(0, rw.n).map(t => t.id);
  if (rw.k === 'rune' || rw.k === 'dup') { const t = ok.sort((a, b) => WF.tileVal(b) - WF.tileVal(a))[0]; return t ? [t.id] : null; }
  return [];
}
function play(seed) {
  const WF = load(); WF.newRun(seed, diff); const S = WF.s;
  let guard = 0; const visits = {};
  while (S.mode !== 'over' && S.mode !== 'won' && guard++ < 1500) {
    if (guard % 37 === 0) { const j = WF.serialize(); WF.restore(j); if (WF.s !== S && WF.s) { /* restored object replaces S */ return finish(WF, seed, visits, play2(WF, seed, visits)); } }
    if (!step(WF, S, seed, visits)) break;
  }
  return finish(WF, seed, visits);
}
function play2(WF, seed, visits) { const S = WF.s; let guard = 0; while (S.mode !== 'over' && S.mode !== 'won' && guard++ < 1500) if (!step(WF, S, seed, visits)) break; return true; }
function step(WF, S, seed, visits) {
  if (S.mode === 'map') {
    const ch = WF.mapChoices(); if (!ch.length) { fails.push('no map choices'); return false; }
    const row = S.row + 1; const nodes = ch.map(c => ({ c, t: S.map[row][row === WF.ROWS ? 0 : c].t }));
    const pref = t => t === 'rest' ? (S.hearts < S.maxHearts ? 0 : 3) : t === 'shop' ? (S.ink >= 40 ? 1 : 6) : t === 'treasure' ? 1 : t === 'event' ? 2 : t === 'elite' ? (S.hearts >= 2 ? 2 + (seed % 2) : 7) : t === 'fight' ? 3 : 4;
    nodes.sort((a, b) => pref(a.t) - pref(b.t) || ((a.c + seed) % 3) - ((b.c + seed) % 3));
    visits[nodes[0].t] = (visits[nodes[0].t] || 0) + 1;
    if (!WF.chooseNode(nodes[0].c)) { fails.push('chooseNode'); return false; }
    return true;
  }
  if (S.mode === 'draft') { if (!WF.pickDraft(bestDraft(WF, S))) fails.push('draft'); return true; }
  if (S.mode === 'forge') {
    if (S.swaps > 0 && seed % 2 === 0) {
      const top = WF.findWords(S.rack, 1)[0];
      if (!top || top.word.length < 4) { const ids = S.rack.slice().sort((a, b) => WF.tileVal(a) - WF.tileVal(b)).slice(0, 3).map(t => t.id); WF.swapTiles(ids); }
    }
    const firsts = WF.findWords(S.rack, 25); let plan = null, planV = -1;
    for (const f of firsts) {
      let rack = S.rack.filter(t => !f.parts.some(p => p.id === t.id)); const ws = [f]; const used = new Set([f.word]);
      while (ws.length < S.slots) { const w = WF.findWords(rack, 30).find(x => !used.has(x.word)); if (!w) break; ws.push(w); used.add(w.word); rack = rack.filter(t => !w.parts.some(p => p.id === t.id)); }
      let hp = 0, atk = 0; for (const w of ws) { const rf = WF.rawFighter(w.parts.map(p => ({ tile: S.rack.find(t => t.id === p.id), ch: p.ch }))); hp += rf.hp + rf.shield; atk += rf.atk; }
      const v = hp * atk; if (v > planV) { planV = v; plan = ws; }
    }
    for (const w of plan || []) { const r = WF.forge(w.parts); if (!r.ok) { fails.push('forge ' + w.word + ' ' + r.why); break; } }
    if (!S.squad.length) {
      if (S.swaps > 0) { WF.swapTiles(S.rack.map(t => t.id)); return true; }
      fails.push('no word possible seed ' + seed + ' rack ' + S.rack.map(t => t.ch).join('')); return false;
    }
    WF.autoOrder();
    const B = WF.fight();
    if (verbose) console.log('a' + S.act + 'r' + S.row, S.node, B.words.join(','), 'vs', S.foes.map(f => f.name + ' ' + f.hp + '/' + f.atk).join(', '), '->', B.winner, B.dur.toFixed(1) + 's');
    if (B.dur >= 119) fails.push('battle hit time cap ' + S.node);
    const nk = S.node + S.act; NK[nk] = NK[nk] || [0, 0]; NK[nk][B.winner === 'p' ? 0 : 1]++;
    WF.endBattle();
    return true;
  }
  if (S.mode === 'reward') {
    const pref = ['relic', 'tile', 'gild', 'rune', 'heart', 'wild', 'burn'];
    let i = 0, bi = 99; S.rewards.forEach((r, j) => { const p = pref.indexOf(r.k); if (p < bi) { bi = p; i = j; } });
    if (S.hearts < S.maxHearts - 1) { const h = S.rewards.findIndex(r => r.k === 'heart'); if (h >= 0) i = h; }
    if (seed % 3 === 0) i = seed % S.rewards.length;
    if (seed % 7 === 0) i = -1;
    const rw = S.rewards[i]; let ids = rw && WF.needsTiles(rw) ? tilePick(WF, S, rw) : [];
    if (ids === null) i = -1;
    if (!WF.chooseReward(i, ids || [])) { if (!WF.chooseReward(-1)) fails.push('reward ' + (rw && rw.k)); }
    return true;
  }
  if (S.mode === 'shop') {
    const items = S.shop.items.map((it, i) => ({ it, i })).filter(x => !x.it.sold && x.it.price <= S.ink && !(x.it.k === 'heart' && S.hearts >= S.maxHearts));
    const order = ['relic', 'heart', 'rune', 'tile', 'gild'];
    items.sort((a, b) => order.indexOf(a.it.k) - order.indexOf(b.it.k));
    const x = items.find(x => order.includes(x.it.k));
    if (x) { const ids = WF.needsTiles(x.it) ? tilePick(WF, S, x.it) : []; if (ids && WF.shopBuy(x.i, ids)) return true; }
    WF.leave(); return true;
  }
  if (S.mode === 'rest') {
    let i = S.hearts < S.maxHearts ? 0 : 1 + (seed % 3);
    const o = S.restOpts[i]; const ids = WF.needsTiles(o) ? tilePick(WF, S, o) : [];
    if (!WF.restChoose(i, ids || [])) { if (!WF.restChoose(1, tilePick(WF, S, S.restOpts[1]))) fails.push('rest'); }
    return true;
  }
  if (S.mode === 'treasure') { WF.takeTreasure(seed % 2); return true; }
  if (S.mode === 'event') {
    const opts = S.event.opts.map((o, i) => ({ o, i })).filter(x => WF.eventOk(x.o));
    const x = opts[seed % opts.length]; const ids = x.o.op ? tilePick(WF, S, x.o.op) : [];
    if (!WF.eventChoose(x.i, ids || [])) { const last = S.event.opts.length - 1; if (!WF.eventChoose(last, [])) { fails.push('event ' + S.event.id + ' ' + x.o.label); return false; } }
    return true;
  }
  fails.push('stuck in ' + S.mode); return false;
}
function finish(WF, seed, visits) {
  const S = WF.s;
  const r = { seed, mode: S.mode, act: S.act, row: S.row, hearts: S.hearts, score: S.score, wins: S.stats.wins, fights: S.fights, relics: S.relics.length, bag: S.bag.length, ink: S.ink, best: S.stats.best && S.stats.best.word };
  out.push(r); if (verbose || N <= 12) console.log(JSON.stringify(r), JSON.stringify(visits));
}
for (let i = 1; i <= N; i++) { try { play(i * 101 + 7); } catch (e) { fails.push('seed ' + i + ' threw ' + e.stack); } }
const ended = out.filter(r => r.mode === 'over' || r.mode === 'won').length;
const won = out.filter(r => r.mode === 'won').length;
console.log('diff', diff, 'ended', ended, '/', out.length, 'won', won, 'avg fights', (out.reduce((a, r) => a + r.fights, 0) / out.length).toFixed(1), 'avg score', Math.round(out.reduce((a, r) => a + r.score, 0) / out.length));
const hist = {}; out.forEach(r => { const k = r.mode === 'won' ? 'won' : 'a' + (r.act + 1) + (r.row >= 6 ? 'boss' : 'r' + r.row); hist[k] = (hist[k] || 0) + 1; }); console.log('end at', JSON.stringify(hist));
console.log('won/lost by node', JSON.stringify(NK));
if (ended < out.length) fails.push('some runs never reached an end screen');
console.log('result', fails.length ? 'FAIL ' + [...new Set(fails)].slice(0, 8).join('; ') : 'bot ok');
if (fails.length) process.exitCode = 1;
