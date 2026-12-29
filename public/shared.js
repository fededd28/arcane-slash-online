// ============================================================================
// ARCANE SLASH ONLINE - código compartido entre el servidor y el navegador
// (reglas, mapa y movimiento). No usa nada del navegador ni de Cloudflare,
// así el servidor y el cliente calculan exactamente lo mismo.
// ============================================================================

export const PROTOCOL_VERSION = 5;

// --- Tiempos de la simulación ---
export const TICK_RATE = 20; // el servidor actualiza el mundo 20 veces por segundo
export const TICK_DT = 1 / TICK_RATE;

// --- Reglas de combate (mismos valores que la versión local) ---
export const DASH_COOLDOWN_TOTAL = 10.0;
export const DASH_TIME = 0.16;
export const SPELL_GLOBAL_INTERVAL = 1.2;
// Un hechizo que falla no gasta maná, pero deja una espera corta: así no se puede ametrallar ni apuntar gratis a fuerza bruta
export const SPELL_MISS_INTERVAL = 0.4;
export const MELEE_INTERVAL = 1.5;
// Escudo: un golpe corto (no se mantiene). Dura SHIELD_TIME y después espera SHIELD_COOLDOWN
export const SHIELD_TIME = 0.8;
export const SHIELD_COOLDOWN = 8.0;
export const MELEE_DAMAGE = 115;
export const POTION_COOLDOWN_TOTAL = 0.3;
export const POTION_HP_AMOUNT = 30;
export const POTION_MP_AMOUNT = 30;
export const RESPAWN_TIME = 5.0;
export const MAX_HP = 300;
export const MAX_MP = 300;
export const LEADER_HP_BONUS = 100; // el líder (#1) tiene +100 de vida máxima
export const LEADER_MP_BONUS = 50;  // y +50 de maná máximo
export const BOT_POTION_INTERVAL = 0.5;
// Reacción de los bots con la poción de vida (como una persona): tardan en empezar a tomar después del primer golpe,
// y menos si les vuelven a pegar dentro del mismo combo
export const BOT_HP_POTION_REACT = 0.7;
export const BOT_HP_POTION_REACT_COMBO = 0.4;
export const BOT_COMBO_WINDOW = 4; // segundos sin recibir golpes para que se corte el combo
// Bot a la defensiva (no ataca: se aleja, toma pociones y se saca el petrificado). Fracciones de la vida máxima
export const BOT_DEFEND_HP = 0.65; // entra si baja de esto
export const BOT_RECOVER_HP = 0.9; // vuelve a atacar al recuperarse hasta esto (petrificado y por debajo, también se defiende)

export const CHARACTER_RADIUS = 0.38;
export const BASE_SPEED = 5.2;
export const DASH_SPEED = 16.5;

export const SPELLS = {
  1: { id: 1, name: 'Petrificar', mana: 60, color: 0x9ea7b3, damage: 14, immobilize: 6.0 },
  2: { id: 2, name: 'Descarga Espectral', mana: 50, color: 0x58a6ff, damage: 64, immobilize: 0 },
  3: { id: 3, name: 'Cataclismo', mana: 180, color: 0xff6b35, damage: 157, immobilize: 0 },
  4: { id: 4, name: 'Disipar', mana: 100, color: 0x3fb950, damage: 0, cleanse: true }
};

// --- Puntos ---
export const SCORE = {
  killBase: 50,
  streakBonus: 15,
  streakBonusCap: 10,
  baseShare: 0.10,
  rankShare: [0.12, 0.06, 0.03],
  victimStreakShare: 0.02,
  victimStreakShareCap: 0.10,
  comebackShare: 0.08,
  killerMomentumShare: 0.015,
  killerMomentumCap: 0.06,
  maxShare: 0.40,
  antiFarmWindow: 20,
  antiFarmMult: 0.4,
  orbSmall: 10,
  orbBig: 50,
  leaderOrbHealSmall: 0.05,
  leaderOrbHealBig: 0.15
};

// --- Mapa ---
export const MAP_SIZE = 90;
export const HALF_MAP = MAP_SIZE / 2;
export const WALL_THICKNESS = 1.2;
export const ORB_COUNT = 48;

