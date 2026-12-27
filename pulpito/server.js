"use strict";
// Recibe el video del celular por WebSocket y lo reenvía con ffmpeg a YouTube y Facebook.
// Los navegadores no pueden hablar RTMP, por eso hace falta este puente. También sirve la app.
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const { spawn } = require("child_process");
const { WebSocketServer } = require("ws");

const PUERTO = process.env.PORT || 8080;
const CONTRASENA = process.env.CONTRASENA || crypto.randomBytes(6).toString("hex");
const MAX = Number(process.env.MAX_TRANSMISIONES || 1);
const URLS = {
  youtube: process.env.YOUTUBE_URL || "rtmps://a.rtmps.youtube.com/live2/",
  facebook: process.env.FACEBOOK_URL || "rtmps://live-api-s.facebook.com:443/rtmp/",
};
const NOMBRES = { youtube: "YouTube", facebook: "Facebook" };
const ARCHIVOS = {
  "/": ["index.html", "text/html; charset=utf-8"], "/index.html": ["index.html", "text/html; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"], "/biblia-rv1909.json": ["biblia-rv1909.json", "application/json"],
  "/manifest.webmanifest": ["manifest.webmanifest", "application/manifest+json"], "/icono.png": ["icono.png", "image/png"],
  "/vendor/peerjs.min.js": ["vendor/peerjs.min.js", "text/javascript"], "/vendor/qrcode.js": ["vendor/qrcode.js", "text/javascript"],
};

const web = http.createServer((req, res) => {
  const ruta = req.url.split("?")[0];
  if (ruta === "/salud") return res.writeHead(200, { "content-type": "application/json" }).end('{"pulpito":true}');
  const a = ARCHIVOS[ruta];
  if (!a) return res.writeHead(404).end("No existe");
  res.writeHead(200, { "content-type": a[1], "cache-control": "no-cache" });
  fs.createReadStream(path.join(__dirname, a[0])).on("error", () => res.destroy()).pipe(res);
});

const hash = s => crypto.createHash("sha256").update(String(s)).digest();
const claveBuena = c => crypto.timingSafeEqual(hash(c), hash(CONTRASENA));

function argumentos(formato, destinos) {
  const h264 = /h264|avc1/i.test(formato);
  const video = h264
    ? ["-c:v", "copy", "-tag:v", "7"] // 7 = H.264 en FLV; el MP4 de Safari trae "avc1" y FLV lo rechaza
    : ["-vf", "fps=30", "-c:v", "libx264", "-preset", "veryfast", "-tune", "zerolatency", "-pix_fmt", "yuv420p",
       "-b:v", "3000k", "-maxrate", "3000k", "-bufsize", "6000k", "-g", "60"];
  return ["-hide_banner", "-loglevel", "warning", "-progress", "pipe:1", "-fflags", "+genpts", "-i", "pipe:0",
    "-map", "0:v:0", "-map", "0:a:0", ...video,
    "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-af", "aresample=async=1",
    "-flags", "+global_header", "-max_muxing_queue_size", "1024",
    // onfail=ignore: si una plataforma falla, la otra sigue.
    "-f", "tee", destinos.map(d => `[f=flv:onfail=ignore:flvflags=no_duration_filesize]${URLS[d.a]}${d.clave}`).join("|")];
}

function validar(m) {
  if (!m || typeof m.formato !== "string" || !Array.isArray(m.destinos) || !m.destinos.length || m.destinos.length > 2) return "Pedido incompleto.";
  for (const d of m.destinos) {
    if (!d || !Object.hasOwn(URLS, d.a)) return "Plataforma desconocida.";
    // Solo caracteres de claves reales: evita que se cuelen opciones de ffmpeg.
    if (typeof d.clave !== "string" || !/^[A-Za-z0-9_\-?&=.]{8,300}$/.test(d.clave)) return `La clave de ${NOMBRES[d.a]} no parece correcta.`;
  }
  return null;
}

