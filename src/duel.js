
// Live duels: seeded shared racks, squad building and validation, round resolution. Pure, no DOM.
WF.duel = (function () {
  'use strict';
  const ROUNDS = 5, TO_WIN = 3, PICKS = 3;
  // each round: a shared rack, then a 3-pick draft (same offers for both players), then forging
  const RACK = [9, 9, 11, 11, 13], SLOTS = [3, 3, 4, 4, 5], TIME = [80, 95, 110, 125, 140];
  // Scrabble letter distribution, no blanks (the Q tile spells QU)
  const BAG = { a: 9, b: 2, c: 2, d: 4, e: 12, f: 2, g: 3, h: 2, i: 9, j: 1, k: 1, l: 4, m: 2, n: 6, o: 8, p: 2, q: 1, r: 6, s: 4, t: 6, u: 4, v: 2, w: 2, x: 1, y: 2, z: 1 };
  const VOW = 'aeiou';
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function rules(round) { const i = Math.max(1, Math.min(ROUNDS, round)) - 1; return { size: RACK[i], slots: SLOTS[i], time: TIME[i], picks: PICKS }; }
  // Both players get the same rack for a given match seed and round.
  function rack(seed, round) {
    const r = rng((seed ^ Math.imul(round + 1, 0x9E3779B1)) >>> 0);
    const { size } = rules(round);
    const pool = []; for (const c in BAG) for (let i = 0; i < BAG[c]; i++) pool.push(c);
    for (let tries = 0; tries < 50; tries++) {
      const p = pool.slice();
      for (let i = p.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
      const hand = p.slice(0, size);
      const v = hand.filter(c => VOW.includes(c)).length, need = size >= 12 ? 4 : 3;
      if (v >= need && size - v >= need + 1 && (!hand.includes('q') || hand.includes('u') || v >= 5)) { hand.sort(); return finish(hand); }
    }
    return finish('aeioustrnlcdpmgh'.slice(0, size).split('').sort());
    function finish(hand) {
      const tiles = hand.map((ch, i) => ({ id: i, ch, gild: 0 }));
      const gilds = round >= 5 ? 2 : round >= 3 ? 1 : 0;
      for (let g = 0; g < gilds; g++) tiles[Math.floor(r() * tiles.length)].gild++;
      return tiles;
    }
  }
  // The draft: pick k of a round offers the same three tiles on both pages (one vowel, two weighted letters).
  const OFFER_W = { a: 5, e: 6, i: 5, o: 5, u: 3, r: 4, t: 4, n: 4, s: 5, l: 4, d: 4, h: 4, b: 3, c: 3, m: 3, p: 3, g: 3, f: 3, k: 3, w: 3, v: 2, y: 3, x: 1.2, z: 1, j: 1, q: 1 };
  function offers(seed, round, k) {
    const r = rng((seed ^ Math.imul(round * 31 + k * 7 + 1009, 0x85EBCA6B)) >>> 0);
    const wpick = () => { let tot = 0; for (const c in OFFER_W) tot += OFFER_W[c]; let x = r() * tot; for (const c in OFFER_W) { x -= OFFER_W[c]; if (x <= 0) return c; } return 'e'; };
    const out = [VOW[Math.floor(r() * 5)], wpick(), wpick()];
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = out[i]; out[i] = out[j]; out[j] = t; }
    return out.map(ch => ({ ch, gild: 0 }));
  }
  // A player's rack for a round: the shared rack plus the tiles they drafted (picks: one offer index 0-2 per pick).
  function rackFor(seed, round, picks) {
    const rk = rack(seed, round);
    if (picks == null) picks = [];
    if (!Array.isArray(picks) || picks.length > PICKS) return null;
    for (let k = 0; k < picks.length; k++) {
      const i = picks[k]; if (!Number.isInteger(i) || i < 0 || i > 2) return null;
      rk.push({ id: rk.length, ch: offers(seed, round, k)[i].ch, gild: 0, drafted: true });
    }
    return rk;
  }
  // A sealed entry is { p: picks, s: squad }; a bare squad array means no picks.
  const entry = e => (Array.isArray(e) ? { p: [], s: e } : e && typeof e === 'object' ? e : null);
  function entryDefs(seed, rnd, e) { const en = entry(e); const rk = en && rackFor(seed, rnd, en.p); return rk ? defs(rk, en.s, rnd) : []; }
  function words(seed, rnd, e) { const en = entry(e); const rk = en && rackFor(seed, rnd, en.p); return rk && check(rk, en.s, rnd) ? en.s.map(x => x[0]) : []; }
  // Turn [[word, [tile index, ...]], ...] into fighter defs; anything invalid gives null.
  function check(rk, sq, round) {
    if (!Array.isArray(sq) || sq.length > rules(round).slots) return null;
    const used = new Set(); const out = [];
    for (const e of sq) {
      if (!Array.isArray(e) || e.length !== 2 || typeof e[0] !== 'string' || !Array.isArray(e[1])) return null;
      const idx = e[1]; if (idx.length < 2 || idx.length > rk.length) return null;
      const parts = [];
      for (const i of idx) {
        if (!Number.isInteger(i) || i < 0 || i >= rk.length || used.has(i)) return null;
        used.add(i); parts.push({ tile: rk[i], ch: rk[i].ch });
      }
      const word = WF.spellParts(parts);
      if (word !== e[0] || !WF.isWord(word)) return null;
      out.push(parts);
    }
    return out;
  }
  function defs(rk, sq, round) {
    const P = check(rk, sq, round); if (!P) return [];
    const raws = P.map(p => WF.rawFighter(p));
    const L = WF.links(raws.map(r => r.word));
    return raws.map((r, i) => WF.mkDef({ name: r.word.toUpperCase(), word: r.word, hp: r.hp * 1.6, atk: r.atk * (1 + 0.15 * L[i]), tr: r.tr, shield: r.shield, ranged: r.mystic, mystic: r.mystic, rank: r.rank, notes: L[i] ? [L[i] > 1 ? 'Linked ×2' : 'Linked'] : [], linked: L[i] }));
  }
  const flipSide = s => (s === 'p' ? 'e' : s === 'e' ? 'p' : s);
  // One round, the same on both pages: the host stands on side p in odd rounds, the guest in even ones.
  // Returns the battle (from this page's point of view, my words on side p) and who won: 'me', 'opp' or 'draw'.
  function round(seed, rnd, hostSq, guestSq, iAmHost) {
    const H = entryDefs(seed, rnd, hostSq), G = entryDefs(seed, rnd, guestSq);
    const hostIsP = rnd % 2 === 1;
    if (!H.length && !G.length) return { winner: 'draw', B: null, mine: [], theirs: [] };
    const B = WF.simulate(hostIsP ? H : G, hostIsP ? G : H);
    const hostWon = (B.winner === 'p') === hostIsP;
    const iAmP = hostIsP === iAmHost;
    const view = iAmP ? B : flip(B);
    return { winner: hostWon === iAmHost ? 'me' : 'opp', B: view, mine: iAmHost ? H : G, theirs: iAmHost ? G : H };
  }
  // The race's final fight: each side's squad is rebuilt from its sealed payload. The host stands on side p.
  function race(hostFin, guestFin, iAmHost) {
    const H = WF.finalDefs(hostFin), G = WF.finalDefs(guestFin);
    const mine = iAmHost ? H : G, theirs = iAmHost ? G : H;
    if (!H.length && !G.length) return { winner: 'draw', B: null, mine, theirs };
    const B = WF.simulate(H, G);
    const hostWon = B.winner === 'p';
    return { winner: hostWon === iAmHost ? 'me' : 'opp', B: iAmHost ? B : flip(B), mine, theirs };
  }
  function flip(B) {
    return Object.assign({}, B, {
      winner: flipSide(B.winner),
      units: B.units.map(u => Object.assign({}, u, { side: flipSide(u.side) })),
      events: B.events.map(e => (e.k === 'spawn' ? Object.assign({}, e, { side: flipSide(e.side) }) : e.k === 'end' ? Object.assign({}, e, { w: flipSide(e.w) }) : e)),
    });
  }
  // A 53-bit hash for the sealed squad (commit, then reveal), so neither page sees the other's words first.
  function hash(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  const seal = (sq, salt) => hash(String(salt) + '|' + JSON.stringify(sq));
  // Score after a list of round results; the match ends at 3 wins or after 5 rounds.
  function score(results) {
    let me = 0, opp = 0; for (const w of results) { if (w === 'me') me++; else if (w === 'opp') opp++; }
    const over = me >= TO_WIN || opp >= TO_WIN || results.length >= ROUNDS;
    return { me, opp, over, winner: !over ? '' : me > opp ? 'me' : opp > me ? 'opp' : 'draw' };
  }
  return { ROUNDS, TO_WIN, PICKS, rules, rack, offers, rackFor, words, entryDefs, check, defs, round, race, flip, seal, score, rng };
})();