export const OBSTACLES = [
  { x: -12, y: 10, w: 4, h: 4, color: 0x3a414c },
  { x: 14, y: 12, w: 5, h: 3, color: 0x3a414c },
  { x: -15, y: -12, w: 3, h: 6, color: 0x3a414c },
  { x: 12, y: -14, w: 4, h: 4, color: 0x3a414c },
  { x: -28, y: 4, w: 4, h: 8, color: 0x353c47 },
  { x: 28, y: -5, w: 4, h: 8, color: 0x353c47 },
  { x: 0, y: 28, w: 10, h: 3, color: 0x353c47 },
  { x: 0, y: -28, w: 10, h: 3, color: 0x353c47 },
  { x: -32, y: -30, w: 5, h: 5, color: 0x3a414c },
  { x: 32, y: 30, w: 5, h: 5, color: 0x3a414c },
  { x: -30, y: 30, w: 4, h: 4, color: 0x3a414c },
  { x: 30, y: -30, w: 4, h: 4, color: 0x3a414c }
];

// Puntos donde pueden aparecer los jugadores (lejos de los obstáculos)
export const SPAWN_POINTS = [
  { x: 0, y: 0 }, { x: 20, y: 0 }, { x: -20, y: 0 }, { x: 0, y: 18 }, { x: 0, y: -18 },
  { x: 22, y: 20 }, { x: -22, y: 20 }, { x: 22, y: -20 }, { x: -22, y: -20 },
  { x: 36, y: 0 }, { x: -36, y: 0 }, { x: 8, y: 36 }, { x: -8, y: -36 }
];

// --- Modo 2 contra 2 ---
// Para esconder el modo (sin borrar nada) poné false y publicá: desaparece el botón y el servidor no abre esas salas.
export const MODE_2V2_ENABLED = true;
export const DUEL_ROOMS = 4;
export const TEAM_SIZE = 2;
export const ROUNDS_TO_WIN = 5; // gana la partida el primer equipo que junta estas rondas
export const ROUND_COUNTDOWN = 3; // cuenta 3, 2, 1 antes de cada ronda
export const TEAM_COLORS = [0, 1]; // color de personaje de cada equipo (Azul y Carmesí)

// Mapas: el de siempre y la arena chica del 2 contra 2 (simétrica: cada equipo sale de un costado)
export const MAPS = {
  ffa: { size: MAP_SIZE, half: HALF_MAP, obstacles: OBSTACLES },
  duel: {
    size: 32,
    half: 16,
    obstacles: [
      { x: 0, y: 0, w: 2, h: 5, color: 0x353c47 },
      { x: -7, y: 7, w: 3, h: 3, color: 0x3a414c },
      { x: 7, y: 7, w: 3, h: 3, color: 0x3a414c },
      { x: -7, y: -7, w: 3, h: 3, color: 0x3a414c },
      { x: 7, y: -7, w: 3, h: 3, color: 0x3a414c }
    ],
    teamSpawns: [
      [{ x: -13, y: 2.5 }, { x: -13, y: -2.5 }],
      [{ x: 13, y: 2.5 }, { x: 13, y: -2.5 }]
    ]
  }
};

// Colores de personaje (índice que viaja por la red)
export const PLAYER_COLORS = [
  { name: 'Azul', main: '#27407a', dark: '#141f3d', trim: '#5ab0ff' },
  { name: 'Carmesí', main: '#8a2a2e', dark: '#4a1417', trim: '#ff7b72' },
  { name: 'Esmeralda', main: '#226b40', dark: '#10351f', trim: '#4cd36a' },
  { name: 'Amatista', main: '#5a3a8c', dark: '#2b1a4a', trim: '#d2a8ff' },
  { name: 'Ámbar', main: '#8f5420', dark: '#4a280c', trim: '#ffa657' },
  { name: 'Glaciar', main: '#1f6577', dark: '#0f343d', trim: '#6ad7e5' },
  { name: 'Rosa', main: '#8a2f5e', dark: '#4a1630', trim: '#ff9bce' },
  { name: 'Dorado', main: '#86671c', dark: '#45350c', trim: '#f2cc60' },
  { name: 'Obsidiana', main: '#434b57', dark: '#20242b', trim: '#c9d1d9' },
  { name: 'Marfil', main: '#b8b2a0', dark: '#6b6552', trim: '#f5e9c8' }
];

