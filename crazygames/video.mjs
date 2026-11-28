// Graba los 2 videos de Crazy Games jugando solo contra los bots.
// Antes: npx wrangler dev --port 8799     Después: node crazygames/video.mjs   (necesita Chrome y ffmpeg)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const URL_JUEGO = 'http://localhost:8799/?cg=1';
const SEGUNDOS = 18.5, PORTADA = 0.6, TOMA = +(process.env.TOMA || 90); // graba TOMA segundos y se queda con los mejores SEGUNDOS
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe']
  .find((p) => fs.existsSync(p));
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Lo que corre adentro del juego: juega solo, con un cursor dibujado ----------
function piloto() {
  const A = window.__arcane;
  const lienzo = [...document.querySelectorAll('canvas')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0]; // el del juego
  const cur = document.createElement('img');
  cur.style.cssText = 'position:fixed;z-index:99999;width:32px;height:32px;pointer-events:none;left:0;top:0';
  document.body.appendChild(cur);
  let mx = innerWidth * 0.6, my = innerHeight * 0.4, objX = mx, objY = my;
  const apretadas = new Set();
  const avisos = (window.__avisos = {});
  window.__bajas = 0;
  let ultimo = '';
  const t = document.getElementById('toast');
  new MutationObserver(() => { if (t.textContent !== ultimo && t.textContent.startsWith('You eliminated')) window.__bajas++; ultimo = t.textContent; const k = t.textContent.replace(/[0-9.]+/g, '#'); if (k) avisos[k] = (avisos[k] || 0) + 1; }).observe(t, { childList: true, characterData: true, subtree: true });
  const tecla = (code, abajo) => window.dispatchEvent(new KeyboardEvent(abajo ? 'keydown' : 'keyup', { code, key: code, bubbles: true }));
  const toque = (code) => { tecla(code, true); setTimeout(() => tecla(code, false), 70); };
  const mover = (codes) => {
    for (const c of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) {
      if (codes.includes(c) !== apretadas.has(c)) { tecla(c, codes.includes(c)); codes.includes(c) ? apretadas.add(c) : apretadas.delete(c); }
    }
  };
  const raton = (el, tipo, button = 0) => el.dispatchEvent(new MouseEvent(tipo, { clientX: mx, clientY: my, button, bubbles: true }));
  // La cámara real del juego (se la "pide prestada" a Three.js cuando convierte el mouse a coordenadas)
  let camara = null;
  const original = window.THREE.Raycaster.prototype.setFromCamera;
  window.THREE.Raycaster.prototype.setFromCamera = function (p, c) { camara = c; return original.call(this, p, c); };
  raton(window, 'mousemove'); raton(lienzo, 'mousemove');
  const pantalla = (e) => {
    const cx = camara ? camara.position.x : A.pred.x, cy = camara ? camara.position.y : A.pred.y;
    const k = innerWidth / (camara ? camara.right - camara.left : 16 * Math.max(1, innerWidth / innerHeight));
    return [innerWidth / 2 + (e.x - cx) * k, innerHeight / 2 - (e.y + 0.32 - cy) * k];
  };

  let apuntando = 0, hechizo = 0, esperaHechizo = 0, turno = 0, antes = [0, 0], trabado = 0, desvio = 0, signo = 1, pocion = 0, dash = 2, espada = 0;
  const orden = [1, 3, 2, 2];
  let presa = null;
  setInterval(() => {
    const dt = 0.05;
    esperaHechizo -= dt; pocion -= dt; dash -= dt; desvio -= dt; espada -= dt;
    const rivales = [...A.ents.values()].filter((e) => e.id !== A.net.myId && !e.dead && e.seen !== false)
      .map((e) => ({ e, d: Math.hypot(e.x - A.pred.x, e.y - A.pred.y) })).sort((a, b) => a.d + a.e.hp / 60 - b.d - b.e.hp / 60); // prefiere cerca y con poca vida
    let r = rivales.find((q) => q.e.id === presa && q.d < 11) || rivales[0];
    presa = r?.e.id ?? null;
    if (pocion <= 0 && (A.hp < 250 || A.mp < 270)) {
      // alterna: maná salvo que la vida esté más baja
      toque(A.hp < 130 || (A.hp < 250 && A.hp < A.mp) ? 'KeyQ' : A.mp < 270 ? 'KeyE' : 'KeyQ'); pocion = 0.45;
    }
    if (A.pred.imm > 0 && A.mp >= 100) { // petrificado: Disipar sobre sí mismo
      mover([]);
      if (hechizo !== 4) { toque('Digit4'); hechizo = 4; apuntando = 0; }
      [objX, objY] = pantalla({ x: A.pred.x, y: A.pred.y });
      apuntando += dt;
      if (apuntando > 0.45) { mx = objX; my = objY; raton(lienzo, 'mousedown'); raton(window, 'mouseup'); apuntando = -0.6; }
      return;
    }
    if (hechizo === 4) hechizo = 0;
    if (r) {
      // Caminar: acercarse, rodear si está cerca y despegarse de las paredes
      let dx = r.e.x - A.pred.x, dy = r.e.y - A.pred.y;
      if (r.d < 1.2) [dx, dy] = [-dy * signo + dx * 0.4, dx * signo + dy * 0.4];
      const avance = Math.hypot(A.pred.x - antes[0], A.pred.y - antes[1]);
      antes = [A.pred.x, A.pred.y];
      trabado = avance < 0.08 && apretadas.size ? trabado + 1 : 0;
      if (trabado > 4) { desvio = 0.7; signo = -signo; trabado = 0; }
      if (desvio > 0) [dx, dy] = [-dy * signo, dx * signo];
      const n = Math.hypot(dx, dy) || 1, c = [];
      if (dx / n > 0.38) c.push('KeyD'); if (dx / n < -0.38) c.push('KeyA');
      if (dy / n > 0.38) c.push('KeyW'); if (dy / n < -0.38) c.push('KeyS');
      mover(c);
      if (dash <= 0 && r.d > 5) { toque('Space'); dash = 4; }
      const [sx, sy] = pantalla(r.e);
      const visible = sx > 40 && sx < innerWidth - 40 && sy > 70 && sy < innerHeight - 120;
      if (r.d < 1.3 && !hechizo && espada <= 0 && A.pred.imm <= 0) { toque('KeyR'); espada = 2.4; }
      if (!hechizo && esperaHechizo <= 0 && visible && r.d < 9) {
        hechizo = orden[turno++ % orden.length];
        if (A.mp < { 1: 60, 2: 50, 3: 180 }[hechizo]) hechizo = A.mp >= 50 ? 2 : 0;
        if (hechizo) toque('Digit' + hechizo); apuntando = 0;
      }
      if (visible) { objX = sx; objY = sy; }
      if (hechizo) {
        apuntando += dt;
        if (visible && apuntando > 0.15 && Math.hypot(mx - sx, my - sy) < 45) {
          mx = sx; my = sy;
          raton(lienzo, 'mousedown'); raton(window, 'mouseup'); hechizo = 0; esperaHechizo = 1.32;
        } else if (apuntando > 1.4) { raton(lienzo, 'mousedown', 2); hechizo = 0; esperaHechizo = 0.3; }
      }
    } else mover([]);
  }, 50);
  const pintarCursor = () => {
    mx += (objX - mx) * 0.2; my += (objY - my) * 0.2;
    raton(window, 'mousemove');
    const m = /url\("(.*)"\)\s*(\d+)?\s*(\d+)?/.exec(getComputedStyle(document.body).cursor);
    if (m) { if (cur.dataset.u !== m[1]) { cur.src = m[1]; cur.dataset.u = m[1]; } cur.style.transform = `translate(${mx - (+m[2] || 16)}px, ${my - (+m[3] || 16)}px)`; }
    requestAnimationFrame(pintarCursor);
  };
  pintarCursor();
}

