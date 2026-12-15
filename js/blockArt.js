// Engraved line art for the block faces.
// Every species gets canvas textures in the style of the physical pieces:
// animals have a face on the front, a mirrored body profile on both sides and
// a back view; plants repeat one simple pattern on all four sides.
// Coordinates inside the draw functions are in grid units (1 = one cell),
// with (0, 0) at the top left of the face.
import * as THREE from 'three';

const PX = 128; // texture pixels per grid unit
const TAU = Math.PI * 2;

// ---------- Colour helpers ----------
const hexToRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgb = (a) => `rgb(${a.map((v) => Math.max(0, Math.min(255, Math.round(v)))).join(',')})`;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const lum = ([r, g, b]) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;

function palette(color) {
  const base = hexToRgb(color);
  const dark = lum(base) < 0.2;
  const light = lum(base) > 0.85;
  return {
    base: rgb(base),
    line: dark ? rgb(mix(base, [255, 255, 255], 0.3)) : rgb(mix(base, [25, 25, 28], light ? 0.42 : 0.55)),
    hi: dark ? rgb(mix(base, [0, 0, 0], 0.6)) : rgb(mix(base, [255, 255, 255], 0.4)),
    accent: dark ? '#4d5258' : '#33373c',
    spark: '#f3f0e8',
  };
}

