// ---------------------------------------------------------------------------
// BOLTBOUND — game loop, state, combat, AI, UI wiring
// ---------------------------------------------------------------------------
import {
  W, H, ARENA, BOUNDS, TOTAL_SECTORS, MODS, MOD_BY_ID, RARITY, UPGRADES,
  GATE_DEFS, FIRST_GATE, ENEMIES, SECTOR_PALETTES,
  buildEncounter, rollGateChoices, rollModChoices,
} from './data.js';
import {
  drawSpace, drawArena, drawBossArenaWarning, drawSpawnTelegraphs,
  drawEnemyTelegraphs, drawPickup, drawPlayer, drawGhost, drawEnemy,
  drawPlayerBullet, drawEnemyBullet, drawParticle, drawShockwave, drawBeam,
  drawFloatingText, drawCrosshair, drawHeroArt, drawGlow,
} from './draw.js';
import { AudioEngine } from './audio.js';

const TAU = Math.PI * 2;
const $ = (id) => document.getElementById(id);
const audio = new AudioEngine();
const META_KEY = 'boltbound_meta_v1';
const isCoarse = (() => {
  try { return window.matchMedia('(pointer: coarse)').matches; } catch { return false; }
})();

// ------------------------------------------------------------------ elements
const els = {};
for (const id of [
  'game', 'hero-canvas', 'hud', 'hearts', 'shield-pips', 'sector-tag', 'sector-name',
  'wave-label', 'wave-fill', 'enemy-count', 'bolt-amount', 'run-time', 'btn-pause',
  'weapon-name', 'mod-list', 'dash-fill', 'dash-label', 'pulse-fill', 'pulse-label',
  'boss-bar', 'boss-phase', 'boss-fill', 'banner', 'hurt-vignette', 'shield-vignette',
  'title-screen', 'howto-screen', 'workshop-screen', 'reward-screen', 'pause-screen',
  'end-screen', 'btn-start', 'btn-workshop', 'btn-workshop-top', 'btn-howto',
  'btn-sound-top', 'stat-best', 'stat-bank', 'stat-runs', 'bank-label', 'bank-pill-top',
  'title-run-label', 'workshop-close', 'workshop-bank', 'workshop-grid', 'howto-close',
  'howto-start', 'reward-kicker', 'reward-title', 'reward-sub', 'reward-mods',
  'reward-gates', 'gate-row', 'reward-foot', 'btn-reroll', 'reward-picked', 'workshop-done',
  'btn-resume', 'btn-pause-end', 'btn-pause-quit', 'btn-sound-pause',
  'end-kicker', 'end-title', 'end-sub', 'end-stats', 'end-mods', 'btn-again', 'btn-hangar',
  'touch-ui', 'move-zone', 'move-knob', 'aim-zone', 'aim-knob', 'btn-dash-touch',
  'btn-pulse-touch',
]) els[id] = $(id);

const ctx = els.game.getContext('2d');
els.game.width = W * 1.5;
els.game.height = H * 1.5;

// --------------------------------------------------------------------- state
const defaultMeta = () => ({ bolts: 0, upgrades: {}, bestStage: 0, runs: 0, wins: 0 });

function loadMeta() {
  const m = defaultMeta();
  try {
    const raw = JSON.parse(localStorage.getItem(META_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      m.bolts = Number.isFinite(raw.bolts) ? Math.max(0, Math.floor(raw.bolts)) : 0;
      m.bestStage = Number.isFinite(raw.bestStage) ? Math.max(0, Math.floor(raw.bestStage)) : 0;
      m.runs = Number.isFinite(raw.runs) ? Math.max(0, Math.floor(raw.runs)) : 0;
      m.wins = Number.isFinite(raw.wins) ? Math.max(0, Math.floor(raw.wins)) : 0;
      if (raw.upgrades && typeof raw.upgrades === 'object') {
        for (const up of UPGRADES) {
          const lvl = Math.floor(Number(raw.upgrades[up.id]) || 0);
          if (lvl > 0) m.upgrades[up.id] = Math.min(up.max, lvl);
        }
      }
    }
  } catch { /* private mode or corrupt storage */ }
  return m;
}
function saveMeta() {
  try { localStorage.setItem(META_KEY, JSON.stringify(S.meta)); } catch { /* ignore */ }
}

const S = {
  mode: 'title',
  t: 0,
  last: 0,
  meta: loadMeta(),
  isTouch: isCoarse,
  player: null,
  enemies: [], eBullets: [], pBullets: [], pickups: [], particles: [],
  texts: [], shockwaves: [], beams: [], telegraphs: [], ghosts: [], timers: [],
  run: null,
  room: null,
  roomState: null,
  stage: 1,
  currentGate: FIRST_GATE,
  roomBoltMult: 1,
  reward: null,
  effects: { shake: 0, hurtFlash: 0, shieldFlash: 0, boltPop: 0, vignette: 0 },
  bannerTimer: 0,
  deathTimer: 0,
  keys: {},
  mouse: { x: W / 2, y: H / 2 - 80, down: false },
  touch: {
    moveId: null, moveX: 0, moveY: 0, aimId: null, aimX: 0, aimY: 0, aimActive: false,
  },
  nextId: 1,
  hudCache: {},
};

const SCREEN_IDS = [
  'title-screen', 'howto-screen', 'workshop-screen', 'reward-screen', 'pause-screen', 'end-screen',
];

// ------------------------------------------------------------------- helpers
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const pad2 = (n) => String(n).padStart(2, '0');
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const fmtTime = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
};
const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

function angleTurn(cur, target, rate, dt) {
  let d = ((target - cur + Math.PI * 3) % TAU) - Math.PI;
  return cur + d * Math.min(1, rate * dt);
}

function clampArena(o, pad = 0) {
  const cx = ARENA.x + ARENA.w / 2, cy = ARENA.y + ARENA.h / 2;
  const hw = ARENA.w / 2 - pad, hh = ARENA.h / 2 - pad;
  const r = Math.max(0, ARENA.r - pad);
  const ix = hw - r, iy = hh - r;
  const dx = o.x - cx, dy = o.y - cy;
  const sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
  const ax = Math.abs(dx), ay = Math.abs(dy);
  const qx = ax - ix, qy = ay - iy;
  if (qx > 0 && qy > 0) {
    const d = Math.hypot(qx, qy);
    if (d > r) {
      const k = r / d;
      o.x = cx + sx * (ix + qx * k);
      o.y = cy + sy * (iy + qy * k);
    }
  } else {
    if (ax > hw) o.x = cx + sx * hw;
    if (ay > hh) o.y = cy + sy * hh;
  }
}

function healPlayer(amount, silent = false) {
  const p = S.player;
  if (!p || !p.alive) return 0;
  const before = p.hp;
  p.hp = Math.min(p.maxHp, p.hp + amount);
  const gained = p.hp - before;
  if (gained > 0 && !silent) {
    addFloatingText(p.x, p.y - 40, `+${gained} ♥`, '#7dffb0', { font: '800 24px "Barlow Condensed", sans-serif' });
    audio.play('heart');
  }
  return gained;
}

// ------------------------------------------------------------------ UI shell
function setScreen(name) {
  const showMap = {
    title: ['title-screen'], howto: ['title-screen', 'howto-screen'],
    workshop: ['title-screen', 'workshop-screen'], reward: ['reward-screen'],
    paused: ['pause-screen'], end: ['end-screen'], playing: [],
  };
  const show = showMap[name] || [];
  for (const id of SCREEN_IDS) els[id].classList.toggle('hidden', !show.includes(id));
  els.hud.classList.toggle('hidden', !(name === 'playing' || name === 'paused'));
  document.body.dataset.mode = name;
  if (name !== 'playing') {
    S.keys = {};
    S.mouse.down = false;
    resetSticks();
  }
}

function showBanner(kicker, title, sub, accent = '#ffd23f', duration = 2.2) {
  const el = els.banner;
  el.style.setProperty('--banner-accent', accent);
  el.innerHTML = `
    <div class="banner-kicker">${kicker}</div>
    <div class="banner-title">${title}</div>
    ${sub ? `<div class="banner-sub">${sub}</div>` : ''}
    <div class="banner-line"><i style="animation-duration:${duration}s"></i></div>`;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  S.bannerTimer = duration;
}
function hideBanner() {
  S.bannerTimer = 0;
  els.banner.classList.remove('show');
}
function updateBanner(dt) {
  if (S.bannerTimer > 0) {
    S.bannerTimer -= dt;
    if (S.bannerTimer <= 0) els.banner.classList.remove('show');
  }
}

function refreshTitleUI() {
  const m = S.meta;
  els['stat-best'].textContent = m.bestStage > 0 ? `${pad2(m.bestStage)}/06` : '—';
  els['stat-bank'].textContent = m.bolts;
  els['stat-runs'].textContent = m.runs;
  els['bank-label'].textContent = m.bolts;
  els['bank-pill-top'].textContent = m.bolts;
  els['workshop-bank'].textContent = m.bolts;
  els['title-run-label'].textContent = `RUN ${pad2(m.runs + 1)}`;
}

function refreshSoundUI() {
  for (const btn of document.querySelectorAll('.sound-toggle')) {
    btn.classList.toggle('muted', audio.muted);
    btn.setAttribute('aria-label', audio.muted ? 'Unmute sound' : 'Mute sound');
    const label = btn.querySelector('.snd-label');
    if (label) label.textContent = audio.muted ? 'SOUND OFF' : 'SOUND ON';
  }
}

function toggleSound() {
  audio.init();
  audio.toggleMuted();
  refreshSoundUI();
  if (!audio.muted && !audio.musicOn) audio.startMusic();
}

// ------------------------------------------------------------------ workshop
function renderWorkshop() {
  els['workshop-bank'].textContent = S.meta.bolts;
  els['workshop-grid'].innerHTML = UPGRADES.map(up => {
    const lvl = S.meta.upgrades[up.id] || 0;
    const maxed = lvl >= up.max;
    const cost = maxed ? 0 : up.costs[lvl];
    const can = !maxed && S.meta.bolts >= cost;
    const pips = Array.from({ length: up.max }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('');
    return `
      <article class="up-card ${maxed ? 'maxed' : ''}">
        <div class="up-head">
          <span class="up-badge">${up.badge}</span>
          <div><span class="up-kicker">HANGAR PART // LV ${lvl}/${up.max}</span><h3>${up.name}</h3></div>
        </div>
        <p>${up.desc}</p>
        <div class="up-pips">${pips}</div>
        <button class="up-buy" data-upgrade="${up.id}" ${can ? '' : 'disabled'}>
          ${maxed ? 'MAXED OUT' : `<span>INSTALL UPGRADE</span><b>${cost} <i class="bolt-ico">✦</i></b>`}
        </button>
      </article>`;
  }).join('');
}

function buyUpgrade(id) {
  const up = UPGRADES.find(u => u.id === id);
  if (!up) return;
  const lvl = S.meta.upgrades[id] || 0;
  if (lvl >= up.max) { audio.play('deny'); return; }
  const cost = up.costs[lvl];
  if (S.meta.bolts < cost) {
    audio.play('deny');
    const card = els['workshop-grid'].querySelector(`[data-upgrade="${id}"]`);
    if (card) { card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); }
    return;
  }
  S.meta.bolts -= cost;
  S.meta.upgrades[id] = lvl + 1;
  saveMeta();
  audio.play('buy');
  renderWorkshop();
  refreshTitleUI();
}

function openModal(name) {
  audio.init();
  audio.play('click');
  if (name === 'workshop') renderWorkshop();
  S.mode = name;
  setScreen(name);
}
function closeModal() {
  if (S.mode !== 'howto' && S.mode !== 'workshop') return;
  audio.play('click');
  S.mode = 'title';
  setScreen('title');
  refreshTitleUI();
}

// -------------------------------------------------------------- fx factories
function addParticle(p) {
  if (S.particles.length > 700) S.particles.shift();
  S.particles.push(p);
}

function burst(x, y, count, color, opts = {}) {
  const speed = opts.speed ?? 180;
  const life = opts.life ?? 0.45;
  const size = opts.size ?? 3;
  const baseAng = opts.angle ?? 0;
  const spread = opts.spread ?? TAU;
  for (let i = 0; i < count; i++) {
    const a = spread >= TAU ? Math.random() * TAU : baseAng + (Math.random() - 0.5) * spread;
    const sp = speed * (0.35 + Math.random() * 0.75);
    const l = life * (0.6 + Math.random() * 0.6);
    addParticle({
      type: opts.type || 'spark', x: x + rand(-3, 3), y: y + rand(-3, 3),
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: l, maxLife: l,
      size: size * (0.7 + Math.random() * 0.6), color, drag: opts.drag ?? 2.4,
      rot: Math.random() * TAU, spin: rand(-8, 8), grav: opts.grav || 0,
    });
  }
}

function addShockwave(x, y, r0, r1, color, life = 0.4, width = 8) {
  S.shockwaves.push({ x, y, r0, r1, color, life, maxLife: life, width });
}

function addFloatingText(x, y, text, color = '#fff7df', opts = {}) {
  if (S.texts.length > 55) S.texts.shift();
  S.texts.push({
    x, y, text, color, font: opts.font || '800 21px "Barlow Condensed", sans-serif',
    life: opts.life || 0.8, maxLife: opts.life || 0.8,
  });
}

function later(delay, fn) { S.timers.push({ t: delay, fn }); }

function updateTimers(dt) {
  if (!S.timers.length) return;
  const due = [];
  for (const tm of S.timers) { tm.t -= dt; if (tm.t <= 0) due.push(tm); }
  S.timers = S.timers.filter(tm => tm.t > 0);
  for (const tm of due) tm.fn();
}

function ringBullets(x, y, count, speed, offset, opts = {}) {
  for (let i = 0; i < count; i++) {
    const a = offset + (i / count) * TAU;
    spawnEBullet(x + Math.cos(a) * (opts.originR || 0), y + Math.sin(a) * (opts.originR || 0), a, speed, opts);
  }
}

