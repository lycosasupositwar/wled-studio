package server

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"sync"
)

type collabBoard struct {
	mu     sync.Mutex
	width  int
	height int
	buf    []byte
}

func (b *collabBoard) ensureSize(w, h int) {
	if w <= 0 {
		w = 16
	}
	if h <= 0 {
		h = 16
	}
	if b.width != w || b.height != h || len(b.buf) != w*h*3 {
		b.width = w
		b.height = h
		b.buf = make([]byte, w*h*3)
	}
}

func parseHexRGB(hex string) (byte, byte, byte) {
	h := strings.TrimPrefix(strings.TrimSpace(hex), "#")
	if len(h) != 6 {
		return 255, 255, 255
	}
	r, _ := strconv.ParseUint(h[0:2], 16, 8)
	g, _ := strconv.ParseUint(h[2:4], 16, 8)
	b, _ := strconv.ParseUint(h[4:6], 16, 8)
	return byte(r), byte(g), byte(b)
}

func (s *Server) handleCollabState(w http.ResponseWriter, r *http.Request) {
	cfg := s.store.Get()
	s.collab.mu.Lock()
	s.collab.ensureSize(cfg.Matrix.Width, cfg.Matrix.Height)
	data := base64.StdEncoding.EncodeToString(s.collab.buf)
	cw, ch := s.collab.width, s.collab.height
	s.collab.mu.Unlock()
	writeJSON(w, http.StatusOK, map[string]any{
		"width":  cw,
		"height": ch,
		"rgb":    data,
	})
}

func (s *Server) handleCollabPixel(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		X      int    `json:"x"`
		Y      int    `json:"y"`
		Color  string `json:"color"`
		Target string `json:"target"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	cfg := s.store.Get()
	rCol, gCol, bCol := parseHexRGB(body.Color)

	s.collab.mu.Lock()
	s.collab.ensureSize(cfg.Matrix.Width, cfg.Matrix.Height)
	if body.X >= 0 && body.X < s.collab.width && body.Y >= 0 && body.Y < s.collab.height {
		o := (body.Y*s.collab.width + body.X) * 3
		s.collab.buf[o] = rCol
		s.collab.buf[o+1] = gCol
		s.collab.buf[o+2] = bCol
	}
	frameCopy := make([]byte, len(s.collab.buf))
	copy(frameCopy, s.collab.buf)
	cw, ch := s.collab.width, s.collab.height
	s.collab.mu.Unlock()

	s.manager.StopTarget(body.Target)
	s.dispatcher.SendFrameTo(frameCopy, cw, ch, "collab", cfg, body.Target)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleCollabClear(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	cfg := s.store.Get()
	target := r.URL.Query().Get("target")
	s.collab.mu.Lock()
	s.collab.ensureSize(cfg.Matrix.Width, cfg.Matrix.Height)
	for i := range s.collab.buf {
		s.collab.buf[i] = 0
	}
	frameCopy := make([]byte, len(s.collab.buf))
	cw, ch := s.collab.width, s.collab.height
	s.collab.mu.Unlock()

	s.dispatcher.SendFrameTo(frameCopy, cw, ch, "collab", cfg, target)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// handleCollabPage serves a standalone ultra-fast mobile collaborative drawing pad at /draw.
func (s *Server) handleCollabPage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = w.Write([]byte(collabDrawHTML))
}

const collabDrawHTML = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>WLED Studio — Tableau Blanc Collaboratif</title>
<style>
  body{margin:0;background:#0b1020;color:#f8fafc;font-family:system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;min-height:100vh;padding:14px;box-sizing:border-box;gap:12px}
  h1{font-size:18px;margin:0;display:flex;align-items:center;gap:8px}
  canvas{width:min(92vw,420px);height:min(92vw,420px);background:#000;border-radius:14px;border:2px solid rgba(139,92,246,.5);touch-action:none;image-rendering:pixelated;box-shadow:0 12px 32px rgba(0,0,0,.5)}
  .bar{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;align-items:center}
  .sw{width:30px;height:30px;border-radius:50%;border:2px solid rgba(255,255,255,.3);cursor:pointer}
  .sw.on{border-color:#fff;transform:scale(1.15)}
  button{background:rgba(255,255,255,.1);color:#fff;border:1px solid rgba(255,255,255,.2);border-radius:10px;padding:8px 14px;font-weight:600;cursor:pointer}
</style>
</head>
<body>
  <h1>🖌️ Dessin Collaboratif WLED Live <span id="st" style="font-size:12px;font-weight:600;color:#94a3b8;">● Synchro…</span></h1>
  <canvas id="c" width="320" height="320"></canvas>
  <div class="bar" id="pal">
    <input type="color" id="col" value="#22d3ee" style="width:36px;height:36px;border:none;background:none"/>
    <button id="clr">✨ Effacer tout</button>
  </div>
<script>
const c=document.getElementById('c'),ctx=c.getContext('2d');
let W=16,H=16,rgb=new Uint8Array(16*16*3),color='#22d3ee',down=false;
const pal=['#ef4444','#f97316','#facc15','#22c55e','#06b6d4','#3b82f6','#a855f7','#ec4899','#ffffff','#000000'];
const palEl=document.getElementById('pal');
pal.forEach(h=>{const b=document.createElement('div');b.className='sw';b.style.background=h;b.onclick=()=>{color=h;document.getElementById('col').value=h};palEl.prepend(b)});
document.getElementById('col').oninput=e=>color=e.target.value;
document.getElementById('clr').onclick=()=>{if(confirm('Effacer tout le tableau collaboratif pour tous les participants ?'))fetch('api/collab/clear',{method:'POST'}).then(sync);};
function draw(){
  const cw=c.width/W,ch=c.height/H;
  ctx.fillStyle='#05070e';ctx.fillRect(0,0,c.width,c.height);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const o=(y*W+x)*3;
    ctx.fillStyle='rgb('+rgb[o]+','+rgb[o+1]+','+rgb[o+2]+')';
    ctx.fillRect(x*cw+1,y*ch+1,cw-2,ch-2);
  }
}
async function sync(){
  try{
    const r=await fetch('api/collab/state');const j=await r.json();
    W=j.width;H=j.height;
    const bin=atob(j.rgb);rgb=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++)rgb[i]=bin.charCodeAt(i);
    draw();
    const st=document.getElementById('st');if(st){st.textContent='● Synchronisé';st.style.color='#35c98a';}
  }catch{const st=document.getElementById('st');if(st){st.textContent='● Hors-ligne';st.style.color='#f06b75';}}
}
function paint(e){
  const rect=c.getBoundingClientRect();
  const pt=e.touches?e.touches[0]:e;
  const x=Math.floor(((pt.clientX-rect.left)/rect.width)*W);
  const y=Math.floor(((pt.clientY-rect.top)/rect.height)*H);
  if(x<0||y<0||x>=W||y>=H)return;
  const o=(y*W+x)*3;
  rgb[o]=parseInt(color.slice(1,3),16);rgb[o+1]=parseInt(color.slice(3,5),16);rgb[o+2]=parseInt(color.slice(5,7),16);
  draw();
  fetch('api/collab/pixel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({x,y,color})});
}
c.onpointerdown=e=>{down=true;paint(e)};c.onpointermove=e=>{if(down)paint(e)};window.onpointerup=()=>down=false;
sync();setInterval(sync,900);
</script>
</body>
</html>`
