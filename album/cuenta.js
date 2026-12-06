'use strict';
// Cuentas del álbum (fase 2): entrar con Google y guardar el álbum en la nube (Supabase), sin librerías externas.
const Cuenta = (() => {
  const CFG = window.PAP_CUENTAS || {};
  const activo = !!(CFG.url && CFG.clave);
  const KS = 'pap-sesion-v1';
  let ses = null;
  try { ses = JSON.parse(localStorage.getItem(KS)); } catch (e) { ses = null; }
  const guardarSes = (s) => { ses = s; if (s) localStorage.setItem(KS, JSON.stringify(s)); else localStorage.removeItem(KS); };

  // Vuelta de Google: la sesión llega en el #hash. Se toma y se limpia antes de que el álbum lea su ruta.
  if (activo && /access_token=/.test(location.hash)) {
    const p = new URLSearchParams(location.hash.slice(1));
    guardarSes({ at: p.get('access_token'), rt: p.get('refresh_token'), exp: Date.now() / 1000 + Number(p.get('expires_in') || 3600) });
    history.replaceState(null, '', location.pathname + location.search);
  }
  if (activo && /error_description=/.test(location.hash)) history.replaceState(null, '', location.pathname);

  async function api(ruta, op = {}) {
    const h = { apikey: CFG.clave, 'Content-Type': 'application/json', ...(op.headers || {}) };
    if (op.auth !== false && ses) h.Authorization = 'Bearer ' + ses.at;
    const r = await fetch(CFG.url + ruta, { ...op, headers: h });
    if (!r.ok) throw new Error(ruta + ' ' + r.status);
    return r.status === 204 ? null : r.json().catch(() => null);
  }
  async function vigente() {
    if (!ses) return null;
    if (ses.exp - 60 > Date.now() / 1000) return ses;
    try {
      const r = await api('/auth/v1/token?grant_type=refresh_token', { method: 'POST', auth: false, body: JSON.stringify({ refresh_token: ses.rt }) });
      guardarSes({ at: r.access_token, rt: r.refresh_token, exp: Date.now() / 1000 + r.expires_in, u: ses.u });
      return ses;
    } catch (e) { guardarSes(null); return null; }
  }
  async function usuario() {
    if (!(await vigente())) return null;
    if (!ses.u) {
      const u = await api('/auth/v1/user');
      const md = u.user_metadata || {};
      ses.u = { id: u.id, nombre: (md.full_name || md.name || u.email || '').split(' ')[0], correo: u.email, foto: md.avatar_url || '' };
      guardarSes(ses);
    }
    return ses.u;
  }
  function entrar() {
    const vuelta = location.origin + location.pathname;
    location.href = `${CFG.url}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(vuelta)}`;
  }
  async function salir() {
    try { if (await vigente()) await api('/auth/v1/logout', { method: 'POST' }); } catch (e) { /* igual se cierra aquí */ }
    guardarSes(null);
  }
  // Une lo del celular con lo de la cuenta (ninguna lámina se pierde) y deja ambos iguales.
  async function sincronizar(local) {
    const u = await usuario(); if (!u) return local;
    const filas = await api(`/rest/v1/albumes?user_id=eq.${u.id}&select=laminas`);
    const nube = (filas && filas[0] && filas[0].laminas) || {};
    const todo = { ...nube };
    for (const [k, t] of Object.entries(local)) todo[k] = nube[k] ? Math.min(nube[k], t) : t;
    if (!filas.length || Object.keys(todo).length !== Object.keys(nube).length) await subir(todo);
    return todo;
  }
  async function subir(m) {
    const u = await usuario(); if (!u) return;
    await api('/rest/v1/albumes', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ user_id: u.id, laminas: m, actualizado: new Date().toISOString() }) });
  }
  return { activo, entrar, salir, usuario, sincronizar, subir };
})();
