// ---------------------------------------------------------------------------
// BOLTBOUND — game data: mods, workshop upgrades, sectors, gates, enemies
// ---------------------------------------------------------------------------

export const W = 1280;
export const H = 720;

export const ARENA = { x: 64, y: 92, w: 1152, h: 544, r: 48 };
export const BOUNDS = {
  l: ARENA.x + 16,
  r: ARENA.x + ARENA.w - 16,
  t: ARENA.y + 16,
  b: ARENA.y + ARENA.h - 16,
};
export const TOTAL_SECTORS = 6;

export const RARITY = {
  1: { name: 'COMMON', color: '#62e3ff', glow: 'rgba(98,227,255,.35)' },
  2: { name: 'RARE', color: '#ffd23f', glow: 'rgba(255,210,63,.35)' },
  3: { name: 'EPIC', color: '#ff5f9e', glow: 'rgba(255,95,158,.4)' },
};

// ---------------------------------------------------------------------------
// In-run weapon mods offered after every cleared sector
// ---------------------------------------------------------------------------
export const MODS = [
  {
    id: 'power', name: 'Overclocked Coil', badge: '+25%', rarity: 1, max: 4,
    desc: 'Rivet damage +25%. Bigger numbers, smaller problems.',
    apply(p) { p.damage *= 1.25; },
  },
  {
    id: 'rate', name: 'Hair-Trigger Kit', badge: 'RATE+', rarity: 1, max: 4,
    desc: 'Fire rate +18%. The trigger finger files a complaint.',
    apply(p) { p.fireInterval = Math.max(0.06, p.fireInterval / 1.18); },
  },
  {
    id: 'crit', name: 'Hollow Rivets', badge: 'CRIT+', rarity: 1, max: 4,
    desc: '+12% critical chance. Crits hit for an extra +10% damage.',
    apply(p) { p.critChance = Math.min(0.85, p.critChance + 0.12); p.critMult += 0.1; },
  },
  {
    id: 'hp', name: 'Kinetic Plating', badge: '+1 ♥', rarity: 1, max: 3,
    desc: '+1 max heart, and patch up 2 hearts right now.',
    apply(p) { p.maxHp += 1; p.hp = Math.min(p.maxHp, p.hp + 2); },
  },
  {
    id: 'speed', name: 'Servo Grease', badge: 'SPD+', rarity: 1, max: 3,
    desc: 'Move speed +10%. Slippery when profitable.',
    apply(p) { p.moveSpeed *= 1.10; },
  },
  {
    id: 'magnet', name: 'Scrap Magnet', badge: '+25%', rarity: 1, max: 3,
    desc: 'Bolt pickups are worth +25% and fly to you from farther away.',
    apply(p) { p.boltMult *= 1.25; p.magnetRadius *= 1.35; },
  },
  {
    id: 'split', name: 'Split Rivets', badge: '+1', rarity: 2, max: 3,
    desc: 'Fire +1 rivet per shot with a wider fan.',
    apply(p) { p.projectiles += 1; p.spread += 0.055; },
  },
  {
    id: 'dash', name: 'Phase Capacitor', badge: 'DASH', rarity: 2, max: 3,
    desc: 'Dash recharges 22% faster and shreds enemies for +20 damage.',
    apply(p) { p.dashCdMult *= 0.78; p.dashDamage += 20; },
  },
  {
    id: 'pulse', name: 'Gizmo Overclock', badge: 'PULSE', rarity: 2, max: 3,
    desc: 'Gizmo Pulse recharges 30% faster, reaches 20% farther and hits 35% harder.',
    apply(p) { p.pulseCdMult *= 0.70; p.pulseRadius *= 1.2; p.pulseDamage *= 1.35; },
  },
  {
    id: 'bounce', name: 'Ricochet Rivets', badge: 'BOUNCE', rarity: 2, max: 2,
    desc: 'Rivets ricochet off arena walls +1 time. Bank shots welcome.',
    apply(p) { p.bounces += 1; },
  },
  {
    id: 'pierce', name: 'Rail Rivets', badge: 'PIERCE', rarity: 2, max: 3,
    desc: 'Rivets punch through +1 enemy and fly 8% faster.',
    apply(p) { p.pierce += 1; p.bulletSpeed *= 1.08; },
  },
  {
    id: 'blast', name: 'Boom Rounds', badge: 'AOE', rarity: 2, max: 3,
    desc: 'Rivets detonate on impact for splash damage. Bigger and boomier with each stack.',
    apply(p) { p.explRadius += 46; p.explDmg += 9; },
  },
  {
    id: 'slow', name: 'Cryo Coolant', badge: 'SLOW', rarity: 2, max: 2,
    desc: '30% chance on hit to chill enemies, slowing them and their trigger fingers.',
    apply(p) { p.slowChance = Math.min(0.85, p.slowChance + 0.30); p.slowAmount = Math.min(0.55, p.slowAmount + 0.08); p.slowDur = 1.9; },
  },
  {
    id: 'rear', name: 'Tail Gunner', badge: 'REAR', rarity: 2, max: 2,
    desc: 'Adds +1 rivet firing out the back at 75% damage. For unfriendly followers.',
    apply(p) { p.rearShots += 1; },
  },
  {
    id: 'heal', name: 'Patch Kit', badge: 'CLEAR+', rarity: 2, max: 3,
    desc: 'Repair 1 heart after every sector clear. Also patches 1 heart now.',
    apply(p) { p.healOnClear += 1; p.hp = Math.min(p.maxHp, p.hp + 1); },
  },
  {
    id: 'chain', name: 'Arc Welder', badge: 'CHAIN', rarity: 3, max: 3,
    desc: '22% chance for hits to arc lightning to nearby enemies. Each stack adds jump damage.',
    apply(p) { p.chainChance = Math.min(0.75, p.chainChance + 0.22); p.chainDmg += 7; p.chainJumps += 1; },
  },
  {
    id: 'shield', name: 'Aegis Field', badge: 'SHIELD', rarity: 3, max: 2,
    desc: '+1 energy shield that absorbs one hit and recharges each sector.',
    apply(p) { p.shieldMax += 1; p.shield = Math.min(p.shieldMax, p.shield + 1); },
  },
  {
    id: 'vamp', name: 'Scrap Vampire', badge: 'KILL♥', rarity: 3, max: 3,
    desc: '10% chance for each kill to repair 1 heart. Keep scrapping.',
    apply(p) { p.killHealChance = Math.min(0.5, p.killHealChance + 0.10); },
  },
];
export const MOD_BY_ID = Object.fromEntries(MODS.map(m => [m.id, m]));

