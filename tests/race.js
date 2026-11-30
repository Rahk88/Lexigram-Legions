// Race mode: a race run stops at the act 1 boss (or when hearts run out) and forges a final squad;
// the sealed payload rebuilds the same squad on the other page, and bad payloads give an empty squad.
const load = require('./load');
const N = +(process.argv[2] || 40);
let checks = 0; const fails = [];
const ok = (c, m) => { checks++; if (!c) fails.push(m); };
function forgeBest(WF, S) {
  for (let k = 0; k < 8 && S.squad.length < S.slots; k++) {
    const used = new Set(S.squad.map(e => WF.spellParts(e.parts)));
    const w = WF.findWords(S.rack, 40).find(x => !used.has(x.word));
    if (!w) break;
    const r = WF.forge(w.parts); if (!r.ok) break;
  }
}
function drive(WF, S, seed, opts) {
  let guard = 0;
  while (!S.final && guard++ < 800) {
    if (S.mode === 'map') { const ch = WF.mapChoices(); WF.chooseNode(ch[(seed + S.row + 3) % ch.length]); }
    else if (S.mode === 'draft') WF.pickDraft(0);
    else if (S.mode === 'forge') { if (opts && opts.weak) { const w = WF.findWords(S.rack, 40).find(x => x.word.length === 2) || WF.findWords(S.rack, 1)[0]; if (w) WF.forge(w.parts); } else forgeBest(WF, S); if (!S.squad.length) { if (S.swaps > 0) { WF.swapTiles(S.rack.map(t => t.id)); continue; } fails.push('empty squad ' + seed); return; } WF.fight(); }
    else if (S.mode === 'battle') WF.endBattle();
    else if (S.mode === 'reward') { const i = S.rewards.findIndex(r => !WF.needsTiles(r)); WF.chooseReward(i); }
    else if (['shop', 'rest', 'event', 'treasure'].includes(S.mode)) WF.leave();
    else { fails.push('stuck in ' + S.mode + ' seed ' + seed); return; }
  }
}
let outs = 0, bosses = 0;
for (let seed = 1; seed <= N; seed++) {
  const WF = load(); WF.newRun(seed * 7919, 1, { race: true }); const S = WF.s;
  drive(WF, S, seed, { weak: seed % 5 === 0 });
  ok(S.final && S.mode === 'draft', 'seed ' + seed + ' ended in ' + S.mode);
  // the final draft: the same offers as another racer on this seed who took a different road
  const O = load(); O.newRun(seed * 7919, 1, { race: true }); drive(O, O.s, seed + 2, { weak: true });
  const picks = S.picksLeft;
  ok(picks === 3 + (S.relics.includes('satchel') ? 1 : 0), 'final picks ' + picks);
  for (let k = 0; k < 3; k++) {
    ok(JSON.stringify(S.offers.map(t => [t.ch, t.gild, t.wild])) === JSON.stringify(O.s.offers.map(t => [t.ch, t.gild, t.wild])), 'shared final offers, seed ' + seed + ' pick ' + k);
    WF.pickDraft(k % 3); O.pickDraft((k + 1) % 3);
  }
  while (S.mode === 'draft') WF.pickDraft(0);
  ok(S.mode === 'forge', 'draft ends in the forge');
  ok(S.act === 0, 'seed ' + seed + ' went past act 1');
  if (S.out) outs++; else bosses++;
  ok(S.muses === 0 && WF.hint() === null, 'muse should be off in the final');
  ok(S.foes.length === 0, 'no foes in the final');
  ok(S.rack.length >= 9, 'final rack size');
  forgeBest(WF, S);
  ok(WF.fight() === null && S.mode === 'forge', 'fight is closed in the final');
  if (!S.final) { console.log("not final", seed, S.mode, S.act, S.row, S.hearts, fails.filter(f => /22/.test(f))); process.exit(1); }
  const fin = JSON.parse(JSON.stringify(WF.finalPayload()));
  ok(JSON.stringify(fin).length < 3000, 'payload small');
  const a = WF.squadDefs(), b = WF.finalDefs(fin);
  ok(a.length === b.length && a.length > 0, 'rebuilt squad length ' + a.length + '/' + b.length);
  ok(JSON.stringify(a) === JSON.stringify(b), 'rebuilt squad matches, seed ' + seed);
  // serialize/restore keeps the final
  const j = WF.serialize(); WF.restore(j); ok(WF.s.final && WF.s.mode === 'forge', 'restore keeps final');
  // tampering
  const bad = [
    Object.assign({}, fin, { rel: fin.rel.concat(['nonsense']) }),
    Object.assign({}, fin, { sq: fin.sq.map((e, i) => i ? e : ['zzzzq', e[1], e[2]]) }),
    Object.assign({}, fin, { sq: fin.sq.map((e, i) => i ? e : [e[0], e[1].map((t, k) => k ? t : [t[0], 9, t[2], t[3]]), e[2]]) }),
    Object.assign({}, fin, { sq: fin.sq.concat(fin.sq.slice(0, 1)) }),
    Object.assign({}, fin, { v: 2 }),
    null, 'x', { v: 1, rel: [], sq: [['a', [['a', 0, '', 0]], 0]] },
  ];
  for (const x of bad) ok(WF.finalDefs(x).length === 0, 'tampered payload accepted, seed ' + seed);
  // the race fight agrees on both pages
  const WF2 = load(); WF2.newRun(seed * 104729, 1, { race: true }); drive(WF2, WF2.s, seed + 1); forgeBest(WF2, WF2.s);
  const fin2 = JSON.parse(JSON.stringify(WF2.finalPayload()));
  const h = WF.duel.race(fin, fin2, true), g = WF2.duel.race(fin, fin2, false);
  ok((h.winner === 'me') === (g.winner === 'opp') && (h.winner === 'draw') === (g.winner === 'draw'), 'race winners disagree');
  ok(h.B && g.B && h.B.events.length === g.B.events.length, 'race battles differ');
  ok(h.B.units.filter(u => u.side === 'p').length === h.mine.length && g.B.units.filter(u => u.side === 'p').length === g.mine.length, 'my words stand on side p');
}
// same seed and node, same offers
{
  const A = load(); A.newRun(4242, 1, { race: true }); const B = load(); B.newRun(4242, 1, { race: true });
  const c = A.mapChoices()[0]; A.chooseNode(c); B.chooseNode(c);
  ok(JSON.stringify(A.s.offers) === JSON.stringify(B.s.offers), 'same first offers');
  ok(A.s.rs === B.s.rs, 'same node seed');
}
// out of hearts goes to the final, not game over
{
  const WF = load(); WF.newRun(99, 1, { race: true }); const S = WF.s; S.hearts = 1;
  WF.chooseNode(WF.mapChoices()[0]);
  while (S.mode !== 'forge' && S.mode !== 'draft' && S.mode === 'map') WF.chooseNode(WF.mapChoices()[0]);
  while (S.mode === 'draft') WF.pickDraft(0);
  if (S.mode === 'forge') { const w = WF.findWords(S.rack, 60).filter(x => x.word.length === 2).pop() || WF.findWords(S.rack, 60).pop(); WF.forge(w.parts); S.foes.forEach(f => { f.hp = 9999; f.atk = 999; }); WF.fight(); WF.endBattle(); }
  ok(S.final && S.out && S.mode === 'draft', 'out of hearts should go to the final draft, got ' + S.mode);
}
// a normal run is unchanged
{ const WF = load(); WF.newRun(5, 1); ok(!WF.s.race && !WF.s.final, 'solo run has no race flags'); }
console.log((fails.length ? 'FAIL ' : 'ok ') + checks + ' checks, ' + bosses + ' beat the boss, ' + outs + ' ran out of hearts');
if (fails.length) { console.log(fails.slice(0, 20).join('\n')); process.exit(1); }
