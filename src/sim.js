// ============================================================================
// ARCANE SLASH ONLINE - simulación del juego (autoridad del servidor)
// No depende de Cloudflare: se puede probar directo con Node.
// ============================================================================
import {
  TICK_DT, MAX_HP, MAX_MP, LEADER_HP_BONUS, LEADER_MP_BONUS, SPELLS, SCORE, OBSTACLES, HALF_MAP, ORB_COUNT, SPAWN_POINTS, PLAYER_COLORS,
  SPELL_GLOBAL_INTERVAL, SPELL_MISS_INTERVAL, MELEE_INTERVAL, MELEE_DAMAGE, POTION_COOLDOWN_TOTAL, POTION_HP_AMOUNT,
  POTION_MP_AMOUNT, RESPAWN_TIME, BOT_POTION_INTERVAL, BOT_HP_POTION_REACT, BOT_HP_POTION_REACT_COMBO, BOT_COMBO_WINDOW, BOT_DEFEND_HP, BOT_RECOVER_HP, CHARACTER_RADIUS, BASE_SPEED,
  clamp, resolveEnvironmentCollisions, separatePair, stepPlayerMovement, dirFromVector,
  MAPS, TEAM_SIZE, TEAM_COLORS, ROUNDS_TO_WIN, ROUND_COUNTDOWN, hitsCharacter
} from '../public/shared.js';

export const MAX_PLAYERS = 24;
const BOT_TARGET_POPULATION = 8; // entre humanos y bots se intenta llegar a este número
const MIN_BOTS = 0; // con BOT_TARGET_POPULATION jugadores reales o más ya no queda ningún bot
const HISTORY_SECONDS = 0.5;
const MAX_REWIND = 0.3;

const BOT_NAMES = ['Vexor', 'Lyssara', 'Mordain', 'Kaelen', 'Thalric', 'Nyra', 'Orvyn', 'Sorrel',
  'Dravik', 'Selene', 'Ulric', 'Iona', 'Tarkin', 'Mirelle', 'Gorran', 'Zephyra'];

// 2 contra 2: pausa al terminar una ronda y al terminar la partida
const ROUND_PAUSE = 2;
const MATCH_PAUSE = 5;
const WAIT_DEAD = 99; // en 2 contra 2 el que muere no reaparece solo: espera la ronda siguiente

const SHIELD_PUSH_RANGE = 1.4; // a quién empuja el escudo al activarse
const SHIELD_PUSH_DIST = 0.6; // cuánto (poco)
const r2 = (v) => Math.round(v * 100) / 100;
const rnd = (a, b) => a + Math.random() * (b - a);

// Filtro de malas palabras para los nombres (lo pide Crazy Games). BAD_ANYWHERE se busca dentro del nombre;
// BAD_WORDS solo como palabra suelta, para no bloquear nombres como "Vergara" o "Disputa".
const BAD_ANYWHERE = ['mierda', 'pelotud', 'boludo', 'hijodeput', 'conchatu', 'chupapij', 'pedofil', 'violador',
  'hitler', 'fuck', 'shit', 'bitch', 'cunt', 'whore', 'nigger', 'nigga', 'faggot', 'pedophil', 'porn'];
const BAD_WORDS = new Set(['puto', 'puta', 'putos', 'putas', 'trolo', 'forro', 'culo', 'culiado', 'pija', 'verga', 'concha',
  'pene', 'pito', 'teta', 'tetas', 'sexo', 'hdp', 'lpm', 'ptm', 'mogolico', 'nazi', 'kkk', 'ass', 'asshole', 'cock', 'dick',
  'slut', 'cum', 'sex', 'rape', 'tits', 'retard']);
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };

function isBadName(name) {
  const base = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  // dos lecturas: números como letras ("m13rda") o como separadores ("puto99")
  return [base.replace(/[013457@$!]/g, (c) => LEET[c]), base].some((v) => {
    const words = v.replace(/([a-z])\1{2,}/g, '$1').split(/[^a-z]+/).filter(Boolean);
    const joined = words.join('');
    return BAD_WORDS.has(joined) || words.some((w) => BAD_WORDS.has(w)) || BAD_ANYWHERE.some((b) => joined.includes(b));
  });
}

