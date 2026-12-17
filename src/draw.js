// ---------------------------------------------------------------------------
// BOLTBOUND — all Canvas 2D rendering (arena, heroes, robots, bullets, FX)
// ---------------------------------------------------------------------------
import { W, H, ARENA, ENEMIES, SECTOR_PALETTES } from './data.js';

const OUTLINE = '#070a18';
const TAU = Math.PI * 2;

// ----------------------------------------------------------------- utilities
export function rrPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function hexToRgba(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ glow fx
const glowCache = new Map();
function glowSprite(color) {
  let c = glowCache.get(color);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.22, hexToRgba(color, 0.78));
  grad.addColorStop(0.55, hexToRgba(color, 0.28));
  grad.addColorStop(1, hexToRgba(color, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  glowCache.set(color, c);
  return c;
}

export function drawGlow(ctx, x, y, r, color, alpha = 1) {
  if (alpha <= 0 || r <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  ctx.drawImage(glowSprite(color), x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

function starPath(ctx, x, y, outer, inner, points, rotation = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rotation + (i * Math.PI) / points;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function heartPath(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.82);
  ctx.bezierCurveTo(x - s * 1.3, y - s * 0.05, x - s * 0.7, y - s * 1.0, x, y - s * 0.32);
  ctx.bezierCurveTo(x + s * 0.7, y - s * 1.0, x + s * 1.3, y - s * 0.05, x, y + s * 0.82);
  ctx.closePath();
}

// ---------------------------------------------------------------- space bg
let spaceCache = null;
function buildSpace() {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#060818');
  bg.addColorStop(0.48, '#0c1230');
  bg.addColorStop(1, '#170e2c');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // nebulas
  const neb1 = g.createRadialGradient(1030, 90, 10, 1030, 90, 460);
  neb1.addColorStop(0, 'rgba(53,109,255,0.34)');
  neb1.addColorStop(0.5, 'rgba(105,45,180,0.14)');
  neb1.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = neb1; g.fillRect(0, 0, W, H);
  const neb2 = g.createRadialGradient(150, 620, 10, 150, 620, 420);
  neb2.addColorStop(0, 'rgba(255,120,55,0.18)');
  neb2.addColorStop(0.55, 'rgba(140,30,90,0.10)');
  neb2.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = neb2; g.fillRect(0, 0, W, H);
  // distant planet
  const px = 1082, py = 54, pr = 118;
  const pglow = g.createRadialGradient(px, py, pr * 0.7, px, py, pr * 1.55);
  pglow.addColorStop(0, 'rgba(255,130,90,0.26)');
  pglow.addColorStop(1, 'rgba(255,130,90,0)');
  g.fillStyle = pglow; g.fillRect(px - 260, py - 260, 520, 520);
  const pg = g.createRadialGradient(px - 46, py - 50, 8, px, py, pr);
  pg.addColorStop(0, '#ffb77d');
  pg.addColorStop(0.35, '#e2536d');
  pg.addColorStop(0.72, '#7a2b79');
  pg.addColorStop(1, '#2a1650');
  g.fillStyle = pg;
  g.beginPath(); g.arc(px, py, pr, 0, TAU); g.fill();
  g.save();
  g.beginPath(); g.arc(px, py, pr, 0, TAU); g.clip();
  g.globalAlpha = 0.24;
  for (let i = 0; i < 7; i++) {
    g.strokeStyle = i % 2 ? '#ffd9a8' : '#6a1b5e';
    g.lineWidth = 5 + i * 2.6;
    g.beginPath();
    g.ellipse(px, py + 24 + i * 13 - 46, pr * 1.1, 17, -0.28, 0, TAU);
    g.stroke();
  }
  g.restore();
  // ring
  g.save();
  g.translate(px, py); g.rotate(-0.35);
  g.strokeStyle = 'rgba(255,196,150,0.42)'; g.lineWidth = 5;
  g.beginPath(); g.ellipse(0, 0, pr * 1.62, 25, 0, Math.PI * 1.02, Math.PI * 1.98); g.stroke();
  g.strokeStyle = 'rgba(255,196,150,0.2)'; g.lineWidth = 2;
  g.beginPath(); g.ellipse(0, 0, pr * 1.82, 31, 0, Math.PI * 1.04, Math.PI * 1.96); g.stroke();
  g.restore();
  // small moon
  g.fillStyle = '#9dc4ff'; g.beginPath(); g.arc(922, 112, 17, 0, TAU); g.fill();
  g.fillStyle = 'rgba(20,20,50,.45)'; g.beginPath(); g.arc(928, 108, 15, 0, TAU); g.fill();
  return c;
}

export const STARS = (() => {
  const r = mulberry32(1337);
  const arr = [];
  for (let i = 0; i < 130; i++) {
    arr.push({
      x: r() * W, y: r() * H, s: r() * 1.7 + 0.4, t: r() * 7, sp: 0.5 + r() * 1.8,
      c: r() > 0.8 ? '#ffd58a' : r() > 0.55 ? '#8fd9ff' : '#ffffff',
    });
  }
  return arr;
})();

export function drawSpace(ctx, t) {
  if (!spaceCache) spaceCache = buildSpace();
  ctx.drawImage(spaceCache, 0, 0);
  ctx.save();
  for (const s of STARS) {
    const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.sp + s.t));
    ctx.globalAlpha = tw * 0.85;
    ctx.fillStyle = s.c;
    const drift = (s.x - t * 1.6) % W;
    const x = drift < 0 ? drift + W : drift;
    ctx.beginPath(); ctx.arc(x, s.y, s.s * (0.6 + tw * 0.5), 0, TAU); ctx.fill();
  }
  ctx.restore();
  // shooting star, periodic
  const cyc = (t % 7) / 7;
  if (cyc < 0.14) {
    const p = cyc / 0.14;
    const sx = 150 + p * 430, sy = 55 + p * 120;
    const grad = ctx.createLinearGradient(sx, sy, sx - 78, sy - 22);
    grad.addColorStop(0, 'rgba(255,255,255,.9)');
    grad.addColorStop(1, 'rgba(130,220,255,0)');
    ctx.strokeStyle = grad; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - 78, sy - 22); ctx.stroke();
  }
}

// -------------------------------------------------------------- arena floor
const arenaCache = new Map();

function buildArena(key) {
  const pal = SECTOR_PALETTES[key] || SECTOR_PALETTES.dock;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const { x: AX, y: AY, w: AW, h: AH, r: AR } = ARENA;
  const rand = mulberry32(key.split('').reduce((a, ch) => a + ch.charCodeAt(0) * 37, 11));
  const cx = AX + AW / 2, cy = AY + AH / 2;

  // outer glow + shadow
  g.save();
  g.shadowColor = pal.rim; g.shadowBlur = 42;
  rrPath(g, AX, AY, AW, AH, AR); g.fillStyle = pal.base2; g.fill();
  g.restore();

  // deck clip
  g.save();
  rrPath(g, AX, AY, AW, AH, AR); g.clip();

  // base gradient
  const base = g.createLinearGradient(AX, AY, AX + AW * 0.35, AY + AH);
  base.addColorStop(0, pal.base1);
  base.addColorStop(0.55, pal.base2);
  base.addColorStop(1, '#070b18');
  g.fillStyle = base; g.fillRect(AX, AY, AW, AH);

  // big soft center light
  const centerGlow = g.createRadialGradient(cx, cy, 40, cx, cy, 420);
  centerGlow.addColorStop(0, hexToRgba(pal.grid, 0.14));
  centerGlow.addColorStop(0.45, hexToRgba(pal.grid, 0.045));
  centerGlow.addColorStop(1, hexToRgba(pal.grid, 0));
  g.fillStyle = centerGlow; g.fillRect(AX, AY, AW, AH);

  // hexagonal deck plating
  const HR = 37;
  const HW = Math.sqrt(3) * HR;
  g.lineWidth = 1.2;
  for (let row = -1; row < AH / HW + 2; row++) {
    for (let col = -1; col < AW / (HR * 1.5) + 2; col++) {
      const hx = AX + col * HR * 1.5;
      const hy = AY + row * HW + (col % 2 ? HW / 2 : 0);
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + (i * Math.PI) / 3;
        const px = hx + Math.cos(a) * (HR - 2);
        const py = hy + Math.sin(a) * (HR - 2);
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath();
      if (rand() < 0.075) {
        g.fillStyle = hexToRgba(pal.grid, 0.045 + rand() * 0.04);
        g.fill();
      }
      g.strokeStyle = hexToRgba(pal.grid, 0.085);
      g.stroke();
    }
  }

  // large side maintenance panels (vertical seams + paint blocks)
  const panelXs = [AX + 270, AX + AW - 270];
  for (const px of panelXs) {
    g.fillStyle = 'rgba(4,7,18,0.24)';
    g.fillRect(px, AY, px === panelXs[0] ? 34 : AW, AH);
    g.strokeStyle = 'rgba(3,5,14,0.6)'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(px, AY); g.lineTo(px, AY + AH); g.stroke();
    g.strokeStyle = hexToRgba(pal.accent, 0.18); g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(px + 5, AY); g.lineTo(px + 5, AY + AH); g.stroke();
    // seam bolts
    for (let y = AY + 30; y < AY + AH; y += 52) {
      g.fillStyle = 'rgba(6,9,22,0.75)';
      g.beginPath(); g.arc(px + 17, y, 5.5, 0, TAU); g.fill();
      g.fillStyle = hexToRgba(pal.grid, 0.32);
      g.beginPath(); g.arc(px + 17, y, 2, 0, TAU); g.fill();
    }
  }
  // horizontal panel seams
  g.strokeStyle = 'rgba(3,5,14,0.38)'; g.lineWidth = 3;
  for (const y of [AY + 116, AY + AH - 116]) {
    g.beginPath(); g.moveTo(AX, y); g.lineTo(panelXs[0], y); g.stroke();
    g.beginPath(); g.moveTo(panelXs[1] + 34, y); g.lineTo(AX + AW, y); g.stroke();
  }

  // center gear emblem
  g.save();
  g.translate(cx, cy + 2);
  g.globalAlpha = 0.17;
  g.strokeStyle = pal.accent; g.fillStyle = hexToRgba(pal.accent, 0.2);
  // outer gear
  g.lineWidth = 10;
  g.beginPath(); g.arc(0, 0, 150, 0, TAU); g.stroke();
  g.lineWidth = 2.5;
  g.beginPath(); g.arc(0, 0, 196, 0, TAU); g.stroke();
  g.setLineDash([14, 12]);
  g.beginPath(); g.arc(0, 0, 226, 0, TAU); g.stroke();
  g.setLineDash([]);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    g.save(); g.rotate(a); g.translate(168, 0);
    rrPath(g, -14, -13, 26, 26, 5); g.fill(); g.stroke();
    g.restore();
  }
  // inner emblem: bolt/lightning cut into deck
  g.rotate(-0.12);
  g.globalAlpha = 0.24;
  g.beginPath();
  g.moveTo(20, -132); g.lineTo(-58, 8); g.lineTo(-4, 8); g.lineTo(-28, 128);
  g.lineTo(62, -22); g.lineTo(6, -22); g.closePath();
  g.fill();
  g.restore();
  // bay label
  g.save();
  g.translate(cx, cy - 252);
  g.font = '400 44px Bangers, Impact, sans-serif';
  g.textAlign = 'center';
  g.fillStyle = hexToRgba(pal.grid, 0.13);
  g.fillText('SCRAP BAY 07', 0, 0);
  g.restore();
  g.save();
  g.translate(cx, AY + AH - 38);
  g.font = '700 16px "Barlow Condensed", sans-serif';
  g.textAlign = 'center';
  g.fillStyle = hexToRgba(pal.grid, 0.3);
  g.fillText('G A L A C T I C   R E P A I R   G U I L D   ·   A U T H O R I Z E D   S C R A P P I N G   Z O N E', 0, 0);
  g.restore();

  // corner maintenance grates
  const gratePositions = [
    [AX + 82, AY + 70], [AX + AW - 178, AY + 70],
    [AX + 82, AY + AH - 126], [AX + AW - 178, AY + AH - 126],
  ];
  for (const [gx, gy] of gratePositions) {
    rrPath(g, gx, gy, 96, 56, 8);
    g.fillStyle = 'rgba(3,6,16,0.5)'; g.fill();
    g.strokeStyle = hexToRgba(pal.accent, 0.38); g.lineWidth = 2; g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 5; g.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      g.beginPath(); g.moveTo(gx + 14, gy + 11 + i * 9); g.lineTo(gx + 82, gy + 11 + i * 9); g.stroke();
    }
    // hot light peeking through
    g.strokeStyle = hexToRgba(pal.accent, 0.22); g.lineWidth = 1.5;
    for (let i = 0; i < 5; i++) {
      g.beginPath(); g.moveTo(gx + 18, gy + 13 + i * 9); g.lineTo(gx + 64 + rand() * 20, gy + 13 + i * 9); g.stroke();
    }
  }

  // hazard stripes along top & bottom edges (short sections)
  const stripeSections = [
    [AX + 300, AY + 22, 180, 11], [AX + AW - 480, AY + 22, 180, 11],
    [AX + 300, AY + AH - 33, 180, 11], [AX + AW - 480, AY + AH - 33, 180, 11],
  ];
  for (const [sx, sy, sw, sh] of stripeSections) {
    g.save();
    g.beginPath(); g.rect(sx, sy, sw, sh); g.clip();
    g.fillStyle = 'rgba(6,8,18,0.65)'; g.fillRect(sx, sy, sw, sh);
    g.fillStyle = hexToRgba(pal.warn, 0.66);
    for (let x = sx - sh; x < sx + sw + sh; x += 22) {
      g.beginPath();
      g.moveTo(x, sy + sh); g.lineTo(x + sh, sy); g.lineTo(x + sh + 10, sy);
      g.lineTo(x + 10, sy + sh); g.closePath(); g.fill();
    }
    g.restore();
  }

  // welded scrap marks & paint splatter
  for (let i = 0; i < 46; i++) {
    const x = AX + 30 + rand() * (AW - 60);
    const y = AY + 30 + rand() * (AH - 60);
    g.globalAlpha = 0.12 + rand() * 0.15;
    g.fillStyle = rand() > 0.5 ? pal.accent : '#05070f';
    g.beginPath(); g.ellipse(x, y, 2 + rand() * 8, 1 + rand() * 3, rand() * 3, 0, TAU); g.fill();
  }
  g.globalAlpha = 1;

  // vignette inside deck
  const vig = g.createRadialGradient(cx, cy, AH * 0.32, cx, cy, AW * 0.66);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.58)');
  g.fillStyle = vig; g.fillRect(AX, AY, AW, AH);
  g.restore();

  // deck border bands
  rrPath(g, AX, AY, AW, AH, AR);
  g.lineWidth = 12; g.strokeStyle = '#080d1e'; g.stroke();
  rrPath(g, AX + 5, AY + 5, AW - 10, AH - 10, AR - 5);
  g.lineWidth = 3; g.strokeStyle = hexToRgba(pal.accent, 0.92); g.stroke();
  rrPath(g, AX + 14, AY + 14, AW - 28, AH - 28, AR - 14);
  g.lineWidth = 1.5; g.strokeStyle = hexToRgba(pal.warn, 0.38); g.stroke();

  // corner bolts
  const corners = [
    [AX + 26, AY + 26], [AX + AW - 26, AY + 26], [AX + 26, AY + AH - 26], [AX + AW - 26, AY + AH - 26],
    [AX + AW / 2, AY + 13], [AX + AW / 2, AY + AH - 13],
  ];
  for (const [bx, by] of corners) {
    g.fillStyle = '#0d142a'; g.beginPath(); g.arc(bx, by, 7, 0, TAU); g.fill();
    g.strokeStyle = hexToRgba(pal.accent, 0.8); g.lineWidth = 2; g.stroke();
    g.fillStyle = pal.warn; g.beginPath(); g.arc(bx, by, 2.4, 0, TAU); g.fill();
  }
  return c;
}

