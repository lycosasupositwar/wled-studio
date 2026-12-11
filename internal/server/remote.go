package server

import "net/http"

// handleRemotePage serves an ultra-clean, zero-menu Wall Tablet / Guest Remote Control at /remote.
func (s *Server) handleRemotePage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = w.Write([]byte(remoteWallHTML))
}

const remoteWallHTML = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>WLED Studio — Télécommande Murale</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;background:#090d1a;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;padding:18px;max-width:680px;margin-inline:auto;display:flex;flex-direction:column;gap:16px}
  .top{display:flex;justify-content:space-between;align-items:center}
  h1{font-size:20px;margin:0}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:12px}
  .pad{border:none;border-radius:16px;padding:20px 12px;font-size:15px;font-weight:700;color:#fff;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:6px;box-shadow:0 8px 22px rgba(0,0,0,.35);transition:transform .12s}
  .pad:active{transform:scale(.95)}
  .card{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:14px}
  input[type=range]{width:100%;accent-color:#8b5cf6;height:10px}
  .sec{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#94a3b8;margin-bottom:8px;font-weight:700}
</style>
</head>
<body>
  <div class="top">
    <h1>🎛️ WLED Télécommande</h1>
    <button class="pad" style="padding:10px 16px;background:#ef4444;border-radius:12px;font-size:13px" onclick="post('api/blackout')">🌑 Éteindre</button>
  </div>

  <div class="card">
    <div class="sec">Luminosité globale : <span id="bval">100%</span></div>
    <input type="range" id="bri" min="5" max="100" value="100"/>
  </div>

  <div>
    <div class="sec">Ambiances rapides</div>
    <div class="grid">
      <button class="pad" style="background:linear-gradient(135deg,#ea580c,#dc2626)" onclick="fx('fire')">🔥<span>Feu</span></button>
      <button class="pad" style="background:linear-gradient(135deg,#0284c7,#06b6d4)" onclick="post('api/clock/style',{style:'digital',color:'#22d3ee'})">🕒<span>Horloge</span></button>
      <button class="pad" style="background:linear-gradient(135deg,#0d9488,#0284c7)" onclick="post('api/zen/start',{mode:'aquarium'})">🐠<span>Aquarium</span></button>
      <button class="pad" style="background:linear-gradient(135deg,#7c3aed,#10b981)" onclick="post('api/zen/start',{mode:'aurora'})">🌌<span>Aurores</span></button>
      <button class="pad" style="background:linear-gradient(135deg,#db2777,#f59e0b)" onclick="post('api/autovj/start',{intervalSec:20})">🎲<span>Auto-VJ</span></button>
      <button class="pad" style="background:linear-gradient(135deg,#2563eb,#6366f1)" onclick="post('api/breathing/start',{inhale:5,exhale:5})">🧘<span>Respiration</span></button>
    </div>
  </div>

  <div id="scenes-wrap" style="display:none">
    <div class="sec">Mes Scènes &amp; Boutons</div>
    <div class="grid" id="custom-grid"></div>
  </div>

<script>
const post=(u,b)=>fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:b?JSON.stringify(b):undefined});
const fx=(e)=>post('api/effect/start',{effect:e,params:{speed:1,scale:1}});
let cfg=null;
async function init(){
  try{
    cfg=await (await fetch('api/config')).json();
    const h1=document.querySelector('h1');
    if(h1)h1.innerHTML='⚡ WLED Studio <span style="font-size:12px;color:#35c98a;margin-left:8px;">● Connecté</span>';
    const b=Math.round((cfg.matrix?.brightness??1)*100);
    document.getElementById('bri').value=b;
    document.getElementById('bval').textContent=b+'%';
    const items=[];
    (cfg.scenes||[]).forEach(s=>items.push({label:'🎭 '+s.name,color:'#8b5cf6',run:()=>post('api/scene/play/'+encodeURIComponent(s.id))}));
    (cfg.macros||[]).forEach(m=>items.push({label:m.label,color:m.color||'#06b6d4',run:()=>m.action==='notify'?post('api/notify',{text:m.value||m.label,color:m.color,duration:10}):fx(m.value||'plasma')}));
    if(items.length){
      document.getElementById('scenes-wrap').style.display='block';
      const g=document.getElementById('custom-grid');
      items.forEach(it=>{
        const btn=document.createElement('button');
        btn.className='pad';btn.style.background=it.color;btn.textContent=it.label;btn.onclick=it.run;
        g.appendChild(btn);
      });
    }
  }catch{
    const h1=document.querySelector('h1');
    if(h1)h1.innerHTML='⚡ WLED Studio <span style="font-size:12px;color:#f06b75;margin-left:8px;">● Hors-ligne</span>';
  }
}
document.getElementById('bri').addEventListener('change',async e=>{
  const v=Number(e.target.value);
  document.getElementById('bval').textContent=v+'%';
  if(!cfg)return;
  cfg.matrix.brightness=v/100;
  await fetch('api/matrix',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(cfg.matrix)});
});
init();
</script>
</body>
</html>`
