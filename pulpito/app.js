"use strict";
const $ = id => document.getElementById(id);
const PREFIJO = "pulpito-v1-";
const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const LETRA = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';

function h(tag, props, ...hijos){
  const e = document.createElement(tag);
  Object.assign(e, props || {});
  e.append(...hijos.filter(x => x != null));
  return e;
}
const leer = (k, d) => { try{ const v = JSON.parse(localStorage.getItem("pulpito_"+k)); return v ?? d; }catch(e){ return d; } };
const guardar = (k, v) => { try{ localStorage.setItem("pulpito_"+k, JSON.stringify(v)); }catch(e){} };

// El programa va en IndexedDB porque las imágenes no caben en localStorage.
const db = new Promise((ok, mal) => {
  const r = indexedDB.open("pulpito", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("kv");
  r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
});
db.catch(() => {});
async function dbLeer(k){
  const d = await db;
  return new Promise((ok, mal) => { const r = d.transaction("kv").objectStore("kv").get(k); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
}
async function dbGuardar(k, v){
  const d = await db;
  return new Promise((ok, mal) => { const t = d.transaction("kv","readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = ok; t.onerror = t.onabort = () => mal(t.error); });
}

let candado = null;
async function noDormir(){ try{ candado = await navigator.wakeLock.request("screen"); }catch(e){} }

/* ================= Dibujo: lo usan la pantalla, la vista previa y la transmisión ================= */
const TEMAS = {
  noche: ["Azul noche", "#0d1b33", "#24416b"], vino: ["Vino", "#2a0d18", "#6b2238"],
  bosque: ["Bosque", "#0c211b", "#27594a"], ambar: ["Ámbar", "#2b1a0a", "#85521c"], negro: ["Negro", "#000", "#000"],
};
const ESCENAS = { slide:"Letra", cam:"Cámara", lower:"Cámara y letra", pip:"Letra con cámara", negro:"Negro" };

const fotos = new Map();
function foto(src){
  if(!fotos.has(src)){
    const i = new Image(); fotos.set(src, i);
    i.onload = () => redibujar(); i.src = src;
    if(fotos.size > 40) fotos.delete(fotos.keys().next().value);
  }
  return fotos.get(src);
}
function partir(ctx, texto, ancho){
  const out = [];
  for(const linea of texto.split("\n")){
    let act = "";
    for(const p of linea.split(/\s+/)){
      const t = act ? act+" "+p : p;
      if(act && ctx.measureText(t).width > ancho){ out.push(act); act = p; } else act = t;
    }
    out.push(act);
  }
  return out;
}
// Busca el tamaño más grande que quepa en la caja.
function ajustar(ctx, texto, ancho, alto, max, min, peso){
  for(let t = max; ; t *= .93){
    ctx.font = `${peso} ${t}px ${LETRA}`;
    const ls = partir(ctx, texto, ancho);
    if(t <= min || (ls.length*t*1.22 <= alto && ls.every(l => ctx.measureText(l).width <= ancho))) return {t, ls};
  }
}
function textoCentrado(ctx, texto, x, y, ancho, alto, max, min, peso){
  const {t, ls} = ajustar(ctx, texto, ancho, alto, max, min, peso);
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const y0 = y + alto/2 - (ls.length-1)*t*.61;
  ls.forEach((l, i) => ctx.fillText(l, x + ancho/2, y0 + i*t*1.22));
}
function cubrir(ctx, src, sw, sh, x, y, w, hh, contener){
  if(!sw || !sh) return;
  const k = (contener ? Math.min : Math.max)(w/sw, hh/sh);
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, hh); ctx.clip();
  ctx.drawImage(src, x+(w-sw*k)/2, y+(hh-sh*k)/2, sw*k, sh*k); ctx.restore();
}
function reloj(s){
  const n = Math.max(0, Math.ceil((s.fin - Date.now())/1000));
  return Math.floor(n/60)+":"+String(n%60).padStart(2,"0");
}
function dibujarSlide(ctx, W, H, s){
  const tema = TEMAS[s && s.tema] || TEMAS.noche;
  const g = ctx.createLinearGradient(0, 0, W*.4, H); g.addColorStop(0, tema[2]); g.addColorStop(1, tema[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if(!s) return;
  if(s.img){
    const i = foto(s.img);
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    if(i.complete && i.naturalWidth) cubrir(ctx, i, i.naturalWidth, i.naturalHeight, 0, 0, W, H, true);
    return;
  }
  ctx.fillStyle = "#fff"; ctx.shadowColor = "#0008"; ctx.shadowBlur = H*.012; ctx.shadowOffsetY = H*.003;
  const mx = W*.07, ancho = W - 2*mx;
  if(s.fin){
    if(s.titulo) textoCentrado(ctx, s.titulo, mx, H*.16, ancho, H*.18, H*.075, H*.03, 600);
    textoCentrado(ctx, reloj(s), mx, H*.36, ancho, H*.42, H*.36, H*.1, 700);
  } else {
    let y = H*.08, alto = H*.84;
    if(s.titulo){ ctx.fillStyle = "#ffd98a"; textoCentrado(ctx, s.titulo, mx, y, ancho, H*.16, H*.09, H*.04, 700); y += H*.19; alto -= H*.19; ctx.fillStyle = "#fff"; }
    if(s.pie) alto -= H*.09;
    textoCentrado(ctx, s.texto || "", mx, y, ancho, alto, H*.105, H*.03, 600);
    if(s.pie){ ctx.fillStyle = "#ffd98a"; textoCentrado(ctx, s.pie, mx, H*.86, ancho, H*.07, H*.045, H*.02, 600); }
  }
  ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
}
function dibujarFranja(ctx, W, H, s){
  ctx.clearRect(0, 0, W, H);
  if(!s || s.img) return;
  const texto = s.fin ? reloj(s) : (s.texto || s.titulo || "");
  const pie = s.fin ? s.titulo : (s.pie || (s.texto ? s.titulo : ""));
  if(!texto) return;
  const x = W*.05, y = H*.7, w = W*.9, a = H*.25;
  ctx.fillStyle = "rgba(10,14,22,.78)"; ctx.fillRect(x, y, w, a);
  ctx.fillStyle = "#fff"; textoCentrado(ctx, texto, x+W*.02, y+H*.015, w-W*.04, a-H*(pie ? .07 : .03), H*.062, H*.022, 600);
  if(pie){ ctx.fillStyle = "#ffd98a"; textoCentrado(ctx, pie, x+W*.02, y+a-H*.052, w-W*.04, H*.04, H*.032, H*.018, 600); }
}

// Un compositor guarda el slide ya dibujado; así cada cuadro de video solo copia imágenes.
const compositores = [];
function Compositor(canvas, video, espejo){
  const W = canvas.width, H = canvas.height, ctx = canvas.getContext("2d");
  const capa = () => { const c = document.createElement("canvas"); c.width = W; c.height = H; return c; };
  const lleno = capa(), franja = capa();
  const self = {
    slide:null, escena:"slide", viejo:null,
    poner(slide, escena){
      self.slide = slide; self.escena = escena;
      self.viejo = capa(); self.viejo.getContext("2d").drawImage(canvas, 0, 0); self.t0 = performance.now();
      self.capas(); self.animar();
    },
    capas(){ dibujarSlide(lleno.getContext("2d"), W, H, self.slide); dibujarFranja(franja.getContext("2d"), W, H, self.slide); },
    hayVideo: () => video && video.srcObject && video.readyState >= 2 && video.videoWidth,
    cuadro(){
      const cam = (x, y, w, a) => {
        if(self.hayVideo()) cubrir(ctx, video, video.videoWidth, video.videoHeight, x, y, w, a);
        else { ctx.fillStyle = "#1a1f28"; ctx.fillRect(x, y, w, a); ctx.fillStyle = "#a4adba"; textoCentrado(ctx, "Cámara apagada", x, y, w, a*.6, a*.08, 10, 600); }
      };
      ctx.globalAlpha = 1;
      const e = self.escena;
      if(e === "negro"){ ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H); }
      else if(e === "slide" || e === "pip"){
        ctx.drawImage(lleno, 0, 0);
        if(e === "pip"){ const w = W*.27, a = H*.27, x = W-w-W*.025, y = H-a-W*.025; ctx.fillStyle = "#fff"; ctx.fillRect(x-3, y-3, w+6, a+6); cam(x, y, w, a); }
      }
      else { cam(0, 0, W, H); if(e === "lower") ctx.drawImage(franja, 0, 0); }
      if(self.viejo){
        const k = (performance.now() - self.t0)/300;
        if(k >= 1) self.viejo = null; else { ctx.globalAlpha = 1-k; ctx.drawImage(self.viejo, 0, 0); ctx.globalAlpha = 1; }
      }
    },
    necesita: () => self.viejo || (self.escena !== "slide" && self.escena !== "negro" && self.hayVideo()) || (espejo && espejo()),
    animar(){
      if(self.corriendo) return;
      self.corriendo = true;
      const paso = () => { self.cuadro(); if(self.necesita()) requestAnimationFrame(paso); else self.corriendo = false; };
      paso();
    },
  };
  compositores.push(self);
  self.capas(); self.cuadro();
  return self;
}
function redibujar(){ compositores.forEach(c => { c.capas(); c.animar(); }); }
setInterval(() => compositores.forEach(c => { if(c.slide && c.slide.fin){ c.capas(); c.animar(); } }), 250);

/* ================= Pantalla ================= */
const opcionesPeer = () => window.PULPITO_PEER || {}; // para pruebas con un PeerServer propio
function nuevoCodigo(){ return Array.from(crypto.getRandomValues(new Uint8Array(6)), n => ABC[n % 32]).join(""); }

function iniciarPantalla(){
  $("inicio").hidden = true; $("pantalla").hidden = false; document.title = "Púlpito: pantalla";
  let codigo = leer("codigo", null); if(!codigo) guardar("codigo", codigo = nuevoCodigo());
  const video = $("vid"), comp = Compositor($("tvCanvas"), video);
  video.onplaying = () => comp.animar();
  let actual = null, peer = null;

  const pintarCodigo = () => {
    $("tvCode").textContent = codigo;
    const q = qrcode(0, "M"); q.addData(location.href.split(/[?#]/)[0]+"?c="+codigo); q.make();
    $("tvQR").innerHTML = q.createSvgTag({cellSize:8, margin:16, scalable:true});
  };
  const mensaje = m => {
    if(!m || typeof m !== "object") return;
    if(m.k === "ver"){
      const s = m.slide; if(s && s.resta != null) s.fin = Date.now()+s.resta;
      comp.poner(s, ESCENAS[m.escena] ? m.escena : "slide");
      $("tvLobby").hidden = true;
    }
  };
  // Mismo equipo (dos ventanas): funciona aun sin internet.
  try{
    const bc = new BroadcastChannel(PREFIJO+codigo);
    bc.onmessage = e => { mensaje(e.data); if(e.data.k === "ping") bc.postMessage({k:"pong"}); };
    bc.postMessage({k:"hola"});
  }catch(e){}

  const abrir = () => {
    peer = new Peer(PREFIJO+codigo, opcionesPeer());
    peer.on("open", () => $("tvEstado").textContent = "Lista para conectar");
    peer.on("connection", c => {
      c.on("open", () => { if(actual && actual !== c) actual.close(); actual = c; c.send({k:"pong"}); });
      c.on("data", d => { if(c !== actual) return; if(d && d.k === "ping") c.send({k:"pong"}); else mensaje(d); });
    });
    peer.on("call", ll => {
      if(!actual || ll.peer !== actual.peer) return ll.close();
      ll.answer();
      ll.on("stream", s => { video.srcObject = s; video.play().catch(() => {}); });
      ll.on("close", () => { comp.animar(); });
    });
    peer.on("disconnected", () => setTimeout(() => { if(!peer.destroyed) try{ peer.reconnect(); }catch(e){} }, 2000));
    peer.on("error", err => {
      if(err.type === "peer-unavailable") return;
      $("tvEstado").textContent = err.type === "unavailable-id" ? "Este código está abierto en otra ventana. Reintentando…" : "Sin conexión a internet. Reintentando…";
      if(peer.destroyed || err.type === "unavailable-id"){ peer.destroy(); setTimeout(abrir, 5000); }
    });
  };
  pintarCodigo(); abrir(); noDormir();
  $("tvFull").onclick = () => document.documentElement.requestFullscreen?.().catch(() => {});
  let quieta; const mover = () => { $("pantalla").classList.remove("quieta"); clearTimeout(quieta); quieta = setTimeout(() => $("pantalla").classList.add("quieta"), 3000); };
  addEventListener("mousemove", mover); mover();
}

/* ================= Programa ================= */
const TIPOS = { cancion:"Cántico", biblia:"Biblia", texto:"Anuncio", imagen:"Imagen", cuenta:"Cuenta regresiva" };
const EJEMPLO = [
  {id:"e1", tipo:"cuenta", titulo:"El servicio comienza en", min:5},
  {id:"e2", tipo:"texto", titulo:"¡Bienvenidos!", texto:"Nos alegra que estés aquí"},
  {id:"e3", tipo:"cancion", titulo:"Santo, Santo, Santo", texto:"[Estrofa 1]\n¡Santo! ¡Santo! ¡Santo!\nSeñor omnipotente,\nsiempre el labio mío\nloores te dará.\n\n¡Santo! ¡Santo! ¡Santo!\nTe adoro reverente,\nDios en tres personas,\nbendita Trinidad."},
  {id:"e4", tipo:"biblia", ref:"Juan 3:16-17", vs:[]},
];
let P = { items:EJEMPLO, item:null, n:0, tv:"slide", st:"lower" };
let A = Object.assign({nombre:"", tema:"noche", yt:false, ytk:"", fb:false, fbk:"", srv:"", pwd:""}, leer("ajustes", {}));

function trozos(texto, max){
  if(texto.length <= max) return [texto];
  const out = []; let act = "";
  for(const p of texto.split(/(?<=[,;:.?!])\s+/)){
    if(act && (act+" "+p).length > max){ out.push(act); act = p; } else act = act ? act+" "+p : p;
  }
  return act ? [...out, act] : out;
}
// Una línea en blanco separa slides. [Coro] nombra la parte, y [Coro] solo la repite.
function slidesDe(it){
  if(it.tipo === "cancion"){
    const partes = {}, out = []; let etiqueta = "";
    for(const b of it.texto.replace(/\r/g, "").trim().split(/\n\s*\n/)){
      const m = b.trim().match(/^\[(.+?)\]\s*\n?([\s\S]*)$/);
      let texto = b.trim();
      if(m){
        etiqueta = m[1].trim(); texto = m[2].trim();
        const k = etiqueta.toLowerCase();
        if(!texto){ (partes[k] || []).forEach(t => out.push({texto:t, etiqueta})); continue; }
        partes[k] = [];
      }
      if(!texto) continue;
      if(etiqueta) partes[etiqueta.toLowerCase()].push(texto);
      out.push({texto, etiqueta});
    }
    return out.length ? out : [{texto:it.titulo}];
  }
  if(it.tipo === "biblia") return it.vs.flatMap(v => trozos(v.t, 240).map(t => ({texto:t, pie:v.r+" (RV1909)", etiqueta:v.r})));
  if(it.tipo === "imagen") return [{img:it.img}];
  if(it.tipo === "cuenta") return [{titulo:it.titulo, min:it.min, etiqueta:it.min+" min"}];
  const bs = (it.texto || "").trim().split(/\n\s*\n/);
  return bs.map(t => ({titulo:it.titulo, texto:t.trim()}));
}

let biblia = null;
async function cargarBiblia(){
  if(!biblia){ const r = await fetch("biblia-rv1909.json"); if(!r.ok) throw new Error("No se pudo abrir la Biblia"); biblia = await r.json(); }
  return biblia;
}
const llano = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\s.]/g, "");
const ALIAS = {gn:"genesis", jn:"juan", mt:"mateo", mr:"marcos", mc:"marcos", lc:"lucas", dt:"deuteronomio", nm:"numeros", lv:"levitico", hch:"hechos", rm:"romanos", flp:"filipenses", fil:"filipenses", flm:"filemon", stg:"santiago", pr:"proverbios", cnt:"cantares", jue:"jueces", "1jn":"1juan", "2jn":"2juan", "3jn":"3juan", "1ts":"1tesalonicenses", "2ts":"2tesalonicenses", "1tm":"1timoteo", "2tm":"2timoteo"};
function buscarVersos(b, ref){
  const m = ref.trim().match(/^((?:[1-3]\s*)?[^\d:]+?)\s*(\d+)(?:\s*[:.]\s*(\d+)(?:\s*[-–]\s*(\d+))?)?$/);
  if(!m) throw new Error("Escribe libro, capítulo y versículo. Ejemplo: Juan 3:16-18");
  const q0 = llano(m[1]), q = ALIAS[q0] || q0;
  const libro = b.find(l => llano(l[0]) === q) || b.find(l => llano(l[0]).startsWith(q));
  if(!libro) throw new Error("No encuentro el libro “"+m[1]+"”");
  const cap = +m[2], vs = libro[2][cap-1];
  if(!vs) throw new Error(`${libro[0]} tiene ${libro[2].length} capítulos`);
  const a = m[3] ? +m[3] : 1, z = Math.min(m[4] ? +m[4] : (m[3] ? a : vs.length), vs.length);
  if(a < 1 || a > vs.length) throw new Error(`${libro[0]} ${cap} tiene ${vs.length} versículos`);
  if(z < a) throw new Error("El último versículo va después del primero");
  const base = libro[0]+" "+cap;
  return { ref: base+(m[3] ? ":"+a+(z > a ? "-"+z : "") : ""), vs: vs.slice(a-1, z).map((t, i) => ({r:base+":"+(a+i), t})) };
}

/* ================= Control ================= */
let compTV, compST, enlace, slideActual = null, camara = null, aire = null;

function guardarP(){ dbGuardar("programa", P).catch(() => avisar("No se pudo guardar el programa en este celular.")); }
function avisar(t){ $("conTxt").textContent = t; setTimeout(pintarEstado, 5000); }
function pintarEstado(){
  const ok = enlace && enlace.vivo;
  $("punto").classList.toggle("ok", !!ok);
  $("conTxt").textContent = ok ? "Pantalla conectada" : enlace ? enlace.txt : "Sin pantalla";
  $("conectar").textContent = enlace ? "Cambiar" : "Conectar";
}
function poner(id, n){
  const it = P.items.find(x => x.id === id); if(!it) return;
  const s = slidesDe(it)[n]; if(!s) return;
  P.item = id; P.n = n;
  slideActual = {...s, tema:A.tema};
  if(s.min) slideActual.fin = Date.now()+s.min*60000;
  if(P.tv === "negro") P.tv = "slide";
  refrescar(); marcar(true); guardarP();
}
function refrescar(){
  compTV.poner(slideActual, P.tv); compST.poner(slideActual, P.st);
  enviarVer(); pintarEscenas();
}
function enviarVer(){
  if(!enlace) return;
  const s = slideActual && {...slideActual};
  if(s && s.fin){ s.resta = s.fin-Date.now(); delete s.fin; }
  enlace.enviar({k:"ver", slide:s, escena:P.tv});
}
function mover(d){
  const todos = P.items.flatMap(it => slidesDe(it).map((_, n) => [it.id, n]));
  if(!todos.length) return;
  const i = todos.findIndex(([id, n]) => id === P.item && n === P.n);
  const j = slideActual && i >= 0 ? i+d : (i >= 0 ? i : 0);
  if(todos[j]) poner(...todos[j]);
}
function marcar(rodar){
  document.querySelectorAll(".slides button").forEach(b => {
    const on = !!slideActual && b.dataset.id === P.item && +b.dataset.n === P.n;
    b.classList.toggle("on", on); b.setAttribute("aria-pressed", on);
    if(on && rodar) b.scrollIntoView({block:"nearest", behavior:"smooth"});
  });
}
function pintarEscenas(){
  const botones = (div, claves, sel, f) => div.replaceChildren(...claves.map(k => h("button", {textContent:ESCENAS[k], className:"small"+(sel === k ? " sel" : ""), onclick:() => { f(k); refrescar(); guardarP(); }})));
  botones($("tvEscenas"), ["slide","cam","lower","negro"], P.tv, k => { P.tv = k; enviarCamara(); });
  botones($("stEscenas"), ["lower","cam","slide","pip"], P.st, k => P.st = k);
}
function pintarLista(){
  $("lista").replaceChildren(...P.items.map((it, i) => {
    const mov = d => () => { const [x] = P.items.splice(i, 1); P.items.splice(i+d, 0, x); pintarLista(); guardarP(); };
    return h("div", {className:"item"},
      h("div", {className:"hd"},
        h("b", {textContent:it.titulo || it.ref || TIPOS[it.tipo]}), h("span", {textContent:TIPOS[it.tipo]}),
        h("button", {className:"small", textContent:"↑", ariaLabel:"Subir", disabled:i === 0, onclick:mov(-1)}),
        h("button", {className:"small", textContent:"↓", ariaLabel:"Bajar", disabled:i === P.items.length-1, onclick:mov(1)}),
        h("button", {className:"small", textContent:"Editar", onclick:() => editar(it.tipo, it)})),
      h("div", {className:"slides"}, ...slidesDe(it).map((s, n) => {
        const b = h("button", {onclick:() => poner(it.id, n)},
          s.etiqueta ? h("em", {textContent:s.etiqueta}) : null,
          s.img ? h("img", {src:s.img, alt:it.titulo || "Imagen"}) : h("span", {textContent:s.texto || s.titulo || ""}));
        b.dataset.id = it.id; b.dataset.n = n; return b;
      })));
  }));
  if(!P.items.length) $("lista").append(h("p", {className:"dim", textContent:"El programa está vacío. Añade un cántico, un pasaje o un anuncio."}));
  marcar();
}

function achicar(archivo){
  return new Promise((ok, mal) => {
    const u = URL.createObjectURL(archivo), i = new Image();
    i.onload = () => {
      const k = Math.min(1, 1600/i.naturalWidth, 1200/i.naturalHeight), c = document.createElement("canvas");
      c.width = Math.round(i.naturalWidth*k); c.height = Math.round(i.naturalHeight*k);
      c.getContext("2d").drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL("image/jpeg", .85));
    };
    i.onerror = () => mal(new Error("Ese archivo no se puede abrir como imagen")); i.src = u;
  });
}

function editar(tipo, it){
  const f = $("dlgForm"), err = h("p", {className:"err", role:"alert"}), campos = [];
  const v = it || {};
  const campo = (txt, el) => { campos.push(h("label", {}, txt, el)); return el; };
  let leerCampos;
  if(tipo === "biblia"){
    const ref = campo("Pasaje", h("input", {value:v.ref || "", placeholder:"Juan 3:16-18", autocomplete:"off"}));
    const pre = h("div", {id:"bibPrev", className:"dim"}); campos.push(pre);
    const ver = async () => { try{ pre.textContent = ref.value.trim() ? buscarVersos(await cargarBiblia(), ref.value).vs.map(x => x.r.split(":")[1]+" "+x.t).join("\n") : ""; }catch(e){ pre.textContent = e.message; } };
    ref.oninput = ver; ver();
    leerCampos = async () => buscarVersos(await cargarBiblia(), ref.value);
  } else if(tipo === "imagen"){
    const t = campo("Nombre", h("input", {value:v.titulo || ""}));
    const a = campo("Imagen", h("input", {type:"file", accept:"image/*"}));
    leerCampos = async () => { const img = a.files[0] ? await achicar(a.files[0]) : v.img; if(!img) throw new Error("Escoge una imagen"); return {titulo:t.value.trim(), img}; };
  } else if(tipo === "cuenta"){
    const t = campo("Título", h("input", {value:v.titulo ?? "El servicio comienza en"}));
    const m = campo("Minutos", h("input", {type:"number", min:1, max:180, value:v.min || 5}));
    leerCampos = async () => { if(!(+m.value > 0 && +m.value <= 180)) throw new Error("Escribe de 1 a 180 minutos"); return {titulo:t.value.trim(), min:+m.value}; };
  } else {
    const cancion = tipo === "cancion", cantos = leer("cantos", {});
    const guardados = Object.keys(cantos).sort((a, b) => a.localeCompare(b));
    let sel; if(cancion && !it && guardados.length) sel = campo("Usar uno guardado", h("select", {}, h("option", {value:"", textContent:"Escoge…"}), ...guardados.map(k => h("option", {value:k, textContent:k}))));
    const t = campo("Título", h("input", {value:v.titulo || ""}));
    const x = campo(cancion ? "Letra" : "Mensaje", h("textarea", {value:v.texto || ""}));
    campos.push(h("p", {className:"dim", textContent:cancion ? "Deja una línea en blanco entre slides. Escribe [Coro] encima del coro; después, [Coro] solo lo repite." : "Deja una línea en blanco para pasar a otro slide."}));
    if(sel) sel.onchange = () => { if(sel.value){ t.value = sel.value; x.value = cantos[sel.value]; } };
    leerCampos = async () => {
      const d = {titulo:t.value.trim(), texto:x.value.trim()};
      if(cancion && (!d.titulo || !d.texto)) throw new Error("Escribe el título y la letra");
      if(!d.titulo && !d.texto) throw new Error("Escribe un título o un mensaje");
      if(cancion){ cantos[d.titulo] = d.texto; guardar("cantos", cantos); }
      return d;
    };
  }
  const ok = h("button", {className:"pri", textContent:it ? "Guardar" : "Añadir", type:"submit"});
  f.replaceChildren(h("h3", {textContent:TIPOS[tipo]}), ...campos, err, h("div", {className:"row"},
    it ? h("button", {type:"button", textContent:"Quitar", onclick:() => { P.items = P.items.filter(y => y !== it); $("dlg").close(); pintarLista(); guardarP(); }}) : null,
    h("button", {type:"button", textContent:"Cancelar", onclick:() => $("dlg").close()}), ok));
  f.onsubmit = async e => {
    e.preventDefault(); ok.disabled = true;
    try{
      const d = await leerCampos();
      if(it) Object.assign(it, d); else P.items.push({id:nuevoCodigo(), tipo, ...d});
      $("dlg").close(); pintarLista(); guardarP();
    }catch(ex){ err.textContent = ex.message; ok.disabled = false; }
  };
  $("dlg").showModal();
}

// Conexión con la pantalla: WebRTC entre equipos, BroadcastChannel en el mismo equipo.
function Enlace(codigo){
  let peer, con, llamada, bc, muerto = false, ultimo = 0, intento = 0;
  const self = {vivo:false, txt:"Buscando la pantalla…", codigo};
  const vida = () => { const antes = self.vivo; ultimo = Date.now(); self.vivo = true; if(!antes){ enviarVer(); self.camara(); } pintarEstado(); };
  try{
    bc = new BroadcastChannel(PREFIJO+codigo);
    bc.onmessage = e => { if(e.data.k === "pong") vida(); if(e.data.k === "hola") enviarVer(); };
  }catch(e){}
  const conectar = () => {
    if(muerto || !peer.open) return;
    intento = Date.now(); if(con) con.close();
    const c = con = peer.connect(PREFIJO+codigo, {reliable:true});
    c.on("open", () => { self.vivo = false; vida(); });
    c.on("data", d => { if(c === con && d && d.k === "pong") vida(); });
  };
  const abrir = () => {
    peer = new Peer(opcionesPeer());
    peer.on("open", conectar);
    peer.on("disconnected", () => setTimeout(() => { if(!muerto && !peer.destroyed) try{ peer.reconnect(); }catch(e){} }, 2000));
    peer.on("error", e => {
      self.txt = e.type === "peer-unavailable" ? "No encuentro la pantalla "+codigo : "Sin conexión. Reintentando…"; pintarEstado();
      if(peer.destroyed && !muerto) setTimeout(() => { if(!muerto) abrir(); }, 5000);
    });
  };
  self.enviar = m => { if(bc) bc.postMessage(m); if(con && con.open) con.send(m); };
  self.camara = () => {
    if(llamada){ llamada.close(); llamada = null; }
    if(camara && con && con.open && (P.tv === "cam" || P.tv === "lower")) llamada = peer.call(PREFIJO+codigo, new MediaStream(camara.video.getVideoTracks()));
  };
  const latido = setInterval(() => {
    self.enviar({k:"ping"});
    if(self.vivo && Date.now()-ultimo > 12000){ self.vivo = false; self.txt = "Se perdió la pantalla. Reconectando…"; pintarEstado(); }
    if(!self.vivo && Date.now()-intento > 8000) conectar();
  }, 4000);
  self.cerrar = () => { muerto = true; clearInterval(latido); peer.destroy(); if(bc) bc.close(); };
  abrir(); if(bc) bc.postMessage({k:"ping"});
  return self;
}
function enviarCamara(){ if(enlace) enlace.camara(); }
function usarCodigo(c){ if(enlace) enlace.cerrar(); guardar("pantalla", c); enlace = Enlace(c); pintarEstado(); }
function pedirCodigo(){
  const i = h("input", {value:"", placeholder:"Código de 6 letras", maxLength:6, autocapitalize:"characters", autocomplete:"off"});
  const err = h("p", {className:"err", role:"alert"}), f = $("dlgForm");
  f.replaceChildren(h("h3", {textContent:"Conectar la pantalla"}),
    h("p", {className:"dim", textContent:"Abre esta misma página en la computadora del proyector y escoge “Esta es la pantalla”. Ahí sale el código."}),
    h("label", {}, "Código", i), err,
    h("div", {className:"row"}, h("button", {type:"button", textContent:"Cancelar", onclick:() => $("dlg").close()}), h("button", {className:"pri", textContent:"Conectar"})));
  f.onsubmit = e => {
    e.preventDefault(); const c = i.value.trim().toUpperCase();
    if(!/^[A-Z2-9]{6}$/.test(c)){ err.textContent = "El código tiene 6 letras o números"; return; }
    $("dlg").close(); usarCodigo(c);
  };
  $("dlg").showModal();
}

/* ================= Cámara y audio ================= */
let audio = null, lado = "environment";
const AUDIO = id => ({echoCancellation:false, noiseSuppression:false, autoGainControl:false, ...(id ? {deviceId:{exact:id}} : {})});
async function prenderCamara(){
  if(!navigator.mediaDevices) throw new Error("La cámara solo funciona si la página abre con https://");
  if(camara) camara.video.getTracks().forEach(t => t.stop()); // iOS no deja abrir dos cámaras a la vez
  const video = await navigator.mediaDevices.getUserMedia({video:{facingMode:lado, width:{ideal:1280}, height:{ideal:720}, frameRate:{ideal:30}}});
  camara = {video};
  $("vid").srcObject = video; await $("vid").play().catch(() => {});
  compST.animar(); compTV.animar(); enviarCamara();
}
// El audio pasa por una mezcla fija: se puede cambiar de micrófono sin cortar la transmisión.
async function prenderMic(id){
  if(!audio){
    const ctx = new (window.AudioContext || window.webkitAudioContext)({sampleRate:48000});
    audio = {ctx, gan:ctx.createGain(), med:ctx.createAnalyser(), sal:ctx.createMediaStreamDestination()};
    audio.gan.connect(audio.med); audio.gan.connect(audio.sal); audio.med.fftSize = 1024;
  }
  await audio.ctx.resume();
  if(audio.stream){ audio.stream.getTracks().forEach(t => t.stop()); audio.fuente.disconnect(); audio.stream = null; }
  audio.stream = await navigator.mediaDevices.getUserMedia({audio:AUDIO(id)});
  audio.fuente = audio.ctx.createMediaStreamSource(audio.stream); audio.fuente.connect(audio.gan);
  const mics = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "audioinput" && d.deviceId);
  $("mic").replaceChildren(...mics.map((d, i) => h("option", {value:d.deviceId, textContent:d.label || "Micrófono "+(i+1)})));
  $("mic").value = audio.stream.getAudioTracks()[0].getSettings().deviceId || "";
}
function medir(){
  if(!audio) return;
  const b = new Float32Array(audio.med.fftSize); audio.med.getFloatTimeDomainData(b);
  let p = 0; for(const x of b) p = Math.max(p, Math.abs(x));
  const n = $("nivel").firstElementChild;
  n.style.width = Math.max(0, Math.min(100, 100+20*Math.log10(p || 1e-5)*1.7))+"%"; n.style.background = p > .95 ? "var(--live)" : "";
}
function apagarCamara(){
  camara.video.getTracks().forEach(t => t.stop()); camara = null; $("vid").srcObject = null;
  if(audio && audio.stream){ audio.stream.getTracks().forEach(t => t.stop()); audio.fuente.disconnect(); audio.stream = null; }
  enviarCamara(); compST.animar(); compTV.animar();
}
function mensajeCam(e){
  return {NotAllowedError:"No hay permiso para usar la cámara o el micrófono. Actívalo en los ajustes del navegador.", NotFoundError:"No encuentro la cámara o el micrófono.", NotReadableError:"Otra app está usando la cámara."}[e.name] || e.message;
}
function pintarVivo(t, malo){
  $("vivo").disabled = !camara && !aire;
  $("vivo").textContent = aire ? "Terminar transmisión" : "Salir en vivo"; $("vivo").className = "live";
  $("aire").hidden = !(aire && aire.ok);
  $("cam").textContent = camara ? "Apagar cámara" : "Prender cámara"; $("cam").className = camara ? "" : "pri"; $("cam").disabled = !!aire;
  $("girar").disabled = $("mudo").disabled = !camara;
  if(t != null){ $("vivoTxt").textContent = t; $("vivoTxt").className = malo ? "err" : "dim"; }
}

/* ================= Transmisión: celular -> servidor -> YouTube / Facebook ================= */
function formato(){
  // H.264 primero: el servidor lo reenvía sin convertir y gasta muy poco.
  return ["video/webm;codecs=h264,opus","video/mp4;codecs=avc1.42E01F,mp4a.40.2","video/mp4;codecs=avc1.42E01F,opus","video/mp4","video/webm;codecs=vp8,opus","video/webm"].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
}
function transmitir(){
  const destinos = [];
  if(A.yt && A.ytk) destinos.push({a:"youtube", clave:A.ytk});
  if(A.fb && A.fbk) destinos.push({a:"facebook", clave:A.fbk});
  if(!destinos.length) return pintarVivo("Activa YouTube o Facebook en Ajustes y pega tu clave de transmisión.", true);
  let url; try{ url = new URL(A.srv); }catch(e){ return pintarVivo("Falta la dirección del servidor en Ajustes.", true); }
  if(url.protocol === "http:" && location.protocol === "https:") return pintarVivo("La dirección del servidor tiene que empezar con https://", true);
  url.protocol = url.protocol === "http:" ? "ws:" : "wss:"; url.pathname = url.pathname.replace(/\/$/, "")+"/transmitir"; url.search = url.hash = "";
  const mime = formato();
  if(!mime || !HTMLCanvasElement.prototype.captureStream) return pintarVivo("Este navegador no puede transmitir. Usa Chrome en Android o Safari en iPhone, actualizados.", true);

  const salida = new MediaStream([...$("prog").captureStream(30).getVideoTracks(), ...audio.sal.stream.getAudioTracks()]);
  const yo = aire = {ok:false};
  let ws, rec, reintento, espera = 2000, razon = "";
  const parar = () => { if(rec && rec.state !== "inactive"){ rec.ondataavailable = null; rec.stop(); } rec = null; };
  const abrir = () => {
    pintarVivo("Conectando con el servidor…");
    const w = ws = new WebSocket(url); let fatal = false;
    w.onopen = () => w.send(JSON.stringify({contrasena:A.pwd, destinos, formato:mime}));
    w.onmessage = e => {
      let m; try{ m = JSON.parse(e.data); }catch(x){ return; }
      if(m.k === "listo"){
        rec = new MediaRecorder(salida, {mimeType:mime, videoBitsPerSecond:3000000, audioBitsPerSecond:128000, videoKeyFrameIntervalDuration:2000});
        rec.ondataavailable = ev => {
          if(!ev.data.size || w.readyState !== 1) return;
          // Más de ~20 s atrasado: el internet no da; se empieza de nuevo en el presente.
          if(w.bufferedAmount > 8e6){ razon = "El internet está lento. "; w.close(); return; }
          w.send(ev.data);
        };
        rec.onerror = () => w.close();
        rec.start(500); pintarVivo("Enviando video…");
      }
      if(m.k === "vivo"){ yo.ok = yo.alguna = true; espera = 2000; razon = ""; pintarVivo("Transmitiendo. Confirma en YouTube o Facebook que se ve y se oye."); }
      if(m.k === "aviso") pintarVivo(m.t, true);
      if(m.k === "error"){ razon = m.t+" "; fatal = !!m.fatal; }
    };
    w.onclose = () => {
      if(aire !== yo || w !== ws) return;
      parar(); yo.ok = false;
      if(fatal && !yo.alguna){ aire = null; salida.getVideoTracks()[0].stop(); return pintarVivo(razon, true); }
      pintarVivo((razon || "Se cortó la conexión con el servidor. ")+"Reintentando…", true);
      reintento = setTimeout(abrir, espera); espera = Math.min(espera*1.6, 15000);
    };
  };
  yo.parar = () => {
    aire = null; clearTimeout(reintento);
    parar(); try{ ws.close(1000); }catch(e){}
    salida.getVideoTracks()[0].stop(); pintarVivo("Transmisión terminada.");
  };
  abrir();
}

async function iniciarControl(){
  $("inicio").hidden = true; $("control").hidden = $("abajo").hidden = false;
  try{ const g = await dbLeer("programa"); if(g && Array.isArray(g.items)) P = g; }catch(e){}
  if(P.tv !== "slide") P.tv = "slide";
  compTV = Compositor($("prevTV"), $("vid"));
  compST = Compositor($("prog"), $("vid"), () => !!aire); // en vivo hay que producir cuadros siempre
  // Si el servidor también sirve esta página, la dirección ya se sabe.
  if(!A.srv) fetch("salud").then(r => r.json()).then(j => { if(j.pulpito){ A.srv = location.href.split(/[?#]/)[0].replace(/[^/]*$/, ""); $("aSrv").value = A.srv; guardar("ajustes", A); } }).catch(() => {});

  $("anadir").replaceChildren(...Object.entries(TIPOS).map(([k, t]) => h("button", {textContent:t, onclick:() => editar(k)})));
  pintarLista(); refrescar(); pintarEstado(); pintarVivo();
  for(const it of P.items) if(it.tipo === "biblia" && !it.vs.length) cargarBiblia().then(b => { Object.assign(it, buscarVersos(b, it.ref)); pintarLista(); }).catch(() => {});

  $("ant").onclick = () => mover(-1); $("sig").onclick = () => mover(1);
  addEventListener("keydown", e => {
    if($("dlg").open || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if(["ArrowRight","PageDown"].includes(e.key)){ e.preventDefault(); mover(1); }
    if(["ArrowLeft","PageUp"].includes(e.key)){ e.preventDefault(); mover(-1); }
  });
  $("tabs").onclick = e => {
    const t = e.target.dataset.t; if(!t) return;
    document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("sel", b === e.target));
    for(const n of ["Programa","Vivo","Ajustes"]) $("tab"+n).hidden = n !== t;
    scrollTo(0, 0);
  };
  $("conectar").onclick = pedirCodigo;
  $("cam").onclick = async () => {
    if(camara){ apagarCamara(); return pintarVivo("Prende la cámara primero."); }
    $("cam").disabled = true;
    try{ await prenderCamara(); await prenderMic(); noDormir(); pintarVivo("Todo listo para salir en vivo."); }
    catch(e){ if(camara) apagarCamara(); pintarVivo(mensajeCam(e), true); }
  };
  $("girar").onclick = async () => {
    const antes = lado; lado = lado === "user" ? "environment" : "user";
    try{ await prenderCamara(); }catch(e){ lado = antes; try{ await prenderCamara(); }catch(x){} pintarVivo(mensajeCam(e), true); }
  };
  $("mudo").onclick = () => { const m = audio.gan.gain.value > 0; audio.gan.gain.value = m ? 0 : 1; $("mudo").textContent = m ? "Activar sonido" : "Silenciar"; $("mudo").classList.toggle("sel", m); };
  $("mic").onchange = () => { if(camara) prenderMic($("mic").value).catch(e => pintarVivo(mensajeCam(e), true)); };
  setInterval(medir, 100);
  $("vivo").onclick = () => { if(!aire) transmitir(); else if(confirm("¿Terminar la transmisión?")) aire.parar(); };

  $("aTema").replaceChildren(...Object.entries(TEMAS).map(([k, t]) => h("option", {value:k, textContent:t[0]})));
  for(const [id, k] of Object.entries({aNombre:"nombre", aTema:"tema", aYTk:"ytk", aFBk:"fbk", aSrv:"srv", aPwd:"pwd"})){
    $(id).value = A[k]; $(id).onchange = () => { A[k] = $(id).value.trim(); guardar("ajustes", A); if(k === "tema" && slideActual){ slideActual.tema = A.tema; refrescar(); } if(k === "nombre") document.title = A.nombre || "Púlpito"; };
  }
  for(const [id, k] of [["aYT","yt"],["aFB","fb"]]){ $(id).checked = A[k]; $(id).onchange = () => { A[k] = $(id).checked; guardar("ajustes", A); }; }
  if(A.nombre) document.title = A.nombre;
  $("vaciar").onclick = () => { if(confirm("¿Quitar todo del programa?")){ P.items = []; P.item = null; pintarLista(); guardarP(); } };

  document.addEventListener("visibilitychange", () => {
    if(document.visibilityState !== "visible") return;
    noDormir(); if(audio) audio.ctx.resume(); if($("vid").srcObject) $("vid").play().catch(() => {}); redibujar();
  });
  addEventListener("beforeunload", e => { if(aire) e.preventDefault(); });

  const c = (new URLSearchParams(location.search).get("c") || "").toUpperCase(), g = leer("pantalla", null);
  if(/^[A-Z2-9]{6}$/.test(c)) usarCodigo(c); else if(g) usarCodigo(g);
}

$("aControl").onclick = iniciarControl;
$("aPantalla").onclick = iniciarPantalla;
if(new URLSearchParams(location.search).has("c")) iniciarControl();
