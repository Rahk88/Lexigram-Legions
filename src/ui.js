// Lexigram Legions page: HUD, map and bench screens (DOM), a sticky action dock, and the canvas Stage. Drives the WF rules object.
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const bench = $('#bench'), hud = $('#hud'), relicsEl = $('#relics'), dock = $('#dock'), stageBox = $('#stageBox'), pop = $('#pop'), toastEl = $('#toast'), sheet = $('#sheet'), sheetBody = $('#sheetBody'), app = $('#app'), cv = $('#cv');
  const CAT = Stage.CAT;
  const store = {
    get(k, d) { try { const v = localStorage.getItem('wordforge2.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { if (v == null) localStorage.removeItem('wordforge2.' + k); else localStorage.setItem('wordforge2.' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };
  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const L = ch => (ch === 'q' ? 'Qu' : ch.toUpperCase());
  const RUNE_G = { echo: '≈', iron: '■', glass: '◆', mark: '★' };
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

  let S = null;
  const ui = { screen: 'title', builder: [], swapMode: false, swapSel: new Set(), pickWild: null, quPending: false, target: null, toast: '', diff: store.get('diff', 1), seedText: '', msgs: [], battleDone: false, sheet: '', abandonArm: false, lastMode: '', savedEnd: false, newBest: false };
  Stage.init(cv, $('#banner'));
  Stage.scene.speed = store.get('speed', 1);

  // ---------- helpers ----------
  function traitChips(tr) {
    let h = '';
    for (const k of Object.keys(tr || {})) { const n = tr[k]; if (!n || !WF.TRAITS[k]) continue; h += `<span class="tr ${CAT[k]}" title="${esc(WF.TRAITS[k].d)}">${WF.TRAITS[k].n}${n > 1 ? ' ×' + n : ''}</span>`; }
    return h;
  }
  function tileLabel(t, letter) {
    const tr = !t.wild && WF.TRAIT_OF[t.ch];
    return (t.wild ? 'Blank tile' + (letter ? ' as ' + L(letter) : '') : L(t.ch) + ' tile') + ', value ' + WF.tileVal(t) + (tr ? ', ' + WF.TRAITS[tr].n : '') + (t.gild ? ', gilded' + (t.gild > 1 ? ' ×' + t.gild : '') : '') + (t.rune ? ', ' + WF.RUNES[t.rune].n + ' rune' : '');
  }
  function tileHTML(t, o) {
    o = o || {};
    const ch = o.letter || (t.wild ? '?' : t.ch);
    const tr = !t.wild && WF.TRAIT_OF[t.ch];
    const cat = tr ? CAT[tr] : '';
    const cls = ['tile', o.big ? 'big' : '', o.mini ? 'mini' : '', t.gild ? 'gild' : '', t.rune === 'glass' ? 'glass' : '', t.wild ? 'wild' : '', o.used ? 'used' : '', o.sel ? 'sel' : '', o.off ? 'off' : ''].filter(Boolean).join(' ');
    const label = tileLabel(t, o.letter);
    const inner = `<span class="L${ch === 'q' ? ' qu' : ''}">${ch === '?' ? '?' : L(ch)}</span>${t.wild ? '' : `<span class="v">${WF.tileVal(t)}</span>`}${cat ? `<span class="t ${cat}"></span>` : ''}${t.rune ? `<span class="rn ${t.rune}">${RUNE_G[t.rune]}</span>` : ''}${t.gild > 1 ? `<span class="g">${'✦'.repeat(t.gild)}</span>` : ''}`;
    if (o.span) return `<span class="${cls}" role="img" aria-label="${esc(label)}" title="${esc(label)}">${inner}</span>`;
    return `<button class="${cls}" data-act="${o.act || ''}" data-id="${t.id}"${o.i != null ? ` data-i="${o.i}"` : ''} aria-label="${esc(label)}" title="${esc(label)}"${o.disabled ? ' disabled' : ''}>${inner}</button>`;
  }
  function seedFromText(t) { t = String(t || '').trim(); if (!t) return 0; if (/^\d+$/.test(t)) return (+t) >>> 0; let h = 2166136261; for (const c of t) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  function dailySeed() { const d = new Date(); return (d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate()) >>> 0; }
  let toastTimer = 0;
  function toast(t) {
    ui.toast = t || '';
    if (!toastEl) return;
    toastEl.textContent = ui.toast; toastEl.hidden = !ui.toast;
    if (typeof clearTimeout !== 'undefined') clearTimeout(toastTimer);
    if (ui.toast && typeof setTimeout !== 'undefined') toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2800);
  }
  function buzz(ms) { try { if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* no vibration */ } }
  function pullMsgs() { if (S) { const m = WF.takeMsgs(); if (m.length) ui.msgs = ui.msgs.concat(m); } }

  // ---------- icons ----------
  const IC = {
    fight: '<path d="M4 4l10 10M20 4L10 14M6 18l-2 2M18 18l2 2M8 16l-2-2M16 16l2-2"/>',
    elite: '<path d="M5 4c0 4 2 5 3 6M19 4c0 4-2 5-3 6"/><circle cx="12" cy="13" r="6"/><circle cx="9.6" cy="12.5" r="1.3" fill="currentColor"/><circle cx="14.4" cy="12.5" r="1.3" fill="currentColor"/><path d="M10 16.5h4"/>',
    shop: '<path d="M6 8h12l-1 12H7z"/><path d="M9 8a3 3 0 016 0"/><path d="M10 14h4"/>',
    rest: '<path d="M9 10h6v10H9z"/><path d="M12 3c2 2 2 4 0 5c-2-1-2-3 0-5z" fill="currentColor"/><path d="M6 20h12"/>',
    event: '<path d="M6 3h9l3 3v15H6z"/><path d="M10 10a2 2 0 114 0c0 1.5-2 1.5-2 3"/><circle cx="12" cy="16.6" r=".9" fill="currentColor"/>',
    treasure: '<path d="M4 10h16v9H4z"/><path d="M4 10c0-3 3.5-5 8-5s8 2 8 5"/><path d="M11 12h2v3h-2z"/>',
    boss: '<path d="M4 17l-1-9 5 4 4-7 4 7 5-4-1 9z"/><path d="M5 20h14"/>',
  };
  const icon = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k] || ''}</svg>`;

  // ---------- HUD ----------
  function renderHud() {
    if (!S || ui.screen === 'title' || ui.screen === 'duel') {
      hud.innerHTML = `<span class="chip">Spell words. Forge fighters.</span><button class="chip" data-act="guide">Guide</button>`;
      relicsEl.innerHTML = ''; return;
    }
    let hearts = ''; for (let i = 0; i < S.maxHearts; i++) hearts += i < S.hearts ? '♥' : '<span class="lost">♥</span>';
    const A = WF.ACTS[Math.min(S.act, WF.ACTS.length - 1)];
    const where = S.row < 0 ? 'start' : S.row >= WF.ROWS ? 'boss' : (S.row + 1) + '/' + WF.ROWS;
    hud.innerHTML = `<span class="chip">${A.tag} · <b>${where}</b></span><span class="chip hearts" aria-label="${S.hearts} of ${S.maxHearts} hearts">${hearts}</span><span class="chip ink" title="Ink, spent at Stationers">Ink <b>${S.ink}</b></span><span class="chip">Score <b>${S.score}</b></span><button class="chip" data-act="bag">Bag ${S.bag.length}</button><button class="chip" data-act="guide">Guide</button>${S.race ? `<span class="chip rival" id="raceChip">${esc(raceOppText())}</span>` : ''}`;
    relicsEl.innerHTML = S.relics.map(id => `<button class="relic" data-act="relic" data-id="${id}" title="${esc(WF.RELICS[id].d)}">${esc(WF.RELICS[id].n)}</button>`).join('');
  }

  // ---------- title ----------
  function renderTitle() {
    const best = store.get('best', {});
    const bestLine = WF.DIFFS.map((d, i) => best[i] ? `${d.n} ${best[i]}` : '').filter(Boolean).join(' · ');
    const saved = store.get('run', null);
    let savedInfo = '';
    if (saved) { try { const o = JSON.parse(saved); savedInfo = `${WF.ACTS[Math.min(o.act, 2)].tag}, ${WF.DIFFS[o.diff].n}, score ${o.score}`; } catch (e) { savedInfo = ''; } }
    bench.innerHTML = `
      <h2>Spell your fighters. Cross three acts of ink.</h2>
      <ol class="how">
        <li>Each battle you draw letter tiles and draft a few more. Spell words: every word becomes a fighter. Long words are tougher, rare letters hit harder, and many letters add a trait.</li>
        <li>The first word stands in front. Mostly-vowel words are <b>Mystics</b> that shoot from the back. If a word ends with the letter the next one starts with, they <b>link</b> for +15% attack.</li>
        <li>Pick your path on the map: battles, elites, Stationers, Candle Nooks, Strange Pages and treasure. Spend ink, gild tiles and etch runes to build your bag.</li>
        <li>Beat the boss at the end of each act. Lose a battle and you drop a heart.</li>
        <li>Or <b>duel a friend</b> online: a quick best-of-five with shared letters, or a race through act 1 where you each build a bag and then fight once.</li>
      </ol>
      <div class="row"><span class="small muted">Difficulty</span>
        <div class="seg" role="group" aria-label="Difficulty">${WF.DIFFS.map((d, i) => `<button data-act="diff" data-n="${i}" class="${i === ui.diff ? 'on' : ''}" aria-pressed="${i === ui.diff}">${d.n}</button>`).join('')}</div>
      </div>
      <p class="small muted">${ui.diff === 0 ? 'Calm: 4 hearts and softer foes.' : ui.diff === 2 ? 'Hard: tougher foes, and many carry an extra trait.' : 'Standard: 3 hearts.'}</p>
      <details class="fold"><summary>Seed</summary><div class="row"><input type="text" id="seedIn" placeholder="random" value="${esc(ui.seedText)}" autocomplete="off" aria-label="Seed"><span class="small muted">Same seed, same run.</span></div></details>
      ${bestLine ? `<p class="small muted">Best: ${esc(bestLine)}</p>` : ''}`;
    dock.innerHTML = (saved ? `<button class="btn big grow" data-act="continue">Continue <span class="small muted">${esc(savedInfo)}</span></button>` : '') +
      `<button class="btn" data-act="duel">Duel a friend</button><button class="btn" data-act="daily">Daily run</button><button class="btn primary big" data-act="start">New run<kbd>Enter</kbd></button>`;
  }

  // ---------- map ----------
  function renderMap() {
    const A = WF.ACTS[S.act];
    const rows = S.map, R = WF.ROWS, rowH = 76, H = 40 + R * rowH + 40;
    const X = c => [17, 50, 83][c], Y = r => 46 + (R - r) * rowH;
    const visited = new Set(S.path.filter(p => p[0] === S.act).map(p => p[1] + ':' + p[2]));
    const choices = WF.mapChoices();
    const avail = (r, c) => r === S.row + 1 && (r === R ? choices.length > 0 : choices.includes(c));
    let lines = '';
    for (let r = 0; r < R; r++) for (const n of rows[r]) for (const nc of n.next) {
      const tr = r + 1, tc = tr === R ? 1 : nc;
      const vis = visited.has(r + ':' + n.c) && visited.has(tr + ':' + tc);
      const nxt = r === S.row && n.c === S.col && avail(tr, tc);
      lines += `<line x1="${X(n.c)}" y1="${Y(r)}" x2="${X(tc)}" y2="${Y(tr)}" stroke="${vis ? '#f2c14e' : nxt ? '#ff8a3c' : '#3d4460'}" stroke-width="${vis || nxt ? 3 : 2}" ${nxt ? 'stroke-dasharray="6 5"' : ''} vector-effect="non-scaling-stroke"/>`;
    }
    let nodes = '';
    let k = 0;
    for (let r = 0; r <= R; r++) for (const n of rows[r]) {
      const c = r === R ? 1 : n.c, t = n.t;
      const av = avail(r, c), here = r === S.row && (r === R || c === S.col), done = visited.has(r + ':' + c);
      const cls = ['mnode', 't-' + t, t === 'boss' ? 'boss' : '', av ? 'avail' : '', done ? 'done' : '', here ? 'here' : ''].filter(Boolean).join(' ');
      const nm = t === 'boss' ? WF.FOES[A.boss].name : WF.NODE[t].n;
      const label = nm + (av ? ', choose' : done ? ', visited' : '') + '. ' + WF.NODE[t].d;
      if (av) k++;
      nodes += `<button class="${cls}" style="left:${X(c)}%;top:${Y(r)}px" data-act="node" data-c="${c}"${av ? ` data-k="${k}"` : ' disabled'} aria-label="${esc(label)}" title="${esc(label)}">${icon(t)}<span class="lb">${esc(nm)}${av && k <= 3 ? ` <span class="muted">${k}</span>` : ''}</span></button>`;
    }
    const legend = ['fight', 'elite', 'shop', 'rest', 'event', 'treasure'].map(t => `<span>${icon(t)}${WF.NODE[t].n}</span>`).join('');
    bench.innerHTML = `
      <div class="actbanner"><div class="t">${A.tag}</div><div class="n">${esc(A.n)}</div><div class="small muted">Choose a glowing node.${S.row < 0 ? ' Your forge holds ' + (3 + S.act) + ' words this act.' : ''}</div></div>
      ${ui.msgs.map(m => `<div class="msg">${esc(m)}</div>`).join('')}
      <div class="mapwrap" style="height:${H}px"><svg class="lines" viewBox="0 0 100 ${H}" preserveAspectRatio="none">${lines}</svg>${nodes}</div>
      <div class="legend">${legend}</div>`;
    dock.innerHTML = '';
  }

  // ---------- draft ----------
  function foeFold(open) {
    const list = S.foes.map(f => `<div class="card foe"><div class="top"><span class="word">${esc(f.name)}</span>${f.boss ? '<span class="pos">Boss</span>' : f.elite ? '<span class="pos">Elite</span>' : ''}</div><div class="st">HP <b>${f.hp}</b> · ATK <b>${f.atk}</b></div><div class="trs">${f.ranged ? '<span class="tr role">Ranged</span>' : ''}${f.taunt ? '<span class="tr ab">Taunt</span>' : ''}${traitChips(f.tr)}</div>${f.desc ? `<div class="small muted">${esc(f.desc)}</div>` : ''}</div>`).join('');
    const names = S.foes.map(f => f.name);
    return `<details class="fold"${open ? ' open' : ''}><summary>Foes: ${esc(names.join(', '))}</summary><div class="squad">${list}</div></details>`;
  }
  function renderDraft() {
    const offers = S.offers.map((t, i) => {
      const tr = !t.wild && WF.TRAIT_OF[t.ch];
      const nm = t.wild ? 'Blank' : tr ? WF.TRAITS[tr].n : 'aeiou'.includes(t.ch) ? 'Vowel' : 'Plain letter';
      const ds = t.wild ? 'Any letter. No value or trait.' : tr ? WF.TRAITS[tr].d : 'Value ' + WF.tileVal(t) + '. Good glue for long words.';
      return `<button class="offer" data-act="draft" data-i="${i}" aria-label="Draft ${esc(tileLabel(t))}">${tileHTML(t, { big: true, span: true })}<span class="nm">${esc(nm)}${t.gild ? ' (gilded)' : ''}</span><span class="ds">${esc(ds)}</span></button>`;
    }).join('');
    bench.innerHTML = `
      ${S.final ? `<p class="small">${S.out ? 'You ran out of hearts, so you go in with the bag you have. ' : ''}Your final rack is drawn from your bag. Draft a few more tiles first: your rival sees the same offers, but not what you pick.</p>` : ''}
      <div class="row"><h2>${S.final ? 'Final draft' : 'Draft a tile'}</h2><span class="sp"></span><span class="muted small">${plural(S.picksLeft, 'pick')} left</span></div>
      <div class="offers">${offers}</div>
      <h3>Your rack</h3>
      <div class="tiles">${S.rack.map(t => tileHTML(t, { span: true })).join('')}</div>
      ${S.final ? `<p class="small muted">Your rival: ${esc(raceOppText())}.</p>` : foeFold(false)}`;
    dock.innerHTML = '';
  }

  // ---------- forge ----------
  function builderCheck() { return ui.builder.length ? WF.check(ui.builder) : null; }
  function linkNote(word) {
    if (!S.squad.length || !word) return '';
    const last = WF.spellParts(S.squad[S.squad.length - 1].parts);
    return last[last.length - 1] === word[0] ? `<span class="link">Links with ${esc(last.toUpperCase())}: +15% ATK to both</span>` : '';
  }
  function renderForge() {
    const used = new Set(ui.builder.map(b => b.id));
    const chk = builderCheck();
    const hm = WF.heatOf(S);
    let prev = '<span class="muted">Tap tiles or type a word.</span>';
    if (chk) {
      if (chk.ok) { const f = chk.f; prev = `<span class="w">${esc(chk.word.toUpperCase())}</span> <span class="good">HP ${Math.round(f.hp * hm)}${f.shield ? ' +' + f.shield + ' shield' : ''} · ATK ${Math.round(f.atk * hm)}</span> <span class="trs" style="display:inline-flex">${f.mystic ? '<span class="tr role">Mystic</span>' : ''}${f.rank ? `<span class="tr rank">${f.rank}</span>` : ''}${traitChips(f.tr)}</span> ${linkNote(chk.word)}`; }
      else prev = `<span class="w">${esc(chk.word.toUpperCase())}</span> <span class="bad">${esc(chk.why)}</span>`;
    }
    const bld = ui.builder.length ? ui.builder.map((b, i) => tileHTML(S.rack.find(t => t.id === b.id), { act: 'bld', i, letter: b.ch })).join('') : '<span class="hintx">Your word appears here</span>';
    const picker = ui.pickWild != null ? `<h3>Pick a letter for the blank</h3><div class="picker">${'abcdefghijklmnopqrstuvwxyz'.split('').map(c => `<button data-act="wildch" data-ch="${c}">${L(c)}</button>`).join('')}</div>` : '';
    const rack = S.rack.map(t => tileHTML(t, { act: 'rack', used: !ui.swapMode && used.has(t.id), sel: ui.swapMode && ui.swapSel.has(t.id) })).join('') || '<span class="muted small">Rack is empty.</span>';
    const defs = WF.squadDefs();
    const cards = defs.map((d, i) => {
      const reach = d.ranged || i < 2 || d.tr.mend;
      const pos = i === 0 ? 'Front' : i === defs.length - 1 ? 'Back' : '#' + (i + 1);
      return `<div class="card"><div class="top"><span class="word">${esc(d.name)}</span><span class="pos">${pos}</span></div>
        <div class="st">HP <b>${d.hp}</b>${d.shield ? ' +' + d.shield : ''} · ATK <b>${d.atk}</b></div>
        <div class="trs">${d.ranged ? '<span class="tr role">Ranged</span>' : ''}${d.rank ? `<span class="tr rank">${d.rank}</span>` : ''}${traitChips(d.tr)}${d.notes.map(n => `<span class="tr rel">${esc(n)}</span>`).join('')}${reach ? '' : '<span class="tr off">Can’t reach from here</span>'}</div>
        <div class="acts"><button data-act="up" data-i="${i}" aria-label="Move ${esc(d.name)} forward"${i === 0 ? ' disabled' : ''}>◀</button><button data-act="down" data-i="${i}" aria-label="Move ${esc(d.name)} back"${i === defs.length - 1 ? ' disabled' : ''}>▶</button><button data-act="del" data-i="${i}" aria-label="Return ${esc(d.name)} to the rack">✕</button></div></div>`;
    });
    for (let i = defs.length; i < S.slots; i++) cards.push('<div class="card empty">Empty slot</div>');
    const swapRow = ui.swapMode
      ? `<div class="row"><span class="small">Tap tiles to send back to the bag (${ui.swapSel.size} chosen).</span><span class="sp"></span><button class="btn" data-act="swapcancel">Cancel</button><button class="btn primary" data-act="swapgo"${ui.swapSel.size ? '' : ' disabled'}>Swap ${ui.swapSel.size || ''}</button></div>` : '';
    bench.innerHTML = `
      ${S.final ? `<p class="small">${S.out ? 'You ran out of hearts, so you go in with the bag you have. ' : ''}One last rack from your bag. Your relics count and the Muse is off. Nobody sees the other squad until you both lock in.</p>` : ''}
      <div class="row"><h2>${S.final ? 'Forge your final squad' : 'Forge your words'}</h2><span class="sp"></span><span class="muted small">${defs.length}/${S.slots} slots${hm > 1 ? ' · heat +' + Math.round((hm - 1) * 100) + '%' : ''}</span></div>
      <div class="builder" id="builder">${bld}</div>
      <div class="preview">${prev}</div>
      ${picker}
      <div class="tiles">${rack}</div>
      <div class="row">
        <button class="btn" data-act="back"${ui.builder.length ? '' : ' disabled'} aria-label="Remove last letter">⌫</button>
        <button class="btn" data-act="clear"${ui.builder.length ? '' : ' disabled'}>Clear</button>
        <button class="btn" data-act="sort"${S.rack.length > 1 ? '' : ' disabled'}>Sort</button>
        <span class="sp"></span>
        <button class="btn${ui.swapMode ? ' on' : ''}" data-act="swapmode"${S.swaps > 0 && S.rack.length ? '' : ' disabled'}>Swap (${S.swaps})</button>
        ${S.final ? '' : `<button class="btn" data-act="muse"${S.muses > 0 ? '' : ' disabled'}>Muse (${S.muses})</button>`}
      </div>
      ${swapRow}
      <div class="row"><h3>Squad, front to back</h3><span class="sp"></span><button class="btn" data-act="auto"${defs.length > 1 ? '' : ' disabled'}>Auto-arrange</button></div>
      <div class="squad">${cards.join('')}</div>
      ${S.final ? `<p class="small muted">Your rival: ${esc(raceOppText())}.</p>` : foeFold(false)}`;
    const ready = chk && chk.ok;
    if (S.final) {
      dock.innerHTML = `<button class="btn big grow${ready ? ' primary' : ''}" data-act="forge"${ready ? '' : ' disabled'}>Forge${ready ? ' ' + esc(chk.word.toUpperCase()) : ''}<kbd>Enter</kbd></button><button class="btn big${!ready && defs.length ? ' primary' : ''}" data-act="fight">Lock in${defs.length ? '' : ' (empty)'}<kbd>Ctrl+Enter</kbd></button>`;
      return;
    }
    dock.innerHTML = `<button class="btn big grow${ready ? ' primary' : ''}" data-act="forge"${ready ? '' : ' disabled'}>Forge${ready ? ' ' + esc(chk.word.toUpperCase()) : ''}<kbd>Enter</kbd></button><button class="btn big${!ready && defs.length ? ' primary' : ''}" data-act="fight"${defs.length ? '' : ' disabled'}>Fight!<kbd>Ctrl+Enter</kbd></button>`;
  }

  // ---------- battle ----------
  function renderBattle() {
    const sp = [1, 2, 4].map(n => `<button data-act="speed" data-n="${n}" class="${Stage.scene.speed === n ? 'on' : ''}" aria-pressed="${Stage.scene.speed === n}">${n}×</button>`).join('');
    const vs = S.foes.map(f => f.name).join(', ');
    if (!ui.battleDone) {
      const words = (S.battle && S.battle.words) || S.squad.map(q => WF.spellParts(q.parts));
      bench.innerHTML = `<div class="row"><h2>Battle</h2><span class="sp"></span><div class="seg" role="group" aria-label="Speed">${sp}</div></div>
        <p class="small muted">${esc(words.map(w => w.toUpperCase()).join(', '))} against ${esc(vs)}. Tap anyone on the stage to inspect them.</p>`;
      dock.innerHTML = `<button class="btn big grow" data-act="skip">Skip to the end<kbd>Enter</kbd></button>`;
    } else {
      const win = S.battle && S.battle.winner === 'p';
      const finalBoss = win && S.node === 'boss' && S.act === WF.ACTS.length - 1;
      const note = win ? (finalBoss ? 'The Grand Redactor falls. The forge is yours.' : S.race && S.node === 'boss' ? 'The boss falls. Pick a reward, then forge your final squad.' : S.node === 'boss' ? 'The act is won.' : 'Your words held the line.') : (S.relics.includes('wind') && !S.windUsed ? 'Second Wind will save your heart.' : S.hearts <= 1 ? (S.race ? 'That was your last heart. You go to the final fight with the bag you have.' : 'That was your last heart.') : 'You lose a heart.');
      bench.innerHTML = `<div class="result ${win ? 'win' : 'lose'}">${win ? 'Victory!' : 'Defeat.'}</div><p class="small">${esc(note)}</p>`;
      dock.innerHTML = `<button class="btn primary big grow" data-act="cont">Continue<kbd>Enter</kbd></button>`;
    }
  }

  // ---------- bag picker (gild, burn, rune, copy) ----------
  function opOf(tg) {
    if (tg.src === 'reward') return S.rewards[tg.i];
    if (tg.src === 'shop') return S.shop.items[tg.i];
    if (tg.src === 'rest') return S.restOpts[tg.i];
    if (tg.src === 'event') return S.event.opts[tg.i].op;
    return null;
  }
  function maxSel(op) { return op.k === 'gild' || op.k === 'burn' ? op.n : 1; }
  function renderPicker() {
    const op = opOf(ui.target); const mx = maxSel(op);
    const tiles = S.bag.slice().sort((a, b) => ((a.wild ? 1 : 0) - (b.wild ? 1 : 0)) || (a.ch < b.ch ? -1 : a.ch > b.ch ? 1 : 0) || (b.gild || 0) - (a.gild || 0));
    const verb = op.k === 'gild' ? 'Gild' : op.k === 'burn' ? 'Burn' : op.k === 'rune' ? 'Etch' : 'Copy';
    const n = ui.target.sel.size;
    const extra = op.k === 'burn' ? ` Your bag must keep at least 20 tiles (it has ${S.bag.length}).` : op.k === 'rune' && op.rune === 'echo' ? ' Echo only works on letters with a trait.' : '';
    bench.innerHTML = `<div class="row"><h2>${esc(op.title)}</h2></div>
      <p class="small muted">${esc(op.text)} Pick ${mx > 1 ? 'up to ' + mx + ' tiles' : 'one tile'}.${esc(extra)}</p>
      <div class="tiles">${tiles.map(t => { const can = WF.canTarget(op, t); return tileHTML(t, { act: 'tsel', sel: ui.target.sel.has(t.id), disabled: !can, off: !can }); }).join('')}</div>`;
    dock.innerHTML = `<button class="btn big" data-act="tcancel">Back</button><button class="btn primary big grow" data-act="tok"${n ? '' : ' disabled'}>${verb} ${n ? plural(n, 'tile') : ''}</button>`;
  }

  // ---------- reward ----------
  function optHTML(act, i, o, extra) {
    extra = extra || {};
    const kind = o.k === 'relic' ? 'Relic' : o.k === 'tile' || o.k === 'tiles' || o.k === 'wild' ? 'Tiles' : o.k === 'heart' ? 'Heal' : o.k === 'ink' ? 'Ink' : o.k === 'rune' ? 'Rune' : 'Bag';
    const tilePrev = o.k === 'tile' && o.ch ? tileHTML({ ch: o.ch, gild: o.gild, wild: false }, { span: true, mini: true }) : '';
    return `<button class="opt${extra.sold ? ' sold' : ''}" data-act="${act}" data-i="${i}"${extra.disabled ? ' disabled' : ''}><span class="k">${extra.n != null ? extra.n + ' · ' : ''}${kind}${extra.price != null ? `<span class="price">${extra.sold ? 'Sold' : extra.price + ' ink'}</span>` : ''}</span><span class="row" style="gap:8px">${tilePrev}<span class="ti">${esc(o.title)}</span></span><span class="tx">${esc(o.text)}</span></button>`;
  }
  function renderReward() {
    if (ui.target) return renderPicker();
    const win = S.lastWon;
    const head = S.rewardKind === 'boss' ? 'The boss drops relics. Choose one' : S.rewardKind === 'elite' ? 'The elite drops relics. Choose one' : win ? 'Choose a reward' : 'Something to soften the blow';
    bench.innerHTML = `<div class="row"><div class="result ${win ? 'win' : 'lose'}">${win ? 'Victory! +' + S.lastPts : 'Defeat.'}</div><span class="sp"></span><span class="small muted">+${S.lastInk} ink${win ? '' : ' · ' + plural(S.hearts, 'heart') + ' left'}</span></div>
      ${ui.msgs.map(m => `<div class="msg">${esc(m)}</div>`).join('')}
      <h3>${head}</h3>
      <div class="opts">${S.rewards.map((r, i) => optHTML('rew', i, r, { n: i + 1 })).join('')}</div>`;
    dock.innerHTML = `<button class="btn big" data-act="skiprew">Skip (+8 ink)</button>`;
  }

  // ---------- shop, rest, event, treasure ----------
  function renderShop() {
    if (ui.target) return renderPicker();
    const its = S.shop.items;
    const row = (i, it) => optHTML('buy', i, it, { price: it.price, sold: it.sold, disabled: it.sold || S.ink < it.price || (it.k === 'heart' && S.hearts >= S.maxHearts) || (it.k === 'burn' && S.bag.length <= 20) });
    const group = (title, pred) => { const xs = its.map((it, i) => [i, it]).filter(([, it]) => pred(it)); return xs.length ? `<h3>${title}</h3><div class="opts">${xs.map(([i, it]) => row(i, it)).join('')}</div>` : ''; };
    bench.innerHTML = `<div class="row"><h2>The Stationer</h2><span class="sp"></span><span class="chip ink">Ink <b>${S.ink}</b></span></div>
      <p class="event-art">Shelves of nibs and gold leaf. The stationer peers at your bag. “Something to sharpen your words?”</p>
      ${ui.msgs.map(m => `<div class="msg">${esc(m)}</div>`).join('')}
      ${group('Tiles', it => it.k === 'tile' || it.k === 'wild')}${group('Runes', it => it.k === 'rune')}${group('Relics', it => it.k === 'relic')}${group('Services', it => !['tile', 'wild', 'rune', 'relic'].includes(it.k))}`;
    dock.innerHTML = `<button class="btn primary big grow" data-act="leave">Leave the shop</button>`;
  }
  function renderRest() {
    if (ui.target) return renderPicker();
    bench.innerHTML = `<h2>A Candle Nook</h2><p class="event-art">A quiet alcove, one candle and a whetstone. Time for one thing before you move on.</p>
      <div class="opts">${S.restOpts.map((o, i) => optHTML('rest', i, o, { n: i + 1 })).join('')}</div>`;
    dock.innerHTML = '';
  }
  function renderEvent() {
    if (ui.target) return renderPicker();
    const E = S.event;
    bench.innerHTML = `<h2>${esc(E.title)}</h2><p class="event-art">${esc(E.text)}</p>
      <div class="opts">${E.opts.map((o, i) => { const ok = WF.eventOk(o); const why = ok ? '' : o.cost && S.ink < o.cost ? ' (not enough ink)' : o.need === 'hearts' ? ' (needs 2 hearts)' : o.need === 'hurt' ? ' (hearts are full)' : ' (not available)'; return `<button class="opt" data-act="evt" data-i="${i}"${ok ? '' : ' disabled'}><span class="k">${i + 1}${o.cost ? `<span class="price">${o.cost} ink</span>` : ''}</span><span class="ti">${esc(o.label)}</span><span class="tx">${esc(o.desc + why)}</span></button>`; }).join('')}</div>`;
    dock.innerHTML = '';
  }
  function renderTreasure() {
    bench.innerHTML = `<h2>The Reliquary</h2><p class="event-art">Behind a glass case, a few things others left behind. Take one.</p>
      <div class="opts">${S.treasure.map((o, i) => optHTML('treasure', i, o, { n: i + 1 })).join('')}</div>`;
    dock.innerHTML = '';
  }

  // ---------- end ----------
  function renderEnd() {
    const won = S.mode === 'won';
    const best = store.get('best', {});
    const prev = best[S.diff] || 0;
    if (!ui.savedEnd) { ui.savedEnd = true; ui.prevBest = prev; if (S.score > prev) { best[S.diff] = S.score; store.set('best', best); } ui.newBest = S.score > prev; store.set('run', null); }
    const b = S.stats.best;
    const where = WF.ACTS[Math.min(S.act, 2)];
    bench.innerHTML = `<div class="result ${won ? 'win' : 'lose'}">${won ? 'The forge is yours.' : 'Your words fell silent.'}</div>
      <p class="small">${won ? 'You beat the Grand Redactor' + (S.hearts ? ' with ' + plural(S.hearts, 'heart') + ' to spare.' : '.') : 'The run ended in ' + where.tag + ', ' + esc(where.n) + '.'}${ui.newBest ? ' New best for ' + WF.DIFFS[S.diff].n + '!' : ''}</p>
      <div class="stats">
        <div class="stat"><div class="n">${S.score}</div><div class="l">Score${ui.prevBest && !ui.newBest ? ' (best ' + ui.prevBest + ')' : ''}</div></div>
        <div class="stat"><div class="n">${S.stats.wins}/${S.stats.rounds}</div><div class="l">Battles won</div></div>
        <div class="stat"><div class="n">${S.stats.words}</div><div class="l">Words forged</div></div>
        <div class="stat"><div class="n">${b ? esc(b.word.toUpperCase()) : '-'}</div><div class="l">Mightiest word${b ? ' (' + b.hp + ' HP, ' + b.atk + ' ATK)' : ''}</div></div>
        <div class="stat"><div class="n">${S.stats.longest ? esc(String(S.stats.longest).toUpperCase()) : '-'}</div><div class="l">Longest word</div></div>
        <div class="stat"><div class="n">${Math.round(S.stats.links || 0)}</div><div class="l">Word links</div></div>
      </div>
      <p class="small muted">${WF.DIFFS[S.diff].n} · seed ${S.seed} · ${plural(S.relics.length, 'relic')} · ${plural(S.bag.length, 'tile')} in the bag</p>`;
    dock.innerHTML = `<button class="btn" data-act="title">Change difficulty</button><button class="btn" data-act="replay">Replay seed</button><button class="btn primary big" data-act="new">New run</button>`;
  }

  // ---------- sheet: bag, guide, relic ----------
  function renderSheet() {
    if (!ui.sheet) { sheet.hidden = true; return; }
    sheet.hidden = false;
    let h = '';
    if (ui.sheet === 'bag' && S) {
      const tiles = S.bag.slice().sort((a, b) => ((a.wild ? 1 : 0) - (b.wild ? 1 : 0)) || (a.ch < b.ch ? -1 : a.ch > b.ch ? 1 : 0));
      const g = S.bag.filter(t => t.gild).length, rn = S.bag.filter(t => t.rune).length;
      h = `<div class="row"><h2>Your bag</h2><span class="sp"></span><button class="btn" data-act="close">Close</button></div>
        <p class="small muted">${plural(S.bag.length, 'tile')}${g ? ' · ' + g + ' gilded' : ''}${rn ? ' · ' + plural(rn, 'rune') : ''}. Each battle draws ${S.draw} of them.</p>
        <div class="tiles">${tiles.map(t => tileHTML(t, { span: true })).join('')}</div>
        ${S.race ? `<div class="row"><span class="sp"></span><button class="btn${ui.abandonArm ? ' on' : ''}" data-act="${ui.abandonArm ? 'd_leave' : 'abandon'}">${ui.abandonArm ? 'Tap again to leave the race' : 'Leave the race'}</button></div>`
          : `<div class="row"><button class="btn" data-act="exit">Save and exit</button><span class="sp"></span><button class="btn${ui.abandonArm ? ' on' : ''}" data-act="abandon">${ui.abandonArm ? 'Tap again to end this run' : 'Abandon run'}</button></div>`}`;
    } else if (ui.sheet.startsWith('relic:')) {
      const r = WF.RELICS[ui.sheet.slice(6)];
      h = `<div class="row"><h2>${esc(r.n)}</h2><span class="sp"></span><button class="btn" data-act="close">Close</button></div><p>${esc(r.d)}</p>`;
    } else {
      const rows = Object.keys(WF.TRAITS).map(k => { const t = WF.TRAITS[k]; const ch = t.l === 'Qu' ? 'q' : t.l.toLowerCase(); return `<div><span class="gl">${t.l}</span><span><b>${t.n}</b> (value ${WF.VAL[ch]}). ${esc(t.d)}</span></div>`; }).join('');
      const runes = Object.keys(WF.RUNES).map(k => `<div><span class="gl rnx"><span class="rn ${k}">${RUNE_G[k]}</span></span><span><b>${WF.RUNES[k].n}.</b> ${esc(WF.RUNES[k].d)}</span></div>`).join('');
      h = `<div class="row"><h2>Guide</h2><span class="sp"></span><button class="btn" data-act="close">Close</button></div>
        <p class="small">HP grows with every letter. Attack grows with the total value of the tiles (A E I O U R T N S L are worth 1). Words of 6, 7 and 8+ letters become Champions, Paragons and Legends, each a step stronger. Words that are more than half vowels (Y counts) are Mystics: ranged, with less HP. Melee fighters only strike from the front two spots. Fighters grow a little stronger each battle from forge heat. Gilded tiles are worth +2 per gilding. Blanks can be any letter but add no value or trait. The Q tile always reads Qu.</p>
        <p class="small"><b class="link">Links:</b> when a word ends with the letter the next word starts with (FORGE then EMBER), both get +15% attack.</p>
        <p class="small">Tap any fighter or foe on the stage to see its stats and abilities.</p>
        <p class="small"><b>Words:</b> every word in the ENABLE list counts (over 172,000 words, the public list most word games use), plus a few modern words.</p>
        <p class="small"><b>Duels:</b> tap Duel a friend on the title screen, start a duel and send your friend the code. Each round you both get the same letters, then draft 3 more tiles from the same offers, all on one timer. Nobody sees what the other drafts. Your squads stay sealed until both of you lock in, then they fight. Rounds 3 and 5 add gilded tiles. Win 3 rounds to take the duel.</p>
        <p class="small"><b>Races:</b> pick Race to the boss before you start a duel. You both play act 1 from the same seed, so you see the same map and the same offers at each stop, and your choices build different bags. After the boss, or if you run out of hearts, you draw one last rack, draft 3 tiles from offers your rival also sees, and forge a final squad. Relics count, the Muse is off, and the squads fight once. If you finish first, catch ink drops while you wait.</p>
        <h3>Letter traits</h3><div class="gtable">${rows}</div>
        <h3>Runes</h3><div class="gtable">${runes}</div>`;
    }
    sheetBody.innerHTML = h;
  }

  // ---------- render ----------
  function render() {
    renderHud();
    const mode = ui.screen === 'duel' ? 'duel' : !S || ui.screen === 'title' ? 'title' : S.mode;
    if (mode !== ui.lastMode) {
      if (ui.lastMode && mode !== 'battle' && typeof window.scrollTo === 'function') { try { window.scrollTo(0, 0); } catch (e) { /* ignore */ } }
      ui.lastMode = mode; hidePop();
    }
    if (document.body) document.body.className = 'scr-' + mode + (ui.target ? ' picking' : '');
    if (mode === 'duel') renderDuel();
    else if (mode === 'title') renderTitle();
    else if (mode === 'map') renderMap();
    else if (mode === 'draft') renderDraft();
    else if (mode === 'forge') renderForge();
    else if (mode === 'battle') renderBattle();
    else if (mode === 'reward') renderReward();
    else if (mode === 'shop') renderShop();
    else if (mode === 'rest') renderRest();
    else if (mode === 'event') renderEvent();
    else if (mode === 'treasure') renderTreasure();
    else renderEnd();
    renderSheet();
    syncScene(mode);
    if (S && ui.screen === 'game' && !S.race && mode !== 'won' && mode !== 'over') store.set('run', WF.serialize());
    if (S && S.race && ui.screen === 'game') raceProg();
    if (ui.screen === 'duel' && DU.phase === 'rlocked') Ink.draw();
  }
  function syncScene(mode) {
    if (mode === 'duel') { Stage.scene.demo = false; syncDuelScene(); return; }
    const showStage = ['title', 'draft', 'forge', 'battle', 'reward'].includes(mode) && !ui.target;
    stageBox.hidden = !showStage;
    if (mode === 'title') { Stage.setMode('full'); if (!Stage.scene.demo) startDemo(); return; }
    Stage.scene.demo = false;
    if (!S) return;
    Stage.setAct(Math.min(S.act, 2));
    if (mode === 'draft' || mode === 'forge') {
      Stage.setMode('compact');
      const defs = WF.squadDefs();
      let ghost = null;
      if (mode === 'forge') { const c = builderCheck(); if (c && c.ok && defs.length < S.slots) { const f = c.f, hm = WF.heatOf(S); ghost = WF.mkDef({ name: c.word.toUpperCase(), word: c.word, hp: f.hp * hm, atk: f.atk * hm, tr: f.tr, shield: f.shield, ranged: f.mystic, mystic: f.mystic, rank: f.rank }); } }
      Stage.showStatic(defs, S.foes, Math.max(0, S.slots - defs.length - (ghost ? 1 : 0)), ghost, Math.min(S.act, 2));
    } else if (mode === 'battle') Stage.setMode('full');
  }

  // ---------- actions ----------
  function resetForge() { ui.builder = []; ui.swapMode = false; ui.swapSel.clear(); ui.pickWild = null; ui.quPending = false; }
  function startRun(seed, diff) {
    ui.diff = diff; store.set('diff', diff);
    WF.newRun(seed || ((Math.random() * 4294967295) >>> 0) || 7, diff); S = WF.s;
    ui.screen = 'game'; resetForge(); ui.msgs = []; ui.savedEnd = false; ui.newBest = false; ui.target = null; ui.battleDone = false;
    Stage.scene.demo = false; Stage.scene.playing = false;
    toast(''); render();
  }
  function continueRun() {
    const saved = store.get('run', null);
    if (!saved || !WF.restore(saved)) { store.set('run', null); toast('That saved run could not be loaded.'); render(); return; }
    S = WF.s; ui.screen = 'game'; ui.diff = S.diff; resetForge(); ui.msgs = []; ui.savedEnd = false; ui.target = null; ui.battleDone = false;
    Stage.scene.demo = false; Stage.scene.playing = false;
    if (S.mode === 'battle' && S.battle) { Stage.setAct(Math.min(S.act, 2)); Stage.setMode('full'); Stage.play(S.battle); }
    render();
  }
  function addTile(id, ch) {
    const t = S.rack.find(x => x.id === id); if (!t || ui.builder.some(b => b.id === id)) return false;
    if (t.wild && !ch) { ui.pickWild = id; return true; }
    ui.builder.push({ id, ch: t.wild ? ch : t.ch }); ui.quPending = !t.wild && t.ch === 'q'; ui.pickWild = null; return true;
  }
  function typeLetter(c) {
    if (ui.pickWild != null) { addTile(ui.pickWild, c); return; }
    if (c === 'u' && ui.quPending) { ui.quPending = false; return; }
    const used = new Set(ui.builder.map(b => b.id));
    const cands = S.rack.filter(t => !used.has(t.id) && !t.wild && t.ch === c).sort((a, b) => WF.tileVal(b) - WF.tileVal(a));
    if (cands.length) { addTile(cands[0].id); return; }
    const w = S.rack.find(t => !used.has(t.id) && t.wild);
    if (w) { addTile(w.id, c); return; }
    toast('No ' + L(c) + ' in your rack.');
  }
  function doForge() {
    const r = WF.forge(ui.builder);
    if (r.ok) { toast('Forged ' + r.word.toUpperCase() + '.'); ui.builder = []; ui.quPending = false; buzz(12); }
    else toast(r.why);
  }
  function doFight() {
    if (S.final) { raceLock(); return; }
    if (!S.squad.length) return;
    resetForge(); toast('');
    const B = WF.fight(); if (!B) return;
    ui.battleDone = false;
    Stage.setAct(Math.min(S.act, 2)); Stage.setMode('full'); Stage.play(B);
    if (stageBox.scrollIntoView && window.innerWidth && window.innerWidth < 700) { try { stageBox.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' }); } catch (e) { /* ignore */ } }
  }
  Stage.onDone = () => { if (ui.screen === 'duel') { duelDone(); return; } if (S && S.mode === 'battle' && !ui.battleDone) { ui.battleDone = true; render(); } };
  function afterChoice() { ui.target = null; ui.msgs = []; resetForge(); pullMsgs(); }
  function beginTarget(src, i) { ui.target = { src, i, sel: new Set() }; }
  function finishTarget() {
    const tg = ui.target, ids = [...tg.sel], op = opOf(tg);
    let ok = false;
    if (tg.src === 'reward') ok = WF.chooseReward(tg.i, ids);
    else if (tg.src === 'shop') ok = WF.shopBuy(tg.i, ids);
    else if (tg.src === 'rest') ok = WF.restChoose(tg.i, ids);
    else if (tg.src === 'event') ok = WF.eventChoose(tg.i, ids);
    if (!ok) { toast(op.k === 'burn' ? 'Your bag must keep at least 20 tiles.' : 'Those tiles can’t take that.'); return; }
    const verb = op.k === 'gild' ? 'Gilded' : op.k === 'burn' ? 'Burned' : op.k === 'rune' ? 'Etched' : 'Copied';
    const src = tg.src;
    ui.target = null; if (src !== 'shop') afterChoice(); else pullMsgs();
    toast(verb + ' ' + plural(ids.length, 'tile') + '.'); buzz(10);
  }
  function act(a, d) {
    d = d || {};
    const i = d.i != null ? +d.i : -1;
    if (a.slice(0, 2) === 'd_' || (ui.screen === 'duel' && a === 'speed')) return duelAct(a, d);
    if (a === 'duel') return openDuel();
    if (a === 'guide') { ui.sheet = 'guide'; ui.abandonArm = false; return render(); }
    if (a === 'close') { ui.sheet = ''; ui.abandonArm = false; return render(); }
    if (a === 'closepop') { hidePop(); return; }
    if (ui.screen === 'title' || !S) {
      if (a === 'diff') { ui.diff = +d.n; store.set('diff', ui.diff); }
      else if (a === 'start' || a === 'daily') { const inp = $('#seedIn'); ui.seedText = inp ? inp.value : ui.seedText; startRun(a === 'daily' ? dailySeed() : seedFromText(ui.seedText), ui.diff); return; }
      else if (a === 'continue') { continueRun(); return; }
      return render();
    }
    switch (a) {
      case 'bag': ui.sheet = 'bag'; ui.abandonArm = false; break;
      case 'relic': ui.sheet = 'relic:' + d.id; break;
      case 'exit': ui.sheet = ''; ui.abandonArm = false; ui.target = null; resetForge(); ui.screen = 'title'; Stage.scene.demo = false; Stage.scene.playing = false; break;
      case 'abandon': if (!ui.abandonArm) { ui.abandonArm = true; break; } if (S.race) break; ui.sheet = ''; ui.abandonArm = false; ui.target = null; S.mode = 'over'; ui.battleDone = false; Stage.scene.playing = false; break;
      case 'node': { const c = +d.c; ui.msgs = []; if (WF.chooseNode(c)) { resetForge(); pullMsgs(); } break; }
      case 'draft': WF.pickDraft(i); if (S.mode === 'forge') resetForge(); break;
      case 'rack':
        if (S.mode !== 'forge') break;
        if (ui.swapMode) { const id = +d.id; if (ui.swapSel.has(id)) ui.swapSel.delete(id); else ui.swapSel.add(id); }
        else addTile(+d.id);
        break;
      case 'bld': ui.builder.splice(i, 1); ui.quPending = false; break;
      case 'wildch': if (ui.pickWild != null) addTile(ui.pickWild, d.ch); break;
      case 'back': ui.builder.pop(); ui.pickWild = null; ui.quPending = false; break;
      case 'clear': ui.builder = []; ui.pickWild = null; ui.quPending = false; break;
      case 'sort': { const ids = S.rack.slice().sort((x, y) => (('aeiou'.includes(y.ch) ? 1 : 0) - ('aeiou'.includes(x.ch) ? 1 : 0)) || (x.ch < y.ch ? -1 : x.ch > y.ch ? 1 : 0)).map(t => t.id); WF.reorderRack(ids); break; }
      case 'forge': doForge(); break;
      case 'swapmode': ui.swapMode = !ui.swapMode; ui.swapSel.clear(); ui.builder = []; ui.pickWild = null; break;
      case 'swapcancel': ui.swapMode = false; ui.swapSel.clear(); break;
      case 'swapgo': { const n = ui.swapSel.size; if (WF.swapTiles([...ui.swapSel])) toast('Swapped ' + plural(n, 'tile') + '.'); ui.swapMode = false; ui.swapSel.clear(); break; }
      case 'muse': { const h = WF.hint(); if (h) { ui.builder = h.parts.map(p => ({ id: p.id, ch: p.ch })); ui.pickWild = null; toast('The Muse whispers: ' + h.word.toUpperCase() + '.'); } else toast('The Muse finds no new word here. Try a swap.'); break; }
      case 'up': WF.move(i, -1); break;
      case 'down': WF.move(i, 1); break;
      case 'del': WF.unforge(i); break;
      case 'auto': WF.autoOrder(); toast('Tough melee words to the front, ranged to the back.'); break;
      case 'fight': doFight(); break;
      case 'speed': Stage.scene.speed = +d.n; store.set('speed', Stage.scene.speed); break;
      case 'skip': Stage.skip(); ui.battleDone = true; break;
      case 'cont': WF.endBattle(); ui.msgs = []; pullMsgs(); ui.target = null; ui.battleDone = false; if (S.mode === 'won') buzz([20, 40, 20]); break;
      case 'rew': { const rw = S.rewards[i]; if (!rw) break; if (WF.needsTiles(rw)) { beginTarget('reward', i); break; } WF.chooseReward(i); afterChoice(); toast('Took ' + rw.title + '.'); break; }
      case 'skiprew': WF.chooseReward(-1); afterChoice(); toast('+8 ink.'); break;
      case 'tsel': { const id = +d.id, mx = maxSel(opOf(ui.target)); if (ui.target.sel.has(id)) ui.target.sel.delete(id); else if (mx === 1) { ui.target.sel.clear(); ui.target.sel.add(id); } else if (ui.target.sel.size < mx) ui.target.sel.add(id); break; }
      case 'tcancel': ui.target = null; break;
      case 'tok': finishTarget(); break;
      case 'buy': { const it = S.shop.items[i]; if (!it) break; if (WF.needsTiles(it)) { beginTarget('shop', i); break; } if (WF.shopBuy(i)) { toast('Bought ' + it.title + '.'); buzz(10); } else toast('You can’t buy that now.'); pullMsgs(); break; }
      case 'leave': WF.leave(); afterChoice(); break;
      case 'rest': { const o = S.restOpts[i]; if (!o) break; if (WF.needsTiles(o)) { beginTarget('rest', i); break; } WF.restChoose(i); afterChoice(); toast(o.title + '.'); break; }
      case 'evt': { const o = S.event.opts[i]; if (!o || !WF.eventOk(o)) break; if (o.op && WF.needsTiles(o.op)) { beginTarget('event', i); break; } WF.eventChoose(i); afterChoice(); break; }
      case 'treasure': { const o = S.treasure[i]; if (!o) break; WF.takeTreasure(i); afterChoice(); toast('Took ' + o.title + '.'); break; }
      case 'new': startRun(0, S.diff); return;
      case 'replay': startRun(S.seed, S.diff); return;
      case 'title': ui.screen = 'title'; Stage.scene.demo = false; break;
    }
    render();
  }
  app.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-act]'); if (!b || b.disabled || !b.dataset.act) return;
    act(b.dataset.act, b.dataset);
  });
  sheet.addEventListener('click', e => {
    if (e.target === sheet) { act('close'); return; }
    const b = e.target.closest && e.target.closest('[data-act]'); if (!b || b.disabled) return;
    act(b.dataset.act, b.dataset);
  });

  // ---------- inspect popover ----------
  let popUnit = null, popTimer = 0;
  function hidePop() { popUnit = null; if (pop) pop.hidden = true; if (typeof clearInterval !== 'undefined') clearInterval(popTimer); }
  function popHTML(h) {
    const d = h.def;
    const tag = d.kind === 'word' ? [d.rank, d.ranged ? (d.mystic ? 'Mystic' : 'Ranged') : 'Melee'].filter(Boolean).join(' · ') : (d.boss ? 'Boss' : d.elite ? 'Elite' : d.minion ? 'Minion' : 'Foe') + (d.ranged ? ' · Ranged' : '');
    const tr = h.redacted ? '<span class="tr ab">Traits redacted</span>' : traitChips(d.tr);
    const notes = (d.notes || []).map(n => `<span class="tr rel">${esc(n)}</span>`).join('');
    return `<div class="nm"><span>${esc(d.name)}</span><button class="x" data-act="closepop" aria-label="Close">×</button></div>
      <div class="small muted">${esc(tag)}</div>
      <div>HP <b>${Math.max(0, Math.ceil(h.hp))}</b>/${Math.round(h.maxHp)}${h.shield > 0 ? ' · shield <b>' + Math.round(h.shield) + '</b>' : ''} · ATK <b>${Math.round(h.atk)}</b></div>
      ${tr || notes || d.taunt ? `<div class="trs">${d.taunt ? '<span class="tr ab">Taunt</span>' : ''}${tr}${notes}</div>` : ''}
      ${d.desc ? `<div class="small">${esc(d.desc)}</div>` : ''}
      ${d.kind === 'word' && !d.ranged ? '<div class="small muted">Melee: strikes only from the front two spots.</div>' : ''}`;
  }
  function showPop(h, cx, cy) {
    popUnit = h.unit;
    pop.innerHTML = popHTML(h); pop.hidden = false;
    const W = stageBox.clientWidth || 400, H = stageBox.clientHeight || 300;
    const pw = Math.min(270, W - 16), ph = pop.offsetHeight || 140;
    const x = h.left * W, y = h.top * H;
    pop.style.left = Math.max(8, Math.min(W - pw - 8, x - pw / 2)) + 'px';
    pop.style.top = Math.max(8, Math.min(H - ph - 8, y > H / 2 ? y - ph - 46 : y + 46)) + 'px';
    if (typeof setInterval !== 'undefined') {
      clearInterval(popTimer);
      popTimer = setInterval(() => {
        if (!popUnit || pop.hidden) return;
        const h2 = Stage.hitTest(cx, cy);
        if (h2 && h2.unit === popUnit) pop.innerHTML = popHTML(h2);
        else if (Stage.scene.playing) hidePop();
      }, 300);
    }
  }
  pop.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-act]'); if (b) { e.stopPropagation(); hidePop(); } });
  let downAt = null;
  cv.addEventListener('pointerdown', e => { downAt = { x: e.clientX, y: e.clientY }; });
  cv.addEventListener('pointerup', e => {
    if (!downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 12) { downAt = null; return; }
    downAt = null;
    const h = Stage.hitTest(e.clientX, e.clientY);
    if (h && (!popUnit || popUnit !== h.unit)) showPop(h, e.clientX, e.clientY); else hidePop();
  });

  // ---------- keyboard ----------
  document.addEventListener('keydown', e => {
    const tgt = e.target || {};
    if (tgt.id === 'duelCode' && e.key === 'Enter') { act('d_join', {}); e.preventDefault(); return; }
    if (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA') return;
    if (e.altKey) return;
    const k = e.key;
    if (k === 'Escape' && (ui.sheet || (pop && !pop.hidden))) { hidePop(); if (ui.sheet) act('close'); e.preventDefault(); return; }
    if (ui.sheet) return;
    const onBtn = tgt.closest && tgt.closest('button');
    if (ui.screen === 'duel') { duelKey(e, k, onBtn); return; }
    if (ui.screen === 'title' || !S) { if (k === 'Enter' && !onBtn) { act('start', {}); e.preventDefault(); } return; }
    const num = /^[1-9]$/.test(k) ? +k : 0;
    if (ui.target) { if (k === 'Escape') { act('tcancel'); e.preventDefault(); } else if (k === 'Enter' && ui.target.sel.size && !onBtn) { act('tok'); e.preventDefault(); } return; }
    if (S.mode === 'map' && num) { const c = WF.mapChoices()[num - 1]; if (c != null) { act('node', { c }); e.preventDefault(); } return; }
    if (S.mode === 'draft' && num && num <= S.offers.length) { act('draft', { i: num - 1 }); e.preventDefault(); return; }
    if (S.mode === 'reward' && num && num <= S.rewards.length) { act('rew', { i: num - 1 }); e.preventDefault(); return; }
    if (S.mode === 'rest' && num && num <= S.restOpts.length) { act('rest', { i: num - 1 }); e.preventDefault(); return; }
    if (S.mode === 'event' && num && num <= S.event.opts.length) { act('evt', { i: num - 1 }); e.preventDefault(); return; }
    if (S.mode === 'treasure' && num && num <= S.treasure.length) { act('treasure', { i: num - 1 }); e.preventDefault(); return; }
    if (S.mode === 'battle') {
      if (k === ' ') { act('speed', { n: Stage.scene.speed === 1 ? 2 : Stage.scene.speed === 2 ? 4 : 1 }); e.preventDefault(); }
      else if (k === 'Enter' && !onBtn) { act(ui.battleDone ? 'cont' : 'skip', {}); e.preventDefault(); }
      return;
    }
    if (S.mode === 'forge') {
      if (k === 'Enter' && (e.ctrlKey || e.metaKey)) { act('fight', {}); e.preventDefault(); return; }
      if (e.ctrlKey || e.metaKey) return;
      if (k === 'Enter') { if (onBtn && tgt.dataset && tgt.dataset.act !== 'forge') return; if (ui.builder.length) act('forge', {}); e.preventDefault(); return; }
      if (k === 'Backspace') { act('back', {}); e.preventDefault(); return; }
      if (k === 'Escape') { if (ui.swapMode) act('swapcancel', {}); else act('clear', {}); e.preventDefault(); return; }
      if (/^[a-zA-Z]$/.test(k) && !ui.swapMode) { typeLetter(k.toLowerCase()); render(); e.preventDefault(); }
    }
  });

  // ---------- live duels ----------
  const D = WF.duel;
  const NO_ROOM = 'Duels need this page opened on claude.ai while you are signed in.';
  const SOLO = () => !!(roomApi && roomApi.standalone);
  const NET_WHY = { full: 'That duel already has two players.', not_found: 'No duel with that code. Check it, or ask your friend to start one.', timeout: 'Could not connect. Some school or office networks block direct links between browsers, so try another network.', no_library: 'Could not load the connection code. Check your internet connection and try again.' };
  const CODE_RE = /^[a-z2-9]{5}$/;
  const DU = { phase: 'lobby', nick: String(store.get('nick', '') || ''), codeIn: '', status: '', room: null, code: '', unsubs: [], lobbyUnsub: null, oppPeer: '', oppNick: '', iAmHost: false, seed: 0, round: 0, rack: [], picks: [], builder: [], squad: [], quPending: false, results: [], sealed: null, revealed: false, oppCommit: null, resolvedKey: '', last: null, deadline: 0, rematch: false, note: '', joinT: 0, conn: true, lobbyOpenCode: null, mode: store.get('duelmode', 'quick') === 'race' ? 'race' : 'quick' };
  let roomP = null, roomApi = null, duelTimer = 0;
  function getRoom() {
    if (roomP) return roomP;
    try {
      if (typeof window !== 'undefined' && window.WF_NET) roomP = Promise.resolve(roomApi = window.WF_NET);
      else if (typeof window !== 'undefined' && window.claude && typeof window.claude.use === 'function') roomP = Promise.resolve(window.claude.use('room')).then(r => (roomApi = r || null), () => (roomApi = null));
    } catch (e) { /* not on claude.ai */ }
    if (!roomP) roomP = Promise.resolve(null);
    return roomP;
  }
  const cleanNick = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16);
  const nickOf = p => cleanNick(p && p.presence && p.presence.nick) || 'Your rival';
  const validSeed = s => Number.isInteger(s) && s > 0 && s < 4294967296;
  const newSeed = () => (Math.floor(Math.random() * 4294967294) + 1) >>> 0;
  const newCode = () => { const a = 'abcdefghjkmnpqrstuvwxyz23456789'; let c = ''; for (let i = 0; i < 5; i++) c += a[Math.floor(Math.random() * a.length)]; return c; };
  const duelAct0 = r => (r <= 2 ? 0 : r <= 4 ? 1 : 2);
  // send only fields that changed, so answering a peers update never loops
  function pres(patch) {
    if (!DU.room) return;
    const cur = DU.myPres || (DU.myPres = {}); const diff = {}; let n = 0;
    for (const k in patch) { const v = patch[k] === undefined ? null : patch[k]; if (JSON.stringify(v) !== JSON.stringify(k in cur ? cur[k] : null)) { diff[k] = v; n++; if (v === null) delete cur[k]; else cur[k] = v; } }
    if (n) DU.room.presence(diff).catch(() => { /* dropped; the next update carries the state */ });
  }
  function lobbyPres(open) {
    if (!roomApi) return;
    if (open === DU.lobbyOpenCode && !arguments[1]) return;
    DU.lobbyOpenCode = open;
    roomApi.presence({ app: 'wf2lobby', nick: DU.nick || null, open: open || null, mode: open ? DU.mode : null }).catch(() => { /* ignore */ });
  }
  function openDuels() {
    if (!roomApi) return [];
    const seen = new Set(), out = [];
    for (const p of roomApi.peers()) {
      if (p.sameTab || p.kind !== 'viewer' || !p.presence || p.presence.app !== 'wf2lobby') continue;
      const c = p.presence.open; if (typeof c !== 'string' || !CODE_RE.test(c) || seen.has(c) || c === DU.code) continue;
      seen.add(c); out.push({ code: c, nick: nickOf(p), race: p.presence.mode === 'race' });
    }
    return out.slice(0, 8);
  }
  function openDuel() {
    ui.screen = 'duel'; ui.sheet = ''; DU.phase = 'lobby'; DU.status = ''; DU.note = '';
    Stage.scene.demo = false; Stage.scene.playing = false;
    render();
    getRoom().then(R => {
      if (ui.screen !== 'duel') return;
      if (!R) { DU.status = NO_ROOM; duelRefresh(); return; }
      if (!DU.lobbyUnsub) DU.lobbyUnsub = R.onPeers(() => { if (DU.phase === 'lobby') duelRefresh(); }, () => { DU.lobbyUnsub = null; DU.status = 'The duel lobby is not available right now.'; duelRefresh(); });
      lobbyPres(DU.code && DU.phase === 'wait' ? DU.code : null, true);
      duelRefresh();
    });
  }
  function closeDuel() {
    leaveDuelRoom();
    if (DU.lobbyUnsub) { DU.lobbyUnsub(); DU.lobbyUnsub = null; }
    if (roomApi) roomApi.presence({ app: null, nick: null, open: null }).catch(() => { /* ignore */ });
    DU.lobbyOpenCode = null;
    ui.screen = 'title'; Stage.scene.playing = false; Stage.scene.demo = false;
    render();
  }
  async function enterDuel(code, host, tries) {
    if (!CODE_RE.test(code)) { DU.status = 'A duel code is 5 letters or digits.'; return duelRefresh(); }
    if (!DU.nick) { DU.status = 'Pick a name first.'; return duelRefresh(); }
    store.set('nick', DU.nick);
    DU.status = 'Connecting…'; duelRefresh();
    const R = await getRoom();
    if (!R) { DU.status = NO_ROOM; return duelRefresh(); }
    leaveDuelRoom();
    let nr;
    try { nr = await R.join('wf2-' + code, { host: !!host }); } catch (e) {
      if (e && e.code === 'taken' && host && (tries || 0) < 3) return enterDuel(newCode(), true, (tries || 0) + 1);
      DU.status = e && NET_WHY[e.code] ? NET_WHY[e.code] : e && e.code === 'not_permitted' ? 'Duels are not available in this view.' : e && (e.code === 'not_granted' || e.code === 'revoked') ? NO_ROOM : 'Could not reach that duel. Try again in a moment.';
      return duelRefresh();
    }
    if (ui.screen !== 'duel') { nr.leave().catch(() => {}); return; }
    DU.myPres = {};
    Object.assign(DU, { room: nr, code, phase: 'wait', status: '', note: '', oppPeer: '', oppNick: '', seed: 0, round: 0, results: [], sealed: null, revealed: false, oppCommit: null, resolvedKey: '', last: null, rematch: false, joinT: Date.now(), conn: true });
    pres({ app: 'wf2duel', v: 2, nick: DU.nick, join: DU.joinT, mode: DU.mode, match: null, commit: null, reveal: null, rematch: null, prog: null });
    DU.unsubs.push(nr.onPeers(() => duelSync(), err => duelLost(err)));
    DU.unsubs.push(nr.onConnection(c => { DU.conn = c; const el = document.getElementById('dConn'); if (el) el.hidden = c; }, () => { /* onPeers reports it */ }));
    duelSync(); render();
  }
  function leaveDuelRoom() {
    for (const u of DU.unsubs) { try { u(); } catch (e) { /* ignore */ } }
    DU.unsubs = [];
    if (DU.room) { DU.room.leave().catch(() => {}); DU.room = null; }
    DU.code = ''; DU.oppPeer = ''; DU.seed = 0; DU.phase = 'lobby'; DU.sealed = null;
    lobbyPres(null);
    stopTimer();
    endRaceRun();
  }
  function duelLost(err) {
    if (!DU.room) return;
    leaveDuelRoom();
    DU.status = SOLO() ? 'The duel ended: the other player left or the link dropped.' : err && (err.code === 'not_granted' || err.code === 'revoked') ? NO_ROOM : 'The connection to the duel dropped. Join again with the same code.';
    if (ui.screen === 'duel') render();
  }
  function duelPlayers() {
    if (!DU.room) return [];
    return DU.room.peers().filter(p => p.kind === 'viewer' && p.presence && p.presence.app === 'wf2duel' && p.presence.v === 2 && Number.isFinite(p.presence.join))
      .slice().sort((a, b) => a.presence.join - b.presence.join || (a.peer < b.peer ? -1 : a.peer > b.peer ? 1 : 0));
  }
  function duelSync() {
    if (!DU.room) return;
    const ps = duelPlayers(); const mi = ps.findIndex(p => p.sameTab);
    if (mi < 0) return duelRefresh();
    if (mi > 1) { if (DU.phase !== 'full') { DU.phase = 'full'; stopTimer(); } lobbyPres(null); return duelRefresh(); }
    if (DU.phase === 'full') DU.phase = 'wait';
    const opp = ps[1 - mi]; DU.iAmHost = mi === 0;
    if (!opp) {
      if (DU.oppPeer) { DU.note = DU.oppNick + ' left the ' + (DU.mode === 'race' ? 'race' : 'duel') + '. Waiting for someone new.'; DU.oppPeer = ''; DU.seed = 0; DU.sealed = null; stopTimer(); }
      if (DU.phase !== 'wait') { DU.phase = 'wait'; Stage.scene.playing = false; }
      if (endRaceRun()) { if (DU.iAmHost) pres({ match: null, prog: null }); lobbyPres(DU.code); return render(); }
      if (DU.iAmHost) pres({ match: null });
      lobbyPres(DU.code);
      return duelRefresh();
    }
    lobbyPres(null);
    DU.oppNick = nickOf(opp);
    const host = ps[0];
    if (opp.peer !== DU.oppPeer) {
      DU.oppPeer = opp.peer; DU.seed = 0; DU.phase = 'wait';
      if (DU.iAmHost) { const s = newSeed(); pres({ match: s, rematch: null, mode: DU.mode }); startMatch(s); }
    }
    if (!DU.iAmHost) {
      const hs = host.presence.match;
      if (validSeed(hs) && hs !== DU.seed) { DU.mode = host.presence.mode === 'race' ? 'race' : 'quick'; pres({ rematch: null, mode: DU.mode }); startMatch(hs); }
    } else if (DU.rematch && opp.presence.rematch === DU.seed && matchOver()) {
      const s = newSeed(); pres({ match: s, rematch: null, mode: DU.mode }); startMatch(s);
    }
    if (DU.mode === 'race') raceTick(opp);
    if (!DU.seed) return duelRefresh();
    const oc = opp.presence.commit;
    if (oc && oc.m === DU.seed && oc.r === DU.round && typeof oc.h === 'string') DU.oppCommit = oc.h;
    if (DU.sealed && DU.oppCommit && !DU.revealed) { DU.revealed = true; pres({ reveal: { m: DU.seed, r: DU.round, sq: DU.sealed.sq, salt: DU.sealed.salt } }); }
    const or = opp.presence.reveal, key = DU.seed + ':' + DU.round;
    if (DU.revealed && DU.resolvedKey !== key && or && or.m === DU.seed && or.r === DU.round) {
      const good = typeof or.salt === 'string' && D.seal(or.sq, or.salt) === DU.oppCommit;
      DU.resolvedKey = key; resolveDuelRound(good ? or.sq : []);
      return render();
    }
    duelRefresh();
  }
  const matchOver = () => (DU.mode === 'race' ? DU.results.length > 0 : D.score(DU.results).over);
  function startMatch(seed) { if (DU.mode === 'race') startRaceMatch(seed); else { endRaceRun(); startDuelMatch(seed); } }
  function startDuelMatch(seed) {
    DU.seed = seed; DU.results = []; DU.rematch = false; DU.note = ''; DU.resolvedKey = '';
    startDuelRound(1);
  }
  function startDuelRound(r) {
    DU.round = r; DU.picks = []; DU.rack = D.rackFor(DU.seed, r, DU.picks); DU.builder = []; DU.squad = []; DU.quPending = false;
    DU.sealed = null; DU.revealed = false; DU.oppCommit = null; DU.last = null; DU.phase = 'draft';
    DU.deadline = Date.now() + D.rules(r).time * 1000;
    Stage.scene.playing = false;
    startTimer();
  }
  function startTimer() {
    if (typeof setInterval === 'undefined') return;
    if (duelTimer) clearInterval(duelTimer);
    duelTimer = setInterval(() => {
      if (ui.screen !== 'duel' || (DU.phase !== 'forge' && DU.phase !== 'draft')) return;
      const left = Math.max(0, Math.ceil((DU.deadline - Date.now()) / 1000));
      const el = document.getElementById('dTimer'); if (el) { el.textContent = left + 's'; el.className = 'chip' + (left <= 10 ? ' warn' : ''); }
      if (left <= 0) { while (DU.phase === 'draft') duelPick(0); toast('Time! Your squad is locked in.'); duelLock(); }
    }, 250);
  }
  function stopTimer() { if (duelTimer && typeof clearInterval !== 'undefined') clearInterval(duelTimer); duelTimer = 0; }
  // the round's draft: both players see the same offers, in the same order; picks stay sealed with the squad
  function duelPick(i) {
    if (DU.phase !== 'draft' || !(i >= 0 && i <= 2)) return;
    DU.picks.push(i); DU.rack = D.rackFor(DU.seed, DU.round, DU.picks);
    if (DU.picks.length >= D.PICKS) DU.phase = 'forge';
    buzz(10);
  }
  function duelLock() {
    if (DU.phase !== 'forge') return;
    const sq = { p: DU.picks.slice(), s: DU.squad.map(e => [e.word, e.ids.slice()]) };
    const salt = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    DU.sealed = { sq, salt }; DU.builder = []; DU.quPending = false;
    pres({ commit: { m: DU.seed, r: DU.round, h: D.seal(sq, salt) } });
    DU.phase = 'locked'; stopTimer();
    render(); duelSync();
  }
  function resolveDuelRound(oppSq) {
    if (DU.mode === 'race') return resolveRace(oppSq);
    const mine = DU.sealed ? DU.sealed.sq : [];
    const res = D.round(DU.seed, DU.round, DU.iAmHost ? mine : oppSq, DU.iAmHost ? oppSq : mine, DU.iAmHost);
    res.oppWords = D.words(DU.seed, DU.round, oppSq);
    DU.results.push(res.winner); DU.last = res;
    if (res.B) { DU.phase = 'battle'; Stage.setAct(duelAct0(DU.round)); Stage.setMode('full'); Stage.play(res.B); }
    else DU.phase = 'result';
  }
  function duelDone() { if (DU.phase === 'battle') { DU.phase = DU.mode === 'race' ? 'end' : 'result'; render(); } }
  function duelNext() {
    if (DU.phase !== 'result') return;
    if (D.score(DU.results).over) { DU.phase = 'end'; render(); return; }
    startDuelRound(DU.round + 1); render(); duelSync();
  }
  function duelRefresh() {
    if (ui.screen !== 'duel') return;
    if (DU.phase === 'rlocked' && document.getElementById('raceOpp')) { document.getElementById('raceOpp').textContent = raceOppText(); return; }
    if (DU.phase === 'lobby' && document.getElementById('duelNick')) {
      const st = document.getElementById('dStatus'); if (st) { st.textContent = DU.status; st.hidden = !DU.status; }
      const ol = document.getElementById('dOpen'); if (ol) ol.innerHTML = openListHTML();
      return;
    }
    render();
  }
  // ---------- race to the boss ----------
  function oppPres() { const o = duelPlayers().find(p => p.peer === DU.oppPeer); return o ? o.presence : null; }
  function raceOppText() {
    const nick = DU.oppNick || 'Your rival';
    if (DU.oppCommit) return nick + ' has locked in a final squad';
    const op = oppPres(), g = op && op.prog;
    if (!g || typeof g !== 'object') return nick + ' is starting out';
    const h = Number.isInteger(g.h) ? Math.max(0, Math.min(9, g.h)) : 0;
    const hearts = h ? ' · ' + '♥'.repeat(h) : '';
    if (g.f) return nick + ' is forging a final squad';
    const r = Number.isInteger(g.r) ? g.r : -1;
    return nick + (r < 0 ? ' is at the start' : r >= WF.ROWS ? ' is fighting the boss' : ' is on stop ' + (r + 1) + ' of ' + WF.ROWS) + hearts;
  }
  function raceProg() { if (S && S.race && DU.phase === 'race') pres({ prog: { r: S.row, h: S.hearts, f: S.final ? 1 : 0 } }); }
  function raceTick() {
    const el = document.getElementById('raceChip'); if (el) el.textContent = raceOppText();
  }
  function startRaceMatch(seed) {
    endRaceRun();
    Object.assign(DU, { seed, results: [], rematch: false, note: '', resolvedKey: '', round: 0, sealed: null, revealed: false, oppCommit: null, last: null, builder: [], squad: [] });
    stopTimer();
    WF.newRun(seed, 1, { race: true }); S = WF.s;
    DU.phase = 'race';
    ui.screen = 'game'; ui.sheet = ''; ui.abandonArm = false; resetForge(); ui.msgs = []; ui.savedEnd = false; ui.target = null; ui.battleDone = false;
    Stage.scene.demo = false; Stage.scene.playing = false;
    toast('The race is on. Beat the act 1 boss, then forge your final squad.');
    render();
  }
  // Ends a race run on this page (the solo save is never touched). True when there was one.
  function endRaceRun() {
    Ink.stop();
    if (!(S && S.race)) return false;
    S = null; ui.sheet = ''; ui.abandonArm = false; ui.target = null; ui.battleDone = false; resetForge();
    if (ui.screen === 'game') ui.screen = 'duel';
    Stage.scene.playing = false;
    return true;
  }
  function raceLock() {
    if (!S || !S.final || DU.phase !== 'race' || !DU.room) return;
    const fin = WF.finalPayload();
    const salt = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    DU.sealed = { sq: fin, salt }; resetForge();
    pres({ commit: { m: DU.seed, r: 0, h: D.seal(fin, salt) }, prog: { r: S.row, h: S.hearts, f: 1 } });
    DU.phase = 'rlocked'; ui.screen = 'duel'; ui.sheet = '';
    Ink.start();
    render(); duelSync();
  }
  function resolveRace(oppFin) {
    const mine = DU.sealed ? DU.sealed.sq : null;
    const res = D.race(DU.iAmHost ? mine : oppFin, DU.iAmHost ? oppFin : mine, DU.iAmHost);
    res.oppWords = res.theirs.map(x => x.word);
    DU.results = [res.winner]; DU.last = res;
    Ink.stop(); S = null; ui.screen = 'duel';
    if (res.B) { DU.phase = 'battle'; Stage.setAct(0); Stage.setMode('full'); Stage.play(res.B); }
    else DU.phase = 'end';
  }

  // ---------- ink drops: a tapping game for the wait (no effect on the duel) ----------
  const Ink = (function () {
    const UP = {
      drip: { n: 'Quicker drips', d: 'Drops fall more often.', base: 8, grow: 1.6, max: 12 },
      big: { n: 'Fatter drops', d: '+1 ink a drop.', base: 15, grow: 1.75, max: 15 },
      sponge: { n: 'Sponge', d: 'Soaks up 1 ink a second.', base: 30, grow: 1.85, max: 15 },
      gold: { n: 'Gold leaf', d: 'More gold drops, worth 5.', base: 45, grow: 2, max: 8 },
    };
    const KEYS = Object.keys(UP);
    let st = load(), drops = [], nid = 1, timer = 0, lastT = 0, acc = 0, soak = 0, active = false, sig = '';
    function load() {
      const d = { ink: 0, cap: 50, jars: 0, up: { drip: 0, big: 0, sponge: 0, gold: 0 } };
      const o = store.get('inkdrops', null);
      if (o && typeof o === 'object') {
        if (Number.isFinite(o.ink) && o.ink >= 0) d.ink = Math.floor(o.ink);
        if (Number.isFinite(o.cap) && o.cap >= 50) d.cap = Math.floor(o.cap);
        if (Number.isInteger(o.jars) && o.jars >= 0) d.jars = o.jars;
        if (o.up && typeof o.up === 'object') for (const k of KEYS) if (Number.isInteger(o.up[k])) d.up[k] = Math.max(0, Math.min(UP[k].max, o.up[k]));
      }
      return d;
    }
    const save = () => store.set('inkdrops', st);
    const cost = k => Math.round(UP[k].base * Math.pow(UP[k].grow, st.up[k]));
    const every = () => Math.max(0.25, 1.2 * Math.pow(0.85, st.up.drip));
    const val = gold => (1 + st.up.big) * (gold ? 5 : 1);
    const el = id => (typeof document !== 'undefined' && document.getElementById ? document.getElementById(id) : null);
    function gain(n) {
      st.ink += n;
      let filled = false;
      while (st.ink >= st.cap) { st.jars++; st.cap = Math.round(st.cap * 1.5 / 5) * 5; filled = true; }
      if (filled) { toast('A jar is full! It goes on the shelf.'); buzz(15); save(); }
    }
    function dropHTML(dp) { return `<button class="inkdrop${dp.gold ? ' gold' : ''}" data-id="${dp.id}" style="left:${dp.x}%;top:${dp.y}%" aria-label="${dp.gold ? 'Gold drop' : 'Ink drop'}"></button>`; }
    function upsHTML() {
      return KEYS.map(k => { const u = UP[k], lv = st.up[k], mx = lv >= u.max, c = cost(k);
        return `<button class="inkup" data-up="${k}"${mx || st.ink < c ? ' disabled' : ''}><b>${u.n}</b>${lv ? ' ' + lv : ''}<span class="small muted">${u.d}</span><span class="small">${mx ? 'Maxed' : c + ' ink'}</span></button>`; }).join('');
    }
    function stats() {
      const n = el('inkN'); if (n) n.textContent = st.ink;
      const f = el('jarFill'); if (f) f.style.height = Math.min(100, Math.round(st.ink / st.cap * 100)) + '%';
      const c = el('jarCap'); if (c) c.textContent = st.cap;
      const sh = el('inkShelf'); if (sh) sh.textContent = st.jars ? plural(st.jars, 'jar') + ' on the shelf' : 'Fill the jar to put it on the shelf';
      const s2 = KEYS.map(k => st.up[k] + ':' + (st.ink >= cost(k) ? 1 : 0)).join(',');
      if (s2 !== sig) { sig = s2; const u = el('inkUps'); if (u) u.innerHTML = upsHTML(); }
    }
    function html() {
      sig = '';
      return `<div class="inkgame">
        <div class="row"><h3>Ink drops</h3><span class="sp"></span><span class="small muted">Tap the drops. Just for fun, it doesn’t touch the duel.</span></div>
        <div class="inkwrap">
          <div class="inkpond" id="inkPond" aria-label="Catch the ink drops">${drops.map(dropHTML).join('')}</div>
          <div class="inkside">
            <div class="jar" aria-hidden="true"><div class="jarfill" id="jarFill" style="height:${Math.min(100, Math.round(st.ink / st.cap * 100))}%"></div></div>
            <div class="small"><b id="inkN">${st.ink}</b> / <span id="jarCap">${st.cap}</span> ink</div>
            <div class="small muted" id="inkShelf">${st.jars ? plural(st.jars, 'jar') + ' on the shelf' : 'Fill the jar to put it on the shelf'}</div>
          </div>
        </div>
        <div class="inkups" id="inkUps">${upsHTML()}</div>
      </div>`;
    }
    function spawn() {
      const dp = { id: nid++, x: 6 + Math.round(Math.random() * 86), y: 12 + Math.round(Math.random() * 74), gold: Math.random() < 0.04 + 0.03 * st.up.gold, age: 0 };
      drops.push(dp);
      const pond = el('inkPond'); if (pond && pond.insertAdjacentHTML) pond.insertAdjacentHTML('beforeend', dropHTML(dp));
    }
    function removeEl(id) { const pond = el('inkPond'); const e = pond && pond.querySelector ? pond.querySelector('[data-id="' + id + '"]') : null; if (e) e.remove(); }
    function tick(dt) {
      acc += dt;
      while (acc >= every()) { acc -= every(); if (drops.length < 8) spawn(); }
      for (const dp of drops.slice()) { dp.age += dt; if (dp.age > 4) { drops.splice(drops.indexOf(dp), 1); removeEl(dp.id); } }
      if (st.up.sponge) { soak += st.up.sponge * dt; if (soak >= 1) { const n = Math.floor(soak); soak -= n; gain(n); } }
      stats();
    }
    function tap(id) {
      const i = drops.findIndex(dp => dp.id === id); if (i < 0) return 0;
      const dp = drops.splice(i, 1)[0]; const v = val(dp.gold);
      gain(v);
      const pond = el('inkPond');
      if (pond && pond.querySelector) {
        const e = pond.querySelector('[data-id="' + id + '"]'); if (e) e.remove();
        if (pond.insertAdjacentHTML) { const pid = 'ip' + id; pond.insertAdjacentHTML('beforeend', `<span class="inkpop" id="${pid}" style="left:${dp.x}%;top:${dp.y}%">+${v}</span>`); if (typeof setTimeout !== 'undefined') setTimeout(() => { const p = el(pid); if (p) p.remove(); }, 750); }
      }
      stats();
      return v;
    }
    function buy(k) {
      if (!UP[k] || st.up[k] >= UP[k].max || st.ink < cost(k)) return false;
      st.ink -= cost(k); st.up[k]++; save(); sig = ''; stats(); buzz(10); return true;
    }
    function start() {
      if (active) return; active = true; acc = every() * 0.7; lastT = Date.now();
      if (typeof setInterval !== 'undefined') timer = setInterval(() => { const t = Date.now(); const dt = Math.min(0.5, (t - lastT) / 1000); lastT = t; if (ui.screen === 'duel' && DU.phase === 'rlocked') tick(dt); }, 100);
    }
    function stop() {
      if (!active) return; active = false;
      if (timer && typeof clearInterval !== 'undefined') clearInterval(timer); timer = 0;
      drops = []; save();
    }
    function draw() { const pond = el('inkPond'); if (pond) pond.innerHTML = drops.map(dropHTML).join(''); stats(); }
    return { html, draw, tap, buy, start, stop, tick, state: () => st, drops: () => drops, cost, reset() { st = load(); } };
  })();
  app.addEventListener('pointerdown', e => {
    const d = e.target && e.target.closest && e.target.closest('.inkdrop');
    if (d) { if (e.preventDefault) e.preventDefault(); Ink.tap(+d.dataset.id); }
  });
  app.addEventListener('click', e => {
    const t = e.target && e.target.closest ? e.target : null; if (!t) return;
    const d = t.closest('.inkdrop'); if (d) { Ink.tap(+d.dataset.id); return; }
    const u = t.closest('.inkup'); if (u && !u.disabled) { if (Ink.buy(u.dataset.up)) toast('Upgraded.'); }
  });

  // forge helpers
  const usedIds = () => { const u = new Set(DU.builder); for (const e of DU.squad) for (const i of e.ids) u.add(i); return u; };
  const builderWord = () => WF.spellParts(DU.builder.map(i => ({ ch: DU.rack[i].ch })));
  function duelBuilderCheck() {
    if (!DU.builder.length) return null;
    const word = builderWord();
    if (DU.builder.length < 2) return { ok: false, word, why: 'Too short.' };
    if (DU.squad.length >= D.rules(DU.round).slots) return { ok: false, word, why: 'Your squad is full.' };
    if (!WF.isWord(word)) return { ok: false, word, why: 'Not in the word list.' };
    return { ok: true, word, f: WF.rawFighter(DU.builder.map(i => ({ tile: DU.rack[i], ch: DU.rack[i].ch }))) };
  }
  function duelType(c) {
    if (c === 'u' && DU.quPending) { DU.quPending = false; return; }
    const used = usedIds();
    const cands = DU.rack.filter(t => !used.has(t.id) && t.ch === c).sort((a, b) => WF.tileVal(b) - WF.tileVal(a));
    if (!cands.length) { toast('No ' + L(c) + ' left in your rack.'); return; }
    DU.builder.push(cands[0].id); DU.quPending = c === 'q';
  }
  function duelAddWord() {
    const c = duelBuilderCheck(); if (!c) return;
    if (!c.ok) { toast(c.why); return; }
    DU.squad.push({ word: c.word, ids: DU.builder.slice() }); DU.builder = []; DU.quPending = false; buzz(12);
  }
  function duelAct(a, d) {
    const i = d.i != null ? +d.i : -1;
    if (a === 'd_back') { if (DU.phase === 'lobby') return closeDuel(); }
    else if (a === 'd_create') { DU.code = ''; return enterDuel(newCode(), true); }
    else if (a === 'd_mode') { DU.mode = d.m === 'race' ? 'race' : 'quick'; store.set('duelmode', DU.mode); }
    else if (a === 'd_join') { const c = String(DU.codeIn || '').trim().toLowerCase(); return enterDuel(c); }
    else if (a === 'd_joinopen') { return enterDuel(String(d.code || '')); }
    else if (a === 'd_leave') { leaveDuelRoom(); ui.screen = 'duel'; ui.sheet = ''; ui.abandonArm = false; DU.status = ''; DU.phase = 'lobby'; Stage.scene.playing = false; render(); lobbyPres(null, true); return; }
    else if (a === 'd_copy') { try { navigator.clipboard.writeText(DU.code).then(() => toast('Code copied.'), () => toast('Copy did not work. The code is ' + DU.code.toUpperCase() + '.')); } catch (e) { toast('The code is ' + DU.code.toUpperCase() + '.'); } return; }
    else if (DU.phase === 'draft' && a === 'd_pick') duelPick(i);
    else if (DU.phase === 'forge') {
      if (a === 'd_tile') { const id = +d.id; if (!usedIds().has(id) && DU.rack[id]) { DU.builder.push(id); DU.quPending = DU.rack[id].ch === 'q'; } }
      else if (a === 'd_bld') { if (i >= 0) DU.builder.splice(i, 1); DU.quPending = false; }
      else if (a === 'd_del') { if (DU.builder.length) DU.builder.pop(); DU.quPending = false; }
      else if (a === 'd_clear') { DU.builder = []; DU.quPending = false; }
      else if (a === 'd_add') duelAddWord();
      else if (a === 'd_rm' && DU.squad[i]) DU.squad.splice(i, 1);
      else if (a === 'd_up' && i > 0) { const t = DU.squad[i]; DU.squad[i] = DU.squad[i - 1]; DU.squad[i - 1] = t; }
      else if (a === 'd_down' && i >= 0 && i < DU.squad.length - 1) { const t = DU.squad[i]; DU.squad[i] = DU.squad[i + 1]; DU.squad[i + 1] = t; }
      else if (a === 'd_lock') return duelLock();
    }
    else if (a === 'd_skip' && DU.phase === 'battle') { Stage.skip(); return; }
    else if (a === 'd_next') return duelNext();
    else if (a === 'd_rematch' && DU.phase === 'end' && !DU.rematch) { DU.rematch = true; pres({ rematch: DU.seed }); render(); duelSync(); return; }
    else if (a === 'speed') { Stage.scene.speed = +d.n || 1; store.set('speed', Stage.scene.speed); }
    render();
  }
  function openListHTML() {
    if (SOLO()) return '<span class="small muted">Start a duel and send the code to your friend, or type the code they sent you.</span>';
    if (!roomApi) return '<span class="small muted">Open duels show here when you are on claude.ai.</span>';
    const list = openDuels();
    if (!list.length) return '<span class="small muted">No open duels right now. Start one and share the code.</span>';
    return list.map(o => `<div class="row"><span><b>${esc(o.nick)}</b> <span class="small muted">is waiting · ${o.race ? 'race · ' : ''}${esc(o.code.toUpperCase())}</span></span><span class="sp"></span><button class="btn" data-act="d_joinopen" data-code="${esc(o.code)}">Join</button></div>`).join('');
  }
  function scoreLine() {
    if (DU.mode === 'race') return `<span class="chip">Race final</span><span class="chip">You vs <b>${esc(DU.oppNick)}</b></span>`;
    const sc = D.score(DU.results);
    return `<span class="chip">Round <b>${Math.min(DU.round, D.ROUNDS)}</b> of ${D.ROUNDS}</span><span class="chip">You <b>${sc.me}</b> · <b>${sc.opp}</b> ${esc(DU.oppNick)}</span>`;
  }
  function renderDuel() {
    const P = DU.phase;
    const conn = `<p class="small bad" id="dConn"${DU.conn ? ' hidden' : ''}>Reconnecting…</p>`;
    if (P === 'lobby') {
      bench.innerHTML = `
        <h2>Duel a friend</h2>
        <div class="seg" role="group" aria-label="Kind of duel"><button data-act="d_mode" data-m="quick" class="${DU.mode === 'quick' ? 'on' : ''}" aria-pressed="${DU.mode === 'quick'}">Quick duel</button><button data-act="d_mode" data-m="race" class="${DU.mode === 'race' ? 'on' : ''}" aria-pressed="${DU.mode === 'race'}">Race to the boss</button></div>
        <p class="small">${DU.mode === 'race' ? 'You both play act 1 from the same seed and build your own bags. After the boss you each draw from your bag, draft 3 shared offers, and forge a final squad. The squads fight once. Relics count, the Muse is off.' : 'You both get the same letters each round, then draft 3 more from the same offers. Spell your words, lock them in, and your squads fight. Win 3 rounds to take the duel.'}</p>
        <p class="small muted">The person who starts the duel picks the kind. Joining takes theirs.</p>
        <div class="row"><label class="small muted" for="duelNick">Your name</label><input type="text" id="duelNick" maxlength="16" autocomplete="off" value="${esc(DU.nick)}" placeholder="Name"></div>
        <div class="row"><input type="text" id="duelCode" maxlength="5" autocomplete="off" autocapitalize="characters" value="${esc(DU.codeIn)}" placeholder="Code" aria-label="Duel code"><button class="btn" data-act="d_join">Join by code</button></div>
        <p class="small bad" id="dStatus"${DU.status ? '' : ' hidden'}>${esc(DU.status)}</p>
        ${SOLO() ? '' : '<h3>Open duels</h3>'}<div id="dOpen">${openListHTML()}</div>
        <p class="small muted">${SOLO() ? 'Duels link your two browsers directly. Some school or office networks block that.' : 'Only people this page is shared with can join, signed in to claude.ai.'}</p>`;
      dock.innerHTML = `<button class="btn" data-act="d_back">Back</button><button class="btn primary big grow" data-act="d_create">${DU.mode === 'race' ? 'Start a race' : 'Start a duel'}</button>`;
      return;
    }
    if (P === 'wait' || P === 'full') {
      bench.innerHTML = P === 'full'
        ? `<h2>That duel is full</h2><p class="small">Two people are already playing with code ${esc(DU.code.toUpperCase())}. Start your own duel instead.</p>`
        : `<h2>Waiting for a rival</h2><p class="small muted">${DU.mode === 'race' ? 'Race to the boss' : 'Quick duel, best of five'}</p>${DU.note ? `<p class="small">${esc(DU.note)}</p>` : ''}
          <div class="duelcode" aria-label="Duel code">${esc(DU.code.toUpperCase())}</div>
          <p class="small">Send this code to a friend. They open this page, tap <b>Duel a friend</b>, and join with it.${SOLO() ? ' Keep this page open while you wait.' : ' Your duel also shows under Open duels for everyone who has the page open.'}</p>${conn}`;
      dock.innerHTML = `<button class="btn" data-act="d_leave">Leave</button>${P === 'wait' ? '<button class="btn grow" data-act="d_copy">Copy code</button>' : ''}`;
      return;
    }
    if (P === 'rlocked') {
      bench.innerHTML = `<div class="row">${scoreLine()}</div>
        <p class="small"><b>Locked in.</b> Your squad stays sealed until your rival locks theirs.</p>
        <p class="small"><span class="muted">Your rival:</span> <span id="raceOpp">${esc(raceOppText())}</span></p>${conn}
        ${Ink.html()}`;
      dock.innerHTML = `<button class="btn" data-act="d_leave">Leave</button>`;
      return;
    }
    const rules = D.rules(DU.round);
    if (P === 'draft') {
      const offs = D.offers(DU.seed, DU.round, DU.picks.length).map((o, i) => {
        const t = { id: -1, ch: o.ch, gild: 0 };
        const tr = WF.TRAIT_OF[t.ch];
        const nm = tr ? WF.TRAITS[tr].n : 'aeiou'.includes(t.ch) ? 'Vowel' : 'Plain letter';
        const ds = tr ? WF.TRAITS[tr].d : 'Value ' + WF.tileVal(t) + '. Good glue for long words.';
        return `<button class="offer" data-act="d_pick" data-i="${i}" aria-label="Draft ${esc(tileLabel(t))}">${tileHTML(t, { big: true, span: true })}<span class="nm">${esc(nm)}</span><span class="ds">${esc(ds)}</span></button>`;
      }).join('');
      const left = Math.max(0, Math.ceil((DU.deadline - Date.now()) / 1000));
      const pl = D.PICKS - DU.picks.length;
      bench.innerHTML = `
        <div class="row">${scoreLine()}<span class="sp"></span><span id="dTimer" class="chip${left <= 10 ? ' warn' : ''}" aria-label="Seconds left">${left}s</span></div>
        <p class="small muted">Same letters and the same offers for both of you. Nobody sees what the other drafts.</p>${conn}
        <div class="row"><h2>Draft a tile</h2><span class="sp"></span><span class="muted small">${plural(pl, 'pick')} left</span></div>
        <div class="offers">${offs}</div>
        <h3>Your rack</h3>
        <div class="tiles">${DU.rack.map(t => tileHTML(t, { span: true })).join('')}</div>`;
      dock.innerHTML = `<button class="btn" data-act="d_leave">Leave</button>`;
      return;
    }
    if (P === 'forge' || P === 'locked') {
      const used = usedIds();
      const myDefs = D.defs(DU.rack, DU.squad.map(e => [e.word, e.ids]), DU.round);
      const chk = P === 'forge' ? duelBuilderCheck() : null;
      let prev = '<span class="muted">Tap tiles or type a word.</span>';
      if (chk) prev = chk.ok ? `<span class="w">${esc(chk.word.toUpperCase())}</span> <span class="good">HP ${Math.round(chk.f.hp * 1.6)} · ATK ${Math.round(chk.f.atk)}</span> <span class="trs" style="display:inline-flex">${chk.f.mystic ? '<span class="tr role">Mystic</span>' : ''}${chk.f.rank ? `<span class="tr rank">${chk.f.rank}</span>` : ''}${traitChips(chk.f.tr)}</span>` : `<span class="w">${esc(chk.word.toUpperCase())}</span> <span class="bad">${esc(chk.why)}</span>`;
      const bld = DU.builder.length ? DU.builder.map((id, i) => tileHTML(DU.rack[id], { act: 'd_bld', i })).join('') : '<span class="hintx">Your word appears here</span>';
      const rack = DU.rack.map(t => tileHTML(t, { act: 'd_tile', used: used.has(t.id), disabled: P !== 'forge' })).join('');
      const cards = myDefs.map((dd, i) => `<div class="card"><div class="top"><span class="word">${esc(dd.name)}</span><span class="pos">${i === 0 ? 'Front' : i === myDefs.length - 1 ? 'Back' : '#' + (i + 1)}</span></div>
        <div class="st">HP <b>${dd.hp}</b>${dd.shield ? ' +' + dd.shield : ''} · ATK <b>${dd.atk}</b></div>
        <div class="trs">${dd.ranged ? '<span class="tr role">Ranged</span>' : ''}${dd.rank ? `<span class="tr rank">${dd.rank}</span>` : ''}${traitChips(dd.tr)}${dd.notes.map(n => `<span class="tr rel">${esc(n)}</span>`).join('')}</div>
        ${P === 'forge' ? `<div class="acts"><button data-act="d_up" data-i="${i}" aria-label="Move ${esc(dd.name)} forward"${i === 0 ? ' disabled' : ''}>◀</button><button data-act="d_down" data-i="${i}" aria-label="Move ${esc(dd.name)} back"${i === myDefs.length - 1 ? ' disabled' : ''}>▶</button><button data-act="d_rm" data-i="${i}" aria-label="Return ${esc(dd.name)} to the rack">✕</button></div>` : ''}</div>`);
      for (let i = myDefs.length; i < rules.slots; i++) cards.push('<div class="card empty">Empty slot</div>');
      const left = Math.max(0, Math.ceil((DU.deadline - Date.now()) / 1000));
      bench.innerHTML = `
        <div class="row">${scoreLine()}<span class="sp"></span>${P === 'forge' ? `<span id="dTimer" class="chip${left <= 10 ? ' warn' : ''}" aria-label="Seconds left">${left}s</span>` : ''}</div>
        ${P === 'locked' ? `<p class="small"><b>Locked in.</b> Waiting for ${esc(DU.oppNick)} to lock their squad…</p>` : `<p class="small muted">Same shared letters for both of you, plus your own draft picks. Up to ${rules.slots} words. Nobody sees the other's words until both lock in.</p>`}
        ${conn}
        ${P === 'forge' ? `<div class="builder" id="builder">${bld}</div><div class="preview">${prev}</div>` : ''}
        <div class="tiles">${rack}</div>
        ${P === 'forge' ? `<div class="row"><button class="btn" data-act="d_del"${DU.builder.length ? '' : ' disabled'} aria-label="Remove last letter">⌫</button><button class="btn" data-act="d_clear"${DU.builder.length ? '' : ' disabled'}>Clear</button><span class="sp"></span><button class="btn${chk && chk.ok ? ' primary' : ''}" data-act="d_add"${chk && chk.ok ? '' : ' disabled'}>Add ${chk && chk.ok ? esc(chk.word.toUpperCase()) : 'word'}<kbd>Enter</kbd></button></div>` : ''}
        <h3>Your squad, front to back</h3>
        <div class="squad">${cards.join('')}</div>`;
      dock.innerHTML = P === 'forge'
        ? `<button class="btn" data-act="d_leave">Leave</button><button class="btn big grow${DU.squad.length ? ' primary' : ''}" data-act="d_lock">Lock in${DU.squad.length ? '' : ' (empty squad)'}<kbd>Ctrl+Enter</kbd></button>`
        : `<button class="btn" data-act="d_leave">Leave</button>`;
      return;
    }
    const sp = [1, 2, 4].map(n => `<button data-act="speed" data-n="${n}" class="${Stage.scene.speed === n ? 'on' : ''}" aria-pressed="${Stage.scene.speed === n}">${n}×</button>`).join('');
    const res = DU.last || { winner: 'draw', mine: [], oppWords: [] };
    const vs = `<p class="small">${esc((res.mine || []).map(x => x.name).join(', ') || 'No words')} <span class="muted">against</span> ${esc((res.oppWords || []).map(w => w.toUpperCase()).join(', ') || 'no words')}</p>`;
    if (P === 'battle') {
      bench.innerHTML = `<div class="row">${scoreLine()}<span class="sp"></span><div class="seg" role="group" aria-label="Speed">${sp}</div></div>${vs}${conn}`;
      dock.innerHTML = `<button class="btn big grow" data-act="d_skip">Skip to the end<kbd>Enter</kbd></button>`;
      return;
    }
    const sc = D.score(DU.results);
    if (P === 'result') {
      const head = res.winner === 'me' ? 'You win the round!' : res.winner === 'opp' ? esc(DU.oppNick) + ' wins the round.' : 'Nobody fought. A draw.';
      bench.innerHTML = `<div class="row">${scoreLine()}</div><div class="result ${res.winner === 'me' ? 'win' : res.winner === 'opp' ? 'lose' : ''}">${head}</div>${vs}${conn}`;
      dock.innerHTML = `<button class="btn" data-act="d_leave">Leave</button><button class="btn primary big grow" data-act="d_next">${sc.over ? 'Final score' : 'Next round'}<kbd>Enter</kbd></button>`;
      return;
    }
    // end
    if (DU.mode === 'race') {
      const w = res.winner;
      const rh = w === 'me' ? 'You win the race!' : w === 'opp' ? esc(DU.oppNick) + ' wins the race.' : 'Neither squad could fight. A draw.';
      const ow = (() => { const ps = duelPlayers(); const o = ps.find(p => p.peer === DU.oppPeer); return !!(o && o.presence.rematch === DU.seed); })();
      bench.innerHTML = `<div class="result ${w === 'me' ? 'win' : w === 'opp' ? 'lose' : ''}">${rh}</div>${vs}
        <p class="small muted">${DU.rematch ? (ow ? 'Starting…' : 'Waiting for ' + esc(DU.oppNick) + ' to accept the rematch.') : ow ? esc(DU.oppNick) + ' wants a rematch.' : 'A rematch is a new race on a new seed.'}</p>${conn}`;
      dock.innerHTML = `<button class="btn" data-act="d_leave">Leave</button><button class="btn primary big grow" data-act="d_rematch"${DU.rematch ? ' disabled' : ''}>${ow && !DU.rematch ? 'Accept rematch' : 'Rematch'}</button>`;
      return;
    }
    const oppWants = (() => { const ps = duelPlayers(); const o = ps.find(p => p.peer === DU.oppPeer); return !!(o && o.presence.rematch === DU.seed); })();
    const head = sc.winner === 'me' ? 'You win the duel!' : sc.winner === 'opp' ? esc(DU.oppNick) + ' wins the duel.' : 'The duel is a draw.';
    bench.innerHTML = `<div class="result ${sc.winner === 'me' ? 'win' : sc.winner === 'opp' ? 'lose' : ''}">${head}</div>
      <p>You <b>${sc.me}</b> · <b>${sc.opp}</b> ${esc(DU.oppNick)}</p>
      <p class="small muted">${DU.rematch ? (oppWants ? 'Starting…' : 'Waiting for ' + esc(DU.oppNick) + ' to accept the rematch.') : oppWants ? esc(DU.oppNick) + ' wants a rematch.' : ''}</p>${conn}`;
    dock.innerHTML = `<button class="btn" data-act="d_leave">Leave</button><button class="btn primary big grow" data-act="d_rematch"${DU.rematch ? ' disabled' : ''}>${oppWants && !DU.rematch ? 'Accept rematch' : 'Rematch'}</button>`;
  }
  function syncDuelScene() {
    const P = DU.phase;
    const show = ['draft', 'forge', 'locked', 'battle', 'result'].includes(P);
    stageBox.hidden = !show;
    if (!show) return;
    if (P === 'battle' || P === 'result') { if (P === 'battle' || Stage.scene.units.length) Stage.setMode('full'); return; }
    if (DU.mode === 'race') return;
    Stage.setAct(duelAct0(DU.round)); Stage.setMode('compact');
    const defs = D.defs(DU.rack, DU.squad.map(e => [e.word, e.ids]), DU.round);
    let ghost = null;
    const c = P === 'forge' ? duelBuilderCheck() : null;
    if (c && c.ok) ghost = WF.mkDef({ name: c.word.toUpperCase(), word: c.word, hp: c.f.hp * 1.6, atk: c.f.atk, tr: c.f.tr, shield: c.f.shield, ranged: c.f.mystic, mystic: c.f.mystic, rank: c.f.rank });
    Stage.showStatic(defs, [], Math.max(0, D.rules(DU.round).slots - defs.length - (ghost ? 1 : 0)), ghost, duelAct0(DU.round));
  }
  function duelKey(e, k, onBtn) {
    const P = DU.phase;
    if (P === 'draft') { if (/^[1-3]$/.test(k)) { duelAct('d_pick', { i: +k - 1 }); e.preventDefault(); } return; }
    if (P === 'forge') {
      if (k === 'Enter' && (e.ctrlKey || e.metaKey)) { duelAct('d_lock', {}); e.preventDefault(); return; }
      if (e.ctrlKey || e.metaKey) return;
      if (k === 'Enter') { if (onBtn) return; duelAct('d_add', {}); e.preventDefault(); return; }
      if (k === 'Backspace') { duelAct('d_del', {}); e.preventDefault(); return; }
      if (k === 'Escape') { duelAct('d_clear', {}); e.preventDefault(); return; }
      if (/^[a-zA-Z]$/.test(k)) { duelType(k.toLowerCase()); render(); e.preventDefault(); }
      return;
    }
    if (k === ' ' && P === 'battle') { duelAct('speed', { n: Stage.scene.speed === 1 ? 2 : Stage.scene.speed === 2 ? 4 : 1 }); e.preventDefault(); return; }
    if (k === 'Enter' && !onBtn) { if (P === 'battle') { duelAct('d_skip', {}); e.preventDefault(); } else if (P === 'result') { duelAct('d_next', {}); e.preventDefault(); } }
  }
  app.addEventListener('input', e => {
    const t = e.target || {};
    if (t.id === 'duelNick') { DU.nick = cleanNick(t.value); store.set('nick', DU.nick); }
    else if (t.id === 'duelCode') DU.codeIn = String(t.value || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
  });

  // ---------- title demo ----------
  const DEMO = [['forge', 'ember', 'reign', 'audio'], ['quake', 'whisk', 'kudos', 'oboe'], ['zephyr', 'heal', 'idea', 'clamp'], ['jewel', 'thorn', 'aria', 'vex'], ['shield', 'drake', 'eerie', 'mystic']];
  let demoN = Math.floor(Math.random() * DEMO.length);
  function demoDef(word) {
    const parts = []; for (let i = 0; i < word.length; i++) { const ch = word[i]; if (ch === 'q' && word[i + 1] === 'u') i++; parts.push({ tile: { ch, gild: 0 }, ch }); }
    const f = WF.rawFighter(parts);
    return WF.mkDef({ name: f.word.toUpperCase(), word: f.word, hp: f.hp * 1.6, atk: f.atk, tr: f.tr, ranged: f.mystic, mystic: f.mystic, rank: f.rank });
  }
  function startDemo() {
    const n = demoN++;
    const a = n % 3;
    const words = DEMO[n % DEMO.length];
    const P = WF.ACTS[a].pool;
    const pool = [].concat.apply([], Array.isArray(P[0]) ? P : [P]);
    const E = [0, 1, 2, 3].map(i => { const key = pool[(n * 2 + i * 3) % pool.length]; const f = WF.FOES[key]; return WF.mkDef({ name: f.name, kind: key, hp: f.hp * 2.4, atk: f.atk * 1.3, iv: f.iv, tr: f.tr, ranged: f.ranged, taunt: f.taunt, desc: f.desc }); });
    E.sort((x, y) => (x.ranged ? 1 : 0) - (y.ranged ? 1 : 0));
    Stage.setAct(a); Stage.setMode('full');
    Stage.play(WF.simulate(words.map(demoDef), E), true);
  }
  Stage.setDemo(() => { if (ui.screen === 'title') startDemo(); });

  render();
  if (document.fonts && document.fonts.ready && document.fonts.ready.then) document.fonts.ready.then(() => render());
  window.__wf = { act, ui, render, typeLetter, Stage, DU, Ink, get S() { return S; } };
})();
