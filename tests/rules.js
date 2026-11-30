// Rule checks for Word Forge II's pure core.
const load = require('./load');
const fails = []; let n = 0; const ok = (c, m) => { n++; if (!c) fails.push(m); };
const WF = load();
// dictionary
for (const w of ['cat', 'tower', 'quiz', 'quiet', 'cats', 'baked', 'stopped', 'running', 'happier', 'boxes', 'quickly', 'forge', 'words', 'dragon', 'gilded']) ok(WF.isWord(w), 'should accept ' + w);
for (const w of ['xq', 'zzz', 'theing', 'harmonys', 'boxs', 'qit', 'a', 'abcde', 'cat1']) ok(!WF.isWord(w), 'should reject ' + w);
ok(WF.DICT.size > 5000, 'dictionary has 5000+ words');
ok(WF.ENABLE.size > 170000, 'full ENABLE list loaded');
for (const w of ['aa', 'qat', 'zax', 'xu', 'jo', 'muzjiks', 'syzygy', 'oxyphenbutazone', 'email']) ok(WF.isWord(w), 'should accept ' + w);
// fighters
const T = (s, gild) => s.split('').map((ch, i) => ({ tile: { id: i, ch, gild: gild || 0 }, ch }));
let f = WF.rawFighter(T('cat'));
ok(f.hp === 23 && Math.abs(f.atk - (1 + 5 * 0.7)) < 1e-9 && !f.mystic && f.tr.cleave === 1, 'CAT stats: 23 HP, 4.5 ATK, cleave');
f = WF.rawFighter(T('idea')); ok(f.mystic && f.hp === 28 * 0.75, 'IDEA is a mystic with 25% less HP');
f = WF.rawFighter(T('dragon')); ok(f.rank === 'Champion' && Math.abs(f.hp - 38 * 1.2) < 1e-9, '6 letters = Champion +20%');
f = WF.rawFighter(T('qiz')); ok(f.word === 'quiz' && f.len === 4 && f.tr.quake === 1 && f.tr.zap === 1, 'Q tile spells Qu');
f = WF.rawFighter(T('cat', 1)); ok(Math.abs(f.atk - (1 + 11 * 0.7)) < 1e-9, 'gilded tiles add 2 value each');
const wild = [{ tile: { id: 1, ch: '?', wild: true }, ch: 'z' }, { tile: { id: 2, ch: 'a' }, ch: 'a' }, { tile: { id: 3, ch: 'p' }, ch: 'p' }];
f = WF.rawFighter(wild); ok(f.word === 'zap' && !f.tr.zap && f.sum === 4, 'blank adds no value or trait');
// simulate basics
const D = o => WF.mkDef(Object.assign({ name: 'X', hp: 20, atk: 5, tr: {} }, o));
let B = WF.simulate([D({ hp: 100, atk: 10 })], [D({ hp: 30, atk: 1 })]);
ok(B.winner === 'p' && B.events[B.events.length - 1].k === 'end', 'stronger side wins, end event last');
B = WF.simulate([D({ hp: 100, atk: 10, tr: { pierce: 1 } })], [D({ hp: 30, atk: 1, tr: { ward: 2, guard: 3, bulwark: 1 } })]);
ok(!B.events.some(e => e.k === 'ward') && B.events.filter(e => e.k === 'dmg' && e.u === 1)[0].d === 10, 'pierce ignores ward, guard and shield');
B = WF.simulate([D({ hp: 100, atk: 10 })], [D({ hp: 30, atk: 1, tr: { ward: 1 } })]);
ok(B.events.filter(e => e.k === 'ward').length === 2, 'one W blocks two hits');
B = WF.simulate([D({ hp: 100, atk: 10 })], [D({ hp: 50, atk: 1, tr: { guard: 2 } })]);
ok(B.events.find(e => e.k === 'dmg' && e.u === 1).d === 8, 'guard reduces each hit');
B = WF.simulate([D({ hp: 100, atk: 2, tr: { venom: 1 } })], [D({ hp: 60, atk: 1 })]);
ok(B.events.some(e => e.k === 'dmg' && e.kind === 'poison'), 'venom poisons');
B = WF.simulate([D({ hp: 5, atk: 1, tr: { volatile: 1 } }), D({ hp: 50, atk: 1 })], [D({ hp: 200, atk: 10 })]);
ok(B.events.some(e => e.k === 'dmg' && e.kind === 'blast' && e.d === 8), 'volatile blasts on death');
B = WF.simulate([D({ hp: 5, atk: 10, tr: { legacy: 1 } }), D({ hp: 50, atk: 1 })], [D({ hp: 200, atk: 10 })]);
ok(B.events.some(e => e.k === 'buff' && e.why === 'legacy' && e.u === 1 && e.atk === 6), 'legacy passes half ATK back');
B = WF.simulate([D({ hp: 50, atk: 1, tr: { quake: 1 } })], [D({ hp: 4, atk: 1 }), D({ hp: 4, atk: 1 })]);
ok(B.winner === 'p' && B.events.filter(e => e.k === 'die').length === 2 && B.events.find(e => e.k === 'die').t === 0, 'quake hits all foes at the start');
B = WF.simulate([D({ hp: 999, atk: 1 }), D({ hp: 999, atk: 1 }), D({ hp: 50, atk: 30 })], [D({ hp: 999, atk: 1 })]);
ok(!B.events.some(e => e.k === 'atk' && e.u === 2), 'melee in third spot never attacks');
B = WF.simulate([D({ hp: 999, atk: 1 }), D({ hp: 999, atk: 1 }), D({ hp: 50, atk: 3, ranged: true })], [D({ hp: 999, atk: 1 }), D({ hp: 30, atk: 1 })]);
ok(B.events.find(e => e.k === 'atk' && e.u === 2).tg === 4, 'ranged fighters hit the weakest foe');
B = WF.simulate([D({ hp: 9999, atk: 1, tr: { mend: 3 } })], [D({ hp: 9999, atk: 1, tr: { mend: 3 } })]);
ok(B.dur < 120 && B.events.some(e => e.k === 'flood'), 'stalemates end through the ink flood');
const B1 = JSON.stringify(WF.simulate([D({ atk: 4, tr: { keen: 1, fury: 1 } })], [D({ atk: 3, tr: { grit: 1, thorns: 1 } })]));
const B2 = JSON.stringify(WF.simulate([D({ atk: 4, tr: { keen: 1, fury: 1 } })], [D({ atk: 3, tr: { grit: 1, thorns: 1 } })]));
ok(B1 === B2, 'battles are deterministic');
// run flow
WF.newRun(42, 1); const S = WF.s;
ok(S.mode === 'map' && S.bag.length === 44 && S.hearts === 3 && S.map.length === WF.ROWS + 1 && S.map[WF.ROWS][0].t === 'boss', 'run starts on the map with a 44-tile bag and a boss at the top');
ok(JSON.stringify(WF.mapChoices()) === JSON.stringify(S.map[0].map(n => n.c)), 'first row is open');
const WF2 = load(); WF2.newRun(42, 1); ok(JSON.stringify(WF2.s.map) === JSON.stringify(S.map), 'same seed, same map');
const goFight = (st, wf) => { st.mode = 'map'; st.row = -1; st.map[0][0].t = 'fight'; wf.chooseNode(0); };
goFight(S, WF);
ok(S.mode === 'draft' && S.rack.length === 7 && S.offers.length === 3 && S.slots === 3, 'a fight node starts a draft with 7 tiles and 3 offers');
while (S.mode === 'draft') WF.pickDraft(0);
ok(S.mode === 'forge' && S.rack.length === 10, 'after 3 picks the rack has 10 tiles');
S.rack.push({ id: 801, ch: 'c', gild: 0 }, { id: 802, ch: 'a', gild: 0 }, { id: 803, ch: 't', gild: 0 }, { id: 804, ch: 'x', gild: 0 }, { id: 805, ch: 'q', gild: 0 });
ok(!WF.check([{ id: 804, ch: 'x' }, { id: 803, ch: 't' }]).ok, 'XT rejected');
ok(!WF.check([{ id: 801, ch: 'c' }, { id: 801, ch: 'c' }]).ok, 'same tile twice rejected');
let r = WF.forge([{ id: 801, ch: 'c' }, { id: 802, ch: 'a' }, { id: 803, ch: 't' }]); ok(r.ok && S.squad.length === 1 && !S.rack.some(t => t.id === 801), 'forge CAT moves its tiles out of the rack');
S.rack.push({ id: 811, ch: 'c', gild: 0 }, { id: 812, ch: 'a', gild: 0 }, { id: 813, ch: 't', gild: 0 });
ok(!WF.check([{ id: 811, ch: 'c' }, { id: 812, ch: 'a' }, { id: 813, ch: 't' }]).ok, 'same word twice in a battle rejected');
ok(WF.unforge(0) && S.squad.length === 0 && S.rack.some(t => t.id === 801), 'unforge returns tiles');
const before = S.rack.length; const sw0 = S.swaps; ok(WF.swapTiles([S.rack[0].id, S.rack[1].id]) && S.rack.length === before && S.swaps === sw0 - 1, 'swap keeps rack size and uses a swap');
WF.forge([{ id: 801, ch: 'c' }, { id: 802, ch: 'a' }, { id: 803, ch: 't' }]);
const h = WF.hint(); ok(h && h.word !== 'cat' && S.muses === 0 && WF.hint() === null, 'muse gives one new word per battle');
const Bt = WF.fight(); ok(S.mode === 'battle' && Bt.words[0] === 'cat', 'fight starts a battle');
const j = WF.serialize(); const WF3 = load(); ok(WF3.restore(j) && WF3.s.mode === 'battle' && WF3.s.battle && WF3.s.battle.winner === Bt.winner, 'a saved battle restores to the same result');
WF.endBattle(); ok(S.mode === 'reward' || S.mode === 'over', 'battle leads to reward');
ok(WF.chooseReward(-1) && S.mode === 'map', 'skipping a reward returns to the map');
// links
ok(JSON.stringify(WF.links(['forge', 'ember', 'reign'])) === '[1,2,1]' && JSON.stringify(WF.links(['cat', 'dog'])) === '[0,0]', 'links: last letter meets first letter');
// losing costs hearts; a lost boss is retried; 0 hearts ends the run
WF.newRun(7, 1); const S2 = WF.s;
const forceLose = () => { while (S2.mode === 'draft') WF.pickDraft(0); S2.rack.push({ id: 991, ch: 'a', gild: 0 }, { id: 992, ch: 't', gild: 0 }); WF.forge([{ id: 991, ch: 'a' }, { id: 992, ch: 't' }]); WF.fight(); S2.battle.winner = 'e'; WF.endBattle(); };
S2.row = WF.ROWS - 1; ok(JSON.stringify(WF.mapChoices()) === '[1]' && WF.chooseNode(1) && S2.node === 'boss' && S2.foes.some(f => f.boss), 'the last row leads to the boss');
forceLose(); ok(S2.hearts === 2 && S2.mode === 'reward', 'losing costs a heart'); WF.chooseReward(-1); ok(S2.mode === 'draft' && S2.node === 'boss', 'lost boss fight is retried');
forceLose(); WF.chooseReward(-1); forceLose(); ok(S2.mode === 'over' && S2.hearts === 0, 'run ends at 0 hearts');
// beating a boss moves to the next act
WF.newRun(8, 1); const S5 = WF.s; S5.row = WF.ROWS - 1; WF.chooseNode(1);
while (S5.mode === 'draft') WF.pickDraft(0); S5.rack.push({ id: 981, ch: 'a', gild: 0 }, { id: 982, ch: 't', gild: 0 }); WF.forge([{ id: 981, ch: 'a' }, { id: 982, ch: 't' }]); WF.fight(); S5.battle.winner = 'p'; WF.endBattle();
ok(S5.rewardKind === 'boss' && S5.rewards.length && S5.rewards.every(x => x.k === 'relic'), 'a boss drops relics');
WF.chooseReward(0); ok(S5.act === 1 && S5.mode === 'map' && S5.row === -1, 'beating the boss starts Act II');
// burn floor and gild
WF.newRun(9, 1); const S3 = WF.s; S3.mode = 'reward'; S3.node = 'fight'; S3.rewards = [{ k: 'burn', n: 3 }, { k: 'gild', n: 2 }];
S3.bag = S3.bag.slice(0, 21); ok(!WF.chooseReward(0, S3.bag.slice(0, 3).map(t => t.id)), 'burn cannot shrink the bag under 20');
ok(WF.chooseReward(0, [S3.bag[0].id]) && S3.bag.length === 20, 'burn removes tiles');
S3.mode = 'reward'; S3.rewards = [{ k: 'gild', n: 2 }]; const g = S3.bag[3]; ok(WF.chooseReward(0, [g.id]) && g.gild === 1, 'gild adds a level');
// every node type can be entered and left
for (const t of ['shop', 'rest', 'event', 'treasure']) {
  WF.newRun(20, 1); const St = WF.s; St.map[0][0].t = t; WF.chooseNode(0);
  ok(St.mode === t, t + ' node opens');
  if (t === 'shop') ok(WF.leave() && St.mode === 'map', 'leave the shop');
  if (t === 'treasure') ok(WF.takeTreasure(0) && St.mode === 'map', 'take a treasure');
  if (t === 'rest') { const i = St.restOpts.findIndex(o => !WF.needsTiles(o)); ok(i >= 0 && WF.restChoose(i) && St.mode === 'map', 'rest choice'); }
  if (t === 'event') { const i = St.event.opts.findIndex(o => WF.eventOk(o) && !o.op); ok(i >= 0 && WF.eventChoose(i) && St.mode === 'map', 'event choice'); }
}
// relics
WF.newRun(11, 1); const S4 = WF.s; goFight(S4, WF); while (S4.mode === 'draft') WF.pickDraft(0);
S4.relics = ['mirror', 'paper']; S4.squad = [{ parts: T('level'), n: 0 }];
const d = WF.squadDefs()[0]; const raw = WF.rawFighter(T('level'));
ok(d.hp === Math.round(raw.hp * 2 * WF.heatOf(S4)) && d.shield === 14, 'Palindrome Mirror doubles, Paper Shield adds 14: ' + d.hp + ' ' + d.shield);
console.log(n, 'checks');
console.log('result', fails.length ? 'FAIL ' + fails.join(' | ') : 'rules ok');
if (fails.length) process.exitCode = 1;
