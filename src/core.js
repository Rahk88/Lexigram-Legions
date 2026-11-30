// Lexigram Legions rules: dictionary, tiles and runes, fighters, foes with abilities, battle simulation,
// a three-act branching map with shops, rests and events, and save/restore. Pure logic, no DOM.
const WF = (function () {
  'use strict';

  // ---------- random (state lives in S.rs so a run can be saved) ----------
  let S = null;
  function R() {
    S.rs = (S.rs + 0x6D2B79F5) | 0;
    let t = Math.imul(S.rs ^ (S.rs >>> 15), 1 | S.rs);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function shuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const x = arr[i]; arr[i] = arr[j]; arr[j] = x; } return arr; }
  function wpick(weights) { let tot = 0; for (const k in weights) tot += weights[k]; let x = R() * tot; for (const k in weights) { x -= weights[k]; if (x <= 0) return k; } return Object.keys(weights)[0]; }
  function pick(arr) { return arr[Math.floor(R() * arr.length)]; }

  // ---------- dictionary ----------
  const DICT = new Set(WF_WORDS.split(/\s+/).filter(Boolean));
  // Full ENABLE list for checking words; DICT (common words) still feeds hints and bots so their suggestions stay familiar.
  const ENABLE = (function () {
    const set = new Set(); const src = typeof WF_ENABLE === 'string' ? WF_ENABLE : '';
    let prev = '', i = 0;
    while (i < src.length) {
      const c = src.charCodeAt(i); const keep = c <= 57 ? c - 48 : c - 55; i++;
      let j = i; while (j < src.length && src.charCodeAt(j) >= 97) j++;
      prev = prev.slice(0, keep) + src.slice(i, j); set.add(prev); i = j;
    }
    return set;
  })();
  const NOINF = new Set('the and but for nor yet you she his her its our out who why how not yes any all are was were has had did can may whom this that than then them they there these those what when where which with from into onto upon over very much such some also just only even ever each both few many most more less own off per via thy your hers ours wow yum aha gosh okay alas thus hence whose would could shall might must'.split(' '));
  function isBase(b) { return b.length >= 3 && DICT.has(b) && !NOINF.has(b); }
  function dblBase(b) { const n = b.length; return n >= 4 && b[n - 1] === b[n - 2] && !'aeiouy'.includes(b[n - 1]) && isBase(b.slice(0, -1)); }
  function isWord(w) {
    w = String(w).toLowerCase();
    if (w.length < 2 || !/^[a-z]+$/.test(w)) return false;
    if (ENABLE.size) return ENABLE.has(w) || DICT.has(w);
    if (DICT.has(w)) return true;
    if (w.length < 4) return false;
    const suf = s => (w.endsWith(s) ? w.slice(0, -s.length) : null);
    let b;
    if ((b = suf('s')) !== null && !b.endsWith('s')) {
      if (isBase(b) && !/([^aeiou]y|x|z|ch|sh|ous|ful|ish|less|ed|est)$/.test(b)) return true;
      if ((b.endsWith('er') || b.endsWith('ing')) && b.length >= 5 && isWord(b)) return true;
    }
    if ((b = suf('es')) !== null && /(s|x|z|ch|sh|o)$/.test(b) && isBase(b)) return true;
    if ((b = suf('zes')) !== null && /z$/.test(b) && isBase(b)) return true;
    if ((b = suf('ies')) !== null && isBase(b + 'y')) return true;
    for (const s of ['ed', 'er', 'est']) { if ((b = suf(s)) !== null && (isBase(b) || isBase(b + 'e') || dblBase(b))) return true; }
    for (const s of ['ied', 'ier', 'iest']) { if ((b = suf(s)) !== null && isBase(b + 'y')) return true; }
    if ((b = suf('ing')) !== null && (isBase(b) || isBase(b + 'e') || dblBase(b))) return true;
    if ((b = suf('ly')) !== null && isBase(b)) return true;
    if ((b = suf('ily')) !== null && isBase(b + 'y')) return true;
    return false;
  }

  // ---------- letters, traits, runes ----------
  const VAL = { a: 1, b: 3, c: 3, d: 2, e: 1, f: 4, g: 2, h: 4, i: 1, j: 7, k: 5, l: 1, m: 3, n: 1, o: 1, p: 3, q: 9, r: 1, s: 1, t: 1, u: 1, v: 4, w: 4, x: 7, y: 3, z: 9 };
  const TRAIT_OF = { s: 'swift', h: 'mend', d: 'guard', b: 'bulwark', c: 'cleave', m: 'thorns', p: 'pierce', g: 'grit', f: 'fury', k: 'keen', w: 'ward', v: 'venom', l: 'leech', x: 'volatile', z: 'zap', j: 'jinx', q: 'quake', y: 'legacy' };
  const TRAITS = {
    swift: { n: 'Swift', l: 'S', d: 'Attacks 20% faster per S.' },
    mend: { n: 'Mend', l: 'H', d: 'Each turn it also heals the most hurt ally.' },
    guard: { n: 'Guard', l: 'D', d: 'Every hit on it does 1 less damage per D.' },
    bulwark: { n: 'Bulwark', l: 'B', d: 'Starts with 8 shield per B.' },
    cleave: { n: 'Cleave', l: 'C', d: 'Also hits the foe behind its target for half.' },
    thorns: { n: 'Thorns', l: 'M', d: 'Melee attackers take 2 damage per M.' },
    pierce: { n: 'Pierce', l: 'P', d: 'Ignores guard, shields and wards.' },
    grit: { n: 'Grit', l: 'G', d: 'Gains 1 attack each time it is hit.' },
    fury: { n: 'Fury', l: 'F', d: 'Gains 1 attack each time it attacks.' },
    keen: { n: 'Keen', l: 'K', d: 'Every third attack hits for double.' },
    ward: { n: 'Ward', l: 'W', d: 'Blocks the first 2 hits per W.' },
    venom: { n: 'Venom', l: 'V', d: 'Hits poison the target (2 per V, ticking each second).' },
    leech: { n: 'Leech', l: 'L', d: 'Heals itself for 20% of damage dealt per L.' },
    volatile: { n: 'Volatile', l: 'X', d: 'When it falls, blasts every foe for 8 per X.' },
    zap: { n: 'Zap', l: 'Z', d: 'Hits stun the target for 0.6s per Z.' },
    jinx: { n: 'Jinx', l: 'J', d: 'Hits lower the target’s attack by 1 per J.' },
    quake: { n: 'Quake', l: 'Qu', d: 'At the start, hits every foe for 5 per Qu.' },
    legacy: { n: 'Legacy', l: 'Y', d: 'When it falls, the ally behind it gains half its attack.' },
  };
  const RUNES = {
    echo: { n: 'Echo', d: 'This tile’s trait counts twice.' },
    iron: { n: 'Iron', d: 'Its word starts each battle with 6 shield.' },
    glass: { n: 'Glass', d: '+6 value, but 1 in 4 chance to shatter after each battle it fights in.' },
    mark: { n: 'Bookmark', d: 'Always in your opening draw.' },
  };
  const START_BAG = 'eeeeeaaaaiiiooouuu' + 'rrrtttnnnsssllddcmphgbfwyk';

  const RELICS = {
    inkwell: { n: 'Inkwell', d: 'Words that start with a vowel get +8 HP.' },
    longquill: { n: 'Long Quill', d: 'Words of 6+ letters also gain Swift.' },
    twinseal: { n: 'Twin Seals', d: 'Words that share a first letter with another of your words get +3 ATK.' },
    mirror: { n: 'Palindrome Mirror', d: 'Words that read the same backwards (like LEVEL or POP) get double HP and ATK.' },
    charm: { n: 'Vowel Charm', d: 'If your squad uses A, E, I, O and U, every fighter gets +25% ATK.' },
    hourglass: { n: 'Hourglass', d: 'Your fighters attack 15% faster.' },
    scrap: { n: 'Scrap Press', d: 'Each tile left unused in your rack gives your front fighter +4 HP.' },
    crown: { n: 'Crown of Letters', d: 'Your longest word gets +50% HP and ATK.' },
    wind: { n: 'Second Wind', d: 'The next battle you lose costs no heart. Used up after that.' },
    ember: { n: 'Ember Nib', d: 'All your fighters add 1 Venom to their hits.' },
    paper: { n: 'Paper Shield', d: 'Your front fighter starts with 14 shield.' },
    thesaurus: { n: 'Thesaurus', d: '+1 swap every battle.' },
    lyre: { n: 'Muse Lyre', d: '+1 Muse hint every battle.' },
    satchel: { n: 'Big Satchel', d: '+1 tile draft every battle.' },
    rhyme: { n: 'Rhyme Book', d: 'Words ending in the same two letters as another of your words get +30% HP.' },
    firstedition: { n: 'First Edition', d: 'The first word you forge each battle gets +4 ATK.' },
    echobell: { n: 'Echo Bell', d: 'Your last fighter always attacks from range.' },
    whetstone: { n: 'Whetstone', d: 'All fighters get +1 ATK.' },
    chain: { n: 'Chain Mail', d: 'Linked words also start with 6 shield.' },
    purse: { n: 'Ink Purse', d: '+50% ink from battles.' },
    dogear: { n: 'Dog-Eared Page', d: '+1 tile drawn each battle.' },
    glassjar: { n: 'Glass Jar', d: 'Glass runes never shatter.' },
    herald: { n: 'Herald’s Horn', d: 'Your front fighter strikes the moment battle starts.' },
    lexicon: { n: 'Lexicon', d: 'Words of 5+ letters get +10% HP and ATK.' },
    anvil: { n: 'Wide Anvil', d: '+1 word slot.' },
  };

  const DIFFS = [
    { n: 'Calm', mult: 0.8, hearts: 4, extra: false },
    { n: 'Standard', mult: 1, hearts: 3, extra: false },
    { n: 'Hard', mult: 1.2, hearts: 3, extra: true },
  ];
  const ACTS = [
    { n: 'The Margins', tag: 'Act I', pool: [['blot', 'smudge', 'mite', 'imp'], ['gremlin', 'leech']], elite: 'hydra', boss: 'blotmother' },
    { n: 'The Archive', tag: 'Act II', pool: [['golem', 'moth', 'scribe', 'hound'], ['seal', 'wraith', 'bookworm']], elite: 'spider', boss: 'librarian' },
    { n: 'The Redaction', tag: 'Act III', pool: [['drone', 'footnote', 'strike'], ['bar', 'revenant', 'errata']], elite: 'twins', boss: 'redactor' },
  ];
  const ROWS = 6; // regular rows per act; row ROWS is the boss
  const HEAT = 0.03; // fighters grow 3% per battle fought

  // ---------- foes ----------
  const FOES = {
    blot: { name: 'Blot', hp: 16, atk: 3, iv: 1.5, tr: {} },
    smudge: { name: 'Smudge', hp: 11, atk: 2, iv: 1.5, tr: { swift: 2 } },
    mite: { name: 'Eraser Mite', hp: 10, atk: 3, iv: 1.4, tr: { pierce: 1 } },
    imp: { name: 'Margin Imp', hp: 10, atk: 3, iv: 1.6, ranged: true, tr: {} },
    gremlin: { name: 'Typo Gremlin', hp: 13, atk: 3, iv: 1.5, tr: { jinx: 1 } },
    leech: { name: 'Ink Leech', hp: 16, atk: 3, iv: 1.5, tr: { leech: 2 } },
    hydra: { name: 'Ink Hydra', hp: 85, atk: 5, iv: 1.6, tr: { cleave: 1 }, elite: true, split: { key: 'head', n: 2 }, desc: 'Splits into two heads when it falls.' },
    head: { name: 'Hydra Head', hp: 24, atk: 4, iv: 1.3, tr: { grit: 1 }, minion: true },
    blotmother: { name: 'Blotmother', hp: 130, atk: 6, iv: 1.7, tr: { guard: 1 }, boss: true, enrage: true, abil: { k: 'summon', key: 'blot', every: 6, max: 2 }, desc: 'Spawns a Blot every few seconds (up to 2). Enrages at half HP.' },

    golem: { name: 'Paper Golem', hp: 28, atk: 2, iv: 1.8, tr: { guard: 1 } },
    moth: { name: 'Hush Moth', hp: 10, atk: 2, iv: 1.4, ranged: true, tr: { zap: 1 } },
    scribe: { name: 'Hollow Scribe', hp: 12, atk: 2, iv: 1.6, ranged: true, tr: { mend: 1 } },
    hound: { name: 'Shred Hound', hp: 14, atk: 3, iv: 1.4, tr: { fury: 1 } },
    seal: { name: 'Wax Seal', hp: 18, atk: 2, iv: 1.7, tr: { bulwark: 1, thorns: 1 } },
    wraith: { name: 'Quill Wraith', hp: 12, atk: 4, iv: 1.6, ranged: true, tr: { keen: 1 } },
    bookworm: { name: 'Bookworm', hp: 15, atk: 3, iv: 1.5, tr: { jinx: 1, leech: 1 } },
    spider: { name: 'Index Spider', hp: 160, atk: 8, iv: 1.4, tr: { venom: 1 }, elite: true, abil: { k: 'web', every: 4.5, dur: 1.6 }, desc: 'Webs your front fighter in place every few seconds.' },
    librarian: { name: 'The Librarian', hp: 190, atk: 8, iv: 1.7, tr: { mend: 1, guard: 1 }, boss: true, enrage: true, abil: { k: 'hush', every: 8, dur: 0.9 }, desc: 'Shushes your whole squad (a short stun) every 8 seconds. Enrages at half HP.' },

    drone: { name: 'Censor Drone', hp: 12, atk: 4, iv: 1.6, ranged: true, tr: { pierce: 1 } },
    footnote: { name: 'Footnote', hp: 7, atk: 2, iv: 1.2, ranged: true, tr: { swift: 1 } },
    strike: { name: 'Strikethrough', hp: 16, atk: 4, iv: 1.6, tr: { cleave: 1, keen: 1 } },
    bar: { name: 'Black Bar', hp: 30, atk: 2, iv: 2.0, tr: { guard: 2, bulwark: 1 }, taunt: true, desc: 'Taunt: your ranged fighters must shoot it first.' },
    revenant: { name: 'Ink Revenant', hp: 16, atk: 4, iv: 1.6, tr: { fury: 1 }, revive: 0.5, desc: 'Rises again once with half its HP.' },
    errata: { name: 'Errata', hp: 12, atk: 3, iv: 1.3, tr: { volatile: 2, swift: 1 } },
    twinA: { name: 'Strike', hp: 150, atk: 10, iv: 1.5, tr: { keen: 1 }, elite: true, twin: true, desc: 'When one twin falls, the other rages: heals and hits harder.' },
    twinB: { name: 'Out', hp: 170, atk: 8, iv: 1.6, tr: { guard: 2 }, elite: true, twin: true, desc: 'When one twin falls, the other rages: heals and hits harder.' },
    redactor: { name: 'Grand Redactor', hp: 280, atk: 10, iv: 1.7, tr: { cleave: 1, guard: 1 }, boss: true, enrage: true, abil: { k: 'redact', every: 7, pct: 0.1 }, desc: 'Every few seconds it redacts your strongest word: its traits are struck out. Enrages at half HP.' },
  };

  function depthOf(act, row) { return act * 7 + Math.max(0, row); }
  function foeDef(key, depth, diff, extraOk) {
    const f = FOES[key], D = DIFFS[diff];
    const fixed = f.boss || f.elite || f.minion;
    const hs = (fixed ? 1 : 1 + 0.15 * depth) * D.mult, as = (fixed ? 1 : 1 + 0.1 * depth) * D.mult;
    const tr = Object.assign({}, f.tr);
    if (D.extra && extraOk && !f.boss && R() < 0.5) { const x = ['swift', 'guard', 'keen', 'ward'][Math.floor(R() * 4)]; tr[x] = (tr[x] || 0) + 1; }
    const o = { name: f.name, kind: key, hp: Math.round(f.hp * hs), atk: Math.max(1, Math.round(f.atk * as)), iv: f.iv, tr, ranged: !!f.ranged, elite: !!f.elite, boss: !!f.boss, minion: !!f.minion, taunt: !!f.taunt, revive: f.revive || 0, twin: !!f.twin, enrage: !!f.enrage, desc: f.desc || '' };
    if (f.split) o.split = { n: f.split.n, def: foeDef(f.split.key, depth, diff, false) };
    if (f.abil) { o.abil = Object.assign({}, f.abil); if (f.abil.key) o.abil.def = foeDef(f.abil.key, depth, diff, false); }
    return mkDef(o);
  }
  function makeFoes(kind, act, row, diff) {
    const A = ACTS[act], depth = depthOf(act, row);
    const keys = [];
    if (kind === 'boss') {
      keys.push(A.boss);
      if (act === 1) keys.push('moth');
      if (act === 2) keys.push(pick(['drone', 'strike']));
    } else if (kind === 'elite') {
      if (A.elite === 'twins') keys.push('twinA', 'twinB'); else keys.push(A.elite);
      const n = act === 0 ? 1 : 2;
      for (let i = 0; i < n; i++) keys.push(pick(A.pool[0]));
    } else {
      const pool = A.pool[0].concat(row >= 2 || act > 0 ? A.pool[1] : []);
      const n = [2, 3, 3][act] + (row >= 3 ? 1 : 0);
      for (let i = 0; i < n; i++) { const k = pick(pool); keys.push(k); if (k === 'footnote') keys.push('footnote'); }
    }
    const defs = keys.map(k => foeDef(k, depth, diff, true));
    const big = defs.filter(d => d.boss || d.elite), rest = defs.filter(d => !d.boss && !d.elite);
    const tanky = d => (d.taunt ? 1000 : 0) + d.hp;
    const melee = rest.filter(d => !d.ranged).sort((a, b) => tanky(b) - tanky(a)), ranged = rest.filter(d => d.ranged);
    return big.concat(melee, ranged);
  }

  // ---------- fighters ----------
  function mkDef(o) {
    const tr = o.tr || {};
    let iv = o.iv || 1.5;
    if (tr.swift) iv *= Math.pow(0.8, tr.swift);
    iv = Math.max(0.45, iv);
    return Object.assign({}, o, { name: o.name, word: o.word || '', kind: o.kind || 'word', hp: Math.max(1, Math.round(o.hp)), atk: Math.max(1, Math.round(o.atk)), armor: tr.guard || 0, shield: (tr.bulwark || 0) * 8 + Math.round(o.shield || 0), ward: (tr.ward || 0) * 2, iv, tr, ranged: !!o.ranged, mystic: !!o.mystic, rank: o.rank || '', elite: !!o.elite, boss: !!o.boss, notes: o.notes || [] });
  }
  function tileVal(t) { return t.wild ? 0 : VAL[t.ch] + 2 * (t.gild || 0) + (t.rune === 'glass' ? 6 : 0); }
  function spellParts(parts) { return parts.map(p => (p.ch === 'q' ? 'qu' : p.ch)).join(''); }
  function rawFighter(parts) {
    const word = spellParts(parts), len = word.length;
    let sum = 0, shield = 0; const tr = {};
    for (const p of parts) {
      if (p.tile.rune === 'iron') shield += 6;
      if (p.tile.wild) continue;
      sum += tileVal(p.tile);
      const k = TRAIT_OF[p.ch]; if (k) tr[k] = (tr[k] || 0) + 1 + (p.tile.rune === 'echo' ? 1 : 0);
    }
    let vow = 0; for (const c of word) if ('aeiouy'.includes(c)) vow++;
    const mystic = len >= 3 && vow * 2 > len;
    const mult = len >= 8 ? 1.6 : len >= 7 ? 1.4 : len >= 6 ? 1.2 : 1;
    const rank = len >= 8 ? 'Legend' : len >= 7 ? 'Paragon' : len >= 6 ? 'Champion' : '';
    let hp = (8 + 5 * len) * mult, atk = (1 + sum * 0.7) * mult;
    if (mystic) hp *= 0.75;
    return { word, len, sum, tr, mystic, rank, hp, atk, shield };
  }
  function power(f) { let n = 0; for (const k in f.tr) n += f.tr[k]; return f.hp * f.atk * (1 + 0.12 * n) * (f.ranged ? 1.1 : 1); }
  function heatOf(st) { return 1 + HEAT * (st.fights || 0); }
  function links(words) { const L = words.map(() => 0); for (let i = 0; i + 1 < words.length; i++) if (words[i].length && words[i + 1].length && words[i][words[i].length - 1] === words[i + 1][0]) { L[i]++; L[i + 1]++; } return L; }

  // Build battle-ready fighters from the squad, applying links and relics.
  function buildSquad(st) {
    const rel = new Set(st.relics);
    const raws = st.squad.map(e => rawFighter(e.parts));
    const words = raws.map(r => r.word);
    const all = words.join('');
    const allVowels = 'aeiou'.split('').every(v => all.includes(v));
    const L = links(words);
    let longest = -1, ll = 0; raws.forEach((r, i) => { if (r.len > ll) { ll = r.len; longest = i; } });
    let firstIdx = -1, firstN = Infinity; st.squad.forEach((e, i) => { if (e.n < firstN) { firstN = e.n; firstIdx = i; } });
    const heat = heatOf(st);
    return raws.map((r, i) => {
      const tr = Object.assign({}, r.tr); const notes = [];
      let hp = r.hp, atk = r.atk, shield = r.shield, ranged = r.mystic;
      if (L[i]) { atk *= 1 + 0.15 * L[i]; notes.push(L[i] > 1 ? 'Linked ×2' : 'Linked'); if (rel.has('chain')) shield += 6; }
      if (rel.has('inkwell') && 'aeiou'.includes(r.word[0])) { hp += 8; notes.push('Inkwell'); }
      if (rel.has('longquill') && r.len >= 6) { tr.swift = (tr.swift || 0) + 1; notes.push('Long Quill'); }
      if (rel.has('twinseal') && words.some((w, j) => j !== i && w[0] === r.word[0])) { atk += 3; notes.push('Twin Seals'); }
      if (rel.has('mirror') && r.len >= 3 && r.word === r.word.split('').reverse().join('')) { hp *= 2; atk *= 2; notes.push('Mirror'); }
      if (rel.has('rhyme') && r.len >= 3 && words.some((w, j) => j !== i && w.length >= 3 && w.slice(-2) === r.word.slice(-2))) { hp *= 1.3; notes.push('Rhyme'); }
      if (rel.has('lexicon') && r.len >= 5) { hp *= 1.1; atk *= 1.1; notes.push('Lexicon'); }
      if (rel.has('crown') && i === longest) { hp *= 1.5; atk *= 1.5; notes.push('Crown'); }
      if (rel.has('firstedition') && i === firstIdx) { atk += 4; notes.push('First Edition'); }
      if (rel.has('whetstone')) atk += 1;
      if (rel.has('charm') && allVowels) { atk *= 1.25; notes.push('Vowel Charm'); }
      if (rel.has('ember')) tr.venom = (tr.venom || 0) + 1;
      if (i === 0 && rel.has('paper')) { shield += 14; notes.push('Paper Shield'); }
      if (i === 0 && rel.has('scrap') && st.rack) { const n = st.rack.length; if (n) { hp += 4 * n; notes.push('Scrap +' + 4 * n); } }
      if (rel.has('echobell') && i === raws.length - 1) ranged = true;
      hp *= heat; atk *= heat;
      return mkDef({ name: r.word.toUpperCase(), word: r.word, hp, atk, tr, shield, ranged, mystic: r.mystic, rank: r.rank, notes, linked: L[i], opener: i === 0 && rel.has('herald'), iv: 1.5 * (rel.has('hourglass') ? 0.85 : 1) });
    });
  }

  // ---------- battle ----------
  function simulate(Pdefs, Edefs) {
    const U = []; let uid = 0;
    const E = []; let t = 0;
    const ev = o => { o.t = Math.round(t * 100) / 100; E.push(o); };
    function mk(d, side, pos) {
      const u = { uid: uid++, side, pos, d, name: d.name, hp: d.hp, maxHp: d.hp, atk: d.atk, armor: d.armor, shield: d.shield, ward: d.ward, iv: d.iv, cd: 0, tr: Object.assign({}, d.tr), ranged: d.ranged, alive: true, stun: 0, poison: 0, pT: 1, hits: 0, gain: 0, rage: false, abT: d.abil ? d.abil.every * 0.55 : 0, revived: false, redacted: false };
      U.push(u); return u;
    }
    Pdefs.forEach((d, i) => mk(d, 'p', i));
    Edefs.forEach((d, i) => mk(d, 'e', i));
    const units = U.map(u => ({ uid: u.uid, side: u.side, idx: u.pos, def: u.d }));
    const alive = side => U.filter(u => u.alive && u.side === side).sort((a, b) => a.pos - b.pos);
    const other = u => (u.side === 'p' ? 'e' : 'p');
    function spawn(def, side, pos, src) {
      const u = mk(def, side, pos); u.cd = 0.9;
      ev({ k: 'spawn', u: u.uid, side, def, pos, s: src ? src.uid : -1 });
      return u;
    }
    function die(u) {
      if (u.d.revive && !u.revived) { u.revived = true; u.hp = Math.max(1, Math.round(u.maxHp * u.d.revive)); u.poison = 0; ev({ k: 'revive', u: u.uid, hp: u.hp }); return; }
      u.alive = false; u.hp = 0; ev({ k: 'die', u: u.uid });
      if (u.tr.legacy) {
        const al = alive(u.side); const behind = al.find(a => a.pos > u.pos) || al[al.length - 1];
        if (behind) { const g = Math.max(1, Math.ceil(u.atk * 0.5 * u.tr.legacy)); behind.atk += g; ev({ k: 'buff', u: behind.uid, atk: behind.atk, why: 'legacy' }); }
      }
      if (u.tr.volatile) { ev({ k: 'blast', u: u.uid }); for (const f of alive(other(u))) hurt(u, f, 8 * u.tr.volatile, { kind: 'blast' }); }
      if (u.d.split) for (let i = 0; i < u.d.split.n; i++) spawn(u.d.split.def, u.side, u.pos - 0.3 + i * 0.1, u);
      if (u.d.twin) for (const o of alive(u.side)) if (o.d.twin && !o.rage) { o.rage = true; o.atk = Math.round(o.atk * 1.5); const h = Math.round(o.maxHp * 0.3); o.hp = Math.min(o.maxHp, o.hp + h); o.iv *= 0.85; ev({ k: 'rage', u: o.uid, atk: o.atk, hp: o.hp }); }
    }
    function hurt(src, tgt, amt, o) {
      if (!tgt.alive) return 0;
      if (!o.pierce && tgt.ward > 0) { tgt.ward--; ev({ k: 'ward', u: tgt.uid, w: tgt.ward }); return 0; }
      let d = amt, ab = 0;
      if (!o.pierce) { d = Math.max(1, d - tgt.armor); if (tgt.shield > 0) { ab = Math.min(tgt.shield, d); tgt.shield -= ab; d -= ab; } }
      tgt.hp -= d;
      ev({ k: 'dmg', s: src ? src.uid : -1, u: tgt.uid, d, ab, hp: Math.max(0, tgt.hp), sh: tgt.shield, kind: o.kind, crit: !!o.crit });
      if (tgt.hp > 0 && tgt.tr.grit && src && src !== tgt && tgt.gain < 10 * tgt.tr.grit) { tgt.atk += tgt.tr.grit; tgt.gain += tgt.tr.grit; ev({ k: 'buff', u: tgt.uid, atk: tgt.atk, why: 'grit' }); }
      if (tgt.hp > 0 && tgt.d.enrage && !tgt.rage && tgt.hp < tgt.maxHp / 2) { tgt.rage = true; tgt.iv *= 0.7; ev({ k: 'rage', u: tgt.uid, atk: tgt.atk, hp: tgt.hp }); }
      if (tgt.hp <= 0) die(tgt);
      return d + ab;
    }
    function ability(u) {
      const a = u.d.abil; const foes = alive(other(u));
      if (!foes.length) return;
      if (a.k === 'summon') {
        const mine = alive(u.side);
        if (mine.filter(m => m.d.kind === a.key).length >= a.max) return;
        ev({ k: 'cast', u: u.uid, a: 'summon' });
        spawn(a.def, u.side, Math.max(...mine.map(m => m.pos)) + 1, u);
      } else if (a.k === 'hush') {
        ev({ k: 'cast', u: u.uid, a: 'hush' });
        for (const f of foes) { f.stun = Math.max(f.stun, a.dur); ev({ k: 'stun', u: f.uid, d: f.stun, why: 'hush' }); }
      } else if (a.k === 'web') {
        const f = foes[0];
        ev({ k: 'cast', u: u.uid, a: 'web', tg: f.uid });
        f.stun = Math.max(f.stun, a.dur); ev({ k: 'stun', u: f.uid, d: f.stun, why: 'web' });
      } else if (a.k === 'redact') {
        const cand = foes.filter(f => !f.redacted).sort((x, y) => y.atk - x.atk || x.pos - y.pos)[0] || foes.slice().sort((x, y) => y.atk - x.atk)[0];
        ev({ k: 'cast', u: u.uid, a: 'redact', tg: cand.uid });
        cand.redacted = true; cand.tr = {}; cand.armor = 0; cand.ward = 0;
        ev({ k: 'redact', s: u.uid, u: cand.uid });
        hurt(u, cand, Math.max(1, Math.round(cand.maxHp * a.pct)), { kind: 'redact', pierce: true });
      }
    }
    function act(u) {
      const allies = alive(u.side), foes = alive(other(u));
      if (!foes.length) return;
      const pos = allies.indexOf(u);
      let did = false;
      if (u.tr.mend) {
        const h = allies.filter(a => a.hp < a.maxHp).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (h) { const amt = Math.min(h.maxHp - h.hp, Math.max(2, Math.round(u.atk * 0.5 * u.tr.mend))); h.hp += amt; ev({ k: 'heal', s: u.uid, u: h.uid, d: amt, hp: h.hp }); did = true; }
      }
      if (u.ranged || pos < 2) {
        let tgt;
        if (u.ranged) { const tn = foes.filter(f => f.d.taunt); tgt = (tn.length ? tn : foes).slice().sort((a, b) => a.hp - b.hp || a.pos - b.pos)[0]; }
        else tgt = foes[0];
        u.hits++;
        let a = u.atk, crit = false;
        if (u.tr.keen && u.hits % 3 === 0) { a = Math.round(a * (1.5 + 0.5 * u.tr.keen)); crit = true; }
        ev({ k: 'atk', u: u.uid, tg: tgt.uid, r: u.ranged, crit });
        const dealt = hurt(u, tgt, a, { kind: u.ranged ? 'shot' : 'hit', pierce: !!u.tr.pierce, crit });
        if (u.tr.cleave) { const f2 = alive(other(u)).filter(f => f !== tgt)[0]; if (f2) hurt(u, f2, Math.max(1, Math.round(a * 0.5 * Math.min(2, u.tr.cleave))), { kind: 'cleave', pierce: !!u.tr.pierce }); }
        if (tgt.alive) {
          if (u.tr.venom) { tgt.poison += 2 * u.tr.venom; ev({ k: 'poison', u: tgt.uid, p: tgt.poison }); }
          if (u.tr.zap) { tgt.stun = Math.max(tgt.stun, 0.6 * u.tr.zap); ev({ k: 'stun', u: tgt.uid, d: tgt.stun }); }
          if (u.tr.jinx && tgt.atk > 1) { tgt.atk = Math.max(1, tgt.atk - u.tr.jinx); ev({ k: 'jinx', u: tgt.uid, atk: tgt.atk }); }
        }
        if (u.alive && u.tr.leech && dealt > 0) { const h = Math.min(u.maxHp - u.hp, Math.max(1, Math.round(dealt * 0.2 * u.tr.leech))); if (h > 0) { u.hp += h; ev({ k: 'heal', s: u.uid, u: u.uid, d: h, hp: u.hp, why: 'leech' }); } }
        if (u.alive && u.tr.fury && u.gain < 12 * u.tr.fury) { u.atk += u.tr.fury; u.gain += u.tr.fury; ev({ k: 'buff', u: u.uid, atk: u.atk, why: 'fury' }); }
        if (!u.ranged && u.alive && tgt.tr.thorns) hurt(tgt, u, 2 * tgt.tr.thorns, { kind: 'thorns', pierce: true });
        did = true;
      }
      u.cd = did ? u.iv : 0.3;
    }
    for (const u of U) u.cd = u.d.opener ? 0.05 : 0.5 + 0.18 * u.pos + (u.side === 'e' ? 0.09 : 0);
    for (const u of U.slice()) if (u.alive && u.tr.quake) { ev({ k: 'quake', u: u.uid }); for (const f of alive(other(u))) hurt(u, f, 5 * u.tr.quake, { kind: 'quake', pierce: true }); }
    const DT = 0.05; let floodT = 0; let flooding = false;
    while (t < 120 && alive('p').length && alive('e').length) {
      t += DT;
      for (const u of U.slice()) {
        if (!u.alive) continue;
        if (u.poison > 0) { u.pT -= DT; if (u.pT <= 0) { u.pT += 1; const d = u.poison; u.poison--; hurt(null, u, d, { kind: 'poison', pierce: true }); if (!u.alive) continue; } }
        if (u.stun > 0) { u.stun -= DT; continue; }
        if (u.d.abil) { u.abT -= DT; if (u.abT <= 0) { u.abT = u.d.abil.every * (u.rage ? 0.7 : 1); ability(u); if (!alive('p').length || !alive('e').length) break; } }
        u.cd -= DT;
        if (u.cd > 0) continue;
        act(u);
        if (!alive('p').length || !alive('e').length) break;
      }
      if (t >= 40) {
        if (!flooding) { flooding = true; ev({ k: 'flood' }); }
        floodT -= DT;
        if (floodT <= 0) { floodT = 1; for (const u of U.slice()) if (u.alive) hurt(null, u, Math.max(1, Math.round(u.maxHp * 0.06)), { kind: 'flood', pierce: true }); }
      }
    }
    const ap = alive('p'), ae = alive('e');
    let winner;
    if (!ae.length && ap.length) winner = 'p';
    else if (!ap.length) winner = 'e';
    else { const fr = a => a.reduce((s, u) => s + u.hp / u.maxHp, 0); winner = fr(ap) > fr(ae) ? 'p' : 'e'; }
    ev({ k: 'end', w: winner });
    const hpLeft = ap.reduce((s, u) => s + Math.max(0, u.hp), 0), hpMax = U.filter(u => u.side === 'p').reduce((s, u) => s + u.maxHp, 0);
    return { units, events: E, winner, dur: t, hpLeft, hpMax };
  }

  // ---------- word search (Muse and bots) ----------
  let CANDS = null;
  function tokens(w) { const out = []; for (let i = 0; i < w.length; i++) { const c = w[i]; if (c === 'q') { if (w[i + 1] !== 'u') return null; out.push('q'); i++; } else out.push(c); } return out; }
  function candidates() {
    if (CANDS) return CANDS;
    CANDS = [];
    const add = w => { const tk = tokens(w); if (tk) CANDS.push({ w, tk }); };
    for (const w of DICT) { add(w); if (w.length >= 3 && isWord(w + 's')) add(w + 's'); }
    return CANDS;
  }
  function findWords(rack, limit) {
    const by = {}; const wilds = [];
    for (const t of rack) { if (t.wild) wilds.push(t); else (by[t.ch] = by[t.ch] || []).push(t); }
    for (const k in by) by[k].sort((a, b) => tileVal(b) - tileVal(a) || (b.rune === 'echo') - (a.rune === 'echo'));
    const res = [];
    for (const c of candidates()) {
      if (c.tk.length > rack.length) continue;
      const used = {}; let wn = 0, ok = true; const parts = [];
      for (const ch of c.tk) {
        const n = used[ch] || 0; const have = by[ch] ? by[ch].length : 0;
        if (n < have) { parts.push({ tile: by[ch][n], ch }); used[ch] = n + 1; }
        else if (wn < wilds.length) { parts.push({ tile: wilds[wn++], ch }); }
        else { ok = false; break; }
      }
      if (!ok) continue;
      const f = rawFighter(parts);
      res.push({ word: c.w, parts: parts.map(p => ({ id: p.tile.id, ch: p.ch })), power: power({ hp: f.hp + f.shield, atk: f.atk, tr: f.tr, ranged: f.mystic }) });
    }
    res.sort((a, b) => b.power - a.power || a.word.localeCompare(b.word));
    return limit ? res.slice(0, limit) : res;
  }

  // ---------- map ----------
  const NODE = {
    fight: { n: 'Battle', d: 'A pack of ink creatures.' },
    elite: { n: 'Elite', d: 'A tough foe. Drops a relic.' },
    shop: { n: 'Stationer', d: 'Spend ink on tiles, runes and relics.' },
    rest: { n: 'Candle Nook', d: 'Mend a heart, gild tiles or etch a rune.' },
    event: { n: 'Strange Page', d: 'Something odd. Choose wisely.' },
    treasure: { n: 'Reliquary', d: 'A relic waits here.' },
    boss: { n: 'Boss', d: 'The master of this act.' },
  };
  function genMap() {
    const rows = [];
    for (let r = 0; r < ROWS; r++) rows.push([0, 1, 2].map(c => ({ c, t: null, next: [] })));
    for (let r = 0; r < ROWS - 1; r++) {
      for (const n of rows[r]) {
        const cand = [n.c - 1, n.c, n.c + 1].filter(c => c >= 0 && c <= 2);
        n.next = cand.filter(() => R() < 0.6);
        if (!n.next.length) n.next = [pick(cand)];
      }
      for (const m of rows[r + 1]) if (!rows[r].some(n => n.next.includes(m.c))) { const src = rows[r][m.c]; src.next.push(m.c); }
      for (const n of rows[r]) n.next.sort();
    }
    for (const n of rows[ROWS - 1]) n.next = [1];
    rows.push([{ c: 1, t: 'boss', next: [] }]);
    rows[0].forEach(n => { n.t = 'fight'; });
    for (let r = 1; r < ROWS - 1; r++) {
      let treasureUsed = false;
      for (const n of rows[r]) {
        const W = { fight: 42, event: 22, shop: 10 };
        if (r >= 2) { W.elite = 14; W.rest = 8; }
        if (r === 3 && !treasureUsed) W.treasure = 6;
        n.t = wpick(W); if (n.t === 'treasure') treasureUsed = true;
      }
    }
    const last = shuffle(['rest', 'rest', R() < 0.5 ? 'shop' : 'fight']);
    rows[ROWS - 1].forEach((n, i) => { n.t = last[i]; });
    if (!rows.slice(2, 5).some(row => row.some(n => n.t === 'elite'))) rows[3][Math.floor(R() * 3)].t = 'elite';
    if (!rows.slice(1, 5).some(row => row.some(n => n.t === 'shop'))) { const n = rows[2][Math.floor(R() * 3)]; if (n.t !== 'elite') n.t = 'shop'; else rows[1][Math.floor(R() * 3)].t = 'shop'; }
    return rows;
  }
  function mapChoices() {
    if (!S || S.mode !== 'map') return [];
    const rows = S.map;
    if (S.row < 0) return rows[0].map(n => n.c);
    if (S.row >= ROWS - 1) return [1];
    return rows[S.row][S.col].next.slice();
  }

  // ---------- run state ----------
  const api = { s: null, HEAT, VAL, TRAITS, TRAIT_OF, RUNES, RELICS, FOES, DIFFS, ACTS, ROWS, NODE, isWord, simulate, findWords, rawFighter, tileVal, mkDef, buildSquad, makeFoes, spellParts, links, heatOf };

  function newTile(ch, gild, wild, rune) { const t = { id: S.nextId++, ch: wild ? '?' : ch, gild: gild || 0, wild: !!wild }; if (rune) t.rune = rune; return t; }
  function newRun(seed, diff, opts) {
    seed = (seed >>> 0) || 1; diff = diff == null ? 1 : Math.max(0, Math.min(2, diff | 0));
    S = api.s = { v: 2, seed, diff, rs: seed, act: 0, row: -1, col: 1, map: null, path: [], hearts: DIFFS[diff].hearts, maxHearts: DIFFS[diff].hearts, ink: 20, score: 0, relics: [], bag: [], nextId: 1, slots: 3, draw: 7, mode: 'map', node: '', rack: [], squad: [], offers: [], picksLeft: 0, swaps: 0, muses: 0, foes: [], battle: null, rewards: [], rewardKind: '', forgeN: 0, windUsed: false, lastWon: true, msgs: [], fights: 0, burnCost: 12, bonusSwap: 0, shop: null, event: null, restOpts: null, treasure: null,
      stats: { wins: 0, losses: 0, words: 0, best: null, bestPower: 0, letters: 0, rounds: 0, links: 0, longest: '' } };
    for (const ch of START_BAG) S.bag.push(newTile(ch));
    S.map = genMap();
    if (opts && opts.race) { S.race = true; S.final = false; S.out = false; }
    return S;
  }
  // Race runs: every node is seeded from the run seed and its place, so both racers meet the same offers there.
  function raceSeed(a, b, c, d) { return ((S.seed ^ Math.imul(a * 131 + b * 17 + c * 3 + (d || 0) * 977 + 1, 0x9E3779B1)) >>> 0) || 1; }
  function msg(text) { S.msgs.push(text); }
  function chooseNode(c) {
    if (S.mode !== 'map' || !mapChoices().includes(c)) return false;
    S.row++; S.col = c; S.path.push([S.act, S.row, c]);
    if (S.race) S.rs = raceSeed(S.act, S.row, c);
    const node = S.map[S.row][S.row === ROWS ? 0 : c];
    S.node = node.t;
    if (node.t === 'fight' || node.t === 'elite' || node.t === 'boss') startFight();
    else if (node.t === 'shop') genShop();
    else if (node.t === 'rest') genRest();
    else if (node.t === 'event') genEvent();
    else if (node.t === 'treasure') genTreasure();
    return true;
  }
  function drawTile() {
    if (S.pile.length) return S.pile.pop();
    const ch = wpick({ e: 3, a: 3, i: 2, o: 2, r: 2, t: 2, n: 2, s: 2, l: 2 });
    const t = newTile(ch); t.loose = true; return t;
  }
  // The race final drafts at a fixed depth so both racers see the same offers wherever their run ended.
  const offerDepth = () => (S.final ? 6 : depthOf(S.act, S.row));
  function draftTile() {
    const W = { a: 5, e: 6, i: 5, o: 5, u: 3, r: 4, t: 4, n: 4, s: 5, l: 4, d: 4, h: 4, b: 3, c: 3, m: 3, p: 3, g: 3, f: 3, k: 3, w: 3, v: 2, y: 3, x: 1.2, z: 1, j: 1, q: 1 };
    const ch = wpick(W);
    const dp = offerDepth();
    const gild = dp >= 3 && R() < 0.1 + 0.012 * dp ? 1 : 0;
    const t = newTile(ch, gild); t.loose = true; return t;
  }
  function makeOffers() {
    const v = 'aeiou'[Math.floor(R() * 5)];
    const a = newTile(v, offerDepth() >= 5 && R() < 0.15 ? 1 : 0); a.loose = true;
    const offers = [a, draftTile(), draftTile()];
    if (R() < 0.12) { const w = newTile('?', 0, true); w.loose = true; offers[2] = w; }
    S.offers = shuffle(offers);
  }
  function startFight() {
    const rel = new Set(S.relics);
    S.slots = 3 + S.act + (rel.has('anvil') ? 1 : 0);
    S.draw = 7 + S.act + (rel.has('dogear') ? 1 : 0);
    const marked = S.bag.filter(t => t.rune === 'mark');
    const rest = shuffle(S.bag.filter(t => t.rune !== 'mark'));
    S.pile = rest.concat(shuffle(marked.slice()));
    S.rack = [];
    for (let i = 0; i < S.draw; i++) S.rack.push(drawTile());
    S.squad = []; S.forgeN = 0;
    S.picksLeft = 3 + (rel.has('satchel') ? 1 : 0);
    S.swaps = 2 + (rel.has('thesaurus') ? 1 : 0) + S.bonusSwap;
    S.muses = 1 + (rel.has('lyre') ? 1 : 0);
    S.foes = makeFoes(S.node, S.act, S.row, S.diff);
    S.battle = null; S.rewards = [];
    makeOffers();
    S.mode = 'draft';
  }
  function pickDraft(i) {
    if (S.mode !== 'draft' || !S.offers[i]) return false;
    S.rack.push(S.offers[i]); S.picksLeft--;
    if (S.picksLeft > 0) { if (S.final) S.rs = raceSeed(7, 7, 8, ++S.fpick); makeOffers(); } else { S.offers = []; S.mode = 'forge'; }
    return true;
  }
  function rackTile(id) { return S.rack.find(t => t.id === id); }
  function swapTiles(ids) {
    if (S.mode !== 'forge' || S.swaps <= 0 || !ids || !ids.length) return false;
    const ts = ids.map(rackTile);
    if (ts.some(t => !t) || new Set(ids).size !== ids.length) return false;
    for (const t of ts) S.rack.splice(S.rack.indexOf(t), 1);
    for (let i = 0; i < ts.length; i++) S.rack.push(drawTile());
    S.swaps--;
    return true;
  }
  function reorderRack(ids) {
    if (!S || !Array.isArray(ids) || ids.length !== S.rack.length) return false;
    const ts = ids.map(rackTile); if (ts.some(t => !t) || new Set(ids).size !== ids.length) return false;
    S.rack = ts; return true;
  }
  function resolveParts(parts) {
    if (!Array.isArray(parts) || !parts.length) return { why: 'Pick some tiles.' };
    const ids = new Set(); const out = [];
    for (const p of parts) {
      const t = rackTile(p.id);
      if (!t || ids.has(p.id)) return { why: 'Those tiles are not all in your rack.' };
      ids.add(p.id);
      const ch = t.wild ? String(p.ch || '').toLowerCase() : t.ch;
      if (!/^[a-z]$/.test(ch)) return { why: 'Choose a letter for the blank tile.' };
      out.push({ tile: t, ch });
    }
    return { parts: out };
  }
  function check(parts) {
    const r = resolveParts(parts);
    if (!r.parts) return { ok: false, why: r.why, word: '' };
    const f = rawFighter(r.parts);
    const res = { ok: false, word: f.word, f };
    if (f.len < 2) res.why = 'Words need at least 2 letters.';
    else if (!isWord(f.word)) res.why = '“' + f.word.toUpperCase() + '” isn’t in the word list.';
    else if (S.squad.some(e => spellParts(e.parts) === f.word)) res.why = 'You already forged that word this battle.';
    else if (S.squad.length >= S.slots) res.why = 'All ' + S.slots + ' slots are full.';
    else res.ok = true;
    return res;
  }
  function forge(parts) {
    if (S.mode !== 'forge') return { ok: false, why: 'Not forging now.' };
    const c = check(parts);
    if (!c.ok) return c;
    const r = resolveParts(parts);
    for (const p of r.parts) S.rack.splice(S.rack.indexOf(p.tile), 1);
    S.squad.push({ parts: r.parts, n: S.forgeN++ });
    return c;
  }
  function unforge(i) {
    if (S.mode !== 'forge' || !S.squad[i]) return false;
    const e = S.squad.splice(i, 1)[0];
    for (const p of e.parts) S.rack.push(p.tile);
    return true;
  }
  function move(i, dir) {
    const j = i + dir;
    if (S.mode !== 'forge' || !S.squad[i] || !S.squad[j]) return false;
    const x = S.squad[i]; S.squad[i] = S.squad[j]; S.squad[j] = x; return true;
  }
  function autoOrder() {
    if (S.mode !== 'forge') return;
    const defs = buildSquad(S);
    const idx = S.squad.map((e, i) => i);
    idx.sort((a, b) => (defs[a].ranged - defs[b].ranged) || ((defs[b].hp + defs[b].shield + defs[b].armor * 8) - (defs[a].hp + defs[a].shield + defs[a].armor * 8)));
    S.squad = idx.map(i => S.squad[i]);
  }
  function hint() {
    if (S.mode !== 'forge' || S.muses <= 0 || S.final) return null;
    const used = new Set(S.squad.map(e => spellParts(e.parts)));
    const best = findWords(S.rack, 60).find(w => !used.has(w.word));
    if (!best) return null;
    S.muses--;
    return best;
  }
  function squadDefs() { return buildSquad(S); }
  function fight() {
    if (S.mode !== 'forge' || !S.squad.length || S.final) return null;
    const P = buildSquad(S);
    S.battle = simulate(P, S.foes);
    S.battle.words = S.squad.map(e => spellParts(e.parts));
    S.battle.defs = P;
    S.mode = 'battle';
    return S.battle;
  }

  // ---------- rewards and bag operations ----------
  function relicPool() { return Object.keys(RELICS).filter(k => !S.relics.includes(k)); }
  function rewardTile(gildChance) {
    const W = { s: 3, h: 3, d: 3, b: 3, c: 3, m: 3, p: 3, g: 3, f: 3, k: 3, w: 3, v: 3, l: 2, y: 3, x: 2, z: 1.5, j: 1.5, q: 1.5, e: 2, a: 2 };
    return { ch: wpick(W), gild: R() < gildChance ? 1 : 0 };
  }
  function randRune() { return pick(Object.keys(RUNES)); }
  const L = ch => (ch === 'q' ? 'Qu' : ch.toUpperCase());
  function describe(rw) {
    if (rw.k === 'tile') { const tr = TRAIT_OF[rw.ch]; return { title: (rw.gild ? 'Gilded ' : '') + L(rw.ch) + ' tile', text: 'Add it to your bag for good.' + (tr ? ' ' + TRAITS[tr].n + ': ' + TRAITS[tr].d : '') }; }
    if (rw.k === 'tiles') return { title: rw.chs.map(L).join(' + ') + ' tiles', text: 'Add these tiles to your bag.' };
    if (rw.k === 'gild') return { title: 'Gild ' + rw.n + ' tile' + (rw.n > 1 ? 's' : ''), text: 'Pick up to ' + rw.n + ' tiles in your bag. Each gains +2 value (up to 3 times per tile).' };
    if (rw.k === 'burn') return { title: 'Burn up to ' + rw.n + ' tile' + (rw.n > 1 ? 's' : ''), text: 'Remove tiles you don’t want, so you draw your good ones more often.' };
    if (rw.k === 'rune') return { title: RUNES[rw.rune].n + ' rune', text: 'Etch it onto one tile in your bag. ' + RUNES[rw.rune].d };
    if (rw.k === 'dup') return { title: 'Copy a tile', text: 'Pick a tile in your bag. Add an exact copy, runes and gilding included.' };
    if (rw.k === 'wild') return { title: 'Blank tile', text: 'Add a blank to your bag. It can be any letter, but adds no value or trait.' };
    if (rw.k === 'relic') return { title: RELICS[rw.id].n, text: RELICS[rw.id].d, relic: true };
    if (rw.k === 'heart') return { title: 'Mend a heart', text: 'Get back one lost heart.' };
    if (rw.k === 'ink') return { title: rw.n + ' ink', text: 'Spend it at a Stationer.' };
    return { title: '?', text: '' };
  }
  const OPS = { gild: 1, burn: 1, rune: 1, dup: 1 };
  function needsTiles(rw) { return !!OPS[rw.k]; }
  function applyOp(rw, ids) {
    ids = ids || [];
    if (new Set(ids).size !== ids.length) return false;
    const ts = ids.map(id => S.bag.find(t => t.id === id));
    if (ts.some(t => !t)) return false;
    if (rw.k === 'gild') { if (ids.length > rw.n || ts.some(t => t.wild || (t.gild || 0) >= 3)) return false; for (const t of ts) t.gild = (t.gild || 0) + 1; return true; }
    if (rw.k === 'burn') { if (ids.length > rw.n || S.bag.length - ts.length < 20) return false; S.bag = S.bag.filter(t => !ids.includes(t.id)); return true; }
    if (rw.k === 'rune') { if (ids.length !== 1 || ts[0].wild || (rw.rune === 'echo' && !TRAIT_OF[ts[0].ch])) return false; ts[0].rune = rw.rune; return true; }
    if (rw.k === 'dup') { if (ids.length !== 1) return false; const t = ts[0]; S.bag.push(newTile(t.ch, t.gild, t.wild, t.rune)); return true; }
    return false;
  }
  function canTarget(rw, t) {
    if (rw.k === 'gild') return !t.wild && (t.gild || 0) < 3;
    if (rw.k === 'rune') return !t.wild && (rw.rune !== 'echo' || !!TRAIT_OF[t.ch]);
    return true;
  }
  function grant(rw) {
    if (rw.k === 'tile') S.bag.push(newTile(rw.ch, rw.gild));
    else if (rw.k === 'tiles') for (const ch of rw.chs) S.bag.push(newTile(ch, rw.gild || 0));
    else if (rw.k === 'wild') S.bag.push(newTile('?', 0, true));
    else if (rw.k === 'relic') addRelic(rw.id);
    else if (rw.k === 'heart') S.hearts = Math.min(S.maxHearts, S.hearts + 1);
    else if (rw.k === 'ink') S.ink += rw.n;
  }
  function addRelic(id) { if (!S.relics.includes(id)) S.relics.push(id); }
  function genRewards(kind) {
    const out = [];
    const rp = shuffle(relicPool());
    if ((kind === 'elite' || kind === 'boss') && rp.length >= 2) { for (const id of rp.slice(0, 3)) out.push({ k: 'relic', id }); }
    else if (kind === 'lose') {
      out.push(Object.assign({ k: 'tile' }, rewardTile(0.2)));
      out.push(S.hearts < S.maxHearts && R() < 0.4 ? { k: 'heart' } : (R() < 0.5 ? { k: 'gild', n: 1 } : { k: 'burn', n: 2 }));
    } else {
      if (rp.length && R() < 0.22) out.push({ k: 'relic', id: rp[0] }); else out.push(Object.assign({ k: 'tile' }, rewardTile(0.35)));
      let t2 = Object.assign({ k: 'tile' }, rewardTile(0.2)); if (out[0].k === 'tile' && out[0].ch === t2.ch) t2 = Object.assign({ k: 'tile' }, rewardTile(0.6));
      out.push(t2);
      const x = R();
      if (S.hearts < S.maxHearts && x < 0.14) out.push({ k: 'heart' });
      else if (x < 0.4) out.push({ k: 'gild', n: 2 });
      else if (x < 0.6) out.push({ k: 'rune', rune: randRune() });
      else if (x < 0.85) out.push({ k: 'burn', n: 3 });
      else out.push({ k: 'wild' });
    }
    return out.map(rw => Object.assign(rw, describe(rw)));
  }
  function wordScore(w, sum) { return w.length * w.length + sum; }
  function endBattle() {
    if (S.mode !== 'battle' || !S.battle) return false;
    const B = S.battle; const won = B.winner === 'p';
    S.stats.rounds++; S.fights++;
    const L2 = links(B.words); S.stats.links += L2.reduce((a, b) => a + b, 0) / 2;
    for (let i = 0; i < B.defs.length; i++) {
      const d = B.defs[i]; S.stats.words++; S.stats.letters += d.word.length;
      if (d.word.length > S.stats.longest.length) S.stats.longest = d.word;
      const p = d.hp * d.atk;
      if (p > S.stats.bestPower) { S.stats.bestPower = p; S.stats.best = { word: d.word, hp: d.hp, atk: d.atk }; }
    }
    // glass runes may shatter
    if (!S.relics.includes('glassjar')) {
      for (const e of S.squad) for (const p of e.parts) {
        if (p.tile.rune === 'glass' && !p.tile.loose && R() < 0.25) { const before = S.bag.length; S.bag = S.bag.filter(t => t.id !== p.tile.id); if (S.bag.length < before) msg('Your glass ' + L(p.tile.ch) + ' shattered.'); }
      }
    }
    S.lastWon = won;
    const depth = depthOf(S.act, S.row);
    const purse = S.relics.includes('purse') ? 1.5 : 1;
    if (won) {
      S.stats.wins++;
      let pts = 10 * (depth + 1); for (const e of S.squad) { const f = rawFighter(e.parts); pts += wordScore(f.word, f.sum); }
      if (S.node === 'elite') pts += 60;
      if (S.node === 'boss') pts += 200 * (S.act + 1);
      S.score += pts; S.lastPts = pts;
      const ink = Math.round((S.node === 'boss' ? 60 : S.node === 'elite' ? 32 : 12 + 2 * S.act + Math.floor(R() * 6)) * purse);
      S.ink += ink; S.lastInk = ink;
      if (S.node === 'boss' && S.act === ACTS.length - 1) { S.score += 150 * S.hearts; S.mode = 'won'; return true; }
      S.rewardKind = S.node === 'boss' ? 'boss' : S.node === 'elite' ? 'elite' : 'win';
    } else {
      S.stats.losses++; S.lastPts = 0;
      const ink = Math.round(5 * purse); S.ink += ink; S.lastInk = ink;
      if (S.relics.includes('wind') && !S.windUsed) { S.windUsed = true; S.relics = S.relics.filter(x => x !== 'wind'); msg('Second Wind saved your heart.'); }
      else S.hearts--;
      if (S.hearts <= 0) {
        if (S.race) { msg('Out of hearts. You go to the final fight with the bag you have.'); startFinal(true); return true; }
        S.mode = 'over'; return true;
      }
      S.rewardKind = 'lose';
    }
    S.rewards = genRewards(S.rewardKind);
    S.mode = 'reward';
    return true;
  }
  function afterNode() {
    if (S.race && S.node === 'boss' && S.lastWon) { msg('The boss falls. Time to forge your final squad.'); startFinal(false); return; }
    if (S.node === 'boss' && S.lastWon && S.mode !== 'won') {
      S.act++; S.row = -1; S.col = 1; S.map = genMap();
      S.hearts = S.maxHearts;
      msg(ACTS[S.act].tag + ': ' + ACTS[S.act].n + '. Your hearts are mended, and your forge now holds ' + (3 + S.act) + ' words and draws ' + (7 + S.act) + ' tiles.');
      S.mode = 'map'; return;
    }
    if (S.node === 'boss' && !S.lastWon) { if (S.race) S.rs = raceSeed(S.act, S.row, S.col, S.fights); startFight(); msg('The boss still blocks the way. Try again.'); return; }
    S.mode = 'map';
  }
  function chooseReward(i, ids) {
    if (S.mode !== 'reward') return false;
    if (i === -1) { S.ink += 8; afterNode(); return true; } // skip
    const rw = S.rewards[i]; if (!rw) return false;
    if (needsTiles(rw)) { if (!applyOp(rw, ids)) return false; } else grant(rw);
    afterNode();
    return true;
  }

  // ---------- shop ----------
  function genShop() {
    const items = [];
    const t1 = rewardTile(0.3), t2 = rewardTile(0.3), t3 = { ch: 'aeiou'[Math.floor(R() * 5)], gild: R() < 0.5 ? 1 : 0 };
    for (const t of [t1, t2, t3]) items.push(Object.assign({ k: 'tile', price: 12 + (t.gild ? 8 : 0) + (VAL[t.ch] >= 7 ? 4 : 0) }, t));
    const r1 = randRune(); let r2 = randRune(); if (r2 === r1) r2 = randRune();
    items.push({ k: 'rune', rune: r1, price: 22 + 2 * S.act }, { k: 'rune', rune: r2, price: 22 + 2 * S.act });
    const rp = shuffle(relicPool());
    for (const id of rp.slice(0, 2)) items.push({ k: 'relic', id, price: 42 + Math.floor(R() * 4) * 4 + (id === 'anvil' ? 20 : 0) });
    items.push({ k: 'gild', n: 1, price: 16 });
    items.push({ k: 'burn', n: 1, price: S.burnCost, service: true });
    items.push({ k: 'heart', price: 34 });
    S.shop = { items: items.map(it => Object.assign(it, describe(it), { sold: false })) };
    S.mode = 'shop';
  }
  function shopBuy(i, ids) {
    if (S.mode !== 'shop') return false;
    const it = S.shop.items[i];
    if (!it || it.sold || S.ink < it.price) return false;
    if (it.k === 'heart' && S.hearts >= S.maxHearts) return false;
    if (needsTiles(it)) { if (!applyOp(it, ids)) return false; } else grant(it);
    S.ink -= it.price;
    if (it.service) { S.burnCost += 6; it.price = S.burnCost; Object.assign(it, describe(it)); } else it.sold = true;
    return true;
  }
  function leave() {
    if (!['shop', 'rest', 'event', 'treasure'].includes(S.mode)) return false;
    S.shop = null; S.event = null; S.restOpts = null; S.treasure = null;
    S.mode = 'map'; return true;
  }

  // ---------- rest ----------
  function genRest() {
    const r1 = randRune(); let r2 = randRune(); if (r2 === r1) r2 = randRune();
    S.restOpts = [{ k: 'heart' }, { k: 'gild', n: 2 }, { k: 'rune', rune: r1 }, { k: 'rune', rune: r2 }].map(o => Object.assign(o, describe(o)));
    if (S.hearts < S.maxHearts) S.restOpts[0].text = 'Get back one lost heart.'; else S.restOpts[0] = Object.assign({ k: 'tiles', chs: ['e', 'a'], gild: 1 }, describe({ k: 'tiles', chs: ['e', 'a'] }), { title: 'Gilded E + A tiles', text: 'Your hearts are full, so take two gilded vowels instead.' });
    S.mode = 'rest';
  }
  function restChoose(i, ids) {
    if (S.mode !== 'rest' || !S.restOpts[i]) return false;
    const o = S.restOpts[i];
    if (needsTiles(o)) { if (!applyOp(o, ids)) return false; } else grant(o);
    S.restOpts = null; S.mode = 'map'; return true;
  }

  // ---------- treasure ----------
  function genTreasure() {
    const rp = shuffle(relicPool());
    S.treasure = rp.slice(0, 2).map(id => Object.assign({ k: 'relic', id }, describe({ k: 'relic', id })));
    S.treasure.push(Object.assign({ k: 'ink', n: 30 }, describe({ k: 'ink', n: 30 })));
    S.mode = 'treasure';
  }
  function takeTreasure(i) {
    if (S.mode !== 'treasure' || !S.treasure[i]) return false;
    grant(S.treasure[i]); S.treasure = null; S.mode = 'map'; return true;
  }

  // ---------- events ----------
  const EVENTS = ['inkwell', 'vowels', 'dice', 'editor', 'fire', 'mirror', 'peddler', 'fountain', 'blank', 'monks'];
  function genEvent() {
    const seen = S.seenEvents || (S.seenEvents = []);
    let pool = EVENTS.filter(e => !seen.includes(e)); if (!pool.length) { pool = EVENTS.slice(); S.seenEvents = []; }
    const id = pick(pool); S.seenEvents.push(id);
    const v = 'aeiou'[Math.floor(R() * 5)], v2 = 'aeiou'[Math.floor(R() * 5)];
    const rare = pick(['j', 'q', 'x', 'z']);
    const rune = randRune();
    let E;
    switch (id) {
      case 'inkwell': E = { title: 'A Bottomless Inkwell', text: 'Black ink swirls in a well with no bottom. It hums when you lean close.', opts: [
        { label: 'Dip a tile', op: { k: 'gild', n: 1 }, desc: 'Gild one tile of your choice.' },
        { label: 'Drink deep', cost: 15, eff: 'maxheart', desc: 'Pay 15 ink: +1 max heart.' },
        { label: 'Walk on', desc: 'Nothing happens.' }] }; break;
      case 'vowels': E = { title: 'A Spilled Vowel Jar', text: 'Someone dropped a jar of vowels. Two roll to your feet.', opts: [
        { label: 'Keep them', give: { k: 'tiles', chs: [v, v2] }, desc: 'Add ' + L(v) + ' and ' + L(v2) + ' tiles to your bag.' },
        { label: 'Sell them', give: { k: 'ink', n: 20 }, desc: '+20 ink.' }] }; break;
      case 'dice': E = { title: 'The Gambler’s Dice', text: 'A grinning quill offers a game: one roll, double or nothing.', opts: [
        { label: 'Roll', cost: 20, eff: 'gamble', desc: 'Pay 20 ink. Half the time you win a relic.' },
        { label: 'Decline', desc: 'Keep your ink.' }] }; break;
      case 'editor': E = { title: 'A Strict Editor', text: '“Cut the clutter,” she says, red pen ready.', opts: [
        { label: 'Let her cut', op: { k: 'burn', n: 3 }, desc: 'Burn up to 3 tiles for free.' },
        { label: 'Learn her trick', eff: 'swap', desc: '+1 swap in every battle for the rest of the run.' }] }; break;
      case 'fire': E = { title: 'Library Fire', text: 'Smoke pours from a reading room. Something glints inside.', opts: [
        { label: 'Brave the flames', eff: 'fire', desc: 'Lose a heart, gain a random relic.', need: 'hearts' },
        { label: 'Save a book', give: { k: 'tile', ch: rare, gild: 1 }, desc: 'Gain a gilded ' + L(rare) + ' tile.' }] }; break;
      case 'mirror': E = { title: 'Mirror Letters', text: 'A tall mirror shows your bag, but the reflection is solid.', opts: [
        { label: 'Reach in', op: { k: 'dup' }, desc: 'Copy one tile in your bag.' },
        { label: 'Look away', desc: 'Nothing happens.' }] }; break;
      case 'peddler': E = { title: 'A Rune Peddler', text: 'A tiny scribe with a chisel offers a free sample.', opts: [
        { label: 'Take the ' + RUNES[rune].n + ' rune', op: { k: 'rune', rune }, desc: RUNES[rune].d },
        { label: 'Buy a relic', cost: 35, eff: 'relic', desc: 'Pay 35 ink for a random relic.' },
        { label: 'Move on', desc: 'Nothing happens.' }] }; break;
      case 'fountain': E = { title: 'An Ink Fountain', text: 'Cool ink bubbles up from the floor.', opts: [
        { label: 'Rest here', give: { k: 'heart' }, desc: 'Mend a heart.', need: 'hurt' },
        { label: 'Bottle it', give: { k: 'ink', n: 25 }, desc: '+25 ink.' }] }; break;
      case 'blank': E = { title: 'The Blank Page', text: 'A page with nothing on it. Yet.', opts: [
        { label: 'Keep it blank', give: { k: 'wild' }, desc: 'Add a blank tile.' },
        { label: 'Write on it', give: { k: 'tile', ch: rare, gild: 0 }, desc: 'Add a ' + L(rare) + ' tile.' }] }; break;
      case 'monks': E = { title: 'Whetstone Monks', text: 'Quiet monks sharpen letters for a small offering.', opts: [
        { label: 'Make an offering', cost: 25, op: { k: 'gild', n: 3 }, desc: 'Pay 25 ink: gild up to 3 tiles.' },
        { label: 'Ask for a blessing', op: { k: 'gild', n: 1 }, desc: 'Gild 1 tile.' }] }; break;
    }
    E.id = id;
    E.opts.forEach(o => { if (o.op) Object.assign(o.op, describe(o.op)); if (o.give) Object.assign(o.give, describe(o.give)); });
    S.event = E; S.mode = 'event';
  }
  function eventOk(o) {
    if (o.cost && S.ink < o.cost) return false;
    if (o.need === 'hearts' && S.hearts < 2) return false;
    if (o.need === 'hurt' && S.hearts >= S.maxHearts) return false;
    if (o.eff === 'relic' || o.eff === 'gamble' || o.eff === 'fire') { if (!relicPool().length) return false; }
    return true;
  }
  function eventChoose(i, ids) {
    if (S.mode !== 'event' || !S.event || !S.event.opts[i]) return false;
    const o = S.event.opts[i];
    if (!eventOk(o)) return false;
    if (o.op && !applyOp(o.op, ids)) return false;
    if (o.cost) S.ink -= o.cost;
    if (o.give) grant(o.give);
    if (o.eff === 'maxheart') { S.maxHearts++; S.hearts++; msg('Your heart grows stronger: ' + S.maxHearts + ' hearts.'); }
    if (o.eff === 'swap') { S.bonusSwap++; msg('You gain +1 swap in every battle.'); }
    if (o.eff === 'gamble') { if (R() < 0.5) { const id = pick(relicPool()); addRelic(id); msg('Double! You win ' + RELICS[id].n + '.'); } else msg('Nothing. The quill keeps your ink.'); }
    if (o.eff === 'relic') { const id = pick(relicPool()); addRelic(id); msg('You get ' + RELICS[id].n + '.'); }
    if (o.eff === 'fire') { S.hearts--; const id = pick(relicPool()); addRelic(id); msg('Singed, but you carry out ' + RELICS[id].n + '.'); }
    S.event = null; S.mode = 'map'; return true;
  }

  // ---------- race final ----------
  // After the act 1 boss (or out of hearts), a race run draws one last rack from the bag for the duel. No foes, no Muse.
  function startFinal(out) {
    const rel = new Set(S.relics);
    S.final = true; S.out = !!out; S.node = 'final';
    S.slots = 4 + (rel.has('anvil') ? 1 : 0);
    S.draw = 9 + (rel.has('dogear') ? 1 : 0);
    S.rs = raceSeed(7, 7, 7);
    const marked = S.bag.filter(t => t.rune === 'mark');
    const rest = shuffle(S.bag.filter(t => t.rune !== 'mark'));
    S.pile = rest.concat(shuffle(marked.slice()));
    S.rack = [];
    for (let i = 0; i < S.draw; i++) S.rack.push(drawTile());
    S.squad = []; S.forgeN = 0;
    S.swaps = 2 + (rel.has('thesaurus') ? 1 : 0) + S.bonusSwap;
    S.muses = 0;
    S.foes = []; S.battle = null; S.rewards = [];
    // a shared draft: both racers see the same offers in the same order, whatever their bags hold
    S.picksLeft = 3 + (rel.has('satchel') ? 1 : 0);
    S.fpick = 0; S.rs = raceSeed(7, 7, 8, 0); makeOffers();
    S.mode = 'draft';
  }
  // What the other racer needs to rebuild this squad: words, their tiles, relics, heat and what is left in the rack.
  function finalPayload() {
    if (!S || !S.final) return null;
    return {
      v: 1, rel: S.relics.slice(0, 30), f: S.fights | 0, left: S.rack.length,
      sq: S.squad.map(e => [spellParts(e.parts), e.parts.map(p => [p.ch, p.tile.wild ? 0 : (p.tile.gild || 0), p.tile.rune || '', p.tile.wild ? 1 : 0]), e.n | 0]),
    };
  }
  // Rebuild (and check) a racer's final squad from a payload. Anything malformed gives an empty squad.
  function finalDefs(fin) {
    if (!fin || typeof fin !== 'object' || fin.v !== 1 || !Array.isArray(fin.sq) || !Array.isArray(fin.rel) || fin.rel.length > 30) return [];
    const rel = [];
    for (const id of fin.rel) { if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(RELICS, id)) return []; if (!rel.includes(id)) rel.push(id); }
    if (fin.sq.length > 4 + (rel.includes('anvil') ? 1 : 0)) return [];
    const squad = [], seen = new Set(); let total = 0;
    for (const e of fin.sq) {
      if (!Array.isArray(e) || typeof e[0] !== 'string' || !Array.isArray(e[1]) || e[1].length < 2 || e[1].length > 12) return [];
      const parts = [];
      for (const t of e[1]) {
        if (!Array.isArray(t) || typeof t[0] !== 'string' || !/^[a-z]$/.test(t[0])) return [];
        const g = t[1], rn = t[2], wild = t[3] === 1;
        if (!Number.isInteger(g) || g < 0 || g > 3 || (wild && g)) return [];
        if (rn !== '' && (typeof rn !== 'string' || !Object.prototype.hasOwnProperty.call(RUNES, rn) || wild)) return [];
        const tile = { ch: wild ? '?' : t[0], gild: g, wild }; if (rn) tile.rune = rn;
        parts.push({ tile, ch: t[0] });
      }
      const w = spellParts(parts);
      if (w !== e[0] || !isWord(w) || seen.has(w)) return [];
      seen.add(w); total += parts.length;
      squad.push({ parts, n: Number.isInteger(e[2]) ? e[2] : squad.length });
    }
    if (total > 16) return [];
    const left = Number.isInteger(fin.left) ? Math.max(0, Math.min(16, fin.left)) : 0;
    const fights = Number.isInteger(fin.f) ? Math.max(0, Math.min(40, fin.f)) : 0;
    return buildSquad({ relics: rel, squad, fights, rack: new Array(left) });
  }

  // ---------- save ----------
  function serialize() {
    if (!S) return null;
    const o = Object.assign({}, S, { battle: null });
    return JSON.stringify(o);
  }
  function restore(json) {
    let o; try { o = typeof json === 'string' ? JSON.parse(json) : json; } catch (e) { return null; }
    if (!o || o.v !== 2 || !Array.isArray(o.bag) || !o.map) return null;
    S = api.s = o;
    // rack and squad tiles must be the same objects as their bag tiles when restored
    if (S.mode === 'battle') { S.mode = 'forge'; fight(); }
    return S;
  }
  function takeMsgs() { const m = S.msgs; S.msgs = []; return m; }

  Object.assign(api, { newRun, mapChoices, chooseNode, pickDraft, swapTiles, reorderRack, check, forge, unforge, move, autoOrder, hint, squadDefs, fight, endBattle, chooseReward, shopBuy, leave, restChoose, takeTreasure, eventChoose, eventOk, canTarget, needsTiles, serialize, restore, takeMsgs, finalPayload, finalDefs, power, depthOf, DICT, ENABLE });
  return api;
})();
if (typeof module !== 'undefined') module.exports = { WF };