function spawnEBullet(x, y, angle, speed, opts = {}) {
  if (S.eBullets.length > 820) return;
  S.eBullets.push({
    x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
    r: opts.r || 6, color: opts.color || '#ff5a8d', kind: opts.kind || 'orb',
    life: opts.life || 7, seed: Math.random() * 10, dead: false,
  });
}

function clearEnemyBullets(convert = true) {
  let converted = 0;
  for (const b of S.eBullets) {
    if (b.dead) continue;
    b.dead = true;
    if (convert && converted < 110) {
      converted++;
      addParticle({
        type: 'dot', x: b.x, y: b.y, vx: rand(-50, 50), vy: rand(-50, 50),
        life: 0.35, maxLife: 0.35, size: 3, color: '#fff1c4', drag: 2, grav: 0,
      });
    }
  }
}

// --------------------------------------------------------------- player setup
function createPlayer() {
  const p = {
    x: ARENA.x + ARENA.w / 2, y: ARENA.y + ARENA.h * 0.72, r: 15,
    aim: -Math.PI / 2, vx: 0, vy: 0, walkPhase: 0, alive: true,
    maxHp: 5, hp: 5, moveSpeed: 286,
    damage: 11, fireInterval: 0.158, projectiles: 1, spread: 0.04, bulletSpeed: 920,
    critChance: 0.05, critMult: 2.0, pierce: 0, bounces: 0,
    explRadius: 0, explDmg: 0, chainChance: 0, chainDmg: 0, chainJumps: 0,
    slowChance: 0, slowAmount: 0.25, slowDur: 0, killHealChance: 0, healOnClear: 0,
    rearShots: 0, shieldMax: 0, shield: 0, dashDamage: 20,
    dashCd: 1.5, dashCdMult: 1, pulseCd: 7, pulseCdMult: 1,
    pulseRadius: 235, pulseDamage: 42, magnetRadius: 118, boltMult: 1,
    roomDmgMult: 1, fireTimer: 0, recoil: 0, muzzleFlash: 0, invuln: 1.4,
    dashActive: 0, dashTimer: 0, dashDirX: 0, dashDirY: 1, dashHit: [],
    pulseTimer: 0, dashTotal: 1, pulseTotal: 1,
  };
  for (const up of UPGRADES) {
    const lvl = S.meta.upgrades[up.id] || 0;
    if (lvl > 0) up.apply(p, lvl);
  }
  p.hp = p.maxHp;
  p.shield = p.shieldMax;
  return p;
}

function startRun() {
  audio.init();
  audio.startMusic();
  audio.setBossMode(false);
  audio.play('click');
  S.run = {
    mods: [], bolts: 0, kills: 0, damageDealt: 0, startTime: performance.now(),
    settled: false, victory: false, bonus: 0,
  };
  S.meta.runs += 1;
  saveMeta();
  S.player = createPlayer();
  S.stage = 1;
  S.currentGate = FIRST_GATE;
  S.reward = null;
  S.timers = [];
  S.deathTimer = 0;
  S.effects.shake = 0; S.effects.hurtFlash = 0; S.effects.shieldFlash = 0;
  enterRoom(1, FIRST_GATE, true);
}

function enterRoom(stage, gate, first = false) {
  const p = S.player;
  S.stage = stage;
  S.currentGate = gate;
  S.mode = 'playing';
  S.reward = null;
  S.enemies = []; S.eBullets = []; S.pBullets = []; S.pickups = [];
  S.particles = []; S.texts = []; S.shockwaves = []; S.beams = [];
  S.telegraphs = []; S.ghosts = []; S.timers = [];
  S.effects.shake = 0; S.effects.hurtFlash = 0; S.effects.shieldFlash = 0;
  S.deathTimer = 0;
  hideBanner();

  // gate effects
  let healed = 0;
  if (!first) {
    if (gate.heal) healed = healPlayer(gate.heal, true);
    if (gate.bolts) S.run.bolts += gate.bolts;
  }
  S.roomBoltMult = gate.scrapMult || 1;
  p.roomDmgMult = gate.dmgMult || 1;
  p.shield = p.shieldMax;
  p.x = ARENA.x + ARENA.w / 2;
  p.y = ARENA.y + ARENA.h * 0.72;
  p.vx = 0; p.vy = 0;
  p.aim = -Math.PI / 2;
  p.dashActive = 0; p.dashTimer = 0; p.pulseTimer = 0; p.fireTimer = 0;
  p.invuln = 1.3; p.muzzleFlash = 0; p.recoil = 0; p.dashHit = [];

  const archetype = stage >= TOTAL_SECTORS ? 'boss' : gate.archetype;
  const name = stage >= TOTAL_SECTORS ? 'TITAN REACTOR' : gate.name;
  const theme = stage >= TOTAL_SECTORS ? 'boss'
    : (SECTOR_PALETTES[archetype] ? archetype : 'dock');
  S.room = {
    stage, name, archetype, gate, theme,
    pal: SECTOR_PALETTES[theme], boss: stage >= TOTAL_SECTORS,
  };
  const waves = stage >= TOTAL_SECTORS ? [] : buildEncounter(stage, archetype);
  const total = waves.reduce((n, w) => n + w.length, 0);
  S.roomState = {
    waves, waveIndex: -1, waveTimer: 1.1, introTimer: 1.7, totalEnemies: total,
    killed: 0, cleared: false, clearing: false, clearTimer: 0, bossSpawned: false,
    bossDefeated: false,
  };
  setScreen('playing');
  if (S.isTouch) document.documentElement.classList.add('is-touch');
  const accent = stage >= TOTAL_SECTORS ? '#ff4d6d' : (gate.accent || '#ffd23f');
  const kicker = stage >= TOTAL_SECTORS ? 'WARNING // FINAL SECTOR' : `SECTOR ${pad2(stage)} / ${pad2(TOTAL_SECTORS)}`;
  const title = stage >= TOTAL_SECTORS ? 'TITAN REACTOR' : name;
  const sub = stage >= TOTAL_SECTORS ? 'THE SCRAP TITAN IS AWAKE'
    : first ? 'Clear the bay. Bank the scrap. Try not to get scrapped.' : (gate.desc || '');
  showBanner(kicker, title, sub, accent, 2.35);
  if (first) {
    later(2.5, () => {
      if (S.mode === 'playing' && S.stage === 1 && !S.isTouch) {
        addFloatingText(ARENA.x + ARENA.w / 2, ARENA.y + 86, 'WASD MOVE  ·  MOUSE AIM  ·  HOLD CLICK FIRE  ·  SPACE DASH  ·  Q PULSE', '#bff3ff', { font: '700 20px "Barlow Condensed", sans-serif', life: 3.4 });
      }
    });
  }
  if (healed > 0) addFloatingText(p.x, p.y - 44, `+${healed} ♥ REPAIRED`, '#7dffb0', { font: '800 24px "Barlow Condensed", sans-serif', life: 1.1 });
  if (gate.bolts) addFloatingText(p.x, p.y - 44, `+${gate.bolts} BOLTS`, '#ffd23f', { font: '800 24px "Barlow Condensed", sans-serif', life: 1.1 });
  audio.setBossMode(stage >= TOTAL_SECTORS);
  if (stage >= TOTAL_SECTORS) audio.play('bossAlarm');
  S.hudCache = {};
  updateHud(true);
}

// ------------------------------------------------------------------- spawning
function pickSpawnPoint(minDist = 190, spacing = 54) {
  const p = S.player;
  const pad = 82;
  for (let tries = 0; tries < 60; tries++) {
    const x = rand(ARENA.x + pad, ARENA.x + ARENA.w - pad);
    const y = rand(ARENA.y + pad, ARENA.y + ARENA.h - pad);
    if (p && p.alive && dist(x, y, p.x, p.y) < minDist) continue;
    let ok = true;
    for (const e of S.enemies) {
      if (!e.dead && dist(x, y, e.x, e.y) < spacing + e.r + (e.isBoss ? 80 : 0)) { ok = false; break; }
    }
    if (!ok) continue;
    for (const tg of S.telegraphs) {
      if (dist(x, y, tg.x, tg.y) < spacing + 24) { ok = false; break; }
    }
    if (ok) return { x, y };
  }
  const corners = [
    [ARENA.x + 130, ARENA.y + 130], [ARENA.x + ARENA.w - 130, ARENA.y + 130],
    [ARENA.x + 130, ARENA.y + ARENA.h - 130], [ARENA.x + ARENA.w - 130, ARENA.y + ARENA.h - 130],
  ];
  corners.sort((a, b) => (p ? dist(b[0], b[1], p.x, p.y) - dist(a[0], a[1], p.x, p.y) : 0));
  return { x: corners[0][0], y: corners[0][1] };
}

function queueSpawn(type, elite = false, delay = 0.9, pos = null, minDist = 200) {
  const pt = pos || pickSpawnPoint(elite ? 240 : minDist);
  S.telegraphs.push({ kind: 'spawn', x: pt.x, y: pt.y, t: 0, delay, type, elite: !!elite });
}

function startNextWave() {
  const rs = S.roomState;
  rs.waveIndex += 1;
  if (rs.waveIndex >= rs.waves.length) return;
  rs.waveTimer = 0.85;
  const wave = rs.waves[rs.waveIndex];
  wave.forEach((entry, i) => {
    const pt = pickSpawnPoint(entry.elite ? 250 : 200, 58);
    S.telegraphs.push({
      kind: 'spawn', x: pt.x, y: pt.y, t: 0, delay: 0.82 + i * 0.1,
      type: entry.type, elite: !!entry.elite,
    });
  });
  audio.play('spawn');
}

function updateTelegraphs(dt) {
  if (!S.telegraphs.length) return;
  const remaining = [];
  for (const tg of S.telegraphs) {
    tg.t += dt;
    if (tg.t >= tg.delay) spawnEnemy(tg.type, tg.x, tg.y, tg.elite);
    else remaining.push(tg);
  }
  S.telegraphs = remaining;
}

function spawnEnemy(type, x, y, elite = false) {
  const def = ENEMIES[type];
  if (!def) return;
  const stage = S.stage;
  const eliteMul = elite ? 2.35 : 1;
  const e = {
    id: S.nextId++, type, x, y, r: def.r, elite: !!elite, isBoss: false,
    vx: 0, vy: 0, px: x, py: y,
    hp: Math.round(def.hp * (1 + 0.18 * (stage - 1)) * eliteMul),
    maxHp: 1, speed: def.speed * (1 + 0.045 * (stage - 1)) * (elite ? 1.06 : 1),
    fireMul: (1 + 0.055 * (stage - 1)) * (elite ? 1.12 : 1),
    angle: 0, aimAngle: 0, hitFlash: 0, spawnPop: 0.32, slowTimer: 0, slowAmt: 0,
    dead: false, state: 'move', stateTimer: 0, fireCd: rand(0.8, 1.7),
    windup: 0, strafe: Math.random() < 0.5 ? -1 : 1, pushX: 0, pushY: 0,
    ringOffset: Math.random() * TAU, aimMax: 0.82, windupMax: 0.68, dashMax: 0.52,
    armTimer: 0, armMax: 0.5, seed: Math.random() * 10,
  };
  e.maxHp = e.hp;
  if (type === 'grunt') { e.fireCd = rand(0.7, 1.5); }
  if (type === 'turret') { e.fireCd = rand(0.8, 1.5); e.angle = Math.random() * TAU; }
  if (type === 'charger') { e.state = 'stalk'; e.stateTimer = rand(0.8, 1.5); }
  if (type === 'sniper') { e.fireCd = rand(1.0, 1.8); }
  if (type === 'bomber') { e.state = 'move'; }
  S.enemies.push(e);
  addShockwave(x, y, 10, e.r + 30, ENEMIES[type].color, 0.3, 4);
  burst(x, y, 7, ENEMIES[type].color, { speed: 110, life: 0.3, size: 2.4 });
  return e;
}

function queueBossAdds(types) {
  const spots = [
    { x: ARENA.x + 160, y: ARENA.y + 180 }, { x: ARENA.x + ARENA.w - 160, y: ARENA.y + 180 },
    { x: ARENA.x + 170, y: ARENA.y + ARENA.h - 180 }, { x: ARENA.x + ARENA.w - 170, y: ARENA.y + ARENA.h - 180 },
  ].sort(() => Math.random() - 0.5);
  types.forEach((type, i) => {
    queueSpawn(type, false, 0.8 + i * 0.14, spots[i % spots.length], 120);
  });
}

function createBoss() {
  const def = ENEMIES.titan;
  const e = {
    id: S.nextId++, type: 'titan', isBoss: true, x: ARENA.x + ARENA.w / 2, y: ARENA.y + 148,
    vx: 0, vy: 0, px: ARENA.x + ARENA.w / 2, py: ARENA.y + 148,
    r: def.r, elite: false, hp: def.hp, maxHp: def.hp, speed: 0, fireMul: 1,
    angle: Math.PI / 2, aimAngle: 0, hitFlash: 0, spawnPop: 0.8, slowTimer: 0, slowAmt: 0,
    dead: false, state: 'enter', stateTimer: 1.3, phase: 1, invuln: 0,
    ringTimer: 0.9, fanTimer: 0.5, spiralCd: 4.2, spiralTime: 0, spiralTick: 0,
    spiralAngle: Math.random() * TAU, dashCd: 6.5, dashAngle: Math.PI / 2, dashTick: 0,
    secondRing: -1, ringOffset: Math.random() * TAU, pushX: 0, pushY: 0, seed: 1,
  };
  S.enemies.push(e);
  S.effects.shake = 14;
  addShockwave(e.x, e.y, 40, 360, '#ff4d6d', 0.7, 16);
  addShockwave(e.x, e.y, 20, 260, '#ffd23f', 0.5, 8);
  burst(e.x, e.y, 36, '#ff8a3d', { speed: 280, life: 0.65, size: 3.4 });
  showBanner('WARNING // SCRAP TITAN', 'THE SCRAP TITAN', 'DODGE THE RINGS. SHOOT THE CORE. SURVIVE.', '#ff4d6d', 2.0);
  return e;
}

