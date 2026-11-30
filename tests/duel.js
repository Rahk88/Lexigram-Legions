// Duel helpers: shared racks, validation, and both pages agreeing on every round.
const WF = require('./load')();
const D = WF.duel;
let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL', m); } };
// racks are shared and well formed
for (let s = 1; s < 200; s++) for (let r = 1; r <= 5; r++) {
  const a = D.rack(s * 7919, r), b = D.rack(s * 7919, r);
  ok(JSON.stringify(a) === JSON.stringify(b), 'same rack ' + s + ' ' + r);
  ok(a.length === D.rules(r).size, 'rack size');
  ok(a.filter(t => 'aeiou'.includes(t.ch)).length >= 4, 'vowels');
}
ok(JSON.stringify(D.rack(5, 1)) !== JSON.stringify(D.rack(5, 2)), 'rounds differ');
// build a squad greedily from the rack with findWords-like search over the dictionary
function squadFor(rk, round, skip) {
  const sq = []; const used = new Set();
  const words = [...WF.ENABLE].filter(w => w.length >= 3 && w.length <= 7);
  for (let k = skip || 0; k < words.length && sq.length < D.rules(round).slots; k += 37) {
    const w = words[k]; const idx = []; const u2 = new Set(used); let okw = true;
    for (let i = 0; i < w.length; i++) {
      let ch = w[i]; if (ch === 'q') { if (w[i + 1] !== 'u') { okw = false; break; } i++; }
      const t = rk.findIndex((t, j) => t.ch === ch && !u2.has(j)); if (t < 0) { okw = false; break; } u2.add(t); idx.push(t);
    }
    if (okw) { sq.push([w, idx]); idx.forEach(i => used.add(i)); }
  }
  return sq;
}
let decided = 0, flips = 0;
for (let s = 1; s <= 40; s++) {
  const seed = s * 104729;
  for (let r = 1; r <= 5; r++) {
    const rk = D.rack(seed, r);
    const hs = squadFor(rk, r, s % 37), gs = squadFor(rk, r, (s * 3 + 11) % 37);
    ok(D.check(rk, hs, r) !== null, 'own squad valid ' + JSON.stringify(hs));
    const hostView = D.round(seed, r, hs, gs, true), guestView = D.round(seed, r, hs, gs, false);
    const agree = (hostView.winner === 'draw' && guestView.winner === 'draw') || (hostView.winner === 'me' && guestView.winner === 'opp') || (hostView.winner === 'opp' && guestView.winner === 'me');
    ok(agree, 'pages agree ' + seed + ' r' + r + ' ' + hostView.winner + ' ' + guestView.winner);
    if (hostView.B) {
      decided++;
      // from each page's view, my words are on side p and the battle winner matches
      ok((hostView.B.winner === 'p') === (hostView.winner === 'me'), 'host view winner');
      ok((guestView.B.winner === 'p') === (guestView.winner === 'me'), 'guest view winner');
      const hp = hostView.B.units.filter(u => u.side === 'p').map(u => u.def.word).join(',');
      ok(hp === hostView.mine.map(d => d.word).join(','), 'host words on p');
      const gp = guestView.B.units.filter(u => u.side === 'p').map(u => u.def.word).join(',');
      ok(gp === guestView.mine.map(d => d.word).join(','), 'guest words on p');
      const end = guestView.B.events[guestView.B.events.length - 1];
      ok(end.k === 'end' && end.w === guestView.B.winner, 'end event flipped');
      if (r % 2 === 0) flips++;
    }
  }
}
ok(decided > 150 && flips > 50, 'rounds were played ' + decided + ' ' + flips);
// cheating and junk are rejected
const rk = D.rack(99, 1);
ok(D.check(rk, [['zzz', [0, 1, 2]]], 1) === null, 'letters must match the tiles');
ok(D.check(rk, 'x', 1) === null, 'junk');
ok(D.check(rk, [['ab', [0, 0]]], 1) === null, 'repeat tile');
ok(D.check(rk, [['ab', [0, 99]]], 1) === null, 'out of range');
const four = [0, 1, 2, 3].map(i => ['a', [i]]);
ok(D.check(rk, four, 1) === null, 'too many words');
ok(D.defs(rk, [['zzz', [0, 1, 2]]], 1).length === 0, 'invalid squad fights empty');
// one side empty: the other wins; both empty: draw
const one = squadFor(D.rack(77, 1), 1, 3);
ok(D.round(77, 1, one, [], true).winner === 'me', 'empty guest loses');
ok(D.round(77, 1, one, [], false).winner === 'opp', 'guest sees loss');
ok(D.round(77, 2, [], one.length ? squadFor(D.rack(77, 2), 2, 3) : [], true).winner === 'opp', 'empty host loses');
ok(D.round(77, 1, [], [], true).winner === 'draw', 'both empty draw');
// seal
ok(D.seal([['cat', [1, 2, 3]]], 'abc') === D.seal([['cat', [1, 2, 3]]], 'abc'), 'seal stable');
ok(D.seal([['cat', [1, 2, 3]]], 'abc') !== D.seal([['cat', [1, 2, 4]]], 'abc'), 'seal changes');
ok(D.seal([['cat', [1, 2, 3]]], 'abc') !== D.seal([['cat', [1, 2, 3]]], 'abd'), 'seal salted');
// score
ok(D.score(['me', 'me', 'me']).winner === 'me', 'three wins');
ok(!D.score(['me', 'opp', 'draw']).over, 'not over');
ok(D.score(['me', 'opp', 'draw', 'draw', 'draw']).winner === 'draw', 'draw after five');
ok(D.score(['opp', 'me', 'opp', 'opp']).winner === 'opp', 'opp wins');
console.log(fails ? fails + ' of ' + n + ' duel checks failed' : 'all ' + n + ' duel checks passed');
process.exit(fails ? 1 : 0);