// ---------- Pen: draws the same art on the colour map and the bump map ----------
function makePen(W, H, pal) {
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = Math.round(W * PX); c.height = Math.round(H * PX);
    const ctx = c.getContext('2d');
    ctx.scale(PX, PX);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    return { c, ctx };
  };
  const col = mk(); const bump = mk();
  col.ctx.fillStyle = pal.base; col.ctx.fillRect(0, 0, W, H);
  bump.ctx.fillStyle = '#c8c8c8'; bump.ctx.fillRect(0, 0, W, H);
  // A faint grain so flat areas don't look like plastic.
  for (let i = 0; i < W * H * 60; i++) {
    const x = Math.random() * W; const y = Math.random() * H;
    col.ctx.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},0.035)`;
    col.ctx.fillRect(x, y, 0.04 + Math.random() * 0.12, 0.008);
  }
  const both = (fn) => { fn(col.ctx, false); fn(bump.ctx, true); };
  const toPath = (p) => (typeof p === 'string' ? new Path2D(p) : p);
  const pen = {
    W, H, pal, col, bump,
    // An engraved groove: a light lip offset down-right, then the dark cut.
    line(p, w = 0.03) {
      const path = toPath(p);
      col.ctx.save(); col.ctx.translate(0.01, 0.012);
      col.ctx.strokeStyle = pal.hi; col.ctx.lineWidth = w * 0.8; col.ctx.stroke(path); col.ctx.restore();
      col.ctx.strokeStyle = pal.line; col.ctx.lineWidth = w; col.ctx.stroke(path);
      bump.ctx.strokeStyle = '#202020'; bump.ctx.lineWidth = w * 1.35; bump.ctx.stroke(path);
    },
    // A filled accent such as a nose, an inner ear or a hoof.
    fill(p, color = pal.accent) {
      const path = toPath(p);
      col.ctx.fillStyle = color; col.ctx.fill(path);
      bump.ctx.fillStyle = '#707070'; bump.ctx.fill(path);
    },
    // Paint over part of the face with the base colour (to hide lines underneath).
    clear(p) {
      const path = toPath(p);
      col.ctx.fillStyle = pal.base; col.ctx.fill(path);
      bump.ctx.fillStyle = '#c8c8c8'; bump.ctx.fill(path);
    },
    clip(p, fn) {
      const path = toPath(p);
      both((ctx) => { ctx.save(); ctx.clip(path); });
      fn();
      both((ctx) => ctx.restore());
    },
    mirror(fn) {
      both((ctx) => { ctx.save(); ctx.translate(W, 0); ctx.scale(-1, 1); });
      fn();
      both((ctx) => ctx.restore());
    },
    eye(x, y, r) {
      pen.fill(circle(x, y, r));
      col.ctx.fillStyle = pal.spark;
      col.ctx.beginPath(); col.ctx.arc(x - r * 0.3, y - r * 0.32, r * 0.32, 0, TAU); col.ctx.fill();
    },
  };
  return pen;
}

// ---------- Path helpers ----------
function circle(x, y, r) { const p = new Path2D(); p.arc(x, y, r, 0, TAU); return p; }
function ellipse(x, y, rx, ry, rot = 0) { const p = new Path2D(); p.ellipse(x, y, rx, ry, rot, 0, TAU); return p; }
function arc(x, y, r, a0, a1) { const p = new Path2D(); p.arc(x, y, r, a0, a1); return p; }
function earc(x, y, rx, ry, a0, a1, rot = 0) { const p = new Path2D(); p.ellipse(x, y, rx, ry, rot, a0, a1); return p; }
function poly(pts, close = false) {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  if (close) p.closePath();
  return p;
}
const f = (n) => n.toFixed(4);
function M(x, y) { return `M${f(x)} ${f(y)}`; }
function Q(cx, cy, x, y) { return `Q${f(cx)} ${f(cy)} ${f(x)} ${f(y)}`; }
function C(a, b, c, d, x, y) { return `C${f(a)} ${f(b)} ${f(c)} ${f(d)} ${f(x)} ${f(y)}`; }
function L(x, y) { return `L${f(x)} ${f(y)}`; }

// Short fur flicks around a point.
function fur(pen, x, y, n = 3, len = 0.07, dir = -Math.PI / 2, spread = 0.5) {
  for (let i = 0; i < n; i++) {
    const a = dir + (i - (n - 1) / 2) * spread;
    const ox = (i - (n - 1) / 2) * 0.035;
    const ex = x + ox + Math.cos(a) * len; const ey = y + Math.sin(a) * len;
    pen.line(M(x + ox, y) + Q(x + ox + Math.cos(a + 0.5) * len * 0.5, y + Math.sin(a + 0.5) * len * 0.5, ex, ey), 0.014);
  }
}

// ---------- Animal art ----------
// Shared settings per animal.
const ANIMALS = {
  pika: { ears: 'round', whiskers: true, tail: 'none', paws: 'claws' },
  raccoon: { ears: 'round', whiskers: true, mask: true, tail: 'ringed', paws: 'claws' },
  red_fox: { ears: 'pointed', whiskers: false, cheeks: true, tail: 'bushy', paws: 'claws' },
  cougar: { ears: 'roundpoint', whiskers: true, brow: true, tail: 'long', paws: 'claws' },
  black_bear: { ears: 'round', muzzle: true, tail: 'stub', paws: 'claws', small: true },
  mule_deer: { ears: 'big', antlers: 'deer', longFace: true, tail: 'deer', paws: 'hooves' },
  moose: { ears: 'small', antlers: 'moose', longFace: true, tail: 'stub', paws: 'hooves', hump: true },
  golden_eagle: { bird: true, beak: 'hook', tail: 'feathers', paws: 'talons' },
  beaver: { ears: 'round', small: true, muzzle: true, teeth: true, tail: 'paddle', paws: 'claws' },
  avocet: { bird: true, beak: 'avocet', tail: 'feathers', paws: 'feet' },
  pelican: { bird: true, beak: 'pelican', tail: 'feathers', paws: 'feet' },
};

function drawFront(pen, cfg) {
  const { W, H } = pen;
  const cx = W / 2;
  const tall = H > W;
  const r = Math.min(W, H) * 0.37;
  const rx = cfg.longFace ? r * 0.78 : r * 1.12;
  const ry = cfg.longFace ? r * 1.15 : r * 0.98;
  const cy = tall ? 0.78 : H * 0.53;

  // Antlers first, so the head outline sits over their bases.
  if (cfg.antlers === 'deer') {
    for (const s of [-1, 1]) {
      const bx = cx + s * rx * 0.45; const by = cy - ry * 0.9;
      pen.line(M(bx, by) + Q(bx + s * 0.05, by - 0.2, bx + s * 0.24, by - 0.34) + Q(bx + s * 0.32, by - 0.42, bx + s * 0.3, 0.05), 0.035);
      pen.line(M(bx + s * 0.07, by - 0.2) + Q(bx + s * 0.06, by - 0.34, bx + s * 0.1, 0.06), 0.03);
      pen.line(M(bx + s * 0.25, by - 0.36) + Q(bx + s * 0.4, by - 0.36, bx + s * 0.44, by - 0.48), 0.028);
    }
  } else if (cfg.antlers === 'moose') {
    for (const s of [-1, 1]) {
      const bx = cx + s * rx * 0.4; const by = cy - ry * 0.88;
      const k = Math.min(0.3, W / 2 - 0.04 - Math.abs(bx - cx)) / 0.3; // keep the palm on the face
      const palm = M(bx, by) + Q(bx + s * 0.08 * k, by - 0.06, bx + s * 0.12 * k, by - 0.1)
        + L(bx + s * 0.1 * k, by - 0.3) + L(bx + s * 0.16 * k, by - 0.16)
        + L(bx + s * 0.2 * k, by - 0.34) + L(bx + s * 0.23 * k, by - 0.15)
        + L(bx + s * 0.3 * k, by - 0.28) + L(bx + s * 0.3 * k, by - 0.04)
        + Q(bx + s * 0.2 * k, by + 0.05, bx, by + 0.03) + 'Z';
      pen.clear(palm); pen.line(palm, 0.028);
    }
  }

  // Ears.
  const earPts = (s) => [cx + s * rx * 0.72, cy - ry * 0.78];
  for (const s of [-1, 1]) {
    const [ex, ey] = earPts(s);
    if (cfg.ears === 'round') {
      const er = r * (cfg.small ? 0.28 : 0.36);
      const dir = Math.atan2(ey - cy, ex - cx);
      pen.clear(circle(ex, ey, er));
      pen.line(arc(ex, ey, er, dir - 2.3, dir + 2.3));
      pen.fill(circle(ex + (cx - ex) * 0.05, ey + er * 0.1, er * 0.55));
    } else if (cfg.ears === 'pointed' || cfg.ears === 'roundpoint') {
      const tipY = Math.max(0.05, cy - ry * (cfg.ears === 'pointed' ? 1.6 : 1.35));
      const a = [cx + s * rx * 0.3, cy - ry * 0.8];
      const b = [cx + s * rx * 1.0, cy - ry * 0.45];
      const t = [cx + s * rx * 0.92, tipY];
      const outer = cfg.ears === 'pointed'
        ? M(...a) + Q(a[0] + s * 0.05, (a[1] + t[1]) / 2, ...t) + Q(b[0] + s * 0.03, (b[1] + t[1]) / 2, ...b)
        : M(...a) + Q(t[0] - s * 0.05, t[1] - 0.04, ...t) + Q(t[0] + s * 0.06, t[1] + 0.02, ...b);
      pen.clear(outer + 'Z');
      pen.line(outer);
      const inner = M(a[0] + s * 0.05, a[1]) + Q(t[0] - s * 0.04, t[1] + 0.12, t[0] - s * 0.01, t[1] + 0.06)
        + Q(b[0] - s * 0.02, b[1] - 0.06, b[0] - s * 0.06, b[1] - 0.01) + 'Z';
      pen.fill(inner);
      fur(pen, (a[0] + b[0]) / 2, a[1] - 0.02, 3, 0.05, -Math.PI / 2, 0.4);
    } else if (cfg.ears === 'big') {
      const ex2 = cx + s * rx * 1.25; const ey2 = cy - ry * 0.75;
      const leaf = new Path2D(); leaf.ellipse(ex2, ey2, r * 0.42, r * 0.2, s * -0.45, 0, TAU);
      pen.clear(leaf); pen.line(leaf);
      pen.fill(ellipse(ex2, ey2, r * 0.26, r * 0.1, s * -0.45));
    } else if (cfg.ears === 'small') {
      const ex2 = cx + s * rx * 1.15; const ey2 = cy - ry * 0.55;
      const leaf = new Path2D(); leaf.ellipse(ex2, ey2, r * 0.3, r * 0.14, s * -0.3, 0, TAU);
      pen.clear(leaf); pen.line(leaf);
      pen.fill(ellipse(ex2, ey2, r * 0.17, r * 0.07, s * -0.3));
    }
  }

  if (cfg.bird) return drawBirdFront(pen, cx, cy, r, cfg);

  // Head.
  const head = cfg.longFace
    ? M(cx - rx, cy - ry * 0.55) + Q(cx - rx * 1.05, cy - ry * 1.05, cx, cy - ry) + Q(cx + rx * 1.05, cy - ry * 1.05, cx + rx, cy - ry * 0.55)
      + C(cx + rx * 0.95, cy + ry * 0.2, cx + rx * 0.7, cy + ry * 1.25, cx, cy + ry * 1.2)
      + C(cx - rx * 0.7, cy + ry * 1.25, cx - rx * 0.95, cy + ry * 0.2, cx - rx, cy - ry * 0.55) + 'Z'
    : M(cx - rx, cy) + Q(cx - rx, cy - ry, cx, cy - ry) + Q(cx + rx, cy - ry, cx + rx, cy)
      + Q(cx + rx * 1.02, cy + ry * 0.75, cx, cy + ry * 0.95) + Q(cx - rx * 1.02, cy + ry * 0.75, cx - rx, cy) + 'Z';
  pen.clear(head);
  pen.line(head, 0.034);

  // Raccoon mask.
  if (cfg.mask) {
    const mask = M(cx - rx * 0.92, cy - ry * 0.02) + Q(cx - rx * 0.55, cy - ry * 0.38, cx - rx * 0.12, cy - ry * 0.18)
      + L(cx - rx * 0.06, cy - ry * 0.75) + L(cx + rx * 0.06, cy - ry * 0.75) + L(cx + rx * 0.12, cy - ry * 0.18)
      + Q(cx + rx * 0.55, cy - ry * 0.38, cx + rx * 0.92, cy - ry * 0.02)
      + Q(cx + rx * 0.6, cy + ry * 0.28, cx + rx * 0.14, cy + ry * 0.12) + L(cx, cy + ry * 0.2)
      + L(cx - rx * 0.14, cy + ry * 0.12) + Q(cx - rx * 0.6, cy + ry * 0.28, cx - rx * 0.92, cy - ry * 0.02) + 'Z';
    pen.fill(mask);
  }

  // Eyes.
  const eyeY = cfg.longFace ? cy - ry * 0.28 : cy - ry * 0.08;
  const eyeX = cfg.longFace ? rx * 0.5 : rx * 0.42;
  const er = r * (cfg.small ? 0.1 : 0.13);
  for (const s of [-1, 1]) {
    if (cfg.mask) {
      pen.clear(circle(cx + s * eyeX, eyeY, er * 1.25));
      pen.line(circle(cx + s * eyeX, eyeY, er * 1.25), 0.016);
    }
    pen.eye(cx + s * eyeX, eyeY, er);
    if (cfg.brow) pen.line(M(cx + s * eyeX * 1.5, eyeY - er * 1.6) + Q(cx + s * eyeX, eyeY - er * 2.4, cx + s * eyeX * 0.45, eyeY - er * 1.4), 0.018);
  }
  if (cfg.brow) pen.line(M(cx, cy - ry * 0.85) + L(cx, cy - ry * 0.45), 0.02);
  if (cfg.cheeks) {
    for (const s of [-1, 1]) {
      const x0 = cx + s * rx * 0.98; const y0 = cy + ry * 0.05;
      pen.line(M(x0, y0) + L(x0 + s * 0.06, y0 + 0.05) + L(x0 + s * 0.01, y0 + 0.07) + L(x0 + s * 0.07, y0 + 0.13) + L(x0 - s * 0.03, y0 + 0.16), 0.02);
    }
  }

  // Muzzle, nose and mouth.
  if (cfg.longFace) {
    const ny = cy + ry * 0.85;
    pen.line(M(cx - rx * 0.45, cy + ry * 0.2) + Q(cx - rx * 0.55, ny, cx, ny + ry * 0.2) + Q(cx + rx * 0.55, ny, cx + rx * 0.45, cy + ry * 0.2), 0.02);
    const nose = ellipse(cx, ny, rx * 0.38, ry * 0.16);
    pen.fill(nose);
    for (const s of [-1, 1]) pen.fill(ellipse(cx + s * rx * 0.16, ny + 0.005, rx * 0.07, ry * 0.05), '#1d1f22');
  } else {
    const ny = cy + ry * 0.4;
    if (cfg.muzzle) pen.line(ellipse(cx, ny + ry * 0.12, rx * 0.36, ry * 0.32), 0.022);
    const nw = rx * 0.2;
    pen.fill(M(cx - nw, ny - nw * 0.4) + Q(cx, ny - nw * 0.75, cx + nw, ny - nw * 0.4) + Q(cx + nw * 0.6, ny + nw * 0.7, cx, ny + nw * 0.8)
      + Q(cx - nw * 0.6, ny + nw * 0.7, cx - nw, ny - nw * 0.4) + 'Z');
    const my = ny + nw * 0.8;
    pen.line(M(cx, my) + L(cx, my + ry * 0.12) + M(cx - rx * 0.22, my + ry * 0.12) + Q(cx - rx * 0.1, my + ry * 0.22, cx, my + ry * 0.12)
      + Q(cx + rx * 0.1, my + ry * 0.22, cx + rx * 0.22, my + ry * 0.12), 0.018);
    if (cfg.whiskers) {
      for (const s of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const y0 = my + (k - 1) * 0.025;
          pen.line(M(cx + s * rx * 0.3, y0) + Q(cx + s * rx * 0.7, y0 - 0.02 + k * 0.012, cx + s * rx * 1.15, y0 - 0.03 + k * 0.03), 0.011);
        }
      }
    }
  }

  if (cfg.teeth) {
    const ty = cy + ry * 0.62; const tw = rx * 0.13;
    for (const s of [-1, 1]) {
      const t = M(cx + s * 0.004, ty) + L(cx + s * tw, ty) + L(cx + s * tw, ty + ry * 0.3) + L(cx + s * 0.004, ty + ry * 0.3) + 'Z';
      pen.fill(t, '#f4ecd8'); pen.line(t, 0.012);
    }
  }
  // Chest and legs below the head on tall faces.
  if (tall) {
    for (const s of [-1, 1]) {
      pen.line(M(cx + s * rx * 0.9, cy + ry * 0.6) + Q(cx + s * rx * 1.25, H - 0.6, cx + s * rx * 0.8, H - 0.12), 0.026);
      fur(pen, cx + s * 0.1, cy + ry * 1.5, 3, 0.08, Math.PI / 2, 0.35);
    }
    pen.line(M(cx - 0.12, cy + ry * 1.35) + Q(cx, cy + ry * 1.7, cx + 0.12, cy + ry * 1.35), 0.018);
  }
  if (W > H) {
    for (const s of [-1, 1]) {
      pen.line(M(cx + s * rx * 0.95, cy + ry * 0.1) + Q(cx + s * W * 0.42, cy - ry * 0.4, W / 2 + s * (W / 2 - 0.08), cy + ry * 0.2), 0.026);
      fur(pen, cx + s * W * 0.34, cy - ry * 0.05, 3, 0.07, -Math.PI / 2, 0.35);
    }
  }
  drawFrontPaws(pen, cfg, cx, rx);
}

function drawFrontPaws(pen, cfg, cx, rx) {
  const { H, W } = pen;
  const spread = Math.min(W * 0.32, rx * 1.05);
  for (const s of [-1, 1]) {
    const px = cx + s * spread; const py = H - 0.075;
    if (cfg.paws === 'hooves') {
      pen.fill(M(px - 0.07, py + 0.06) + L(px - 0.055, py - 0.02) + L(px - 0.005, py - 0.02) + L(px - 0.005, py + 0.06) + 'Z');
      pen.fill(M(px + 0.005, py + 0.06) + L(px + 0.005, py - 0.02) + L(px + 0.055, py - 0.02) + L(px + 0.07, py + 0.06) + 'Z');
      continue;
    }
    const pw = 0.12;
    const paw = earc(px, py + 0.04, pw, 0.085, Math.PI, TAU);
    pen.clear(paw);
    pen.line(paw, 0.024);
    for (let k = -1; k <= 1; k++) pen.line(M(px + k * pw * 0.45, py + 0.07) + L(px + k * pw * 0.45, py), 0.014);
  }
}

function drawBirdFront(pen, cx, cy, r, cfg) {
  const { H } = pen;
  const rx = r * 1.1; const ry = r * 1.05;
  const head = M(cx - rx, cy + ry * 0.2) + Q(cx - rx * 1.05, cy - ry, cx, cy - ry) + Q(cx + rx * 1.05, cy - ry, cx + rx, cy + ry * 0.2)
    + Q(cx + rx * 0.6, cy + ry * 0.95, cx, cy + ry) + Q(cx - rx * 0.6, cy + ry * 0.95, cx - rx, cy + ry * 0.2) + 'Z';
  pen.line(head, 0.032);
  for (let k = 0; k < 7; k++) {
    const a = Math.PI * (0.15 + k * 0.12);
    fur(pen, cx + Math.cos(a) * rx * 0.85, cy + Math.sin(a) * ry * 0.75, 2, 0.06, a, 0.3);
  }
  const hook = cfg.beak === 'hook';
  for (const s of [-1, 1]) {
    const ex = cx + s * rx * 0.42; const ey = cy - ry * 0.25;
    if (hook) { pen.fill(circle(ex, ey, r * 0.17), '#e9d27a'); pen.line(circle(ex, ey, r * 0.17), 0.016); }
    pen.eye(ex, ey, r * (hook ? 0.09 : 0.11));
    if (hook) pen.line(M(cx + s * rx * 0.75, ey - r * 0.25) + Q(cx + s * rx * 0.4, ey - r * 0.32, cx + s * rx * 0.08, ey - r * 0.12), 0.03);
  }
  if (cfg.beak === 'avocet') {
    // Long, thin bill that curves up at the tip.
    pen.fill(M(cx - r * 0.07, cy - ry * 0.05) + L(cx + r * 0.07, cy - ry * 0.05) + Q(cx + r * 0.05, cy + ry * 0.9, cx + r * 0.35, cy + ry * 1.25)
      + Q(cx - r * 0.02, cy + ry * 1.0, cx - r * 0.07, cy - ry * 0.05) + 'Z');
  } else if (cfg.beak === 'pelican') {
    // Long bill with the throat pouch hanging under it.
    const bill = M(cx - r * 0.16, cy - ry * 0.08) + Q(cx, cy - ry * 0.18, cx + r * 0.16, cy - ry * 0.08) + L(cx + r * 0.1, cy + ry * 1.3)
      + Q(cx, cy + ry * 1.42, cx - r * 0.1, cy + ry * 1.3) + 'Z';
    const pouch = M(cx - r * 0.12, cy + ry * 0.2) + Q(cx - r * 0.42, cy + ry * 1.1, cx, cy + ry * 1.32) + Q(cx + r * 0.42, cy + ry * 1.1, cx + r * 0.12, cy + ry * 0.2);
    pen.clear(pouch + 'Z'); pen.line(pouch, 0.022);
    pen.fill(bill, '#e7b85a'); pen.line(bill, 0.016);
  } else {
    pen.fill(M(cx - r * 0.2, cy - ry * 0.05) + Q(cx, cy - ry * 0.2, cx + r * 0.2, cy - ry * 0.05)
      + Q(cx + r * 0.24, cy + ry * 0.35, cx + r * 0.02, cy + ry * 0.55) + Q(cx - r * 0.1, cy + ry * 0.35, cx - r * 0.2, cy - ry * 0.05) + 'Z');
  }
  // Feet.
  for (const s of [-1, 1]) {
    const px = cx + s * 0.28; const py = H - 0.07;
    for (let k = -1; k <= 1; k++) {
      if (cfg.paws === 'talons') {
        pen.line(earc(px + k * 0.055, py, 0.03, 0.045, Math.PI, TAU), 0.018);
        pen.fill(M(px + k * 0.055 - 0.014, py + 0.02) + L(px + k * 0.055 + 0.014, py + 0.02) + L(px + k * 0.055, py + 0.065) + 'Z');
      } else {
        pen.line(M(px, py - 0.03) + L(px + k * 0.06, py + 0.05), 0.016);
      }
    }
  }
}

// Side profile with the head toward the right edge: a lying body with a
// rounded haunch at the rear, tucked legs along the bottom and the tail.
function drawSide(pen, cfg) {
  const { W, H } = pen;
  if (cfg.bird) return drawEagleSide(pen);
  const hr = Math.min(H * 0.34, W * 0.24, 0.55);
  const hx = hr + 0.1; const hy = H - hr - 0.12;
  const sx = W - Math.max(0.3, W * 0.18); // shoulder
  const topY = Math.max(0.14, H * 0.18);
  // Back: rump, over the top of the body to the shoulder.
  pen.line(M(0.05, hy - hr * 0.2) + Q(0.08, topY, hx + hr * 0.4, topY) + Q((hx + sx) / 2, topY - 0.06, sx, topY + 0.04)
    + Q(sx + 0.12, topY + 0.06, W - 0.04, topY + 0.16), 0.028);
  if (cfg.hump) pen.line(M(sx - 0.35, topY + 0.02) + Q(sx - 0.12, topY - 0.12, sx + 0.05, topY + 0.03), 0.026);
  // Haunch and tucked back leg.
  pen.line(arc(hx, hy, hr, -Math.PI * 0.9, Math.PI * 0.4), 0.03);
  pen.line(M(hx + hr * 0.4, hy + hr * 0.92) + Q(hx + hr * 0.9, H - 0.05, hx + hr * 1.25, H - 0.06), 0.024);
  // Shoulder and folded front leg.
  pen.line(M(sx - 0.06, topY + 0.1) + Q(sx + 0.1, (topY + H) / 2, sx - 0.02, H - 0.16) + Q(sx + 0.05, H - 0.08, W - 0.2, H - 0.07), 0.026);
  // Belly.
  pen.line(M(hx + hr * 1.05, H - 0.16) + Q((hx + sx) / 2, H - 0.1, sx - 0.06, H - 0.17), 0.02);
  // A few fur flicks along the back.
  const n = Math.max(2, Math.round((sx - hx) * 2));
  for (let k = 0; k < n; k++) {
    const x = hx + hr * 0.5 + (k + 0.5) * (sx - hx - hr * 0.5) / n;
    pen.line(M(x, topY + 0.1) + Q(x + 0.02, topY + 0.15, x + 0.06, topY + 0.17), 0.014);
  }
  pen.line(M(hx - hr * 0.3, hy - hr * 0.45) + Q(hx - hr * 0.15, hy - hr * 0.6, hx + hr * 0.05, hy - hr * 0.62), 0.014);
  // Feet.
  for (const px of [hx + hr * 1.25, W - 0.16]) {
    if (cfg.paws === 'hooves') {
      pen.fill(M(px - 0.06, H - 0.02) + L(px - 0.04, H - 0.1) + L(px + 0.05, H - 0.1) + L(px + 0.08, H - 0.02) + 'Z');
    } else {
      const paw = earc(px, H - 0.03, 0.12, 0.075, Math.PI, TAU);
      pen.clear(paw); pen.line(paw, 0.022);
      for (let k = -1; k <= 1; k++) pen.line(M(px + 0.02 + k * 0.045, H - 0.01) + L(px + 0.03 + k * 0.045, H - 0.07), 0.012);
    }
  }
  drawTailSide(pen, cfg, hx, hr);
}

function drawTailSide(pen, cfg, hx, hr) {
  const { W, H } = pen;
  if (cfg.tail === 'bushy') {
    const t = M(0.05, H * 0.62) + Q(0.02, H - 0.05, hx * 0.9, H - 0.08) + Q(hx + hr * 0.9, H - 0.06, hx + hr * 1.1, H - 0.2)
      + Q(hx + hr * 0.6, H - 0.28, hx * 0.8, H - 0.24) + Q(0.25, H * 0.7, 0.05, H * 0.62) + 'Z';
    pen.clear(t); pen.line(t, 0.026);
    const tip = M(hx + hr * 0.75, H - 0.08) + L(hx + hr * 0.95, H - 0.14) + L(hx + hr * 0.82, H - 0.16) + L(hx + hr * 1.05, H - 0.21)
      + Q(hx + hr * 0.95, H - 0.06, hx + hr * 0.75, H - 0.08) + 'Z';
    pen.fill(tip);
    fur(pen, hx * 0.6, H - 0.14, 3, 0.05, -Math.PI / 2, 0.3);
  } else if (cfg.tail === 'ringed') {
    const t = M(0.03, H * 0.55) + Q(0.0, H - 0.02, hx, H - 0.06) + L(hx + hr * 0.9, H - 0.07)
      + L(hx + hr * 0.9, H - 0.22) + L(hx, H - 0.2) + Q(0.2, H * 0.7, 0.18, H * 0.5) + 'Z';
    pen.clear(t); pen.line(t, 0.026);
    pen.clip(t, () => {
      for (let k = 0; k < 4; k++) {
        const x = 0.06 + k * (hx + hr * 0.9) / 4;
        pen.fill(M(x, H * 0.4) + L(x + 0.07, H * 0.4) + L(x + 0.1, H) + L(x + 0.02, H) + 'Z');
      }
    });
  } else if (cfg.tail === 'long') {
    const t = M(0.04, H * 0.58) + Q(0.02, H - 0.04, hx, H - 0.07) + L(hx + hr * 0.8, H - 0.07);
    pen.line(t, 0.026);
    pen.line(M(0.13, H * 0.6) + Q(0.12, H - 0.13, hx, H - 0.15) + L(hx + hr * 0.7, H - 0.15), 0.022);
    pen.fill(ellipse(hx + hr * 0.82, H - 0.11, 0.08, 0.05));
  } else if (cfg.tail === 'paddle') {
    const t = ellipse(hx * 0.75, H - 0.12, Math.max(0.2, hx * 0.7), 0.075, -0.08);
    pen.clear(t); pen.line(t, 0.026);
    pen.clip(t, () => {
      for (let k = -8; k <= 8; k++) {
        pen.line(M(hx * 0.75 + k * 0.05, H - 0.25) + L(hx * 0.75 + k * 0.05 + 0.15, H), 0.01);
        pen.line(M(hx * 0.75 + k * 0.05, H - 0.25) + L(hx * 0.75 + k * 0.05 - 0.15, H), 0.01);
      }
    });
  } else if (cfg.tail === 'deer') {
    pen.line(M(0.04, H * 0.3) + Q(-0.02, H * 0.4, 0.06, H * 0.45), 0.024);
    pen.fill(ellipse(0.05, H * 0.43, 0.035, 0.05));
  }
}

function drawEagleSide(pen) {
  const { W, H } = pen;
  const wing = M(W * 0.08, H * 0.75) + Q(W * 0.05, H * 0.1, W * 0.62, H * 0.12) + Q(W * 0.95, H * 0.2, W * 0.88, H * 0.55)
    + Q(W * 0.6, H * 0.95, W * 0.08, H * 0.75) + 'Z';
  pen.line(wing, 0.03);
  pen.clip(wing, () => {
    for (let row = 0; row < 4; row++) {
      const y = H * (0.28 + row * 0.14);
      for (let k = 0; k < 6; k++) {
        const x = W * (0.2 + k * 0.13) + (row % 2) * W * 0.06;
        pen.line(earc(x, y, W * 0.07, H * 0.06, 0, Math.PI), 0.016);
      }
    }
    pen.fill(M(W * 0.05, H * 0.62) + Q(W * 0.4, H * 0.85, W * 0.95, H * 0.6) + L(W, H) + L(0, H) + 'Z');
  });
  for (let k = 0; k < 3; k++) {
    const px = W * 0.7 + k * 0.06;
    pen.fill(M(px - 0.015, H - 0.06) + L(px + 0.015, H - 0.06) + L(px + 0.025, H - 0.005) + 'Z');
  }
}

function drawBack(pen, cfg) {
  const { W, H } = pen;
  const cx = W / 2;
  if (cfg.bird) {
    for (const s of [-1, 1]) {
      const w = M(cx, H * 0.1) + Q(cx + s * W * 0.5, H * 0.15, cx + s * W * 0.38, H * 0.8) + Q(cx + s * W * 0.15, H * 0.75, cx, H * 0.6);
      pen.line(w, 0.028);
      for (let k = 0; k < 3; k++) pen.line(earc(cx + s * W * 0.2, H * (0.3 + k * 0.15), W * 0.1, H * 0.06, 0, Math.PI), 0.016);
    }
    for (let k = -2; k <= 2; k++) pen.fill(M(cx + k * 0.07 - 0.03, H * 0.62) + L(cx + k * 0.07 + 0.03, H * 0.62) + L(cx + k * 0.09, H - 0.03) + 'Z');
    return;
  }
  const hr = Math.min(W * 0.24, H * 0.36);
  for (const s of [-1, 1]) {
    const hx = cx + s * (W * 0.42 - hr * 0.6);
    pen.line(arc(hx, H * 0.52, hr, s > 0 ? -Math.PI * 0.5 : Math.PI * 0.5, s > 0 ? Math.PI * 0.45 : Math.PI * 1.5), 0.028);
    fur(pen, hx + s * hr * 0.3, H * 0.3, 2, 0.06, -Math.PI / 2, 0.3);
    const px = cx + s * W * 0.3;
    if (cfg.paws === 'hooves') pen.fill(M(px - 0.06, H - 0.02) + L(px - 0.05, H - 0.09) + L(px + 0.05, H - 0.09) + L(px + 0.06, H - 0.02) + 'Z');
    else { const paw = earc(px, H - 0.03, 0.1, 0.07, Math.PI, TAU); pen.clear(paw); pen.line(paw, 0.022); }
  }
  pen.line(M(0.08, H * 0.22) + Q(cx, H * 0.08, W - 0.08, H * 0.22), 0.024);
  if (cfg.tail === 'bushy' || cfg.tail === 'ringed') {
    const t = M(cx - 0.11, H * 0.3) + Q(cx - 0.2, H * 0.75, cx, H - 0.06) + Q(cx + 0.2, H * 0.75, cx + 0.11, H * 0.3) + Q(cx, H * 0.24, cx - 0.11, H * 0.3) + 'Z';
    pen.clear(t); pen.line(t, 0.026);
    if (cfg.tail === 'ringed') {
      pen.clip(t, () => { for (let k = 0; k < 3; k++) pen.fill(M(0, H * (0.42 + k * 0.17)) + L(W, H * (0.42 + k * 0.17)) + L(W, H * (0.49 + k * 0.17)) + L(0, H * (0.49 + k * 0.17)) + 'Z'); });
    } else {
      pen.clip(t, () => pen.fill(M(cx - 0.2, H - 0.18) + L(cx - 0.06, H - 0.24) + L(cx, H - 0.17) + L(cx + 0.06, H - 0.24) + L(cx + 0.2, H - 0.18) + L(cx + 0.2, H) + L(cx - 0.2, H) + 'Z'));
    }
  } else if (cfg.tail === 'long') {
    pen.line(M(cx, H * 0.28) + Q(cx - 0.05, H * 0.7, cx + 0.15, H - 0.08), 0.03);
    pen.fill(ellipse(cx + 0.16, H - 0.09, 0.05, 0.04));
  } else if (cfg.tail === 'deer') {
    pen.line(ellipse(cx, H * 0.35, 0.16, 0.2), 0.02);
    pen.fill(ellipse(cx, H * 0.34, 0.035, 0.09));
  } else if (cfg.tail === 'paddle') {
    const t = ellipse(cx, H * 0.68, Math.min(0.2, W * 0.2), H * 0.27);
    pen.clear(t); pen.line(t, 0.026);
    pen.clip(t, () => {
      for (let k = -6; k <= 6; k++) {
        pen.line(M(cx + k * 0.06 - 0.3, H * 0.4) + L(cx + k * 0.06 + 0.3, H), 0.01);
        pen.line(M(cx + k * 0.06 + 0.3, H * 0.4) + L(cx + k * 0.06 - 0.3, H), 0.01);
      }
    });
  } else if (cfg.tail === 'stub') {
    pen.line(ellipse(cx, H * 0.3, 0.06, 0.05), 0.022);
  } else {
    pen.line(earc(cx, H * 0.55, W * 0.2, H * 0.25, Math.PI * 1.1, Math.PI * 1.9), 0.02);
  }
}

// ---------- Plant art ----------
function oakLeaf(x, y, s, a) {
  const p = new Path2D();
  const pts = [];
  const lobes = 3;
  for (let i = 0; i <= lobes * 2; i++) {
    const t = i / (lobes * 2);
    const w = (i % 2 ? 0.55 : 0.95) * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.05));
    pts.push([t, w]);
  }
  const rot = (u, v) => [x + (u * Math.cos(a) - v * Math.sin(a)) * s, y + (u * Math.sin(a) + v * Math.cos(a)) * s];
  p.moveTo(...rot(0, 0));
  pts.forEach(([t, w]) => p.quadraticCurveTo(...rot(t - 0.04, w * 0.42), ...rot(t, w * 0.3)));
  for (let i = pts.length - 1; i >= 0; i--) { const [t, w] = pts[i]; p.quadraticCurveTo(...rot(t - 0.04, -w * 0.42), ...rot(t, -w * 0.3)); }
  p.closePath();
  return { path: p, mid: (() => { const q = new Path2D(); q.moveTo(...rot(-0.1, 0)); q.lineTo(...rot(0.85, 0)); return q; })() };
}

function heartLeaf(x, y, s, a) {
  const c = Math.cos(a); const sn = Math.sin(a);
  const R = (u, v) => [x + (u * c - v * sn) * s, y + (u * sn + v * c) * s];
  const p = new Path2D();
  p.moveTo(...R(0, 0));
  p.bezierCurveTo(...R(0.25, -0.45), ...R(0.85, -0.35), ...R(1, 0));
  p.bezierCurveTo(...R(0.85, 0.35), ...R(0.25, 0.45), ...R(0, 0));
  const m = new Path2D(); m.moveTo(...R(0.05, 0)); m.lineTo(...R(0.8, 0));
  return { path: p, mid: m };
}

function drawSagebrush(pen) {
  const { W, H } = pen;
  const cx = W / 2;
  const stems = [[-0.28, 0.25], [-0.12, 0.12], [0.06, 0.08], [0.24, 0.2], [0.34, 0.42]];
  for (const [dx, top] of stems) {
    const tx = cx + dx; const ty = H * top + 0.04;
    pen.line(M(cx + dx * 0.2, H - 0.04) + Q(cx + dx * 0.6, H * 0.6, tx, ty), 0.024);
    for (let k = 0; k < 3; k++) {
      const t = 0.3 + k * 0.25;
      const bx = cx + dx * (0.2 + 0.8 * t) ; const by = (H - 0.04) + (ty - (H - 0.04)) * t;
      const s = k % 2 ? 1 : -1;
      const lx = bx + s * 0.09; const ly = by - 0.05;
      pen.line(M(bx, by) + L(lx, ly), 0.016);
      sageTuft(pen, lx, ly, s);
    }
    sageTuft(pen, tx, ty, 0);
  }
  pen.line(M(cx - 0.32, H - 0.04) + Q(cx, H - 0.09, cx + 0.32, H - 0.04), 0.02);
}
function sageTuft(pen, x, y, s) {
  // Three-lobed sage leaf.
  for (const a of [-0.7, 0, 0.7]) {
    const ang = -Math.PI / 2 + a + s * 0.3;
    pen.line(ellipse(x + Math.cos(ang) * 0.04, y + Math.sin(ang) * 0.04, 0.035, 0.016, ang), 0.012);
  }
}

function drawScrubOak(pen) {
  const { W, H } = pen;
  pen.line(M(0.05, H * 0.62) + Q(W * 0.5, H * 0.42, W - 0.05, H * 0.6), 0.026);
  const n = Math.max(2, Math.round(W * 1.6));
  for (let k = 0; k < n; k++) {
    const x = (k + 0.5) * W / n; const up = k % 2 === 0;
    const y = H * 0.55 - 0.02;
    const leaf = oakLeaf(x - 0.02, y, 0.5, up ? -Math.PI / 2 - 0.35 : Math.PI / 2 - 0.25);
    pen.clear(leaf.path); pen.line(leaf.path, 0.02); pen.line(leaf.mid, 0.012);
  }
  // Acorns.
  for (let k = 0; k < Math.max(1, Math.round(W)); k++) {
    const x = (k + 0.5) * W / Math.max(1, Math.round(W)) + 0.12; const y = H * 0.82;
    pen.line(ellipse(x, y + 0.03, 0.045, 0.06), 0.018);
    pen.fill(earc(x, y, 0.06, 0.04, Math.PI, TAU));
  }
}

function drawAspen(pen) {
  const { W, H } = pen;
  const cx = W / 2;
  const split = H * 0.45;
  // Trunk.
  for (const s of [-1, 1]) {
    pen.line(M(cx + s * 0.28, H - 0.02) + Q(cx + s * 0.16, H - 0.15, cx + s * 0.15, H - 0.35) + L(cx + s * 0.12, split), 0.03);
    pen.line(M(cx + s * 0.18, H - 0.06) + Q(cx + s * 0.32, H - 0.05, cx + s * 0.4, H - 0.03), 0.018);
  }
  pen.line(M(cx - 0.04, H - 0.04) + L(cx - 0.02, H - 0.15), 0.014);
  pen.line(M(cx + 0.05, H - 0.03) + L(cx + 0.04, H - 0.12), 0.014);
  // Aspen "eyes" on the trunk.
  const eyes = [[0, H * 0.58], [-0.03, H * 0.72], [0.04, H * 0.84]];
  for (const [dx, y] of eyes) {
    pen.line(M(cx + dx - 0.07, y) + Q(cx + dx, y - 0.05, cx + dx + 0.07, y) + Q(cx + dx, y + 0.045, cx + dx - 0.07, y), 0.014);
    pen.fill(circle(cx + dx, y, 0.017));
  }
  // Branches with heart-shaped leaves.
  const branches = [[-1, 0.0, 0.3], [1, 0.12, 0.28], [-1, 0.32, 0.26], [1, 0.48, 0.24], [-1, 0.66, 0.2]];
  pen.line(M(cx, split) + L(cx, 0.12), 0.024);
  for (const [s, dy, len] of branches) {
    const y0 = split - dy * H * 0.4 - 0.05;
    const ex = cx + s * len; const ey = y0 - 0.22;
    pen.line(M(cx, y0) + Q(cx + s * len * 0.5, y0 - 0.02, ex, ey), 0.02);
    for (const t of [1]) {
      const lx = cx + s * len * t; const ly = y0 - 0.22 * t * t;
      const leaf = heartLeaf(lx, ly, 0.2, -Math.PI / 2 + s * 0.7);
      pen.clear(leaf.path); pen.line(leaf.path, 0.016); pen.line(leaf.mid, 0.01);
    }
  }
  const top = heartLeaf(cx, 0.26, 0.2, -Math.PI / 2);
  pen.clear(top.path); pen.line(top.path, 0.016); pen.line(top.mid, 0.01);
}

function drawPorcini(pen) {
  const { W, H } = pen;
  const cx = W / 2;
  const cap = M(cx - 0.42, H * 0.47) + Q(cx - 0.46, H * 0.08, cx, H * 0.08) + Q(cx + 0.46, H * 0.08, cx + 0.42, H * 0.47)
    + Q(cx, H * 0.56, cx - 0.42, H * 0.47) + 'Z';
  const stem = M(cx - 0.2, H * 0.5) + Q(cx - 0.36, H * 0.78, cx - 0.24, H - 0.05) + Q(cx, H + 0.01, cx + 0.24, H - 0.05)
    + Q(cx + 0.36, H * 0.78, cx + 0.2, H * 0.5) + 'Z';
  pen.line(stem, 0.026);
  pen.clip(stem, () => {
    for (let i = -6; i <= 6; i++) {
      pen.line(M(cx + i * 0.07, H * 0.5) + Q(cx + i * 0.07 + 0.08, H * 0.75, cx + i * 0.07 + 0.03, H), 0.011);
      pen.line(M(cx + i * 0.07, H * 0.5) + Q(cx + i * 0.07 - 0.08, H * 0.75, cx + i * 0.07 - 0.03, H), 0.011);
    }
    pen.clear(M(cx - 0.4, H * 0.8) + L(cx + 0.4, H * 0.8) + L(cx + 0.4, H) + L(cx - 0.4, H) + 'Z');
  });
  pen.line(stem, 0.026);
  pen.clear(cap); pen.line(cap, 0.03);
  const rim = M(cx - 0.38, H * 0.47) + Q(cx, H * 0.6, cx + 0.38, H * 0.47);
  pen.line(rim, 0.02);
  for (let k = -4; k <= 4; k++) pen.fill(circle(cx + k * 0.07, H * 0.5 + 0.02 * Math.cos(k * 0.35), 0.009));
  pen.line(M(cx - 0.25, H * 0.2) + Q(cx - 0.15, H * 0.14, cx - 0.04, H * 0.14), 0.016);
}

function drawCattail(pen) {
  const { W, H } = pen;
  const cx = W / 2;
  // Blades.
  for (const [dx, top, bend] of [[-0.3, 0.5, -0.12], [0.32, 0.4, 0.14], [-0.08, 0.25, 0.1], [0.18, 0.75, -0.08]]) {
    const bx = cx + dx * 0.4; const tx = cx + dx + bend; const ty = top;
    const blade = M(bx - 0.03, H - 0.02) + Q(bx + (tx - bx) * 0.3, H * 0.55, tx, ty) + Q(bx + (tx - bx) * 0.35 + 0.05, H * 0.55, bx + 0.04, H - 0.02);
    pen.line(blade, 0.02);
  }
  // Stems with the brown heads.
  for (const [dx, hy] of [[-0.14, 0.28], [0.12, 0.42]]) {
    const x = cx + dx;
    pen.line(M(x, H - 0.02) + Q(x + 0.02, H * 0.6, x, hy + 0.32), 0.022);
    const head = M(x - 0.07, hy + 0.06) + Q(x - 0.08, hy - 0.02, x, hy - 0.03) + Q(x + 0.08, hy - 0.02, x + 0.07, hy + 0.06)
      + L(x + 0.07, hy + 0.27) + Q(x, hy + 0.34, x - 0.07, hy + 0.27) + 'Z';
    pen.fill(head);
    pen.line(M(x, hy - 0.03) + L(x, hy - 0.14), 0.016);
  }
  pen.line(M(0.06, H - 0.05) + Q(cx, H - 0.1, W - 0.06, H - 0.05), 0.016);
}

function drawBrineShrimp(pen) {
  const { W, H } = pen;
  const cx = W / 2; const cy = H / 2;
  // A curved, segmented body.
  const R = 0.3;
  const body = new Path2D();
  body.arc(cx + 0.02, cy + 0.02, R, Math.PI * 0.85, Math.PI * 2.15);
  body.arc(cx + 0.02, cy + 0.02, R - 0.12, Math.PI * 2.15, Math.PI * 0.85, true);
  body.closePath();
  pen.clear(body); pen.line(body, 0.026);
  for (let k = 1; k < 9; k++) {
    const a = Math.PI * (0.85 + k * 0.145);
    const c = Math.cos(a); const sn = Math.sin(a);
    pen.line(M(cx + 0.02 + c * (R - 0.12), cy + 0.02 + sn * (R - 0.12)) + L(cx + 0.02 + c * R, cy + 0.02 + sn * R), 0.012);
    // Feathery legs on the inside of the curve.
    pen.line(M(cx + 0.02 + c * (R - 0.12), cy + 0.02 + sn * (R - 0.12)) + L(cx + 0.02 + c * (R - 0.22) + 0.02, cy + 0.02 + sn * (R - 0.22) + 0.02), 0.011);
  }
  // Head with stalked eyes at one end, forked tail at the other.
  const hx = cx + 0.02 + Math.cos(Math.PI * 0.85) * (R - 0.06); const hy = cy + 0.02 + Math.sin(Math.PI * 0.85) * (R - 0.06);
  for (const s of [-1, 1]) {
    pen.line(M(hx, hy) + L(hx - 0.08, hy + s * 0.06), 0.014);
    pen.fill(circle(hx - 0.09, hy + s * 0.065, 0.025));
  }
  const tx = cx + 0.02 + Math.cos(Math.PI * 2.15) * (R - 0.06); const ty = cy + 0.02 + Math.sin(Math.PI * 2.15) * (R - 0.06);
  pen.line(M(tx, ty) + L(tx + 0.1, ty + 0.04) + M(tx, ty) + L(tx + 0.06, ty + 0.1), 0.016);
  // A few bubbles.
  for (const [bx, by, br] of [[0.2, 0.2, 0.03], [0.82, 0.22, 0.022], [0.78, 0.82, 0.026]]) pen.line(circle(bx * W, by * H, br), 0.012);
}

function drawWater(pen) {
  const { W, H } = pen;
  for (let row = 0; row < 4; row++) {
    const y = H * (0.18 + row * 0.22);
    const off = (row % 2) * 0.12;
    let d = M(0.04, y);
    for (let x = 0.04; x < W - 0.05; x += 0.24) d += Q(x + 0.06 + off * 0, y - 0.06, x + 0.12, y) + Q(x + 0.18, y + 0.06, x + 0.24, y);
    pen.line(d, 0.02);
  }
}

function drawDam(pen) {
  const { W, H } = pen;
  const rows = 3; const rh = (H - 0.08) / rows;
  for (let r = 0; r < rows; r++) {
    const y = 0.04 + r * rh;
    const shift = (r % 2) * 0.18;
    for (let x = 0.04 - shift; x < W - 0.05; x += 0.62) {
      const x0 = Math.max(0.04, x); const x1 = Math.min(W - 0.04, x + 0.56);
      if (x1 - x0 < 0.12) continue;
      const log = new Path2D(); log.roundRect(x0, y + 0.02, x1 - x0, rh - 0.04, 0.06);
      pen.line(log, 0.02);
      pen.line(M(x0 + 0.08, y + rh * 0.5) + L(x1 - 0.1, y + rh * 0.48), 0.01);
      pen.line(circle(x1 - 0.06, y + rh * 0.5, Math.min(0.05, rh * 0.3)), 0.012);
    }
  }
  for (const [mx, my] of [[0.3, 0.5], [0.9, 0.2], [1.4, 0.75], [1.7, 0.4]]) if (mx < W) pen.fill(circle(mx, my * H, 0.022));
}

const PLANTS = {
  sagebrush: drawSagebrush, scrub_oak: drawScrubOak, aspen: drawAspen, porcini: drawPorcini,
  cattail: drawCattail, brine_shrimp: drawBrineShrimp, water: drawWater, dam: drawDam,
};
// Pieces that show their pattern on top too (nothing usually covers them).
const PATTERN_TOPS = { water: drawWater, dam: drawDam };

function drawTop(pen) {
  const { W, H } = pen;
  const i = 0.07;
  const p = new Path2D(); p.roundRect(i, i, W - 2 * i, H - 2 * i, 0.08);
  pen.line(p, 0.014);
}

// ---------- Materials ----------
function texFrom(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function faceMaterial(pal, W, H, draw) {
  const pen = makePen(W, H, pal);
  draw(pen);
  const map = texFrom(pen.col.c);
  const bumpMap = new THREE.CanvasTexture(pen.bump.c);
  return new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: 2.2, roughness: 0.78, metalness: 0 });
}

const matCache = new Map();

/**
 * Materials for a BoxGeometry of size (sp.l, sp.h, sp.w): length along local x.
 * Order matches three.js box groups: +x, -x, +y, -y, +z, -z.
 */
export function blockMaterials(sp) {
  if (matCache.has(sp.id)) return matCache.get(sp.id);
  const pal = palette(sp.color);
  const L = sp.l; const D = sp.w; const H = sp.h;
  const plain = faceMaterial(pal, L, D, () => {});
  const top = faceMaterial(pal, L, D, PATTERN_TOPS[sp.id] || drawTop);
  let mats;
  const plant = PLANTS[sp.id];
  if (plant) {
    const ends = faceMaterial(pal, D, H, plant);
    const sides = L === D ? ends : faceMaterial(pal, L, H, plant);
    mats = [ends, ends, top, plain, sides, sides];
  } else {
    const cfg = ANIMALS[sp.id] || ANIMALS.pika;
    const frontAxisX = L > D;
    // Face size: the front and back use the short side; the profile uses the long side.
    const fW = frontAxisX ? D : L; const sW = frontAxisX ? L : D;
    const front = faceMaterial(pal, fW, H, (p) => drawFront(p, cfg));
    const back = faceMaterial(pal, fW, H, (p) => drawBack(p, cfg));
    const right = faceMaterial(pal, sW, H, (p) => drawSide(p, cfg)); // head at the right of the face
    const left = faceMaterial(pal, sW, H, (p) => p.mirror(() => drawSide(p, cfg)));
    if (frontAxisX) {
      // +x is the head. Seen from +z the head is on the right; from -z it's on the left.
      mats = [front, back, top, plain, right, left];
    } else {
      // +z is the head. Seen from +x the head is on the left; from -x it's on the right.
      mats = [left, right, top, plain, front, back];
    }
  }
  matCache.set(sp.id, mats);
  return mats;
}

const ghostCache = new Map();
/** See-through copies of a species' materials, for the placement preview. */
export function ghostMaterials(sp) {
  if (!ghostCache.has(sp.id)) {
    ghostCache.set(sp.id, blockMaterials(sp).map((m) => {
      const g = m.clone();
      g.transparent = true; g.opacity = 0.6; g.depthWrite = false;
      return g;
    }));
  }
  return ghostCache.get(sp.id);
}