// ---------------------------------------------------------------------------
// Persistent workshop upgrades (spent from the bolt bank between runs)
// ---------------------------------------------------------------------------
export const UPGRADES = [
  {
    id: 'plating', name: 'Reinforced Plating', badge: '+HP', max: 3,
    costs: [120, 220, 360],
    desc: '+1 max heart at the start of every run.',
    apply(p, lvl) { p.maxHp += lvl; p.hp = p.maxHp; },
  },
  {
    id: 'damage', name: 'Overclocked Barrel', badge: 'DMG', max: 3,
    costs: [100, 180, 300],
    desc: '+8% rivet damage per level.',
    apply(p, lvl) { p.damage *= 1 + 0.08 * lvl; },
  },
  {
    id: 'thrusters', name: 'Tuned Thrusters', badge: 'DASH', max: 3,
    costs: [80, 150, 240],
    desc: 'Dash recharges 10% faster per level.',
    apply(p, lvl) { p.dashCdMult *= 1 - 0.10 * lvl; },
  },
  {
    id: 'salvage', name: 'Salvage Rig', badge: 'BOLT', max: 3,
    costs: [70, 130, 210],
    desc: '+15% bolts from every pickup per level.',
    apply(p, lvl) { p.boltMult *= 1 + 0.15 * lvl; },
  },
  {
    id: 'aegis', name: 'Aegis Core', badge: 'SHD', max: 2,
    costs: [250, 450],
    desc: 'Begin every run with an energy shield (recharges each sector).',
    apply(p, lvl) { p.shieldMax += lvl; p.shield = p.shieldMax; },
  },
];

