'use strict';
// Álbum virtual Pueblo a Pueblo — fase 1: el avance se guarda en este celular (sin cuentas).
const CLAVE = 'pap-album-v1';
const $ = (s, el = document) => el.querySelector(s);
const vista = $('#vista');
let A = null;            // datos/album.json
let RESENAS = {};
const cacheDep = {};
let pedirInstalar = null;

const mias = () => { try { return JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch (e) { return {}; } };
const guardar = (m) => {
  localStorage.setItem(CLAVE, JSON.stringify(m));
  if (Cuenta.activo) Cuenta.subir(m).catch(() => { pendienteSubir = true; });
};
let pendienteSubir = false;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => n.toLocaleString('es-CO');

async function json(url) { const r = await fetch(url); if (!r.ok) throw new Error(url); return r.json(); }
async function depto(c) { return cacheDep[c] || (cacheDep[c] = await json(`datos/d/${c}.json`)); }

function cuentaDepto(c) {
  const m = mias();
  return Object.keys(m).filter((k) => k.slice(0, 2) === c).length;
}
function dispDepto(c) { return Object.keys(A.laminas).filter((k) => k.slice(0, 2) === c).length; }

// Cada departamento tiene su color: empieza suave (pastel) y se vuelve fuerte a medida que se llena.
const COLORES = {'05':'#2e9d4f','08':'#e53935','11':'#8e24aa','13':'#f9a825','15':'#1e88e5','17':'#00897b','18':'#7cb342','19':'#5e35b1','20':'#fb8c00','23':'#43a047','25':'#c0ca33','27':'#00acc1','41':'#d81b60','44':'#ff7043','47':'#3949ab','50':'#8bc34a','52':'#6d4c41','54':'#f4511e','63':'#26a69a','66':'#ec407a','68':'#ab47bc','70':'#039be5','73':'#ffb300','76':'#e91e63','81':'#9ccc65','85':'#ffa726','86':'#66bb6a','88':'#29b6f6','91':'#2e7d32','94':'#00838f','95':'#558b2f','97':'#00695c','99':'#ef6c00'};
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function colorDep(c, f) {
  const base = rgb(COLORES[c] || '#f0b400');
  const t = 0.18 + 0.82 * Math.min(1, f);  // 18 % de intensidad vacío, 100 % lleno
  return `rgb(${base.map((v) => Math.round(255 + (v - 255) * t)).join(',')})`;
}
const pctTxt = (f) => (f > 0 && f < 0.01 ? '<1' : Math.round(f * 100)) + ' %';
function barra(t, sub, atras) {
  $('#tit').textContent = t; $('#sub').textContent = sub; $('#atras').hidden = !atras;
}

// ---------- Inicio ----------
function inicio() {
  barra('Álbum Pueblo a Pueblo', 'Colombia, municipio por municipio', false);
  const m = mias();
  const total = A.deptos.reduce((s, d) => s + d.total, 0);
  const tengo = Object.keys(m).length;
  const disp = Object.keys(A.laminas).length;
  const pct = (tengo / total) * 100;
  const deps = A.deptos.map((d) => ({ ...d, tengo: cuentaDepto(d.c), disp: dispDepto(d.c) }));
  const paths = deps.map((d) => {
    const f = d.tengo / d.total;
    const tip = `<title>${esc(d.n)}: ${pctTxt(f)}</title>`;
    if (d.inset) return `<g class="dp ins" data-c="88" style="--c:${colorDep(d.c, f)}"><rect x="4" y="4" width="76" height="134" rx="6"></rect><path d="${d.d}"></path>${tip}<text x="42" y="132" class="sa">San Andrés</text></g>`;
    return `<path class="dp" data-c="${d.c}" style="fill:${colorDep(d.c, f)}" d="${d.d}">${tip}</path>`;
  }).join('');
  // El porcentaje de cada departamento NO se pinta fijo (se ve cargado): aparece al pasar el mouse o al mantener el dedo encima.
  const etiquetas = '<g id="tipmap" style="display:none"><rect rx="7"></rect><text></text></g>';
  const rot = A.rot.map((r) => `<text class="${r.cl}" x="${r.x}" y="${r.y}">${esc(r.t)}</text>`).join('');
  const fpais = tengo / total;
  const abiertos = deps.filter((d) => d.disp > 0);
  const pronto = deps.filter((d) => d.disp === 0).sort((a, b) => a.n.localeCompare(b.n, 'es'));
  const tarjeta = (d) => `<button class="dep ${d.disp ? '' : 'pronto'}" data-c="${d.c}"><b>${esc(d.n)}${d.disp ? '' : ''}</b>
    <span>${d.tengo} de ${d.total}</span>
    <div class="barrita"><i style="width:${(d.tengo / d.total) * 100}%"></i></div></button>`;
  vista.innerHTML = `
  <section class="tarjeta">
    <div class="total"><div class="num">${fmt(tengo)} <small>de ${fmt(total)} láminas</small></div></div>
    <div class="barrita"><i style="width:${Math.max(pct, tengo ? 1 : 0)}%"></i></div>
    <p class="ayuda">Cada video de Pueblo a Pueblo trae un <b>código de sobre</b> al final.</p>
  </section>
  <div id="cuenta"></div>
  <div id="inst"></div>
  <section class="tarjeta mapa-col">
    <svg class="mapa" viewBox="${A.vb}" role="img" aria-label="Mapa de Colombia por departamentos"><rect class="mar" width="100%" height="100%"></rect><path class="vec" d="${A.ctx}"></path>${rot}${paths}${etiquetas}</svg>
    <div class="pais"><div class="anillo" style="--p:${Math.max(fpais * 100, tengo ? 1 : 0)}"><b>${pctTxt(fpais)}</b></div><span>de Colombia</span></div>
  </section>
  <h2>La chiva ya pasó por aquí</h2>
  <div class="lista">${abiertos.map(tarjeta).join('')}</div>
  <h2>Próximamente</h2>
  <div class="lista">${pronto.map(tarjeta).join('')}</div>
  <p class="aviso">Tu álbum se guarda en este celular. Si borras los datos del navegador, se borra el álbum.<br>
  <a href="../privacidad.html">Privacidad</a> · Pueblo a Pueblo</p>`;
  vista.querySelectorAll('.lista [data-c]').forEach((el) => el.addEventListener('click', () => { location.hash = 'd/' + el.dataset.c; }));
  tipMapa(deps);
  pintarCuenta();
  pintarInstalar();
}

// ---------- Departamento ----------
async function verDepto(c) {
  const info = A.deptos.find((d) => d.c === c);
  if (!info) { location.hash = ''; return; }
  barra(info.n, `${cuentaDepto(c)} de ${info.total} láminas`, true);
  vista.innerHTML = '<p class="ayuda">Cargando…</p>';
  const D = await depto(c);
  const m = mias();
  const tengo = cuentaDepto(c);
  const res = RESENAS[c];
  const vbw = +D.vb.split(' ')[2];
  const fs = Math.max(8, Math.min(16, vbw / (D.m.length > 60 ? 70 : 45)));
  const mapa = D.m.map((x) => {
    const cl = m[x.c] ? 'mia' : A.laminas[x.c] ? 'disp' : '';
    return `<path class="mp ${cl}" id="p${x.c}" d="${x.d}"><title>${x.num}. ${esc(x.n)}</title></path>`;
  }).join('') + D.m.map((x) => `<text class="nm${m[x.c] ? ' mia' : ''}" x="${x.lx}" y="${x.ly}" style="font-size:${fs}px">${x.num}</text>`).join('');
  const lams = D.m.map((x) => {
    const cap = info.cap === x.c ? '<span class="cap" title="Capital">⭐</span>' : '';
    if (m[x.c]) {
      return `<button class="lam mia" data-m="${x.c}"><img src="laminas/${x.c}.jpg" alt="${x.num}. ${esc(x.n)}" loading="lazy"></button>`;
    }
    const cl = A.laminas[x.c] ? 'disp' : '';
    return `<button class="lam ${cl}" data-m="${x.c}">${cap}<span class="n">${x.num}</span><span class="nom">${esc(x.n)}</span></button>`;
  }).join('');
  vista.innerHTML = `
  <section class="tarjeta">
    ${res ? `<p class="resena">${esc(res)}</p>` : ''}
    <div class="barrita"><i style="width:${(tengo / info.total) * 100}%"></i></div>
    <p class="ayuda"><b>${tengo}</b> de ${info.total}</p>
    <div class="botones">${tengo ? '<button class="bt" id="compartir">📤 Compartir mi avance</button>' : ''}</div>
  </section>
  <section class="tarjeta"><svg class="mapa dep" viewBox="${D.vb}" role="img" aria-label="Mapa de ${esc(info.n)}"><rect class="mar" width="100%" height="100%"></rect>${D.ctx ? `<path class="vec" d="${D.ctx}"></path>` : ''}${mapa}</svg></section>
  <div class="laminas">${lams}</div>`;
  vista.querySelectorAll('.lam').forEach((el) => el.addEventListener('click', () => verLamina(c, el.dataset.m)));
  vista.querySelectorAll('.mp').forEach((el) => el.addEventListener('click', () => verLamina(c, el.id.slice(1))));
  const bc = $('#compartir'); if (bc) bc.addEventListener('click', () => compartir(c));
  window.scrollTo(0, 0);
}

// Mapa de inicio: mouse encima = muestra nombre y %; en el celular, mantener el dedo = muestra; toque corto = abre el departamento.
function tipMapa(deps) {
  const svg = vista.querySelector('svg.mapa'); const tip = svg.querySelector('#tipmap');
  const r = tip.querySelector('rect'); const t = tip.querySelector('text');
  const por = Object.fromEntries(deps.map((d) => [d.c, d]));
  const mostrar = (c) => {
    const d = por[c]; if (!d) return;
    t.textContent = `${d.n} · ${pctTxt(d.tengo / d.total)}`;
    const x = d.inset ? 42 : d.lx; const y = d.inset ? 70 : d.ly;
    t.setAttribute('x', x); t.setAttribute('y', y); tip.style.display = '';
    const b = t.getBBox(); r.setAttribute('x', b.x - 7); r.setAttribute('y', b.y - 4); r.setAttribute('width', b.width + 14); r.setAttribute('height', b.height + 8);
    svg.appendChild(tip);
  };
  const ocultar = () => { tip.style.display = 'none'; };
  svg.querySelectorAll('.dp').forEach((el) => {
    const c = el.dataset.c; let ini = 0; let largo = false; let tm = null;
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') mostrar(c); });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') ocultar(); });
    el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; ini = Date.now(); largo = false; tm = setTimeout(() => { largo = true; mostrar(c); }, 350); });
    el.addEventListener('pointerup', () => { clearTimeout(tm); if (largo) setTimeout(ocultar, 1500); });
    el.addEventListener('pointercancel', () => { clearTimeout(tm); ocultar(); });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('click', () => { if (largo) { largo = false; return; } location.hash = 'd/' + c; });
  });
}

