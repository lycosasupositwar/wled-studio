package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
)

type padInput struct {
	Player int     `json:"player"` // 1 or 2
	Action string  `json:"action"` // up, down, left, right, action, pos, cell, restart
	Y      float64 `json:"y,omitempty"`
	Col    int     `json:"col,omitempty"`
	Row    int     `json:"row,omitempty"`
}

type padGameState struct {
	Game     string `json:"game"`
	Score    string `json:"score"`
	Turn     int    `json:"turn"`
	GameOver bool   `json:"gameOver"`
	Grid     []int  `json:"grid,omitempty"`
}

var (
	padMu    sync.RWMutex
	padSubs  = make(map[chan []byte]struct{})
	padState = padGameState{Game: "snake", Score: "0", Turn: 1}
)

func broadcastPadInput(in padInput) {
	raw, err := json.Marshal(in)
	if err != nil {
		return
	}
	padMu.RLock()
	for ch := range padSubs {
		select {
		case ch <- raw:
		default:
		}
	}
	padMu.RUnlock()
}

func (s *Server) handlePadInput(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "POST only"})
		return
	}
	var in padInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if in.Player != 2 {
		in.Player = 1
	}
	broadcastPadInput(in)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handlePadEvents(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	ch := make(chan []byte, 32)
	padMu.Lock()
	padSubs[ch] = struct{}{}
	padMu.Unlock()
	defer func() {
		padMu.Lock()
		delete(padSubs, ch)
		padMu.Unlock()
	}()

	// Initial comment to flush headers immediately
	_, _ = fmt.Fprint(w, ": connected\n\n")
	flusher.Flush()

	ctx := r.Context()
	for {
		select {
		case <-ctx.Done():
			return
		case msg := <-ch:
			_, _ = fmt.Fprintf(w, "data: %s\n\n", msg)
			flusher.Flush()
		}
	}
}

func (s *Server) handlePadState(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		var st padGameState
		if err := json.NewDecoder(r.Body).Decode(&st); err == nil {
			padMu.Lock()
			padState = st
			padMu.Unlock()
		}
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}
	padMu.RLock()
	st := padState
	padMu.RUnlock()
	writeJSON(w, http.StatusOK, st)
}

func (s *Server) handlePadPage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = w.Write([]byte(padHTML))
}