// --- Utilidades ---
export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Choque contra el borde del mapa y los obstáculos. `pos` es cualquier objeto con x e y.
export function resolveEnvironmentCollisions(pos, radius, map = MAPS.ffa) {
  const limit = map.half - radius;
  pos.x = clamp(pos.x, -limit, limit);
  pos.y = clamp(pos.y, -limit, limit);

  for (const obs of map.obstacles) {
    const halfW = obs.w / 2;
    const halfH = obs.h / 2;
    const closestX = clamp(pos.x, obs.x - halfW, obs.x + halfW);
    const closestY = clamp(pos.y, obs.y - halfH, obs.y + halfH);
    const dx = pos.x - closestX;
    const dy = pos.y - closestY;
    const distSq = dx * dx + dy * dy;
    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const overlap = radius - dist;
        pos.x += (dx / dist) * overlap;
        pos.y += (dy / dist) * overlap;
      } else {
        pos.y += radius;
      }
    }
  }
}

// Separa a dos personajes que se pisan. El que está inmovilizado (imm > 0) no cede nada.
// La separación es gradual (SEPARATION_STRENGTH por paso) para que un choque no se vea como un salto.
export const SEPARATION_STRENGTH = 0.5;
export function separatePair(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const minDist = CHARACTER_RADIUS * 2;
  const distSq = dx * dx + dy * dy;
  if (distSq >= minDist * minDist) return;
  const dist = Math.sqrt(distSq);
  const nx = dist > 0.0001 ? dx / dist : 1;
  const ny = dist > 0.0001 ? dy / dist : 0;
  const overlap = (minDist - dist) * SEPARATION_STRENGTH;
  const wa = a.imm > 0 ? 0 : 1;
  const wb = b.imm > 0 ? 0 : 1;
  const total = wa + wb;
  if (total === 0) return;
  a.x += nx * overlap * (wa / total);
  a.y += ny * overlap * (wa / total);
  b.x -= nx * overlap * (wb / total);
  b.y -= ny * overlap * (wb / total);
}

// Un paso de movimiento de 50 ms (lo usan igual el servidor y la predicción del cliente).
// `s` es el estado: x, y, dashT, dashCd, lastDx, lastDy, imm, dead.
// `inp` es la entrada: mx, my (dirección), bl (pedido de escudo, un pulso), dash (pedido de dash).
export function stepPlayerMovement(s, inp, dt, map = MAPS.ffa) {
  if (s.dead) {
    s.dashT = 0;
    s.shieldT = 0;
    return { moving: false, blocking: false };
  }
  const len = Math.hypot(inp.mx, inp.my);
  let nx = 0;
  let ny = 0;
  if (len > 0) {
    nx = inp.mx / len;
    ny = inp.my / len;
    s.lastDx = nx;
    s.lastDy = ny;
  }
  const frozen = s.imm > 0;
  const moving = len > 0 && !frozen;
  if (frozen) { s.dashT = 0; s.shieldT = 0; }
  if (inp.bl && !frozen && s.shieldCd <= 0 && s.shieldT <= 0) {
    s.shieldT = SHIELD_TIME;
    s.shieldCd = SHIELD_COOLDOWN;
  }
  const blocking = s.shieldT > 0 && !frozen;
  if (blocking) s.shieldT -= dt;

  if (inp.dash && !frozen && s.dashCd <= 0 && s.dashT <= 0) {
    s.dashT = DASH_TIME;
    s.dashCd = DASH_COOLDOWN_TOTAL;
  }

  const speed = blocking ? BASE_SPEED * 0.55 : BASE_SPEED;
  let vx = moving ? nx * speed : 0;
  let vy = moving ? ny * speed : 0;
  let dashing = false;
  if (s.dashT > 0 && !frozen) {
    s.dashT -= dt;
    vx = s.lastDx * DASH_SPEED;
    vy = s.lastDy * DASH_SPEED;
    dashing = true;
  }

  s.x += vx * dt;
  s.y += vy * dt;
  resolveEnvironmentCollisions(s, CHARACTER_RADIUS, map);
  return { moving: moving || dashing, blocking };
}