// ---------------------------------------------------------------------------
// Sectors & route gates
// ---------------------------------------------------------------------------
export const GATE_DEFS = {
  docks: {
    id: 'docks', name: 'SCRAP DOCKS', tag: 'SWARM', badge: '⚙', accent: '#4fe3ff',
    desc: 'Scrapper swarms and pop-bots. +25% scrap.', archetype: 'dock', scrapMult: 1.25,
  },
  furnace: {
    id: 'furnace', name: 'FURNACE YARD', tag: 'DANGER', badge: '♨', accent: '#ff9a3d',
    desc: 'Rippers charge through crossfire. +15% damage this sector.', archetype: 'furnace', dmgMult: 1.15,
  },
  foundry: {
    id: 'foundry', name: 'MAGNET FOUNDRY', tag: 'TURRETS', badge: '◎', accent: '#c39bff',
    desc: 'Spitters and deadeyes hold the floor. +20% scrap.', archetype: 'foundry', scrapMult: 1.20,
  },
  gutters: {
    id: 'gutters', name: 'TOXIC GUTTERS', tag: 'CHAOS', badge: '☣', accent: '#7dffb0',
    desc: 'Pop-bots, rippers and deadeyes. +20% scrap.', archetype: 'gutters', scrapMult: 1.20,
  },
  repair: {
    id: 'repair', name: "KIP'S PIT STOP", tag: 'REPAIR', badge: '✚', accent: '#6df2b4',
    desc: 'A light patrol and a warm oil bath. Restore 2 hearts on arrival.', archetype: 'repair', heal: 2,
  },
  armory: {
    id: 'armory', name: 'THE ARMORY', tag: 'ELITE', badge: '★', accent: '#ffd23f',
    desc: 'An elite guard blocks the vault. +35% scrap and restore 1 heart.', archetype: 'armory', elite: true, scrapMult: 1.35, heal: 1,
  },
  maintenance: {
    id: 'maintenance', name: 'MAINTENANCE SHAFT', tag: 'PREP', badge: '✚', accent: '#6df2b4',
    desc: 'Sneak in by the coolant pipes. Restore 2 hearts before the Titan.', archetype: 'boss', heal: 2, bossPrep: true,
  },
  frontgate: {
    id: 'frontgate', name: 'FRONT GATE', tag: 'GREED', badge: '✦', accent: '#ffd23f',
    desc: 'Kick the door in. +80 scrap before the Titan.', archetype: 'boss', bolts: 80, bossPrep: true,
  },
};

export const FIRST_GATE = {
  id: 'first', name: 'SCRAP DOCKS', tag: 'SECTOR 01', badge: '⚙', accent: '#4fe3ff',
  desc: 'Where every legend gets scrapped.', archetype: 'dock',
};

export function rollGateChoices(nextStage, hp, maxHp, rand = Math.random) {
  if (nextStage >= 6) return [GATE_DEFS.maintenance, GATE_DEFS.frontgate];
  const pool = ['docks', 'furnace', 'foundry', 'gutters', 'armory', 'repair'].map(k => GATE_DEFS[k]);
  const shuffled = pool.slice().sort(() => rand() - 0.5);
  const picks = [];
  for (const gate of shuffled) {
    if (picks.length >= 2) break;
    if (gate.id === 'repair' && hp >= maxHp) continue; // don't tease a full-health player
    if (gate.id === 'armory' && nextStage === 2 && rand() < 0.55) continue; // ease into elites
    picks.push(gate);
  }
  // Ensure we can always offer two
  for (const gate of shuffled) {
    if (picks.length >= 2) break;
    if (!picks.includes(gate)) picks.push(gate);
  }
  return picks;
}

export function rollModChoices(player, picks, rand = Math.random) {
  const taken = {};
  for (const m of picks) taken[m.id] = (taken[m.id] || 0) + 1;
  const available = MODS.filter(m => (taken[m.id] || 0) < m.max);
  const weights = { 1: 58, 2: 30, 3: 15 };
  const chosen = [];
  while (chosen.length < 3 && available.length) {
    let total = 0;
    for (const m of available) total += weights[m.rarity];
    let roll = rand() * total;
    let idx = 0;
    for (let i = 0; i < available.length; i++) {
      roll -= weights[available[i].rarity];
      if (roll <= 0) { idx = i; break; }
    }
    chosen.push(available.splice(idx, 1)[0]);
  }
  return chosen;
}