async function verLamina(c, mp) {
  const D = await depto(c);
  const x = D.m.find((y) => y.c === mp);
  const l = A.laminas[mp];
  const tengo = mias()[mp];
  document.querySelectorAll('.mp.sel').forEach((e) => e.classList.remove('sel'));
  const p = document.getElementById('p' + mp); if (p) p.classList.add('sel');
  if (tengo) {
    abrirModal(`<div class="sobre abre"><div class="carta" style="animation:none;transform:none"><img src="laminas/${mp}.jpg" alt="${x.num}. ${esc(x.n)}"></div></div>
      <div class="botones" style="justify-content:center"><a class="bt" href="${l.v}" target="_blank" rel="noopener">▶ Ver el video</a></div>`);
  } else if (l) {
    abrirModal(`<h3 id="mTit">${x.num}. ${esc(x.n)}</h3><p>Esta lámina ya salió. El código del sobre está al final del video de ${esc(x.n)}.</p>
      <div class="botones" style="justify-content:center"><a class="bt" href="${l.v}" target="_blank" rel="noopener">▶ Ver el video</a><button class="bt sec" id="aSobre">Ya tengo el código</button></div>`);
    $('#aSobre').addEventListener('click', () => abrirSobre());
  } else {
    abrirModal(`<h3 id="mTit">${x.num}. ${esc(x.n)}</h3><p>La chiva todavía no ha llegado a ${esc(x.n)}. Cuando salga su video, el código del sobre aparece al final.</p>
      <p>¿Eres de ${esc(x.n)}? Cuéntanoslo en los comentarios de nuestros videos.</p>`);
  }
}