export function drawArena(ctx, key, t) {
  let c = arenaCache.get(key);
  if (!c) { c = buildArena(key); arenaCache.set(key, c); }
  ctx.drawImage(c, 0, 0);
  const pal = SECTOR_PALETTES[key] || SECTOR_PALETTES.dock;
  const { x: AX, y: AY, w: AW, h: AH, r: AR } = ARENA;
  // animated running lights along top/bottom rim
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 10; i++) {
    const a = 0.28 + 0.25 * Math.sin(t * 2.4 + i * 0.77);
    ctx.fillStyle = hexToRgba(pal.accent, a);
    ctx.beginPath(); ctx.arc(AX + 150 + i * 92, AY + 3, 2.4, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(AX + 150 + i * 92, AY + AH - 3, 2.4, 0, TAU); ctx.fill();
  }
  const cx = AX + AW / 2, cy = AY + AH / 2;
  ctx.strokeStyle = hexToRgba(pal.accent, 0.2 + 0.08 * Math.sin(t * 1.4));
  ctx.lineWidth = 2;
  ctx.setLineDash([26, 38]);
  ctx.lineDashOffset = -t * 22;
  ctx.beginPath(); ctx.arc(cx, cy, 198, 0, TAU); ctx.stroke();
  ctx.setLineDash([]);
  // pulsing corner spotlights
  for (const [lx, ly] of [[AX + 60, AY + 60], [AX + AW - 60, AY + 60], [AX + 60, AY + AH - 60], [AX + AW - 60, AY + AH - 60]]) {
    drawGlow(ctx, lx, ly, 58, pal.accent, 0.16 + 0.06 * Math.sin(t * 2 + lx));
  }
  ctx.restore();
}

