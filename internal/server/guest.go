package server

import (
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"time"
)

var (
	guestMu       sync.Mutex
	guestLastSent time.Time
)

func (s *Server) handleGuestAction(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var body struct {
		Type   string `json:"type"` // "message" | "ambiance"
		Text   string `json:"text"`
		Color  string `json:"color"`
		Preset string `json:"preset"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if body.Type != "message" && body.Type != "ambiance" {
		writeError(w, http.StatusBadRequest, "invalid type")
		return
	}
	txt := strings.TrimSpace(body.Text)
	if body.Type == "message" && txt == "" {
		writeError(w, http.StatusBadRequest, "empty message")
		return
	}

	guestMu.Lock()
	if rem := 10*time.Second - time.Since(guestLastSent); rem > 0 {
		guestMu.Unlock()
		writeJSON(w, http.StatusTooManyRequests, map[string]any{
			"error": "Patientez quelques secondes avant le prochain envoi.",
			"wait":  int(rem.Seconds()) + 1,
		})
		return
	}
	guestLastSent = time.Now()
	guestMu.Unlock()

	eng := s.manager.TargetForStart("all")
	switch body.Type {
	case "message":
		if len([]rune(txt)) > 36 {
			txt = string([]rune(txt)[:36])
		}
		col := body.Color
		if col == "" {
			col = "#38bdf8"
		}
		eng.Notify(txt, col, 10)
	case "ambiance":
		switch body.Preset {
		case "aurora":
			eng.StartAurora()
		case "fireworks":
			eng.StartFireworks()
		case "ocean", "fire", "rainbow", "starfield", "plasma":
			eng.Start(body.Preset, map[string]any{"speed": 1.0, "scale": 1.0})
		default:
			eng.StartAurora()
		}
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleGuestPage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = w.Write([]byte(guestHTML))
}

const guestHTML = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>WLED Studio — Portail Invités</title>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; background: #f1f5f9; color: #0f172a;
    font-family: system-ui, -apple-system, Segoe UI, sans-serif;
    display: flex; align-items: center; justify-content: center; padding: 16px;
  }
  .card {
    width: 100%; max-width: 420px; background: #fff; border-radius: 18px;
    padding: 20px; box-shadow: 0 12px 32px rgba(15,23,42,0.08);
    border: 1px solid rgba(15,23,42,0.1); display: flex; flex-direction: column; gap: 16px;
  }
  h1 { margin: 0; font-size: 20px; text-align: center; }
  p { margin: 0; font-size: 13px; color: #475569; text-align: center; }
  .row { display: flex; gap: 8px; }
  input[type="text"] {
    flex: 1; padding: 10px 12px; border-radius: 10px; border: 1px solid rgba(15,23,42,0.18);
    font-size: 15px; background: #f8fafc; color: #0f172a;
  }
  input[type="color"] { width: 44px; height: 42px; border: 1px solid rgba(15,23,42,0.18); border-radius: 10px; padding: 2px; background: #fff; }
  .btn {
    padding: 11px 14px; border-radius: 10px; border: none; font-weight: 700; font-size: 14px;
    cursor: pointer; background: #7c6cff; color: #fff;
  }
  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
  .amb {
    padding: 12px; border-radius: 12px; border: 1px solid rgba(15,23,42,0.12);
    background: #f8fafc; color: #0f172a; font-weight: 600; font-size: 14px; cursor: pointer;
  }
  .amb:active { transform: scale(0.97); }
  #msg { text-align: center; font-size: 13px; font-weight: 600; min-height: 18px; color: #16a34a; }
</style>
</head>
<body>
  <div class="card">
    <div>
      <h1>✨ Portail Invités LED</h1>
      <p>Envoyez un petit mot sur le panneau LED ou choisissez une ambiance (anti-spam 10 s).</p>
    </div>
    <div class="row">
      <input type="text" id="txt" maxlength="36" placeholder="Votre message (36 car. max)…" />
      <input type="color" id="col" value="#38bdf8" aria-label="Couleur" />
    </div>
    <button class="btn" id="send">Envoyer sur les LEDs</button>
    <div class="grid">
      <button class="amb" data-p="aurora">🌌 Aurores</button>
      <button class="amb" data-p="ocean">🌊 Océan</button>
      <button class="amb" data-p="fire">🔥 Cheminée</button>
      <button class="amb" data-p="rainbow">🌈 Arc-en-ciel</button>
      <button class="amb" data-p="fireworks">🎆 Feu d'artifice</button>
      <button class="amb" data-p="starfield">✨ Étoiles 3D</button>
    </div>
    <div id="msg"></div>
  </div>
<script>
const msg = document.getElementById('msg');
async function send(payload) {
  msg.textContent = 'Envoi…'; msg.style.color = '#475569';
  try {
    const r = await fetch('api/guest/action', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const j = await r.json();
    if (r.ok) { msg.textContent = '✅ Affiché sur les LEDs !'; msg.style.color = '#16a34a'; }
    else { msg.textContent = '⏳ ' + (j.error || 'Patientez quelques secondes'); msg.style.color = '#d97706'; }
  } catch { msg.textContent = '❌ Erreur réseau'; msg.style.color = '#dc2626'; }
}
document.getElementById('send').onclick = () => {
  const t = document.getElementById('txt').value.trim();
  if (!t) return;
  send({ type: 'message', text: t, color: document.getElementById('col').value });
  document.getElementById('txt').value = '';
};
document.querySelectorAll('[data-p]').forEach((b) => {
  b.onclick = () => send({ type: 'ambiance', preset: b.dataset.p });
});
</script>
</body>
</html>`