// -------------------------------------------------------------------- pickups
function dropBolts(x, y, total) {
  const n = clamp(Math.round(total), 1, 18);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU;
    const sp = rand(50, 170);
    S.pickups.push({
      kind: 'bolt', x: x + rand(-5, 5), y: y + rand(-5, 5),
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, value: 1, r: 9,
      age: 0, collectDelay: 0.28, seed: Math.random() * 8, dead: false, life: 0,
    });
  }
}

function dropHeart(x, y) {
  S.pickups.push({
    kind: 'heart', x, y, vx: rand(-35, 35), vy: rand(-35, 35), value: 1, r: 11,
    age: 0, collectDelay: 0.35, seed: Math.random() * 8, dead: false, life: 0,
  });
}

function gainBolts(amount) {
  S.run.bolts += amount;
  S.effects.boltPop = 1;
}

function collectAllPickups() {
  const p = S.player;
  if (!p) return;
  for (const pk of S.pickups) {
    if (pk.dead) continue;
    pk.dead = true;
    if (pk.kind === 'bolt') {
      S.run.bolts += Math.max(1, Math.round(pk.value * p.boltMult * S.roomBoltMult));
    } else if (pk.kind === 'heart') {
      if (p.hp < p.maxHp) p.hp += 1;
      else S.run.bolts += 6;
    }
  }
  S.pickups = [];
}

function updatePickups(dt) {
  const p = S.player;
  const clearing = S.roomState && S.roomState.clearing;
  let anyDead = false;
  for (const pk of S.pickups) {
    if (pk.dead) { anyDead = true; continue; }
    pk.age += dt;
    pk.life += dt;
    const collectable = pk.age >= pk.collectDelay;
    const dx = p.x - pk.x, dy = p.y - pk.y;
    const d = Math.hypot(dx, dy) || 1;
    const magnet = clearing ? 5000 : (p.magnetRadius + (pk.kind === 'heart' ? 26 : 0));
    if (p.alive && collectable && d < magnet) {
      const sp = clearing ? 1500 : Math.min(760, 460 + (magnet - d));
      pk.x += (dx / d) * sp * dt;
      pk.y += (dy / d) * sp * dt;
    } else {
      pk.x += pk.vx * dt; pk.y += pk.vy * dt;
      const fr = Math.exp(-dt * 5);
      pk.vx *= fr; pk.vy *= fr;
      clampArena(pk, 28);
    }
    if (p.alive && collectable && d < p.r + pk.r + 6) {
      pk.dead = true; anyDead = true;
      if (pk.kind === 'bolt') {
        const gain = Math.max(1, Math.round(pk.value * p.boltMult * S.roomBoltMult));
        gainBolts(gain);
        audio.play('pickup');
        burst(pk.x, pk.y, 2, '#ffe27a', { speed: 70, life: 0.22, size: 2.2 });
      } else {
        if (p.hp < p.maxHp) {
          p.hp += 1;
          addFloatingText(p.x, p.y - 38, '+1 ♥', '#ff85a8', { font: '800 24px "Barlow Condensed", sans-serif' });
          audio.play('heart');
          burst(pk.x, pk.y, 10, '#ff7ca8', { speed: 120, life: 0.4, size: 2.8 });
        } else {
          S.run.bolts += 6;
          addFloatingText(p.x, p.y - 38, '+6 BOLTS', '#ffd23f');
          audio.play('pickup');
        }
      }
    }
    if (pk.kind === 'heart' && pk.age > 22) { pk.dead = true; anyDead = true; }
  }
  if (anyDead) S.pickups = S.pickups.filter(pk => !pk.dead);
}

// -------------------------------------------------------------- player actions
function muzzlePos(p) {
  const c = Math.cos(p.aim), s = Math.sin(p.aim);
  return { x: p.x + c * 44 - s * 4, y: p.y + s * 44 + c * 4 };
}

function shoot() {
  const p = S.player;
  p.muzzleFlash = 1;
  p.recoil = 1;
  const m = muzzlePos(p);
  const fireOne = (angle, dmgScale = 1) => {
    const crit = Math.random() < p.critChance;
    const speed = p.bulletSpeed * (crit ? 1.06 : 1) * rand(0.97, 1.03);
    const dmg = p.damage * p.roomDmgMult * dmgScale * (crit ? p.critMult : 1);
    S.pBullets.push({
      x: m.x, y: m.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      r: 5, dmg, crit, life: 1.35, dead: false, hit: [],
      pierce: p.pierce, bounces: p.bounces,
      explRadius: p.explRadius, explDmg: p.explDmg,
      chainChance: p.chainChance, chainDmg: p.chainDmg, chainJumps: Math.max(1, p.chainJumps),
      slowChance: p.slowChance, slowAmount: p.slowAmount, slowDur: p.slowDur,
    });
  };
  const n = p.projectiles;
  for (let i = 0; i < n; i++) {
    const off = n === 1 ? 0 : (i - (n - 1) / 2) * p.spread * 2;
    fireOne(p.aim + off + rand(-1, 1) * p.spread * 0.22, 1);
  }
  for (let i = 0; i < p.rearShots; i++) {
    const off = (i - (p.rearShots - 1) / 2) * 0.36;
    fireOne(p.aim + Math.PI + off + rand(-1, 1) * 0.07, 0.75);
  }
  burst(m.x, m.y, 2, '#8ff0ff', { speed: 150, life: 0.18, size: 2.4, angle: p.aim, spread: 0.8 });
  audio.play('shoot');
}

function tryDash() {
  const p = S.player;
  if (S.mode !== 'playing' || !p || !p.alive || p.dashTimer > 0) return;
  let dx = 0, dy = 0;
  if (S.keys.KeyA || S.keys.ArrowLeft) dx -= 1;
  if (S.keys.KeyD || S.keys.ArrowRight) dx += 1;
  if (S.keys.KeyW || S.keys.ArrowUp) dy -= 1;
  if (S.keys.KeyS || S.keys.ArrowDown) dy += 1;
  dx += S.touch.moveX; dy += S.touch.moveY;
  const len = Math.hypot(dx, dy);
  if (len > 0.15) { dx /= len; dy /= len; } else { dx = Math.cos(p.aim); dy = Math.sin(p.aim); }
  p.dashDirX = dx; p.dashDirY = dy;
  p.dashActive = 0.17;
  p.invuln = Math.max(p.invuln, 0.34);
  p.dashTotal = Math.max(0.35, p.dashCd * p.dashCdMult);
  p.dashTimer = p.dashTotal;
  p.dashHit = [];
  S.ghosts.push({ x: p.x, y: p.y, aim: p.aim, life: 0.25, maxLife: 0.25 });
  audio.play('dash');
  S.effects.shake = Math.max(S.effects.shake, 3.5);
  const back = Math.atan2(-dy, -dx);
  burst(p.x, p.y, 8, '#7fe9ff', { speed: 150, life: 0.28, size: 2.8, angle: back, spread: 1.1 });
}

function tryPulse() {
  const p = S.player;
  if (S.mode !== 'playing' || !p || !p.alive || p.pulseTimer > 0) return;
  const R = p.pulseRadius;
  p.pulseTotal = Math.max(1.2, p.pulseCd * p.pulseCdMult);
  p.pulseTimer = p.pulseTotal;
  addShockwave(p.x, p.y, 24, R, '#62e8ff', 0.55, 18);
  addShockwave(p.x, p.y, 12, R * 0.72, '#ffffff', 0.35, 7);
  addShockwave(p.x, p.y, 20, R * 1.18, '#8f6bff', 0.72, 6);
  audio.play('pulse');
  S.effects.shake = Math.max(S.effects.shake, 13);
  S.effects.shieldFlash = Math.max(S.effects.shieldFlash, 0.45);
  // vaporize bullets
  let n = 0;
  for (const b of S.eBullets) {
    if (b.dead) continue;
    if (dist(b.x, b.y, p.x, p.y) <= R + b.r) {
      b.dead = true;
      if (n < 140) {
        n++;
        addParticle({ type: 'star', x: b.x, y: b.y, vx: rand(-90, 90), vy: rand(-90, 90), life: 0.34, maxLife: 0.34, size: 3.2, color: '#aef6ff', drag: 2.5, rot: Math.random() * TAU, spin: rand(-9, 9) });
      }
    }
  }
  // blast enemies
  for (const e of S.enemies) {
    if (e.dead) continue;
    const d = dist(e.x, e.y, p.x, p.y);
    if (d <= R + e.r) {
      const nx = (e.x - p.x) / (d || 1), ny = (e.y - p.y) / (d || 1);
      e.pushX += nx * (e.isBoss ? 50 : 380);
      e.pushY += ny * (e.isBoss ? 50 : 380);
      damageEnemy(e, p.pulseDamage, false, { fromPulse: true });
      if (e.dead) burst(e.x, e.y, 8, '#b8f7ff', { speed: 200, life: 0.4, size: 3 });
    }
  }
  addFloatingText(p.x, p.y - 46, 'GIZMO PULSE!', '#8ff0ea', { font: '400 26px Bangers, Impact, sans-serif', life: 0.7 });
}

// -------------------------------------------------------------------- reward
function openReward() {
  const p = S.player;
  collectAllPickups();
  S.reward = {
    phase: 'mod',
    mods: rollModChoices(p, S.run.mods),
    gates: [],
    pickedMod: null,
    picked: null,
    rerolled: false,
  };
  S.mode = 'reward';
  setScreen('reward');
  hideBanner();
  renderReward();
  audio.play('waveClear');
}

function modStacks(id) {
  return S.run.mods.filter(m => m.id === id).length;
}

function renderReward() {
  const rw = S.reward;
  if (!rw) return;
  if (rw.phase === 'mod') {
    els['reward-kicker'].textContent = `SECTOR ${pad2(S.stage)} CLEAR // LOOT DROP`;
    els['reward-title'].textContent = 'PICK A MOD';
    els['reward-sub'].textContent = 'Install one modification into your rivet repeater. Choose fast — the scrap waits for nobody.';
  } else {
    els['reward-kicker'].textContent = `MOD INSTALLED // ${rw.picked ? rw.picked.name.toUpperCase() : ''}`;
    els['reward-title'].textContent = 'CHOOSE YOUR NEXT STOP';
    els['reward-sub'].textContent = S.stage + 1 >= TOTAL_SECTORS
      ? 'The Titan Reactor is next. Pick how you want to walk in.'
      : 'Every gate hits different. Pick your poison and the scrap multiplier that comes with it.';
  }
  els['reward-mods'].innerHTML = rw.mods.map((m, i) => {
    const rar = RARITY[m.rarity];
    const taken = modStacks(m.id);
    const isPicked = rw.pickedMod === m.id;
    const disabled = rw.phase !== 'mod';
    return `
      <button class="mod-card ${isPicked ? 'picked' : ''} ${disabled && !isPicked ? 'dimmed' : ''}"
        data-mod="${m.id}" style="--accent:${rar.color};--glow:${rar.glow}" ${disabled ? 'disabled' : ''}>
        <div class="card-top"><span class="card-rarity">${rar.name}</span><span class="card-stack">${taken}/${m.max} OWNED</span></div>
        <div class="card-badge">${m.badge}</div>
        <div class="card-name">${m.name}</div>
        <div class="card-desc">${m.desc}</div>
        <div class="card-foot">${isPicked ? '<span>✓ INSTALLED</span>' : `<span>INSTALL MOD</span><kbd>${i + 1}</kbd>`}</div>
      </button>`;
  }).join('');

  const showGates = rw.phase === 'gates';
  els['reward-gates'].classList.toggle('hidden', !showGates);
  els['reward-foot'].classList.toggle('hidden', rw.phase !== 'mod');
  els['reward-picked'].classList.toggle('hidden', showGates);
  if (rw.phase === 'mod') {
    const canReroll = !rw.rerolled && S.run.bolts >= 25;
    els['btn-reroll'].disabled = !canReroll;
    els['btn-reroll'].innerHTML = rw.rerolled
      ? 'REROLL USED'
      : `REROLL <span>25 <i class="bolt-ico">✦</i> · YOU HAVE ${Math.floor(S.run.bolts)}</span>`;
  }
  if (showGates) {
    els['gate-row'].innerHTML = rw.gates.map((g, i) => `
      <button class="gate-card" data-gate="${g.id}" style="--accent:${g.accent}">
        <div class="gate-top">
          <span class="gate-tag">${g.tag}</span>
          <span class="gate-badge">${g.badge}</span>
        </div>
        <div class="gate-kicker">SECTOR ${pad2(S.stage + 1)} / ${pad2(TOTAL_SECTORS)}</div>
        <div class="gate-name">${g.name}</div>
        <div class="gate-desc">${g.desc}</div>
        <div class="gate-foot"><span>DEPLOY</span><kbd>${i + 1}</kbd></div>
      </button>`).join('');
  }
}

function pickMod(id) {
  const rw = S.reward;
  if (!rw || rw.phase !== 'mod') return;
  const mod = MOD_BY_ID[id] || MODS.find(m => m.id === id);
  if (!mod) return;
  mod.apply(S.player);
  S.run.mods.push(mod);
  rw.pickedMod = id;
  rw.picked = mod;
  rw.phase = 'gates';
  rw.gates = rollGateChoices(S.stage + 1, S.player.hp, S.player.maxHp);
  audio.play('modPick');
  S.hudCache = {};
  renderReward();
}

function rerollMods() {
  const rw = S.reward;
  if (!rw || rw.phase !== 'mod' || rw.rerolled || S.run.bolts < 25) { audio.play('deny'); return; }
  S.run.bolts -= 25;
  rw.rerolled = true;
  rw.mods = rollModChoices(S.player, S.run.mods);
  audio.play('reroll');
  renderReward();
}