// ---------- Sobres ----------
async function huella(codigo) {
  const limpio = codigo.normalize('NFD').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(A.sal + limpio));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function abrirSobre(pre = '') {
  abrirModal(`<h3 id="mTit">🎁 Abrir sobre</h3><p>Escribe el código que sale al final del video.</p>
    <form id="fSobre" autocomplete="off"><input class="campo" id="cod" placeholder="PUEBLO-XXXX" value="${esc(pre)}" autocapitalize="characters" spellcheck="false" enterkeyhint="go">
    <div class="err" id="err"></div><button class="bt" style="font-size:17px;padding:12px 28px">Abrir</button></form>`);
  const f = $('#fSobre');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = $('#cod').value.trim();
    if (!v) return;
    let mp = null;
    try { mp = A.sobres[await huella(v)]; } catch (err) { $('#err').textContent = 'Tu navegador no pudo revisar el código.'; return; }
    if (!mp) { $('#err').textContent = 'Ese código no existe. Revisa las letras y los números.'; return; }
    const m = mias();
    const repetida = !!m[mp];
    if (!repetida) { m[mp] = Date.now(); guardar(m); }
    const D = await depto(mp.slice(0, 2));
    const x = D.m.find((y) => y.c === mp);
    const dn = A.deptos.find((d) => d.c === mp.slice(0, 2)).n;
    abrirModal(`<div class="sobre" id="sb"><div class="paq"><img src="icono-192.png" alt="">SOBRE<br><small>Pueblo a Pueblo</small></div>
      <div class="carta"><img src="laminas/${mp}.jpg" alt="${x.num}. ${esc(x.n)}"></div></div>
      <h3 id="mTit">${repetida ? '¡Repetida! Ya la tenías' : `¡Pegaste ${esc(x.n)}!`}</h3>
      <p>${esc(dn)}: ${cuentaDepto(mp.slice(0, 2))} de ${A.deptos.find((d) => d.c === mp.slice(0, 2)).total} láminas.</p>
      <div class="botones" style="justify-content:center"><button class="bt" id="irD">Ver mi álbum de ${esc(dn)}</button></div>`);
    setTimeout(() => { const s = $('#sb'); if (s) s.classList.add('abre'); if (navigator.vibrate) navigator.vibrate(60); }, 1000);
    $('#irD').addEventListener('click', () => { cerrarModal(); const h = 'd/' + mp.slice(0, 2); if (location.hash === '#' + h) router(); else location.hash = h; });
    if (!repetida) setTimeout(router, 50);
  });
  setTimeout(() => $('#cod') && !pre && $('#cod').focus(), 50);
}