export function drawBossArenaWarning(ctx, t, active) {
  if (!active) return;
  const { x: AX, y: AY, w: AW, h: AH, r: AR } = ARENA;
  const a = 0.22 + 0.16 * Math.sin(t * 5);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  rrPath(ctx, AX + 8, AY + 8, AW - 16, AH - 16, AR - 8);
  ctx.lineWidth = 5; ctx.strokeStyle = `rgba(255,60,95,${a})`;
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------- spawn & attack tells
export function drawSpawnTelegraphs(ctx, telegraphs, t) {
  for (const tg of telegraphs) {
    const p = Math.min(1, tg.t / tg.delay);
    const def = ENEMIES[tg.type] || ENEMIES.grunt;
    const col = tg.elite ? '#ffd23f' : def.color;
    const r = (tg.elite ? def.r * 1.3 : def.r) + 12 + (1 - p) * 26;
    ctx.save();
    ctx.translate(tg.x, tg.y);
    drawGlow(ctx, 0, 0, r * 2.2, col, 0.28 + p * 0.35);
    ctx.strokeStyle = hexToRgba(col, 0.9);
    ctx.lineWidth = 3;
    ctx.setLineDash([9, 9]);
    ctx.lineDashOffset = -t * 80;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = hexToRgba(col, 0.4); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, r - 8, (1 - p) * TAU - Math.PI / 2, TAU - Math.PI / 2); ctx.stroke();
    ctx.fillStyle = `rgba(7,10,24,${0.35 + p * 0.45})`;
    ctx.beginPath(); ctx.arc(0, 0, (r - 14) * p, 0, TAU); ctx.fill();
    // center warning mark
    ctx.globalAlpha = 0.55 + 0.4 * Math.sin(t * 18);
    ctx.fillStyle = col;
    ctx.font = '800 20px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(tg.elite ? '★' : '!', 0, 0);
    ctx.restore();
  }
}

