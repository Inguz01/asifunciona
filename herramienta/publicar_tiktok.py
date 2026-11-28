#!/usr/bin/env python3
"""Publica un video en TikTok con la Content Posting API (camino A).

Uso:
  publicar_tiktok.py enlace                 # imprime el enlace para que el titular autorice la app
  publicar_tiktok.py canjear CODIGO         # cambia el código de un solo uso por tokens
  publicar_tiktok.py cuenta                 # muestra el nombre de la cuenta conectada (prueba)
  publicar_tiktok.py subir final.mp4 copy.txt --modo borrador|directo [--privacidad SELF_ONLY|PUBLIC_TO_EVERYONE]
  publicar_tiktok.py estado PUBLISH_ID

- "borrador": sube el video a la bandeja de TikTok del titular (video.upload); él lo publica desde la app.
- "directo": lo publica directamente (video.publish). Mientras la app no esté auditada, TikTok solo
  permite SELF_ONLY (privado). Solo se usa DESPUÉS del "Aprobar" de Andrés.

Necesita las variables de entorno TIKTOK_CLIENT_KEY y TIKTOK_CLIENT_SECRET. Los tokens se guardan en
TIKTOK_TOKENS (por defecto /mnt/project-files/.secretos/tiktok.json, permisos 600) y nunca se imprimen.
"""
import argparse, json, os, secrets, sys, time, urllib.parse, urllib.request, urllib.error

API = "https://open.tiktokapis.com"
REDIRECT = "https://inguz01.github.io/asifunciona/callback.html"
SCOPES = "user.info.basic,video.upload,video.publish"
TOKENS = os.environ.get("TIKTOK_TOKENS", "/mnt/project-files/.secretos/tiktok.json")


def cred(nombre):
    v = os.environ.get(nombre)
    if not v:
        sys.exit(f"Falta la variable de entorno {nombre}.")
    return v


def http(metodo, url, datos=None, cabeceras=None, crudo=None):
    cab = dict(cabeceras or {})
    cuerpo = crudo
    if datos is not None and crudo is None:
        if cab.get("Content-Type") == "application/x-www-form-urlencoded":
            cuerpo = urllib.parse.urlencode(datos).encode()
        else:
            cab.setdefault("Content-Type", "application/json; charset=UTF-8")
            cuerpo = json.dumps(datos).encode()
    req = urllib.request.Request(url, data=cuerpo, headers=cab, method=metodo)
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            txt = r.read().decode() or "{}"
            return r.status, json.loads(txt) if txt.strip().startswith("{") else {"raw": txt}
    except urllib.error.HTTPError as e:
        txt = e.read().decode()
        try:
            return e.code, json.loads(txt)
        except ValueError:
            return e.code, {"raw": txt[:500]}


def guardar(tok):
    os.makedirs(os.path.dirname(TOKENS), exist_ok=True)
    tok["obtenido"] = int(time.time())
    with open(TOKENS, "w") as f:
        json.dump(tok, f)
    os.chmod(TOKENS, 0o600)


def pedir_token(datos):
    datos.update(client_key=cred("TIKTOK_CLIENT_KEY"), client_secret=cred("TIKTOK_CLIENT_SECRET"))
    st, r = http("POST", f"{API}/v2/oauth/token/", datos,
                 {"Content-Type": "application/x-www-form-urlencoded"})
    if st != 200 or "access_token" not in r:
        sys.exit(f"TikTok rechazó el token ({st}): {r.get('error')} {r.get('error_description', '')}")
    guardar(r)
    return r


def token():
    if not os.path.exists(TOKENS):
        sys.exit("No hay cuenta conectada. Corre primero 'enlace' y 'canjear'.")
    tok = json.load(open(TOKENS))
    if time.time() > tok["obtenido"] + tok.get("expires_in", 0) - 600:
        tok = pedir_token({"grant_type": "refresh_token", "refresh_token": tok["refresh_token"]})
    return tok["access_token"]