// ---------- Compartir ----------
async function compartir(c) {
  const info = A.deptos.find((d) => d.c === c);
  const D = await depto(c);
  const m = mias();
  const mis = D.m.filter((x) => m[x.c]);
  const W = 1080, H = 1600;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#f2e3c6'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#3b2a1a'; g.fillRect(0, 0, W, 230);
  g.fillStyle = '#fff'; g.font = '800 64px system-ui,sans-serif'; g.textAlign = 'center';
  g.fillText(`Mi álbum de ${info.n}`, W / 2, 105);
  g.fillStyle = '#ffd54a'; g.font = '800 54px system-ui,sans-serif';
  g.fillText(`${mis.length} de ${info.total} pueblos`, W / 2, 180);
  const cols = 4, pad = 40, gap = 20, cw = (W - pad * 2 - gap * (cols - 1)) / cols, ch = cw * 4 / 3;
  const max = Math.min(mis.length, 12);
  const imgs = await Promise.all(mis.slice(0, max).map((x) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = `laminas/${x.c}.jpg`; })));
  imgs.forEach((im, i) => {
    const x = pad + (i % cols) * (cw + gap), y = 270 + Math.floor(i / cols) * (ch + gap);
    if (im) g.drawImage(im, x, y, cw, ch);
  });
  g.fillStyle = '#3b2a1a'; g.font = '800 44px system-ui,sans-serif'; g.textAlign = 'center';
  g.fillText('¿Y tú cuántas llevas?', W / 2, H - 95);
  g.font = '600 32px system-ui,sans-serif'; g.fillText('Álbum Pueblo a Pueblo 🚌', W / 2, H - 45);
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
  const file = new File([blob], `album-${info.n}.png`, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], text: `Llevo ${mis.length} de ${info.total} pueblos de ${info.n} en mi álbum de Pueblo a Pueblo` }); } catch (e) { /* cancelado */ }
  } else {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  }
}

