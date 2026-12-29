// Punto de entrada del Worker: reparte las conexiones WebSocket a la sala de juego.
// El juego (HTML/JS) lo sirve Cloudflare directamente desde la carpeta /public.
import { GameRoom } from './room.js';
import { MODE_2V2_ENABLED, DUEL_ROOMS } from '../public/shared.js';

export { GameRoom };

const MAX_ROOMS = 10; // el cliente tiene el mismo tope (MAX_ROOMS en index.html)
let statusCache = null;
let duelCache = null;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('Se esperaba una conexión WebSocket', { status: 426 });
      }
      // Varias salas: el cliente pide ?room=N y, si la sala está llena, prueba la siguiente.
      // La sala 1 conserva el nombre 'main' (la de siempre).
      const n = parseInt(url.searchParams.get('room') || '1', 10);
      // Salas de 2 contra 2: aparte de las principales
      if (url.searchParams.get('mode') === '2v2') {
        if (!MODE_2V2_ENABLED || !(n >= 1 && n <= DUEL_ROOMS)) return new Response('No encontrado', { status: 404 });
        return env.ROOM.get(env.ROOM.idFromName(`duo-${n}`)).fetch(request);
      }
      const room = Number.isInteger(n) && n >= 1 && n <= MAX_ROOMS ? n : 1;
      const id = env.ROOM.idFromName(room === 1 ? 'main' : `room-${room}`);
      return env.ROOM.get(id).fetch(request);
    }

    // Cuántos jugadores reales hay (lo usa el navegador para elegir servidor). Se suman las salas en orden
    // hasta encontrar una vacía y se guarda 10 s para no despertar las salas en cada visita.
    if (url.pathname === '/status') {
      const now = Date.now();
      if (!statusCache || now - statusCache.t > 10000) {
        let players = 0;
        for (let r = 1; r <= MAX_ROOMS; r++) {
          const id = env.ROOM.idFromName(r === 1 ? 'main' : `room-${r}`);
          const res = await env.ROOM.get(id).fetch(new Request(`${url.origin}/status`));
          const n = parseInt(await res.text(), 10) || 0;
          players += n;
          if (n === 0) break;
        }
        statusCache = { t: now, players };
      }
      return new Response(JSON.stringify({ players: statusCache.players }), {
        headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' }
      });
    }

    // Quién está en cada sala de 2 contra 2 (para la lista de salas)
    if (url.pathname === '/rooms2v2' && MODE_2V2_ENABLED) {
      const now = Date.now();
      if (!duelCache || now - duelCache.t > 2000) {
        const rooms = await Promise.all(Array.from({ length: DUEL_ROOMS }, async (_, i) => {
          const id = env.ROOM.idFromName(`duo-${i + 1}`);
          const res = await env.ROOM.get(id).fetch(new Request(`${url.origin}/roster?mode=2v2`));
          return res.json();
        }));
        duelCache = { t: now, rooms };
      }
      return new Response(JSON.stringify({ rooms: duelCache.rooms }), {
        headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' }
      });
    }

    if (url.pathname === '/health') return new Response('ok');
    return new Response('No encontrado', { status: 404 });
  }
};
