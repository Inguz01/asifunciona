#!/usr/bin/env python3
"""Así Funciona Publicador: pantalla web local para publicar en TikTok (y grabar el demo de la auditoría).

Uso (en el computador de Andrés, con Python 3.9+; no necesita instalar nada):
  1. Define las variables de entorno TIKTOK_CLIENT_KEY y TIKTOK_CLIENT_SECRET (las del portal de TikTok).
  2. python3 herramientas/publicador_web.py
  3. Abre http://localhost:8765

Flujo: "Continue with TikTok" → autoriza → la página callback del sitio te devuelve aquí sola (o pegas el
código) → eliges video, texto, privacidad y opciones → "Post" o "Send to drafts".
Cumple la UX exigida por TikTok para Direct Post (Content Sharing Guidelines).
Los tokens se guardan en ~/.asifunciona/tiktok.json (o TIKTOK_TOKENS) y nunca se muestran.
"""
import json, os, secrets, sys, tempfile, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

os.environ.setdefault("TIKTOK_TOKENS", os.path.join(os.path.expanduser("~"), ".asifunciona", "tiktok.json"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import publicar_tiktok as tt  # noqa: E402

PUERTO = int(os.environ.get("PUERTO", "8765"))
ESTADOS = set()
VIDEOS = {}


class Error(Exception):
    pass


def llamar(f, *a):
    try:
        return f(*a)
    except SystemExit as e:
        t = str(e)
        if "cuenta es privada" in t:
            t = ("While this app is unaudited, TikTok only allows direct posting to private accounts. "
                 "Set the account to private or use 'Send to TikTok drafts'.")
        raise Error(t)


def auth_url():
    st = "local-" + secrets.token_urlsafe(8)
    ESTADOS.add(st)
    q = urllib.parse.urlencode({"client_key": tt.cred("TIKTOK_CLIENT_KEY"), "scope": tt.SCOPES,
                                "response_type": "code", "redirect_uri": tt.REDIRECT, "state": st})
    return f"https://www.tiktok.com/v2/auth/authorize/?{q}"


def canjear(code):
    llamar(tt.pedir_token, {"grant_type": "authorization_code", "code": code, "redirect_uri": tt.REDIRECT})


def creador():
    if not os.path.exists(tt.TOKENS):
        return {"connected": False}
    d = llamar(tt.api, "/v2/post/publish/creator_info/query/", {})
    d["connected"] = True
    return d


def publicar(b):
    ruta = VIDEOS.get(b.get("video_id"))
    if not ruta:
        raise Error("Video not found. Select it again.")
    tam = os.path.getsize(ruta)
    fuente = {"source": "FILE_UPLOAD", "video_size": tam, "chunk_size": tam, "total_chunk_count": 1}
    if b.get("mode") == "inbox":
        d = llamar(tt.api, "/v2/post/publish/inbox/video/init/", {"source_info": fuente})
    else:
        info = creador()
        if b.get("privacy_level") not in info.get("privacy_level_options", []):
            raise Error("Choose a privacy setting.")
        branded = bool(b.get("brand_content_toggle"))
        if branded and b["privacy_level"] == "SELF_ONLY":
            raise Error("Branded content can't be private.")
        d = llamar(tt.api, "/v2/post/publish/video/init/", {
            "post_info": {"title": b.get("title", "")[:2200], "privacy_level": b["privacy_level"],
                          "disable_comment": not b.get("allow_comment"),
                          "disable_duet": not b.get("allow_duet"),
                          "disable_stitch": not b.get("allow_stitch"),
                          "brand_content_toggle": branded,
                          "brand_organic_toggle": bool(b.get("brand_organic_toggle"))},
            "source_info": fuente})
    with open(ruta, "rb") as f:
        st, r = tt.http("PUT", d["upload_url"], crudo=f.read(), cabeceras={
            "Content-Type": "video/mp4", "Content-Length": str(tam),
            "Content-Range": f"bytes 0-{tam-1}/{tam}"})
    if st not in (200, 201):
        raise Error(f"Upload failed ({st}).")
    return {"publish_id": d["publish_id"]}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def enviar(self, cod, cuerpo, tipo="application/json"):
        datos = cuerpo if isinstance(cuerpo, bytes) else json.dumps(cuerpo).encode()
        self.send_response(cod)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(datos)))
        self.end_headers()
        self.wfile.write(datos)

    def ir(self, url):
        self.send_response(302)
        self.send_header("Location", url)
        self.end_headers()

    def cuerpo(self):
        n = int(self.headers.get("Content-Length", 0))
        return self.rfile.read(n)

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        q = dict(urllib.parse.parse_qsl(u.query))
        try:
            if u.path == "/":
                return self.enviar(200, PAGINA.encode(), "text/html; charset=utf-8")
            if u.path == "/login":
                return self.ir(auth_url())
            if u.path == "/callback":
                if q.get("state") not in ESTADOS:
                    raise Error("Invalid login state. Try again.")
                ESTADOS.discard(q["state"])
                if q.get("error"):
                    raise Error(q.get("error_description") or q["error"])
                canjear(q["code"])
                return self.ir("/")
            if u.path == "/api/creator":
                return self.enviar(200, creador())
            if u.path == "/api/status":
                return self.enviar(200, llamar(tt.api, "/v2/post/publish/status/fetch/",
                                               {"publish_id": q["id"]}))
            self.enviar(404, {"error": "not found"})
        except Error as e:
            if u.path == "/callback":
                return self.ir("/?error=" + urllib.parse.quote(str(e)))
            self.enviar(400, {"error": str(e)})

    def do_POST(self):
        u = urllib.parse.urlparse(self.path)
        try:
            if u.path == "/api/code":
                canjear(json.loads(self.cuerpo())["code"].strip())
                return self.enviar(200, {"ok": True})
            if u.path == "/api/video":
                fd, ruta = tempfile.mkstemp(suffix=".mp4")
                with os.fdopen(fd, "wb") as f:
                    f.write(self.cuerpo())
                vid = secrets.token_hex(6)
                VIDEOS[vid] = ruta
                return self.enviar(200, {"video_id": vid})
            if u.path == "/api/publish":
                return self.enviar(200, publicar(json.loads(self.cuerpo())))
            if u.path == "/api/logout":
                if os.path.exists(tt.TOKENS):
                    os.remove(tt.TOKENS)
                return self.enviar(200, {"ok": True})
            self.enviar(404, {"error": "not found"})
        except Error as e:
            self.enviar(400, {"error": str(e)})


