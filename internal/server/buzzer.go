package server

import (
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"time"
)

type buzzerState struct {
	Locked     bool           `json:"locked"`
	WinnerName string         `json:"winnerName"`
	WinnerCol  string         `json:"winnerColor"`
	BuzzedAt   string         `json:"buzzedAt,omitempty"`
	Scores     map[string]int `json:"scores"`
}

var (
	buzzMu    sync.Mutex
	buzzState = buzzerState{Scores: map[string]int{}}
)

func (s *Server) handleBuzzerState(w http.ResponseWriter, r *http.Request) {
	buzzMu.Lock()
	cp := buzzerState{
		Locked:     buzzState.Locked,
		WinnerName: buzzState.WinnerName,
		WinnerCol:  buzzState.WinnerCol,
		BuzzedAt:   buzzState.BuzzedAt,
		Scores:     make(map[string]int, len(buzzState.Scores)),
	}
	for k, v := range buzzState.Scores {
		cp.Scores[k] = v
	}
	buzzMu.Unlock()
	writeJSON(w, http.StatusOK, cp)
}

func (s *Server) handleBuzzerBuzz(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var body struct {
		Name   string `json:"name"`
		Color  string `json:"color"`
		Target string `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	name := strings.TrimSpace(body.Name)
	if name == "" {
		name = "Joueur"
	}
	if runes := []rune(name); len(runes) > 16 {
		name = string(runes[:16])
	}
	col := body.Color
	if col == "" {
		col = "#06b6d4"
	}

	buzzMu.Lock()
	won := false
	if !buzzState.Locked {
		buzzState.Locked = true
		buzzState.WinnerName = name
		buzzState.WinnerCol = col
		buzzState.BuzzedAt = time.Now().Format("15:04:05")
		if _, ok := buzzState.Scores[name]; !ok {
			buzzState.Scores[name] = 0
		}
		won = true
	}
	st := buzzerState{
		Locked:     buzzState.Locked,
		WinnerName: buzzState.WinnerName,
		WinnerCol:  buzzState.WinnerCol,
		BuzzedAt:   buzzState.BuzzedAt,
		Scores:     make(map[string]int, len(buzzState.Scores)),
	}
	for k, v := range buzzState.Scores {
		st.Scores[k] = v
	}
	buzzMu.Unlock()

	if won {
		target := body.Target
		if target == "" {
			target = "all"
		}
		s.manager.TargetForStart(target).Notify(strings.ToUpper(name)+" !", col, 12)
	}
	writeJSON(w, http.StatusOK, map[string]any{"won": won, "state": st})
}

func (s *Server) handleBuzzerReset(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var body struct {
		ZeroScores   bool `json:"zeroScores"`
		ClearScores  bool `json:"clearScores"`
		ClearPlayers bool `json:"clearPlayers"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	buzzMu.Lock()
	buzzState.Locked = false
	buzzState.WinnerName = ""
	buzzState.WinnerCol = ""
	buzzState.BuzzedAt = ""
	if body.ClearPlayers || body.ClearScores {
		buzzState.Scores = map[string]int{}
	} else if body.ZeroScores {
		for k := range buzzState.Scores {
			buzzState.Scores[k] = 0
		}
	}
	buzzMu.Unlock()
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleBuzzerScore(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var body struct {
		Name  string `json:"name"`
		Delta int    `json:"delta"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	if body.Delta == 0 {
		body.Delta = 1
	}
	buzzMu.Lock()
	name := strings.TrimSpace(body.Name)
	if name == "" {
		name = buzzState.WinnerName
	}
	if name != "" {
		buzzState.Scores[name] += body.Delta
		if buzzState.Scores[name] < 0 {
			buzzState.Scores[name] = 0
		}
	}
	buzzMu.Unlock()
	s.handleBuzzerState(w, r)
}

func (s *Server) handleBuzzerPage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = w.Write([]byte(buzzerHTML))
}

const buzzerHTML = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>WLED Studio — Buzzer Quiz</title>
<style>
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; user-select: none; }
  html, body {
    margin: 0; height: 100%; background: #0b1120; color: #f8fafc;
    font-family: system-ui, -apple-system, Segoe UI, sans-serif;
    display: flex; flex-direction: column; align-items: center; justify-content: space-between;
    padding: 18px;
  }
  .top { width: 100%; max-width: 380px; display: flex; flex-direction: column; gap: 10px; }
  .row { display: flex; gap: 8px; align-items: center; justify-content: center; }
  input[type="text"] {
    flex: 1; padding: 11px 14px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.18);
    background: #1e293b; color: #fff; font-size: 16px; font-weight: 600;
  }
  .sw { width: 34px; height: 34px; border-radius: 50%; border: 3px solid transparent; cursor: pointer; }
  .sw.active { border-color: #fff; transform: scale(1.12); }
  .buzzer-btn {
    width: min(74vw, 280px); height: min(74vw, 280px); border-radius: 50%; border: none;
    background: var(--col, #06b6d4); color: #041019; font-size: 36px; font-weight: 900;
    letter-spacing: 1px; cursor: pointer;
    box-shadow: 0 14px 0 rgba(0,0,0,0.45), 0 0 48px rgba(6,182,212,0.35);
    transition: transform 0.08s ease;
  }
  .buzzer-btn:active { transform: translateY(8px) scale(0.97); }
  .buzzer-btn:disabled { opacity: 0.45; cursor: not-allowed; }
  .banner {
    width: 100%; max-width: 380px; text-align: center; padding: 14px; border-radius: 14px;
    background: rgba(255,255,255,0.06); font-size: 16px; font-weight: 700;
  }
</style>
</head>
<body>
  <div class="top">
    <div style="text-align:center;font-weight:800;font-size:18px;">🚨 BUZZER QUIZ LED</div>
    <div class="row">
      <input type="text" id="pname" maxlength="16" placeholder="Ton prénom (ex: Alex)" />
    </div>
    <div class="row" id="colors"></div>
  </div>

  <button id="btn-buzz" class="buzzer-btn">BUZZ !</button>

  <div id="status" class="banner">Prêt — appuyez le premier !</div>

<script>
(() => {
  const palette = ['#06b6d4', '#f97316', '#ec4899', '#22c55e', '#facc15', '#8b5cf6'];
  let myCol = localStorage.getItem('wledBuzzer.col') || palette[Math.floor(Math.random() * palette.length)];
  const nameInput = document.getElementById('pname');
  nameInput.value = localStorage.getItem('wledBuzzer.name') || '';
  nameInput.addEventListener('input', () => localStorage.setItem('wledBuzzer.name', nameInput.value));

  const btn = document.getElementById('btn-buzz');
  const statusEl = document.getElementById('status');
  const colsEl = document.getElementById('colors');

  function applyColor() {
    btn.style.setProperty('--col', myCol);
    colsEl.querySelectorAll('.sw').forEach((s) => s.classList.toggle('active', s.dataset.c === myCol));
  }
  palette.forEach((c) => {
    const d = document.createElement('button');
    d.type = 'button'; d.className = 'sw'; d.dataset.c = c; d.style.background = c;
    d.onclick = () => { myCol = c; localStorage.setItem('wledBuzzer.col', c); applyColor(); };
    colsEl.appendChild(d);
  });
  applyColor();

  btn.addEventListener('pointerdown', async (e) => {
    e.preventDefault();
    if (btn.disabled) return;
    if (navigator.vibrate) try { navigator.vibrate(40); } catch {}
    const name = nameInput.value.trim() || 'Joueur';
    const resp = await fetch('api/buzzer/buzz', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, color: myCol })
    });
    if (resp.ok) poll();
  });

  async function poll() {
    try {
      const st = await (await fetch('api/buzzer/state')).json();
      if (st.locked) {
        btn.disabled = true;
        statusEl.textContent = '🏆 ' + st.winnerName + ' a buzzé en premier !';
        statusEl.style.background = st.winnerColor || '#06b6d4';
        statusEl.style.color = '#041019';
      } else {
        btn.disabled = false;
        statusEl.textContent = '🟢 Prêt — appuyez le premier !';
        statusEl.style.background = 'rgba(255,255,255,0.06)';
        statusEl.style.color = '#f8fafc';
      }
    } catch {}
  }
  poll();
  setInterval(poll, 450);
})();
</script>
</body>
</html>`