function pickGate(id) {
  const rw = S.reward;
  if (!rw || rw.phase !== 'gates') return;
  const gate = rw.gates.find(g => g.id === id) || GATE_DEFS[id];
  if (!gate) return;
  audio.play('gate');
  enterRoom(S.stage + 1, gate, false);
}

function chooseRewardIndex(idx) {
  const rw = S.reward;
  if (!rw) return;
  if (rw.phase === 'mod') {
    if (rw.mods[idx]) pickMod(rw.mods[idx].id);
  } else if (rw.phase === 'gates') {
    if (rw.gates[idx]) pickGate(rw.gates[idx].id);
  }
}

// ------------------------------------------------------------------ combat
function damageEnemy(e, dmg, crit = false, opts = {}) {
  if (!e || e.dead) return;
  if (e.isBoss && e.invuln > 0) {
    if (!opts.silentBlock && Math.random() < 0.25) addFloatingText(e.x + rand(-20, 20), e.y - 46, 'SHIELDED', '#bcd2ff', { font: '700 18px "Barlow Condensed", sans-serif', life: 0.45 });
    return;
  }
  const val = Math.max(1, Math.round(dmg));
  e.hp -= val;
  e.hitFlash = Math.max(e.hitFlash, 0.11);
  if (S.run) S.run.damageDealt += val;
  if (!opts.silentText && (crit || Math.random() < 0.62 || e.isBoss)) {
    addFloatingText(
      e.x + rand(-1, 1) * e.r * 0.8, e.y - e.r - 8, String(val),
      crit ? '#ffe066' : '#fff7df',
      crit ? { font: '400 27px Bangers, Impact, sans-serif', life: 0.55 }
        : { font: `800 ${opts.chain ? 15 : 19}px "Barlow Condensed", sans-serif`, life: 0.42 },
    );
  }
  if (!opts.silentSound) {
    if (crit) audio.play('crit'); else audio.play('hit');
  }
  if (e.hp <= 0) killEnemy(e);
}

function killEnemy(e) {
  if (e.dead) return;
  e.dead = true;
  if (e.isBoss) { bossDeath(e); return; }
  const def = ENEMIES[e.type];
  const col = def.color;
  if (S.run) S.run.kills += 1;
  if (S.room && S.roomState) S.roomState.killed = Math.min(S.roomState.totalEnemies, (S.roomState.killed || 0) + 1);
  const big = e.elite || e.type === 'turret';
  burst(e.x, e.y, e.elite ? 28 : 15, col, { speed: e.elite ? 260 : 210, life: e.elite ? 0.65 : 0.5, size: 3.2 });
  burst(e.x, e.y, 6, '#fff3c4', { speed: 120, life: 0.38, size: 3.4 });
  burst(e.x, e.y, 4, '#2b3554', { speed: 90, life: 0.6, size: 5, type: 'smoke' });
  addShockwave(e.x, e.y, e.elite ? 60 : 40, e.elite ? 100 : 64, '#ffe7a8', 0.3, 5);
  audio.play('explosion');
  S.effects.shake = Math.max(S.effects.shake, e.elite ? 10 : 4.5);

  const boltTotal = Math.max(2, Math.round(def.bolts * rand(0.85, 1.25) * (e.elite ? 3 : 1) * (1 + 0.08 * (S.stage - 1))));
  dropBolts(e.x, e.y, boltTotal);

  const p = S.player;
  if (p) {
    if (p.killHealChance > 0 && p.alive && Math.random() < p.killHealChance) healPlayer(1, false);
    p.pulseTimer = Math.max(0, p.pulseTimer - 0.28);
  }
  if (e.elite && (!p || p.hp < p.maxHp)) dropHeart(e.x, e.y);
  else if (p && p.alive && p.hp < p.maxHp && Math.random() < 0.07) dropHeart(e.x, e.y);

  if (e.type === 'bomber' && !e.skipBomberBurst) {
    const n = e.elite ? 16 : 10;
    ringBullets(e.x, e.y, n, 170 + S.stage * 7, Math.random() * TAU, { r: 5.5, color: '#ffb03b' });
    addShockwave(e.x, e.y, 22, e.elite ? 110 : 82, '#ffb03b', 0.35, 6);
    burst(e.x, e.y, 12, '#ffb03b', { speed: 240, life: 0.45, size: 3 });
    audio.play('explosion');
    S.effects.shake = Math.max(S.effects.shake, 6);
  }
  if (big) S.effects.shake = Math.max(S.effects.shake, 8);
}

function bossDeath(e) {
  if (S.run) S.run.kills += 1;
  if (S.roomState) {
    S.roomState.bossDefeated = true;
    S.roomState.clearTimer = 2.35;
    S.roomState.killed = Math.max(1, S.roomState.killed);
  }
  clearEnemyBullets(true);
  S.telegraphs = [];
  audio.play('bossDie');
  S.effects.shake = 26;
  addShockwave(e.x, e.y, 50, 560, '#ffd23f', 0.85, 18);
  addShockwave(e.x, e.y, 30, 440, '#ff5f7a', 0.65, 12);
  burst(e.x, e.y, 55, '#ffd23f', { speed: 340, life: 0.8, size: 3.8 });
  burst(e.x, e.y, 30, '#ff5f6d', { speed: 260, life: 0.7, size: 4.2 });
  burst(e.x, e.y, 16, '#fff3c4', { speed: 140, life: 0.65, size: 3.4, type: 'star' });
  addFloatingText(e.x, e.y - 60, 'TITAN DOWN!', '#ffd23f', { font: '400 46px Bangers, Impact, sans-serif', life: 2.0 });
  const spots = [[0, 0], [-38, -24], [36, 22], [-24, 26], [30, -28], [0, 34], [-46, 12], [44, -8]];
  spots.forEach(([ox, oy], i) => {
    later(0.14 + i * 0.18, () => {
      if (S.mode !== 'playing') return;
      const x = clamp(e.x + ox, BOUNDS.l + 30, BOUNDS.r - 30);
      const y = clamp(e.y + oy, BOUNDS.t + 30, BOUNDS.b - 30);
      addShockwave(x, y, 20, 140, i % 2 ? '#ffd23f' : '#ff5f7a', 0.45, 9);
      burst(x, y, 18, i % 2 ? '#ffd23f' : '#ff7a5c', { speed: 250, life: 0.55, size: 3.4 });
      audio.play('explosion');
      S.effects.shake = Math.max(S.effects.shake, 15);
    });
  });
}

function chainLightning(first, b) {
  const maxJumps = Math.min(4, Math.max(1, b.chainJumps || 1));
  const hit = new Set([first.id]);
  let cur = first;
  const pts = [{ x: first.x, y: first.y }];
  for (let j = 0; j < maxJumps; j++) {
    let best = null, bd = 205;
    for (const o of S.enemies) {
      if (o.dead || hit.has(o.id)) continue;
      const d = dist(cur.x, cur.y, o.x, o.y);
      if (d < bd) { bd = d; best = o; }
    }
    if (!best) break;
    hit.add(best.id);
    const mx = (cur.x + best.x) / 2 + rand(-16, 16);
    const my = (cur.y + best.y) / 2 + rand(-16, 16);
    pts.push({ x: mx, y: my }, { x: best.x, y: best.y });
    damageEnemy(best, b.chainDmg, false, { chain: true, silentText: Math.random() < 0.4 });
    cur = best;
  }
  if (pts.length > 1) {
    S.beams.push({ points: pts, life: 0.2, maxLife: 0.2, color: '#6fe9ff' });
  }
}

function explodeBullet(b, hitEnemyRef) {
  const r = Math.min(110, b.explRadius);
  addShockwave(b.x, b.y, 8, r, '#ffb347', 0.26, 6);
  burst(b.x, b.y, 7, '#ffcf4a', { speed: 150, life: 0.3, size: 2.8 });
  for (const o of S.enemies) {
    if (o.dead || o === hitEnemyRef) continue;
    if (dist(b.x, b.y, o.x, o.y) <= b.explRadius + o.r) {
      damageEnemy(o, b.explDmg, false, { chain: false });
    }
  }
}

function hitEnemyWithBullet(e, b) {
  damageEnemy(e, b.dmg, b.crit, { x: b.x, y: b.y });
  if (b.explRadius > 0) explodeBullet(b, e);
  if (b.slowChance > 0 && !e.dead && !e.isBoss && Math.random() < b.slowChance) {
    e.slowTimer = Math.max(e.slowTimer, b.slowDur);
    e.slowAmt = b.slowAmount;
  }
  if (b.chainChance > 0 && Math.random() < b.chainChance) chainLightning(e, b);
}

function hurtPlayer(amount = 1, sx = 0, sy = 0) {
  const p = S.player;
  if (!p || !p.alive || S.mode !== 'playing') return;
  if (p.invuln > 0 || p.dashActive > 0) return;
  if (p.shield > 0) {
    p.shield -= 1;
    p.invuln = Math.max(p.invuln, 1.0);
    S.effects.shieldFlash = 1;
    S.effects.shake = Math.max(S.effects.shake, 9);
    addShockwave(p.x, p.y, 26, 86, '#5fe9ff', 0.38, 9);
    burst(p.x, p.y, 18, '#7feaff', { speed: 220, life: 0.42, size: 3 });
    addFloatingText(p.x, p.y - 42, 'SHIELD BROKEN', '#7feaff', { font: '800 22px "Barlow Condensed", sans-serif' });
    audio.play('shieldBreak');
    return;
  }
  p.hp -= amount;
  p.invuln = 1.25;
  S.effects.hurtFlash = 1;
  S.effects.shake = Math.max(S.effects.shake, 14);
  const ang = Math.atan2(p.y - sy, p.x - sx);
  burst(p.x, p.y, 18, '#ff5f7a', { speed: 240, life: 0.5, size: 3.2, angle: ang, spread: 2.6 });
  addFloatingText(p.x, p.y - 40, `-${amount} ♥`, '#ff6b8a', { font: '400 30px Bangers, Impact, sans-serif', life: 0.8 });
  audio.play('hurt');
  if (p.hp <= 0) {
    p.hp = 0;
    p.alive = false;
    S.deathTimer = 1.35;
    S.effects.shake = 26;
    burst(p.x, p.y, 42, '#ff9a3d', { speed: 330, life: 0.8, size: 3.8 });
    burst(p.x, p.y, 22, '#4be7ff', { speed: 240, life: 0.65, size: 3.2 });
    burst(p.x, p.y, 10, '#fff3c4', { speed: 160, life: 0.55, size: 5, type: 'shard' });
    addShockwave(p.x, p.y, 24, 230, '#ff7a3d', 0.6, 12);
    audio.play('bigExplosion');
  }
}