PAGINA = r"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Así Funciona Publisher</title>
<style>
:root{--a:#ff5a36;--b:#1b1b2f;--g:#6b6b80;--l:#ececf2}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif;background:#f6f6fa;color:var(--b)}
header{background:var(--b);color:#fff;padding:14px 20px;display:flex;align-items:center;gap:12px}
header b{color:var(--a)}main{max-width:900px;margin:24px auto;padding:0 16px}
.card{background:#fff;border-radius:14px;padding:20px;box-shadow:0 1px 3px #0001;margin-bottom:16px}
.btn{border:0;border-radius:10px;padding:12px 20px;font-size:16px;cursor:pointer;background:var(--a);color:#fff}
.btn.sec{background:var(--l);color:var(--b)}.btn:disabled{opacity:.4;cursor:not-allowed}
.who{display:flex;align-items:center;gap:12px}.who img{width:48px;height:48px;border-radius:50%}
.grid{display:grid;grid-template-columns:260px 1fr;gap:20px}@media(max-width:700px){.grid{grid-template-columns:1fr}}
video{width:100%;border-radius:12px;background:#000;aspect-ratio:9/16;object-fit:contain}
label.f{display:block;font-weight:600;margin:14px 0 6px}textarea,select,input[type=text]{width:100%;padding:10px;border:1px solid #ccd;border-radius:8px;font:inherit}
.row{display:flex;align-items:center;gap:8px;margin:6px 0}.hint{color:var(--g);font-size:14px}
.sw{display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--l)}
.err{color:#c62828}.ok{color:#2e7d32}.legal{font-size:14px;color:var(--g);margin:16px 0}
.legal a{color:var(--b)}.sub{margin-left:12px;padding-left:12px;border-left:3px solid var(--l)}
</style></head><body>
<header><b>Así Funciona</b> Publisher<span style="margin-left:auto" id="hdr"></span></header>
<main>
<div id="msg"></div>
<section class="card" id="login" hidden>
  <h2>Connect your TikTok account</h2>
  <p class="hint">This internal tool publishes the channel's educational videos to your TikTok account.</p>
  <a class="btn" href="/login">Continue with TikTok</a>
  <details style="margin-top:16px"><summary class="hint">Have a one-time code?</summary>
  <div class="row"><input type="text" id="code" placeholder="Paste the code"><button class="btn sec" onclick="sendCode()">Connect</button></div></details>
</section>
<section id="app" hidden>
  <div class="card who" id="who"></div>
  <div class="card grid">
    <div><video id="prev" controls playsinline></video>
      <input type="file" id="file" accept="video/mp4" style="margin-top:10px">
      <p class="hint" id="dur"></p></div>
    <div>
      <label class="f" for="title">Caption</label>
      <textarea id="title" rows="5" maxlength="2200"></textarea>
      <label class="f" for="priv">Who can view this video</label>
      <select id="priv"><option value="" selected disabled>Select privacy…</option></select>
      <label class="f">Allow users to</label>
      <div class="row"><input type="checkbox" id="c_comment"><label for="c_comment">Comment</label></div>
      <div class="row"><input type="checkbox" id="c_duet"><label for="c_duet">Duet</label></div>
      <div class="row"><input type="checkbox" id="c_stitch"><label for="c_stitch">Stitch</label></div>
      <div class="sw"><div><b>Disclose video content</b><div class="hint">Turn on to disclose that this video promotes goods or services in exchange for something of value.</div></div>
        <input type="checkbox" id="disc"></div>
      <div id="discbox" class="sub" hidden>
        <div class="row"><input type="checkbox" id="own"><label for="own"><b>Your brand</b> · You are promoting yourself or your own business.</label></div>
        <div class="row"><input type="checkbox" id="brand"><label for="brand"><b>Branded content</b> · You are promoting another brand or a third party.</label></div>
        <p class="hint" id="discnote"></p>
      </div>
      <p class="legal" id="legal"></p>
      <div class="row">
        <button class="btn" id="post" disabled>Post</button>
        <button class="btn sec" id="draft" disabled>Send to TikTok drafts</button>
      </div>
      <p id="st"></p>
    </div>
  </div>
</section>
</main>
<script>
const $=id=>document.getElementById(id);let C=null,VID=null,DUR=0,busy=false;
const PN={PUBLIC_TO_EVERYONE:'Everyone',MUTUAL_FOLLOW_FRIENDS:'Friends',FOLLOWER_OF_CREATOR:'Followers',SELF_ONLY:'Only me'};
function msg(t,c){$('msg').innerHTML=t?`<div class="card ${c||'err'}"></div>`:'';if(t)$('msg').firstChild.textContent=t;}
async function j(u,o){const r=await fetch(u,o);const d=await r.json();if(!r.ok)throw new Error(d.error||'Error');return d;}
async function load(){
  const e=new URLSearchParams(location.search).get('error');if(e)msg(e);
  try{C=await j('/api/creator');}catch(x){msg(x.message);C={connected:false};}
  $('login').hidden=C.connected;$('app').hidden=!C.connected;
  if(!C.connected){$('hdr').textContent='';return;}
  $('hdr').innerHTML='<button class="btn sec" onclick="logout()">Disconnect</button>';
  $('who').innerHTML='<img alt=""><div><div class="hint">Posting to</div><b id="nick"></b> <span class="hint" id="un"></span></div>';
  $('who').querySelector('img').src=C.creator_avatar_url||'';$('nick').textContent=C.creator_nickname||'';$('un').textContent='@'+(C.creator_username||'');
  const s=$('priv');for(const p of C.privacy_level_options||[]){const o=document.createElement('option');o.value=p;o.textContent=PN[p]||p;s.appendChild(o);}
  for(const [k,d] of [['comment','comment_disabled'],['duet','duet_disabled'],['stitch','stitch_disabled']]){
    if(C[d]){$('c_'+k).disabled=true;$('c_'+k).parentElement.title='Disabled in your TikTok settings';}}
  upd();
}
async function sendCode(){try{await j('/api/code',{method:'POST',body:JSON.stringify({code:$('code').value})});location.href='/';}catch(x){msg(x.message);}}
async function logout(){await j('/api/logout',{method:'POST'});location.href='/';}
$('file').onchange=async()=>{const f=$('file').files[0];if(!f)return;$('prev').src=URL.createObjectURL(f);VID=null;upd();
  $('st').textContent='Preparing video…';try{VID=(await j('/api/video',{method:'POST',body:f})).video_id;$('st').textContent='';}catch(x){$('st').textContent=x.message;}upd();};
$('prev').onloadedmetadata=()=>{DUR=$('prev').duration;upd();};
for(const id of ['priv','disc','own','brand','title'])$(id).oninput=upd;
function upd(){
  const disc=$('disc').checked,own=$('own').checked,br=$('brand').checked,max=C&&C.max_video_post_duration_sec;
  $('discbox').hidden=!disc;
  const so=[...$('priv').options].find(o=>o.value==='SELF_ONLY');
  if(so){so.disabled=disc&&br;so.textContent=disc&&br?'Only me (branded content visibility cannot be set to private)':'Only me';if(so.disabled&&$('priv').value==='SELF_ONLY')$('priv').value='';}
  $('discnote').textContent=!disc?'':br?"Your video will be labeled as 'Paid partnership'.":own?"Your video will be labeled as 'Promotional content'.":'You need to indicate if your content promotes yourself, a third party, or both.';
  $('legal').innerHTML=disc&&br?"By posting, you agree to TikTok's <a href='https://www.tiktok.com/legal/page/global/bc-policy/en' target='_blank'>Branded Content Policy</a> and <a href='https://www.tiktok.com/legal/page/global/music-usage-confirmation/en' target='_blank'>Music Usage Confirmation</a>.":"By posting, you agree to TikTok's <a href='https://www.tiktok.com/legal/page/global/music-usage-confirmation/en' target='_blank'>Music Usage Confirmation</a>.";
  let tooLong=max&&DUR&&DUR>max;$('dur').textContent=DUR?`Duration ${Math.round(DUR)} s`+(max?` · max allowed ${max} s`:''):'';$('dur').className=tooLong?'err':'hint';
  const ready=VID&&!tooLong&&!busy;
  $('post').disabled=!(ready&&$('priv').value&&(!disc||own||br));$('draft').disabled=!ready;
}
async function go(mode){busy=true;upd();$('st').className='';$('st').textContent='Uploading to TikTok…';
  try{const r=await j('/api/publish',{method:'POST',body:JSON.stringify({mode,video_id:VID,title:$('title').value,privacy_level:$('priv').value,
    allow_comment:$('c_comment').checked,allow_duet:$('c_duet').checked,allow_stitch:$('c_stitch').checked,
    brand_organic_toggle:$('disc').checked&&$('own').checked,brand_content_toggle:$('disc').checked&&$('brand').checked})});
    poll(r.publish_id,mode);}catch(x){$('st').className='err';$('st').textContent=x.message;busy=false;upd();}}
async function poll(id,mode){
  for(let i=0;i<60;i++){await new Promise(r=>setTimeout(r,4000));let s;try{s=await j('/api/status?id='+encodeURIComponent(id));}catch(x){continue;}
    if(s.status==='PUBLISH_COMPLETE'){$('st').className='ok';$('st').textContent='Posted. It may take a few minutes for the video to appear on your profile.';break;}
    if(s.status==='SEND_TO_USER_INBOX'){$('st').className='ok';$('st').textContent='Sent to your TikTok inbox. Open TikTok to review and post it.';break;}
    if(s.status==='FAILED'){$('st').className='err';$('st').textContent='TikTok could not process the video: '+(s.fail_reason||'');break;}
    $('st').textContent=(mode==='inbox'?'Sending to drafts… ':'Processing… ')+'it may take a few minutes.';}
  busy=false;upd();}
$('post').onclick=()=>go('direct');$('draft').onclick=()=>go('inbox');
load();
</script></body></html>"""


if __name__ == "__main__":
    tt.cred("TIKTOK_CLIENT_KEY"); tt.cred("TIKTOK_CLIENT_SECRET")
    print(f"Así Funciona Publicador: abre http://localhost:{PUERTO}  (Ctrl+C para salir)")
    ThreadingHTTPServer(("127.0.0.1", PUERTO), H).serve_forever()
