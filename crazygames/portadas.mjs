// Genera las 3 portadas de Crazy Games con los mismos personajes del juego:  node crazygames/portadas.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const juego = fs.readFileSync(path.join(aqui, '..', 'public', 'index.html'), 'utf8').replace(/\r\n/g, '\n');

// Copia una función del juego: se corta en la primera llave de cierre con la que el código ya es válido
function sacar(nombre) {
  const desde = juego.indexOf(`function ${nombre}(`);
  for (let i = juego.indexOf('}', desde); desde >= 0 && i > 0; i = juego.indexOf('}', i + 1)) {
    const codigo = juego.slice(desde, i + 1);
    try { new Function(codigo); return codigo; } catch { /* todavía incompleta */ }
  }
  throw new Error(`No encontré la función ${nombre}`);
}

// Lo que corre adentro de la página
function pintar(W, H) {
  const c = document.querySelector('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const u = Math.min(W, H);
  const alto = H > W * 1.2, ancho = W > H * 1.2;
  let semilla = 7;
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647);
  const luz = (px, py, r, color, a = 1) => {
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.globalAlpha = a; x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2); x.globalAlpha = 1;
  };

  // Piso de la arena
  x.fillStyle = '#0d1119'; x.fillRect(0, 0, W, H);
  const lado = u * 0.11;
  for (let j = 0; j * lado < H; j++) for (let i = 0; i * lado < W; i++) {
    x.fillStyle = `rgba(120,140,170,${0.02 + azar() * 0.05})`;
    x.fillRect(i * lado + 2, j * lado + 2, lado - 4, lado - 4);
  }
  // Círculo mágico en el suelo
  const cy = H * (alto ? 0.66 : 0.64);
  luz(W / 2, cy, u * 0.8, 'rgba(210,150,60,0.55)', 0.7);
  x.save(); x.translate(W / 2, cy + u * 0.1); x.scale(1, 0.55);
  x.strokeStyle = 'rgba(223,177,86,0.55)'; x.lineWidth = u * 0.006;
  for (const r of [0.52, 0.47, 0.34]) { x.beginPath(); x.arc(0, 0, u * r, 0, 7); x.stroke(); }
  for (const giro of [0, Math.PI]) {
    x.beginPath();
    for (let k = 0; k < 3; k++) { const a = giro - Math.PI / 2 + k * 2.0944; x[k ? 'lineTo' : 'moveTo'](Math.cos(a) * u * 0.47, Math.sin(a) * u * 0.47); }
    x.closePath(); x.stroke();
  }
  x.restore();

  const guerrero = (px, py, tam, dir, main, dark, trim, extra = {}) => {
    const s = tam / 128;
    const o = document.createElement('canvas');
    o.width = o.height = Math.ceil(tam);
    const ox = o.getContext('2d');
    ox.scale(s, s);
    drawWarlockFrame(ox, { dir, tunicMain: main, tunicDark: dark, trimColor: trim, walkPhase: 0.7, swingProg: 0, blocking: false, petrified: false, ...extra });
    x.save(); x.shadowColor = trim; x.shadowBlur = tam * 0.05;
    x.drawImage(o, px - tam / 2, py - tam * 0.92);
    x.restore();
  };
  const rayo = (x0, y0, x1, y1, color) => {
    const pts = [[x0, y0]];
    for (let k = 1; k < 9; k++) pts.push([x0 + (x1 - x0) * k / 9 + (azar() - 0.5) * u * 0.07, y0 + (y1 - y0) * k / 9 + (azar() - 0.5) * u * 0.07]);
    pts.push([x1, y1]);
    x.save(); x.lineJoin = 'round'; x.shadowColor = color; x.shadowBlur = u * 0.04;
    for (const [w, col] of [[0.016, color], [0.005, '#ffffff']]) {
      x.strokeStyle = col; x.lineWidth = u * w; x.beginPath();
      pts.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](a, b)); x.stroke();
    }
    x.restore();
    luz(x1, y1, u * 0.13, color, 0.9);
  };
  const bola = (px, py, r, dx, dy) => {
    for (let k = 14; k >= 0; k--) luz(px - dx * k * r * 0.34, py - dy * k * r * 0.34, r * (2 - k * 0.1), k > 5 ? '#e8431a' : '#ffa62e', 0.55);
    luz(px, py, r * 1.2, '#fff3b0'); luz(px, py, r * 0.7, '#ffffff');
  };

  // Posiciones según la forma de la portada (fracciones de ancho y alto)
  const P = ancho
    ? { yo: [0.43, 0.97, 0.80], rojo: [0.76, 0.83, 0.56], verde: [0.13, 0.74, 0.44], bola: [0.84, 0.36] }
    : alto
      ? { yo: [0.45, 0.96, 0.88], rojo: [0.76, 0.63, 0.50], verde: [0.18, 0.59, 0.42], bola: [0.83, 0.34] }
      : { yo: [0.42, 0.98, 0.65], rojo: [0.77, 0.82, 0.46], verde: [0.17, 0.77, 0.37], bola: [0.84, 0.43] };
  const p = (q) => [W * q[0], H * q[1], u * q[2]];
  const [vx, vy, vt] = p(P.verde), [rx, ry, rt] = p(P.rojo), [yx, yy, yt] = p(P.yo);

  guerrero(vx, vy, vt, 'right', '#226b40', '#10351f', '#4cd36a');
  guerrero(rx, ry, rt, 'left', '#8a2a2e', '#4a1417', '#ff7b72');
  bola(W * P.bola[0], H * P.bola[1], u * 0.045, -0.75, 0.66);
  rayo(yx + yt * 0.12, yy - yt * 0.48, rx - rt * 0.05, ry - rt * 0.45, '#58a6ff');
  luz(yx, yy - yt * 0.45, yt * 0.55, 'rgba(90,176,255,0.55)', 0.7);
  guerrero(yx, yy, yt, 'right', '#27407a', '#141f3d', '#5ab0ff', { swingProg: 0.55 });

  for (let k = 0; k < 60; k++) luz(azar() * W, azar() * H, u * (0.004 + azar() * 0.008), k % 3 ? '#ffc766' : '#9fd4ff', 0.8);

  // Sombra arriba y título (único texto permitido)
  const g = x.createLinearGradient(0, 0, 0, H * 0.42);
  g.addColorStop(0, 'rgba(4,6,10,0.92)'); g.addColorStop(1, 'rgba(4,6,10,0)');
  x.fillStyle = g; x.fillRect(0, 0, W, H * 0.42);
  const titulo = (txt, py, anchoMax) => {
    x.font = '800 100px Cinzel';
    const tam = (100 * anchoMax) / x.measureText(txt).width;
    x.font = `800 ${tam}px Cinzel`;
    x.textAlign = 'center'; x.textBaseline = 'top'; x.lineJoin = 'round';
    x.save(); x.shadowColor = 'rgba(223,177,86,0.65)'; x.shadowBlur = tam * 0.25;
    x.strokeStyle = '#1a1206'; x.lineWidth = tam * 0.12; x.strokeText(txt, W / 2, py); x.restore();
    const oro = x.createLinearGradient(0, py, 0, py + tam);
    oro.addColorStop(0, '#fff2c4'); oro.addColorStop(0.5, '#eab94f'); oro.addColorStop(1, '#9a6a1f');
    x.fillStyle = oro; x.fillText(txt, W / 2, py);
    return tam;
  };
  if (ancho) titulo('ARCANE SLASH', H * 0.06, W * 0.74);
  else {
    const t = titulo('ARCANE', H * 0.045, W * 0.74);
    titulo('SLASH', H * 0.045 + t * 1.05, W * 0.66);
  }
  document.title = 'listo';
}

