// A recording stand-in for a 2D canvas context. It keeps the transform, style and clip state, flattens every
// path to device-space polylines and logs fills, strokes and text as JSON ops that tests/raster.py can paint.
// Used only to look at frames during development; it is not part of the game.
function parseColor(c) {
  if (c == null) return [0, 0, 0, 0];
  c = String(c).trim();
  let m;
  if ((m = c.match(/^#([0-9a-f]{3,8})$/i))) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split('').map(x => x + x).join('');
    const n = [0, 2, 4, 6].map(i => (i < h.length ? parseInt(h.slice(i, i + 2), 16) : 255));
    return [n[0], n[1], n[2], n[3] / 255];
  }
  if ((m = c.match(/^rgba?\(([^)]+)\)$/i))) { const p = m[1].split(/[,\s/]+/).filter(Boolean).map(parseFloat); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
  if ((m = c.match(/^hsla?\(([^)]+)\)$/i))) {
    const p = m[1].split(/[,\s/]+/).filter(Boolean).map(parseFloat); const h = ((p[0] % 360) + 360) % 360 / 360, s = p[1] / 100, l = p[2] / 100;
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, pp = 2 * l - q;
    const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? pp + (q - pp) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? pp + (q - pp) * (2 / 3 - t) * 6 : pp; };
    return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255, p.length > 3 ? p[3] : 1];
  }
  const named = { white: [255, 255, 255, 1], black: [0, 0, 0, 1], transparent: [0, 0, 0, 0], red: [255, 0, 0, 1], gold: [255, 215, 0, 1] };
  return named[c.toLowerCase()] || [255, 0, 255, 1];
}
function makeRecorder(W, H) {
  const ops = [];
  const id = () => [1, 0, 0, 1, 0, 0];
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  let st = { m: id(), fill: '#000', stroke: '#000', lw: 1, alpha: 1, font: '10px sans-serif', align: 'start', base: 'alphabetic', cap: 'butt', dash: [], clip: null, comp: 'source-over', shadowBlur: 0, shadowColor: 'rgba(0,0,0,0)' };
  const stack = [];
  let path = [], cur = null;
  const tp = (x, y) => { const m = st.m; return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; };
  const scaleOf = () => Math.sqrt(Math.abs(st.m[0] * st.m[3] - st.m[1] * st.m[2]));
  let lx = 0, ly = 0;
  function startSub(x, y) { cur = [tp(x, y)]; path.push(cur); lx = x; ly = y; }
  function lineToL(x, y) { if (!cur) startSub(x, y); else { cur.push(tp(x, y)); lx = x; ly = y; } }
  function paintOf(p) {
    if (p && p.__grad) {
      const g = p.__grad, m = st.m;
      const T = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
      const stops = g.stops.slice().sort((a, b) => a[0] - b[0]);
      if (g.k === 'lin') { const a = T(g.x0, g.y0), b = T(g.x1, g.y1); return { k: 'lin', x0: a[0], y0: a[1], x1: b[0], y1: b[1], stops }; }
      const a = T(g.x0, g.y0), b = T(g.x1, g.y1), s = scaleOf(); return { k: 'rad', x0: a[0], y0: a[1], r0: g.r0 * s, x1: b[0], y1: b[1], r1: g.r1 * s, stops };
    }
    if (p && p.__pattern) return { k: 'solid', c: [128, 128, 128, 0.3] };
    return { k: 'solid', c: parseColor(p) };
  }
  function grad(k, args) {
    const g = { k, stops: [] };
    if (k === 'lin') [g.x0, g.y0, g.x1, g.y1] = args; else [g.x0, g.y0, g.r0, g.x1, g.y1, g.r1] = args;
    return { __grad: g, addColorStop(o, c) { g.stops.push([o, parseColor(c)]); } };
  }
  function arcPts(cx, cy, rx, ry, rot, a0, a1, ccw) {
    let d = a1 - a0;
    if (!ccw && d < 0) d = d % (2 * Math.PI) + 2 * Math.PI; if (ccw && d > 0) d = d % (2 * Math.PI) - 2 * Math.PI;
    if (!ccw && a1 - a0 >= 2 * Math.PI) d = 2 * Math.PI; if (ccw && a0 - a1 >= 2 * Math.PI) d = -2 * Math.PI;
    const n = Math.max(6, Math.ceil(Math.abs(d) * Math.max(rx, ry) * scaleOf() / 3));
    const cr = Math.cos(rot), sr = Math.sin(rot);
    for (let i = 0; i <= Math.min(n, 400); i++) {
      const a = a0 + d * i / Math.min(n, 400); const ex = Math.cos(a) * rx, ey = Math.sin(a) * ry;
      const x = cx + ex * cr - ey * sr, y = cy + ex * sr + ey * cr;
      if (i === 0 && cur) lineToL(x, y); else if (i === 0) startSub(x, y); else lineToL(x, y);
    }
  }
  const emitBase = () => ({ alpha: st.alpha, clip: st.clip, comp: st.comp, shadow: st.shadowBlur > 0 ? { blur: st.shadowBlur * scaleOf(), c: parseColor(st.shadowColor) } : null });
  const ctx = {
    canvas: { width: W, height: H },
    save() { stack.push(Object.assign({}, st, { m: st.m.slice(), dash: st.dash.slice() })); },
    restore() { if (stack.length) st = stack.pop(); },
    setTransform(a, b, c, d, e, f) { st.m = typeof a === 'object' ? [a.a, a.b, a.c, a.d, a.e, a.f] : [a, b, c, d, e, f]; },
    resetTransform() { st.m = id(); },
    transform(a, b, c, d, e, f) { st.m = mul(st.m, [a, b, c, d, e, f]); },
    translate(x, y) { st.m = mul(st.m, [1, 0, 0, 1, x, y]); },
    scale(x, y) { st.m = mul(st.m, [x, 0, 0, y, 0, 0]); },
    rotate(a) { const c = Math.cos(a), s = Math.sin(a); st.m = mul(st.m, [c, s, -s, c, 0, 0]); },
    beginPath() { path = []; cur = null; },
    moveTo(x, y) { startSub(x, y); },
    lineTo(x, y) { lineToL(x, y); },
    closePath() { if (cur && cur.length) { cur.push(cur[0].slice()); } },
    rect(x, y, w, h) { startSub(x, y); lineToL(x + w, y); lineToL(x + w, y + h); lineToL(x, y + h); lineToL(x, y); },
    arc(x, y, r, a0, a1, ccw) { arcPts(x, y, r, r, 0, a0, a1, ccw); },
    ellipse(x, y, rx, ry, rot, a0, a1, ccw) { arcPts(x, y, rx, ry, rot, a0, a1, ccw); },
    quadraticCurveTo(cx, cy, x, y) { const x0 = lx, y0 = ly; for (let i = 1; i <= 12; i++) { const t = i / 12, u = 1 - t; lineToL(u * u * x0 + 2 * u * t * cx + t * t * x, u * u * y0 + 2 * u * t * cy + t * t * y); } },
    bezierCurveTo(c1x, c1y, c2x, c2y, x, y) { const x0 = lx, y0 = ly; for (let i = 1; i <= 16; i++) { const t = i / 16, u = 1 - t; lineToL(u * u * u * x0 + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * x, u * u * u * y0 + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * y); } },
    arcTo(x1, y1, x2, y2, r) {
      const x0 = lx, y0 = ly;
      const v1 = [x0 - x1, y0 - y1], v2 = [x2 - x1, y2 - y1];
      const l1 = Math.hypot(v1[0], v1[1]), l2 = Math.hypot(v2[0], v2[1]);
      if (!l1 || !l2 || !r) { lineToL(x1, y1); return; }
      const ang = Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2))));
      const tl = r / Math.tan(ang / 2);
      const p1 = [x1 + v1[0] / l1 * tl, y1 + v1[1] / l1 * tl], p2 = [x1 + v2[0] / l2 * tl, y1 + v2[1] / l2 * tl];
      lineToL(p1[0], p1[1]);
      const bis = [v1[0] / l1 + v2[0] / l2, v1[1] / l1 + v2[1] / l2], bl = Math.hypot(bis[0], bis[1]);
      const dc = r / Math.sin(ang / 2); const c = [x1 + bis[0] / bl * dc, y1 + bis[1] / bl * dc];
      const a0 = Math.atan2(p1[1] - c[1], p1[0] - c[0]), a1 = Math.atan2(p2[1] - c[1], p2[0] - c[0]);
      const cross = v1[0] * v2[1] - v1[1] * v2[0];
      arcPts(c[0], c[1], r, r, 0, a0, a1, cross < 0 ? false : true);
    },
    fill() { if (path.length) ops.push(Object.assign({ t: 'fill', sub: path.map(s => s.slice()), paint: paintOf(st.fill) }, emitBase())); },
    stroke() { if (path.length) ops.push(Object.assign({ t: 'stroke', sub: path.map(s => s.slice()), paint: paintOf(st.stroke), lw: st.lw * scaleOf(), cap: st.cap, dash: st.dash.map(d => d * scaleOf()) }, emitBase())); },
    fillRect(x, y, w, h) { const sv = path, sc = cur; path = []; cur = null; ctx.rect(x, y, w, h); ctx.fill(); path = sv; cur = sc; },
    strokeRect(x, y, w, h) { const sv = path, sc = cur; path = []; cur = null; ctx.rect(x, y, w, h); ctx.stroke(); path = sv; cur = sc; },
    clearRect(x, y, w, h) { const a = tp(x, y), b = tp(x + w, y + h); ops.push({ t: 'clear', x0: a[0], y0: a[1], x1: b[0], y1: b[1] }); },
    clip() { const poly = path.map(s => s.slice()); st.clip = (st.clip || []).concat([poly]); },
    fillText(text, x, y) { txt(text, x, y, 'fill'); },
    strokeText(text, x, y) { txt(text, x, y, 'stroke'); },
    measureText(s) { const sz = parseFloat((st.font.match(/(\d+(?:\.\d+)?)px/) || [])[1] || 10); return { width: String(s).length * sz * 0.56 }; },
    setLineDash(d) { st.dash = (d || []).slice(); },
    getLineDash() { return st.dash.slice(); },
    createLinearGradient(...a) { return grad('lin', a); },
    createRadialGradient(...a) { return grad('rad', a); },
    createPattern() { return { __pattern: true }; },
    drawImage(img, ...a) {
      if (!img || !img.__rec) return;
      let dx = 0, dy = 0, dw = img.width, dh = img.height;
      if (a.length === 2) [dx, dy] = a; else if (a.length === 4) [dx, dy, dw, dh] = a; else if (a.length === 8) [, , , , dx, dy, dw, dh] = a;
      const m = mul(st.m, [dw / img.width, 0, 0, dh / img.height, dx, dy]);
      ops.push(Object.assign({ t: 'image', m, ops: img.__rec.ops }, emitBase()));
    },
    getImageData() { return { data: new Uint8ClampedArray(4) }; },
    isPointInPath() { return false; },
  };
  function txt(text, x, y, mode) {
    const f = st.font; const sz = parseFloat((f.match(/(\d+(?:\.\d+)?)px/) || [])[1] || 10);
    const bold = /\b(bold|[6-9]00)\b/.test(f); const serif = /Fraunces|serif/i.test(f) && !/sans/i.test(f.split(',')[0]);
    const p = tp(x, y);
    ops.push(Object.assign({ t: 'text', text: String(text), x: p[0], y: p[1], size: sz * scaleOf(), bold, serif, align: st.align, base: st.base, rot: Math.atan2(st.m[1], st.m[0]), mode, paint: paintOf(mode === 'fill' ? st.fill : st.stroke), lw: st.lw * scaleOf() }, emitBase()));
  }
  const props = { fillStyle: 'fill', strokeStyle: 'stroke', lineWidth: 'lw', globalAlpha: 'alpha', font: 'font', textAlign: 'align', textBaseline: 'base', lineCap: 'cap', globalCompositeOperation: 'comp', shadowBlur: 'shadowBlur', shadowColor: 'shadowColor' };
  for (const k in props) Object.defineProperty(ctx, k, { get() { return st[props[k]]; }, set(v) { st[props[k]] = v; }, enumerable: true });
  for (const k of ['lineJoin', 'miterLimit', 'shadowOffsetX', 'shadowOffsetY', 'imageSmoothingEnabled', 'filter', 'lineDashOffset', 'direction', 'letterSpacing']) { let v; Object.defineProperty(ctx, k, { get() { return v; }, set(x) { v = x; } }); }
  return { ctx, ops, reset() { ops.length = 0; } };
}
module.exports = { makeRecorder, parseColor };
