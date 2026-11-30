// Lexigram Legions battle stage: act backdrops, hand-drawn foes, paper-knight words, battle playback and effects.
const Stage = (function () {
  'use strict';
  let cv, ctx, banner, onDone = null;
  const DPR = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const LY = { W: 820, H: 360, portrait: false, compact: false };
  const DISP = '"Fraunces", Georgia, serif', BODY = '"IBM Plex Sans", system-ui, sans-serif';
  const CAT = { swift: 'sup', mend: 'sup', leech: 'sup', legacy: 'sup', guard: 'def', bulwark: 'def', ward: 'def', thorns: 'def', grit: 'def', cleave: 'off', pierce: 'off', fury: 'off', keen: 'off', venom: 'off', volatile: 'off', zap: 'off', jinx: 'off', quake: 'off' };
  const scene = { units: [], fx: [], texts: [], parts: [], decals: [], amb: [], shake: 0, hold: 0, q: [], qi: 0, tc: 0, speed: 1, done: false, endT: 0, playing: false, demo: false, ghost: null, empty: 0, flood: false, T: 0, act: 0, mode: 'full', winner: null, flash: 0 };

  // ---------- layout ----------
  function resize() {
    const w = (cv.parentElement && cv.parentElement.clientWidth) || 820;
    const portrait = w < 560;
    const compact = portrait && scene.mode === 'compact';
    LY.portrait = portrait; LY.compact = compact;
    LY.W = portrait ? 400 : 820; LY.H = portrait ? (compact ? 300 : 470) : 360;
    if (cv.width !== LY.W * DPR || cv.height !== LY.H * DPR) { cv.width = LY.W * DPR; cv.height = LY.H * DPR; }
  }
  function sideCount(side) { let n = 0; for (const u of scene.units) if (u.side === side && u.alive) n++; if (side === 'p') n += scene.empty + (scene.ghost ? 1 : 0); return Math.max(1, n); }
  function slotPos(side, i, n) {
    if (!LY.portrait) {
      const front = side === 'p' ? LY.W / 2 - 60 : LY.W / 2 + 60;
      const avail = LY.W / 2 - 60 - 50;
      const sp = n > 1 ? Math.min(104, avail / (n - 1)) : 104;
      return { x: side === 'p' ? front - i * sp : front + i * sp, y: LY.H * 0.6, k: Math.min(1.2, sp / 84) };
    }
    const sp = n > 1 ? Math.min(80, (LY.W - 92) / (n - 1)) : 80;
    const y = LY.compact ? (side === 'e' ? 92 : 222) : (side === 'e' ? 150 : 352);
    return { x: LY.W / 2 - (n - 1) * sp / 2 + i * sp, y, k: Math.min(1, sp / 80) * (LY.compact ? 0.86 : 1) };
  }
  function toward(side) { if (!LY.portrait) return side === 'p' ? { x: 1, y: 0 } : { x: -1, y: 0 }; return side === 'p' ? { x: 0, y: -1 } : { x: 0, y: 1 }; }
  function relayout() {
    for (const side of ['p', 'e']) {
      const al = scene.units.filter(u => u.side === side && u.alive).sort((a, b) => a.pos - b.pos);
      al.forEach((u, i) => { u.slot = i; });
    }
  }

  // ---------- scene units ----------
  function mkUnit(def, side, pos, uid) {
    return { uid, side, def, pos, slot: 0, hp: def.hp, maxHp: def.hp, atk: def.atk, shield: def.shield, ward: def.ward, alive: true, x: NaN, y: NaN, k: 1, lunge: -1, flash: 0, poison: 0, stunUntil: 0, stunWhy: '', rage: false, fade: 1, redacted: false, revived: false, spawnT: -9, cast: -9, phase: (uid * 1.37) % 6.28 };
  }
  function placeNow() { relayout(); for (const u of scene.units) { const p = slotPos(u.side, u.slot, sideCount(u.side)); if (isNaN(u.x)) { u.x = p.x; u.y = p.y; u.k = p.k; } } }
  function showStatic(pdefs, edefs, empty, ghost, act) {
    scene.playing = false; scene.demo = false; scene.done = false; scene.flood = false; if (banner) banner.hidden = true;
    const old = {}; for (const u of scene.units) old[u.side + ':' + (u.def.word || u.def.kind) + ':' + u.pos] = u;
    scene.units = []; let uid = 0;
    pdefs.forEach((d, i) => { const u = mkUnit(d, 'p', i, uid++); const o = old['p:' + d.word + ':' + i]; if (o) { u.x = o.x; u.y = o.y; u.k = o.k; } scene.units.push(u); });
    edefs.forEach((d, i) => { const u = mkUnit(d, 'e', i, uid++); const o = old['e:' + d.kind + ':' + i]; if (o) { u.x = o.x; u.y = o.y; u.k = o.k; } scene.units.push(u); });
    scene.empty = empty; scene.ghost = ghost; scene.fx = []; scene.texts = [];
    if (act != null) scene.act = act;
    placeNow();
  }
  function play(B, demo) {
    scene.units = B.units.map(u => mkUnit(u.def, u.side, u.idx, u.uid));
    scene.q = B.events.map((e, n) => Object.assign({ n, at: e.k === 'atk' || e.k === 'quake' || e.k === 'flood' || e.k === 'cast' ? e.t : e.t + 0.15 }, e)).sort((a, b) => a.at - b.at || a.n - b.n);
    scene.qi = 0; scene.tc = -0.5; scene.fx = []; scene.texts = []; scene.parts = []; scene.decals = []; scene.done = false; scene.endT = 0; scene.hold = 0;
    scene.playing = true; scene.shownEnd = false; scene.demo = !!demo; scene.empty = 0; scene.ghost = null; scene.flood = false; if (banner) banner.hidden = true;
    placeNow();
  }
  function skip() {
    if (!scene.playing) return;
    while (scene.qi < scene.q.length) apply(scene.q[scene.qi++]);
    scene.tc = Math.max(scene.tc, scene.endT + 0.7); scene.fx = []; scene.texts = [];
    for (const u of scene.units) { u.lunge = -1; u.flash = 0; if (!u.alive) u.fade = 0; }
  }
  const unitBy = uid => scene.units.find(u => u.uid === uid);
  function floatText(u, text, color, big) {
    // stack texts that land on the same unit close together so they never overprint each other
    const near = Math.min(2, scene.texts.filter(s => s.uid === u.uid && scene.tc - s.t0 < 0.65).length);
    scene.texts.push({ uid: u.uid, x: u.x + (Math.random() * 8 - 4), y: u.y - 50 * u.k - near * 17, text, color, t0: scene.tc, big: !!big });
  }
  function sparks(x, y, col, n, spd) { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = (spd || 140) * (0.4 + Math.random()); scene.parts.push({ k: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, t0: scene.tc, life: 0.35 + Math.random() * 0.25, col }); } }
  function apply(e) {
    const u = e.u != null ? unitBy(e.u) : null;
    switch (e.k) {
      case 'atk': {
        if (!u) break; const tg = unitBy(e.tg);
        if (e.r && tg) scene.fx.push({ k: 'proj', from: u, to: tg, t0: scene.tc, dur: 0.18, col: u.side === 'p' ? '#ffd27a' : '#c48bff', crit: e.crit });
        else { u.lunge = scene.tc; if (tg) scene.fx.push({ k: u.def.kind === 'word' ? 'slash' : 'claw', x: tg.x, y: tg.y, t0: scene.tc + 0.09, dur: 0.22, dir: toward(u.side), crit: e.crit, s: tg.k }); }
        break;
      }
      case 'dmg': {
        if (!u) break; u.hp = e.hp; u.shield = e.sh; u.flash = scene.tc;
        const col = e.kind === 'poison' ? '#8be07a' : e.kind === 'flood' ? '#7fb2ff' : e.kind === 'redact' ? '#ff4d4d' : e.crit ? '#ffd23f' : '#ff8a7a';
        if (e.d > 0) floatText(u, (e.crit ? '' : '-') + e.d + (e.crit ? '!' : ''), col, e.crit || e.kind === 'blast' || e.kind === 'quake');
        if (e.ab > 0) floatText(u, '◇' + e.ab, '#a9d4ff');
        if (e.kind === 'hit' || e.kind === 'shot' || e.kind === 'cleave') { sparks(u.x, u.y - 6, u.side === 'p' ? '#fff1c9' : '#c9a6ff', e.crit ? 14 : 6); scene.fx.push({ k: 'impact', x: u.x + (Math.random() - 0.5) * 14 * u.k, y: u.y - 8 * u.k + (Math.random() - 0.5) * 12, t0: scene.tc, dur: e.crit ? 0.3 : 0.2, crit: e.crit, col: u.side === 'p' ? '#c9a6ff' : '#ffe2a0', s: u.k, rot: Math.random() }); }
        if (u.side === 'e' && u.def.kind !== 'word' && (e.kind === 'hit' || e.kind === 'shot') && scene.decals.length < 40) scene.decals.push({ x: u.x + (Math.random() - 0.5) * 50, y: u.y + 38 * u.k + Math.random() * 8, r: 4 + Math.random() * 7, t0: scene.tc, col: inkOf(u) });
        if (e.crit && !reduceMotion) { scene.shake = Math.max(scene.shake, 6); scene.hold = 0.06; }
        break;
      }
      case 'heal': if (u) { u.hp = e.hp; floatText(u, '+' + e.d, '#72d39a'); for (let i = 0; i < 5; i++) scene.parts.push({ k: 'mote', x: u.x + (Math.random() - 0.5) * 40, y: u.y + 10, vx: 0, vy: -50 - Math.random() * 30, t0: scene.tc, life: 0.7, col: '#9ff0bd' }); } break;
      case 'die': if (u) { u.alive = false; burst(u); relayout(); if (!reduceMotion) scene.shake = Math.max(scene.shake, u.def.boss ? 12 : 4); } break;
      case 'buff': if (u) { u.atk = e.atk; floatText(u, e.why === 'legacy' ? 'Legacy! ⚔' + e.atk : '⚔' + e.atk, '#ffb26b'); } break;
      case 'ward': if (u) { u.ward = e.w; floatText(u, 'Warded', '#a9d4ff'); scene.fx.push({ k: 'bubble', u, t0: scene.tc, dur: 0.35 }); } break;
      case 'poison': if (u) u.poison = e.p; break;
      case 'stun': if (u) { u.stunUntil = scene.tc + e.d; u.stunWhy = e.why || ''; floatText(u, e.why === 'hush' ? 'Shh' : e.why === 'web' ? 'Webbed' : 'Zapped', e.why === 'web' ? '#e9e4d8' : '#ffe066'); } break;
      case 'jinx': if (u) { u.atk = e.atk; floatText(u, 'Jinxed', '#d59cff'); } break;
      case 'blast': if (u) { scene.fx.push({ k: 'ring', x: u.x, y: u.y, t0: scene.tc, dur: 0.5, col: '#ff9a3c', w: 6 }); sparks(u.x, u.y, '#ffb35c', 22, 260); if (!reduceMotion) scene.shake = 9; } break;
      case 'quake': if (u) { scene.fx.push({ k: 'ring', x: u.x, y: u.y, t0: scene.tc, dur: 0.7, col: '#e8c27a', w: 8 }); if (!reduceMotion) scene.shake = 10; floatText(u, 'Quake!', '#e8c27a', true); } break;
      case 'rage': if (u) { u.rage = true; if (e.atk) u.atk = e.atk; if (e.hp) u.hp = e.hp; floatText(u, 'ENRAGED', '#ff4d4d', true); scene.fx.push({ k: 'ring', x: u.x, y: u.y, t0: scene.tc, dur: 0.5, col: '#ff4d4d', w: 5 }); } break;
      case 'flood': scene.flood = true; if (banner) { banner.textContent = 'The ink rises: everyone takes damage each second'; banner.hidden = false; } break;
      case 'spawn': {
        const src = e.s >= 0 ? unitBy(e.s) : null;
        const nu = mkUnit(e.def, e.side, e.pos, e.u); nu.spawnT = scene.tc;
        if (src) { nu.x = src.x; nu.y = src.y; nu.k = src.k; }
        scene.units.push(nu); relayout();
        floatText(nu, e.def.name, '#d9b8ff');
        break;
      }
      case 'revive': if (u) { u.hp = e.hp; u.revived = true; u.poison = 0; floatText(u, 'Rises again!', '#8dffb0', true); scene.fx.push({ k: 'ring', x: u.x, y: u.y, t0: scene.tc, dur: 0.6, col: '#5dff9a', w: 5 }); } break;
      case 'cast': {
        if (!u) break; u.cast = scene.tc;
        const tg = e.tg != null ? unitBy(e.tg) : null;
        if (e.a === 'hush') { scene.fx.push({ k: 'wave', x: u.x, y: u.y, t0: scene.tc, dur: 0.9, col: '#cbb8ff' }); floatText(u, 'SHHH!', '#e7dcff', true); }
        if (e.a === 'summon') scene.fx.push({ k: 'swirl', x: u.x, y: u.y, t0: scene.tc, dur: 0.7, col: '#8d6ad8' });
        if (e.a === 'web' && tg) scene.fx.push({ k: 'web', from: u, to: tg, t0: scene.tc, dur: 0.3 });
        if (e.a === 'redact' && tg) scene.fx.push({ k: 'beam', from: u, to: tg, t0: scene.tc, dur: 0.45 });
        break;
      }
      case 'redact': if (u) { u.redacted = true; u.atkKeep = u.atk; floatText(u, 'REDACTED', '#ff5c5c', true); if (!reduceMotion) scene.shake = Math.max(scene.shake, 7); } break;
      case 'end': scene.done = true; scene.endT = scene.tc; scene.winner = e.w; break;
    }
  }
  function inkOf(u) { const k = u.def.kind; return k === 'seal' ? '#7d1f1f' : k === 'leech' || k === 'bookworm' ? '#4a2246' : k === 'moth' || k === 'wraith' ? '#3a3560' : k === 'golem' || k === 'hound' ? '#5d5444' : k === 'mite' ? '#a1536a' : '#1d1830'; }
  function burst(u) {
    if (u.def.kind === 'word') {
      const word = (u.def.word || u.def.name || '').toUpperCase().replace(/[^A-Z]/g, '');
      word.split('').forEach((c, i) => scene.parts.push({ k: 'letter', c, x: u.x - 20 + i * 6, y: u.y - 10, vx: (Math.random() - 0.5) * 200, vy: -140 - Math.random() * 160, rot: (Math.random() - 0.5) * 9, t0: scene.tc, life: 1.3, col: '#efe1c1' }));
    } else {
      const col = inkOf(u);
      for (let i = 0; i < 16; i++) { const a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 200; scene.parts.push({ k: 'blob', x: u.x, y: u.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, r: 2 + Math.random() * 5, t0: scene.tc, life: 0.9, col }); }
      scene.decals.push({ x: u.x, y: u.y + 36 * u.k, r: (u.def.boss ? 46 : u.def.elite ? 34 : 22) * u.k, t0: scene.tc, col, big: true });
    }
  }

  // ---------- small drawing helpers ----------
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function fitFont(text, maxW, size, weight, fam) { let s = size; do { ctx.font = `${weight} ${s}px ${fam}`; if (ctx.measureText(text).width <= maxW) break; s -= 1; } while (s > 7); return s; }
  function circ(x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2); }
  function ell(x, y, rx, ry, rot) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot || 0, 0, Math.PI * 2); }
  function shade(hex, amt) { const n = parseInt(hex.slice(1), 16); const f = c => Math.max(0, Math.min(255, Math.round(c + amt))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; }
  function rgrad(x, y, r, c0, c1) { const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r * 1.1); g.addColorStop(0, c0); g.addColorStop(1, c1); return g; }
  function lgrad(x0, y0, x1, y1, stops) { const g = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c)); return g; }
  function eye(x, y, r, look, o) {
    o = o || {};
    const blink = o.blink && Math.sin(scene.T * 0.9 + o.blink * 3.1) > 0.985;
    ctx.fillStyle = o.white || '#f6f1e6';
    ell(x, y, r, blink ? r * 0.12 : r * (o.tall || 1.1)); ctx.fill();
    if (blink) return;
    ctx.fillStyle = o.pupil || '#120e16'; circ(x + look.x * r * 0.38, y + look.y * r * 0.38, r * (o.pr || 0.52)); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.85)'; circ(x + look.x * r * 0.38 - r * 0.2, y + look.y * r * 0.38 - r * 0.22, r * 0.16); ctx.fill();
  }
  function glowEye(x, y, r, col) { ctx.save(); ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 8; ell(x, y, r, r * 0.55); ctx.fill(); ctx.restore(); }
  function blobPath(R, wob, ph, sy) { ctx.beginPath(); const n = 22; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; const w = 1 + wob * Math.sin(a * 3 + ph + scene.T * 2.1) + wob * 0.6 * Math.sin(a * 5 - scene.T * 2.7 + ph); const px = Math.cos(a) * R * w, py = Math.sin(a) * R * w * (sy || 0.9); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); }
  function drips(R, col, ph, n) { ctx.fillStyle = col; for (let i = 0; i < n; i++) { const dx = (i - (n - 1) / 2) * R * 0.45 + Math.sin(ph + i) * 3; const dl = 5 + 5 * Math.sin(scene.T * 1.6 + i + ph); ell(dx, R * 0.78 + dl / 2, 3.5, dl / 2 + 3); ctx.fill(); } }
  function gloss(x, y, rx, ry) { ctx.fillStyle = 'rgba(255,255,255,.22)'; ell(x, y, rx, ry, -0.5); ctx.fill(); }

  // ---------- foe sprites (drawn at origin, facing toward the words) ----------
  const SPR = {};
  SPR.blot = (u, R, L) => {
    blobPath(R, 0.07, u.phase); ctx.fillStyle = rgrad(0, 0, R, u.rage ? '#7a2a3a' : '#5a4a8a', '#1d1630'); ctx.fill();
    drips(R, '#1d1630', u.phase, 3); gloss(-R * 0.35, -R * 0.45, R * 0.28, R * 0.14);
    eye(-R * 0.3 + L.x * 3, -R * 0.1, R * 0.2, L, { blink: u.phase }); eye(R * 0.25 + L.x * 3, -R * 0.12, R * 0.17, L, { blink: u.phase + 1 });
    ctx.strokeStyle = '#0c0912'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(L.x * 3, R * 0.25, R * 0.18, 0.2, Math.PI - 0.2); ctx.stroke();
  };
  SPR.smudge = (u, R, L) => {
    ctx.globalAlpha *= 0.92;
    for (let i = 0; i < 6; i++) { const a = i * 1.05 + scene.T * 0.7 + u.phase; const rr2 = R * (0.42 + 0.08 * Math.sin(scene.T * 2 + i)); ctx.fillStyle = i % 2 ? '#6c6684' : '#857f9c'; circ(Math.cos(a) * R * 0.42, Math.sin(a) * R * 0.32, rr2); ctx.fill(); }
    ctx.fillStyle = rgrad(0, 0, R * 0.6, '#9d97b4', '#5a5470'); circ(0, 0, R * 0.55); ctx.fill();
    ctx.globalAlpha /= 0.92;
    ctx.strokeStyle = '#1a1622'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * R * 0.32 + L.x * 3, -R * 0.12); ctx.lineTo(s * R * 0.12 + L.x * 3, -R * 0.02); ctx.stroke(); }
    // speed streaks
    ctx.strokeStyle = 'rgba(200,195,220,.35)'; ctx.lineWidth = 2; for (let i = 0; i < 3; i++) { const y = -R * 0.4 + i * R * 0.4; ctx.beginPath(); ctx.moveTo(-L.x * R * 0.8, y); ctx.lineTo(-L.x * R * (1.2 + 0.2 * Math.sin(scene.T * 6 + i)), y); ctx.stroke(); }
  };
  SPR.mite = (u, R, L) => {
    const w = R * 1.9, h = R * 1.05, by = -h / 2 + R * 0.15;
    ctx.strokeStyle = '#3b2a2a'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { const lx = -w * 0.3 + i * w * 0.3; const k = Math.sin(scene.T * 14 + i * 2 + (s > 0 ? 1.5 : 0)) * 3; ctx.beginPath(); ctx.moveTo(lx, by + h * 0.9); ctx.lineTo(lx + s * 5 + k, by + h + 9); ctx.stroke(); }
    rr(-w / 2, by, w, h, 7); ctx.fillStyle = '#f19ab0'; ctx.fill();
    ctx.save(); rr(-w / 2, by, w, h, 7); ctx.clip(); const blueX = L.x < 0 ? w * 0.1 : -w / 2; ctx.fillStyle = '#5b86cf'; ctx.fillRect(blueX, by, w * 0.4, h); ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(-w / 2, by, w, h * 0.22); ctx.restore();
    rr(-w / 2, by, w, h, 7); ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.lineWidth = 1.5; ctx.stroke();
    const ex = L.x < 0 ? -w * 0.28 : w * 0.28 - w * 0.1;
    eye(ex - 6, by + h * 0.42, R * 0.15, L); eye(ex + 7, by + h * 0.42, R * 0.15, L);
    ctx.fillStyle = '#e4c9c9'; for (let i = 0; i < 3; i++) { const t = (scene.T * 1.3 + i / 3 + u.phase) % 1; circ(-L.x * (w / 2 + t * 18), by + h - t * 4, 1.8 * (1 - t)); ctx.fill(); }
  };
  SPR.imp = (u, R, L) => {
    const bob = Math.sin(scene.T * 3 + u.phase) * 4; ctx.translate(0, bob - 4);
    ctx.fillStyle = '#3f1830'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * R * 0.3, -R * 0.1); ctx.quadraticCurveTo(s * R * 1.1, -R * (0.9 + 0.2 * Math.sin(scene.T * 9)), s * R * 1.05, R * 0.2); ctx.quadraticCurveTo(s * R * 0.7, 0, s * R * 0.3, R * 0.15); ctx.fill(); }
    ctx.strokeStyle = '#7a2448'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, R * 0.5); ctx.quadraticCurveTo(-L.x * R * 0.9, R * 1.1, -L.x * R * 1.1, R * 0.5 + Math.sin(scene.T * 4) * 5); ctx.stroke();
    ctx.fillStyle = '#7a2448'; ctx.beginPath(); const tx = -L.x * R * 1.1, ty = R * 0.5 + Math.sin(scene.T * 4) * 5; ctx.moveTo(tx, ty - 5); ctx.lineTo(tx - L.x * 7, ty); ctx.lineTo(tx, ty + 5); ctx.fill();
    circ(0, 0, R * 0.62); ctx.fillStyle = rgrad(0, 0, R * 0.62, '#c64f7e', '#6e1f44'); ctx.fill();
    ctx.fillStyle = '#f0d9a8'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * R * 0.25, -R * 0.5); ctx.lineTo(s * R * 0.48, -R * 1.0); ctx.lineTo(s * R * 0.48, -R * 0.42); ctx.fill(); }
    glowEye(-R * 0.2 + L.x * 4, -R * 0.08, R * 0.13, '#ffd34d'); glowEye(R * 0.2 + L.x * 4, -R * 0.08, R * 0.13, '#ffd34d');
    // quill spear
    ctx.save(); ctx.rotate(L.x < 0 ? -0.5 : 0.5); ctx.strokeStyle = '#2a1d16'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-L.x * R * 0.2, R * 0.9); ctx.lineTo(L.x * R * 1.2, -R * 0.2); ctx.stroke();
    ctx.fillStyle = '#e9e2d6'; ctx.beginPath(); ctx.ellipse(-L.x * R * 0.1, R * 0.75, 4, 11, L.x * 0.6, 0, 7); ctx.fill(); ctx.restore();
  };
  SPR.gremlin = (u, R, L) => {
    ctx.fillStyle = '#3f5a26'; rr(-R * 0.45, R * 0.15, R * 0.9, R * 0.7, 8); ctx.fill();
    ctx.fillStyle = '#5f8a35'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * R * 0.45, -R * 0.35); ctx.lineTo(s * R * 1.15, -R * (0.75 + 0.08 * Math.sin(scene.T * 3 + s))); ctx.lineTo(s * R * 0.55, -R * 0.0); ctx.fill(); }
    circ(0, -R * 0.2, R * 0.62); ctx.fillStyle = rgrad(0, -R * 0.2, R * 0.62, '#8fc456', '#476b26'); ctx.fill();
    eye(-R * 0.25, -R * 0.35, R * 0.18, L, { white: '#fff6a8' }); eye(R * 0.25, -R * 0.35, R * 0.15, L, { white: '#fff6a8' });
    ctx.fillStyle = '#1c2410'; ctx.beginPath(); ctx.moveTo(-R * 0.4, -R * 0.05); ctx.quadraticCurveTo(0, R * 0.35, R * 0.4, -R * 0.05); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2efe0'; for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * R * 0.12 - 4, -R * 0.02); ctx.lineTo(i * R * 0.12 + 4, -R * 0.02); ctx.lineTo(i * R * 0.12, R * 0.1); ctx.fill(); }
    // key cap
    const kx = L.x * R * 0.75, ky = R * 0.35 + Math.sin(scene.T * 5) * 2;
    rr(kx - 10, ky - 10, 20, 20, 4); ctx.fillStyle = '#e6e0d0'; ctx.fill(); ctx.strokeStyle = '#7d7564'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#2a2520'; ctx.font = `800 13px ${BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', kx, ky + 1);
  };
  SPR.leech = (u, R, L) => {
    const n = 6; const pts = [];
    for (let i = 0; i < n; i++) { const t = i / (n - 1); pts.push({ x: (-L.x) * (t - 0.35) * R * 1.9, y: Math.sin(scene.T * 4 + i * 0.9 + u.phase) * R * 0.18 + R * 0.15, r: R * (0.42 - t * 0.2) }); }
    for (let i = n - 1; i >= 0; i--) { const p = pts[i]; circ(p.x, p.y, p.r); ctx.fillStyle = rgrad(p.x, p.y, p.r, i % 2 ? '#8e3c78' : '#a44a8c', '#3e1236'); ctx.fill(); }
    const h = pts[0]; circ(h.x + L.x * h.r * 0.55, h.y, h.r * 0.5); ctx.fillStyle = '#2a0b24'; ctx.fill();
    ctx.strokeStyle = '#f3d6e9'; ctx.lineWidth = 1.5; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + scene.T * 2; ctx.beginPath(); ctx.moveTo(h.x + L.x * h.r * 0.55 + Math.cos(a) * h.r * 0.48, h.y + Math.sin(a) * h.r * 0.48); ctx.lineTo(h.x + L.x * h.r * 0.55 + Math.cos(a) * h.r * 0.25, h.y + Math.sin(a) * h.r * 0.25); ctx.stroke(); }
    eye(h.x - L.x * 2, h.y - h.r * 0.55, h.r * 0.2, L); gloss(pts[2].x, pts[2].y - pts[2].r * 0.4, pts[2].r * 0.4, pts[2].r * 0.15);
  };
  SPR.golem = (u, R, L) => {
    const sway = Math.sin(scene.T * 1.6 + u.phase) * 0.04; ctx.rotate(sway);
    const paper = (x, y, w, h, rot) => { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.fillStyle = '#e9e1cd'; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeStyle = 'rgba(80,110,170,.45)'; ctx.lineWidth = 1; for (let yy = -h / 2 + 6; yy < h / 2; yy += 6) { ctx.beginPath(); ctx.moveTo(-w / 2 + 2, yy); ctx.lineTo(w / 2 - 2, yy); ctx.stroke(); } ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.strokeRect(-w / 2, -h / 2, w, h); ctx.fillStyle = '#cfc4a8'; ctx.beginPath(); ctx.moveTo(w / 2 - 7, -h / 2); ctx.lineTo(w / 2, -h / 2 + 7); ctx.lineTo(w / 2 - 7, -h / 2 + 7); ctx.fill(); ctx.restore(); };
    paper(-R * 0.35, R * 0.7, R * 0.4, R * 0.5, 0.05); paper(R * 0.35, R * 0.7, R * 0.4, R * 0.5, -0.05);
    paper(-R * 0.95, R * 0.05, R * 0.38, R * 0.9, 0.18 + Math.sin(scene.T * 2) * 0.05); paper(R * 0.95, R * 0.05, R * 0.38, R * 0.9, -0.18);
    paper(0, R * 0.05, R * 1.3, R * 1.05, 0.02);
    paper(0, -R * 0.75, R * 0.8, R * 0.6, -0.04);
    ctx.fillStyle = '#2c2318'; ctx.fillRect(-R * 0.3, -R * 0.82, R * 0.6, R * 0.16);
    glowEye(-R * 0.15 + L.x * 3, -R * 0.74, R * 0.08, u.rage ? '#ff4040' : '#ffb347'); glowEye(R * 0.15 + L.x * 3, -R * 0.74, R * 0.08, u.rage ? '#ff4040' : '#ffb347');
  };
  SPR.seal = (u, R, L) => {
    ctx.beginPath(); for (let i = 0; i <= 28; i++) { const a = i / 28 * Math.PI * 2; const r = R * (0.95 + 0.07 * Math.sin(a * 7 + u.phase)); i ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath();
    ctx.fillStyle = rgrad(0, 0, R, '#d9534a', '#7a1717'); ctx.fill();
    drips(R, '#9a2222', u.phase, 2);
    ctx.strokeStyle = 'rgba(60,5,5,.55)'; ctx.lineWidth = 2.5; circ(0, 0, R * 0.68); ctx.stroke(); ctx.lineWidth = 1; circ(0, 0, R * 0.58); ctx.stroke();
    ctx.fillStyle = 'rgba(60,5,5,.5)'; ctx.font = `900 ${Math.round(R * 0.6)}px ${DISP}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('§', 0, R * 0.22);
    gloss(-R * 0.4, -R * 0.5, R * 0.25, R * 0.1);
    for (const s of [-1, 1]) { ctx.fillStyle = '#fff0e0'; ell(s * R * 0.28 + L.x * 2, -R * 0.2, R * 0.13, R * 0.1); ctx.fill(); ctx.fillStyle = '#2b0606'; circ(s * R * 0.28 + L.x * 4, -R * 0.19, R * 0.06); ctx.fill(); ctx.strokeStyle = '#2b0606'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(s * R * 0.45, -R * 0.42); ctx.lineTo(s * R * 0.12, -R * 0.3); ctx.stroke(); }
  };
  SPR.moth = (u, R, L) => {
    const f = 0.35 + 0.65 * Math.abs(Math.sin(scene.T * 9 + u.phase));
    ctx.translate(0, Math.sin(scene.T * 3 + u.phase) * 5 - 6);
    for (const s of [-1, 1]) {
      ctx.save(); ctx.scale(s, 1);
      ctx.save(); ctx.scale(1, f); ctx.fillStyle = lgrad(0, -R, R * 1.1, 0, ['#c9bfe4', '#7a6fa8']); ctx.beginPath(); ctx.moveTo(2, -2); ctx.quadraticCurveTo(R * 1.3, -R * 1.3, R * 1.15, -R * 0.1); ctx.quadraticCurveTo(R * 0.6, R * 0.1, 2, 2); ctx.fill();
      ctx.fillStyle = '#3c3366'; circ(R * 0.7, -R * 0.55, R * 0.16); ctx.fill(); ctx.fillStyle = '#e8e0ff'; circ(R * 0.7, -R * 0.55, R * 0.07); ctx.fill(); ctx.restore();
      ctx.save(); ctx.scale(1, f); ctx.fillStyle = '#8a7fb8'; ctx.beginPath(); ctx.moveTo(2, 2); ctx.quadraticCurveTo(R * 0.9, R * 0.9, R * 0.35, R * 0.75); ctx.quadraticCurveTo(R * 0.1, R * 0.4, 2, 4); ctx.fill(); ctx.restore();
      ctx.strokeStyle = '#3c3355'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(2, -R * 0.45); ctx.quadraticCurveTo(R * 0.2, -R * 0.95, R * 0.42, -R * 0.95); ctx.stroke();
      ctx.restore();
    }
    ell(0, 0, R * 0.2, R * 0.55); ctx.fillStyle = rgrad(0, 0, R * 0.5, '#a89678', '#5b4a36'); ctx.fill();
    eye(-R * 0.09 + L.x * 2, -R * 0.38, R * 0.09, L, { white: '#1c1428', pupil: '#ffd760' }); eye(R * 0.09 + L.x * 2, -R * 0.38, R * 0.09, L, { white: '#1c1428', pupil: '#ffd760' });
    ctx.fillStyle = 'rgba(255,240,170,.7)'; for (let i = 0; i < 4; i++) { const t = (scene.T * 0.8 + i / 4 + u.phase) % 1; circ(Math.sin(i * 2.4 + scene.T) * R * 0.8, R * 0.3 + t * R, 1.6 * (1 - t)); ctx.fill(); }
  };
  SPR.scribe = (u, R, L) => {
    ctx.translate(0, Math.sin(scene.T * 2 + u.phase) * 2);
    ctx.fillStyle = lgrad(0, -R, 0, R, ['#3e6b6a', '#1c3434']); ctx.beginPath(); ctx.moveTo(-R * 0.35, -R * 0.75); ctx.quadraticCurveTo(0, -R * 1.15, R * 0.35, -R * 0.75); ctx.lineTo(R * 0.75, R * 0.9); ctx.quadraticCurveTo(0, R * 1.05, -R * 0.75, R * 0.9); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#060b0b'; ell(0, -R * 0.5, R * 0.27, R * 0.3); ctx.fill();
    glowEye(-R * 0.1 + L.x * 3, -R * 0.52, R * 0.06, '#7ff7ff'); glowEye(R * 0.1 + L.x * 3, -R * 0.52, R * 0.06, '#7ff7ff');
    // open book
    const bx = L.x * R * 0.45, by = R * 0.15, fl = Math.sin(scene.T * 3) * 0.15;
    ctx.save(); ctx.translate(bx, by);
    ctx.fillStyle = '#5a3a20'; ctx.fillRect(-R * 0.5, -2, R, R * 0.5);
    ctx.fillStyle = '#f2ead6'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-R * 0.48, -R * (0.12 + fl)); ctx.lineTo(-R * 0.48, R * 0.38); ctx.lineTo(0, R * 0.45); ctx.fill(); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R * 0.48, -R * (0.12 - fl)); ctx.lineTo(R * 0.48, R * 0.38); ctx.lineTo(0, R * 0.45); ctx.fill();
    ctx.strokeStyle = 'rgba(40,40,60,.4)'; ctx.lineWidth = 1; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-R * 0.4, i * 6 + 4); ctx.lineTo(-R * 0.08, i * 6 + 6); ctx.stroke(); ctx.beginPath(); ctx.moveTo(R * 0.08, i * 6 + 6); ctx.lineTo(R * 0.4, i * 6 + 4); ctx.stroke(); }
    ctx.fillStyle = 'rgba(120,255,220,.25)'; circ(0, R * 0.1, R * 0.45); ctx.fill();
    ctx.restore();
  };
  SPR.hound = (u, R, L) => {
    const run = scene.T * 10 + u.phase; const fx = L.x || -1;
    ctx.strokeStyle = '#6d5f48'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) { const lx = (i < 2 ? 0.45 : -0.45) * R * fx * -1 + (i % 2 ? 6 : -6); const sw = Math.sin(run + i * 1.6) * 6; ctx.beginPath(); ctx.moveTo(lx, R * 0.2); ctx.lineTo(lx + sw, R * 0.85); ctx.stroke(); }
    ctx.beginPath(); const jag = (x0, x1, y0, y1) => { const n = 9; for (let i = 0; i <= n; i++) { const t = i / n; ctx.lineTo(x0 + (x1 - x0) * t, y0 + (i % 2 ? -4 : 0) + (y1 - y0) * t); } };
    ctx.moveTo(-R * 0.8, -R * 0.15); jag(-R * 0.8, R * 0.8, -R * 0.3, -R * 0.3); ctx.lineTo(R * 0.85, R * 0.3); ctx.lineTo(-R * 0.85, R * 0.35); ctx.closePath();
    ctx.fillStyle = lgrad(0, -R * 0.3, 0, R * 0.35, ['#e8dcc0', '#b8a888']); ctx.fill(); ctx.strokeStyle = 'rgba(60,50,30,.5)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.strokeStyle = 'rgba(40,40,40,.35)'; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-R * 0.6, -R * 0.12 + i * 8); ctx.lineTo(R * 0.5, -R * 0.12 + i * 8); ctx.stroke(); }
    const hx = fx * R * 0.95, hy = -R * 0.35;
    ctx.fillStyle = '#d9cba9'; ell(hx, hy, R * 0.38, R * 0.3); ctx.fill(); ell(hx + fx * R * 0.32, hy + R * 0.1, R * 0.22, R * 0.15); ctx.fill();
    ctx.fillStyle = '#a08c66'; ctx.beginPath(); ctx.moveTo(hx - fx * R * 0.1, hy - R * 0.2); ctx.lineTo(hx - fx * R * 0.35, hy - R * 0.65); ctx.lineTo(hx + fx * R * 0.1, hy - R * 0.25); ctx.fill();
    glowEye(hx + fx * R * 0.12, hy - R * 0.06, R * 0.07, '#ff4d3a');
    ctx.fillStyle = '#f5f2ea'; for (let i = 0; i < 3; i++) { ctx.beginPath(); const tx = hx + fx * (R * 0.2 + i * 5); ctx.moveTo(tx, hy + R * 0.18); ctx.lineTo(tx + fx * 2, hy + R * 0.3); ctx.lineTo(tx + fx * 4, hy + R * 0.18); ctx.fill(); }
    ctx.strokeStyle = '#b8a888'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-fx * R * 0.8, -R * 0.15); ctx.quadraticCurveTo(-fx * R * 1.2, -R * 0.6 + Math.sin(run) * 5, -fx * R * 1.1, -R * 0.75); ctx.stroke();
  };
  SPR.wraith = (u, R, L) => {
    ctx.translate(0, Math.sin(scene.T * 2.2 + u.phase) * 5 - 4);
    ctx.save(); ctx.rotate(-L.x * 0.5); ctx.fillStyle = 'rgba(235,230,250,.85)'; ctx.beginPath(); ctx.ellipse(-L.x * R * 0.6, -R * 0.5, R * 0.18, R * 0.85, 0, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(80,70,110,.6)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-L.x * R * 0.6, R * 0.35); ctx.lineTo(-L.x * R * 0.6, -R * 1.3); ctx.stroke(); ctx.restore();
    ctx.beginPath(); ctx.moveTo(-R * 0.6, 0); ctx.quadraticCurveTo(-R * 0.65, -R * 0.95, 0, -R * 0.95); ctx.quadraticCurveTo(R * 0.65, -R * 0.95, R * 0.6, 0);
    for (let i = 0; i <= 6; i++) { const x = R * 0.6 - i * R * 0.2; ctx.lineTo(x, R * (0.75 + 0.18 * Math.sin(scene.T * 5 + i * 1.3))); }
    ctx.closePath(); ctx.fillStyle = lgrad(0, -R, 0, R, ['rgba(130,125,210,.95)', 'rgba(60,55,120,.35)']); ctx.fill();
    for (const s of [-1, 1]) { ctx.fillStyle = '#0d0b1e'; ell(s * R * 0.22 + L.x * 3, -R * 0.45, R * 0.13, R * 0.18); ctx.fill(); glowEye(s * R * 0.22 + L.x * 4, -R * 0.42, R * 0.05, '#b6f2ff'); }
    ctx.fillStyle = '#0d0b1e'; ell(L.x * 3, -R * 0.15, R * 0.1, R * 0.06 + Math.abs(Math.sin(scene.T * 2)) * R * 0.08); ctx.fill();
  };
  SPR.bookworm = (u, R, L) => {
    ctx.fillStyle = '#6b3a22'; rr(-R * 0.9, R * 0.25, R * 1.8, R * 0.55, 4); ctx.fill(); ctx.fillStyle = '#efe5cd'; ctx.fillRect(-R * 0.82, R * 0.3, R * 1.64, R * 0.12); ctx.fillStyle = '#c9a24a'; ctx.fillRect(-R * 0.12, R * 0.25, R * 0.24, R * 0.55);
    const s = Math.sin(scene.T * 2.5 + u.phase) * 0.12;
    ctx.strokeStyle = '#6fae3f'; ctx.lineWidth = R * 0.42; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-L.x * R * 0.2, R * 0.35); ctx.bezierCurveTo(-L.x * R * 0.3, -R * 0.4, L.x * R * (0.2 + s), -R * 0.6, L.x * R * 0.45, -R * 0.4); ctx.stroke();
    ctx.strokeStyle = '#8ccf55'; ctx.lineWidth = R * 0.1; ctx.beginPath(); ctx.moveTo(-L.x * R * 0.3, R * 0.2); ctx.bezierCurveTo(-L.x * R * 0.35, -R * 0.45, L.x * R * (0.15 + s), -R * 0.7, L.x * R * 0.4, -R * 0.52); ctx.stroke();
    const hx = L.x * R * 0.5, hy = -R * 0.45; circ(hx, hy, R * 0.32); ctx.fillStyle = rgrad(hx, hy, R * 0.32, '#a6e06b', '#4e8a26'); ctx.fill();
    ctx.strokeStyle = '#1f1f1f'; ctx.lineWidth = 1.8; for (const e2 of [-1, 1]) { circ(hx + e2 * R * 0.13, hy - R * 0.05, R * 0.11); ctx.fillStyle = 'rgba(220,240,255,.7)'; ctx.fill(); ctx.stroke(); ctx.fillStyle = '#111'; circ(hx + e2 * R * 0.13 + L.x * 2, hy - R * 0.05, R * 0.04); ctx.fill(); }
    ctx.beginPath(); ctx.moveTo(hx - R * 0.03, hy - R * 0.05); ctx.lineTo(hx + R * 0.03, hy - R * 0.05); ctx.stroke();
    ctx.strokeStyle = '#25401a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(hx + L.x * 2, hy + R * 0.1, R * 0.1, 0.3, Math.PI - 0.3); ctx.stroke();
  };
  SPR.hydra = (u, R, L) => {
    blobPath(R * 0.85, 0.05, u.phase, 0.7); ctx.save(); ctx.translate(0, R * 0.25); ctx.fillStyle = rgrad(0, 0, R, '#3c86b3', '#122f47'); ctx.fill(); ctx.restore();
    const heads = [-1, 0, 1];
    for (const h of heads) {
      const sw = Math.sin(scene.T * 2 + h * 1.4 + u.phase) * R * 0.12;
      const hx = h * R * 0.55 + L.x * R * 0.25 + sw, hy = -R * (0.75 + (h === 0 ? 0.25 : 0)) + Math.cos(scene.T * 2.4 + h) * 3;
      ctx.strokeStyle = '#205678'; ctx.lineWidth = R * 0.22; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(h * R * 0.35, R * 0.1); ctx.quadraticCurveTo(h * R * 0.5 - L.x * R * 0.2, -R * 0.3, hx, hy); ctx.stroke();
      ell(hx + L.x * R * 0.08, hy, R * 0.28, R * 0.2); ctx.fillStyle = rgrad(hx, hy, R * 0.3, u.rage ? '#b34a4a' : '#5aa9d6', '#1b4a6a'); ctx.fill();
      eye(hx, hy - R * 0.06, R * 0.07, L, { white: '#fff6c8' });
      ctx.fillStyle = '#f4f1e8'; for (let i = 0; i < 3; i++) { ctx.beginPath(); const tx = hx + L.x * (R * 0.12 + i * 4); ctx.moveTo(tx, hy + R * 0.08); ctx.lineTo(tx + L.x * 2, hy + R * 0.18); ctx.lineTo(tx + L.x * 4, hy + R * 0.08); ctx.fill(); }
    }
    drips(R * 0.9, '#122f47', u.phase, 4);
  };
  SPR.head = (u, R, L) => {
    ctx.fillStyle = '#122f47'; ell(0, R * 0.7, R * 0.8, R * 0.25); ctx.fill();
    const sw = Math.sin(scene.T * 3 + u.phase) * R * 0.15;
    ctx.strokeStyle = '#205678'; ctx.lineWidth = R * 0.36; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(0, R * 0.65); ctx.quadraticCurveTo(-L.x * R * 0.4, 0, L.x * R * 0.1 + sw, -R * 0.45); ctx.stroke();
    const hx = L.x * R * 0.3 + sw, hy = -R * 0.5; ell(hx, hy, R * 0.45, R * 0.32); ctx.fillStyle = rgrad(hx, hy, R * 0.45, '#5aa9d6', '#1b4a6a'); ctx.fill();
    eye(hx - L.x * R * 0.05, hy - R * 0.1, R * 0.12, L, { white: '#fff6c8' });
    ctx.fillStyle = '#0b1c28'; ctx.beginPath(); ctx.moveTo(hx + L.x * R * 0.1, hy + R * 0.08); ctx.lineTo(hx + L.x * R * 0.45, hy + R * 0.02); ctx.lineTo(hx + L.x * R * 0.35, hy + R * 0.2); ctx.fill();
  };
  SPR.blotmother = (u, R, L) => {
    blobPath(R, 0.06, u.phase, 0.85); ctx.fillStyle = rgrad(0, 0, R, u.rage ? '#8a2040' : '#4a3a86', '#140f24'); ctx.fill();
    ctx.fillStyle = '#140f24'; for (let i = 0; i < 5; i++) { const x = (i - 2) * R * 0.32; const h = R * (0.35 + 0.15 * Math.sin(scene.T * 2 + i)); ctx.beginPath(); ctx.moveTo(x - 7, -R * 0.75); ctx.quadraticCurveTo(x, -R * 0.75 - h * 1.4, x + 7, -R * 0.75); ctx.fill(); ctx.fillStyle = '#c9a43c'; circ(x, -R * 0.75 - h * 0.95, 3); ctx.fill(); ctx.fillStyle = '#140f24'; }
    drips(R, '#140f24', u.phase, 5); gloss(-R * 0.4, -R * 0.45, R * 0.3, R * 0.12);
    const E = [[-0.42, -0.2, 0.15], [-0.12, -0.32, 0.12], [0.18, -0.22, 0.17], [0.45, -0.05, 0.1], [-0.2, 0.05, 0.09]];
    E.forEach((e, i) => eye(e[0] * R + L.x * 3, e[1] * R, e[2] * R, L, { blink: u.phase + i * 1.7, pupil: u.rage ? '#c01818' : '#120e16' }));
    ctx.fillStyle = '#07050c'; ctx.beginPath(); ctx.ellipse(L.x * 5, R * 0.35, R * 0.38, R * (0.1 + 0.06 * Math.sin(scene.T * 2.5)), 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#efe6d2'; for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(L.x * 5 + i * R * 0.1 - 4, R * 0.27); ctx.lineTo(L.x * 5 + i * R * 0.1 + 4, R * 0.27); ctx.lineTo(L.x * 5 + i * R * 0.1, R * 0.37); ctx.fill(); }
  };
  SPR.spider = (u, R, L) => {
    // eight jointed legs: up to a high knee, then down to a pale tip on the floor
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
      const wig = Math.sin(scene.T * 6 + i * 1.3 + (s > 0 ? 2 : 0)) * R * 0.05;
      const hx = s * R * (0.25 + i * 0.06), hy = R * (0.05 - i * 0.02);
      const kx = s * R * (0.72 + i * 0.12), ky = -R * (0.62 - i * 0.12) + wig;
      const fx = s * R * (0.95 + i * 0.16) + wig, fy = R * 0.88;
      ctx.strokeStyle = '#1e140d'; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy); ctx.stroke();
      ctx.strokeStyle = '#6b4a30'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy); ctx.stroke();
      ctx.fillStyle = '#d9cdb2'; circ(fx, fy, 2.2); ctx.fill(); ctx.fillStyle = '#2d1d12'; circ(kx, ky, 2.4); ctx.fill();
    }
    // abdomen: a fat closed book with coloured index tabs
    const bx = -L.x * R * 0.28, by = -R * 0.12;
    ctx.save(); ctx.translate(bx, by); ctx.rotate(-L.x * 0.12);
    rr(-R * 0.58, -R * 0.46, R * 1.16, R * 0.92, 7); ctx.fillStyle = lgrad(0, -R * 0.46, 0, R * 0.46, ['#8a5d38', '#3c2414']); ctx.fill(); ctx.strokeStyle = '#1c110a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#efe4c8'; ctx.fillRect(-R * 0.5, R * 0.3, R * 1.0, R * 0.1); ctx.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 1; i < 5; i++) ctx.fillRect(-R * 0.5, R * 0.3 + i * 2, R * 1.0, 0.7);
    ctx.fillStyle = '#c9a43c'; ctx.fillRect(-R * 0.12, -R * 0.46, R * 0.24, R * 0.8); ctx.fillStyle = '#7a1f1f'; ctx.fillRect(-R * 0.08, -R * 0.2, R * 0.16, R * 0.16);
    ['#e8584a', '#f2c14e', '#5ea8f0', '#63c99a'].forEach((c, i) => { ctx.fillStyle = c; rr(-R * 0.5 + i * R * 0.26, -R * 0.58, R * 0.17, R * 0.16, 2); ctx.fill(); });
    ctx.restore();
    // head with six red eyes and pale fangs
    const hx = L.x * R * 0.45, hy = R * 0.08;
    circ(hx, hy, R * 0.32); ctx.fillStyle = rgrad(hx, hy, R * 0.32, '#6a4a32', '#1d120a'); ctx.fill(); ctx.strokeStyle = '#120a05'; ctx.lineWidth = 1.5; ctx.stroke();
    for (let i = 0; i < 6; i++) glowEye(hx + L.x * 3 + ((i % 3) - 1) * 6.5, hy - 5 + Math.floor(i / 3) * 7, i % 3 === 1 ? 2.8 : 2.1, '#ff3b3b');
    ctx.fillStyle = '#e6ddc8'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(hx + L.x * R * 0.12 + s * 4, hy + R * 0.2); ctx.lineTo(hx + L.x * R * 0.22 + s * 3, hy + R * 0.42); ctx.lineTo(hx + L.x * R * 0.18 + s * 1, hy + R * 0.2); ctx.fill(); }
  };
  SPR.librarian = (u, R, L) => {
    ctx.fillStyle = lgrad(0, -R, 0, R, ['#5d4a7a', '#2a1f3d']); ctx.beginPath(); ctx.moveTo(-R * 0.3, -R * 0.55); ctx.lineTo(R * 0.3, -R * 0.55); ctx.lineTo(R * 0.8, R * 0.95); ctx.quadraticCurveTo(0, R * 1.05, -R * 0.8, R * 0.95); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,230,160,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -R * 0.5); ctx.lineTo(0, R * 0.95); ctx.stroke();
    // book under arm
    ctx.save(); ctx.translate(-L.x * R * 0.45, R * 0.25); ctx.rotate(-L.x * 0.2); ctx.fillStyle = '#7a2a2a'; ctx.fillRect(-R * 0.25, -R * 0.33, R * 0.5, R * 0.62); ctx.fillStyle = '#e8c766'; ctx.fillRect(-R * 0.25, -R * 0.1, R * 0.5, 4); ctx.restore();
    // head, bun, glasses
    const hx = L.x * 3, hy = -R * 0.8;
    ctx.fillStyle = '#3a2c25'; circ(hx - L.x * R * 0.18, hy - R * 0.28, R * 0.18); ctx.fill();
    circ(hx, hy, R * 0.3); ctx.fillStyle = rgrad(hx, hy, R * 0.3, '#e8cdb0', '#b38f6e'); ctx.fill();
    ctx.fillStyle = '#3a2c25'; ctx.beginPath(); ctx.arc(hx, hy - R * 0.05, R * 0.31, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
    for (const s of [-1, 1]) { ctx.strokeStyle = '#1e1a1a'; ctx.lineWidth = 1.8; circ(hx + s * R * 0.12, hy + R * 0.02, R * 0.09); ctx.fillStyle = u.rage ? 'rgba(255,70,70,.8)' : 'rgba(230,245,255,.85)'; ctx.fill(); ctx.stroke(); }
    const glint = (scene.T * 0.6 + u.phase) % 3 < 0.25; if (glint) { ctx.fillStyle = '#fff'; circ(hx + R * 0.1, hy - R * 0.02, 3); ctx.fill(); }
    // raised finger
    const cast = scene.tc - u.cast < 0.9 && scene.playing;
    const ax = L.x * R * 0.42, ay = cast ? -R * 0.85 : -R * 0.3;
    ctx.strokeStyle = '#4a3a63'; ctx.lineWidth = R * 0.16; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(L.x * R * 0.2, -R * 0.4); ctx.lineTo(ax, ay); ctx.stroke();
    ctx.fillStyle = '#e0c3a4'; circ(ax, ay, R * 0.09); ctx.fill(); ctx.fillRect(ax - 2, ay - R * 0.25, 4, R * 0.22);
  };
  SPR.drone = (u, R, L) => {
    ctx.translate(0, Math.sin(scene.T * 3.2 + u.phase) * 5 - 8);
    ctx.fillStyle = 'rgba(255,40,40,.12)'; ctx.beginPath(); ctx.moveTo(L.x * R * 0.4, 0); ctx.lineTo(L.x * R * 2.2, -R * 0.5 + Math.sin(scene.T * 2) * R * 0.4); ctx.lineTo(L.x * R * 2.2, R * 0.5 + Math.sin(scene.T * 2) * R * 0.4); ctx.closePath(); ctx.fill();
    for (const s of [-1, 1]) { ctx.fillStyle = '#5a6070'; ctx.fillRect(s * R * 0.75 - 3, -R * 0.15, 6, R * 0.3); ctx.fillStyle = 'rgba(200,210,230,.35)'; ell(s * R * 0.75, -R * 0.22, R * 0.35 * Math.abs(Math.sin(scene.T * 30 + s)), 3); ctx.fill(); }
    circ(0, 0, R * 0.62); ctx.fillStyle = rgrad(0, 0, R * 0.62, '#9aa3b5', '#30343f'); ctx.fill(); ctx.strokeStyle = '#1b1e25'; ctx.lineWidth = 3; ctx.stroke();
    circ(L.x * R * 0.12, 0, R * 0.32); ctx.fillStyle = '#16080a'; ctx.fill();
    ctx.save(); ctx.shadowColor = '#ff2a2a'; ctx.shadowBlur = 10; circ(L.x * R * 0.18, 0, R * (0.16 + 0.03 * Math.sin(scene.T * 6))); ctx.fillStyle = '#ff3a3a'; ctx.fill(); ctx.restore();
    ctx.fillStyle = '#fff'; circ(L.x * R * 0.12 - 2, -3, 2); ctx.fill();
    ctx.strokeStyle = '#7d8494'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-L.x * R * 0.2, -R * 0.6); ctx.lineTo(-L.x * R * 0.35, -R * 0.95); ctx.stroke(); ctx.fillStyle = (scene.T * 2) % 1 < 0.5 ? '#ff4d4d' : '#552020'; circ(-L.x * R * 0.35, -R * 0.98, 3); ctx.fill();
  };
  SPR.footnote = (u, R, L) => {
    ctx.translate(0, Math.sin(scene.T * 5 + u.phase) * 4 - 4);
    ctx.save(); ctx.rotate(scene.T * 0.8 + u.phase);
    ctx.fillStyle = '#2b3f7a'; for (let i = 0; i < 6; i++) { ctx.save(); ctx.rotate(i * Math.PI / 3); rr(-R * 0.13, -R * 0.75, R * 0.26, R * 0.75, 4); ctx.fill(); ctx.restore(); }
    ctx.restore(); circ(0, 0, R * 0.42); ctx.fillStyle = rgrad(0, 0, R * 0.42, '#5a78d0', '#22356e'); ctx.fill();
    eye(-R * 0.14 + L.x * 2, -R * 0.03, R * 0.12, L); eye(R * 0.14 + L.x * 2, -R * 0.03, R * 0.12, L);
    ctx.fillStyle = '#d9e2ff'; ctx.font = `800 ${Math.round(R * 0.5)}px ${DISP}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(1 + (u.uid % 9)), R * 0.55, -R * 0.6);
  };
  SPR.strike = (u, R, L) => {
    ctx.save(); ctx.translate(0, Math.sin(scene.T * 2 + u.phase) * 2);
    ctx.fillStyle = '#16141a'; ctx.font = `900 ${Math.round(R * 2.3)}px ${DISP}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('A', 0, R * 0.1);
    ctx.fillStyle = '#e02929'; ctx.fillRect(-R * 0.95, -R * 0.05, R * 1.9, R * 0.16);
    glowEye(-R * 0.16 + L.x * 2, -R * 0.45, R * 0.09, '#ff6060'); glowEye(R * 0.16 + L.x * 2, -R * 0.45, R * 0.09, '#ff6060');
    // blade arm
    const sw = Math.sin(scene.T * 2.5) * 0.15; ctx.save(); ctx.translate(L.x * R * 0.55, R * 0.1); ctx.rotate(L.x * (0.6 + sw)); ctx.fillStyle = '#c9ced9'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(L.x * R * 0.15, -R * 0.95); ctx.lineTo(L.x * R * 0.25, 0); ctx.fill(); ctx.fillStyle = '#5a2a2a'; ctx.fillRect(-2, 0, L.x * R * 0.3, 5); ctx.restore();
    ctx.restore();
  };
  SPR.bar = (u, R, L) => {
    const w = R * 1.7, h = R * 1.5;
    ctx.fillStyle = 'rgba(0,0,0,.3)'; rr(-w / 2 + 4, -h / 2 + 4, w, h, 5); ctx.fill();
    rr(-w / 2, -h / 2, w, h, 5); ctx.fillStyle = lgrad(-w / 2, -h / 2, w / 2, h / 2, ['#2b2b31', '#060608']); ctx.fill(); ctx.strokeStyle = '#3d3d46'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, 5);
    ctx.fillStyle = '#f2f2f2'; for (const s of [-1, 1]) { ctx.fillRect(s * R * 0.32 - R * 0.17 + L.x * 3, -R * 0.2, R * 0.34, 4); }
    ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.font = `700 ${Math.round(R * 0.25)}px ${BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('[REDACTED]', 0, R * 0.35);
    if (scene.playing) { ctx.strokeStyle = 'rgba(255,90,90,.35)'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); rr(-w / 2 - 5, -h / 2 - 5, w + 10, h + 10, 8); ctx.stroke(); ctx.setLineDash([]); }
  };
  SPR.revenant = (u, R, L) => {
    if (u.revived) { ctx.save(); ctx.globalAlpha *= 0.5 + 0.2 * Math.sin(scene.T * 8); ctx.fillStyle = '#3dff8a'; for (let i = 0; i < 5; i++) { const x = (i - 2) * R * 0.3; ctx.beginPath(); ctx.moveTo(x - 6, R * 0.8); ctx.quadraticCurveTo(x + Math.sin(scene.T * 6 + i) * 6, -R * (0.6 + 0.3 * Math.sin(scene.T * 5 + i)), x + 6, R * 0.8); ctx.fill(); } ctx.restore(); }
    ctx.fillStyle = lgrad(0, -R, 0, R, ['#2b2433', '#0e0b12']); ctx.beginPath(); ctx.moveTo(-R * 0.3, -R * 0.4); ctx.lineTo(R * 0.3, -R * 0.4); ctx.lineTo(R * 0.7, R * 0.9);
    for (let i = 0; i <= 6; i++) ctx.lineTo(R * 0.7 - i * R * 0.233, R * (0.9 + (i % 2 ? -0.12 : 0.04)));
    ctx.closePath(); ctx.fill();
    circ(L.x * 2, -R * 0.62, R * 0.3); ctx.fillStyle = rgrad(L.x * 2, -R * 0.62, R * 0.3, '#d6d0c2', '#8a8478'); ctx.fill();
    const ec = u.revived ? '#5dff9a' : '#9bf2c0'; glowEye(-R * 0.1 + L.x * 3, -R * 0.65, R * 0.07, ec); glowEye(R * 0.1 + L.x * 3, -R * 0.65, R * 0.07, ec);
    ctx.strokeStyle = '#1a1414'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-R * 0.2, -R * 0.5); ctx.lineTo(R * 0.2, -R * 0.45); ctx.stroke();
    ctx.strokeStyle = '#3a3030'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(L.x * R * 0.3, -R * 0.2); ctx.lineTo(L.x * R * 0.75, R * 0.25); ctx.stroke(); ctx.fillStyle = '#9aa0a8'; ctx.beginPath(); ctx.moveTo(L.x * R * 0.7, R * 0.25); ctx.quadraticCurveTo(L.x * R * 1.15, R * 0.0, L.x * R * 0.95, -R * 0.45); ctx.quadraticCurveTo(L.x * R * 0.95, R * 0.05, L.x * R * 0.7, R * 0.25); ctx.fill();
  };
  SPR.errata = (u, R, L) => {
    const gl = ['¶', '§', '?', '#', '&'];
    const j = () => (Math.random() - 0.5) * (scene.playing ? 5 : 2);
    ctx.font = `900 ${Math.round(R * 1.2)}px ${DISP}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 3; i++) { const g = gl[(u.uid + i + Math.floor(scene.T * 2)) % gl.length]; const x = (i - 1) * R * 0.5, y = (i === 1 ? -R * 0.25 : R * 0.1);
      ctx.fillStyle = 'rgba(255,40,80,.7)'; ctx.fillText(g, x - 2 + j(), y + j()); ctx.fillStyle = 'rgba(40,220,255,.7)'; ctx.fillText(g, x + 2 + j(), y + j()); ctx.fillStyle = '#1a1420'; ctx.fillText(g, x, y); }
    eye(-R * 0.12 + L.x * 2, -R * 0.05, R * 0.12, L, { white: '#fffbe0' }); eye(R * 0.15 + L.x * 2, -R * 0.08, R * 0.1, L, { white: '#fffbe0' });
    if (Math.random() < 0.08 && scene.playing) { ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(-R, (Math.random() - 0.5) * R * 1.5, R * 2, 2); }
  };
  function twin(u, R, L, axe) {
    ctx.fillStyle = lgrad(0, -R, 0, R, [axe ? '#5a1414' : '#22222c', '#0d0a0c']); ctx.beginPath(); ctx.moveTo(-R * 0.45, -R * 0.55); ctx.lineTo(R * 0.45, -R * 0.55); ctx.lineTo(R * 0.7, R * 0.95); ctx.lineTo(-R * 0.7, R * 0.95); ctx.closePath(); ctx.fill();
    ctx.fillStyle = axe ? '#3a0c0c' : '#14141a'; ctx.beginPath(); ctx.moveTo(-R * 0.4, -R * 0.4); ctx.quadraticCurveTo(0, -R * 1.45, R * 0.4, -R * 0.4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#0a0808'; ell(L.x * 2, -R * 0.62, R * 0.25, R * 0.22); ctx.fill();
    ctx.strokeStyle = '#ff3030'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-R * 0.15 + L.x * 2, -R * 0.75); ctx.lineTo(R * 0.15 + L.x * 2, -R * 0.5); ctx.moveTo(R * 0.15 + L.x * 2, -R * 0.75); ctx.lineTo(-R * 0.15 + L.x * 2, -R * 0.5); ctx.stroke();
    if (axe) { ctx.save(); ctx.translate(L.x * R * 0.55, R * 0.2); ctx.rotate(L.x * (0.3 + Math.sin(scene.T * 2) * 0.1)); ctx.strokeStyle = '#4a3020'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, R * 0.6); ctx.lineTo(0, -R * 0.9); ctx.stroke(); ctx.fillStyle = '#c0c4cc'; ctx.beginPath(); ctx.moveTo(0, -R * 0.85); ctx.quadraticCurveTo(L.x * R * 0.7, -R * 0.7, L.x * R * 0.55, -R * 0.15); ctx.lineTo(0, -R * 0.35); ctx.fill(); ctx.restore(); }
    else { ctx.save(); ctx.translate(L.x * R * 0.5, R * 0.2); rr(-R * 0.3, -R * 0.45, R * 0.6, R * 0.85, 8); ctx.fillStyle = '#3c3c48'; ctx.fill(); ctx.strokeStyle = '#8a8a99'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#d23b3b'; ctx.fillRect(-R * 0.22, -R * 0.06, R * 0.44, R * 0.1); ctx.restore(); }
    if (u.rage) { ctx.strokeStyle = 'rgba(255,60,60,.6)'; ctx.lineWidth = 2; circ(0, 0, R * (1.1 + 0.05 * Math.sin(scene.T * 10))); ctx.stroke(); }
  }
  SPR.twinA = (u, R, L) => twin(u, R, L, true);
  SPR.twinB = (u, R, L) => twin(u, R, L, false);
  SPR.redactor = (u, R, L) => {
    const w = R * 1.25;
    ctx.fillStyle = 'rgba(160,0,0,.18)'; circ(0, 0, R * 1.25 + Math.sin(scene.T * 3) * 4); ctx.fill();
    ctx.fillStyle = '#0c0b0f'; for (let i = 0; i < 5; i++) { const x = (i - 2) * R * 0.3; const h = R * (0.3 + (i % 2 ? 0.25 : 0.45)); ctx.fillRect(x - 6, -R * 0.95 - h, 12, h); }
    rr(-w / 2, -R * 0.95, w, R * 1.95, 8); ctx.fillStyle = lgrad(-w / 2, 0, w / 2, 0, ['#1b1a21', '#050407', '#1b1a21']); ctx.fill(); ctx.strokeStyle = u.rage ? '#ff3a3a' : '#3a2a2e'; ctx.lineWidth = 2; ctx.stroke();
    if (u.rage) { ctx.strokeStyle = 'rgba(255,60,60,.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-w * 0.3, -R * 0.6); ctx.lineTo(-w * 0.1, -R * 0.2); ctx.lineTo(-w * 0.25, R * 0.2); ctx.moveTo(w * 0.25, R * 0.0); ctx.lineTo(w * 0.1, R * 0.5); ctx.stroke(); }
    ctx.save(); ctx.shadowColor = '#ff2020'; ctx.shadowBlur = 14; ctx.fillStyle = '#ff2a2a'; const open = 0.6 + 0.4 * Math.abs(Math.sin(scene.T * 1.2)); ctx.fillRect(-w * 0.32 + L.x * 4, -R * 0.55, w * 0.64, 6 * open); ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,.05)'; for (let i = 0; i < 5; i++) ctx.fillRect(-w * 0.35, -R * 0.2 + i * R * 0.2, w * (0.4 + 0.3 * ((i * 7) % 3) / 3), R * 0.09);
    // giant marker
    ctx.save(); ctx.translate(L.x * R * 0.85, R * 0.1); ctx.rotate(L.x * (0.35 + Math.sin(scene.T * 1.5) * 0.08) + (scene.tc - u.cast < 0.4 && scene.playing ? -L.x * 0.6 : 0));
    rr(-R * 0.13, -R * 0.9, R * 0.26, R * 1.3, 5); ctx.fillStyle = '#26242b'; ctx.fill(); ctx.fillStyle = '#d8d4cc'; ctx.fillRect(-R * 0.13, -R * 0.55, R * 0.26, R * 0.22); ctx.fillStyle = '#0a0a0a'; ctx.beginPath(); ctx.moveTo(-R * 0.1, -R * 0.9); ctx.lineTo(R * 0.1, -R * 0.9); ctx.lineTo(0, -R * 1.12); ctx.fill(); ctx.restore();
  };
  const FOE_R = d => (d.boss ? 50 : d.elite ? 41 : d.kind === 'footnote' ? 26 : d.kind === 'head' ? 29 : 31);
  function drawFoe(u, x, y, alpha, k) {
    const d = u.def, R = FOE_R(d);
    const L = toward('e');
    ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(x, y); ctx.scale(k, k);
    const sp = scene.tc - u.spawnT; if (sp >= 0 && sp < 0.35) { const s = 0.3 + 0.7 * (sp / 0.35); ctx.scale(s, s); }
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ell(0, R * 0.95, R * 0.95, R * 0.2); ctx.fill();
    if (d.boss || d.elite) { ctx.save(); ctx.globalAlpha *= 0.35 + 0.15 * Math.sin(scene.T * 2.5); ctx.fillStyle = d.boss ? '#ff3b3b' : '#f2c14e'; ell(0, R * 0.95, R * 1.15, R * 0.28); ctx.fill(); ctx.restore(); }
    const fn = SPR[d.kind] || SPR.blot;
    ctx.save(); fn(u, R, L); ctx.restore();
    if (u.flash && scene.tc - u.flash < 0.1) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,255,255,.35)'; ell(0, 0, R * 0.95, R * 0.9); ctx.fill(); ctx.globalCompositeOperation = 'source-over'; }
    if (u.stunWhy === 'web' && scene.tc < u.stunUntil) drawWeb(R);
    ctx.restore();
    ctx.save(); ctx.globalAlpha *= alpha; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // when foes crowd together, alternate name heights so neighbouring labels don't overprint
    const crowded = k < 0.92 && !LY.portrait;
    const ny = y - (R + 14) * k - (crowded && u.slot % 2 ? 12 : 0);
    fitFont(d.name, LY.portrait ? 76 * k : Math.max(60, 100 * k), crowded ? 10 : 11.5, 600, BODY); ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillText(d.name, x + 1, ny + 1); ctx.fillStyle = d.boss ? '#ff9b9b' : d.elite ? '#ffe39a' : '#ddd3ea'; ctx.fillText(d.name, x, ny);
    ctx.restore();
  }
  function drawWeb(R) { ctx.strokeStyle = 'rgba(240,236,225,.75)'; ctx.lineWidth = 1; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R); ctx.stroke(); } for (let r = R * 0.3; r < R; r += R * 0.25) { circ(0, 0, r); ctx.stroke(); } }

  // ---------- word fighters ----------
  function drawWord(u, x, y, alpha, k) {
    const d = u.def, w = 74, h = 82;
    const rankCol = d.rank === 'Legend' ? '#e0a92a' : d.rank === 'Paragon' ? '#9b78d6' : d.rank ? '#c49a42' : null;
    const lunging = u.lunge >= 0 && scene.playing;
    const lp = lunging ? Math.max(0, Math.min(1, (scene.tc - u.lunge) / 0.28)) : 0;
    const walk = lunging ? Math.sin(lp * Math.PI * 3) : Math.sin(scene.T * 2 + u.phase) * 0.15;
    ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(x, y); ctx.scale(k, k);
    // contact shadow under the feet
    ctx.fillStyle = 'rgba(0,0,0,.4)'; ell(0, h / 2 + 15, w * 0.46, 6); ctx.fill();
    // little ink legs
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [lc, lw] of [['#1a120b', 5.5], ['#d9c39a', 2.6]]) { ctx.strokeStyle = lc; ctx.lineWidth = lw; for (const s of [-1, 1]) { const sw = walk * 5 * s; ctx.beginPath(); ctx.moveTo(s * 13, h / 2 - 2); ctx.lineTo(s * 13 + sw, h / 2 + 12); ctx.lineTo(s * 13 + sw + 5, h / 2 + 12); ctx.stroke(); } }
    if (d.rank === 'Legend' || d.rank === 'Paragon') { ctx.save(); ctx.globalAlpha *= 0.35 + 0.15 * Math.sin(scene.T * 3 + u.phase); ctx.fillStyle = d.rank === 'Legend' ? '#ffcf4d' : '#c6a2ff'; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 12; rr(-w / 2 - 5, -h / 2 - 5, w + 10, h + 10, 13); ctx.fill(); ctx.restore(); }
    if (u.shield > 0) { ctx.save(); ctx.strokeStyle = 'rgba(150,200,255,.8)'; ctx.shadowColor = '#7fbfff'; ctx.shadowBlur = 8; ctx.lineWidth = 3; rr(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8, 12); ctx.stroke(); ctx.restore(); }
    // weapon arm, held on the side that faces the ink
    const mir = u.side === 'e' && !LY.portrait;
    if (mir) { ctx.save(); ctx.scale(-1, 1); }
    drawArm(u, d, w, h, lp, lunging);
    if (mir) ctx.restore();
    // card body: a sheet of notebook paper
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
    rr(-w / 2, -h / 2, w, h, 8);
    const rival = u.side === 'e';
    ctx.fillStyle = d.ranged ? lgrad(0, -h / 2, 0, h / 2, rival ? ['#ffeef3', '#e6b3c4'] : ['#f6efff', '#d2bff0']) : lgrad(0, -h / 2, 0, h / 2, rival ? ['#fde6dc', '#e0a58e'] : ['#fbf2db', '#dcc394']); ctx.fill(); ctx.restore();
    ctx.save(); rr(-w / 2, -h / 2, w, h, 8); ctx.clip();
    ctx.strokeStyle = d.ranged ? 'rgba(120,90,200,.18)' : 'rgba(80,120,190,.2)'; ctx.lineWidth = 1; for (let ly = -h / 2 + 20; ly < h / 2; ly += 9) { ctx.beginPath(); ctx.moveTo(-w / 2, ly); ctx.lineTo(w / 2, ly); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(214,80,80,.32)'; ctx.beginPath(); ctx.moveTo(-w / 2 + 9, -h / 2); ctx.lineTo(-w / 2 + 9, h / 2); ctx.stroke();
    ctx.fillStyle = 'rgba(120,80,40,.05)'; ell(w * 0.28, h * 0.3, w * 0.16, h * 0.1); ctx.fill();
    // folded top corner
    ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.moveTo(w / 2 - 13, -h / 2); ctx.lineTo(w / 2, -h / 2 + 13); ctx.lineTo(w / 2, -h / 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = d.ranged ? '#e4d6fb' : '#efe0bb'; ctx.beginPath(); ctx.moveTo(w / 2 - 13, -h / 2); ctx.lineTo(w / 2 - 13, -h / 2 + 13); ctx.lineTo(w / 2, -h / 2 + 13); ctx.closePath(); ctx.fill();
    ctx.restore();
    rr(-w / 2, -h / 2, w, h, 8); ctx.lineWidth = rankCol ? 2.5 : 1.5; ctx.strokeStyle = rankCol || 'rgba(60,40,20,.5)'; ctx.stroke();
    if (rankCol) { ctx.strokeStyle = rankCol; ctx.lineWidth = 2.5; for (const [cx, cy, sx, sy] of [[-1, -1, 1, 1], [-1, 1, 1, -1], [1, 1, -1, -1]]) { const ox = cx * (w / 2 - 4), oy = cy * (h / 2 - 4); ctx.beginPath(); ctx.moveTo(ox + sx * 11, oy); ctx.lineTo(ox, oy); ctx.lineTo(ox, oy + sy * 11); ctx.stroke(); } }
    // trait pips
    const cats = { off: 0, def: 0, sup: 0 }; for (const t in d.tr) if (d.tr[t] && CAT[t] && !u.redacted) cats[CAT[t]] += d.tr[t];
    let px = -w / 2 + 15; for (const c of ['off', 'def', 'sup']) for (let i = 0; i < Math.min(3, cats[c]); i++) { const pc = c === 'off' ? '#e8583a' : c === 'def' ? '#3f8fe0' : '#37b37a'; circ(px, -h / 2 + 10, 3.4); ctx.fillStyle = pc; ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.lineWidth = 0.8; ctx.stroke(); px += 8; }
    // face: two ink eyes peeking over the word
    const blink = Math.sin(scene.T * 0.8 + u.phase * 3) > 0.985;
    const lookX = LY.portrait ? 0 : u.side === 'e' ? -1.2 : 1.2, lookY = LY.portrait ? (u.side === 'e' ? 1 : -1) : 0;
    ctx.fillStyle = '#231a12'; for (const s of [-1, 1]) { if (blink) ctx.fillRect(s * 9 - 3, -h / 2 + 22, 6, 1.6); else { ell(s * 9 + lookX, -h / 2 + 22 + lookY, 2.6, 3.4); ctx.fill(); } }
    if (lunging || u.rage) { ctx.strokeStyle = '#231a12'; ctx.lineWidth = 1.6; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 13, -h / 2 + 15); ctx.lineTo(s * 5, -h / 2 + 18); ctx.stroke(); } }
    // word, inked with a slight offset print
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    fitFont(d.name, w - 12, 20, 900, DISP);
    ctx.fillStyle = 'rgba(160,60,40,.25)'; ctx.fillText(d.name, 1.2, 4.2);
    ctx.fillStyle = '#2b2016'; ctx.fillText(d.name, 0, 3);
    if (u.redacted) { ctx.fillStyle = '#0a0a0c'; ctx.fillRect(-w / 2 + 3, -7 + Math.sin(scene.T * 20) * 0.6, w - 6, 18); }
    const sub = [d.rank, d.ranged ? (d.mystic ? 'Mystic' : 'Ranged') : ''].filter(Boolean).join(' · ').toUpperCase();
    if (sub) { fitFont(sub, w - 14, 8.5, 700, BODY); ctx.fillStyle = 'rgba(43,32,22,.72)'; ctx.fillText(sub, 0, h / 2 - 13); }
    if (d.rank) { const sx = w / 2 - 10, sy = -h / 2 + 10; ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 3; circ(sx, sy, 7.5); ctx.fillStyle = d.rank === 'Legend' ? '#d9a21e' : d.rank === 'Paragon' ? '#8b62d1' : '#b5352f'; ctx.fill(); ctx.restore(); ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.font = `900 8.5px ${BODY}`; ctx.fillText('★', sx, sy + 0.5); }
    if (u.flash && scene.tc - u.flash < 0.1) { ctx.fillStyle = 'rgba(255,255,255,.6)'; rr(-w / 2, -h / 2, w, h, 8); ctx.fill(); }
    if (u.stunWhy === 'web' && scene.tc < u.stunUntil) drawWeb(44);
    ctx.restore();
  }
  // a sword for melee words, a quill staff with a floating orb for mystic (ranged) words
  function drawArm(u, d, w, h, lp, lunging) {
    const side = 1; // hand on the right edge: toward the ink in landscape, and visible in portrait
    const hx = side * (w / 2 + 5), hy = 8;
    ctx.strokeStyle = '#231a12'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(w / 2 - 2, 2); ctx.quadraticCurveTo(w / 2 + 4, 10, hx, hy); ctx.stroke();
    ctx.save(); ctx.translate(hx, hy);
    if (!d.ranged) {
      const swing = lunging ? Math.sin(lp * Math.PI) * 1.5 : 0;
      ctx.rotate(0.28 + swing + Math.sin(scene.T * 2 + u.phase) * 0.04);
      ctx.fillStyle = lgrad(-3, 0, 3, 0, ['#f4f6fa', '#9aa3b2']); ctx.beginPath(); ctx.moveTo(-3, -6); ctx.lineTo(3, -6); ctx.lineTo(2.5, -38); ctx.lineTo(0, -44); ctx.lineTo(-2.5, -38); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(40,40,50,.6)'; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(0, -38); ctx.stroke();
      ctx.fillStyle = '#c9a43c'; rr(-8, -8, 16, 4, 2); ctx.fill();
      ctx.fillStyle = '#5a3a20'; ctx.fillRect(-2, -4, 4, 9); ctx.fillStyle = '#c9a43c'; circ(0, 6.5, 2.6); ctx.fill();
      if (lunging && lp > 0.2 && lp < 0.8) { ctx.strokeStyle = 'rgba(255,255,240,.55)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 40, -Math.PI / 2 - 0.9, -Math.PI / 2 + 0.1); ctx.stroke(); }
    } else {
      ctx.rotate(0.12 + Math.sin(scene.T * 1.7 + u.phase) * 0.05);
      ctx.strokeStyle = '#4a3a63'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 18); ctx.lineTo(0, -30); ctx.stroke();
      ctx.fillStyle = '#efe7ff'; ctx.beginPath(); ctx.moveTo(0, -26); ctx.quadraticCurveTo(10, -38, 3, -52); ctx.quadraticCurveTo(-2, -40, 0, -26); ctx.fill();
      ctx.strokeStyle = 'rgba(120,90,180,.6)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(0, -27); ctx.quadraticCurveTo(4, -38, 3, -50); ctx.stroke();
      const oy = -58 + Math.sin(scene.T * 3 + u.phase) * 3, pulse = lunging ? 1.5 : 1;
      const g = ctx.createRadialGradient(0, oy, 1, 0, oy, 12 * pulse); g.addColorStop(0, '#fff8e0'); g.addColorStop(0.35, '#c89bff'); g.addColorStop(1, 'rgba(140,90,230,0)'); ctx.fillStyle = g; circ(0, oy, 12 * pulse); ctx.fill();
    }
    ctx.restore();
  }
  function drawBars(u, x, y, k) {
    const w = 66 * Math.max(0.8, k), h = 9, bx = x - w / 2, by = y;
    rr(bx, by, w, h, 4); ctx.fillStyle = 'rgba(20,16,28,.85)'; ctx.fill();
    const tot = Math.max(u.maxHp, u.hp + u.shield);
    const hw = w * Math.max(0, u.hp) / tot;
    if (hw > 0) { rr(bx, by, Math.max(4, hw), h, 4); ctx.fillStyle = u.side === 'p' ? lgrad(0, by, 0, by + h, ['#86e6a8', '#3fae6c']) : lgrad(0, by, 0, by + h, ['#ff8a76', '#c8402f']); ctx.fill(); }
    if (u.shield > 0) { ctx.fillStyle = '#a9d4ff'; ctx.fillRect(bx + hw, by + 1, Math.min(w - hw, w * u.shield / tot), h - 2); }
    ctx.font = `700 9.5px ${BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(Math.max(0, Math.ceil(u.hp)) + (u.shield > 0 ? '+' + u.shield : ''), x, by + h / 2 + 0.5);
    const ax = bx - 3, ay = by + h / 2;
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(Math.PI / 4); ctx.fillStyle = '#ff8a3c'; ctx.fillRect(-8, -8, 16, 16); ctx.strokeStyle = '#2a140a'; ctx.lineWidth = 1; ctx.strokeRect(-8, -8, 16, 16); ctx.restore();
    ctx.fillStyle = '#24130a'; ctx.font = `800 10px ${BODY}`; ctx.fillText(String(u.atk), ax, ay + 0.5);
    let sx = x + w / 2 - 4;
    if (u.poison > 0) { ctx.fillStyle = '#8be07a'; circ(sx, by - 6, 4); ctx.fill(); sx -= 10; }
    if (u.ward > 0) { ctx.strokeStyle = '#a9d4ff'; ctx.lineWidth = 2; circ(sx, by - 6, 4); ctx.stroke(); sx -= 10; }
  }

  // ---------- backdrops ----------
  const BG = {};
  function bgCanvas() { if (typeof document === 'undefined' || !document.createElement) return null; try { return document.createElement('canvas'); } catch (e) { return null; } }
  function paintBackdrop(c, act, W, H, portrait) {
    const g0 = c;
    const floorY = portrait ? H * 0.2 : H * 0.48;
    let seed = 11 + act * 17; const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    const L = (x0, y0, x1, y1, stops) => { const g = g0.createLinearGradient(x0, y0, x1, y1); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; };
    const fy = t => floorY + (H - floorY) * Math.pow(t, 1.7); // perspective rows
    const fx = (xb, t) => W / 2 + (xb - W / 2) * (0.3 + 0.7 * t); // a floor line that ends at xb on the bottom edge
    // ----- back wall -----
    if (act === 0) {
      g0.fillStyle = L(0, 0, 0, floorY, ['#2e2118', '#1a120c']); g0.fillRect(0, 0, W, floorY);
      // wallpaper stripes
      g0.fillStyle = 'rgba(255,220,170,.025)'; for (let x = 0; x < W; x += 28) g0.fillRect(x, 0, 12, floorY);
      // a big ruled page pinned to the wall
      g0.save(); g0.translate(W / 2, floorY * 0.52); g0.rotate(-0.025);
      const pw = Math.min(W * 0.78, 560), ph = floorY * 0.82;
      g0.fillStyle = 'rgba(0,0,0,.35)'; g0.fillRect(-pw / 2 + 6, -ph / 2 + 8, pw, ph);
      g0.fillStyle = L(0, -ph / 2, 0, ph / 2, ['rgba(222,205,170,.24)', 'rgba(190,168,128,.16)']); g0.fillRect(-pw / 2, -ph / 2, pw, ph);
      g0.strokeStyle = 'rgba(110,150,210,.18)'; g0.lineWidth = 1; for (let y = -ph / 2 + 22; y < ph / 2; y += 15) { g0.beginPath(); g0.moveTo(-pw / 2, y); g0.lineTo(pw / 2, y); g0.stroke(); }
      g0.strokeStyle = 'rgba(220,80,80,.28)'; g0.lineWidth = 2; g0.beginPath(); g0.moveTo(-pw * 0.38, -ph / 2); g0.lineTo(-pw * 0.38, ph / 2); g0.stroke();
      g0.fillStyle = 'rgba(30,20,40,.2)'; for (let i = 0; i < 4; i++) { g0.beginPath(); g0.ellipse(-pw * 0.15 + i * pw * 0.17, -ph * 0.05 + (i % 2) * ph * 0.2, 14 + i * 4, 9 + i * 2, i, 0, 7); g0.fill(); }
      g0.fillStyle = '#b33a2f'; for (const s of [-1, 1]) { g0.beginPath(); g0.arc(s * pw * 0.44, -ph / 2 + 8, 4, 0, 7); g0.fill(); }
      g0.restore();
    } else if (act === 1) {
      g0.fillStyle = L(0, 0, 0, floorY, ['#152230', '#0b131b']); g0.fillRect(0, 0, W, floorY);
      const cols = ['#6a2a2a', '#2a4a5e', '#5a4418', '#2a4e2e', '#43305a', '#6e5a3a', '#7a6a50'];
      const shelves = portrait ? 2 : 3, top = 10, sh = (floorY - top) / shelves;
      for (let shelf = 0; shelf < shelves; shelf++) {
        const sy = top + shelf * sh, bh0 = sh - 8;
        let x = 0; while (x < W) { const bw = 7 + rnd() * 10, bh = bh0 * (0.62 + rnd() * 0.36); const lean = rnd() < 0.05;
          g0.save(); g0.translate(x, sy + bh0); if (lean) g0.rotate(-0.18);
          g0.fillStyle = cols[Math.floor(rnd() * cols.length)]; g0.globalAlpha = 0.6; g0.fillRect(0, -bh, bw - 1, bh);
          g0.globalAlpha = 0.3; g0.fillStyle = '#e8c766'; g0.fillRect(1, -bh + 4, bw - 3, 2); g0.fillRect(1, -10, bw - 3, 1.5);
          g0.globalAlpha = 0.25; g0.fillStyle = '#000'; g0.fillRect(bw - 3, -bh, 2, bh); g0.restore();
          x += bw + (rnd() < 0.07 ? 16 : 0); }
        g0.globalAlpha = 1; g0.fillStyle = L(0, sy + bh0, 0, sy + bh0 + 7, ['#4a321c', '#22160c']); g0.fillRect(0, sy + bh0, W, 7);
      }
      g0.fillStyle = 'rgba(5,10,16,.42)'; g0.fillRect(0, 0, W, floorY);
      // tall windows of moonlight
      for (const wx of portrait ? [W / 2] : [W * 0.3, W * 0.7]) { g0.fillStyle = 'rgba(150,200,255,.06)'; g0.beginPath(); g0.moveTo(wx - 30, 0); g0.lineTo(wx + 30, 0); g0.lineTo(wx + 90, floorY); g0.lineTo(wx - 10, floorY); g0.closePath(); g0.fill(); }
    } else {
      g0.fillStyle = L(0, 0, 0, floorY, ['#1d0b0f', '#0c0507']); g0.fillRect(0, 0, W, floorY);
      g0.fillStyle = 'rgba(230,220,210,.06)'; g0.fillRect(W * 0.08, 10, W * 0.84, floorY - 16);
      for (let y = 20; y < floorY - 14; y += 12) { let x = W * 0.1; while (x < W * 0.88) { const len = 20 + rnd() * 70; g0.fillStyle = rnd() < 0.45 ? 'rgba(0,0,0,.78)' : 'rgba(220,210,200,.09)'; g0.fillRect(x, y, Math.min(len, W * 0.9 - x), 7); x += len + 6; } }
      // hanging red banners
      for (const bx of portrait ? [16, W - 16] : [26, W - 26]) { g0.fillStyle = L(bx - 14, 0, bx + 14, 0, ['#5a0c12', '#8a1620', '#5a0c12']); g0.beginPath(); g0.moveTo(bx - 14, 0); g0.lineTo(bx + 14, 0); g0.lineTo(bx + 14, floorY * 0.8); g0.lineTo(bx, floorY * 0.72); g0.lineTo(bx - 14, floorY * 0.8); g0.closePath(); g0.fill(); g0.fillStyle = '#0a0506'; g0.fillRect(bx - 9, floorY * 0.25, 18, 6); }
    }
    // ----- baseboard -----
    g0.fillStyle = act === 0 ? '#3a2616' : act === 1 ? '#2a1d12' : '#1a0a0c'; g0.fillRect(0, floorY - 6, W, 8);
    g0.fillStyle = 'rgba(255,255,255,.06)'; g0.fillRect(0, floorY - 6, W, 1);
    // ----- floor -----
    if (act === 0) {
      // a wooden desk top in perspective
      g0.fillStyle = L(0, floorY, 0, H, ['#5a3b22', '#3a2414', '#24160c']); g0.fillRect(0, floorY + 2, W, H - floorY);
      for (let i = 0; i < 9; i++) { const t0 = i / 9, t1 = (i + 1) / 9, y0 = fy(t0), y1 = fy(t1); g0.fillStyle = i % 2 ? 'rgba(0,0,0,.08)' : 'rgba(255,200,140,.035)'; g0.fillRect(0, y0, W, y1 - y0); g0.fillStyle = 'rgba(0,0,0,.35)'; g0.fillRect(0, y1 - 1, W, 1.2);
        g0.strokeStyle = 'rgba(255,210,160,.05)'; g0.lineWidth = 1; for (let n = 0; n < 3; n++) { const gy = y0 + (y1 - y0) * (0.25 + n * 0.25); g0.beginPath(); g0.moveTo(0, gy); for (let x = 0; x <= W; x += 40) g0.lineTo(x, gy + Math.sin(x * 0.02 + i * 3 + n) * (y1 - y0) * 0.12); g0.stroke(); }
        const knots = Math.floor(rnd() * 2); for (let n = 0; n < knots; n++) { g0.fillStyle = 'rgba(30,15,5,.25)'; g0.beginPath(); g0.ellipse(rnd() * W, (y0 + y1) / 2, 8 + rnd() * 10, Math.max(1.5, (y1 - y0) * 0.22), 0, 0, 7); g0.fill(); } }
      // props on the desk: an ink bottle and a resting quill, kept to the edges
      if (!portrait) {
        const ix = W * 0.06, iy = floorY + 12;
        g0.fillStyle = 'rgba(0,0,0,.35)'; g0.beginPath(); g0.ellipse(ix, iy + 2, 18, 4, 0, 0, 7); g0.fill();
        g0.fillStyle = L(ix - 14, 0, ix + 14, 0, ['#141024', '#2e2850', '#141024']); g0.beginPath(); g0.moveTo(ix - 14, iy); g0.lineTo(ix - 14, iy - 22); g0.quadraticCurveTo(ix - 14, iy - 28, ix - 6, iy - 30); g0.lineTo(ix - 6, iy - 38); g0.lineTo(ix + 6, iy - 38); g0.lineTo(ix + 6, iy - 30); g0.quadraticCurveTo(ix + 14, iy - 28, ix + 14, iy - 22); g0.lineTo(ix + 14, iy); g0.closePath(); g0.fill();
        g0.fillStyle = '#d9c9a0'; g0.fillRect(ix - 10, iy - 18, 20, 9); g0.fillStyle = '#2a2030'; g0.fillRect(ix - 6, iy - 15, 12, 2);
        g0.fillStyle = 'rgba(255,255,255,.18)'; g0.fillRect(ix - 11, iy - 26, 3, 20);
        const qx = W * 0.94, qy = floorY + 14; g0.save(); g0.translate(qx, qy); g0.rotate(-0.25);
        g0.fillStyle = '#e8e0cc'; g0.beginPath(); g0.moveTo(-34, 0); g0.quadraticCurveTo(-6, -14, 22, -6); g0.quadraticCurveTo(-4, -2, -34, 0); g0.fill(); g0.strokeStyle = 'rgba(120,100,70,.6)'; g0.lineWidth = 1; g0.beginPath(); g0.moveTo(-34, 0); g0.lineTo(22, -6); g0.stroke(); g0.restore();
      }
    } else if (act === 1) {
      // checkered stone floor with a long rug down the middle
      g0.fillStyle = '#1b2228'; g0.fillRect(0, floorY + 2, W, H - floorY);
      const rows = 8, colsN = 18;
      for (let i = 0; i < rows; i++) { const t0 = i / rows, t1 = (i + 1) / rows, y0 = fy(t0), y1 = fy(t1);
        for (let j = -colsN; j < colsN; j++) { const xb0 = W / 2 + j * 70, xb1 = xb0 + 70; if ((i + j) % 2 === 0) continue;
          g0.fillStyle = 'rgba(210,220,230,.05)'; g0.beginPath(); g0.moveTo(fx(xb0, t0), y0); g0.lineTo(fx(xb1, t0), y0); g0.lineTo(fx(xb1, t1), y1); g0.lineTo(fx(xb0, t1), y1); g0.closePath(); g0.fill(); } }
      const r0 = 0.12, r1 = portrait ? 0.95 : 0.88, ry0 = fy(r0), ry1 = fy(r1), inset = portrait ? 12 : 40;
      g0.fillStyle = 'rgba(0,0,0,.3)'; g0.fillRect(inset - 3, ry0 + 4, W - inset * 2 + 6, ry1 - ry0);
      g0.fillStyle = L(0, ry0, 0, ry1, ['#4a1a1e', '#6a2228', '#4a1a1e']); g0.fillRect(inset, ry0, W - inset * 2, ry1 - ry0);
      g0.strokeStyle = 'rgba(232,199,102,.45)'; g0.lineWidth = 2; g0.strokeRect(inset + 8, ry0 + 5, W - inset * 2 - 16, ry1 - ry0 - 10);
      g0.strokeStyle = 'rgba(232,199,102,.2)'; g0.lineWidth = 1; g0.strokeRect(inset + 14, ry0 + 10, W - inset * 2 - 28, ry1 - ry0 - 20);
      g0.fillStyle = 'rgba(232,199,102,.12)'; for (let x = inset + 30; x < W - inset - 20; x += 46) { g0.beginPath(); g0.moveTo(x, (ry0 + ry1) / 2 - 8); g0.lineTo(x + 8, (ry0 + ry1) / 2); g0.lineTo(x, (ry0 + ry1) / 2 + 8); g0.lineTo(x - 8, (ry0 + ry1) / 2); g0.fill(); }
      g0.strokeStyle = 'rgba(220,200,160,.35)'; g0.lineWidth = 1; for (const ex of [inset, W - inset]) for (let y = ry0 + 2; y < ry1; y += 4) { g0.beginPath(); g0.moveTo(ex, y); g0.lineTo(ex + (ex === inset ? -6 : 6), y + 1); g0.stroke(); }
    } else {
      // polished black tiles with glowing red seams
      g0.fillStyle = L(0, floorY, 0, H, ['#120709', '#070304']); g0.fillRect(0, floorY + 2, W, H - floorY);
      const rows = 7;
      g0.strokeStyle = 'rgba(255,40,50,.22)'; g0.lineWidth = 1.2;
      for (let i = 1; i <= rows; i++) { const y = fy(i / rows); g0.beginPath(); g0.moveTo(0, y); g0.lineTo(W, y); g0.stroke(); }
      for (let j = -12; j <= 12; j++) { const xb = W / 2 + j * 90; g0.beginPath(); g0.moveTo(fx(xb, 0), floorY); g0.lineTo(xb, H); g0.stroke(); }
      // reflection of the wall glow
      g0.fillStyle = L(0, floorY, 0, floorY + (H - floorY) * 0.5, ['rgba(255,60,60,.08)', 'rgba(255,60,60,0)']); g0.fillRect(0, floorY, W, (H - floorY) * 0.5);
      g0.fillStyle = 'rgba(0,0,0,.5)'; for (let i = 0; i < 4; i++) { const x = rnd() * W, y = fy(0.3 + rnd() * 0.6); g0.beginPath(); g0.ellipse(x, y, 20 + rnd() * 30, 4 + rnd() * 3, 0, 0, 7); g0.fill(); }
    }
    // soft light pooled where the fight happens
    const pool = g0.createRadialGradient(W / 2, portrait ? H * 0.55 : floorY + (H - floorY) * 0.45, 10, W / 2, portrait ? H * 0.55 : floorY + (H - floorY) * 0.45, W * 0.55);
    pool.addColorStop(0, act === 0 ? 'rgba(255,190,110,.1)' : act === 1 ? 'rgba(160,200,255,.07)' : 'rgba(255,60,60,.07)'); pool.addColorStop(1, 'rgba(0,0,0,0)'); g0.fillStyle = pool; g0.fillRect(0, 0, W, H);
    // vignette
    const v = g0.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.62)'); g0.fillStyle = v; g0.fillRect(0, 0, W, H);
  }
  // a wall sconce with a dripping candle and a flickering two-layer flame
  function drawCandle(cx, fy) {
    const f = 0.8 + 0.2 * Math.sin(scene.T * 7 + cx) * Math.sin(scene.T * 3.3 + cx * 0.1), sway = Math.sin(scene.T * 2.3 + cx) * 1.5;
    const g = ctx.createRadialGradient(cx, fy, 2, cx, fy, 160 * f); g.addColorStop(0, 'rgba(255,190,100,.3)'); g.addColorStop(0.4, 'rgba(255,160,70,.1)'); g.addColorStop(1, 'rgba(255,150,60,0)'); ctx.fillStyle = g; ctx.fillRect(cx - 170, fy - 170, 340, 340);
    const top = fy + 9;
    ctx.strokeStyle = '#6b4a22'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx + (cx < LY.W / 2 ? -26 : 26), top + 50); ctx.quadraticCurveTo(cx, top + 52, cx, top + 40); ctx.stroke();
    ctx.fillStyle = lgrad(cx - 14, 0, cx + 14, 0, ['#7a5524', '#e0b55a', '#7a5524']); ell(cx, top + 38, 14, 4); ctx.fill();
    ctx.fillStyle = lgrad(cx - 6, 0, cx + 6, 0, ['#d8cbae', '#f6eedb', '#cdbf9f']); ctx.fillRect(cx - 6, top, 12, 37);
    ctx.fillStyle = '#f6eedb'; ell(cx, top, 6, 2); ctx.fill(); ell(cx - 4, top + 7, 1.8, 5); ctx.fill(); ell(cx + 3.5, top + 11, 1.6, 7); ctx.fill();
    ctx.strokeStyle = '#2a1d12'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(cx, top); ctx.lineTo(cx + sway * 0.3, top - 4); ctx.stroke();
    ctx.save(); ctx.translate(cx + sway * 0.3, top - 3);
    ctx.fillStyle = 'rgba(255,150,50,.85)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-5.5, -6 * f, sway, -16 * f); ctx.quadraticCurveTo(5.5, -6 * f, 0, 0); ctx.fill();
    ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.moveTo(0, -1); ctx.quadraticCurveTo(-2.6, -5 * f, sway * 0.6, -10 * f); ctx.quadraticCurveTo(2.6, -5 * f, 0, -1); ctx.fill();
    ctx.restore();
  }
  function drawBackdrop() {
    const W = LY.W, H = LY.H, act = scene.act;
    const key = act + '|' + W + '|' + H;
    if (!BG[key]) { const c = bgCanvas(); if (c && c.getContext) { c.width = W; c.height = H; const g = c.getContext('2d'); if (g && g.fillRect) { paintBackdrop(g, act, W, H, LY.portrait); BG[key] = c; } } }
    if (BG[key]) ctx.drawImage(BG[key], 0, 0, W, H); else paintBackdrop(ctx, act, W, H, LY.portrait);
    // live light
    if (act === 0) { for (const cx of [26, W - 26]) drawCandle(cx, LY.portrait ? 40 : 60); }
    if (act === 1) { const g = ctx.createRadialGradient(W / 2, 0, 10, W / 2, 0, H * 0.9); g.addColorStop(0, 'rgba(160,210,255,.13)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
    if (act === 2) { const p = 0.5 + 0.5 * Math.sin(scene.T * 1.5); ctx.fillStyle = `rgba(160,10,20,${0.05 + 0.06 * p})`; ctx.fillRect(0, 0, W, H); }
    // ambient particles
    if (!reduceMotion) {
      while (scene.amb.length < 26) scene.amb.push({ x: Math.random() * W, y: Math.random() * H, v: 6 + Math.random() * 14, s: 0.8 + Math.random() * 1.6, ph: Math.random() * 6 });
      for (const p of scene.amb) {
        if (act === 2) { p.y += p.v * 0.03; p.x += Math.sin(scene.T + p.ph) * 0.2; if (p.y > H) { p.y = -4; p.x = Math.random() * W; } ctx.fillStyle = 'rgba(200,170,170,.35)'; }
        else if (act === 1) { p.y -= p.v * 0.008; p.x += Math.sin(scene.T * 0.5 + p.ph) * 0.15; if (p.y < 0) { p.y = H; p.x = Math.random() * W; } ctx.fillStyle = 'rgba(230,230,200,.3)'; }
        else { p.y -= p.v * 0.02; p.x += Math.sin(scene.T + p.ph) * 0.3; if (p.y < 0) { p.y = H; p.x = Math.random() * W; } ctx.fillStyle = 'rgba(255,170,80,.45)'; }
        circ(p.x, p.y, p.s); ctx.fill();
      }
    }
    if (scene.flood) { const fh = 18 + 6 * Math.sin(scene.T * 2); ctx.fillStyle = 'rgba(20,24,70,.55)'; ctx.beginPath(); ctx.moveTo(0, LY.H); for (let x = 0; x <= W; x += 20) ctx.lineTo(x, LY.H - fh - 5 * Math.sin(scene.T * 3 + x * 0.05)); ctx.lineTo(W, LY.H); ctx.fill(); }
  }

  // ---------- frame ----------
  let lastT = 0;
  function frame(now) {
    const rdt = Math.min(0.05, (now - (lastT || now)) / 1000); lastT = now;
    scene.T += rdt;
    if (scene.playing) {
      if (scene.hold > 0) scene.hold -= rdt;
      else scene.tc += rdt * (scene.demo ? 1 : scene.speed);
      while (scene.qi < scene.q.length && scene.q[scene.qi].at <= scene.tc) apply(scene.q[scene.qi++]);
      if (!scene.demo && scene.done && scene.tc >= scene.endT + 0.7 && !scene.shownEnd) { scene.shownEnd = true; if (onDone) onDone(); }
      if (scene.demo && scene.done && scene.tc > scene.endT + 2.5 && demoNext) demoNext();
    }
    try { draw(rdt); } catch (e) { /* keep animating even if one frame fails */ }
    if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(frame);
  }
  function draw(rdt) {
    resize();
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.save();
    if (scene.shake > 0) { const s = scene.shake; ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s); scene.shake = Math.max(0, s - rdt * 30); }
    drawBackdrop();
    // decals
    scene.decals = scene.decals.filter(dc => scene.tc - dc.t0 < 8 || !scene.playing);
    for (const dc of scene.decals) { ctx.globalAlpha = Math.max(0, 0.75 - (scene.tc - dc.t0) / 10); ctx.fillStyle = dc.col; ell(dc.x, dc.y, dc.r * 1.6, dc.r * 0.45); ctx.fill(); if (dc.big) { for (let i = 0; i < 5; i++) { ell(dc.x + Math.cos(i * 1.3) * dc.r * 1.9, dc.y + Math.sin(i * 1.3) * dc.r * 0.5, dc.r * 0.25, dc.r * 0.1); ctx.fill(); } } }
    ctx.globalAlpha = 1;
    // empty slots and ghost
    const pN = sideCount('p');
    const pAlive = scene.units.filter(u => u.side === 'p' && u.alive).length;
    for (let i = 0; i < scene.empty; i++) {
      const p = slotPos('p', pAlive + (scene.ghost ? 1 : 0) + i, pN);
      ctx.save(); ctx.translate(p.x, p.y); ctx.scale(p.k, p.k); ctx.setLineDash([5, 5]); ctx.strokeStyle = 'rgba(243,234,215,.25)'; ctx.lineWidth = 1.5; rr(-37, -41, 74, 82, 9); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = 'rgba(243,234,215,.3)'; ctx.font = `600 10px ${BODY}`; ctx.textAlign = 'center'; ctx.fillText('empty', 0, 4); ctx.restore();
    }
    if (scene.ghost) { const p = slotPos('p', pAlive, pN); const gu = mkUnit(scene.ghost, 'p', 99, 999); drawWord(gu, p.x, p.y, 0.5 + 0.1 * Math.sin(scene.T * 4), p.k); }
    // move units toward slots
    for (const u of scene.units) {
      const tp = slotPos(u.side, u.slot, sideCount(u.side));
      const kk = Math.min(1, rdt * 8); u.x += (tp.x - u.x) * kk; u.y += (tp.y - u.y) * kk; u.k += (tp.k - u.k) * kk;
    }
    // links between adjacent linked words
    const ps = scene.units.filter(u => u.side === 'p' && u.alive).sort((a, b) => a.slot - b.slot);
    for (let i = 0; i + 1 < ps.length; i++) {
      const a = ps[i], b = ps[i + 1]; const wa = a.def.word || '', wb = b.def.word || '';
      if (wa && wb && wa[wa.length - 1] === wb[0]) drawChain(a, b);
    }
    if (scene.ghost && ps.length) { const last = ps[ps.length - 1]; const p = slotPos('p', pAlive, pN); const wa = last.def.word || '', wb = scene.ghost.word || ''; if (wa && wb && wa[wa.length - 1] === wb[0]) drawChain(last, { x: p.x, y: p.y, k: p.k }, true); }
    const order = scene.units.slice().sort((a, b) => a.y - b.y || (a.side === 'p' ? -1 : 1));
    for (const u of order) {
      if (!u.alive) { u.fade = Math.max(0, u.fade - rdt * 3); if (u.fade <= 0) continue; }
      let ox = 0, oy = 0;
      if (u.lunge >= 0) { const p = (scene.tc - u.lunge) / 0.28; if (p >= 1 || p < 0) u.lunge = -1; else { const dir = toward(u.side); const m = Math.sin(Math.PI * p) * 26 * (p < 0.5 ? 1 : 1); ox = dir.x * m; oy = dir.y * m; } }
      if (scene.tc - u.cast < 0.3 && scene.playing) { ox += (Math.random() - 0.5) * 3; }
      oy += Math.sin(scene.T * 2 + u.phase) * (u.side === 'p' ? 1.5 : 1);
      if (u.flash && scene.tc - u.flash < 0.12) { const d = toward(u.side); ox -= d.x * 4; oy -= d.y * 4; }
      const x = u.x + ox, y = u.y + oy;
      if (u.def.kind === 'word') drawWord(u, x, y, u.fade, u.k); else drawFoe(u, x, y, u.fade, u.k);
      if (u.alive) {
        const R = u.def.kind === 'word' ? 52 : FOE_R(u.def);
        ctx.save(); ctx.globalAlpha = u.fade; drawBars(u, u.x, u.y + (R + 8) * u.k, u.k); ctx.restore();
        if (scene.tc < u.stunUntil && u.stunWhy !== 'web') { ctx.fillStyle = u.stunWhy === 'hush' ? '#d8c8ff' : '#ffe066'; for (let i = 0; i < 3; i++) { const a = scene.T * 5 + i * 2.1; circ(x + Math.cos(a) * 16, y - (R + 4) * u.k + Math.sin(a) * 4, 2.5); ctx.fill(); } }
        if (u.poison > 0 && Math.random() < 0.15) scene.parts.push({ k: 'mote', x: x + (Math.random() - 0.5) * 30, y: y, vx: 0, vy: -30, t0: scene.tc, life: 0.6, col: '#8be07a' });
      }
    }
    // effects
    scene.fx = scene.fx.filter(f => scene.tc - f.t0 < f.dur);
    for (const f of scene.fx) {
      const p = (scene.tc - f.t0) / f.dur; if (p < 0) continue;
      if (f.k === 'proj') {
        const fw = f.from.def.kind === 'word', fx0 = f.from.x + (fw ? (f.from.side === 'e' && !LY.portrait ? -46 : 46) * f.from.k : 0), fy0 = f.from.y - (fw ? 50 * f.from.k : 0);
        const x = fx0 + (f.to.x - fx0) * p, y = fy0 + (f.to.y - fy0) * p - Math.sin(Math.PI * p) * 34;
        for (let i = 1; i <= 4; i++) { const q = Math.max(0, p - i * 0.06); const tx = fx0 + (f.to.x - fx0) * q, ty = fy0 + (f.to.y - fy0) * q - Math.sin(Math.PI * q) * 34; ctx.globalAlpha = 0.5 - i * 0.1; ctx.fillStyle = f.col; circ(tx, ty, 5 - i); ctx.fill(); }
        ctx.globalAlpha = 1; const g = ctx.createRadialGradient(x, y, 0, x, y, f.crit ? 12 : 9); g.addColorStop(0, '#fff'); g.addColorStop(0.4, f.col); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; circ(x, y, f.crit ? 12 : 9); ctx.fill();
      }
      if (f.k === 'slash') { ctx.save(); ctx.translate(f.x, f.y); ctx.scale(f.s, f.s); ctx.rotate(Math.atan2(f.dir.y, f.dir.x) - 0.6); ctx.strokeStyle = f.crit ? '#ffe066' : '#fff7e0'; ctx.globalAlpha = 1 - p; ctx.lineWidth = f.crit ? 6 : 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(-18, 0, 30, -0.9 + p * 0.5, 0.9 * p + 0.2); ctx.stroke(); ctx.restore(); }
      if (f.k === 'claw') { ctx.save(); ctx.translate(f.x, f.y); ctx.scale(f.s, f.s); ctx.strokeStyle = f.crit ? '#ffd23f' : '#ff5c5c'; ctx.globalAlpha = 1 - p; ctx.lineWidth = 3; ctx.lineCap = 'round'; for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(-14 + i * 9, -18); ctx.lineTo(-14 + i * 9 + 16 * Math.min(1, p * 2), 14 * Math.min(1, p * 2) - 10); ctx.stroke(); } ctx.restore(); }
      if (f.k === 'ring') { ctx.strokeStyle = f.col; ctx.globalAlpha = 1 - p; ctx.lineWidth = f.w || 4; circ(f.x, f.y, 10 + p * 150); ctx.stroke(); ctx.globalAlpha = 1; }
      if (f.k === 'wave') { ctx.strokeStyle = f.col; for (let i = 0; i < 3; i++) { const q = p - i * 0.15; if (q <= 0) continue; ctx.globalAlpha = Math.max(0, 1 - q) * 0.7; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(f.x, f.y, 20 + q * 380, 0, Math.PI * 2); ctx.stroke(); } ctx.globalAlpha = 1; }
      if (f.k === 'swirl') { ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(p * 8); ctx.strokeStyle = f.col; ctx.globalAlpha = 1 - p; ctx.lineWidth = 3; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 0, 20 + i * 12, i, i + 2.2); ctx.stroke(); } ctx.restore(); }
      if (f.k === 'web') { const x = f.from.x + (f.to.x - f.from.x) * p, y = f.from.y + (f.to.y - f.from.y) * p; ctx.strokeStyle = 'rgba(240,236,225,.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(f.from.x, f.from.y); ctx.lineTo(x, y); ctx.stroke(); circ(x, y, 6); ctx.stroke(); }
      if (f.k === 'beam') { ctx.save(); ctx.globalAlpha = 1 - p; ctx.strokeStyle = '#0a0a0c'; ctx.lineWidth = 16 * (1 - p) + 4; ctx.beginPath(); ctx.moveTo(f.from.x, f.from.y - 20); ctx.lineTo(f.to.x, f.to.y); ctx.stroke(); ctx.strokeStyle = '#ff3030'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore(); }
      if (f.k === 'impact') {
        ctx.save(); ctx.translate(f.x, f.y); ctx.scale(f.s, f.s); ctx.rotate(f.rot);
        const r = (f.crit ? 30 : 20) * (0.5 + p * 0.8); ctx.globalAlpha = 1 - p * p;
        ctx.fillStyle = f.crit ? '#fff6c2' : '#ffffff'; ctx.beginPath();
        for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, rr2 = i % 2 ? r * 0.38 : r * (i % 4 ? 0.8 : 1); i ? ctx.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2) : ctx.moveTo(Math.cos(a) * rr2, Math.sin(a) * rr2); }
        ctx.closePath(); ctx.fill(); ctx.strokeStyle = f.col; ctx.lineWidth = 2; ctx.stroke();
        if (f.crit) { ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.6); g.addColorStop(0, 'rgba(255,230,140,.6)'); g.addColorStop(1, 'rgba(255,200,80,0)'); ctx.fillStyle = g; circ(0, 0, r * 1.6); ctx.fill(); }
        ctx.restore();
      }
      if (f.k === 'bubble') { ctx.strokeStyle = 'rgba(169,212,255,.8)'; ctx.globalAlpha = 1 - p; ctx.lineWidth = 3; circ(f.u.x, f.u.y, 44 * f.u.k); ctx.stroke(); ctx.globalAlpha = 1; }
    }
    // particles
    scene.parts = scene.parts.filter(q => scene.tc - q.t0 < q.life);
    for (const q of scene.parts) {
      const t = scene.tc - q.t0; ctx.globalAlpha = Math.max(0, 1 - t / q.life);
      const x = q.x + q.vx * t, y = q.y + q.vy * t + (q.k === 'mote' ? 0 : 300 * t * t);
      if (q.k === 'letter') { ctx.save(); ctx.translate(x, y); ctx.rotate(q.rot * t); ctx.fillStyle = '#efe1c1'; rr(-9, -10, 18, 20, 3); ctx.fill(); ctx.fillStyle = '#2b2016'; ctx.font = `900 13px ${DISP}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(q.c, 0, 1); ctx.restore(); }
      else if (q.k === 'blob') { ctx.fillStyle = q.col; circ(x, y, q.r); ctx.fill(); }
      else if (q.k === 'spark') { ctx.strokeStyle = q.col; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - q.vx * 0.03, y - q.vy * 0.03); ctx.stroke(); }
      else { ctx.fillStyle = q.col; circ(x, y, 2); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    // floating numbers
    scene.texts = scene.texts.filter(s => scene.tc - s.t0 < 1);
    for (const s of scene.texts) {
      const t = scene.tc - s.t0; const pop = t < 0.12 ? 1 + (0.12 - t) * 4 : 1;
      ctx.globalAlpha = Math.max(0, 1 - Math.max(0, t - 0.5) / 0.5); ctx.fillStyle = s.color; ctx.font = `900 ${Math.round((s.big ? 19 : 14) * pop)}px ${BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 3.5; ctx.strokeText(s.text, s.x, s.y - t * 34); ctx.fillText(s.text, s.x, s.y - t * 34);
    }
    ctx.globalAlpha = 1;
    if (scene.playing && scene.done && scene.tc > scene.endT + 0.2) {
      const p = Math.min(1, (scene.tc - scene.endT - 0.2) / 0.4);
      const win = scene.winner === 'p';
      ctx.globalAlpha = p; ctx.fillStyle = 'rgba(8,8,14,.6)'; ctx.fillRect(0, LY.H / 2 - 38, LY.W, 76);
      ctx.fillStyle = win ? '#86e6a8' : '#ff6b6b'; ctx.font = `900 ${LY.portrait ? 36 : 48}px ${DISP}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const sc = 1 + (1 - p) * 0.3; ctx.save(); ctx.translate(LY.W / 2, LY.H / 2 + 2); ctx.scale(sc, sc);
      ctx.fillText(scene.demo ? (win ? 'Words win' : 'Ink wins') : win ? 'VICTORY' : 'DEFEAT', 0, 0); ctx.restore(); ctx.globalAlpha = 1;
    }
    if (scene.playing && scene.tc < 0 && !scene.demo) { const p = 1 + scene.tc * 2; ctx.globalAlpha = Math.max(0, Math.min(1, p + 1)); ctx.fillStyle = '#f3ead7'; ctx.font = `900 ${34}px ${DISP}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Fight!', LY.W / 2, 42); ctx.globalAlpha = 1; }
    ctx.restore();
  }
  function drawChain(a, b, ghost) {
    const n = 5; ctx.save(); ctx.globalAlpha = ghost ? 0.5 : 0.9;
    const ax = a.x, ay = a.y + 30 * a.k, bx = b.x, by = b.y + 30 * b.k;
    for (let i = 1; i < n; i++) { const t = i / n; const x = ax + (bx - ax) * t, y = ay + (by - ay) * t + Math.sin(t * Math.PI) * 6; ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 2.5; ell(x, y, 5, 3.5, i % 2 ? 0 : Math.PI / 2); ctx.stroke(); }
    ctx.restore();
  }

  // ---------- hit test (for tapping units) ----------
  function hitTest(clientX, clientY) {
    const r = cv.getBoundingClientRect(); if (!r || !r.width) return null;
    const x = (clientX - r.left) * LY.W / r.width, y = (clientY - r.top) * LY.H / r.height;
    let best = null, bd = 1e9;
    for (const u of scene.units) { if (!u.alive) continue; const R = (u.def.kind === 'word' ? 44 : FOE_R(u.def) + 6) * u.k; const d = Math.hypot(u.x - x, u.y - y); if (d < R && d < bd) { bd = d; best = u; } }
    if (!best) return null;
    return { unit: best, def: best.def, hp: Math.max(0, Math.ceil(best.hp)), maxHp: best.maxHp, atk: best.atk, shield: best.shield, side: best.side, redacted: best.redacted, left: best.x / LY.W, top: best.y / LY.H };
  }

  // ---------- demo ----------
  let demoNext = null;
  function setDemo(fn) { demoNext = fn; }

  function init(canvas, bannerEl) {
    cv = canvas; ctx = cv.getContext('2d'); banner = bannerEl;
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('resize', resize);
    resize();
    if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(frame);
  }
  function setMode(m) { scene.mode = m; }
  function setAct(a) { if (scene.act !== a) { scene.act = a; scene.amb = []; } }
  return { init, scene, play, skip, showStatic, setMode, setAct, hitTest, setDemo, set onDone(f) { onDone = f; }, LY, CAT };
})();