// ---------- Chrome manejado por su protocolo de depuración ----------
async function grabar(nombre, W, H, escala, portada) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'video-'));
  const puerto = 9333;
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${puerto}`, `--user-data-dir=${path.join(temp, 'perfil')}`,
    `--window-size=${W / escala},${H / escala}`, `--force-device-scale-factor=${escala}`, '--hide-scrollbars', '--mute-audio',
    '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' });
  let pagina;
  for (let i = 0; i < 50 && !pagina; i++) {
    await dormir(200);
    pagina = await fetch(`http://127.0.0.1:${puerto}/json`).then((r) => r.json()).then((l) => l.find((p) => p.type === 'page')).catch(() => null);
  }
  const ws = new WebSocket(pagina.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0;
  const espera = new Map(), cuadros = [];
  let grabando = false;
  const cdp = (method, params = {}) => new Promise((r) => { espera.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id) { espera.get(m.id)?.(m.result); espera.delete(m.id); }
    if (m.method === 'Page.screencastFrame') {
      cdp('Page.screencastFrameAck', { sessionId: m.params.sessionId });
      if (!grabando) return;
      const f = path.join(temp, `${String(cuadros.length).padStart(5, '0')}.jpg`);
      fs.writeFileSync(f, Buffer.from(m.params.data, 'base64'));
      cuadros.push({ f, t: m.params.metadata.timestamp });
    }
  });
  const js = (expression) => cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }).then((r) => r.result?.value);

  await cdp('Page.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: W / escala, height: H / escala, deviceScaleFactor: escala, mobile: false });
  await cdp('Page.navigate', { url: URL_JUEGO });
  await dormir(2000);
  await js(`localStorage.setItem('arena_lang','en'); localStorage.setItem('arena_tutorial_runs','9'); localStorage.setItem('arena_name','Mage')`);
  await cdp('Page.navigate', { url: URL_JUEGO });
  await dormir(4000);
  await js(`[...document.querySelectorAll('#start-screen button')].find((b) => /ARENA/i.test(b.textContent)).click()`);
  await dormir(2000);
  await js(`window.dispatchEvent(new WheelEvent('wheel', { deltaY: -1000 })); (${piloto})()`);
  await dormir(7000); // que llegue hasta la pelea antes de grabar
  await cdp('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  grabando = true;
  const marcas = [];
  for (const fin = Date.now() + TOMA * 1000; Date.now() < fin;) {
    await dormir(250);
    const [bajas, vida] = await js('[window.__bajas, window.__arcane.hp]');
    marcas.push({ t: Date.now() / 1000, bajas, vida });
  }
  grabando = false;
  if (process.env.VER) console.log(await js('[window.__bajas, window.__avisos]'));
  ws.close();
  chrome.kill();

  // Elige el tramo: con bajas, sin morir y con mucha pelea
  let mejor = { puntos: -Infinity, desde: cuadros[0].t };
  for (let desde = cuadros[0].t; desde + SEGUNDOS <= cuadros.at(-1).t; desde += 0.5) {
    const m = marcas.filter((q) => q.t >= desde && q.t <= desde + SEGUNDOS);
    if (!m.length) continue;
    const bajas = m.at(-1).bajas - m[0].bajas;
    const muerte = m.some((q) => q.vida <= 0);
    const pelea = m.filter((q, i) => i && q.vida !== m[i - 1].vida).length;
    // mejor si la eliminación cae en la segunda mitad (no apenas empieza)
    const cuando = m.find((q) => q.bajas > m[0].bajas);
    const puntos = (bajas ? 1000 - Math.abs(cuando.t - desde - SEGUNDOS * 0.65) * 10 : 0) - (muerte ? 2000 : 0) + pelea * 5
      - (m.slice(0, 10).every((q) => q.vida === m[0].vida) ? 600 : 0); // que no arranque solo caminando
    if (puntos > mejor.puntos) mejor = { puntos, desde, bajas, muerte };
  }
  const tramo = cuadros.filter((c) => c.t >= mejor.desde && c.t <= mejor.desde + SEGUNDOS);
  console.log(`tramo elegido: segundo ${(mejor.desde - cuadros[0].t).toFixed(1)}, bajas ${mejor.bajas}, muere: ${mejor.muerte}`);
  // Cada cuadro dura lo que tardó en llegar el siguiente
  const lista = tramo.map((c, i) => `file '${c.f.replace(/\\/g, '/')}'\nduration ${((tramo[i + 1]?.t ?? c.t + 0.033) - c.t).toFixed(4)}`).join('\n');
  fs.writeFileSync(path.join(temp, 'lista.txt'), lista);
  const salida = path.join(aqui, 'videos', `${nombre}.mp4`);
  fs.mkdirSync(path.dirname(salida), { recursive: true });
  const ajustar = `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=30,format=yuv420p,setsar=1`;
  execFileSync('ffmpeg', ['-y', '-loop', '1', '-t', String(PORTADA), '-i', portada, '-f', 'concat', '-safe', '0', '-i', path.join(temp, 'lista.txt'),
    '-filter_complex', `[0:v]${ajustar}[a];[1:v]${ajustar}[b];[a][b]concat=n=2:v=1[v]`, '-map', '[v]', '-an',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-movflags', '+faststart', salida], { stdio: 'ignore' });
  const tiempo = cuadros.at(-1).t - cuadros[0].t;
  console.log(`${nombre}.mp4  ${W}x${H}  ${cuadros.length} cuadros (${(cuadros.length / tiempo).toFixed(1)} por segundo)  ${(fs.statSync(salida).size / 1e6).toFixed(1)} MB`);
  try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 8, retryDelay: 500 }); } catch { /* Chrome puede tardar en soltar el perfil */ }
}

const portadas = path.join(aqui, 'portadas');
const cual = process.argv[2];
if (cual !== 'vertical') await grabar('horizontal-1920x1080', 1920, 1080, 1.5, path.join(portadas, 'horizontal-1920x1080.png'));
if (cual !== 'horizontal') await grabar('vertical-1080x1620', 1080, 1620, 2, path.join(portadas, 'vertical-800x1200.png'));
process.exit(0);