export function sanitizeName(raw) {
  let s = typeof raw === 'string' ? raw : '';
  s = s.replace(/[\u0000-\u001f\u007f<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
  return s && !isBadName(s) ? s : 'Jugador';
}

export class Game {
  // mode: 'ffa' (arena principal) o '2v2' (dos equipos en una arena chica, sin bots, orbes ni líder)
  constructor({ mode = 'ffa' } = {}) {
    this.mode = mode;
    this.duel = mode === '2v2';
    this.map = this.duel ? MAPS.duel : MAPS.ffa;
    this.teamScore = [0, 0];
    this.time = 0;
    this.tick = 0;
    this.nextId = 1;
    // Rondas del 2 contra 2: 'wait' (sala de espera), 'count' (3, 2, 1), 'play', 'over' (fin de ronda), 'end' (fin de partida)
    this.phase = 'wait';
    this.phaseT = 0;
    this.winner = -1;
    this.entities = new Map();
    this.orbs = [];
    this.events = []; // eventos para todos, se envían con el próximo snapshot
    this.direct = new Map(); // id -> mensajes solo para ese jugador
    this.leaderId = 0;
    this.popTimer = 0;
    this.usedBotNames = new Set();
    for (let i = 0; !this.duel && i < ORB_COUNT; i++) {
      const orb = { x: 0, y: 0, big: i % 8 === 0, active: true, respawnAt: 0 };
      this.placeOrb(orb);
      this.orbs.push(orb);
    }
    this.ensureBots();
  }

  // ---------- Utilidades ----------
  collide(e) { resolveEnvironmentCollisions(e, CHARACTER_RADIUS, this.map); }

  sameTeam(a, b) { return this.duel && a.team === b.team; }

  teamCount(team) {
    let n = 0;
    for (const e of this.entities.values()) if (e.team === team) n++;
    return n;
  }

  // Quién está en la sala (para la lista de salas del 2 contra 2)
  roster() {
    return [...this.entities.values()].filter((e) => !e.isBot).map((e) => ({ name: e.name, team: e.team }));
  }

  // Pedido de entrada a la sala: devuelve { ent } o { reason } si no hay lugar
  join(m) {
    const ent = this.addPlayer(m.name, m.color, m.team);
    if (ent) return { ent };
    const teamTaken = this.duel && this.humans() < TEAM_SIZE * 2;
    return { reason: teamTaken ? 'teamfull' : 'full' };
  }

  ev(e) { this.events.push(e); }

  msg(id, m) {
    let list = this.direct.get(id);
    if (!list) { list = []; this.direct.set(id, list); }
    list.push(m);
  }

  humans() {
    let n = 0;
    for (const e of this.entities.values()) if (!e.isBot) n++;
    return n;
  }

  getRanking() {
    return [...this.entities.values()].sort((a, b) => b.score - a.score || a.deaths - b.deaths);
  }

  makeEntity(name, color, isBot) {
    return {
      id: this.nextId++, name, color, isBot,
      x: 0, y: 0, dir: 0, hp: MAX_HP, mp: MAX_MP, maxHp: MAX_HP, maxMp: MAX_MP,
      score: 0, kills: 0, deaths: 0, streak: 0, lastKills: {},
      imm: 0, dead: false, deadT: 0, blocking: false, moving: false,
      dashT: 0, dashCd: 0, shieldT: 0, shieldCd: 0, lastDx: 0, lastDy: -1,
      spellCd: 0, meleeCd: 0, potCd: 0, swingT: 0,
      input: { mx: 0, my: 0, bl: 0, ph: 0 }, ack: 0, budget: 4,
      hist: [],
      ai: isBot ? {
        spellCooldown: rnd(3.5, 5), meleeCooldown: rnd(3, 3.8), potionCooldown: 0, lastHitT: -99, reactAt: 0,
        blockTimer: 0, moveAngle: rnd(0, Math.PI * 2), aiChangeTimer: rnd(0.9, 2.3), cleanseDelay: 0
      } : null
    };
  }

  pickSpawn(team) {
    let best = null;
    let bestScore = -1;
    const points = this.duel ? this.map.teamSpawns[team] : SPAWN_POINTS;
    for (let i = 0; i < 8; i++) {
      const p = points[Math.floor(Math.random() * points.length)];
      let minD = 999;
      for (const e of this.entities.values()) {
        if (e.dead) continue;
        minD = Math.min(minD, Math.hypot(e.x - p.x, e.y - p.y));
      }
      if (minD > bestScore) { bestScore = minD; best = p; }
    }
    return best || { x: 0, y: 0 };
  }

  entInfo(e) {
    const info = { id: e.id, name: e.name, color: e.color, bot: e.isBot ? 1 : 0 };
    if (this.duel) info.team = e.team;
    return info;
  }

  // ---------- Jugadores ----------
  addPlayer(name, color, team) {
    if (this.humans() >= (this.duel ? TEAM_SIZE * 2 : MAX_PLAYERS)) return null;
    let c = Number.isInteger(color) && color >= 0 && color < PLAYER_COLORS.length ? color : 0;
    if (this.duel) {
      // Sin equipo pedido (por ejemplo una invitación) va al que tenga menos gente. El color lo da el equipo.
      if (team !== 0 && team !== 1) team = this.teamCount(0) <= this.teamCount(1) ? 0 : 1;
      if (this.teamCount(team) >= TEAM_SIZE) return null;
      c = TEAM_COLORS[team];
    }
    const e = this.makeEntity(sanitizeName(name), c, false);
    if (this.duel) e.team = team;
    const sp = this.pickSpawn(e.team);
    e.x = sp.x; e.y = sp.y;
    // Si la ronda ya arrancó, mira hasta la siguiente
    if (this.duel && (this.phase === 'play' || this.phase === 'over')) { e.dead = true; e.deadT = WAIT_DEAD; e.hp = 0; }
    this.entities.set(e.id, e);
    // Los bots que tenían ese mismo color pasan a otro para no confundirse
    for (const b of this.entities.values()) {
      if (b.isBot && b.color === c) {
        b.color = this.freeColor();
        this.ev(['en', this.entInfo(b)]);
      }
    }
    this.ev(['en', this.entInfo(e)]);
    this.ensureBots();
    return e;
  }

  removePlayer(id) {
    if (this.entities.delete(id)) {
      this.ev(['er', id]);
      this.direct.delete(id);
      if (this.duel && this.humans() === 0) { this.phase = 'wait'; this.winner = -1; this.teamScore = [0, 0]; } // sala vacía: de cero
      this.ensureBots();
    }
  }

  freeColor() {
    const used = new Set();
    for (const e of this.entities.values()) used.add(e.color);
    for (let i = 0; i < PLAYER_COLORS.length; i++) if (!used.has(i)) return i;
    return Math.floor(Math.random() * PLAYER_COLORS.length);
  }

  // ---------- Bots ----------
  addBot() {
    let name = BOT_NAMES.find((n) => !this.usedBotNames.has(n));
    if (!name) name = `Bot${this.nextId}`;
    this.usedBotNames.add(name);
    const e = this.makeEntity(name, this.freeColor(), true);
    const sp = this.pickSpawn();
    e.x = sp.x; e.y = sp.y;
    this.entities.set(e.id, e);
    this.ev(['en', this.entInfo(e)]);
    return e;
  }

  ensureBots() {
    if (this.duel) return;
    const humans = this.humans();
    const wanted = Math.max(MIN_BOTS, BOT_TARGET_POPULATION - humans);
    const bots = [...this.entities.values()].filter((e) => e.isBot);
    for (let i = bots.length; i < wanted; i++) this.addBot();
    if (bots.length > wanted) {
      bots.sort((a, b) => a.score - b.score);
      for (let i = 0; i < bots.length - wanted; i++) {
        this.usedBotNames.delete(bots[i].name);
        this.entities.delete(bots[i].id);
        this.ev(['er', bots[i].id]);
      }
    }
  }

  // ---------- Orbes ----------
  placeOrb(orb) {
    const lim = HALF_MAP - 3;
    let x = 0;
    let y = 3;
    for (let i = 0; i < 80; i++) {
      const tx = rnd(-lim, lim);
      const ty = rnd(-lim, lim);
      let ok = true;
      for (const o of OBSTACLES) {
        if (Math.abs(tx - o.x) < o.w / 2 + 1.2 && Math.abs(ty - o.y) < o.h / 2 + 1.2) { ok = false; break; }
      }
      if (ok) { x = tx; y = ty; break; }
    }
    orb.x = r2(x); orb.y = r2(y); orb.active = true;
  }

  nearestOrb(e, maxDist) {
    let best = null;
    let bestD = maxDist;
    for (const o of this.orbs) {
      if (!o.active) continue;
      const d = Math.hypot(o.x - e.x, o.y - e.y);
      if (d < bestD) { bestD = d; best = o; }
    }
    return best;
  }

  collectOrbs(e) {
    const r = CHARACTER_RADIUS + 0.45;
    for (let i = 0; i < this.orbs.length; i++) {
      const o = this.orbs[i];
      if (!o.active) continue;
      if (Math.abs(o.x - e.x) > r || Math.abs(o.y - e.y) > r) continue;
      if (Math.hypot(o.x - e.x, o.y - e.y) > r) continue;
      o.active = false;
      o.respawnAt = this.time + 8 + Math.random() * 6;
      const wasLeader = e.score > 0 && e.id === this.leaderId;
      e.score += o.big ? SCORE.orbBig : SCORE.orbSmall;
      this.ev(['oc', i, e.id]);
      if (wasLeader) {
        const amount = Math.round(e.maxHp * (o.big ? SCORE.leaderOrbHealBig : SCORE.leaderOrbHealSmall));
        this.heal(e, amount, true);
        this.ev(['po', r2(e.x), r2(e.y), 2]);
      }
    }
  }

  // ---------- Daño, muertes y puntos ----------
  damage(target, amount, attacker, fromMelee) {
    if (target.dead || (this.duel && this.phase !== 'play')) return;
    let dmg = amount;
    if (attacker && attacker.isBot && !target.isBot) dmg = Math.round(amount * (fromMelee ? 0.7 : 0.55));
    if (target.blocking && target.imm <= 0) {
      dmg = Math.max(1, Math.round(dmg * 0.75)); // el escudo reduce el daño un 25%
      this.ev(['bk', r2(target.x), r2(target.y)]);
      if (!target.isBot) {
        this.msg(target.id, { t: 'toast', k: 'blocked', a: { name: attacker ? attacker.name : '?', dmg } });
      }
    }
    this.ev(['dm', r2(target.x), r2(target.y), dmg, target.id, attacker ? attacker.id : 0]);
    target.hp = Math.max(0, target.hp - dmg);
    if (target.isBot && target.ai) {
      // Reacción humana: la poción de vida empieza 0,7 s después del primer golpe; si siguen pegándole en el mismo combo, 0,4 s
      const ai = target.ai;
      const inCombo = this.time - ai.lastHitT < BOT_COMBO_WINDOW;
      const wait = inCombo ? BOT_HP_POTION_REACT_COMBO : BOT_HP_POTION_REACT;
      if (ai.reactAt <= this.time) ai.reactAt = this.time + wait;
      else ai.reactAt = Math.min(ai.reactAt, this.time + wait);
      ai.lastHitT = this.time;
    }
    if (target.hp <= 0) this.kill(target, attacker);
  }

  heal(e, amount, show = false) {
    const got = Math.min(e.maxHp, e.hp + amount) - e.hp;
    e.hp += got;
    if (got > 0 && show) this.ev(['hl', r2(e.x), r2(e.y), Math.round(got), e.id]);
  }

  // Al activar el escudo, aparta un poco a los que están pegados (sin daño ni aturdimiento)
  shieldPush(e) {
    let any = false;
    for (const o of this.entities.values()) {
      if (o === e || o.dead || o.imm > 0 || this.sameTeam(e, o)) continue;
      const dx = o.x - e.x, dy = o.y - e.y;
      const d = Math.hypot(dx, dy);
      if (d > SHIELD_PUSH_RANGE) continue;
      const nx = d > 0.001 ? dx / d : 1, ny = d > 0.001 ? dy / d : 0;
      o.x += nx * SHIELD_PUSH_DIST;
      o.y += ny * SHIELD_PUSH_DIST;
      this.collide(o);
      any = true;
    }
    if (any) this.ev(['bk', r2(e.x), r2(e.y)]);
  }

  kill(victim, killer) {
    victim.dead = true;
    victim.deadT = this.duel ? WAIT_DEAD : RESPAWN_TIME;
    victim.imm = 0;
    victim.blocking = false;
    victim.dashT = 0;
    victim.shieldT = 0;
    victim.hp = 0;
    this.registerKill(killer, victim);
  }

  registerKill(killer, victim) {
    const victimStreak = victim.streak;
    const ranking = this.getRanking();
    const victimRank = ranking.indexOf(victim);
    victim.deaths += 1;
    victim.streak = 0;

    if (!killer || killer === victim) {
      if (!victim.isBot) this.msg(victim.id, { t: 'death', by: '', lost: 0, secs: RESPAWN_TIME });
      return;
    }

    // 2 contra 2: no hay puntos ni robo; el marcador cuenta rondas ganadas
    if (this.duel) {
      killer.kills += 1;
      killer.streak += 1;
      this.ev(['kl', killer.id, victim.id, 0, 0]);
      this.msg(killer.id, { t: 'toast', k: 'duelKill', a: { name: victim.name } });
      this.msg(victim.id, { t: 'death', by: killer.name, lost: 0, secs: RESPAWN_TIME });
      return;
    }

    let share = SCORE.baseShare;
    if (victimRank >= 0 && victimRank < SCORE.rankShare.length) share += SCORE.rankShare[victimRank];
    share += Math.min(SCORE.victimStreakShareCap, victimStreak * SCORE.victimStreakShare);
    if (killer.score < victim.score) {
      share += SCORE.comebackShare * Math.min(1, (victim.score - killer.score) / Math.max(1, victim.score));
    }
    share += Math.min(SCORE.killerMomentumCap, killer.streak * SCORE.killerMomentumShare);
    share = Math.min(share, SCORE.maxShare);

    let mult = 1;
    const last = killer.lastKills[victim.id];
    if (last !== undefined && this.time - last < SCORE.antiFarmWindow) mult = SCORE.antiFarmMult;
    killer.lastKills[victim.id] = this.time;

    const stolen = Math.floor(victim.score * share * mult);
    const bonus = Math.round((SCORE.killBase + Math.min(victimStreak, SCORE.streakBonusCap) * SCORE.streakBonus) * mult);
    const wasLeader = victimRank === 0 && victim.score > 0;
    victim.score -= stolen;
    killer.score += stolen + bonus;
    killer.kills += 1;
    killer.streak += 1;

    this.ev(['kl', killer.id, victim.id, stolen + bonus, wasLeader ? 1 : 0]);
    if (!killer.isBot) this.msg(killer.id, { t: 'toast', k: wasLeader ? 'killLeader' : 'kill', a: { name: victim.name, pts: stolen + bonus } });
    if (!victim.isBot) this.msg(victim.id, { t: 'death', by: killer.name, lost: stolen, secs: RESPAWN_TIME });
    this.updateLeader();
  }

  updateLeader() {
    if (this.duel) return; // en 2 contra 2 no hay líder
    let best = null;
    for (const e of this.entities.values()) {
      if (!best || e.score > best.score || (e.score === best.score && e.deaths < best.deaths)) best = e;
    }
    this.leaderId = best && best.score > 0 ? best.id : 0;
    for (const e of this.entities.values()) this.applyLeaderLimits(e, e.id === this.leaderId);
  }

  // El líder tiene más vida/maná máximos. Al subir se escalan los valores actuales
  // (mismo porcentaje); al bajar solo se recortan si pasan el nuevo máximo.
  applyLeaderLimits(e, isLeader) {
    const maxHp = MAX_HP + (isLeader ? LEADER_HP_BONUS : 0);
    const maxMp = MAX_MP + (isLeader ? LEADER_MP_BONUS : 0);
    if (e.maxHp === maxHp && e.maxMp === maxMp) return;
    if (!e.dead) {
      if (maxHp > e.maxHp) e.hp = Math.min(maxHp, e.hp * maxHp / e.maxHp);
      if (maxMp > e.maxMp) e.mp = Math.min(maxMp, e.mp * maxMp / e.maxMp);
    }
    e.maxHp = maxHp; e.maxMp = maxMp;
    e.hp = Math.min(e.hp, maxHp);
    e.mp = Math.min(e.mp, maxMp);
  }

  respawn(e, quiet = false) {
    e.dead = false;
    e.hp = e.maxHp;
    e.mp = e.maxMp;
    e.imm = 0;
    e.dir = 0;
    e.blocking = false;
    e.hist = [];
    const sp = this.pickSpawn(e.team);
    e.x = sp.x; e.y = sp.y;
    this.ev(['rs', r2(e.x), r2(e.y)]);
    if (!e.isBot && !quiet) this.msg(e.id, { t: 'toast', k: 'respawn' });
  }

  // ---------- Rondas del 2 contra 2 ----------
  hostId() { return this.entities.keys().next().value || 0; } // el que entró primero manda la partida

  handleStart(id) {
    if (!this.duel || this.phase !== 'wait' || id !== this.hostId()) return;
    if (!this.teamCount(0) || !this.teamCount(1)) return this.msg(id, { t: 'toast', k: 'needRival' });
    this.teamScore = [0, 0];
    this.startRound();
  }

  // Todos vuelven a su lado, enteros y sin esperas
  resetFighters() {
    for (const e of this.entities.values()) {
      e.dashT = 0; e.dashCd = 0; e.shieldT = 0; e.shieldCd = 0; e.spellCd = 0; e.meleeCd = 0; e.potCd = 0;
      this.respawn(e, true);
    }
  }

  startRound() {
    this.phase = 'count';
    this.phaseT = ROUND_COUNTDOWN;
    this.winner = -1;
    this.resetFighters();
  }

  toWait() {
    this.phase = 'wait';
    this.winner = -1;
    this.resetFighters();
  }

  updateDuel(dt) {
    if (this.phase === 'wait') return;
    // Un equipo se quedó sin jugadores: se corta la partida
    if (this.phase !== 'end' && (!this.teamCount(0) || !this.teamCount(1))) {
      this.teamScore = [0, 0];
      return this.toWait();
    }
    if (this.phase === 'play') {
      const alive = [false, false];
      for (const e of this.entities.values()) if (!e.dead) alive[e.team] = true;
      if (alive[0] && alive[1]) return;
      this.winner = alive[0] ? 0 : alive[1] ? 1 : -1; // si caen todos a la vez, la ronda no cuenta
      if (this.winner >= 0) this.teamScore[this.winner] += 1;
      const done = this.winner >= 0 && this.teamScore[this.winner] >= ROUNDS_TO_WIN;
      this.phase = done ? 'end' : 'over';
      this.phaseT = done ? MATCH_PAUSE : ROUND_PAUSE;
      return;
    }
    this.phaseT -= dt;
    if (this.phaseT > 1e-9) return;
    if (this.phase === 'over') this.startRound();
    else if (this.phase === 'count') this.phase = 'play';
    else this.toWait();
  }

  // ---------- Entrada del jugador ----------
  handleInput(id, m) {
    const e = this.entities.get(id);
    if (!e || e.isBot || !m) return;
    const seq = Number.isFinite(m.seq) ? m.seq | 0 : e.ack;
    if (e.budget < 1) { e.ack = seq; return; } // demasiadas entradas: se ignora
    e.budget -= 1;
    const frozen = this.duel && this.phase === 'count'; // durante la cuenta nadie se mueve
    const mx = frozen ? 0 : clamp(Number(m.mx) || 0, -1, 1);
    const my = frozen ? 0 : clamp(Number(m.my) || 0, -1, 1);
    const ph = m.ph === 1 || m.ph === 2 ? m.ph : 0;
    e.input = { mx, my, bl: m.bl ? 1 : 0, ph };
    const r = stepPlayerMovement(e, { mx, my, bl: e.input.bl, dash: !frozen && !!m.dash }, TICK_DT, this.map);
    const wasBlocking = e.blocking;
    e.moving = r.moving;
    e.blocking = r.blocking;
    if (!wasBlocking && e.blocking && e.imm <= 0 && !e.dead) this.shieldPush(e);
    if (r.moving && (mx !== 0 || my !== 0)) e.dir = dirFromVector(mx, my, e.dir);
    e.ack = seq;
  }

  // Posición de un personaje en un instante pasado (para compensar el retraso al apuntar)
  posAt(e, t) {
    const h = e.hist;
    if (!h.length || t >= h[h.length - 1].t) return { x: e.x, y: e.y, dir: e.dir };
    if (t <= h[0].t) return { x: h[0].x, y: h[0].y, dir: h[0].dir };
    for (let i = h.length - 1; i > 0; i--) {
      if (h[i - 1].t <= t) {
        const a = h[i - 1];
        const b = h[i];
        const k = (t - a.t) / Math.max(1e-6, b.t - a.t);
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, dir: b.dir };
      }
    }
    return { x: e.x, y: e.y, dir: e.dir };
  }

  // En 2 contra 2, los hechizos de daño solo apuntan a rivales y Disipar solo a compañeros
  findTargetAt(caster, wx, wy, t, friendly = false) {
    let hit = null;
    let closest = Infinity;
    for (const e of this.entities.values()) {
      if (e === caster || e.dead || (this.duel && this.sameTeam(caster, e) !== friendly)) continue;
      const p = this.posAt(e, t);
      const dx = wx - p.x;
      const dy = wy - p.y;
      if (hitsCharacter(p.dir, dx, dy)) {
        const d = Math.hypot(dx, dy - 0.32);
        if (d < closest) { closest = d; hit = e; }
      }
    }
    return hit;
  }

  applySpell(attacker, sp, target) {
    if (sp.immobilize > 0) {
      target.imm = sp.immobilize;
      target.dashT = 0;
      target.shieldT = 0;
      target.blocking = false;
      if (target.isBot) target.ai.cleanseDelay = 1 + Math.random() * 1.2;
      else this.msg(target.id, { t: 'pet', by: attacker.name });
    }
    if (sp.cleanse) target.imm = 0;
    if (sp.damage > 0) this.damage(target, sp.damage, attacker, false);
  }

  handleCast(id, m) {
    const e = this.entities.get(id);
    if (!e || e.isBot || e.dead || !m) return;
    const sp = SPELLS[m.id | 0];
    if (!sp) return;
    const wx = Number(m.x);
    const wy = Number(m.y);
    if (!Number.isFinite(wx) || !Number.isFinite(wy)) return;
    const toast = (k, a) => this.msg(id, { t: 'toast', k, a });

    if (this.duel && this.phase !== 'play') return toast('notYet');
    if (e.spellCd > 0) return toast('cdSpell', { s: e.spellCd.toFixed(1) });
    if (e.mp < sp.mana) return toast('noMana');

    // Tiempo al que el cliente vio el mundo (compensación de retraso)
    let t = Number.isFinite(m.rt) ? m.rt / 1000 : this.time;
    t = clamp(t, this.time - MAX_REWIND, this.time);

    const selfCast = !!m.self && sp.cleanse;
    const target = selfCast ? null : this.findTargetAt(e, wx, wy, t, !!sp.cleanse);

    if (sp.immobilize > 0 && target && target.imm > 0) return toast('targetPet', { name: target.name });

    e.swingT = 0.2;
    e.dir = dirFromVector(wx - e.x, wy - e.y, e.dir);

    // Si falla (no hay nadie bajo el cursor) NO se gasta mana; solo queda una espera corta (SPELL_MISS_INTERVAL)
    if (!selfCast && !target) {
      e.spellCd = SPELL_MISS_INTERVAL;
      this.ev(['ms', r2(wx), r2(wy), sp.id]);
      toast('missed');
      return;
    }

    e.spellCd = SPELL_GLOBAL_INTERVAL;
    e.mp -= sp.mana;
    e.potCd = Math.max(e.potCd, POTION_COOLDOWN_TOTAL);

    if (selfCast) {
      this.ev(['sp', e.id, sp.id, r2(e.x), r2(e.y), r2(e.x), r2(e.y)]);
      e.imm = 0;
      toast('dispelled');
      return;
    }
    this.ev(['sp', e.id, sp.id, r2(e.x), r2(e.y), r2(target.x), r2(target.y)]);
    this.applySpell(e, sp, target);
  }

  handleMelee(id) {
    const e = this.entities.get(id);
    if (!e || e.isBot || e.dead) return;
    if (this.duel && this.phase !== 'play') return this.msg(id, { t: 'toast', k: 'notYet' });
    if (e.meleeCd > 0) return this.msg(id, { t: 'toast', k: 'cdMelee', a: { s: e.meleeCd.toFixed(1) } });
    const range = CHARACTER_RADIUS * 2 + 0.65;
    let best = null;
    let bestD = Infinity;
    for (const o of this.entities.values()) {
      if (o === e || o.dead || this.sameTeam(e, o)) continue;
      const d = Math.hypot(o.x - e.x, o.y - e.y);
      if (d <= range && d < bestD) { bestD = d; best = o; }
    }
    if (!best) return this.msg(id, { t: 'toast', k: 'noTarget' });
    e.meleeCd = MELEE_INTERVAL;
    e.swingT = 0.24;
    e.dir = dirFromVector(best.x - e.x, best.y - e.y, e.dir);
    this.ev(['sl', r2(best.x), r2(best.y), e.id]);
    this.damage(best, MELEE_DAMAGE, e, true);
  }

  // ---------- Inteligencia de los bots ----------
  updateBot(b, dt) {
    const ai = b.ai;
    ai.spellCooldown = Math.max(0, ai.spellCooldown - dt);
    ai.meleeCooldown = Math.max(0, ai.meleeCooldown - dt);
    ai.potionCooldown = Math.max(0, ai.potionCooldown - dt);
    ai.blockTimer = Math.max(0, ai.blockTimer - dt);
    const botWasBlocking = b.blocking;
    b.blocking = ai.blockTimer > 0 && b.imm <= 0;
    if (!botWasBlocking && b.blocking) this.shieldPush(b);

    // Si está petrificado, usa Disipar sobre sí mismo (con un pequeño retraso de reacción)
    if (b.imm > 0) {
      ai.cleanseDelay -= dt;
      if (ai.cleanseDelay <= 0 && ai.spellCooldown <= 0 && b.mp >= SPELLS[4].mana) {
        b.mp -= SPELLS[4].mana;
        ai.spellCooldown = SPELL_GLOBAL_INTERVAL;
        b.imm = 0;
        this.ev(['sp', b.id, 4, r2(b.x), r2(b.y), r2(b.x), r2(b.y)]);
      }
    }

    // Pociones
    // Vida: como un jugador que mantiene apretada la tecla; en cuanto le pegan empieza a tomar (cada POTION_COOLDOWN_TOTAL)
    ai.hpPotCd = Math.max(0, (ai.hpPotCd || 0) - dt);
    if (b.hp < b.maxHp && this.time >= ai.reactAt && ai.hpPotCd <= 0) {
      ai.hpPotCd = POTION_COOLDOWN_TOTAL;
      this.heal(b, POTION_HP_AMOUNT);
      this.ev(['po', r2(b.x), r2(b.y), 0]);
    } else if (ai.potionCooldown <= 0) {
      if (b.mp < 180) {
        ai.potionCooldown = BOT_POTION_INTERVAL;
        b.mp = Math.min(b.maxMp, b.mp + POTION_MP_AMOUNT);
        this.ev(['po', r2(b.x), r2(b.y), 1]);
      }
    }

    // A la defensiva: lo están castigando. Primero se cura; vuelve a atacar recién cuando casi recuperó la vida
    const wasDefending = ai.defending;
    if (b.hp >= b.maxHp * BOT_RECOVER_HP) ai.defending = false;
    else if (b.hp < b.maxHp * BOT_DEFEND_HP || b.imm > 0) ai.defending = true;
    if (ai.defending !== wasDefending) ai.aiChangeTimer = 0; // cambia de rumbo enseguida

    // Rival más cercano (humanos hasta 18, bots hasta 24)
    let target = null;
    let nearestDist = Infinity;
    for (const o of this.entities.values()) {
      if (o === b || o.dead) continue;
      const d = Math.hypot(o.x - b.x, o.y - b.y);
      const range = o.isBot ? 24 : 18;
      if (d < range && d < nearestDist) { target = o; nearestDist = d; }
    }

    // Movimiento
    ai.aiChangeTimer -= dt;
    if (ai.aiChangeTimer <= 0) {
      ai.aiChangeTimer = 0.7 + Math.random() * 1.2;
      if (target && ai.defending) {
        // Se escapa en zigzag (más difícil de apuntar); cerca del borde vuelve hacia el centro
        ai.aiChangeTimer = 0.35 + Math.random() * 0.45;
        const nearEdge = Math.max(Math.abs(b.x), Math.abs(b.y)) > HALF_MAP - 6;
        const away = nearEdge ? Math.atan2(-b.y, -b.x) : Math.atan2(b.y - target.y, b.x - target.x);
        ai.moveAngle = away + (Math.random() - 0.5) * 1.8;
        if (nearestDist < 6.5 && Math.random() < 0.25) ai.blockTimer = 0.9;
      } else if (target) {
        const toTarget = Math.atan2(target.y - b.y, target.x - b.x);
        if (nearestDist > 4.5) {
          ai.moveAngle = toTarget + (Math.random() - 0.5) * 0.55;
        } else {
          ai.moveAngle = toTarget + (Math.random() < 0.5 ? 1 : -1) * (Math.PI * 0.48);
        }
        if (nearestDist < 6.5 && Math.random() < 0.25) ai.blockTimer = 0.9;
      } else {
        const orb = this.nearestOrb(b, 22);
        ai.moveAngle = orb ? Math.atan2(orb.y - b.y, orb.x - b.x) : Math.random() * Math.PI * 2;
      }
    }
    if (!target) {
      const orb = this.nearestOrb(b, 22);
      if (orb) ai.moveAngle = Math.atan2(orb.y - b.y, orb.x - b.x);
    }

    const canMove = b.imm <= 0 && !b.blocking;
    b.moving = canMove;
    if (canMove) {
      const vx = Math.cos(ai.moveAngle) * BASE_SPEED;
      const vy = Math.sin(ai.moveAngle) * BASE_SPEED;
      b.x += vx * dt;
      b.y += vy * dt;
      resolveEnvironmentCollisions(b, CHARACTER_RADIUS);
      b.dir = target ? dirFromVector(target.x - b.x, target.y - b.y, b.dir) : dirFromVector(vx, vy, b.dir);
    } else if (target && b.imm <= 0) {
      b.dir = dirFromVector(target.x - b.x, target.y - b.y, b.dir);
    }

    // Ataques (a la defensiva no ataca: así tampoco se le traba el Disipar con la espera de otro hechizo)
    if (target && b.imm <= 0 && !ai.defending) {
      if (nearestDist <= CHARACTER_RADIUS * 2 + 0.55 && ai.meleeCooldown <= 0) {
        ai.meleeCooldown = MELEE_INTERVAL + 0.25;
        b.swingT = 0.24;
        this.ev(['sl', r2(target.x), r2(target.y), b.id]);
        this.damage(target, MELEE_DAMAGE, b, true);
      }
      if (nearestDist < 12 && ai.spellCooldown <= 0) {
        let spellId = null;
        if (target.imm <= 0 && Math.random() < 0.38 && b.mp >= SPELLS[1].mana) spellId = 1;
        else if (b.mp >= SPELLS[3].mana && Math.random() < 0.45) spellId = 3;
        else if (b.mp >= SPELLS[2].mana) spellId = 2;
        if (spellId) {
          const sp = SPELLS[spellId];
          b.mp -= sp.mana;
          ai.spellCooldown = SPELL_GLOBAL_INTERVAL + 0.5;
          b.swingT = 0.2;
          const hitChance = target.isBot ? 0.72 : 0.62;
          if (Math.random() <= hitChance) {
            this.ev(['sp', b.id, sp.id, r2(b.x), r2(b.y), r2(target.x), r2(target.y)]);
            this.applySpell(b, sp, target);
          } else {
            this.ev(['ms', r2(target.x + (Math.random() - 0.5) * 2.2), r2(target.y + (Math.random() - 0.5) * 2.2), sp.id]);
          }
        }
      }
    }
  }

  // ---------- Un paso de la simulación ----------
  update(dt) {
    this.time += dt;
    this.tick += 1;

    const list = [...this.entities.values()];

    for (const e of list) {
      e.budget = Math.min(4, e.budget + dt / 0.045);
      if (e.imm > 0) e.imm = Math.max(0, e.imm - dt);
      if (e.swingT > 0) e.swingT = Math.max(0, e.swingT - dt);
      if (e.dead) {
        if (this.duel) continue;
        e.deadT -= dt;
        if (e.deadT <= 0) this.respawn(e);
        continue;
      }
      if (e.isBot) continue;
      e.spellCd = Math.max(0, e.spellCd - dt);
      e.meleeCd = Math.max(0, e.meleeCd - dt);
      e.potCd = Math.max(0, e.potCd - dt);
      e.dashCd = Math.max(0, e.dashCd - dt);
      e.shieldCd = Math.max(0, e.shieldCd - dt);
      if (e.imm > 0) e.blocking = false;
      // Pociones manteniendo apretado
      if (e.input.ph === 1 && e.hp < e.maxHp && e.potCd <= 0) {
        e.potCd = POTION_COOLDOWN_TOTAL;
        this.heal(e, POTION_HP_AMOUNT);
        this.ev(['po', r2(e.x), r2(e.y), 0]);
      } else if (e.input.ph === 2 && e.mp < e.maxMp && e.potCd <= 0) {
        e.potCd = POTION_COOLDOWN_TOTAL;
        e.mp = Math.min(e.maxMp, e.mp + POTION_MP_AMOUNT);
        this.ev(['po', r2(e.x), r2(e.y), 1]);
      }
    }

    for (const e of list) {
      if (e.isBot && !e.dead && this.entities.has(e.id)) this.updateBot(e, dt);
    }

    // Choques entre personajes
    const alive = list.filter((e) => !e.dead && this.entities.has(e.id));
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) separatePair(alive[i], alive[j]);
    }
    for (const e of alive) this.collide(e);

    // Orbes
    for (const e of alive) this.collectOrbs(e);
    for (let i = 0; i < this.orbs.length; i++) {
      const o = this.orbs[i];
      if (!o.active && this.time >= o.respawnAt) {
        this.placeOrb(o);
        this.ev(['op', i, o.x, o.y]);
      }
    }

    // Historial de posiciones (para compensar el retraso al apuntar)
    for (const e of list) {
      e.hist.push({ t: this.time, x: e.x, y: e.y, dir: e.dir });
      while (e.hist.length && e.hist[0].t < this.time - HISTORY_SECONDS) e.hist.shift();
    }

    if (this.duel) this.updateDuel(dt);
    this.updateLeader();
    this.popTimer += dt;
    if (this.popTimer >= 1) { this.popTimer = 0; this.ensureBots(); }
  }

  // ---------- Mensajes hacia los clientes ----------
  welcomeFor(id) {
    return {
      t: 'welcome',
      id,
      mode: this.mode,
      st: Math.round(this.time * 1000),
      ents: [...this.entities.values()].map((e) => this.entInfo(e)),
      orbs: this.orbs.map((o) => [o.x, o.y, o.big ? 1 : 0, o.active ? 1 : 0])
    };
  }

  snapshotFor(id) {
    const me = this.entities.get(id);
    const p = [];
    for (const e of this.entities.values()) {
      const flags = (e.blocking ? 1 : 0) | (e.imm > 0 ? 2 : 0) | (e.dead ? 4 : 0) | (e.swingT > 0 ? 8 : 0) | (e.moving ? 16 : 0) | (e.dashT > 0 ? 32 : 0);
      p.push([e.id, r2(e.x), r2(e.y), e.dir, Math.ceil(e.hp), e === me ? Math.floor(e.mp) : -1, flags]);
    }
    const snap = { t: 's', ld: this.leaderId, tk: this.tick, st: Math.round(this.time * 1000), p, ev: this.events };
    if (this.duel) {
      snap.ts = this.teamScore;
      snap.du = { ph: this.phase, s: Math.ceil(this.phaseT - 1e-6), h: this.hostId(), w: this.winner };
    }
    if (me) {
      snap.me = {
        ack: me.ack, hp: Math.ceil(me.hp), mp: Math.floor(me.mp),
        dcd: r2(me.dashCd), shcd: r2(me.shieldCd), sht: r2(me.shieldT), scd: r2(me.spellCd), mcd: r2(me.meleeCd), pcd: r2(me.potCd),
        imm: r2(me.imm), dead: me.dead ? r2(Math.max(0, me.deadT)) : 0,
        x: r2(me.x), y: r2(me.y), dt: r2(me.dashT), lx: r2(me.lastDx), ly: r2(me.lastDy),
        score: Math.round(me.score), kills: me.kills, streak: me.streak
      };
      const d = this.direct.get(id);
      if (d && d.length) snap.d = d;
    }
    return snap;
  }

  leaderboardMsg() {
    return { t: 'lb', rows: this.getRanking().map((e) => [e.id, Math.round(e.score), e.kills, e.streak, e.dead ? 1 : 0]) };
  }

  // Se llama después de enviar los snapshots de este paso
  flush() {
    this.events = [];
    this.direct.clear();
  }
}