const navegador = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe']
  .find((p) => fs.existsSync(p));
const salida = path.join(aqui, 'portadas');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'portadas-'));
fs.mkdirSync(salida, { recursive: true });

for (const [nombre, W, H] of [['horizontal-1920x1080', 1920, 1080], ['vertical-800x1200', 800, 1200], ['cuadrada-800x800', 800, 800]]) {
  const html = `<!doctype html><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@800&display=block" rel="stylesheet">
<style>html,body{margin:0;overflow:hidden;background:#0d1119}canvas{display:block}</style><canvas></canvas>
<script>
${sacar('shade')}
${sacar('drawWarlockFrame')}
${pintar.toString()}
document.fonts.load('800 100px Cinzel').then(() => pintar(${W}, ${H}));
</script>`;
  const archivo = path.join(temp, `${nombre}.html`);
  fs.writeFileSync(archivo, html);
  const png = path.join(salida, `${nombre}.png`);
  execFileSync(navegador, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    `--user-data-dir=${path.join(temp, 'perfil')}`, `--window-size=${W},${H}`, '--virtual-time-budget=8000',
    `--screenshot=${png}`, pathToFileURL(archivo).href], { stdio: 'ignore', timeout: 60000 });
  const b = fs.readFileSync(png);
  console.log(`${nombre}.png  ${b.readUInt32BE(16)}x${b.readUInt32BE(20)}  ${Math.round(b.length / 1024)} KB`);
}
fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