// Dirección del sprite según un vector: 0 frente, 1 espalda, 2 izquierda, 3 derecha
export function dirFromVector(dx, dy, fallback) {
  if (Math.hypot(dx, dy) < 0.001) return fallback;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 3 : 2;
  return dy > 0 ? 1 : 0;
}

// ---------- Zona donde pega un hechizo: la silueta del personaje ----------
// Sacada del dibujo del personaje (con escudo y espada, parado y caminando, y un margen muy chico).
// Grilla de 64x64 sobre el dibujo (1,45 de lado, centrado 0,34 arriba de la posición). Cada fila: tramos "desde-hasta".
// Orden de las direcciones: frente, espalda, izquierda, derecha. Si cambia el dibujo del personaje, hay que sacarla de nuevo.
const HIT_SPRITE_SIZE = 1.45;
const HIT_SPRITE_Y = 0.34;
const HIT_SHAPES = [
  ',,,30-33,29-34,28-35,27-36,26-37,25-38,25-38,24-39,24-39,24-39 46-47,24-39 45-48,24-39 45-48,24-39 44-48,24-39 43-48,21-48,20-48,19-48,19-48,19-48,19-47,19-47,19-47,19-47,19-46,17-46,16-46,15-45,14-45,14-45,14-46,13-46,13-46,13-46,13-46,13-45,14-43,14-43,14-44,15-44,16-44,17-44,19-44,19-44,19-44,19-45,18-45,18-45,18-45,19-44,21-42,24-39,24-39,24-39,24-39,24-39,24-39,24-39,25-38,27-30,,',
  ',,,30-33,29-34,28-35,27-36,26-37,25-38,25-38,24-39,24-39,24-39,24-39,24-39,24-39,24-39,21-42,20-43,19-44,19-44,19-44,19-44,19-44,19-44,19-44,18-44,17-44,16-44,15-45,14-46,14-46,13-46,13-46,13-46,13-45,13-45,13-45,14-46,14-46,15-46,15-45,16-45,18-42,21-42,21-42,21-42,21-42,21-42,21-42,21-42,21-42,22-41,24-39,24-39,24-39,24-39,24-39,24-39,24-39,25-38,27-30,,',
  ',,,,31-38,30-39,29-40,28-40,27-40,27-40,26-40,25-40,25-40,25-40,18-19 24-40,17-20 24-40,17-21 24-40,17-22 24-39,18-23 26-39,18-23 26-38,18-24 26-39,18-24 26-40,18-40,19-41,19-41,20-41,20-41,21-41,21-41,22-41,22-41,23-41,23-41,22-41,22-42,22-42,22-42,23-43,26-43,26-43,26-43,26-44,26-44,26-44,26-44,26-45,26-45,26-45,26-46,26-46,25-46,24-44,24-40,24-37,24-37,24-37,24-37,24-37,24-37,25-36,30-33,,,',
  ',,,,25-32,24-33,23-34,23-35,23-36,23-36,23-37,23-38,23-38,23-38,23-39 44-45,23-39 43-46,23-39 42-46,24-39 41-46,24-37 40-45,25-37 40-45,24-37 39-45,23-37 39-45,23-45,22-44,22-44,22-43,22-43,22-42,22-42,22-41,22-41,22-40,22-40,22-41,21-41,21-41,21-41,20-40,20-37,20-37,20-37,19-37,19-37,19-37,19-37,18-37,18-37,18-37,17-37,17-37,17-37,19-39,23-39,26-39,26-39,26-39,26-39,26-39,26-39,27-38,30-33,,,'
].map((shape) => shape.split(',').map((row) => (row ? row.split(' ').map((span) => span.split('-').map(Number)) : [])));

// ¿El punto (dx, dy), relativo a la posición del personaje, cae sobre su silueta?
export function hitsCharacter(dir, dx, dy) {
  const col = Math.floor((dx / HIT_SPRITE_SIZE + 0.5) * 64);
  const row = Math.floor((0.5 - (dy - HIT_SPRITE_Y) / HIT_SPRITE_SIZE) * 64);
  const spans = (HIT_SHAPES[dir] || HIT_SHAPES[0])[row];
  return !!spans && spans.some(([a, b]) => col >= a && col <= b);
}