let activas = 0;
const fallos = new Map(); // intentos de contraseña por minuto
setInterval(() => fallos.clear(), 60000).unref();

const wss = new WebSocketServer({ server: web, path: "/transmitir", maxPayload: 16 * 1024 * 1024 });
wss.on("connection", (ws, req) => {
  const ip = req.socket.remoteAddress;
  let ff = null, vivo = false, contado = false;
  const decir = m => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
  const rechazar = (t, fatal = true) => { decir({ k: "error", t, fatal }); ws.close(); };
  const plazo = setTimeout(() => ws.terminate(), 10000);
  ws.vivo = true; ws.on("pong", () => { ws.vivo = true; });
  ws.on("error", () => {});

  ws.on("message", (dato, binario) => {
    ws.vivo = true;
    if (ff) {
      if (!binario || !ff.stdin.writable) return;
      ff.stdin.write(dato);
      if (ff.stdin.writableLength > 48e6) rechazar("El servidor no da abasto.", false);
      return;
    }
    if (contado) return;
    clearTimeout(plazo);
    let m; try { m = JSON.parse(dato); } catch { return rechazar("Pedido incompleto."); }
    if ((fallos.get(ip) || 0) >= 20) return rechazar("Demasiados intentos. Espera un minuto.");
    if (!claveBuena(m && m.contrasena)) { fallos.set(ip, (fallos.get(ip) || 0) + 1); return rechazar("La contraseña del servidor no es correcta."); }
    const mal = validar(m); if (mal) return rechazar(mal);
    if (activas >= MAX) return rechazar("Ya hay otra transmisión en curso.", false);

    activas++; contado = true;
    const tapar = t => m.destinos.reduce((s, d) => s.split(d.clave).join("***"), t);
    ff = spawn("ffmpeg", argumentos(m.formato, m.destinos), { stdio: ["pipe", "pipe", "pipe"] });
    let suelto = false;
    const soltar = () => { if (!suelto) { suelto = true; activas--; } };
    ff.stdin.on("error", () => {});
    ff.on("error", () => { soltar(); rechazar("El servidor no tiene ffmpeg instalado."); });
    ff.stdout.on("data", d => {
      const n = [...String(d).matchAll(/out_time_us=(\d+)/g)].pop();
      if (!vivo && n && +n[1] > 2e6) { vivo = true; decir({ k: "vivo" }); }
    });
    ff.stderr.on("data", d => {
      const t = tapar(String(d)); process.stderr.write("[ffmpeg] " + t);
      for (const f of t.matchAll(/Slave muxer #(\d+) failed/g)) {
        const x = m.destinos[+f[1]];
        if (x && m.destinos.length > 1) decir({ k: "aviso", t: `${NOMBRES[x.a]} no aceptó la transmisión. Revisa la clave; la otra plataforma sigue.` });
      }
    });
    ff.on("close", c => {
      soltar(); console.log("Transmisión cerrada, código", c);
      rechazar(vivo ? "La plataforma cortó la transmisión." : "La plataforma no aceptó la transmisión. Revisa la clave.", !vivo);
    });
    console.log("Transmisión nueva:", m.destinos.map(d => d.a).join(", "), m.formato);
    decir({ k: "listo" });
  });

  ws.on("close", () => {
    clearTimeout(plazo);
    if (!ff) return;
    ff.stdin.end(); // deja que ffmpeg cierre bien
    const p = ff, t = setTimeout(() => p.kill("SIGKILL"), 5000);
    p.on("close", () => clearTimeout(t));
  });
});
// Un celular que pierde la señal no avisa; sin esto la transmisión quedaría ocupada.
setInterval(() => wss.clients.forEach(c => { if (!c.vivo) return c.terminate(); c.vivo = false; c.ping(); }), 10000).unref();

web.listen(PUERTO, () => {
  console.log(`Púlpito en http://localhost:${PUERTO}`);
  if (!process.env.CONTRASENA) console.log(`Contraseña del servidor (cambia cada vez): ${CONTRASENA}`);
});