function findAimTarget(p) {
  let best = null, bd = Infinity;
  for (const e of S.enemies) {
    if (e.dead) continue;
    const d = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

function updatePlayer(dt) {
  const p = S.player;
  if (!p.alive) return;
  p.invuln = Math.max(0, p.invuln - dt);
  p.muzzleFlash = Math.max(0, p.muzzleFlash - dt * 10);
  p.recoil = Math.max(0, p.recoil - dt * 10);
  p.dashTimer = Math.max(0, p.dashTimer - dt);
  p.pulseTimer = Math.max(0, p.pulseTimer - dt);

  let mx = 0, my = 0;
  if (S.keys.KeyA || S.keys.ArrowLeft) mx -= 1;
  if (S.keys.KeyD || S.keys.ArrowRight) mx += 1;
  if (S.keys.KeyW || S.keys.ArrowUp) my -= 1;
  if (S.keys.KeyS || S.keys.ArrowDown) my += 1;
  mx += S.touch.moveX; my += S.touch.moveY;
  const ml = Math.hypot(mx, my);
  if (ml > 1) { mx /= ml; my /= ml; }

  // aim
  if (S.isTouch) {
    if (S.touch.aimActive && Math.hypot(S.touch.aimX, S.touch.aimY) > 0.25) {
      p.aim = Math.atan2(S.touch.aimY, S.touch.aimX);
    } else {
      const target = findAimTarget(p);
      if (target) {
        // Lead the shot so auto-aim connects with orbiting and dashing bots.
        const d = Math.hypot(target.x - p.x, target.y - p.y);
        const lead = Math.min(0.65, d / Math.max(420, p.bulletSpeed));
        p.aim = Math.atan2(target.y + (target.vy || 0) * lead - p.y, target.x + (target.vx || 0) * lead - p.x);
      }
    }
  } else {
    const cursorAim = Math.atan2(S.mouse.y - p.y, S.mouse.x - p.x);
    p.aim = cursorAim;
    // Gentle sticky aim: only when the cursor is actually over a hostile, nudge
    // the rivet stream toward the intercept point so strafing bots feel fair.
    let assist = null, assistDiff = 0.34, assistDelta = 0;
    for (const e of S.enemies) {
      if (e.dead) continue;
      const dx = e.x - p.x, dy = e.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const off = Math.abs(((Math.atan2(dy, dx) - cursorAim + Math.PI * 3) % TAU) - Math.PI);
      if (off > Math.atan2(e.r + 8, d)) continue;
      const lead = Math.min(0.65, d / Math.max(420, p.bulletSpeed));
      const want = Math.atan2(e.y + (e.vy || 0) * lead * 0.88 - p.y, e.x + (e.vx || 0) * lead * 0.88 - p.x);
      const delta = ((want - cursorAim + Math.PI * 3) % TAU) - Math.PI;
      const ad = Math.abs(delta);
      if (ad < assistDiff) { assistDiff = ad; assist = e; assistDelta = delta; }
    }
    if (assist) p.aim = cursorAim + assistDelta * 0.9;
  }

  if (p.dashActive > 0) {
    p.dashActive -= dt;
    p.x += p.dashDirX * 760 * dt;
    p.y += p.dashDirY * 760 * dt;
    p.walkPhase += dt * 22;
    if (Math.random() < 0.7) S.ghosts.push({ x: p.x, y: p.y, aim: p.aim, life: 0.22, maxLife: 0.22 });
  } else {
    p.x += mx * p.moveSpeed * dt;
    p.y += my * p.moveSpeed * dt;
    if (ml > 0.05) p.walkPhase += dt * (10 + ml * 5);
  }
  p.x += p.vx * dt; p.y += p.vy * dt;
  const fr = Math.exp(-dt * 9); p.vx *= fr; p.vy *= fr;
  clampArena(p, 22);

  // firing
  const autoFire = S.isTouch && (S.enemies.length > 0 || S.telegraphs.length > 0);
  const firing = S.isTouch ? autoFire : S.mouse.down;
  p.fireTimer -= dt;
  if (firing) {
    if (p.fireTimer <= 0) {
      shoot();
      p.fireTimer = Math.max(0.05, p.fireInterval);
    }
  } else if (p.fireTimer < 0) {
    p.fireTimer = 0;
  }
}

function updatePlayerBullets(dt) {
  const { l, r, t, b } = BOUNDS;
  for (const bl of S.pBullets) {
    if (bl.dead) continue;
    bl.x += bl.vx * dt; bl.y += bl.vy * dt;
    bl.life -= dt;
    if (bl.life <= 0) { bl.dead = true; continue; }
    let wall = false;
    if (bl.x < l) { if (bl.bounces > 0) { bl.x = l; bl.vx = -bl.vx; bl.bounces -= 1; bl.hit = []; } else wall = true; }
    else if (bl.x > r) { if (bl.bounces > 0) { bl.x = r; bl.vx = -bl.vx; bl.bounces -= 1; bl.hit = []; } else wall = true; }
    if (bl.y < t) { if (bl.bounces > 0) { bl.y = t; bl.vy = -bl.vy; bl.bounces -= 1; bl.hit = []; } else wall = true; }
    else if (bl.y > b) { if (bl.bounces > 0) { bl.y = b; bl.vy = -bl.vy; bl.bounces -= 1; bl.hit = []; } else wall = true; }
    if (wall) {
      bl.dead = true;
      burst(bl.x, bl.y, 3, bl.crit ? '#ffe066' : '#8ff0ff', { speed: 90, life: 0.22, size: 2.2 });
      continue;
    }
    for (const e of S.enemies) {
      if (e.dead) continue;
      if (bl.hit.includes(e.id)) continue;
      const rr = e.r * 0.92 + bl.r;
      if ((bl.x - e.x) ** 2 + (bl.y - e.y) ** 2 > rr * rr) continue;
      bl.hit.push(e.id);
      hitEnemyWithBullet(e, bl);
      if (bl.dead) break;
      if (bl.pierce > 0) bl.pierce -= 1;
      else { bl.dead = true; break; }
    }
  }
  if (S.pBullets.some(bl => bl.dead)) S.pBullets = S.pBullets.filter(bl => !bl.dead);
}

function updateEnemyBullets(dt) {
  const p = S.player;
  const { l, r, t, b } = BOUNDS;
  let anyDead = false;
  for (const bl of S.eBullets) {
    if (bl.dead) { anyDead = true; continue; }
    bl.x += bl.vx * dt; bl.y += bl.vy * dt;
    bl.life -= dt;
    if (bl.life <= 0 || bl.x < l - 4 || bl.x > r + 4 || bl.y < t - 4 || bl.y > b + 4) {
      bl.dead = true; anyDead = true;
      if (Math.random() < 0.5) burst(clamp(bl.x, l, r), clamp(bl.y, t, b), 2, bl.color, { speed: 60, life: 0.18, size: 2 });
      continue;
    }
    if (p && p.alive && p.invuln <= 0 && p.dashActive <= 0) {
      const rr = bl.r * (bl.kind === 'needle' ? 0.7 : 0.74) + p.r * 0.66;
      if ((bl.x - p.x) ** 2 + (bl.y - p.y) ** 2 <= rr * rr) {
        bl.dead = true; anyDead = true;
        burst(bl.x, bl.y, 5, bl.color, { speed: 130, life: 0.3, size: 2.6 });
        hurtPlayer(1, bl.x - bl.vx * 0.1, bl.y - bl.vy * 0.1);
      }
    }
  }
  if (anyDead) S.eBullets = S.eBullets.filter(bl => !bl.dead);
}

function updateFx(dt) {
  // particles
  let deadP = false;
  for (const pa of S.particles) {
    pa.life -= dt;
    if (pa.life <= 0) { deadP = true; continue; }
    pa.x += pa.vx * dt; pa.y += pa.vy * dt;
    if (pa.grav) pa.vy += pa.grav * dt;
    const dfr = Math.exp(-dt * (pa.drag ?? 2));
    pa.vx *= dfr; pa.vy *= dfr;
    if (pa.spin) pa.rot += pa.spin * dt;
  }
  if (deadP) S.particles = S.particles.filter(pa => pa.life > 0);

  let deadT = false;
  for (const ft of S.texts) { ft.life -= dt; ft.y -= dt * 8; if (ft.life <= 0) deadT = true; }
  if (deadT) S.texts = S.texts.filter(ft => ft.life > 0);

  let deadS = false;
  for (const sw of S.shockwaves) { sw.life -= dt; if (sw.life <= 0) deadS = true; }
  if (deadS) S.shockwaves = S.shockwaves.filter(sw => sw.life > 0);

  let deadB = false;
  for (const bm of S.beams) { bm.life -= dt; if (bm.life <= 0) deadB = true; }
  if (deadB) S.beams = S.beams.filter(bm => bm.life > 0);

  let deadG = false;
  for (const g of S.ghosts) { g.life -= dt; if (g.life <= 0) deadG = true; }
  if (deadG) S.ghosts = S.ghosts.filter(g => g.life > 0);

  const k = Math.exp(-dt * 9);
  S.effects.shake = S.effects.shake > 0.15 ? S.effects.shake * k : 0;
  S.effects.hurtFlash = Math.max(0, S.effects.hurtFlash - dt * 3.4);
  S.effects.shieldFlash = Math.max(0, S.effects.shieldFlash - dt * 3.2);
  S.effects.boltPop = Math.max(0, S.effects.boltPop - dt * 6);
}

// ------------------------------------------------------------------ enemy AI
function updateGrunt(e, dt, p, slowMul, tick) {
  const dx = p.x - e.x, dy = p.y - e.y;
  const d = Math.hypot(dx, dy) || 1;
  const nx = dx / d, ny = dy / d;
  e.aimAngle = Math.atan2(dy, dx);
  e.angle = angleTurn(e.angle, e.aimAngle, 9, dt);
  if (e.state === 'attack') {
    e.stateTimer -= tick;
    if (e.stateTimer <= 0) {
      const n = e.elite ? 5 : 3;
      const spread = e.elite ? 0.17 : 0.14;
      const speed = 218 + S.stage * 9;
      for (let i = 0; i < n; i++) {
        const a = e.aimAngle + (i - (n - 1) / 2) * spread;
        spawnEBullet(e.x + Math.cos(e.aimAngle) * (e.r + 8), e.y + Math.sin(e.aimAngle) * (e.r + 8), a, speed, {
          r: 5.6, color: ENEMIES.grunt.bullets, kind: 'needle',
        });
      }
      e.state = 'move';
      e.fireCd = e.elite ? 1.75 : 2.2;
      audio.play('enemyShoot');
    }
    return;
  }
  e.fireCd -= tick;
  let tx = 0, ty = 0;
  if (d > 315) { tx = nx; ty = ny; }
  else if (d < 180) { tx = -nx; ty = -ny; }
  else { tx = -ny * e.strafe * 0.8; ty = nx * e.strafe * 0.8; }
  e.x += tx * e.speed * slowMul * dt;
  e.y += ty * e.speed * slowMul * dt;
  clampArena(e, e.r + 6);
  if (e.fireCd <= 0) {
    e.state = 'attack';
    e.stateTimer = 0.42;
    e.fireCd = 0;
  }
}

function updateTurret(e, dt, p, slowMul, tick) {
  if (e.state === 'aim') {
    e.stateTimer -= tick;
    e.windup = Math.max(0, e.stateTimer);
    e.angle += dt * 0.8;
    if (e.stateTimer <= 0) {
      const n = e.elite ? 14 : 10;
      ringBullets(e.x, e.y, n, 162 + S.stage * 9, e.ringOffset, { r: 6, color: ENEMIES.turret.bullets });
      e.ringOffset += 0.31;
      e.state = 'move';
      e.windup = 0;
      e.fireCd = e.elite ? 2.05 : 2.55;
      audio.play('enemyShoot');
      burst(e.x, e.y, 9, '#ff7ac4', { speed: 140, life: 0.3, size: 2.6 });
    }
    return;
  }
  e.windup = 0;
  e.angle += dt * 0.35 * slowMul;
  e.fireCd -= tick;
  if (e.fireCd <= 0) {
    e.state = 'aim';
    e.stateTimer = 0.36;
    e.windup = 0.36;
    audio.play('telegraph');
  }
}

function updateCharger(e, dt, p, slowMul, tick) {
  const dx = p.x - e.x, dy = p.y - e.y;
  const d = Math.hypot(dx, dy) || 1;
  const nx = dx / d, ny = dy / d;
  if (e.state === 'stalk') {
    e.aimAngle = Math.atan2(dy, dx);
    e.angle = angleTurn(e.angle, e.aimAngle, 6, dt);
    const tx = d > 255 ? nx : -ny * e.strafe;
    const ty = d > 255 ? ny : nx * e.strafe;
    e.x += tx * e.speed * 0.72 * slowMul * dt;
    e.y += ty * e.speed * 0.72 * slowMul * dt;
    e.stateTimer -= tick;
    if (e.stateTimer <= 0) {
      e.state = 'windup';
      e.windupMax = 0.7;
      e.stateTimer = e.windupMax;
      e.aimAngle = Math.atan2(dy, dx);
      audio.play('telegraph');
    }
  } else if (e.state === 'windup') {
    e.stateTimer -= tick;
    if (e.stateTimer > 0.24) e.aimAngle = Math.atan2(dy, dx);
    e.angle = angleTurn(e.angle, e.aimAngle, 16, dt);
    if (e.stateTimer <= 0) {
      e.state = 'dash';
      e.stateTimer = e.dashMax;
      e.dashDirX = Math.cos(e.aimAngle);
      e.dashDirY = Math.sin(e.aimAngle);
      e.angle = e.aimAngle;
      audio.play('dash');
    }
  } else if (e.state === 'dash') {
    e.stateTimer -= dt;
    const sp = e.speed * (e.elite ? 4.35 : 4.0) * slowMul;
    const bx = e.x, by = e.y;
    e.x += e.dashDirX * sp * dt;
    e.y += e.dashDirY * sp * dt;
    clampArena(e, e.r + 6);
    const bumped = Math.hypot(e.x - bx, e.y - by) < sp * dt * 0.55;
    if (Math.random() < 0.5) {
      addParticle({
        type: 'spark', x: e.x - e.dashDirX * 14 + rand(-6, 6), y: e.y - e.dashDirY * 14 + rand(-6, 6),
        vx: -e.dashDirX * 70, vy: -e.dashDirY * 70, life: 0.24, maxLife: 0.24, size: 2.6, color: '#ff9a3d', drag: 2, grav: 0,
      });
    }
    if (bumped || e.stateTimer <= 0) {
      e.state = 'recover';
      e.stateTimer = 0.45;
      const n = e.elite ? 7 : 5;
      const spread = 0.16;
      const speed = 210 + S.stage * 7;
      for (let i = 0; i < n; i++) {
        const a = e.aimAngle + (i - (n - 1) / 2) * spread;
        spawnEBullet(e.x + Math.cos(a) * (e.r + 6), e.y + Math.sin(a) * (e.r + 6), a, speed, {
          r: 5.6, color: '#ff7b4d', kind: 'orb',
        });
      }
      audio.play('enemyShoot');
      burst(e.x, e.y, 10, '#ff9a3d', { speed: 190, life: 0.38, size: 3, angle: Math.atan2(-e.dashDirY, -e.dashDirX), spread: 1.8 });
      S.effects.shake = Math.max(S.effects.shake, bumped ? 5 : 2.5);
    }
  } else if (e.state === 'recover') {
    e.stateTimer -= tick;
    if (e.stateTimer <= 0) {
      e.state = 'stalk';
      e.stateTimer = e.elite ? 1.6 : 2.0;
      e.strafe = Math.random() < 0.5 ? -1 : 1;
    }
  }
}

function updateSniper(e, dt, p, slowMul, tick) {
  const dx = p.x - e.x, dy = p.y - e.y;
  const d = Math.hypot(dx, dy) || 1;
  const nx = dx / d, ny = dy / d;
  if (e.state === 'aim') {
    e.stateTimer -= tick;
    if (e.stateTimer > 0.2) e.aimAngle = Math.atan2(dy, dx);
    e.angle = angleTurn(e.angle, e.aimAngle, 14, dt);
    if (e.stateTimer <= 0) {
      const speed = 490 + S.stage * 10;
      const ex = e.x + Math.cos(e.aimAngle) * (e.r + 16);
      const ey = e.y + Math.sin(e.aimAngle) * (e.r + 16);
      spawnEBullet(ex, ey, e.aimAngle, speed, { r: 5.2, color: ENEMIES.sniper.bullets, kind: 'needle' });
      const sides = e.elite ? [-0.25, -0.125, 0.125, 0.25] : [-0.13, 0.13];
      for (const s of sides) {
        spawnEBullet(ex, ey, e.aimAngle + s, speed * 0.82, { r: 5.6, color: '#d7ff6b', kind: 'orb' });
      }
      e.state = 'move';
      e.fireCd = e.elite ? 2.25 : 2.85;
      audio.play('enemyShoot');
      burst(ex, ey, 8, '#d7ff6b', { speed: 170, life: 0.3, size: 2.6, angle: e.aimAngle, spread: 0.7 });
    }
    return;
  }
  e.aimAngle = Math.atan2(dy, dx);
  e.angle = angleTurn(e.angle, e.aimAngle, 6, dt);
  e.fireCd -= tick;
  let tx = 0, ty = 0;
  if (d < 330) { tx = -nx; ty = -ny; }
  else if (d > 490) { tx = nx; ty = ny; }
  else { tx = -ny * e.strafe * 0.75; ty = nx * e.strafe * 0.75; }
  e.x += tx * e.speed * slowMul * dt;
  e.y += ty * e.speed * slowMul * dt;
  clampArena(e, e.r + 6);
  if (e.fireCd <= 0) {
    e.state = 'aim';
    e.aimMax = 0.82;
    e.stateTimer = e.aimMax;
    e.aimAngle = Math.atan2(dy, dx);
    audio.play('telegraph');
  }
}

function explodeBomber(e) {
  if (e.dead) return;
  const p = S.player;
  const radius = e.elite ? 112 : 92;
  ringBullets(e.x, e.y, e.elite ? 16 : 12, 185 + S.stage * 7, Math.random() * TAU, {
    r: 6, color: ENEMIES.bomber.bullets,
  });
  addShockwave(e.x, e.y, 20, radius + 12, '#ffb03b', 0.4, 9);
  if (p && p.alive && dist(p.x, p.y, e.x, e.y) < radius + p.r * 0.5) hurtPlayer(1, e.x, e.y);
  e.skipBomberBurst = true;
  killEnemy(e);
}

function updateBomber(e, dt, p, slowMul, tick) {
  const dx = p.x - e.x, dy = p.y - e.y;
  const d = Math.hypot(dx, dy) || 1;
  const nx = dx / d, ny = dy / d;
  e.angle = angleTurn(e.angle, Math.atan2(dy, dx), 8, dt);
  if (e.state === 'arming') {
    e.armTimer -= tick;
    e.x += nx * e.speed * 0.18 * slowMul * dt;
    e.y += ny * e.speed * 0.18 * slowMul * dt;
    clampArena(e, e.r + 6);
    if (e.armTimer <= 0) explodeBomber(e);
    return;
  }
  const wob = Math.sin(S.t * 5 + e.seed) * 0.38;
  const tx = nx - ny * wob, ty = ny + nx * wob;
  e.x += tx * e.speed * slowMul * dt;
  e.y += ty * e.speed * slowMul * dt;
  clampArena(e, e.r + 6);
  if (d < 78) {
    e.state = 'arming';
    e.armMax = 0.5;
    e.armTimer = e.armMax;
    audio.play('telegraph');
  }
}

function bossPhase(e, newPhase) {
  e.phase = newPhase;
  e.state = 'transition';
  e.stateTimer = 1.2;
  e.invuln = 1.2;
  e.ringTimer = 0.85;
  e.fanTimer = 0.65;
  e.spiralTime = 0;
  e.secondRing = -1;
  e.spiralCd = newPhase === 2 ? 2.0 : 2.4;
  e.dashCd = newPhase === 2 ? 3.4 : 3.0;
  clearEnemyBullets(true);
  audio.play('bossPhase');
  S.effects.shake = 16;
  burst(e.x, e.y, 34, '#ffd23f', { speed: 320, life: 0.65, size: 3.6 });
  addShockwave(e.x, e.y, 50, 400, '#ff6b8a', 0.65, 16);
  showBanner(
    `PHASE 0${newPhase}`,
    newPhase === 2 ? 'CORE OVERDRIVE' : 'MELTDOWN MODE',
    newPhase === 2 ? 'Plasma vents open. Keep moving.' : 'Everything is on fire. Including the floor.',
    newPhase === 2 ? '#ff4d8d' : '#ff3b3b', 1.7,
  );
  queueBossAdds(newPhase === 2 ? ['grunt', 'grunt'] : ['bomber', 'bomber', 'grunt']);
}

function updateBoss(e, dt, p) {
  e.invuln = Math.max(0, e.invuln - dt);
  e.spawnPop = Math.max(0, e.spawnPop - dt);
  const ratio = e.hp / e.maxHp;
  const targetPhase = ratio > 0.66 ? 1 : ratio > 0.33 ? 2 : 3;
  if (e.state !== 'enter' && e.state !== 'transition' && targetPhase > e.phase) bossPhase(e, targetPhase);
  if (p.alive) e.angle = angleTurn(e.angle, Math.atan2(p.y - e.y, p.x - e.x), 3.2, dt);

  if (e.state === 'enter') {
    e.stateTimer -= dt;
    if (e.stateTimer <= 0) { e.state = 'fight'; e.ringTimer = 0.8; e.fanTimer = 0.45; }
    return;
  }
  if (e.state === 'transition') {
    e.stateTimer -= dt;
    if (e.stateTimer <= 0) { e.state = 'fight'; e.ringTimer = 0.7; e.fanTimer = 0.45; }
    return;
  }
  const phase = e.phase;
  if (e.state === 'dashWind') {
    e.stateTimer -= dt;
    if (e.stateTimer > 0.24 && p.alive) e.dashAngle = Math.atan2(p.y - e.y, p.x - e.x);
    if (e.stateTimer <= 0) {
      e.state = 'dashing';
      e.stateTimer = 0.86;
      e.dashTick = 0;
      audio.play('bossDash');
      S.effects.shake = Math.max(S.effects.shake, 8);
    }
    return;
  }
  if (e.state === 'dashing') {
    const speed = phase >= 3 ? 830 : 750;
    const bx = e.x, by = e.y;
    e.x += Math.cos(e.dashAngle) * speed * dt;
    e.y += Math.sin(e.dashAngle) * speed * dt;
    clampArena(e, e.r + 12);
    const bumped = Math.hypot(e.x - bx, e.y - by) < speed * dt * 0.55;
    e.dashTick -= dt;
    if (e.dashTick <= 0) {
      e.dashTick = 0.14;
      for (const off of [Math.PI / 2, -Math.PI / 2]) {
        spawnEBullet(e.x, e.y, e.dashAngle + off, 192 + S.stage * 5, { r: 6, color: '#ff9a3d' });
      }
      if (phase >= 3) spawnEBullet(e.x, e.y, e.dashAngle + Math.PI, 160, { r: 6, color: '#ff4d8d' });
      addParticle({ type: 'smoke', x: e.x + rand(-20, 20), y: e.y + rand(-20, 20), vx: rand(-30, 30), vy: rand(-30, 30), life: 0.45, maxLife: 0.45, size: 16, color: '#7a4a55', drag: 2, grav: 0 });
    }
    e.stateTimer -= dt;
    if (bumped || e.stateTimer <= 0) {
      e.state = 'fight';
      e.ringTimer = Math.min(e.ringTimer, 0.45);
      e.fanTimer = Math.min(e.fanTimer, 0.55);
      S.effects.shake = Math.max(S.effects.shake, bumped ? 13 : 5);
      burst(e.x, e.y, 14, '#ff8a3d', { speed: 220, life: 0.4, size: 3.2 });
      addShockwave(e.x, e.y, 30, 120, '#ffb03b', 0.35, 7);
    }
    return;
  }

  // fighting: slow drifting orbit
  const tx = ARENA.x + ARENA.w / 2 + Math.sin(S.t * 0.52) * ARENA.w * 0.27;
  const ty = ARENA.y + ARENA.h * 0.30 + Math.sin(S.t * 0.86) * 34;
  e.x += (tx - e.x) * Math.min(1, dt * 1.3);
  e.y += (ty - e.y) * Math.min(1, dt * 1.3);
  clampArena(e, e.r + 14);

  if (e.secondRing > 0) {
    e.secondRing -= dt;
    if (e.secondRing <= 0) {
      e.secondRing = -1;
      ringBullets(e.x, e.y, 10 + (phase - 1) * 2, 175 + S.stage * 6, e.ringOffset + 0.3, { r: 6.5, color: '#ff7a9e', kind: 'big' });
    }
  }

  if (phase >= 2) {
    if (e.spiralTime > 0) {
      e.spiralTime -= dt;
      e.spiralTick -= dt;
      let guard = 0;
      while (e.spiralTick <= 0 && guard < 3) {
        guard++;
        e.spiralTick += 0.085;
        const arms = phase === 2 ? 2 : 3;
        for (let k = 0; k < arms; k++) {
          spawnEBullet(e.x, e.y, e.spiralAngle + (k * TAU) / arms, 168 + S.stage * 5, {
            r: 6, color: phase === 2 ? '#c39bff' : '#ff6b6b',
          });
        }
        e.spiralAngle += phase === 2 ? 0.2 : 0.24;
      }
    } else {
      e.spiralCd -= dt;
      if (e.spiralCd <= 0 && S.telegraphs.length === 0) {
        e.spiralTime = 2.5;
        e.spiralCd = phase === 2 ? 6.2 : 5.2;
        e.spiralTick = 0;
        e.spiralAngle = Math.random() * TAU;
      }
    }
  }

  e.ringTimer -= dt;
  if (e.ringTimer <= 0) {
    e.ringTimer = phase === 1 ? 1.5 : phase === 2 ? 1.3 : 1.05;
    e.ringOffset += 0.27;
    const n = phase === 1 ? 14 : phase === 2 ? 18 : 22;
    ringBullets(e.x, e.y, n, 155 + phase * 14 + S.stage * 4, e.ringOffset, { r: 7.2, color: '#ff4d8d', kind: 'big' });
    audio.play('enemyShoot');
    if (phase === 3) e.secondRing = 0.2;
  }

  e.fanTimer -= dt;
  if (e.fanTimer <= 0 && p.alive) {
    e.fanTimer = phase === 1 ? 1.6 : phase === 2 ? 1.15 : 0.85;
    const n = phase === 1 ? 3 : 5;
    const spread = phase === 3 ? 0.15 : 0.19;
    for (let i = 0; i < n; i++) {
      const a = e.angle + (i - (n - 1) / 2) * spread;
      spawnEBullet(e.x + Math.cos(a) * (e.r + 8), e.y + Math.sin(a) * (e.r + 8), a, 280 + phase * 18, {
        r: 5.5, color: '#ffd23f', kind: 'needle',
      });
    }
    audio.play('enemyShoot');
  }

  if (phase >= 2) {
    e.dashCd -= dt;
    if (e.dashCd <= 0 && p.alive && e.spiralTime <= 1.2) {
      e.state = 'dashWind';
      e.stateTimer = 0.85;
      e.dashAngle = Math.atan2(p.y - e.y, p.x - e.x);
      e.dashCd = phase === 2 ? 6.6 : 5.2;
      e.spiralTime = 0;
      audio.play('telegraph');
    }
  }
}

function updateEnemies(dt) {
  const p = S.player;
  if (!p) return;
  for (const e of S.enemies) {
    if (e.dead) continue;
    e.px = e.x; e.py = e.y;
  }
  for (const e of S.enemies) {
    if (e.dead) continue;
    e.hitFlash = Math.max(0, e.hitFlash - dt);
    e.spawnPop = Math.max(0, e.spawnPop - dt);
    if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
    if (e.pushX || e.pushY) {
      e.x += e.pushX * dt; e.y += e.pushY * dt;
      const fr = Math.exp(-dt * 8);
      e.pushX *= fr; e.pushY *= fr;
      if (Math.abs(e.pushX) < 2) e.pushX = 0;
      if (Math.abs(e.pushY) < 2) e.pushY = 0;
      clampArena(e, e.r + 6);
    }
    if (e.isBoss) { updateBoss(e, dt, p); continue; }
    if (!p.alive) continue;
    const slowMul = e.slowTimer > 0 ? 1 - e.slowAmt : 1;
    const tick = dt * e.fireMul * slowMul;
    switch (e.type) {
      case 'grunt': updateGrunt(e, dt, p, slowMul, tick); break;
      case 'turret': updateTurret(e, dt, p, slowMul, tick); break;
      case 'charger': updateCharger(e, dt, p, slowMul, tick); break;
      case 'sniper': updateSniper(e, dt, p, slowMul, tick); break;
      case 'bomber': updateBomber(e, dt, p, slowMul, tick); break;
      default: break;
    }
  }

  // soft separation so enemies don't stack
  for (let i = 0; i < S.enemies.length; i++) {
    const a = S.enemies[i];
    if (a.dead) continue;
    for (let j = i + 1; j < S.enemies.length; j++) {
      const b = S.enemies[j];
      if (b.dead || (a.isBoss && b.isBoss)) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 0.01;
      const minD = (a.r + b.r) * 0.84;
      if (d >= minD) continue;
      const ov = (minD - d) * 0.5;
      const nx = dx / d, ny = dy / d;
      if (a.isBoss) { b.x += nx * ov * 2; b.y += ny * ov * 2; clampArena(b, b.r + 6); }
      else if (b.isBoss) { a.x -= nx * ov * 2; a.y -= ny * ov * 2; clampArena(a, a.r + 6); }
      else {
        a.x -= nx * ov; a.y -= ny * ov;
        b.x += nx * ov; b.y += ny * ov;
        clampArena(a, a.r + 6); clampArena(b, b.r + 6);
      }
    }
  }

  for (const e of S.enemies) {
    if (e.dead || !p.alive) continue;
    const rr = (e.isBoss ? e.r * 0.8 : e.r * 0.86) + p.r * 0.66;
    const dx = p.x - e.x, dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 0.01;
    if (d >= rr) continue;
    if (p.dashActive > 0) {
      if (!p.dashHit.includes(e.id)) {
        p.dashHit.push(e.id);
        damageEnemy(e, Math.max(20, p.dashDamage), false, {});
        burst((p.x + e.x) / 2, (p.y + e.y) / 2, 9, '#8ff0ff', { speed: 190, life: 0.35, size: 3 });
        S.effects.shake = Math.max(S.effects.shake, 4);
        if (!e.isBoss && !e.dead) {
          e.pushX += (dx / d) * 260; e.pushY += (dy / d) * 260;
        }
      }
    } else if (p.invuln <= 0) {
      hurtPlayer(1, e.x, e.y);
      if (p.alive) {
        p.x += (dx / d) * 26; p.y += (dy / d) * 26;
        clampArena(p, 22);
      }
    }
  }

  // Track true per-frame velocity so touch auto-aim and sticky aim can lead shots.
  const invDt = 1 / Math.max(0.001, dt);
  for (const e of S.enemies) {
    if (e.dead) continue;
    e.vx = clamp((e.x - e.px) * invDt, -1500, 1500);
    e.vy = clamp((e.y - e.py) * invDt, -1500, 1500);
  }
}

// ------------------------------------------------------------------ room flow
function onRoomClear() {
  const rs = S.roomState;
  if (!rs || rs.cleared) return;
  rs.cleared = true;
  rs.clearing = true;
  const p = S.player;
  if (p && p.alive) {
    const healed = healPlayer(p.healOnClear, true);
    if (healed > 0) addFloatingText(p.x, p.y - 46, `+${healed} ♥ PATCHED`, '#7dffb0', { font: '800 24px "Barlow Condensed", sans-serif', life: 1.1 });
  }
  audio.play('waveClear');
  if (S.room.boss) {
    rs.clearTimer = 0;
    endRun(true);
    return;
  }
  rs.clearTimer = 1.2;
  if (p) addShockwave(p.x, p.y, 24, Math.max(ARENA.w, ARENA.h) * 0.7, '#ffd23f', 0.65, 10);
}

function updateRoomState(dt) {
  const rs = S.roomState;
  if (!rs || !S.room) return;
  if (rs.cleared) {
    if (rs.clearTimer > 0) {
      rs.clearTimer -= dt;
      if (rs.clearTimer <= 0 && S.mode === 'playing') {
        if (S.room.boss) endRun(true);
        else openReward();
      }
    }
    return;
  }
  if (rs.introTimer > 0) rs.introTimer -= dt;
  if (S.room.boss) {
    if (!rs.bossSpawned && rs.introTimer <= 0) {
      rs.bossSpawned = true;
      createBoss();
    }
    if (rs.bossDefeated) {
      rs.clearTimer -= dt;
      if (rs.clearTimer <= 0 && S.mode === 'playing') onRoomClear();
    }
    return;
  }
  if (rs.introTimer > 0) return;
  if (rs.waveIndex < 0) {
    rs.waveTimer -= dt;
    if (rs.waveTimer <= 0) startNextWave();
    return;
  }
  const noEnemies = S.enemies.length === 0 && S.telegraphs.length === 0;
  if (!noEnemies) return;
  if (rs.waveIndex >= rs.waves.length - 1) {
    onRoomClear();
  } else {
    rs.waveTimer -= dt;
    if (rs.waveTimer <= 0) startNextWave();
  }
}

function updatePlaying(dt) {
  updateTimers(dt);
  updateBanner(dt);
  const p = S.player;
  if (p && p.alive) {
    updatePlayer(dt);
    updateTelegraphs(dt);
    if (S.mode === 'playing') updateEnemies(dt);
    updatePlayerBullets(dt);
    updateEnemyBullets(dt);
    updatePickups(dt);
    updateFx(dt);
    if (S.enemies.some(e => e.dead)) S.enemies = S.enemies.filter(e => !e.dead);
    if (p.alive && S.mode === 'playing') updateRoomState(dt);
  } else {
    S.deathTimer -= dt;
    updateEnemyBullets(dt);
    updateFx(dt);
    if (S.enemies.some(e => e.dead)) S.enemies = S.enemies.filter(e => !e.dead);
    if (S.deathTimer <= 0 && S.mode === 'playing') endRun(false);
  }
  if (S.mode === 'playing' || S.mode === 'paused') updateHud(false);
}

// ---------------------------------------------------------------------- HUD
function txt(el, value) {
  if (!el) return;
  if (el._lastText !== value) { el._lastText = value; el.textContent = value; }
}

const HEART_SVG = '<svg viewBox="0 0 32 30" aria-hidden="true"><path d="M16 28.2C13.8 26.2 2 18.3 2 9.8 2 5.1 5.7 1.8 10 1.8c2.6 0 4.7 1.3 6 3.2 1.3-1.9 3.4-3.2 6-3.2 4.3 0 8 3.3 8 8 0 8.5-11.8 16.4-14 18.4z" fill="currentColor" stroke="#070a18" stroke-width="2.6" stroke-linejoin="round"/><path d="M8.3 7.8c1-1.7 2.5-2.4 4.2-2.4" fill="none" stroke="rgba(255,255,255,.65)" stroke-width="2" stroke-linecap="round"/></svg>';

function updateHud(force = false) {
  const p = S.player, run = S.run, rs = S.roomState, room = S.room, c = S.hudCache;
  if (!p || !run) return;

  // hearts + shields
  const hpSig = `${p.hp}|${p.maxHp}|${p.shield}|${p.shieldMax}`;
  if (force || c.hpSig !== hpSig) {
    c.hpSig = hpSig;
    let h = '';
    for (let i = 0; i < p.maxHp; i++) h += `<span class="heart ${i < p.hp ? 'full' : 'empty'}">${HEART_SVG}</span>`;
    els.hearts.innerHTML = h;
    let s = '';
    for (let i = 0; i < p.shieldMax; i++) s += `<span class="shield-pip ${i < p.shield ? 'on' : 'off'}">✦</span>`;
    els['shield-pips'].innerHTML = s;
    els['shield-pips'].classList.toggle('hidden', p.shieldMax === 0);
  }

  // sector info
  if (room) {
    txt(els['sector-tag'], `SECTOR ${pad2(room.stage)} / ${pad2(TOTAL_SECTORS)}`);
    txt(els['sector-name'], room.name);
    if (rs) {
      if (room.boss) {
        if (rs.bossDefeated || rs.cleared) {
          txt(els['wave-label'], 'REACTOR DOWN');
          els['wave-fill'].style.width = '100%';
          txt(els['enemy-count'], 'TITAN SCRAPPED');
        } else {
          txt(els['wave-label'], rs.bossSpawned ? 'FINAL BOSS' : 'WARNING');
          const boss = S.enemies.find(e => e.isBoss && !e.dead);
          els['wave-fill'].style.width = `${boss ? clamp((1 - boss.hp / boss.maxHp) * 100, 0, 100) : 0}%`;
          txt(els['enemy-count'], rs.bossSpawned ? 'PHASE ' + (boss ? boss.phase : 1) : 'TITAN INBOUND');
        }
      } else {
        const waveText = rs.waveIndex < 0 ? 'STANDBY' : rs.cleared ? 'SECTOR CLEAR' : `WAVE ${rs.waveIndex + 1} / ${rs.waves.length}`;
        txt(els['wave-label'], waveText);
        const pct = rs.totalEnemies > 0 ? clamp((rs.killed / rs.totalEnemies) * 100, 0, 100) : 0;
        els['wave-fill'].style.width = `${pct}%`;
        const remaining = Math.max(0, rs.totalEnemies - rs.killed);
        txt(els['enemy-count'], rs.cleared ? 'CLEAN' : remaining > 0 ? `${remaining} HOSTILE${remaining === 1 ? '' : 'S'}` : 'INCOMING');
      }
    }
  }

  txt(els['bolt-amount'], String(Math.floor(run.bolts)));
  els['bolt-amount'].classList.toggle('pop', S.effects.boltPop > 0.25);
  txt(els['run-time'], fmtTime((performance.now() - run.startTime) / 1000));

  // weapon + mods
  txt(els['weapon-name'], `RIVET REPEATER ${roman[Math.min(roman.length - 1, run.mods.length)]}`);
  const modSig = run.mods.map(m => m.id).join(',');
  if (force || c.modSig !== modSig) {
    c.modSig = modSig;
    if (!run.mods.length) {
      els['mod-list'].innerHTML = '<span class="mod-empty">NO MODS YET · CLEAR A SECTOR</span>';
    } else {
      const counts = new Map();
      for (const m of run.mods) counts.set(m.id, (counts.get(m.id) || 0) + 1);
      els['mod-list'].innerHTML = [...counts.entries()].map(([id, n]) => {
        const m = MOD_BY_ID[id];
        return `<span class="mod-chip" title="${m.name}: ${m.desc}" style="--chip:${RARITY[m.rarity].color}">${m.badge}${n > 1 ? `<b>×${n}</b>` : ''}</span>`;
      }).join('');
    }
  }

  // cooldowns
  const dashTotal = Math.max(0.35, p.dashCd * p.dashCdMult);
  const dashReady = p.dashTimer <= 0;
  const dashPct = dashReady ? 100 : clamp((1 - p.dashTimer / dashTotal) * 100, 0, 100);
  els['dash-fill'].style.width = `${dashPct}%`;
  txt(els['dash-label'], dashReady ? 'READY' : `${Math.max(0.1, Math.ceil(p.dashTimer * 10) / 10).toFixed(1)}s`);
  els['dash-fill'].parentElement.parentElement.classList.toggle('ready', dashReady);

  const pulseTotal = Math.max(1.2, p.pulseCd * p.pulseCdMult);
  const pulseReady = p.pulseTimer <= 0;
  const pulsePct = pulseReady ? 100 : clamp((1 - p.pulseTimer / pulseTotal) * 100, 0, 100);
  els['pulse-fill'].style.width = `${pulsePct}%`;
  txt(els['pulse-label'], pulseReady ? 'READY' : `${Math.max(0.1, Math.ceil(p.pulseTimer * 10) / 10).toFixed(1)}s`);
  els['pulse-fill'].parentElement.parentElement.classList.toggle('ready', pulseReady);

  // boss bar
  const boss = S.enemies.find(e => e.isBoss && !e.dead);
  if (boss) {
    els['boss-bar'].classList.remove('hidden');
    els['boss-fill'].style.width = `${clamp((boss.hp / boss.maxHp) * 100, 0, 100)}%`;
    txt(els['boss-phase'], `PHASE ${boss.phase} / 3 · ${Math.ceil(boss.hp)} HP`);
    els['boss-bar'].dataset.phase = String(boss.phase);
  } else {
    els['boss-bar'].classList.add('hidden');
  }

  // screen feedback overlays
  const lowHp = p.alive && p.hp <= 1 ? 0.1 + 0.06 * Math.sin(S.t * 6) : 0;
  els['hurt-vignette'].style.opacity = String(clamp(S.effects.hurtFlash * 0.9 + lowHp, 0, 1));
  els['shield-vignette'].style.opacity = String(clamp(S.effects.shieldFlash * 0.7, 0, 1));
}

// -------------------------------------------------------------- run endings
function updateBestStage() {
  if (S.stage > S.meta.bestStage) S.meta.bestStage = Math.min(TOTAL_SECTORS, S.stage);
}

function endRun(victory, abandoned = false) {
  if (!S.run || S.run.settled) return;
  const run = S.run;
  run.settled = true;
  run.victory = !!victory;
  let bonus = 0;
  if (victory) {
    bonus = 150;
    run.bolts += bonus;
    run.bonus = bonus;
  }
  const earned = Math.max(0, Math.floor(run.bolts));
  S.meta.bolts += earned;
  updateBestStage();
  if (victory) S.meta.wins += 1;
  saveMeta();
  refreshTitleUI();

  S.mode = 'end';
  S.timers = [];
  hideBanner();
  setScreen('end');
  audio.setBossMode(false);
  if (victory) audio.play('victory');

  const elapsed = fmtTime((performance.now() - run.startTime) / 1000);
  els['end-kicker'].textContent = victory ? 'TITAN REACTOR // CLEARED' : abandoned ? 'RUN ABANDONED // SCRAP SECURED' : 'SIGNAL LOST // RUN TERMINATED';
  els['end-title'].textContent = victory ? 'TITAN TOPPLED!' : abandoned ? 'RUN BANKED' : 'SCRAPPED!';
  els['end-title'].classList.toggle('win', !!victory);
  els['end-sub'].textContent = victory
    ? 'The Scrap Titan is spare parts and your wallet is heavier. The galaxy thanks you for recycling.'
    : abandoned
      ? 'You pulled the plug early. Smart. Every bolt you grabbed is safe in the bank.'
      : 'The scrap got the drop on you this time. Your bolts are safe — spend them in the workshop and get right back in there.';
  const stats = [
    ['SECTOR REACHED', `${pad2(Math.min(S.stage, TOTAL_SECTORS))} / ${pad2(TOTAL_SECTORS)}`],
    ['HOSTILES SCRAPPED', String(run.kills)],
    ['BOLTS BANKED', `+${earned}`, bonus ? `incl. +${bonus} Titan bonus` : ''],
    ['RUN TIME', elapsed],
    ['MODS INSTALLED', String(run.mods.length)],
  ];
  els['end-stats'].innerHTML = stats.map(([label, value, note]) => `
    <div class="end-stat"><span>${label}</span><b>${value}</b>${note ? `<small>${note}</small>` : ''}</div>`).join('');
  if (run.mods.length) {
    const counts = new Map();
    for (const m of run.mods) counts.set(m.id, (counts.get(m.id) || 0) + 1);
    els['end-mods'].innerHTML = `<span class="end-mods-label">LOADOUT</span>` + [...counts.entries()].map(([id, n]) => {
      const m = MOD_BY_ID[id];
      return `<span class="mod-chip" style="--chip:${RARITY[m.rarity].color}">${m.badge}${n > 1 ? `<b>×${n}</b>` : ''}</span>`;
    }).join('');
  } else {
    els['end-mods'].innerHTML = '<span class="end-mods-label">LOADOUT</span><span class="mod-empty">BONE STOCK — BOLD CHOICE</span>';
  }
  els['btn-again'].innerHTML = `<span class="btn-spark">▶</span><span class="btn-text"><b>RUN IT BACK</b><small>FRESH SECTOR 01 · SAME ATTITUDE</small></span>`;
}

function goTitle() {
  S.mode = 'title';
  hideBanner();
  S.timers = [];
  S.enemies = []; S.eBullets = []; S.pBullets = []; S.pickups = [];
  S.particles = []; S.texts = []; S.shockwaves = []; S.beams = []; S.telegraphs = []; S.ghosts = [];
  S.player = null; S.run = null; S.reward = null; S.room = null; S.roomState = null;
  S.effects.shake = 0; S.effects.hurtFlash = 0; S.effects.shieldFlash = 0;
  setScreen('title');
  refreshTitleUI();
  refreshSoundUI();
  layout();
  audio.setBossMode(false);
  if (audio.ctx) audio.startMusic();
}

function bankAndQuit() {
  if (S.run && !S.run.settled) {
    S.run.settled = true;
    const earned = Math.max(0, Math.floor(S.run.bolts));
    S.meta.bolts += earned;
    updateBestStage();
    saveMeta();
  }
  audio.play('click');
  goTitle();
}

function pauseGame() {
  if (S.mode !== 'playing') return;
  S.mode = 'paused';
  setScreen('paused');
  audio.play('click');
}
function resumeGame() {
  if (S.mode !== 'paused') return;
  S.mode = 'playing';
  setScreen('playing');
  audio.init();
  audio.play('click');
}

// ------------------------------------------------------------------- touch
function markTouch() {
  document.documentElement.classList.add('is-touch');
  if (!S.isTouch) {
    S.isTouch = true;
    layout();
  }
}

function resetStick(which) {
  const t = S.touch;
  if (which === 'move') {
    t.moveId = null; t.moveX = 0; t.moveY = 0;
    if (els['move-knob']) els['move-knob'].style.transform = 'translate(0px, 0px)';
    els['move-zone'].classList.remove('active');
  } else {
    t.aimId = null; t.aimX = 0; t.aimY = 0; t.aimActive = false;
    if (els['aim-knob']) els['aim-knob'].style.transform = 'translate(0px, 0px)';
    els['aim-zone'].classList.remove('active');
  }
}
function resetSticks() { resetStick('move'); resetStick('aim'); }

function setupStick(zone, knob, which) {
  const t = S.touch;
  const key = which === 'move' ? 'moveId' : 'aimId';
  const setVec = (e) => {
    const r = zone.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const maxR = Math.max(28, r.width * 0.3);
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const len = Math.hypot(dx, dy);
    const cl = Math.min(1, len / maxR);
    if (len > 0.001) { dx = (dx / len) * cl; dy = (dy / len) * cl; } else { dx = 0; dy = 0; }
    knob.style.transform = `translate(${dx * maxR}px, ${dy * maxR}px)`;
    if (which === 'move') { t.moveX = dx; t.moveY = dy; }
    else { t.aimX = dx; t.aimY = dy; t.aimActive = cl > 0.22; }
  };
  zone.addEventListener('pointerdown', (e) => {
    if (t[key] !== null) return;
    markTouch();
    audio.init();
    t[key] = e.pointerId;
    try { zone.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    zone.classList.add('active');
    setVec(e);
    e.preventDefault();
  });
  zone.addEventListener('pointermove', (e) => {
    if (t[key] !== e.pointerId) return;
    setVec(e);
    e.preventDefault();
  });
  const end = (e) => { if (t[key] === e.pointerId) resetStick(which); };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
  zone.addEventListener('lostpointercapture', (e) => { if (t[key] === e.pointerId) resetStick(which); });
}

// ------------------------------------------------------------------- input
function onKeyDown(e) {
  const tag = e.target && e.target.tagName;
  if (tag && /INPUT|TEXTAREA|SELECT/.test(tag)) return;
  const code = e.code;
  if (S.mode === 'playing') {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) e.preventDefault();
    S.keys[code] = true;
    if (e.repeat) return;
    if (code === 'Escape' || code === 'KeyP') { pauseGame(); return; }
    if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') { tryDash(); return; }
    if (code === 'KeyQ' || code === 'KeyE') { tryPulse(); return; }
    return;
  }
  if (S.mode === 'paused') {
    if ((code === 'Escape' || code === 'KeyP') && !e.repeat) { e.preventDefault(); resumeGame(); }
    return;
  }
  if (S.mode === 'reward') {
    if (e.repeat) return;
    if (code === 'Digit1' || code === 'Numpad1') { chooseRewardIndex(0); e.preventDefault(); }
    else if (code === 'Digit2' || code === 'Numpad2') { chooseRewardIndex(1); e.preventDefault(); }
    else if (code === 'Digit3' || code === 'Numpad3') { chooseRewardIndex(2); e.preventDefault(); }
    return;
  }
  if (S.mode === 'howto' || S.mode === 'workshop') {
    if (code === 'Escape') { closeModal(); e.preventDefault(); }
    return;
  }
  if (S.mode === 'end' && code === 'Escape') { goTitle(); }
}
function onKeyUp(e) { delete S.keys[e.code]; }

function mapMouse(e) {
  const r = els.game.getBoundingClientRect();
  S.mouse.x = clamp(((e.clientX - r.left) / r.width) * W, 0, W);
  S.mouse.y = clamp(((e.clientY - r.top) / r.height) * H, 0, H);
}

// ------------------------------------------------------------------ layout
function layout() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const sw = Math.min(vw, (vh * 16) / 9);
  const sh = (sw * 9) / 16;
  const left = (vw - sw) / 2;
  // On tall touch screens, lift the arena toward the top third so the HUD and
  // thumb controls can sit around it in a readable portrait stack.
  const touch = S.isTouch || document.documentElement.classList.contains('is-touch');
  const stacked = touch && vw <= 820 && vh > vw * 1.15;
  const top = stacked ? Math.round(vh * 0.185) : (vh - sh) / 2;
  const root = document.documentElement.style;
  root.setProperty('--stage-left', `${left}px`);
  root.setProperty('--stage-top', `${top}px`);
  root.setProperty('--stage-w', `${sw}px`);
  root.setProperty('--stage-h', `${sh}px`);
  root.setProperty('--hud-scale', String(sw / W));
  document.documentElement.classList.toggle('portrait-stack', stacked);
}

// ------------------------------------------------------------------ render
function drawAmbientMotes(c, pal, t) {
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 14; i++) {
    const x = ARENA.x + 30 + ((i * 173.3 + t * (9 + i * 1.6)) % (ARENA.w - 60));
    const y = ARENA.y + 40 + ((i * 97.1 + Math.sin(t * 0.8 + i * 1.7) * 34 + 200) % (ARENA.h - 80));
    drawGlow(c, x, y, 7 + (i % 3) * 3, pal.accent, 0.1 + 0.07 * Math.sin(t * 2 + i));
  }
  c.restore();
}

