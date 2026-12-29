// Pruebas de las reglas del servidor (sin Cloudflare): node test/sim-test.mjs
import { Game, sanitizeName } from '../src/sim.js';
import { hitsCharacter, TICK_DT, MAX_HP, MAX_MP, SPELLS, MELEE_DAMAGE, POTION_HP_AMOUNT, POTION_COOLDOWN_TOTAL, BASE_SPEED, RESPAWN_TIME, LEADER_HP_BONUS, LEADER_MP_BONUS, SPELL_GLOBAL_INTERVAL } from '../public/shared.js';

let failed = 0;
let passed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ok   ${name}`); }
  else { failed++; console.log(`  FALLA ${name} ${extra}`); }
}

// Un mundo vacío de bots y orbes para probar reglas puntuales
function arena() {
  const g = new Game();
  for (const e of [...g.entities.values()]) if (e.isBot) g.entities.delete(e.id);
  g.ensureBots = () => {};
  g.orbs.forEach((o) => { o.active = false; o.respawnAt = 1e9; });
  g.events = [];
  return g;
}
const place = (e, x, y) => { e.x = x; e.y = y; e.hist = []; };
const run = (g, secs) => { for (let i = 0; i < Math.round(secs / TICK_DT); i++) g.update(TICK_DT); };
const inp = (g, id, o, n = 1) => { for (let i = 0; i < n; i++) g.handleInput(id, { seq: ++g.__seq, mx: 0, my: 0, bl: 0, ph: 0, ...o }); };

console.log('Nombres');
check('limpia caracteres peligrosos', sanitizeName('<b>Fede</b>&"') === 'bFede/b', sanitizeName('<b>Fede</b>&"'));
check('recorta a 14 y usa Jugador si está vacío', sanitizeName('x'.repeat(40)).length === 14 && sanitizeName('   ') === 'Jugador');
const malos = ['PuTo', 'puuuto', 'p.u.t.o', 'm13rda', 'puto99', 'xXfuckXx', 'Hijo de puta'];
check('cambia las malas palabras por Jugador', malos.every((n) => sanitizeName(n) === 'Jugador'), malos.filter((n) => sanitizeName(n) !== 'Jugador').join());
const buenos = ['Vergara', 'Disputa', 'Computo', 'Cassandra', 'Fede99', 'Analia', 'Penelope'];
check('no bloquea nombres normales', buenos.every((n) => sanitizeName(n) === n), buenos.filter((n) => sanitizeName(n) !== n).join());

console.log('Movimiento');
{
  const g = arena(); g.__seq = 0;
  const a = g.addPlayer('A', 0);
  place(a, 0, 0);
  for (let i = 0; i < 20; i++) { inp(g, a.id, { mx: 1 }); g.update(TICK_DT); }
  check('20 pasos a la derecha avanzan ~5.2 unidades', Math.abs(a.x - BASE_SPEED * TICK_DT * 20) < 0.05, `x=${a.x}`);
  check('el ack coincide con el último paso', a.ack === g.__seq);
  // exceso de entradas (trampa): no deben dejar avanzar más rápido
  const x0 = a.x;
  for (let i = 0; i < 100; i++) inp(g, a.id, { mx: 1 });
  check('mandar 100 entradas de golpe no multiplica la velocidad', a.x - x0 < BASE_SPEED * TICK_DT * 6, `delta=${a.x - x0}`);
  // dash
  place(a, 0, 0); a.dashCd = 0; run(g, 1); a.budget = 4;
  inp(g, a.id, { mx: 1, dash: 1 }, 1);
  check('el dash arranca y queda en cooldown', a.dashT > 0 && a.dashCd > 9);
}

console.log('Hechizos');
{
  const g = arena(); g.__seq = 0;
  const a = g.addPlayer('A', 0); const b = g.addPlayer('B', 1);
  place(a, 0, 0); place(b, 5, 0);
  g.update(TICK_DT);
  g.handleCast(a.id, { id: 2, x: 5, y: 0.3, rt: g.time * 1000 });
  check('Descarga Espectral hace 64 de daño', b.hp === MAX_HP - 64, `hp=${b.hp}`);
  check('gasta maná y empieza el intervalo', a.mp === MAX_MP - 50 && a.spellCd > SPELL_GLOBAL_INTERVAL - 0.1);
  const hp1 = b.hp;
  g.handleCast(a.id, { id: 2, x: 5, y: 0.3, rt: g.time * 1000 });
  check('no se puede lanzar otro durante el intervalo', b.hp === hp1);
  check('el hechizo también bloquea la poción un instante', a.potCd > 0.2);
  run(g, 1.5);
  // petrificar
  g.handleCast(a.id, { id: 1, x: 5, y: 0.3, rt: g.time * 1000 });
  check('Petrificar inmoviliza 6 s', b.imm > 5.5, `imm=${b.imm}`);
  run(g, 1.5);
  const mp = a.mp;
  g.handleCast(a.id, { id: 1, x: 5, y: 0.3, rt: g.time * 1000 });
  check('no se puede petrificar a un petrificado (sin gastar maná)', a.mp === mp);
  // disipar al otro
  run(g, 1.5);
  g.handleCast(a.id, { id: 4, x: 5, y: 0.3, rt: g.time * 1000 });
  check('Disipar le saca la petrificación', b.imm === 0);
  // fallar (se repone el maná: Descarga + Petrificar + Disipar ya gastaron casi todo)
  run(g, 1.5); a.mp = MAX_MP;
  const hp2 = b.hp;
  const mpAntes = a.mp;
  g.handleCast(a.id, { id: 2, x: 12, y: 3, rt: g.time * 1000 });
  check('un clic fuera del cuerpo falla y no daña', b.hp === hp2 && g.events.some((e) => e[0] === 'ms'));
  check('un fallo NO gasta maná', a.mp === mpAntes, 'mp=' + a.mp + ' antes=' + mpAntes);
  check('un fallo deja una espera corta (no el intervalo completo)', a.spellCd > 0.3 && a.spellCd < 0.5, 'spellCd=' + a.spellCd);
  {
    // Ametrallar: 10 fallos seguidos en el mismo instante
    run(g, 1.6);
    g.events = [];
    for (let i = 0; i < 10; i++) g.handleCast(a.id, { id: 2, x: 12 + i, y: 3, rt: g.time * 1000 });
    const fallos = g.events.filter((e) => e[0] === 'ms').length;
    check('no se puede ametrallar: 10 fallos juntos cuentan como 1', fallos === 1, 'fallos=' + fallos);
    run(g, 0.45);
    g.events = [];
    g.handleCast(a.id, { id: 2, x: 14, y: 3, rt: g.time * 1000 });
    check('pasada la espera corta se puede volver a intentar', g.events.some((e) => e[0] === 'ms'));
  }
  // sin maná
  a.mp = 10; run(g, 1.5);
  g.handleCast(a.id, { id: 3, x: 5, y: 0.3, rt: g.time * 1000 });
  check('sin maná no lanza', b.hp === hp2);
}

console.log('Compensación de retraso');
{
  const g = arena(); g.__seq = 0;
  const a = g.addPlayer('A', 0); const b = g.addPlayer('B', 1);
  place(a, 0, 0); place(b, 5, 0); a.mp = MAX_MP;
  // B se mueve hacia la derecha; A apunta a donde lo veía hace 100 ms
  const seenAt = [];
  for (let i = 0; i < 10; i++) { b.x += 0.26; g.update(TICK_DT); seenAt.push({ t: g.time, x: b.x }); }
  const old = seenAt[seenAt.length - 3]; // hace ~100 ms
  const hp0 = b.hp;
  g.handleCast(a.id, { id: 2, x: old.x, y: 0.3, rt: old.t * 1000 });
  check('acierta donde el jugador lo veía (hace ~100 ms)', b.hp < hp0, `old.x=${old.x} b.x=${b.x}`);
}

console.log('Pociones');
{
  const g = arena(); g.__seq = 0;
  const a = g.addPlayer('A', 0); place(a, 0, 0); a.hp = 100;
  for (let i = 0; i < 20; i++) { inp(g, a.id, { ph: 1 }); g.update(TICK_DT); }
  check('mantener la poción cura varias veces (~1 s -> 3-4 pociones)', a.hp >= 100 + 3 * POTION_HP_AMOUNT && a.hp <= 100 + 5 * POTION_HP_AMOUNT, `hp=${a.hp}`);
  a.hp = MAX_HP; a.mp = 100;
  for (let i = 0; i < 20; i++) { inp(g, a.id, { ph: 2 }); g.update(TICK_DT); }
  check('la poción de maná sube el maná y no pasa del máximo', a.mp > 100 && a.mp <= MAX_MP);
}

console.log('Hechizos mientras se mantiene la poción');
{
  const g = arena(); g.__seq = 0;
  const a = g.addPlayer('A', 0); const b = g.addPlayer('B', 1);
  place(a, 0, 0); place(b, 5, 0); a.hp = 100; a.mp = MAX_MP;
  for (let i = 0; i < 8; i++) { inp(g, a.id, { ph: 1 }); g.update(TICK_DT); }
  check('la poción se está tomando (intervalo activo)', a.potCd > 0 || a.hp > 100, `potCd=${a.potCd}`);
  a.potCd = POTION_COOLDOWN_TOTAL; // en pleno intervalo de poción
  g.handleCast(a.id, { id: 2, x: 5, y: 0.3, rt: g.time * 1000 });
  check('el hechizo sale aunque la poción esté en su intervalo', b.hp < MAX_HP, `hp=${b.hp}`);
  check('después del hechizo la poción espera un instante', a.potCd >= POTION_COOLDOWN_TOTAL - 0.001);
}

console.log('Espada, muertes y puntos');
{
  const g = arena(); g.__seq = 0;
  const a = g.addPlayer('A', 0); const b = g.addPlayer('B', 1); const c = g.addPlayer('C', 2);
  place(a, 0, 0); place(b, 1, 0); place(c, 30, 30);
  c.score = 0; b.score = 2000; b.streak = 5; a.score = 0;
  g.update(TICK_DT);
  g.handleMelee(a.id);
  check('la espada hace 115 de daño a un rival pegado', b.hp === b.maxHp - MELEE_DAMAGE, `hp=${b.hp}`);
  b.hp = 10; run(g, 1.6);
  g.handleMelee(a.id);
  check('al morir el rival queda muerto', b.dead === true);
  check('el que mata se lleva puntos (parte del líder + bono)', a.score > 500 && a.score < 1200, `score=${a.score}`);
  check('el líder pierde solo una parte, no todo', b.score > 1000 && b.score < 2000, `b=${b.score}`);
  check('se registra la baja y la racha', a.kills === 1 && a.streak === 1 && b.streak === 0);
  check('hay un evento de baja', g.events.some((e) => e[0] === 'kl' && e[1] === a.id && e[2] === b.id));
  run(g, RESPAWN_TIME + 0.2);
  check('el muerto reaparece con vida completa', b.dead === false && b.hp === b.maxHp);
}

console.log('Escudo');
{
  const g = arena(); g.__seq = 0;
  const a = g.addPlayer('A', 0); const b = g.addPlayer('B', 1);
  place(a, 0, 0); place(b, 5, 0);
  inp(g, b.id, { bl: 1 });
  place(a, 4.5, 0);
  g.handleMelee(a.id);
  check('bloquear con escudo reduce el daño un 25%', b.hp === MAX_HP - Math.round(MELEE_DAMAGE * 0.75), `hp=${b.hp}`);
  // Al activar el escudo se aparta un poco al de al lado, sin daño
  const g2 = arena(); g2.__seq = 0;
  const c = g2.addPlayer('C', 0); const d = g2.addPlayer('D', 1);
  place(c, 0, 0); place(d, 1, 0);
  inp(g2, d.id, { bl: 1 });
  check('el escudo aparta un poco al de al lado', d.x === 1 && c.x < -0.3 && c.x > -1.2, `c.x=${c.x}`);
  check('el empuje no hace daño', c.hp === MAX_HP && d.hp === MAX_HP);
  // Es un golpe: dura poco y después espera 8 s
  check('el escudo queda en espera de 8 s', d.shieldCd > 7.9 && d.shieldT > 0);
  for (let i = 0; i < 20; i++) { d.budget = 4; inp(g2, d.id, {}); g2.update(TICK_DT); }
  check('el escudo se apaga solo a los ~0,8 s', d.blocking === false);
  d.budget = 4; inp(g2, d.id, { bl: 1 });
  check('en espera no se puede volver a usar', d.blocking === false);
}

console.log('Inmovilizados no se empujan');
{
  const g = arena(); g.__seq = 0;
  const a = g.addPlayer('A', 0); const b = g.addPlayer('B', 1);
  place(a, 0, 0); place(b, 0.7, 0); b.imm = 5;
  const bx = b.x;
  for (let i = 0; i < 10; i++) { place(a, a.x, 0); g.update(TICK_DT); a.x += 0.1; }
  check('el petrificado no se mueve al chocarlo', Math.abs(b.x - bx) < 0.001, `dx=${b.x - bx}`);
}

console.log('Orbes y ventaja del líder');
{
  const g = arena(); g.__seq = 0;
  const a = g.addPlayer('A', 0); place(a, 0, 0);
  g.orbs[1].x = 0; g.orbs[1].y = 0; g.orbs[1].active = true; g.orbs[1].big = false;
  g.update(TICK_DT);
  check('juntar un orbe suma 10 puntos', a.score === 10, `score=${a.score}`);
  check('el orbe reaparece más tarde', g.orbs[1].active === false);
  g.updateLeader();
  a.hp = 100;
  g.orbs[2].x = 0; g.orbs[2].y = 0; g.orbs[2].active = true; g.orbs[2].big = true;
  g.update(TICK_DT);
  check('el líder se cura 15% (de su vida máxima) con un orbe dorado', a.hp === 100 + Math.round(a.maxHp * 0.15), `hp=${a.hp}`);
  const b = g.addPlayer('B', 1); place(b, 20, 0); b.hp = 100;
  g.orbs[3].x = 20; g.orbs[3].y = 0; g.orbs[3].active = true; g.orbs[3].big = true;
  g.update(TICK_DT);
  check('quien no es líder no se cura', b.hp === 100);
}

console.log('Los bots toman la poción de vida apenas les pegan');
{
  const g = arena(); g.__seq = 0;
  const p = g.addPlayer('P', 0); place(p, -40, -40);
  const bot = g.addBot(); bot.x = 40; bot.y = 40; bot.mp = 300;
  bot.ai.spellCooldown = 999; bot.ai.meleeCooldown = 999; bot.ai.blockTimer = 0;
  g.damage(bot, 100, p);
  const h1 = bot.hp;
  run(g, 0.6);
  check('el bot NO toma poción antes de 0,7 s del primer golpe', bot.hp === h1, 'hp=' + bot.hp);
  run(g, 0.3);
  check('a los ~0,7 s empieza a tomar la poción de vida', bot.hp > h1, 'hp=' + bot.hp);
  run(g, 1.5);
  check('y sigue tomando mientras le falte vida (como mantener la tecla)', bot.hp >= h1 + 90, 'hp=' + bot.hp);
  run(g, 0.5); // ya está lleno (pasaron menos de 4 s desde el golpe: sigue el combo)
  check('queda con la vida llena', bot.hp === bot.maxHp, 'hp=' + bot.hp);
  g.damage(bot, 100, p); const h2 = bot.hp;
  run(g, 0.3);
  check('si le vuelven a pegar en el mismo combo, todavía no toma a los 0,3 s', bot.hp === h2, 'hp=' + bot.hp);
  run(g, 0.2);
  check('pero toma a los ~0,4 s (más rápido que la primera vez)', bot.hp > h2, 'hp=' + bot.hp);
}

console.log('Bots a la defensiva');
{
  const g = arena(); g.__seq = 0;
  const p = g.addPlayer('P', 0); place(p, 0, 0);
  const bot = g.addBot(); place(bot, 1, 0); bot.mp = 300;
  const ready = () => { bot.ai.spellCooldown = 0; bot.ai.meleeCooldown = 0; bot.ai.blockTimer = 0; };
  ready(); bot.hp = 100; bot.ai.reactAt = 1e9; // sin pociones, para que siga con poca vida
  const hp0 = p.hp; const mp0 = bot.mp;
  g.update(TICK_DT);
  check('con poca vida no pega ni tira hechizos', p.hp === hp0 && bot.mp === mp0, 'hp=' + p.hp + ' mp=' + bot.mp);
  const d0 = Math.hypot(bot.x - p.x, bot.y - p.y);
  run(g, 1);
  check('y se aleja del rival', Math.hypot(bot.x - p.x, bot.y - p.y) > d0 + 1.5);
  place(bot, 1, 0); ready(); bot.hp = bot.maxHp * 0.8;
  g.update(TICK_DT);
  check('a media recuperación (80%) sigue sin atacar', p.hp === hp0 && bot.mp === mp0);
  place(bot, 1, 0); ready(); bot.hp = bot.maxHp * 0.95;
  g.update(TICK_DT);
  check('casi lleno vuelve a atacar', p.hp < hp0, 'hp=' + p.hp);
  place(bot, 1, 0); ready(); bot.hp = bot.maxHp * 0.8; bot.imm = 6; bot.ai.cleanseDelay = 0.1;
  run(g, 0.2);
  check('petrificado y golpeado: se disipa y queda a la defensiva', bot.imm === 0 && bot.ai.defending === true);
}

console.log('Bots y población');
{
  const g = new Game();
  check('arranca con 8 bots', [...g.entities.values()].filter((e) => e.isBot).length === 8);
  const p = g.addPlayer('Fede', 1);
  check('al entrar un humano sobra un bot', [...g.entities.values()].filter((e) => e.isBot).length === 7);
  check('ningún bot comparte el color del jugador', ![...g.entities.values()].some((e) => e.isBot && e.color === 1));
  let err = null;
  try { for (let i = 0; i < 20 * 120; i++) { g.update(TICK_DT); g.flush(); } } catch (e) { err = e; }
  check('2 minutos de partida sin errores', err === null, err && err.stack);
  const kills = [...g.entities.values()].reduce((s, e) => s + e.kills, 0);
  const orbPts = [...g.entities.values()].reduce((s, e) => s + e.score, 0);
  check('los bots juntan orbes y se matan entre sí', orbPts > 0, `puntos=${orbPts} bajas=${kills}`);
  const snap = g.snapshotFor(p.id);
  const size = JSON.stringify(snap).length;
  check('el snapshot es chico (< 1.5 KB)', size < 1500, `bytes=${size}`);
  check('el snapshot trae mi maná y oculta el de los demás', snap.p.every(([id, , , , , mp]) => (id === p.id ? mp >= 0 : mp === -1)));
  g.removePlayer(p.id);
  check('al salir el humano vuelven los bots', [...g.entities.values()].filter((e) => e.isBot).length === 8);
}

console.log('Los bots se van cuando hay 8 jugadores reales');
{
  const g = new Game();
  const bots = () => [...g.entities.values()].filter((e) => e.isBot).length;
  const ps = [];
  for (let i = 1; i <= 5; i++) ps.push(g.addPlayer('J' + i, i % 10));
  check('con 5 jugadores quedan 3 bots', bots() === 3, 'bots=' + bots());
  for (let i = 6; i <= 8; i++) ps.push(g.addPlayer('J' + i, i % 10));
  check('con 8 jugadores ya no queda ningún bot', bots() === 0, 'bots=' + bots());
  for (let i = 9; i <= 24; i++) ps.push(g.addPlayer('J' + i, i % 10));
  check('con 24 jugadores sigue sin haber bots', bots() === 0 && g.humans() === 24, 'bots=' + bots() + ' humanos=' + g.humans());
  check('el jugador 25 no entra (sala llena)', g.addPlayer('Extra', 0) === null);
  for (let i = 0; i < 17; i++) g.removePlayer(ps[i].id);
  check('al bajar a 7 jugadores vuelve 1 bot', g.humans() === 7 && bots() === 1, 'humanos=' + g.humans() + ' bots=' + bots());
}

console.log('Dash');
{
  const g = new Game();
  const p = g.addPlayer('Dasher', 0);
  const dashing = () => g.snapshotFor(p.id).p.find((r) => r[0] === p.id)[6] & 32;
  check('sin dash no hay estela', !dashing());
  g.handleInput(p.id, { seq: 1, mx: 1, my: 0, dash: true });
  check('durante el dash el estado lo avisa (para la estela)', !!dashing());
}

console.log('Zona de golpe: la silueta');
{
  const hit = (dx, dy) => [0, 1, 2, 3].every((dir) => hitsCharacter(dir, dx, dy));
  const miss = (dx, dy) => [0, 1, 2, 3].every((dir) => !hitsCharacter(dir, dx, dy));
  check('en el pecho pega, mire para donde mire', hit(0, 0.3));
  check('al costado del cuerpo ya no pega', miss(0.43, 0.9) && miss(-0.43, 0.9) && miss(0.43, -0.2));
  check('arriba de la capucha no pega', miss(0, 1.02));
  check('el escudo cuenta (de frente)', hitsCharacter(0, -0.33, 0.2));
}

console.log('2 contra 2');
{
  const g = new Game({ mode: '2v2' });
  check('arranca sin bots ni orbes', g.entities.size === 0 && g.orbs.length === 0);
  const a1 = g.addPlayer('A1', 5, 0), a2 = g.addPlayer('A2', 5, 0);
  check('el color lo da el equipo', a1.color === 0 && a2.color === 0);
  check('no entra un tercero al mismo equipo', g.join({ name: 'X', team: 0 }).reason === 'teamfull');
  const b1 = g.join({ name: 'B1', team: 1 }).ent, b2 = g.join({ name: 'B2' }).ent;
  check('sin elegir equipo va al que tiene lugar', b2.team === 1);
  check('con 4 la sala está llena', g.join({ name: 'X', team: 1 }).reason === 'full');
  check('cada equipo sale de su lado', a1.x < 0 && a2.x < 0 && b1.x > 0 && b2.x > 0);
  check('la lista de la sala muestra los 4', g.roster().length === 4 && g.roster().filter((p) => p.team === 1).length === 2);

  const cast = (e, id, t) => { e.spellCd = 0; e.mp = MAX_MP; g.handleCast(e.id, { id, x: t.x, y: t.y + 0.3, rt: g.time * 1000 }); };
  const du = () => g.snapshotFor(a1.id).du;
  check('arranca en la sala de espera', du().ph === 'wait' && du().h === a1.id);
  place(b1, 2, 10); cast(a1, 2, b1);
  check('en la sala de espera no se puede pegar', b1.hp === MAX_HP && a1.mp === MAX_MP);
  g.handleStart(b1.id);
  check('solo el primero que entró puede mandar la partida', g.phase === 'wait');
  g.handleStart(a1.id);
  check('arranca la cuenta 3, 2, 1', g.phase === 'count' && du().s === 3 && a1.x < 0 && b1.x > 0);
  const x0 = a1.x; g.__seq = 500; inp(g, a1.id, { mx: 1, dash: true });
  check('durante la cuenta nadie se mueve', a1.x === x0);
  run(g, 3.1);
  check('después de la cuenta se juega', g.phase === 'play');

  place(a1, -5, 10); place(a2, -4, 10); place(b1, 2, 10); place(b2, 8, -10);
  g.update(TICK_DT);
  cast(a1, 2, a2);
  check('un hechizo de daño no le pega al compañero', a2.hp === MAX_HP && a1.mp === MAX_MP);
  cast(a1, 2, b1);
  check('sí le pega al rival', b1.hp === MAX_HP - SPELLS[2].damage);
  a2.imm = 5; cast(a1, 4, a2);
  check('Disipar libera al compañero', a2.imm === 0);
  b1.imm = 5; cast(a1, 4, b1);
  check('Disipar no afecta al rival', b1.imm > 0);

  place(a1, 0, 10); place(a2, 0.8, 10); place(b1, -3, -10);
  a1.meleeCd = 0; g.handleMelee(a1.id);
  check('el espadazo no lastima al compañero', a2.hp === MAX_HP);

  b1.hp = 1; place(b1, 2, 10); g.update(TICK_DT); cast(a1, 2, b1);
  check('con un rival en pie la ronda sigue', g.phase === 'play' && g.teamScore[0] === 0);
  run(g, RESPAWN_TIME + 0.2);
  check('el que muere no reaparece solo', b1.dead && g.snapshotFor(b1.id).me.dead > 0);
  b2.hp = 1; place(b2, 2, 12); place(a1, -5, 12); g.update(TICK_DT); cast(a1, 2, b2); g.update(TICK_DT);
  check('al caer los dos, la ronda es del otro equipo', g.phase === 'over' && g.teamScore[0] === 1 && g.snapshotFor(a1.id).ts[0] === 1);
  check('no hay líder ni vida extra', g.leaderId === 0 && a1.maxHp === MAX_HP);
  run(g, 2.1);
  check('sigue la ronda siguiente con todos en pie', g.phase === 'count' && !b1.dead && !b2.dead && b1.x > 0 && b1.hp === MAX_HP);

  for (let i = 0; i < 4; i++) { run(g, 3.1); b1.dead = b2.dead = true; g.update(TICK_DT); if (i < 3) run(g, 2.1); }
  check('a las 5 rondas termina la partida', g.phase === 'end' && g.teamScore[0] === 5 && du().w === 0);
  run(g, 5.1);
  check('vuelve a la sala de espera', g.phase === 'wait' && !b1.dead);
  g.handleStart(a1.id);
  check('la partida nueva arranca 0 a 0', g.teamScore[0] === 0);
  run(g, 3.1);

  place(a1, 15.5, 0); g.__seq = 1000; for (let i = 0; i < 20; i++) { inp(g, a1.id, { mx: 1 }); g.update(TICK_DT); }
  check('la arena es chica (no se sale de 32x32)', a1.x <= 16 && a1.y <= 16);
  g.removePlayer(b1.id); g.removePlayer(b2.id); g.update(TICK_DT);
  check('si un equipo se va, se corta la partida', g.phase === 'wait');
  g.handleStart(a1.id);
  check('sin rival no se puede mandar', g.phase === 'wait');
  const c = g.addPlayer('C', 0, 1); g.handleStart(a1.id);
  check('se puede mandar con 2 contra 1', g.phase === 'count');
  run(g, 3.1);
  const late = g.addPlayer('Tarde', 0, 1);
  check('el que entra en mitad de la ronda espera la siguiente', late.dead);
  for (const e of [a1, a2, c, late]) g.removePlayer(e.id);
  check('al vaciarse la sala vuelve a cero', g.teamScore[0] === 0 && g.phase === 'wait');
}

console.log(`\n${passed} bien, ${failed} con fallas`);
process.exit(failed ? 1 : 0);
