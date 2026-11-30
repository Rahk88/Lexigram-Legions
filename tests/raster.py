"""Paint the JSON ops written by tests/canvas-rec.js into a PNG, so frames can be looked at during development.
Usage: python3 tests/raster.py ops.json out.png [scale]
Approximate: no rotated text, simple radial gradients, union fill rule."""
import json, sys, math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

SS = 2  # supersampling

_fonts = {}
def font(size, bold, serif):
    key = (round(size), bold, serif)
    if key not in _fonts:
        names = (['DejaVuSerif-Bold.ttf', 'DejaVuSerif.ttf'] if serif else []) + (['DejaVuSans-Bold.ttf'] if bold else []) + ['DejaVuSans.ttf']
        if serif and not bold:
            names = ['DejaVuSerif.ttf'] + names
        f = None
        for n in names:
            try:
                f = ImageFont.truetype(n, max(1, key[0])); break
            except Exception:
                pass
        _fonts[key] = f or ImageFont.load_default(max(1, key[0]))
    return _fonts[key]

def apply_m(m, x, y):
    return (m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5])

def mul(a, b):
    return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]]

class Painter:
    def __init__(self, W, H, scale):
        self.W, self.H = int(W * scale * SS), int(H * scale * SS)
        self.k = scale * SS
        self.img = np.zeros((self.H, self.W, 4), dtype=np.float32)

    def pts(self, sub, m):
        k = self.k
        return [[(apply_m(m, p[0], p[1])[0] * k, apply_m(m, p[0], p[1])[1] * k) for p in s] for s in sub]

    def poly_mask(self, polys, bbox):
        x0, y0, x1, y1 = bbox
        im = Image.new('L', (x1 - x0, y1 - y0), 0)
        d = ImageDraw.Draw(im)
        for p in polys:
            if len(p) >= 3:
                d.polygon([(x - x0, y - y0) for x, y in p], fill=255)
        return np.asarray(im, dtype=np.float32) / 255

    def clip_mask(self, clip, m, bbox):
        if not clip:
            return None
        mask = None
        for polys in clip:
            mm = self.poly_mask(self.pts(polys, m), bbox)
            mask = mm if mask is None else mask * mm
        return mask

    def bbox_of(self, polys, pad):
        xs = [x for p in polys for x, _ in p]; ys = [y for p in polys for _, y in p]
        if not xs:
            return None
        x0 = max(0, int(math.floor(min(xs) - pad))); y0 = max(0, int(math.floor(min(ys) - pad)))
        x1 = min(self.W, int(math.ceil(max(xs) + pad)) + 1); y1 = min(self.H, int(math.ceil(max(ys) + pad)) + 1)
        if x1 <= x0 or y1 <= y0:
            return None
        return (x0, y0, x1, y1)

    def color_field(self, paint, m, bbox):
        x0, y0, x1, y1 = bbox
        h, w = y1 - y0, x1 - x0
        if paint['k'] == 'solid':
            c = paint['c']
            arr = np.empty((h, w, 4), dtype=np.float32); arr[:] = [c[0] / 255, c[1] / 255, c[2] / 255, c[3]]
            return arr
        k = self.k
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        xx = xx + 0.5; yy = yy + 0.5
        if paint['k'] == 'lin':
            ax, ay = apply_m(m, paint['x0'], paint['y0']); bx, by = apply_m(m, paint['x1'], paint['y1'])
            ax, ay, bx, by = ax * k, ay * k, bx * k, by * k
            dx, dy = bx - ax, by - ay; L = dx * dx + dy * dy or 1
            t = ((xx - ax) * dx + (yy - ay) * dy) / L
        else:
            cx, cy = apply_m(m, paint['x1'], paint['y1']); cx, cy = cx * k, cy * k
            s = math.sqrt(abs(m[0] * m[3] - m[1] * m[2])) * k
            r0, r1 = paint['r0'] * s, paint['r1'] * s
            t = (np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) - r0) / ((r1 - r0) or 1)
        t = np.clip(t, 0, 1)
        stops = paint['stops'] or [[0, [0, 0, 0, 0]], [1, [0, 0, 0, 0]]]
        os_ = [s[0] for s in stops]
        out = np.empty((h, w, 4), dtype=np.float32)
        for ch in range(4):
            vals = [(s[1][ch] / 255 if ch < 3 else s[1][3]) for s in stops]
            out[..., ch] = np.interp(t, os_, vals)
        return out

    def composite(self, bbox, cov, col, comp):
        x0, y0, x1, y1 = bbox
        a = cov * col[..., 3]
        dst = self.img[y0:y1, x0:x1]
        if comp == 'lighter':
            dst[..., :3] = np.minimum(1, dst[..., :3] + col[..., :3] * a[..., None])
            dst[..., 3] = np.minimum(1, dst[..., 3] + a)
        else:
            dst[..., :3] = col[..., :3] * a[..., None] + dst[..., :3] * (1 - a[..., None])
            dst[..., 3] = a + dst[..., 3] * (1 - a)

    def shadow(self, op, bbox_cov, cov):
        sh = op.get('shadow')
        if not sh or sh['c'][3] <= 0:
            return
        x0, y0, x1, y1 = bbox_cov
        r = max(1, sh['blur'] * self.k / 2)
        pad = int(r * 2)
        X0, Y0, X1, Y1 = max(0, x0 - pad), max(0, y0 - pad), min(self.W, x1 + pad), min(self.H, y1 + pad)
        big = np.zeros((Y1 - Y0, X1 - X0), dtype=np.float32)
        big[y0 - Y0:y1 - Y0, x0 - X0:x1 - X0] = cov
        im = Image.fromarray((big * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))
        m2 = np.asarray(im, dtype=np.float32) / 255
        c = sh['c']; col = np.empty(m2.shape + (4,), dtype=np.float32); col[:] = [c[0] / 255, c[1] / 255, c[2] / 255, c[3]]
        self.composite((X0, Y0, X1, Y1), m2 * op.get('alpha', 1), col, op.get('comp', 'source-over'))

    def dash_split(self, poly, dash):
        if not dash or sum(dash) <= 0:
            return [poly]
        out = []; idx = 0; left = dash[0]; on = True; curp = [poly[0]] if poly else []
        for i in range(1, len(poly)):
            (ax, ay), (bx, by) = poly[i - 1], poly[i]
            seg = math.hypot(bx - ax, by - ay); pos = 0
            while seg - pos > left:
                pos += left; t = pos / seg if seg else 0
                p = (ax + (bx - ax) * t, ay + (by - ay) * t)
                if on:
                    curp.append(p); out.append(curp)
                else:
                    curp = [p]
                on = not on; idx = (idx + 1) % len(dash); left = dash[idx]
            left -= seg - pos
            if on:
                curp.append((bx, by))
        if on and len(curp) > 1:
            out.append(curp)
        return out

    def run(self, ops, m=(1, 0, 0, 1, 0, 0), pa=1.0):
        m = list(m)
        for op in ops:
            t = op['t']
            alpha = op.get('alpha', 1) * pa
            if t == 'image':
                self.run(op['ops'], mul(m, op['m']), alpha)
                continue
            if t == 'clear':
                continue
            if t in ('fill', 'stroke'):
                polys = self.pts(op['sub'], m)
                lw = max(1.0, op.get('lw', 1) * self.k) if t == 'stroke' else 0
                bb = self.bbox_of(polys, lw / 2 + 2)
                if not bb:
                    continue
                if t == 'fill':
                    cov = self.poly_mask(polys, bb)
                else:
                    x0, y0, x1, y1 = bb
                    im = Image.new('L', (x1 - x0, y1 - y0), 0); d = ImageDraw.Draw(im)
                    dash = [x * self.k for x in op.get('dash') or []]
                    for p in polys:
                        for q in self.dash_split(p, dash):
                            if len(q) >= 2:
                                d.line([(x - x0, y - y0) for x, y in q], fill=255, width=max(1, int(round(lw))), joint='curve')
                                if op.get('cap') == 'round' and lw > 2:
                                    for (x, y) in (q[0], q[-1]):
                                        d.ellipse([x - x0 - lw / 2, y - y0 - lw / 2, x - x0 + lw / 2, y - y0 + lw / 2], fill=255)
                    cov = np.asarray(im, dtype=np.float32) / 255
                cm = self.clip_mask(op.get('clip'), m, bb)
                if cm is not None:
                    cov = cov * cm
                self.shadow(op, bb, cov)
                self.composite(bb, cov * alpha, self.color_field(op['paint'], m, bb), op.get('comp', 'source-over'))
            elif t == 'text':
                x, y = apply_m(m, op['x'], op['y']); x *= self.k; y *= self.k
                s = math.sqrt(abs(m[0] * m[3] - m[1] * m[2]))
                size = op['size'] * s * self.k
                f = font(size, op['bold'], op['serif'])
                ha = {'start': 'l', 'left': 'l', 'center': 'm', 'right': 'r', 'end': 'r'}.get(op['align'], 'l')
                va = {'alphabetic': 's', 'middle': 'm', 'top': 'a', 'hanging': 'a', 'bottom': 'd', 'ideographic': 'd'}.get(op['base'], 's')
                try:
                    l, tp, r, b = f.getbbox(op['text'], anchor=ha + va)
                except Exception:
                    continue
                pad = int(op.get('lw', 1) * self.k) + 4
                bb = (max(0, int(x + l) - pad), max(0, int(y + tp) - pad), min(self.W, int(x + r) + pad), min(self.H, int(y + b) + pad))
                if bb[2] <= bb[0] or bb[3] <= bb[1]:
                    continue
                im = Image.new('L', (bb[2] - bb[0], bb[3] - bb[1]), 0); d = ImageDraw.Draw(im)
                if op['mode'] == 'stroke':
                    d.text((x - bb[0], y - bb[1]), op['text'], font=f, fill=0, anchor=ha + va, stroke_width=max(1, int(op.get('lw', 1) * self.k / 2)), stroke_fill=255)
                else:
                    d.text((x - bb[0], y - bb[1]), op['text'], font=f, fill=255, anchor=ha + va)
                cov = np.asarray(im, dtype=np.float32) / 255
                cm = self.clip_mask(op.get('clip'), m, bb)
                if cm is not None:
                    cov = cov * cm
                self.shadow(op, bb, cov)
                self.composite(bb, cov * alpha, self.color_field(op['paint'], m, bb), op.get('comp', 'source-over'))

    def save(self, path, bg=(12, 14, 21)):
        a = self.img[..., 3:4]
        rgb = self.img[..., :3] + (1 - a) * (np.array(bg, dtype=np.float32) / 255)
        im = Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8), 'RGB')
        im = im.resize((self.W // SS, self.H // SS), Image.LANCZOS)
        im.save(path)

if __name__ == '__main__':
    data = json.load(open(sys.argv[1]))
    scale = float(sys.argv[3]) if len(sys.argv) > 3 else 1
    P = Painter(data['W'], data['H'], scale)
    P.run(data['ops'])
    P.save(sys.argv[2])