// ---------------------------------------------------------------------------
// Enemy definitions
// ---------------------------------------------------------------------------
export const ENEMIES = {
  grunt: { name: 'Scrapper', hp: 34, r: 17, speed: 112, color: '#ff8a3d', bullets: '#ff7a3d', bolts: 3 },
  turret: { name: 'Spitter', hp: 58, r: 21, speed: 0, color: '#b98bff', bullets: '#ff5fb2', bolts: 5 },
  charger: { name: 'Ripper', hp: 44, r: 20, speed: 122, color: '#ff5364', bullets: '#ff7b4d', bolts: 4 },
  sniper: { name: 'Deadeye', hp: 38, r: 19, speed: 95, color: '#b8e85a', bullets: '#d7ff6b', bolts: 4 },
  bomber: { name: 'Pop-bot', hp: 28, r: 17, speed: 138, color: '#ffd23f', bullets: '#ffb03b', bolts: 3 },
  titan: { name: 'The Scrap Titan', hp: 2300, r: 58, speed: 0, color: '#ff4d6d', bullets: '#ff4d8d', bolts: 0 },
};

export const SECTOR_PALETTES = {
  dock: {
    base1: '#173a55', base2: '#0a1829', panel: '#1d4d6b', accent: '#42e2ff', warn: '#ffd23f',
    grid: '#63e5ff', rim: '#2ac8ff', ambient: 'ember',
  },
  furnace: {
    base1: '#4a211b', base2: '#170b11', panel: '#6a2b22', accent: '#ff9a3d', warn: '#ffd84a',
    grid: '#ffb36b', rim: '#ff7a2f', ambient: 'ember',
  },
  foundry: {
    base1: '#2c2158', base2: '#100c26', panel: '#3b2b72', accent: '#c39bff', warn: '#ff7fbf',
    grid: '#c7a6ff', rim: '#a47bff', ambient: 'spark',
  },
  gutters: {
    base1: '#173f32', base2: '#071a16', panel: '#1f5543', accent: '#72ffb0', warn: '#ffe066',
    grid: '#8dffc1', rim: '#42e59a', ambient: 'bubble',
  },
  repair: {
    base1: '#3d3320', base2: '#171208', panel: '#564628', accent: '#ffd166', warn: '#7de8ff',
    grid: '#ffe09e', rim: '#ffbf47', ambient: 'spark',
  },
  armory: {
    base1: '#3a3320', base2: '#161207', panel: '#53481f', accent: '#ffd23f', warn: '#ff8a3d',
    grid: '#ffe28a', rim: '#ffbb2e', ambient: 'spark',
  },
  boss: {
    base1: '#481a2c', base2: '#140912', panel: '#65213a', accent: '#ff4d6d', warn: '#ffd23f',
    grid: '#ff8aa0', rim: '#ff335c', ambient: 'ember',
  },
};

// Attack waves, tuned by sector archetype. Each entry is one wave.
export const WAVE_PATTERNS = {
  dock: [
    ['grunt', 'grunt', 'bomber'],
    ['grunt', 'grunt', 'grunt', 'turret'],
    ['grunt', 'bomber', 'bomber', 'grunt', 'turret'],
  ],
  furnace: [
    ['grunt', 'charger', 'charger'],
    ['charger', 'charger', 'turret', 'grunt'],
    ['grunt', 'grunt', 'charger', 'charger', 'bomber'],
  ],
  foundry: [
    ['grunt', 'turret', 'turret'],
    ['sniper', 'grunt', 'turret', 'sniper'],
    ['turret', 'turret', 'sniper', 'grunt', 'grunt'],
  ],
  gutters: [
    ['bomber', 'bomber', 'grunt'],
    ['charger', 'sniper', 'grunt', 'grunt'],
    ['bomber', 'bomber', 'charger', 'sniper', 'grunt'],
  ],
  repair: [
    ['grunt', 'grunt'],
  ],
  armory: [
    ['grunt:elite', 'grunt', 'grunt'],
    ['charger', 'bomber', 'grunt'],
    ['turret:elite', 'grunt', 'bomber'],
  ],
};

export function buildEncounter(stage, archetype) {
  let waves;
  if (stage <= 1) {
    waves = [
      ['grunt', 'grunt', 'grunt'],
      ['grunt', 'bomber', 'grunt'],
    ];
  } else {
    if (archetype === 'boss') return [];
    const patterns = WAVE_PATTERNS[archetype] || WAVE_PATTERNS.dock;
    let count = stage <= 2 ? 2 : 3;
    if (archetype === 'repair') count = 1;
    waves = patterns.slice(0, count).map(w => w.slice());
    if (stage >= 4) {
      const last = waves[waves.length - 1];
      last.push(Math.random() < 0.5 ? 'grunt' : 'bomber');
    }
  }
  return waves.map(wave => wave.map(entry => {
    const [type, flag] = entry.split(':');
    return { type, elite: flag === 'elite' };
  }));
}