const padHTML = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>WLED Studio — Manette</title>
<style>
  :root { --accent: #06b6d4; --bg: #0b1120; --card: #111827; --text: #f8fafc; --muted: #94a3b8; }
  body.p2 { --accent: #f97316; }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; user-select: none; }
  html, body {
    margin: 0; padding: 0; height: 100%; background: var(--bg); color: var(--text);
    font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
    display: flex; flex-direction: column; overflow: hidden; touch-action: manipulation;
  }
  header {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    padding: 12px 16px; background: rgba(15, 23, 42, 0.9); border-bottom: 1px solid rgba(255,255,255,0.08);
  }
  .badge {
    padding: 5px 12px; border-radius: 999px; font-weight: 700; font-size: 13px;
    background: var(--accent); color: #041019;
  }
  .switch-btn {
    background: rgba(255,255,255,0.08); color: var(--text); border: 1px solid rgba(255,255,255,0.14);
    padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 600; cursor: pointer;
  }
  .status-bar {
    text-align: center; padding: 8px 14px; font-size: 14px; font-weight: 600;
    color: var(--muted); background: rgba(255,255,255,0.03);
  }
  .status-bar strong { color: var(--text); }
  main {
    flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
    padding: 16px; gap: 16px;
  }
  .hidden { display: none !important; }

  /* 1. D-Pad + Action (Snake, Tetris, Invaders, Breakout) */
  .arcade-wrap {
    width: 100%; max-width: 420px; display: flex; flex-direction: column; align-items: center; gap: 20px;
  }
  .dpad {
    display: grid; grid-template-columns: repeat(3, 76px); grid-template-rows: repeat(3, 76px); gap: 10px;
  }
  .pad-btn {
    border: 2px solid rgba(255,255,255,0.14); border-radius: 20px; background: #1e293b; color: #fff;
    font-size: 28px; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center;
    box-shadow: 0 6px 0 rgba(0,0,0,0.45); transition: transform 0.06s, background 0.08s;
  }
  .pad-btn:active, .pad-btn.pressed { transform: translateY(3px); background: var(--accent); color: #041019; }
  .pad-action {
    width: 100%; max-width: 260px; padding: 20px; border-radius: 22px; border: none;
    background: var(--accent); color: #041019; font-size: 20px; font-weight: 800; letter-spacing: 0.5px;
    box-shadow: 0 6px 0 rgba(0,0,0,0.4); cursor: pointer;
  }
  .pad-action:active { transform: translateY(3px); filter: brightness(1.1); }

  /* 2. Pong Vertical Slider + Buttons */
  .pong-wrap {
    width: 100%; max-width: 340px; height: 100%; max-height: 440px;
    display: flex; gap: 16px; align-items: stretch;
  }
  .pong-track {
    flex: 1; position: relative; border-radius: 26px; background: #1e293b;
    border: 2px solid rgba(255,255,255,0.14); touch-action: none; overflow: hidden;
  }
  .pong-track-label {
    position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
    font-size: 13px; color: rgba(255,255,255,0.28); font-weight: 700; pointer-events: none; text-align: center;
  }
  .pong-thumb {
    position: absolute; left: 10px; right: 10px; height: 76px; top: 50%; transform: translateY(-50%);
    border-radius: 18px; background: var(--accent); box-shadow: 0 0 24px rgba(6,182,212,0.4);
    pointer-events: none;
  }
  body.p2 .pong-thumb { box-shadow: 0 0 24px rgba(249,115,22,0.45); }
  .pong-btns { display: flex; flex-direction: column; gap: 12px; width: 92px; }
  .pong-btns .pad-btn { flex: 1; font-size: 32px; }

  /* 3. Morpion 3x3 Grid */
  .ttt-grid {
    display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px;
    width: min(86vw, 330px); height: min(86vw, 330px);
  }
  .ttt-cell {
    border-radius: 18px; border: 2px solid rgba(255,255,255,0.15); background: #1e293b;
    font-size: 46px; font-weight: 800; cursor: pointer; display: flex; align-items: center; justify-content: center;
  }
  .ttt-cell.x { color: #22d3ee; background: rgba(34,211,238,0.12); border-color: rgba(34,211,238,0.4); }
  .ttt-cell.o { color: #ec4899; background: rgba(236,72,153,0.12); border-color: rgba(236,72,153,0.4); }
  .ttt-cell:active { transform: scale(0.95); }

  footer {
    padding: 10px 16px; display: flex; justify-content: center; gap: 10px;
    border-top: 1px solid rgba(255,255,255,0.06);
  }
</style>
</head>
<body>
  <header>
    <span id="player-badge" class="badge">🎮 Joueur 1</span>
    <button id="btn-switch" class="switch-btn">Passer J2</button>
  </header>
  <div class="status-bar">
    <span id="game-title">Regardez le panneau LED</span> · <strong id="game-score">Prêt</strong>
  </div>

  <main>
    <!-- Mode Pong / Pong 2J -->
    <div id="mode-pong" class="pong-wrap hidden">
      <div id="pong-track" class="pong-track">
        <div class="pong-track-label">GLISSEZ<br/>HAUT / BAS</div>
        <div id="pong-thumb" class="pong-thumb"></div>
      </div>
      <div class="pong-btns">
        <button class="pad-btn" data-act="up">▲</button>
        <button class="pad-btn" data-act="down">▼</button>
      </div>
    </div>

    <!-- Mode Morpion 2J -->
    <div id="mode-ttt" class="ttt-grid hidden"></div>

    <!-- Mode Arcade D-Pad -->
    <div id="mode-dpad" class="arcade-wrap">
      <div class="dpad">
        <div></div>
        <button class="pad-btn" data-act="up">▲</button>
        <div></div>
        <button class="pad-btn" data-act="left">◀</button>
        <button class="pad-btn" data-act="action" style="font-size:18px;">●</button>
        <button class="pad-btn" data-act="right">▶</button>
        <div></div>
        <button class="pad-btn" data-act="down">▼</button>
        <div></div>
      </div>
      <button class="pad-action" data-act="action">ACTION / FEU</button>
    </div>
  </main>

  <footer>
    <button id="btn-restart" class="switch-btn">↻ Rejouer</button>
  </footer>

<script>
(() => {
  const params = new URLSearchParams(location.search);
  let player = params.get('p') === '2' ? 2 : 1;
  let lastSend = 0;

  const badge = document.getElementById('player-badge');
  const btnSwitch = document.getElementById('btn-switch');
  const modePong = document.getElementById('mode-pong');
  const modeTtt = document.getElementById('mode-ttt');
  const modeDpad = document.getElementById('mode-dpad');
  const gameTitle = document.getElementById('game-title');
  const gameScore = document.getElementById('game-score');
  const pongTrack = document.getElementById('pong-track');
  const pongThumb = document.getElementById('pong-thumb');

  const LABELS = {
    snake: '🐍 Snake', tetris: '🧱 Tetris', invaders: '👾 Space Invaders',
    pong: '🏓 Pong', pong2p: '🏓 Pong 2J', tictactoe: '⭕ Morpion 2J', breakout: '🧱 Casse-Briques'
  };

  function applyPlayer() {
    document.body.classList.toggle('p2', player === 2);
    badge.textContent = player === 2 ? '🎮 Joueur 2' : '🎮 Joueur 1';
    btnSwitch.textContent = player === 2 ? 'Passer J1' : 'Passer J2';
  }
  applyPlayer();

  btnSwitch.addEventListener('click', () => {
    player = player === 1 ? 2 : 1;
    applyPlayer();
  });

  function send(payload) {
    if (navigator.vibrate) try { navigator.vibrate(12); } catch {}
    fetch('api/pad/input', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ player, ...payload })
    }).catch(() => {});
  }

  // D-Pad & Action buttons (with press-and-hold repeat for smooth control!)
  document.querySelectorAll('[data-act]').forEach((btn) => {
    let timer = null;
    const fire = () => send({ action: btn.dataset.act });
    const stop = () => { if (timer) { clearInterval(timer); timer = null; } btn.classList.remove('pressed'); };
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      btn.classList.add('pressed');
      fire();
      if (btn.dataset.act !== 'action') timer = setInterval(fire, 110);
    });
    btn.addEventListener('pointerup', stop);
    btn.addEventListener('pointerleave', stop);
    btn.addEventListener('pointercancel', stop);
  });

  document.getElementById('btn-restart').addEventListener('click', () => send({ action: 'restart' }));

  // Smooth vertical Pong slider
  function handlePongPointer(e) {
    const rect = pongTrack.getBoundingClientRect();
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    pongThumb.style.top = (ny * 100) + '%';
    const now = performance.now();
    if (now - lastSend > 35) {
      lastSend = now;
      send({ action: 'pos', y: ny });
    }
  }
  pongTrack.addEventListener('pointerdown', (e) => {
    pongTrack.setPointerCapture(e.pointerId);
    handlePongPointer(e);
  });
  pongTrack.addEventListener('pointermove', (e) => {
    if (e.buttons > 0 || e.pointerType === 'touch') handlePongPointer(e);
  });

  // Build 3x3 Morpion grid
  const cells = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const btn = document.createElement('button');
      btn.className = 'ttt-cell';
      btn.addEventListener('click', () => send({ action: 'cell', col: c, row: r }));
      modeTtt.appendChild(btn);
      cells.push(btn);
    }
  }

  async function pollState() {
    try {
      const st = await (await fetch('api/pad/state')).json();
      gameTitle.textContent = LABELS[st.game] || '🎮 Arcade';
      gameScore.textContent = st.score || 'En cours';
      const isPong = st.game === 'pong' || st.game === 'pong2p';
      const isTtt = st.game === 'tictactoe';
      modePong.classList.toggle('hidden', !isPong);
      modeTtt.classList.toggle('hidden', !isTtt);
      modeDpad.classList.toggle('hidden', isPong || isTtt);
      if (isTtt && Array.isArray(st.grid) && st.grid.length === 9) {
        st.grid.forEach((v, i) => {
          cells[i].textContent = v === 1 ? 'X' : v === 2 ? 'O' : '';
          cells[i].className = 'ttt-cell' + (v === 1 ? ' x' : v === 2 ? ' o' : '');
        });
      }
    } catch {}
  }
  pollState();
  setInterval(pollState, 900);
})();
</script>
</body>
</html>`