// ---------- Instalar ----------
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pedirInstalar = e; pintarInstalar(); });
function pintarInstalar() {
  const el = $('#inst'); if (!el || instalada()) return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (pedirInstalar) {
    el.innerHTML = '<section class="tarjeta instalar"><p><b>Tenlo como app.</b> Queda en tu pantalla de inicio, a un toque.</p><button class="bt" id="bInst">Instalar</button></section>';
    $('#bInst').addEventListener('click', async () => { pedirInstalar.prompt(); await pedirInstalar.userChoice; pedirInstalar = null; el.innerHTML = ''; });
  } else if (ios) {
    el.innerHTML = '<section class="tarjeta instalar"><p><b>Tenlo como app:</b> toca <b>Compartir</b> ⬆️ y luego <b>Agregar a inicio</b>.</p></section>';
  }
}

// ---------- Modal ----------
function abrirModal(html) { $('#mCont').innerHTML = html; $('#modal').hidden = false; }
function cerrarModal() { $('#modal').hidden = true; $('#mCont').innerHTML = ''; document.querySelectorAll('.mp.sel').forEach((e) => e.classList.remove('sel')); }
$('#cerrar').addEventListener('click', cerrarModal);
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') cerrarModal(); });
$('#btnSobre').addEventListener('click', () => abrirSobre());
$('#atras').addEventListener('click', () => { if (history.length > 1) history.back(); else location.hash = ''; });

// ---------- Cuenta (entrar con Google para no perder el álbum) ----------
async function pintarCuenta() {
  const el = $('#cuenta'); if (!el || !Cuenta.activo) return;
  let u = null; try { u = await Cuenta.usuario(); } catch (e) { u = null; }
  if (u) {
    el.innerHTML = `<section class="tarjeta cuenta"><div><b>Hola, ${esc(u.nombre || 'coleccionista')}</b><small>Tu álbum se guarda en tu cuenta y lo ves en cualquier celular.</small></div><button id="bSalir" class="btn-sec">Salir</button></section>`;
    $('#bSalir').addEventListener('click', async () => { if (!confirmar()) return; await Cuenta.salir(); localStorage.removeItem(CLAVE); router(); });
  } else {
    el.innerHTML = `<section class="tarjeta cuenta"><div><b>Guarda tu álbum</b><small>Entra con tu cuenta de Google para no perder tus láminas si cambias de celular.</small></div><button id="bEntrar" class="btn-google"><span>G</span> Entrar con Google</button></section>`;
    $('#bEntrar').addEventListener('click', () => Cuenta.entrar());
  }
}
const confirmar = () => true;  // al salir, el álbum sigue guardado en la cuenta; en este celular se limpia

// ---------- Rutas ----------
function router() {
  const h = location.hash.replace(/^#\/?/, '');
  if (h.startsWith('d/')) verDepto(h.slice(2)); else inicio();
}
window.addEventListener('hashchange', router);

(async function arrancar() {
  try {
    [A, RESENAS] = await Promise.all([json('datos/album.json'), json('datos/resenas.json').catch(() => ({}))]);
  } catch (e) { vista.innerHTML = '<p class="ayuda">No se pudo cargar el álbum. Revisa tu conexión e intenta de nuevo.</p>'; return; }
  router();
  if (Cuenta.activo) {
    try {
      const antes = JSON.stringify(mias());
      const todo = await Cuenta.sincronizar(mias());
      if (JSON.stringify(todo) !== antes) { localStorage.setItem(CLAVE, JSON.stringify(todo)); router(); }
    } catch (e) { /* sin señal: sigue con lo del celular */ }
  }
  const q = new URLSearchParams(location.search).get('codigo');
  if (q) { abrirSobre(q); history.replaceState(null, '', location.pathname + location.hash); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