def api(ruta, datos=None):
    st, r = http("POST" if datos is not None else "GET", f"{API}{ruta}", datos,
                 {"Authorization": f"Bearer {token()}"})
    err = r.get("error", {})
    if isinstance(err, dict) and err.get("code") == "unaudited_client_can_only_post_to_private_accounts":
        sys.exit("TikTok: sin auditoría, 'directo' solo funciona si la cuenta es privada. Usa --modo borrador.")
    if st != 200 or (isinstance(err, dict) and err.get("code") not in (None, "ok")):
        sys.exit(f"Error de TikTok en {ruta} ({st}): {json.dumps(err, ensure_ascii=False)}")
    return r.get("data", {})


def cmd_enlace(_):
    q = urllib.parse.urlencode({"client_key": cred("TIKTOK_CLIENT_KEY"), "scope": SCOPES,
                                "response_type": "code", "redirect_uri": REDIRECT,
                                "state": secrets.token_urlsafe(8)})
    print(f"https://www.tiktok.com/v2/auth/authorize/?{q}")


def cmd_canjear(a):
    r = pedir_token({"grant_type": "authorization_code", "code": a.codigo, "redirect_uri": REDIRECT})
    print(f"Cuenta conectada. Permisos: {r.get('scope')}. El refresh token dura {r.get('refresh_expires_in', 0)//86400} días.")


def cmd_cuenta(_):
    d = api("/v2/user/info/?fields=open_id,display_name,avatar_url")
    print("Cuenta:", d.get("user", {}).get("display_name"))


def cmd_subir(a):
    tam = os.path.getsize(a.video)
    if tam > 64 * 1024 * 1024:
        sys.exit("El video pesa más de 64 MB; hay que partirlo en trozos (no implementado).")
    fuente = {"source": "FILE_UPLOAD", "video_size": tam, "chunk_size": tam, "total_chunk_count": 1}
    if a.modo == "directo":
        info = api("/v2/post/publish/creator_info/query/", {})
        niveles = info.get("privacy_level_options", [])
        if a.privacidad not in niveles:
            sys.exit(f"Privacidad {a.privacidad} no permitida ahora; TikTok ofrece: {niveles}")
        texto = open(a.copy, encoding="utf-8").read().strip()[:2200]
        d = api("/v2/post/publish/video/init/", {
            "post_info": {"title": texto, "privacy_level": a.privacidad, "disable_comment": False,
                          "disable_duet": False, "disable_stitch": False},
            "source_info": fuente})
    else:
        d = api("/v2/post/publish/inbox/video/init/", {"source_info": fuente})
    with open(a.video, "rb") as f:
        st, r = http("PUT", d["upload_url"], crudo=f.read(), cabeceras={
            "Content-Type": "video/mp4", "Content-Length": str(tam),
            "Content-Range": f"bytes 0-{tam-1}/{tam}"})
    if st not in (200, 201):
        sys.exit(f"Falló la subida ({st}): {r}")
    print("publish_id:", d["publish_id"])
    for _ in range(30):
        time.sleep(10)
        s = api("/v2/post/publish/status/fetch/", {"publish_id": d["publish_id"]})
        print("estado:", s.get("status"), s.get("fail_reason", ""))
        if s.get("status") in ("SEND_TO_USER_INBOX", "PUBLISH_COMPLETE", "FAILED"):
            break


def cmd_estado(a):
    print(json.dumps(api("/v2/post/publish/status/fetch/", {"publish_id": a.publish_id}), ensure_ascii=False))


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("enlace").set_defaults(f=cmd_enlace)
    c = sub.add_parser("canjear"); c.add_argument("codigo"); c.set_defaults(f=cmd_canjear)
    sub.add_parser("cuenta").set_defaults(f=cmd_cuenta)
    s = sub.add_parser("subir"); s.add_argument("video"); s.add_argument("copy")
    s.add_argument("--modo", choices=["borrador", "directo"], required=True)
    s.add_argument("--privacidad", default="SELF_ONLY"); s.set_defaults(f=cmd_subir)
    e = sub.add_parser("estado"); e.add_argument("publish_id"); e.set_defaults(f=cmd_estado)
    a = p.parse_args(); a.f(a)


if __name__ == "__main__":
    main()