export function drawEnemyTelegraphs(ctx, enemies, t) {
  const { x: AX, y: AY, w: AW, h: AH, r: AR } = ARENA;
  ctx.save();
  rrPath(ctx, AX + 6, AY + 6, AW - 12, AH - 12, AR - 6);
  ctx.clip();
  for (const e of enemies) {
    if (e.dead) continue;
    if (e.type === 'sniper' && e.state === 'aim') {
      const p = 1 - Math.max(0, e.stateTimer) / e.aimMax;
      const len = 1400;
      const ex = e.x + Math.cos(e.aimAngle) * (e.r + 4);
      const ey = e.y + Math.sin(e.aimAngle) * (e.r + 4);
      const tx = ex + Math.cos(e.aimAngle) * len;
      const ty = ey + Math.sin(e.aimAngle) * len;
      const col = e.elite ? '#ffd23f' : '#c9ff5a';
      const grad = ctx.createLinearGradient(ex, ey, tx, ty);
      grad.addColorStop(0, hexToRgba(col, 0.05));
      grad.addColorStop(0.55, hexToRgba(col, 0.22 + p * 0.2));
      grad.addColorStop(1, hexToRgba(col, 0.04));
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2 + p * 6 + (e.elite ? 2 : 0);
      ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.strokeStyle = hexToRgba('#ffffff', 0.25 + p * 0.65);
      ctx.lineWidth = 1 + p * 1.5;
      ctx.setLineDash([10, 9]);
      ctx.lineDashOffset = -t * 60;
      ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.setLineDash([]);
      drawGlow(ctx, ex, ey, 26 + p * 18, col, 0.55);
    }
    if (e.type === 'charger' && e.state === 'windup') {
      const p = 1 - Math.max(0, e.stateTimer) / e.windupMax;
      const len = 430 + e.r * 2;
      const w = (e.elite ? 58 : 46) * (0.5 + p * 0.5);
      const col = '#ff5364';
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(e.aimAngle);
      const grad = ctx.createLinearGradient(e.r, 0, len, 0);
      grad.addColorStop(0, `rgba(255,70,95,${0.3 + p * 0.25})`);
      grad.addColorStop(0.85, `rgba(255,90,70,${0.1 + p * 0.12})`);
      grad.addColorStop(1, 'rgba(255,90,70,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(e.r + 4, -w / 2, len, w);
      ctx.strokeStyle = `rgba(255,110,110,${0.5 + p * 0.4})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([16, 10]);
      ctx.lineDashOffset = -t * 120;
      ctx.beginPath(); ctx.moveTo(e.r, -w / 2); ctx.lineTo(len, -w / 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(e.r, w / 2); ctx.lineTo(len, w / 2); ctx.stroke();
      ctx.setLineDash([]);
      // chevrons
      ctx.fillStyle = `rgba(255,210,63,${0.35 + p * 0.5})`;
      for (let i = 0; i < 4; i++) {
        const cxp = e.r + 40 + ((t * 160 + i * 85) % (len - 60));
        ctx.beginPath();
        ctx.moveTo(cxp, -w * 0.28); ctx.lineTo(cxp + w * 0.34, 0); ctx.lineTo(cxp, w * 0.28);
        ctx.lineTo(cxp + 9, 0); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    if (e.isBoss && e.state === 'dashWind') {
      const p = 1 - Math.max(0, e.stateTimer) / 0.85;
      const len = 1500;
      const w = 132;
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(e.dashAngle);
      const grad = ctx.createLinearGradient(e.r, 0, len, 0);
      grad.addColorStop(0, `rgba(255,50,90,${0.34 + p * 0.24})`);
      grad.addColorStop(0.8, `rgba(255,60,80,${0.1 + p * 0.12})`);
      grad.addColorStop(1, 'rgba(255,60,80,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(e.r + 4, -w / 2, len, w);
      ctx.strokeStyle = `rgba(255,190,90,${0.55 + p * 0.4})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([22, 12]);
      ctx.lineDashOffset = -t * 160;
      ctx.beginPath(); ctx.moveTo(e.r, -w / 2); ctx.lineTo(len, -w / 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(e.r, w / 2); ctx.lineTo(len, w / 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = `rgba(255,220,130,${0.3 + p * 0.55})`;
      for (let i = 0; i < 6; i++) {
        const cxp = e.r + 60 + ((t * 200 + i * 110) % (len - 80));
        ctx.beginPath();
        ctx.moveTo(cxp, -w * 0.27); ctx.lineTo(cxp + w * 0.28, 0); ctx.lineTo(cxp, w * 0.27);
        ctx.lineTo(cxp + 16, 0); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

// ------------------------------------------------------------------ pickups
export function drawPickup(ctx, p, t) {
  const age = p.age || 0;
  if (age < 0.12) return;
  ctx.save();
  ctx.translate(p.x, p.y);
  if (p.kind === 'heart') {
    const pulse = 1 + 0.1 * Math.sin(t * 6 + p.seed);
    drawGlow(ctx, 0, 0, 30 * pulse, '#ff5f8f', 0.55);
    ctx.scale(pulse, pulse);
    heartPath(ctx, 0, 1, 10.5);
    ctx.fillStyle = '#ff4f87'; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = OUTLINE; ctx.stroke();
    heartPath(ctx, -2.5, -2.5, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.fill();
  } else {
    // bolt (golden gear-nut with ⚡ cut)
    const bob = Math.sin(t * 4 + p.seed) * 2;
    const spin = Math.cos(t * 4 + p.seed) * 0.7;
    drawGlow(ctx, 0, bob, 22, '#ffd23f', 0.44);
    ctx.translate(0, bob);
    ctx.rotate(Math.sin(t * 2.2 + p.seed) * 0.25);
    ctx.scale(Math.max(0.35, Math.abs(spin) + 0.35), 1);
    const R = 9.2;
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const rad = i % 2 === 0 ? R : R * 0.74;
      const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const gr = ctx.createLinearGradient(-R, -R, R, R);
    gr.addColorStop(0, '#fff3a6'); gr.addColorStop(0.45, '#ffd23f'); gr.addColorStop(1, '#ff9d1f');
    ctx.fillStyle = gr; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#4a2c06'; ctx.stroke();
    ctx.fillStyle = '#5a3408';
    ctx.beginPath(); ctx.arc(0, 0, 2.4, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.arc(-2.8, -3, 1.6, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

// ------------------------------------------------------------------ player
export function drawPlayer(ctx, p, t, opts = {}) {
  const x = p.x, y = p.y;
  const aim = p.aim || 0;
  const walk = p.walkPhase || 0;
  const dash = p.dashActive > 0;
  const scale = opts.scale || 1;
  ctx.save();
  ctx.translate(x, y);
  if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;

  // shadow
  ctx.save();
  ctx.fillStyle = 'rgba(2,4,14,0.42)';
  ctx.beginPath(); ctx.ellipse(3, 11, 21, 11, 0, 0, TAU); ctx.fill();
  ctx.restore();

  if (p.shield > 0 && !opts.ghost) {
    // cyan bubble shield + orbiting nodes
    ctx.save();
    ctx.rotate(t * 0.6);
    drawGlow(ctx, 0, 0, 42, '#59e6ff', 0.18);
    ctx.strokeStyle = 'rgba(110,235,255,0.82)'; ctx.lineWidth = 2.4;
    ctx.setLineDash([12, 8]);
    ctx.beginPath(); ctx.arc(0, 0, 29.5, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#c8fbff';
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      ctx.beginPath(); ctx.arc(Math.cos(a) * 29.5, Math.sin(a) * 29.5, 3.2, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  ctx.scale(scale, scale);
  ctx.rotate(aim);

  // ---- boots / legs (swing behind)
  const swing = Math.sin(walk * 2) * 4.5;
  for (const side of [-1, 1]) {
    const lx = -8 + (side === 1 ? swing : -swing);
    const ly = side * 10.5;
    ctx.fillStyle = '#1c2b4a';
    rrPath(ctx, lx - 8, ly - 5.5, 17, 11, 5); ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = OUTLINE; ctx.stroke();
    ctx.fillStyle = side === 1 ? '#ffd23f' : '#ffb02e';
    rrPath(ctx, lx + 5, ly - 4, 5, 8, 2); ctx.fill();
  }

  // ---- back pack / wrench on back
  ctx.save();
  ctx.translate(-12, 0);
  rrPath(ctx, -9, -10, 14, 20, 5);
  const packG = ctx.createLinearGradient(-9, -10, 5, 10);
  packG.addColorStop(0, '#5c7196'); packG.addColorStop(1, '#27334f');
  ctx.fillStyle = packG; ctx.fill();
  ctx.lineWidth = 2.6; ctx.strokeStyle = OUTLINE; ctx.stroke();
  ctx.fillStyle = '#35d8ff'; rrPath(ctx, -4, -5, 5, 10, 2); ctx.fill();
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath(); ctx.arc(-13, -12, 5.2, 0, TAU); ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = OUTLINE; ctx.stroke();
  ctx.fillStyle = '#27334f'; ctx.beginPath(); ctx.arc(-13, -12, 2, 0, TAU); ctx.fill();
  ctx.restore();

  // ---- torso
  const torsoG = ctx.createLinearGradient(-14, -14, 14, 14);
  torsoG.addColorStop(0, '#ffb347'); torsoG.addColorStop(0.55, '#ff8327'); torsoG.addColorStop(1, '#d95518');
  ctx.beginPath(); ctx.ellipse(0, 0, 16.5, 13.5, 0, 0, TAU);
  ctx.fillStyle = torsoG; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = OUTLINE; ctx.stroke();
  // cream chest stripe
  ctx.save();
  ctx.beginPath(); ctx.ellipse(0, 0, 15, 12, 0, 0, TAU); ctx.clip();
  ctx.fillStyle = '#ffe8b5';
  ctx.beginPath(); ctx.moveTo(-15, -4); ctx.lineTo(-7, -15); ctx.lineTo(-1, -15); ctx.lineTo(-9, -4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#24b9e6';
  ctx.fillRect(-14, 5, 28, 4.5);
  ctx.restore();
  // collar
  ctx.fillStyle = '#1a2540';
  rrPath(ctx, 1, -8, 7, 16, 3); ctx.fill();
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath(); ctx.arc(4.5, 0, 2.4, 0, TAU); ctx.fill();
  ctx.lineWidth = 1.5; ctx.strokeStyle = OUTLINE; ctx.stroke();

  // ---- gun (with recoil)
  const recoil = (p.recoil || 0) * 5;
  ctx.save();
  ctx.translate(-recoil, 0);
  // stock
  rrPath(ctx, 5, 2, 12, 9, 3); ctx.fillStyle = '#33415f'; ctx.fill();
  ctx.lineWidth = 2.4; ctx.strokeStyle = OUTLINE; ctx.stroke();
  // barrel
  const gunG = ctx.createLinearGradient(0, -3, 0, 11);
  gunG.addColorStop(0, '#a9b8d6'); gunG.addColorStop(0.5, '#5e6f91'); gunG.addColorStop(1, '#2a3552');
  rrPath(ctx, 13, -2.5, 27, 11, 3.5); ctx.fillStyle = gunG; ctx.fill();
  ctx.lineWidth = 2.6; ctx.strokeStyle = OUTLINE; ctx.stroke();
  // energy coil
  ctx.fillStyle = '#3fe6ff';
  rrPath(ctx, 17, 5.2, 13, 4.2, 2); ctx.fill();
  ctx.strokeStyle = 'rgba(7,10,24,0.8)'; ctx.lineWidth = 1.5; ctx.stroke();
  // muzzle
  rrPath(ctx, 38, -4, 7, 14, 2.5); ctx.fillStyle = '#ffc93c'; ctx.fill();
  ctx.lineWidth = 2.4; ctx.strokeStyle = OUTLINE; ctx.stroke();
  ctx.fillStyle = '#1b2540'; ctx.fillRect(41, -1, 3.5, 8);
  // top sight
  rrPath(ctx, 22, -6.5, 9, 5, 2); ctx.fillStyle = '#1b2540'; ctx.fill();
  ctx.restore();

  // ---- gloves
  const gloveG = ctx.createLinearGradient(0, 0, 0, 20);
  gloveG.addColorStop(0, '#ffe07a'); gloveG.addColorStop(1, '#ffae2e');
  // support glove
  ctx.beginPath(); ctx.arc(12, -11.5, 6.6, 0, TAU);
  ctx.fillStyle = gloveG; ctx.fill(); ctx.lineWidth = 2.8; ctx.strokeStyle = OUTLINE; ctx.stroke();
  // trigger glove
  const tgx = 15 - recoil * 0.6;
  ctx.beginPath(); ctx.arc(tgx, 11.5, 7, 0, TAU);
  ctx.fillStyle = gloveG; ctx.fill(); ctx.lineWidth = 2.8; ctx.strokeStyle = OUTLINE; ctx.stroke();
  ctx.strokeStyle = 'rgba(160,80,10,0.6)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(tgx, 11.5, 3.4, 0.2, Math.PI - 0.2); ctx.stroke();

  // ---- head + swept hair
  // hair behind
  ctx.fillStyle = '#7b3f20';
  ctx.beginPath(); ctx.ellipse(-7, -4, 12, 13, 0.2, 0, TAU); ctx.fill();
  ctx.lineWidth = 2.8; ctx.strokeStyle = OUTLINE; ctx.stroke();
  // spikes swept back
  for (const [sx, sy, len, ang] of [[-15, -8, 12, -0.55], [-18, 0, 13, -0.1], [-15, 8, 11, 0.5], [-10, 11, 9, 0.9]]) {
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(ang);
    ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(-len, 0); ctx.lineTo(0, 5); ctx.closePath();
    ctx.fillStyle = '#8c4a25'; ctx.fill(); ctx.lineWidth = 2.6; ctx.strokeStyle = OUTLINE; ctx.stroke();
    ctx.restore();
  }
  // face
  const faceG = ctx.createRadialGradient(5, -4, 2, 3, 0, 14);
  faceG.addColorStop(0, '#ffe2b8'); faceG.addColorStop(0.7, '#f3b47e'); faceG.addColorStop(1, '#d98e58');
  ctx.beginPath(); ctx.arc(2.5, 0, 12.2, 0, TAU);
  ctx.fillStyle = faceG; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = OUTLINE; ctx.stroke();
  // ear
  ctx.beginPath(); ctx.arc(-1, 10.5, 4.2, 0, TAU); ctx.fillStyle = '#e7a26d'; ctx.fill();
  ctx.lineWidth = 2.2; ctx.strokeStyle = OUTLINE; ctx.stroke();
  // hair fringe on top
  ctx.beginPath(); ctx.moveTo(-7, -9); ctx.quadraticCurveTo(4, -17, 10, -9);
  ctx.quadraticCurveTo(3, -11, -2, -6); ctx.quadraticCurveTo(-5, -5, -7, -9); ctx.closePath();
  ctx.fillStyle = '#8c4a25'; ctx.fill(); ctx.lineWidth = 2.2; ctx.strokeStyle = OUTLINE; ctx.stroke();
  // goggles
  for (const gy of [-5.4, 5.4]) {
    ctx.beginPath(); ctx.arc(8.2, gy, 4.6, 0, TAU);
    const lens = ctx.createRadialGradient(7, gy - 1.5, 0.5, 8.2, gy, 4.8);
    lens.addColorStop(0, '#e8ffff'); lens.addColorStop(0.45, '#59e8ff'); lens.addColorStop(1, '#1276a8');
    ctx.fillStyle = lens; ctx.fill();
    ctx.lineWidth = 2.4; ctx.strokeStyle = OUTLINE; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(6.8, gy - 1.8, 1.2, 0, TAU); ctx.fill();
  }
  ctx.strokeStyle = '#3c2a1c'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(3, 0); ctx.lineTo(4.5, 0); ctx.stroke();
  // goggle strap
  ctx.strokeStyle = '#5c2f16'; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(2.5, 0, 12.2, Math.PI * 0.72, Math.PI * 1.18); ctx.stroke();
  // nose
  ctx.beginPath(); ctx.arc(13.5, 0, 2.4, -1.2, 1.2); ctx.fillStyle = '#e8a26b'; ctx.fill();
  ctx.lineWidth = 1.6; ctx.strokeStyle = OUTLINE; ctx.stroke();

  // muzzle flash
  if ((p.muzzleFlash || 0) > 0 && !opts.ghost) {
    const mf = p.muzzleFlash;
    ctx.save();
    ctx.translate(47, 2.5);
    drawGlow(ctx, 0, 0, 34 + mf * 28, '#55e8ff', 0.7);
    ctx.rotate(mf * 1.8);
    starPath(ctx, 0, 0, 12 + mf * 16, 4 + mf * 5, 5, -Math.PI / 2);
    ctx.fillStyle = '#fff8cf'; ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // ---- gizmo (tiny robot buddy) counter-rotated so he stays upright
  if (!opts.ghost) {
    const gx = x + Math.cos(aim + 2.55) * 31;
    const gy = y + Math.sin(aim + 2.55) * 31 + Math.sin(t * 3.2) * 2.4;
    ctx.save();
    ctx.translate(gx, gy);
    ctx.scale(0.88, 0.88);
    // shadow? little jet puff
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath(); ctx.moveTo(-3, 12); ctx.lineTo(0, 18 + Math.sin(t * 22) * 2); ctx.lineTo(3, 12); ctx.closePath(); ctx.fill();
    rrPath(ctx, -9, -9, 18, 18, 6);
    const gg = ctx.createLinearGradient(-9, -9, 9, 9);
    gg.addColorStop(0, '#fff7dd'); gg.addColorStop(1, '#9ea9c7');
    ctx.fillStyle = gg; ctx.fill();
    ctx.lineWidth = 2.6; ctx.strokeStyle = OUTLINE; ctx.stroke();
    // panel + antenna
    ctx.fillStyle = '#28c8ef'; rrPath(ctx, -7, 4, 14, 3.5, 1.5); ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(0, -14); ctx.stroke();
    ctx.fillStyle = '#ff5f6d'; ctx.beginPath(); ctx.arc(0, -15, 2.4, 0, TAU); ctx.fill();
    // eye
    ctx.fillStyle = '#11192f'; ctx.beginPath(); ctx.arc(0, -1, 5.6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#48e9ff'; ctx.beginPath(); ctx.arc(-0.6, -1, 3.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(-1.5, -2.3, 1.2, 0, TAU); ctx.fill();
    ctx.restore();
  }
}

export function drawGhost(ctx, g) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, g.life / g.maxLife) * 0.55;
  ctx.globalCompositeOperation = 'lighter';
  ctx.filter = 'brightness(0.6) sepia(1) hue-rotate(140deg) saturate(5)';
  drawPlayer(ctx, { x: g.x, y: g.y, aim: g.aim, walkPhase: 0, shield: 0, muzzleFlash: 0, recoil: 0 }, 0, { ghost: true, scale: 0.98 });
  ctx.restore();
}

// ------------------------------------------------------------------ enemies
function withHitFilter(ctx, e, fn) {
  ctx.save();
  if (e.hitFlash > 0) ctx.filter = 'brightness(2.1) saturate(1.3)';
  fn();
  ctx.restore();
}

function drawGrunt(ctx, e, t) {
  // legs
  for (const sy of [-1, 1]) {
    ctx.fillStyle = '#3a2b36';
    rrPath(ctx, -15, sy * 12 - 4.5, 14, 9, 4); ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = OUTLINE; ctx.stroke();
    ctx.fillStyle = '#ffd23f';
    rrPath(ctx, -6, sy * 12 - 3, 5, 6, 2); ctx.fill();
  }
  // weapon
  rrPath(ctx, 13, -8, 19, 8, 2.5);
  ctx.fillStyle = '#4c5a78'; ctx.fill();
  ctx.lineWidth = 2.6; ctx.strokeStyle = OUTLINE; ctx.stroke();
  rrPath(ctx, 28, -9.5, 6, 11, 2); ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.stroke();
  // body
  const gr = ctx.createLinearGradient(-14, -16, 14, 16);
  gr.addColorStop(0, '#ffae55'); gr.addColorStop(0.55, '#e36b2c'); gr.addColorStop(1, '#9c3d1c');
  rrPath(ctx, -16, -15, 31, 30, 11); ctx.fillStyle = gr; ctx.fill();
  ctx.lineWidth = 3.2; ctx.strokeStyle = OUTLINE; ctx.stroke();
  // shoulder bolts
  for (const sy of [-11, 11]) {
    ctx.fillStyle = '#6c7a96'; ctx.beginPath(); ctx.arc(-8, sy, 4.5, 0, TAU); ctx.fill();
    ctx.lineWidth = 2.2; ctx.strokeStyle = OUTLINE; ctx.stroke();
  }
  // face visor
  rrPath(ctx, 0, -11, 12.5, 22, 6); ctx.fillStyle = '#131a2e'; ctx.fill();
  ctx.lineWidth = 2.6; ctx.strokeStyle = OUTLINE; ctx.stroke();
  // angry eyes
  ctx.fillStyle = '#fff3c4';
  for (const sy of [-5.2, 5.2]) {
    ctx.save(); ctx.translate(7.5, sy); ctx.rotate(sy < 0 ? 0.28 : -0.28);
    ctx.beginPath(); ctx.ellipse(0, 0, 3.2, 2, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
  // eye glow intensifies while attacking
  if (e.state === 'attack') drawGlow(ctx, 7, 0, 18, '#ffb03b', 0.6);
  // antenna
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-8, -15); ctx.lineTo(-12, -24); ctx.stroke();
  ctx.fillStyle = e.state === 'attack' ? '#fff1a8' : '#ff4d5f';
  ctx.beginPath(); ctx.arc(-12.5, -25, 3.2, 0, TAU); ctx.fill();
  ctx.lineWidth = 1.8; ctx.strokeStyle = OUTLINE; ctx.stroke();
}

function drawTurret(ctx, e, t) {
  // base octagon
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + (i / 8) * TAU;
    const px = Math.cos(a) * 23, py = Math.sin(a) * 23;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  const bg = ctx.createLinearGradient(-20, -20, 20, 20);
  bg.addColorStop(0, '#7057b8'); bg.addColorStop(0.5, '#3a2a70'); bg.addColorStop(1, '#1c143d');
  ctx.fillStyle = bg; ctx.fill();
  ctx.lineWidth = 3.2; ctx.strokeStyle = OUTLINE; ctx.stroke();
  // corner rivets
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + (i / 8) * TAU;
    ctx.fillStyle = '#bca8ff';
    ctx.beginPath(); ctx.arc(Math.cos(a) * 18, Math.sin(a) * 18, 1.9, 0, TAU); ctx.fill();
  }
  // rotating top + barrels
  ctx.save();
  ctx.rotate(e.angle);
  for (let i = 0; i < 4; i++) {
    ctx.save(); ctx.rotate((i / 4) * TAU);
    rrPath(ctx, 10, -3.5, 22, 7, 2.5);
    ctx.fillStyle = '#9b8ad1'; ctx.fill();
    ctx.lineWidth = 2.4; ctx.strokeStyle = OUTLINE; ctx.stroke();
    ctx.fillStyle = e.windup > 0 ? '#fff3b0' : '#ff65b8';
    rrPath(ctx, 27, -2.5, 5, 5, 1.5); ctx.fill();
    ctx.restore();
  }
  ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU);
  const tg = ctx.createRadialGradient(-4, -5, 1, 0, 0, 14);
  tg.addColorStop(0, '#d8c7ff'); tg.addColorStop(0.55, '#7b5cc7'); tg.addColorStop(1, '#33215f');
  ctx.fillStyle = tg; ctx.fill();
  ctx.lineWidth = 2.8; ctx.strokeStyle = OUTLINE; ctx.stroke();
  ctx.fillStyle = '#1a1233'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill();
  const pulse = 0.75 + 0.25 * Math.sin(t * 7 + e.id);
  ctx.fillStyle = e.windup > 0 ? '#fff1a8' : '#ff7ac4';
  ctx.globalAlpha = pulse;
  ctx.beginPath(); ctx.arc(0, 0, 3.6 + (e.windup > 0 ? 2 * (1 - e.windup / 0.35) : 0), 0, TAU); ctx.fill();
  ctx.restore();
  if (e.windup > 0) {
    const p = 1 - Math.max(0, e.windup) / 0.35;
    drawGlow(ctx, 0, 0, 54 + p * 16, '#ff5fb2', 0.35 + p * 0.25);
    ctx.strokeStyle = `rgba(255,140,210,${0.35 + p * 0.5})`;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.arc(0, 0, 30 + p * 8, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawCharger(ctx, e, t) {
  // exhaust flames
  const boosting = e.state === 'dash';
  for (const sy of [-9, 9]) {
    if (boosting) {
      const fl = 16 + Math.random() * 14;
      const fg = ctx.createLinearGradient(-22, 0, -22 - fl, 0);
      fg.addColorStop(0, '#fff1a8'); fg.addColorStop(0.45, '#ff9a3d'); fg.addColorStop(1, 'rgba(255,60,60,0)');
      ctx.fillStyle = fg;
      ctx.beginPath(); ctx.moveTo(-20, sy - 4.5); ctx.lineTo(-22 - fl, sy); ctx.lineTo(-20, sy + 4.5); ctx.closePath(); ctx.fill();
    }
    rrPath(ctx, -25, sy - 4.5, 10, 9, 3); ctx.fillStyle = '#3c2a3b'; ctx.fill();
    ctx.lineWidth = 2.4; ctx.strokeStyle = OUTLINE; ctx.stroke();
  }
  // body wedge
  ctx.beginPath();
  ctx.moveTo(-21, -12); ctx.lineTo(-7, -19); ctx.lineTo(14, -14); ctx.lineTo(23, 0);
  ctx.lineTo(14, 14); ctx.lineTo(-7, 19); ctx.lineTo(-21, 12); ctx.closePath();
  const bodyG = ctx.createLinearGradient(-18, -18, 22, 18);
  bodyG.addColorStop(0, '#ff8a6a'); bodyG.addColorStop(0.5, '#f0444f'); bodyG.addColorStop(1, '#981f38');
  ctx.fillStyle = bodyG; ctx.fill();
  ctx.lineWidth = 3.2; ctx.strokeStyle = OUTLINE; ctx.stroke();
  // armor stripe
  ctx.fillStyle = '#ffd23f'; rrPath(ctx, -15, -5, 20, 10, 4); ctx.fill();
  ctx.lineWidth = 2.2; ctx.strokeStyle = OUTLINE; ctx.stroke();
  ctx.fillStyle = '#1c2240';
  for (let i = 0; i < 3; i++) { rrPath(ctx, -12 + i * 6, -2.5, 3.5, 5, 1); ctx.fill(); }
  // glowing eyes
  for (const sy of [-7.5, 7.5]) {
    ctx.save(); ctx.translate(10, sy); ctx.rotate(sy < 0 ? 0.42 : -0.42);
    ctx.fillStyle = e.state === 'windup' ? '#fff6cf' : '#ffe066';
    ctx.beginPath(); ctx.ellipse(0, 0, 4.6, 2.5, 0, 0, TAU); ctx.fill();
    ctx.lineWidth = 1.8; ctx.strokeStyle = OUTLINE; ctx.stroke();
    ctx.restore();
  }
  // saw teeth
  ctx.fillStyle = '#f2e9dc';
  for (let i = -3; i <= 3; i++) {
    const y = i * 4.4;
    ctx.beginPath();
    ctx.moveTo(21, y - 2.2); ctx.lineTo(29 + (3 - Math.abs(i)) * 0.8, y); ctx.lineTo(21, y + 2.2); ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 1.4; ctx.strokeStyle = OUTLINE; ctx.stroke();
  }
  if (e.state === 'windup') {
    drawGlow(ctx, 18, 0, 36, '#ff6a4a', 0.45);
  }
}

function drawSniper(ctx, e, t) {
  // tripod feet
  for (const sy of [-1, 1]) {
    ctx.save(); ctx.rotate(sy * 0.48);
    rrPath(ctx, -26, -3.5, 20, 7, 3); ctx.fillStyle = '#31452c'; ctx.fill();
    ctx.lineWidth = 2.4; ctx.strokeStyle = OUTLINE; ctx.stroke();
    ctx.restore();
  }
  // rail gun
  rrPath(ctx, 2, -4, 44, 8, 3);
  const railG = ctx.createLinearGradient(0, -4, 0, 4);
  railG.addColorStop(0, '#c7dd9d'); railG.addColorStop(0.5, '#70854d'); railG.addColorStop(1, '#2e3a22');
  ctx.fillStyle = railG; ctx.fill();
  ctx.lineWidth = 2.6; ctx.strokeStyle = OUTLINE; ctx.stroke();
  ctx.fillStyle = e.state === 'aim' ? '#f6ffbd' : '#c9ff5a';
  rrPath(ctx, 41, -3, 7, 6, 2); ctx.fill();
  ctx.lineWidth = 1.8; ctx.strokeStyle = OUTLINE; ctx.stroke();
  // body (long)
  ctx.beginPath(); ctx.ellipse(-3, 0, 16, 12.5, 0, 0, TAU);
  const bg = ctx.createLinearGradient(-16, -12, 12, 12);
  bg.addColorStop(0, '#b7d877'); bg.addColorStop(0.5, '#6b8f43'); bg.addColorStop(1, '#344b28');
  ctx.fillStyle = bg; ctx.fill();
  ctx.lineWidth = 3.2; ctx.strokeStyle = OUTLINE; ctx.stroke();
  // hood/scope
  ctx.beginPath(); ctx.arc(4, 0, 8.5, 0, TAU); ctx.fillStyle = '#22301f'; ctx.fill();
  ctx.lineWidth = 2.6; ctx.strokeStyle = OUTLINE; ctx.stroke();
  ctx.beginPath(); ctx.arc(5.5, 0, 4.6, 0, TAU);
  ctx.fillStyle = e.state === 'aim' ? '#fffbd0' : '#d7ff6b'; ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(6.8, -1.3, 1.4, 0, TAU); ctx.fill();
  // shoulder pads
  ctx.fillStyle = '#516e35';
  for (const sy of [-10.5, 10.5]) { ctx.beginPath(); ctx.arc(-8, sy, 4.6, 0, TAU); ctx.fill(); ctx.lineWidth = 2.2; ctx.strokeStyle = OUTLINE; ctx.stroke(); }
  if (e.state === 'aim') drawGlow(ctx, 7, 0, 30, '#c9ff5a', 0.55);
}

function drawBomber(ctx, e, t) {
  const arming = e.state === 'arming';
  const pulse = 1 + (arming ? 0.12 * Math.sin(t * 34) : 0.04 * Math.sin(t * 6 + e.id));
  ctx.scale(pulse, pulse);
  // tiny legs
  for (const sy of [-8, 8]) {
    rrPath(ctx, -12, sy - 4, 12, 8, 4); ctx.fillStyle = '#5d4023'; ctx.fill();
    ctx.lineWidth = 2.4; ctx.strokeStyle = OUTLINE; ctx.stroke();
  }
  // sphere
  const bg = ctx.createRadialGradient(-6, -7, 2, 0, 0, 20);
  bg.addColorStop(0, '#fff6a8'); bg.addColorStop(0.42, '#ffd23f'); bg.addColorStop(1, '#d1701a');
  ctx.beginPath(); ctx.arc(0, 0, 18, 0, TAU); ctx.fillStyle = bg; ctx.fill();
  ctx.lineWidth = 3.2; ctx.strokeStyle = OUTLINE; ctx.stroke();
  // hazard band
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, 16.5, 0, TAU); ctx.clip();
  ctx.fillStyle = 'rgba(30,20,20,0.85)'; ctx.fillRect(-20, -3, 40, 7);
  ctx.fillStyle = '#ffd23f';
  for (let x = -24; x < 24; x += 9) { ctx.beginPath(); ctx.moveTo(x, 4); ctx.lineTo(x + 4, -4); ctx.lineTo(x + 7, -4); ctx.lineTo(x + 3, 4); ctx.fill(); }
  ctx.restore();
  // face plate
  rrPath(ctx, 2, -9, 12, 18, 6); ctx.fillStyle = '#171a2e'; ctx.fill();
  ctx.lineWidth = 2.6; ctx.strokeStyle = OUTLINE; ctx.stroke();
  ctx.fillStyle = arming ? '#ff6b6b' : '#fff1a8';
  for (const sy of [-4.5, 4.5]) { ctx.beginPath(); ctx.arc(9, sy, 2.5, 0, TAU); ctx.fill(); }
  // fuse
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(-5, -16); ctx.quadraticCurveTo(-10, -24, -4, -27); ctx.stroke();
  const spark = 3 + Math.random() * 2.4;
  drawGlow(ctx, -3, -28, 18, '#ffb03b', 0.8);
  ctx.fillStyle = '#fff4be'; starPath(ctx, -3, -28, spark + 2, spark * 0.5, 5, t * 3); ctx.fill();
  if (arming) {
    const p = 1 - Math.max(0, e.armTimer) / e.armMax;
    ctx.strokeStyle = `rgba(255,90,90,${0.5 + 0.4 * Math.sin(t * 30)})`;
    ctx.lineWidth = 3; ctx.setLineDash([8, 6]); ctx.beginPath(); ctx.arc(0, 0, 76 * p + 24, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    drawGlow(ctx, 0, 0, 48, '#ff5a5a', 0.3 + p * 0.3);
  }
}

function drawEliteTrim(ctx, e, t, r) {
  ctx.save();
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3;
  ctx.setLineDash([10, 7]); ctx.lineDashOffset = -t * 36;
  ctx.beginPath(); ctx.arc(0, 0, r + 8, 0, TAU); ctx.stroke();
  ctx.setLineDash([]);
  drawGlow(ctx, 0, 0, r * 2.5, '#ffd23f', 0.22);
  // crown
  ctx.rotate(-e.angle);
  ctx.translate(0, -r - 21 + Math.sin(t * 4 + e.id) * 2);
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  ctx.moveTo(-9, 5); ctx.lineTo(-10, -5); ctx.lineTo(-4, 0); ctx.lineTo(0, -7); ctx.lineTo(4, 0); ctx.lineTo(10, -5); ctx.lineTo(9, 5); ctx.closePath();
  ctx.fill(); ctx.lineWidth = 2.2; ctx.strokeStyle = OUTLINE; ctx.stroke();
  ctx.restore();
}

export function drawEnemy(ctx, e, t) {
  if (e.dead) return;
  if (e.isBoss) { drawBoss(ctx, e, t); return; }
  const def = ENEMIES[e.type];
  const R = def.r * (e.elite ? 1.22 : 1);
  ctx.save();
  ctx.translate(e.x, e.y + 9);
  ctx.fillStyle = 'rgba(2,4,14,0.38)';
  ctx.beginPath(); ctx.ellipse(0, 0, R * 1.15, R * 0.56, 0, 0, TAU); ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(e.x, e.y);
  const pop = Math.max(0, e.spawnPop || 0);
  const s = 1 + Math.sin(Math.min(1, pop / 0.32) * Math.PI) * 0.24;
  ctx.scale(s * (e.elite ? 1.22 : 1), s * (e.elite ? 1.22 : 1));
  if (e.type === 'charger' && e.state === 'windup') {
    ctx.translate(Math.sin(t * 76 + e.id) * 2, Math.cos(t * 63 + e.id) * 1.6);
  }
  ctx.rotate(e.angle || 0);
  if (e.elite) drawEliteTrim(ctx, e, t, def.r);
  // slow tint
  if (e.slowTimer > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(70,190,255,0.12)';
    ctx.beginPath(); ctx.arc(0, 0, def.r + 8, 0, TAU); ctx.fill();
    ctx.restore();
  }
  withHitFilter(ctx, e, () => {
    switch (e.type) {
      case 'grunt': drawGrunt(ctx, e, t); break;
      case 'turret': drawTurret(ctx, e, t); break;
      case 'charger': drawCharger(ctx, e, t); break;
      case 'sniper': drawSniper(ctx, e, t); break;
      case 'bomber': drawBomber(ctx, e, t); break;
      default: break;
    }
  });
  ctx.restore();
}

function drawBoss(ctx, e, t) {
  const x = e.x, y = e.y;
  ctx.save();
  // big shadow
  ctx.fillStyle = 'rgba(2,4,14,0.5)';
  ctx.beginPath(); ctx.ellipse(x + 4, y + 34, 72, 34, 0, 0, TAU); ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);
  if (e.spawnPop > 0) { const s = 0.5 + 0.5 * (1 - Math.max(0, e.spawnPop) / 0.8); ctx.scale(s, s); }

  // glow aura, color per phase
  const auraCol = e.phase === 1 ? '#ff8a3d' : e.phase === 2 ? '#ff4d8d' : '#ff3b3b';
  drawGlow(ctx, 0, 0, 144, auraCol, 0.28 + 0.08 * Math.sin(t * 4));
  if (e.state === 'dashWind') drawGlow(ctx, 0, 0, 160, '#ffd23f', 0.32);

  // spinning outer gear ring (unrotated by aim)
  ctx.save();
  ctx.rotate(t * (0.25 + e.phase * 0.08));
  for (let i = 0; i < 18; i++) {
    ctx.save(); ctx.rotate((i / 18) * TAU);
    rrPath(ctx, 66, -7, 15, 14, 3);
    const tg = ctx.createLinearGradient(66, -7, 81, 7);
    tg.addColorStop(0, '#5a3750'); tg.addColorStop(1, '#2a1730');
    ctx.fillStyle = tg; ctx.fill();
    ctx.lineWidth = 2.6; ctx.strokeStyle = OUTLINE; ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath(); ctx.arc(0, 0, 64, 0, TAU); ctx.fillStyle = '#22112b'; ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = OUTLINE; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 57, 0, TAU);
  ctx.lineWidth = 3; ctx.strokeStyle = hexToRgba(auraCol, 0.8); ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.rotate(e.angle);
  if (e.state === 'dashWind') ctx.translate(Math.sin(t * 90) * 2.5, Math.cos(t * 77) * 2);
  if (e.hitFlash > 0) ctx.filter = 'brightness(1.9) saturate(1.25)';

  // shoulder cannon pods
  for (const sy of [-1, 1]) {
    ctx.save();
    ctx.translate(-8, sy * 49);
    rrPath(ctx, -22, -15, 46, 30, 10);
    const pg = ctx.createLinearGradient(0, -15, 0, 15);
    pg.addColorStop(0, sy < 0 ? '#85516b' : '#3f2b4d');
    pg.addColorStop(1, sy < 0 ? '#3e2748' : '#21172f');
    ctx.fillStyle = pg; ctx.fill();
    ctx.lineWidth = 3.4; ctx.strokeStyle = OUTLINE; ctx.stroke();
    // hazard stripe
    ctx.save(); rrPath(ctx, -13, -5, 26, 10, 4); ctx.clip();
    ctx.fillStyle = '#1a1226'; ctx.fillRect(-14, -6, 28, 12);
    ctx.fillStyle = '#ffd23f';
    for (let k = -16; k < 16; k += 9) { ctx.beginPath(); ctx.moveTo(k, 6); ctx.lineTo(k + 5, -6); ctx.lineTo(k + 9, -6); ctx.lineTo(k + 4, 6); ctx.fill(); }
    ctx.restore();
    // twin barrels
    for (const by of [-5.5, 5.5]) {
      rrPath(ctx, 22, by - 3.5, 26, 7, 2.5);
      ctx.fillStyle = '#6c738f'; ctx.fill();
      ctx.lineWidth = 2.4; ctx.strokeStyle = OUTLINE; ctx.stroke();
      ctx.fillStyle = e.state === 'dashWind' ? '#fff1a8' : auraCol;
      rrPath(ctx, 44, by - 3, 5, 6, 1.5); ctx.fill();
    }
    ctx.restore();
  }

  // central chassis
  ctx.beginPath(); ctx.arc(0, 0, 49, 0, TAU);
  const cg = ctx.createRadialGradient(-14, -18, 6, 0, 0, 54);
  cg.addColorStop(0, '#8b6380'); cg.addColorStop(0.45, '#55354f'); cg.addColorStop(1, '#241428');
  ctx.fillStyle = cg; ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = OUTLINE; ctx.stroke();
  // armor plate segments
  ctx.strokeStyle = 'rgba(7,10,24,0.85)'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(0, 0, 39, -0.7, 0.7); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 39, Math.PI - 0.55, Math.PI + 0.55); ctx.stroke();
  // head / reactor housing pointing forward
  ctx.beginPath(); ctx.ellipse(14, 0, 25, 30, 0, 0, TAU);
  ctx.fillStyle = '#2a1a35'; ctx.fill();
  ctx.lineWidth = 3.2; ctx.strokeStyle = OUTLINE; ctx.stroke();
  // hazard brow plates
  ctx.fillStyle = '#ffd23f';
  rrPath(ctx, 30, -24, 7, 15, 2.5); ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2; ctx.stroke();
  rrPath(ctx, 30, 9, 7, 15, 2.5); ctx.fill(); ctx.stroke();
  // reactor eye
  const pulse = 0.8 + 0.2 * Math.sin(t * 6);
  drawGlow(ctx, 20, 0, 50 + 8 * pulse, auraCol, 0.62);
  ctx.beginPath(); ctx.arc(20, 0, 19, 0, TAU); ctx.fillStyle = '#0e1224'; ctx.fill();
  ctx.lineWidth = 3.2; ctx.strokeStyle = OUTLINE; ctx.stroke();
  const eyeG = ctx.createRadialGradient(22, -3, 1, 20, 0, 15);
  eyeG.addColorStop(0, '#ffffff'); eyeG.addColorStop(0.3, '#ffe38a'); eyeG.addColorStop(0.62, auraCol); eyeG.addColorStop(1, '#5c1230');
  ctx.beginPath(); ctx.ellipse(20, 0, 14, 13, 0, 0, TAU); ctx.fillStyle = eyeG; ctx.fill();
  // slit pupil
  ctx.fillStyle = 'rgba(15,10,26,0.85)';
  ctx.beginPath(); ctx.ellipse(24, 0, 3.2, 9.5 * (0.55 + 0.3 * pulse), 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath(); ctx.arc(17, -5, 2.6, 0, TAU); ctx.fill();
  // vents along back
  ctx.strokeStyle = 'rgba(7,10,24,0.8)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath(); ctx.moveTo(-32, i * 8 - 2); ctx.lineTo(-20, i * 8 - 2); ctx.stroke();
  }
  // phase cracks
  if (e.phase >= 2) {
    ctx.strokeStyle = e.phase === 3 ? '#ffe27a' : '#ff8fbd'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(-30, -26); ctx.lineTo(-19, -17); ctx.lineTo(-25, -8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-12, 35); ctx.lineTo(-4, 24); ctx.lineTo(-11, 17); ctx.stroke();
  }
  if (e.phase >= 3) {
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(-4, -38); ctx.lineTo(4, -28); ctx.lineTo(-3, -21); ctx.lineTo(6, -12); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-20, 31); ctx.lineTo(-27, 21); ctx.lineTo(-20, 13); ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
}

// ------------------------------------------------------------------ bullets
export function drawPlayerBullet(ctx, b) {
  const sp = Math.hypot(b.vx, b.vy) || 1;
  const ang = Math.atan2(b.vy, b.vx);
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(ang);
  const col = b.crit ? '#ffd23f' : '#4be7ff';
  drawGlow(ctx, 0, 0, b.crit ? 24 : 17, col, 0.72);
  // tail
  const trail = ctx.createLinearGradient(-22, 0, 4, 0);
  trail.addColorStop(0, 'rgba(80,230,255,0)');
  trail.addColorStop(1, b.crit ? 'rgba(255,220,100,0.85)' : 'rgba(110,240,255,0.85)');
  ctx.fillStyle = trail;
  ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(-2, -2.2); ctx.lineTo(2, 0); ctx.lineTo(-2, 2.2); ctx.closePath(); ctx.fill();
  // core
  ctx.beginPath(); ctx.ellipse(1, 0, b.crit ? 8 : 6.5, b.crit ? 4 : 3.4, 0, 0, TAU);
  ctx.fillStyle = b.crit ? '#ffe27a' : '#b8f7ff'; ctx.fill();
  ctx.lineWidth = 1.8; ctx.strokeStyle = b.crit ? '#6b3a00' : '#0b3a59'; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(2.4, -0.8, 2.4, 1.1, 0, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill();
  ctx.restore();
}

export function drawEnemyBullet(ctx, b, t) {
  const col = b.color || '#ff5a8d';
  const r = b.r || 6;
  ctx.save();
  ctx.translate(b.x, b.y);
  drawGlow(ctx, 0, 0, r * 3.2, col, 0.58);
  if (b.kind === 'needle') {
    const ang = Math.atan2(b.vy, b.vx);
    ctx.rotate(ang);
    ctx.lineCap = 'round';
    ctx.strokeStyle = col; ctx.lineWidth = r * 2.1;
    ctx.beginPath(); ctx.moveTo(-r * 1.9, 0); ctx.lineTo(r * 1.6, 0); ctx.stroke();
    ctx.strokeStyle = '#fff6d6'; ctx.lineWidth = r * 0.8;
    ctx.beginPath(); ctx.moveTo(-r * 0.9, 0); ctx.lineTo(r * 1.5, 0); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 0.5, 0, 0, r);
    g.addColorStop(0, '#fffbe8'); g.addColorStop(0.45, col); g.addColorStop(1, col);
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = Math.max(1.6, r * 0.3); ctx.strokeStyle = 'rgba(7,10,24,0.9)'; ctx.stroke();
    ctx.beginPath(); ctx.arc(-r * 0.28, -r * 0.3, r * 0.3, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill();
    if (b.kind === 'big' || r >= 8) {
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, 0, r + 3 + Math.sin(t * 9 + b.seed) * 1.2, 0, TAU); ctx.stroke();
    }
  }
  ctx.restore();
}

// ------------------------------------------------------------------ effects
export function drawParticle(ctx, p) {
  const a = Math.max(0, p.life / p.maxLife);
  if (p.type === 'spark') {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = p.color; ctx.lineWidth = p.size; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
    ctx.stroke();
    ctx.restore();
  } else if (p.type === 'smoke') {
    ctx.save();
    ctx.globalAlpha = a * 0.5;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.8 - a * 0.8), 0, TAU); ctx.fill();
    ctx.restore();
  } else if (p.type === 'shard') {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.size, -p.size * 0.45, p.size * 2, p.size * 0.9);
    ctx.restore();
  } else if (p.type === 'star') {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0);
    ctx.fillStyle = p.color;
    starPath(ctx, 0, 0, p.size * 2.2, p.size * 0.8, 4, 0); ctx.fill();
    ctx.restore();
  } else if (p.type === 'bolt') {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0);
    ctx.fillStyle = p.color; ctx.strokeStyle = '#5a3408'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, p.size, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#5a3408'; ctx.beginPath(); ctx.arc(0, 0, p.size * 0.36, 0, TAU); ctx.fill();
    ctx.restore();
  } else {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.4, p.size * (0.35 + a * 0.65)), 0, TAU); ctx.fill();
    ctx.restore();
  }
}

export function drawShockwave(ctx, s) {
  const k = 1 - Math.max(0, s.life) / s.maxLife;
  const r = s.r0 + (s.r1 - s.r0) * (1 - Math.pow(1 - k, 2.2));
  const a = Math.pow(1 - k, 1.4);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = a;
  ctx.strokeStyle = s.color; ctx.lineWidth = s.width * (1 - k * 0.65);
  ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, TAU); ctx.stroke();
  ctx.globalAlpha = a * 0.45;
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1, s.width * 0.3 * (1 - k));
  ctx.beginPath(); ctx.arc(s.x, s.y, Math.max(1, r - 4), 0, TAU); ctx.stroke();
  ctx.restore();
}

export function drawBeam(ctx, b) {
  const a = Math.max(0, b.life / b.maxLife);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = a;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const pass of [0, 1]) {
    ctx.beginPath();
    b.points.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.strokeStyle = pass === 0 ? b.color : '#ffffff';
    ctx.lineWidth = pass === 0 ? 8 : 2.4;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawFloatingText(ctx, ft) {
  const p = 1 - Math.max(0, ft.life) / ft.maxLife;
  const a = ft.life > ft.maxLife * 0.65 ? (ft.maxLife - ft.life) / (ft.maxLife * 0.35) : Math.max(0, ft.life / (ft.maxLife * 0.65));
  const scale = 0.7 + Math.min(1, p * 7) * 0.4;
  ctx.save();
  ctx.globalAlpha = Math.min(1, a);
  ctx.translate(ft.x, ft.y - p * 28);
  ctx.scale(scale, scale);
  ctx.font = ft.font || '800 21px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(6,8,20,0.9)'; ctx.lineJoin = 'round';
  ctx.strokeText(ft.text, 0, 0);
  ctx.fillStyle = ft.color || '#fff7df';
  ctx.fillText(ft.text, 0, 0);
  ctx.restore();
}

export function drawCrosshair(ctx, x, y, t, firing) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalCompositeOperation = 'lighter';
  const col = firing ? '#ffd23f' : '#6feaff';
  drawGlow(ctx, 0, 0, firing ? 28 : 20, col, 0.35);
  ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.lineCap = 'round';
  const gap = firing ? 5 : 6.5, len = 8;
  ctx.rotate(firing ? Math.PI / 4 + t * 1.8 : 0);
  for (let i = 0; i < 4; i++) {
    ctx.save(); ctx.rotate((i / 4) * TAU);
    ctx.beginPath(); ctx.moveTo(gap, 0); ctx.lineTo(gap + len, 0); ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath(); ctx.arc(0, 0, 15, 0, TAU);
  ctx.globalAlpha = 0.5; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 0, 1.8, 0, TAU); ctx.fill();
  ctx.restore();
}

// -------------------------------------------------------------- title hero
export function drawHeroArt(ctx, w, h, t) {
  ctx.clearRect(0, 0, w, h);
  const cx = w * 0.5, cy = h * 0.52;
  // radial back glow
  const bg = ctx.createRadialGradient(cx, cy, 20, cx, cy, w * 0.48);
  bg.addColorStop(0, 'rgba(56,160,255,0.32)');
  bg.addColorStop(0.45, 'rgba(73,58,190,0.15)');
  bg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

  // rotating gear halo
  ctx.save();
  ctx.translate(cx, cy + 6);
  ctx.rotate(t * 0.16);
  ctx.strokeStyle = 'rgba(255,210,63,0.55)'; ctx.lineWidth = 7;
  for (let i = 0; i < 20; i++) {
    ctx.save(); ctx.rotate((i / 20) * TAU);
    rrPath(ctx, 196, -11, 24, 22, 5); ctx.fillStyle = 'rgba(255,196,50,0.75)'; ctx.fill();
    ctx.restore();
  }
  ctx.beginPath(); ctx.arc(0, 0, 186, 0, TAU);
  ctx.strokeStyle = 'rgba(255,210,63,0.72)'; ctx.lineWidth = 12; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 168, 0, TAU);
  ctx.strokeStyle = 'rgba(8,12,30,0.9)'; ctx.lineWidth = 14; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 152, 0, TAU);
  ctx.strokeStyle = 'rgba(88,226,255,0.75)'; ctx.lineWidth = 3; ctx.setLineDash([22, 14]); ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // diagonal speed stripes
  ctx.save();
  ctx.translate(cx - 30, cy - 10);
  for (let i = 0; i < 6; i++) {
    const off = ((t * 80 + i * 66) % 330) - 150;
    ctx.strokeStyle = `rgba(94,226,255,${0.1 + i * 0.035})`;
    ctx.lineWidth = 3 + (i % 2) * 2;
    ctx.beginPath(); ctx.moveTo(off, -220 + i * 5); ctx.lineTo(off - 140, 230 + i * 5); ctx.stroke();
  }
  ctx.restore();

  // orbiting bolts & stray bullets
  for (let i = 0; i < 7; i++) {
    const a = t * 0.5 + i * 0.9;
    const rad = 212 + Math.sin(t * 1.3 + i) * 16;
    const bx = cx + Math.cos(a) * rad, by = cy + Math.sin(a) * rad * 0.88;
    drawPickup(ctx, { kind: i === 2 ? 'heart' : 'bolt', x: bx, y: by, age: 1, seed: i * 2.3 }, t);
  }
  // bullet stream to the right
  for (let i = 0; i < 5; i++) {
    const p = ((t * 1.4 + i * 0.23) % 1);
    const bx = cx + 120 + p * 175;
    const by = cy - 12 + (i - 2) * 13 * p - p * p * 10;
    ctx.save();
    ctx.globalAlpha = Math.sin(p * Math.PI) * 0.9;
    drawPlayerBullet(ctx, { x: bx, y: by, vx: 400, vy: -14, crit: i === 0 });
    ctx.restore();
  }

  // hero
  const fake = {
    x: cx - 16, y: cy + 18, aim: -0.28 + Math.sin(t * 0.9) * 0.06,
    walkPhase: t * 2.8, shield: 1, muzzleFlash: Math.max(0, Math.sin(t * 3.4) * 0.5 + 0.15),
    recoil: 0.15, dashActive: 0,
  };
  // ground shadow glow ellipse
  ctx.save();
  ctx.translate(cx, cy + 184);
  const sh = ctx.createRadialGradient(0, 0, 5, 0, 0, 180);
  sh.addColorStop(0, 'rgba(0,0,0,0.55)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sh; ctx.scale(1, 0.22); ctx.beginPath(); ctx.arc(0, 0, 180, 0, TAU); ctx.fill();
  ctx.restore();
  drawPlayer(ctx, fake, t, { scale: 3.55 });

  // action caption chip on art
  ctx.save();
  ctx.translate(w * 0.13, h * 0.87);
  ctx.rotate(-0.045);
  rrPath(ctx, 0, 0, 238, 46, 9);
  ctx.fillStyle = '#ffd23f'; ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = OUTLINE; ctx.stroke();
  ctx.fillStyle = '#11152c';
  ctx.font = '800 23px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('WRENCH FIRST. ASK NEVER.', 119, 24);
  ctx.restore();
}