function drawAttractOrnaments(c) {
  c.save();
  for (let i = 0; i < 9; i++) {
    const a = S.t * (0.16 + i * 0.011) + i * 0.9;
    const x = 640 + Math.cos(a) * (390 + Math.sin(S.t * 0.5 + i) * 50);
    const y = 350 + Math.sin(a * 1.2) * 220;
    const cols = ['#ff5f8d', '#c39bff', '#ffd23f', '#5fe9ff'];
    drawEnemyBullet(c, { x, y, vx: -Math.sin(a) * 30, vy: Math.cos(a * 1.2) * 30, r: 5 + (i % 3), color: cols[i % 4], kind: 'orb', seed: i }, S.t);
  }
  c.restore();
}

function renderAttract() {
  ctx.setTransform(1.5, 0, 0, 1.5, 0, 0);
  ctx.clearRect(0, 0, W, H);
  drawSpace(ctx, S.t);
  drawArena(ctx, 'dock', S.t);
  drawAmbientMotes(ctx, SECTOR_PALETTES.dock, S.t);
  drawAttractOrnaments(ctx);
}

function renderGame() {
  ctx.setTransform(1.5, 0, 0, 1.5, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const shake = S.effects.shake;
  ctx.save();
  if (shake > 0.2) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

  drawSpace(ctx, S.t);
  drawArena(ctx, S.room ? S.room.theme : 'dock', S.t);
  drawAmbientMotes(ctx, S.room ? S.room.pal : SECTOR_PALETTES.dock, S.t);
  drawBossArenaWarning(ctx, S.t, S.enemies.some(e => e.isBoss && !e.dead));
  drawSpawnTelegraphs(ctx, S.telegraphs, S.t);
  drawEnemyTelegraphs(ctx, S.enemies, S.t);

  for (const pk of S.pickups) drawPickup(ctx, pk, S.t);
  for (const g of S.ghosts) drawGhost(ctx, g);
  for (const e of S.enemies) drawEnemy(ctx, e, S.t);
  const p = S.player;
  if (p && p.alive) {
    ctx.save();
    if (p.invuln > 0.05 && p.dashActive <= 0) ctx.globalAlpha = 0.78 + 0.22 * Math.sin(S.t * 36);
    drawPlayer(ctx, p, S.t);
    ctx.restore();
  }
  for (const bl of S.pBullets) drawPlayerBullet(ctx, bl);
  for (const bl of S.eBullets) drawEnemyBullet(ctx, bl, S.t);
  for (const pa of S.particles) drawParticle(ctx, pa);
  for (const sw of S.shockwaves) drawShockwave(ctx, sw);
  for (const bm of S.beams) drawBeam(ctx, bm);
  for (const ft of S.texts) drawFloatingText(ctx, ft);
  ctx.restore();

  if (S.mode === 'playing' && !S.isTouch) drawCrosshair(ctx, S.mouse.x, S.mouse.y, S.t, S.mouse.down);
}

let heroCtx = null;

function frame(ts) {
  requestAnimationFrame(frame);
  if (!S.last) S.last = ts;
  let dt = (ts - S.last) / 1000;
  S.last = ts;
  if (!(dt > 0)) dt = 0.016;
  dt = clamp(dt, 0.001, 0.033);
  const attract = S.mode === 'title' || S.mode === 'howto' || S.mode === 'workshop';
  if (S.mode === 'playing') {
    S.t += dt;
    updatePlaying(dt);
  } else if (attract) {
    S.t += dt;
  }
  if (attract) {
    renderAttract();
    if (heroCtx) drawHeroArt(heroCtx, 640, 640, S.t);
  } else {
    renderGame();
  }
}

// --------------------------------------------------------------------- init
function bindEvents() {
  els['btn-start'].addEventListener('click', () => startRun());
  els['btn-workshop'].addEventListener('click', () => openModal('workshop'));
  els['btn-workshop-top'].addEventListener('click', () => openModal('workshop'));
  els['btn-howto'].addEventListener('click', () => openModal('howto'));
  els['howto-close'].addEventListener('click', closeModal);
  els['howto-start'].addEventListener('click', () => startRun());
  els['workshop-close'].addEventListener('click', closeModal);
  els['workshop-done'].addEventListener('click', closeModal);
  for (const btn of document.querySelectorAll('.sound-toggle')) btn.addEventListener('click', toggleSound);

  els['btn-pause'].addEventListener('click', pauseGame);
  els['btn-resume'].addEventListener('click', resumeGame);
  els['btn-pause-end'].addEventListener('click', () => { audio.play('click'); endRun(false, true); });
  els['btn-pause-quit'].addEventListener('click', bankAndQuit);
  els['btn-again'].addEventListener('click', () => startRun());
  els['btn-hangar'].addEventListener('click', () => { audio.play('click'); goTitle(); });

  els['workshop-grid'].addEventListener('click', (e) => {
    const btn = e.target.closest('[data-upgrade]');
    if (btn && !btn.disabled) buyUpgrade(btn.dataset.upgrade);
  });
  els['reward-mods'].addEventListener('click', (e) => {
    const card = e.target.closest('[data-mod]');
    if (card && !card.disabled) pickMod(card.dataset.mod);
  });
  els['gate-row'].addEventListener('click', (e) => {
    const card = e.target.closest('[data-gate]');
    if (card) pickGate(card.dataset.gate);
  });
  els['btn-reroll'].addEventListener('click', rerollMods);

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => {
    S.keys = {}; S.mouse.down = false;
    if (S.mode === 'playing') pauseGame();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && S.mode === 'playing') pauseGame();
  });

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') { markTouch(); return; }
    mapMouse(e);
  }, { passive: true });
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') markTouch();
  }, { passive: true });

  els.game.addEventListener('mousedown', (e) => {
    if (S.mode !== 'playing') return;
    mapMouse(e);
    audio.init();
    if (e.button === 0) S.mouse.down = true;
    else if (e.button === 2) tryPulse();
    e.preventDefault();
  });
  window.addEventListener('mouseup', (e) => { if (e.button === 0) S.mouse.down = false; });
  els.game.addEventListener('contextmenu', (e) => e.preventDefault());

  setupStick(els['move-zone'], els['move-knob'], 'move');
  setupStick(els['aim-zone'], els['aim-knob'], 'aim');
  const bindTouchBtn = (el, fn) => {
    el.addEventListener('pointerdown', (e) => {
      markTouch(); audio.init(); e.preventDefault(); e.stopPropagation(); fn();
    });
  };
  bindTouchBtn(els['btn-dash-touch'], tryDash);
  bindTouchBtn(els['btn-pulse-touch'], tryPulse);

  window.addEventListener('resize', layout);
  window.addEventListener('orientationchange', () => setTimeout(layout, 80));
}

function init() {
  heroCtx = els['hero-canvas'].getContext('2d');
  if (S.isTouch) document.documentElement.classList.add('is-touch');
  bindEvents();
  layout();
  refreshTitleUI();
  refreshSoundUI();
  renderWorkshop();
  S.mode = 'title';
  setScreen('title');
  window.__BOLTBOUND__ = {
    state: S, startRun, enterRoom, openReward, endRun, goTitle, spawnEnemy, createBoss,
    damageEnemy, killEnemy, GATE_DEFS, FIRST_GATE, audio,
  };
  requestAnimationFrame(frame);
}

init();





