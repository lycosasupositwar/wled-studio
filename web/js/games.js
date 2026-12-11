// Playable LED Matrix Arcade Games: Snake, Tetris, Space Invaders, Pong, Pong 2J, Morpion 2J, Breakout
// Works on Desktop (keyboard), Mobile PWA (touch D-Pad), AND remote Smartphone Gamepads (/pad?p=1 & /pad?p=2)!
import { renderQRCodeSVG } from './qrcode.js';

const TETROMINOES = [
  { shape: [[1, 1, 1, 1]], color: '#22d3ee' },                   // I
  { shape: [[1, 1], [1, 1]], color: '#facc15' },                 // O
  { shape: [[0, 1, 0], [1, 1, 1]], color: '#a855f7' },           // T
  { shape: [[0, 1, 1], [1, 1, 0]], color: '#22c55e' },           // S
  { shape: [[1, 1, 0], [0, 1, 1]], color: '#ef4444' },           // Z
  { shape: [[1, 0, 0], [1, 1, 1]], color: '#3b82f6' },           // J
  { shape: [[0, 0, 1], [1, 1, 1]], color: '#f97316' },           // L
];

export class ArcadeManager {
  constructor(app) {
    this.app = app;
    this.previewCanvas = document.getElementById('game-preview');
    this.previewCtx = this.previewCanvas.getContext('2d');

    this.liveCanvas = document.createElement('canvas');
    this.liveCanvas.width = 16;
    this.liveCanvas.height = 16;
    this.liveCtx = this.liveCanvas.getContext('2d');

    this.w = 16;
    this.h = 16;
    this.game = 'snake'; // snake | tetris | invaders
    this.running = false;
    this.gameOver = false;
    this.score = 0;
    this.lastTick = 0;

    // Game-specific states
    this.snake = null;
    this.tetris = null;
    this.invaders = null;
    this.pong = null;
    this.breakout = null;
    this._padES = null;

    this._bindEvents();
    this._initPadQR();
  }

  async _initPadQR() {
    const q1 = document.getElementById('pad-qr-1');
    const q2 = document.getElementById('pad-qr-2');
    const a1 = document.getElementById('pad-link-1');
    const a2 = document.getElementById('pad-link-2');
    if (!q1 || !q2) return;

    let baseUrl = `${location.origin}${location.pathname.endsWith('/') ? location.pathname : location.pathname.replace(/[^/]*$/, '')}`;
    try {
      const info = await (await fetch('api/network')).json();
      const ips = info.ips || [];
      if (ips.length && (location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
        baseUrl = `${location.protocol}//${ips[0]}:${info.httpPort || location.port || 8090}/`;
      }
    } catch {}
    const url1 = `${baseUrl}pad?p=1`;
    const url2 = `${baseUrl}pad?p=2`;
    q1.innerHTML = renderQRCodeSVG(url1);
    q2.innerHTML = renderQRCodeSVG(url2);
    if (a1) a1.href = url1;
    if (a2) a2.href = url2;

    const bindCopy = (btnId, url, label) => {
      document.getElementById(btnId)?.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(url); this.app.toast(`Lien ${label} copié !`, 'ok'); }
        catch { prompt(`Lien ${label} :`, url); }
      });
    };
    bindCopy('btn-copy-pad1', url1, 'Manette J1');
    bindCopy('btn-copy-pad2', url2, 'Manette J2');
  }

  _connectRemotePads() {
    if (this._padES) return;
    try {
      this._padES = new EventSource('api/pad/events');
      this._padES.onmessage = (ev) => {
        try { this._onRemotePadInput(JSON.parse(ev.data)); } catch {}
      };
    } catch {}
  }

  _pushPadState() {
    const scoreEl = document.getElementById('game-score');
    const payload = {
      game: this.game,
      score: scoreEl ? scoreEl.textContent : String(this.score),
      turn: this.ttt ? this.ttt.turn : 1,
      gameOver: this.gameOver,
      grid: this.ttt ? this.ttt.grid : undefined,
    };
    fetch('api/pad/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => {});
  }

  _onRemotePadInput(msg) {
    if (!this.running || !msg) return;
    const p = msg.player === 2 ? 2 : 1;
    const act = msg.action;
    if (act === 'restart') {
      this.startGame(this.game);
      return;
    }
    if (this.game === 'pong2p' && this.pong2p) {
      if (act === 'pos' && typeof msg.y === 'number') {
        const py = Math.max(0, Math.min(this.h - this.pong2p.padH, Math.round(msg.y * (this.h - this.pong2p.padH))));
        if (p === 1) this.pong2p.p1 = py;
        else this.pong2p.p2 = py;
      } else if (act === 'up' || act === 'down') {
        const delta = act === 'up' ? -1 : 1;
        if (p === 1) this.pong2p.p1 = Math.max(0, Math.min(this.h - this.pong2p.padH, this.pong2p.p1 + delta));
        else this.pong2p.p2 = Math.max(0, Math.min(this.h - this.pong2p.padH, this.pong2p.p2 + delta));
      }
      return;
    }
    if (this.game === 'pong' && this.pong) {
      if (act === 'pos' && typeof msg.y === 'number') {
        this.pong.p1 = Math.max(0, Math.min(this.h - this.pong.padH, Math.round(msg.y * (this.h - this.pong.padH))));
      } else {
        this.handleInput(act);
      }
      return;
    }
    if (this.game === 'tictactoe' && this.ttt) {
      if (this.gameOver) {
        if (act === 'cell' || act === 'action') this.startGame('tictactoe');
        return;
      }
      // Enforce turns: J1 plays X (turn 1), J2 plays O (turn 2)
      if (this.ttt.turn !== p) return;
      if (act === 'cell' && typeof msg.col === 'number' && typeof msg.row === 'number') {
        this._tttPlace(Math.max(0, Math.min(2, msg.col)), Math.max(0, Math.min(2, msg.row)));
        this._render();
      } else {
        this.handleInput(act);
      }
      return;
    }
    // Single-player games (snake, tetris, invaders, breakout)
    this.handleInput(act);
  }

  stopGame() {
    this.running = false;
    if (this._padES) {
      try { this._padES.close(); } catch {}
      this._padES = null;
    }
  }

  setMatrixSize(w, h) {
    const nw = Math.max(8, Math.min(64, Math.round(w) || 16));
    const nh = Math.max(8, Math.min(64, Math.round(h) || 16));
    const changed = nw !== this.w || nh !== this.h;
    this.w = nw;
    this.h = nh;
    this.liveCanvas.width = this.w;
    this.liveCanvas.height = this.h;
    if (changed && this.running && this.app.sources?.activeType === 'game') {
      this.startGame(this.game);
    }
  }

  _bindEvents() {
    document.querySelectorAll('[data-game]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-game]').forEach((b) => b.classList.toggle('active', b === btn));
        this.game = btn.dataset.game;
        this.startGame(this.game);
      });
    });

    document.getElementById('btn-game-start').addEventListener('click', () => this.startGame(this.game));

    // Touch D-Pad & Action button
    document.querySelectorAll('[data-pad]').forEach((btn) => {
      const trigger = (e) => {
        e.preventDefault();
        this.handleInput(btn.dataset.pad);
      };
      btn.addEventListener('pointerdown', trigger);
    });

    // Touch/drag directly on preview canvas (Tic-Tac-Toe cells or Pong 2P left/right paddles!)
    const handleCanvasPointer = (e, isMove) => {
      if (!this.running) return;
      const rect = this.previewCanvas.getBoundingClientRect();
      const nx = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(0.999, (e.clientY - rect.top) / rect.height));
      if (this.game === 'tictactoe' && this.ttt && !isMove) {
        if (this.gameOver) return this.startGame('tictactoe');
        const col = Math.min(2, Math.max(0, Math.floor(nx * 3)));
        const row = Math.min(2, Math.max(0, Math.floor(ny * 3)));
        this._tttPlace(col, row);
        this._render();
      } else if (this.game === 'pong2p' && this.pong2p) {
        const py = Math.max(0, Math.min(this.h - this.pong2p.padH, Math.floor(ny * this.h - this.pong2p.padH / 2)));
        if (nx < 0.5) this.pong2p.p1 = py;
        else this.pong2p.p2 = py;
      }
    };
    this.previewCanvas.addEventListener('pointerdown', (e) => handleCanvasPointer(e, false));
    this.previewCanvas.addEventListener('pointermove', (e) => {
      if (e.buttons > 0 || e.pointerType === 'touch') handleCanvasPointer(e, true);
    });

    // Keyboard controls when Arcade subpanel is active inside Afficher
    window.addEventListener('keydown', (e) => {
      const view = document.getElementById('view-tools');
      const playPanel = document.querySelector('[data-subpanel="disp-play"]');
      if (!view?.classList.contains('active') || !playPanel?.classList.contains('active')) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (this.game === 'pong2p' && this.pong2p) {
        if (e.code === 'KeyW') { e.preventDefault(); this.pong2p.p1 = Math.max(0, this.pong2p.p1 - 1); return; }
        if (e.code === 'KeyS') { e.preventDefault(); this.pong2p.p1 = Math.min(this.h - this.pong2p.padH, this.pong2p.p1 + 1); return; }
        if (e.code === 'ArrowUp') { e.preventDefault(); this.pong2p.p2 = Math.max(0, this.pong2p.p2 - 1); return; }
        if (e.code === 'ArrowDown') { e.preventDefault(); this.pong2p.p2 = Math.min(this.h - this.pong2p.padH, this.pong2p.p2 + 1); return; }
      }
      const map = {
        ArrowUp: 'up', KeyW: 'up',
        ArrowDown: 'down', KeyS: 'down',
        ArrowLeft: 'left', KeyA: 'left',
        ArrowRight: 'right', KeyD: 'right',
        Space: 'action', Enter: 'action',
      };
      if (map[e.code]) {
        e.preventDefault();
        this.handleInput(map[e.code]);
      }
    });
  }

  startGame(name = this.game) {
    this.game = name;
    this.running = true;
    this.gameOver = false;
    this.score = 0;
    this.lastTick = performance.now();
    this._updateScoreUI();

    if (name === 'snake') this._initSnake();
    else if (name === 'tetris') this._initTetris();
    else if (name === 'pong') this._initPong();
    else if (name === 'pong2p') this._initPong2P();
    else if (name === 'tictactoe') this._initTicTacToe();
    else if (name === 'breakout') this._initBreakout();
    else this._initInvaders();

    // Automatically switch stream source to Arcade & start streaming!
    this.app.sources.stopStreams();
    this.app.sources.activeType = 'game';
    this.app._markActiveSource('game', `Arcade : ${name.toUpperCase()}`);
    if (!this.app.streaming) this.app.startStream();
    this._connectRemotePads();
    this._pushPadState();
  }

  handleInput(dir) {
    if (!this.running || this.gameOver) {
      if (dir === 'action') this.startGame(this.game);
      return;
    }

    if (this.game === 'snake') {
      const d = this.snake.dir;
      if (dir === 'up' && d.y !== 1) this.snake.nextDir = { x: 0, y: -1 };
      if (dir === 'down' && d.y !== -1) this.snake.nextDir = { x: 0, y: 1 };
      if (dir === 'left' && d.x !== 1) this.snake.nextDir = { x: -1, y: 0 };
      if (dir === 'right' && d.x !== -1) this.snake.nextDir = { x: 1, y: 0 };
    } else if (this.game === 'tetris') {
      if (dir === 'left') this._tetrisMove(-1, 0);
      else if (dir === 'right') this._tetrisMove(1, 0);
      else if (dir === 'down') this._tetrisMove(0, 1);
      else if (dir === 'up' || dir === 'action') this._tetrisRotate();
    } else if (this.game === 'pong' && this.pong) {
      if (dir === 'up' || dir === 'left') this.pong.p1 = Math.max(0, this.pong.p1 - 1);
      else if (dir === 'down' || dir === 'right') this.pong.p1 = Math.min(this.h - this.pong.padH, this.pong.p1 + 1);
    } else if (this.game === 'pong2p' && this.pong2p) {
      if (dir === 'up') this.pong2p.p1 = Math.max(0, this.pong2p.p1 - 1);
      else if (dir === 'down') this.pong2p.p1 = Math.min(this.h - this.pong2p.padH, this.pong2p.p1 + 1);
      else if (dir === 'left') this.pong2p.p2 = Math.max(0, this.pong2p.p2 - 1);
      else if (dir === 'right') this.pong2p.p2 = Math.min(this.h - this.pong2p.padH, this.pong2p.p2 + 1);
    } else if (this.game === 'tictactoe' && this.ttt) {
      if (dir === 'left') this.ttt.cx = (this.ttt.cx + 2) % 3;
      else if (dir === 'right') this.ttt.cx = (this.ttt.cx + 1) % 3;
      else if (dir === 'up') this.ttt.cy = (this.ttt.cy + 2) % 3;
      else if (dir === 'down') this.ttt.cy = (this.ttt.cy + 1) % 3;
      else if (dir === 'action') this._tttPlace(this.ttt.cx, this.ttt.cy);
    } else if (this.game === 'breakout' && this.breakout) {
      if (dir === 'left') this.breakout.padX = Math.max(0, this.breakout.padX - 2);
      else if (dir === 'right') this.breakout.padX = Math.min(this.w - this.breakout.padW, this.breakout.padX + 2);
    } else if (this.game === 'invaders') {
      if (dir === 'left') this.invaders.shipX = Math.max(1, this.invaders.shipX - 1);
      else if (dir === 'right') this.invaders.shipX = Math.min(this.w - 2, this.invaders.shipX + 1);
      else if (dir === 'up' || dir === 'action') {
        if (this.invaders.bullets.length < 3) {
          this.invaders.bullets.push({ x: this.invaders.shipX, y: this.h - 2 });
        }
      }
    }
  }

  /** Called every frame by SourceManager when activeType === 'game' */
  getLiveCanvas() {
    const now = performance.now();
    if (this.running && !this.gameOver) {
      if (this.game === 'snake') {
        const speedMs = Math.max(70, 180 - this.score * 4);
        if (now - this.lastTick >= speedMs) {
          this.lastTick = now;
          this._tickSnake();
        }
      } else if (this.game === 'tetris') {
        const speedMs = Math.max(120, 420 - this.score * 2);
        if (now - this.lastTick >= speedMs) {
          this.lastTick = now;
          this._tickTetris();
        }
      } else if (this.game === 'pong') {
        if (now - this.lastTick >= 85) {
          this.lastTick = now;
          this._tickPong();
        }
      } else if (this.game === 'pong2p') {
        if (now - this.lastTick >= 85) {
          this.lastTick = now;
          this._tickPong2P();
        }
      } else if (this.game === 'breakout') {
        if (now - this.lastTick >= 90) {
          this.lastTick = now;
          this._tickBreakout();
        }
      } else if (this.game === 'invaders') {
        if (now - this.lastTick >= 95) {
          this.lastTick = now;
          this._tickInvaders();
        }
      }
    }

    this._render();
    // Mirror to Arcade preview canvas
    const pCtx = this.previewCtx;
    pCtx.imageSmoothingEnabled = false;
    pCtx.fillStyle = '#05070b';
    pCtx.fillRect(0, 0, this.previewCanvas.width, this.previewCanvas.height);
    pCtx.drawImage(this.liveCanvas, 0, 0, this.previewCanvas.width, this.previewCanvas.height);
    return this.liveCanvas;
  }

  _updateScoreUI() {
    const el = document.getElementById('game-score');
    if (el) el.textContent = this.gameOver ? `GAME OVER — Score : ${this.score}` : `Score : ${this.score}`;
  }

  /* ==================== 1. SNAKE ==================== */
  _initSnake() {
    const cx = Math.floor(this.w / 2), cy = Math.floor(this.h / 2);
    this.snake = {
      body: [{ x: cx, y: cy }, { x: cx - 1, y: cy }, { x: cx - 2, y: cy }],
      dir: { x: 1, y: 0 },
      nextDir: { x: 1, y: 0 },
      food: { x: Math.floor(Math.random() * this.w), y: Math.floor(Math.random() * this.h) },
    };
  }

  _tickSnake() {
    const s = this.snake;
    s.dir = s.nextDir;
    const head = {
      x: (s.body[0].x + s.dir.x + this.w) % this.w,
      y: (s.body[0].y + s.dir.y + this.h) % this.h,
    };
    if (s.body.some((p) => p.x === head.x && p.y === head.y)) {
      this.gameOver = true;
      this._updateScoreUI();
      return;
    }
    s.body.unshift(head);
    if (head.x === s.food.x && head.y === s.food.y) {
      this.score += 10;
      this._updateScoreUI();
      s.food = { x: Math.floor(Math.random() * this.w), y: Math.floor(Math.random() * this.h) };
    } else {
      s.body.pop();
    }
  }

  /* ==================== 2. TETRIS ==================== */
  _initTetris() {
    const cols = Math.min(10, this.w);
    const ox = Math.floor((this.w - cols) / 2);
    this.tetris = {
      cols,
      rows: this.h,
      ox,
      board: Array.from({ length: this.h }, () => Array(cols).fill(null)),
      cur: null,
    };
    this._tetrisSpawn();
  }

  _tetrisSpawn() {
    const t = this.tetris;
    const tpl = TETROMINOES[Math.floor(Math.random() * TETROMINOES.length)];
    t.cur = {
      shape: tpl.shape.map((r) => [...r]),
      color: tpl.color,
      x: Math.floor((t.cols - tpl.shape[0].length) / 2),
      y: 0,
    };
    if (this._tetrisCollides(t.cur.shape, t.cur.x, t.cur.y)) {
      this.gameOver = true;
      this._updateScoreUI();
    }
  }

  _tetrisCollides(shape, px, py) {
    const t = this.tetris;
    for (let y = 0; y < shape.length; y++) {
      for (let x = 0; x < shape[y].length; x++) {
        if (!shape[y][x]) continue;
        const nx = px + x, ny = py + y;
        if (nx < 0 || nx >= t.cols || ny >= t.rows) return true;
        if (ny >= 0 && t.board[ny][nx]) return true;
      }
    }
    return false;
  }

  _tetrisMove(dx, dy) {
    const t = this.tetris;
    if (!t?.cur) return false;
    if (!this._tetrisCollides(t.cur.shape, t.cur.x + dx, t.cur.y + dy)) {
      t.cur.x += dx;
      t.cur.y += dy;
      return true;
    }
    return false;
  }

  _tetrisRotate() {
    const t = this.tetris;
    if (!t?.cur) return;
    const s = t.cur.shape;
    const rot = s[0].map((_, i) => s.map((r) => r[i]).reverse());
    if (!this._tetrisCollides(rot, t.cur.x, t.cur.y)) {
      t.cur.shape = rot;
    }
  }

  _tickTetris() {
    if (!this._tetrisMove(0, 1)) {
      // Lock piece
      const t = this.tetris;
      const { shape, color, x: px, y: py } = t.cur;
      for (let y = 0; y < shape.length; y++) {
        for (let x = 0; x < shape[y].length; x++) {
          if (shape[y][x] && py + y >= 0 && py + y < t.rows) {
            t.board[py + y][px + x] = color;
          }
        }
      }
      // Clear full lines
      for (let y = t.rows - 1; y >= 0; y--) {
        if (t.board[y].every(Boolean)) {
          t.board.splice(y, 1);
          t.board.unshift(Array(t.cols).fill(null));
          this.score += 100;
          y++;
        }
      }
      this._updateScoreUI();
      this._tetrisSpawn();
    }
  }

  /* ==================== 3. SPACE INVADERS ==================== */
  _initInvaders() {
    this.invaders = {
      shipX: Math.floor(this.w / 2),
      bullets: [],
      enemyBullets: [],
      enemies: [],
      dir: 1,
      stepCount: 0,
    };
    this._spawnInvaderWave();
  }

  _spawnInvaderWave() {
    const inv = this.invaders;
    inv.enemies = [];
    const cols = Math.max(3, Math.min(7, Math.floor((this.w - 2) / 2)));
    const rows = Math.max(2, Math.min(4, Math.floor(this.h * 0.28)));
    const startX = Math.floor((this.w - cols * 2) / 2);
    const rowCols = ['#ec4899', '#a855f7', '#22d3ee', '#22c55e'];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        inv.enemies.push({ x: startX + c * 2, y: 1 + r * 2, color: rowCols[r % rowCols.length] });
      }
    }
  }

  _tickInvaders() {
    const inv = this.invaders;
    inv.stepCount++;

    // Move player bullets up
    inv.bullets.forEach((b) => { b.y -= 1; });
    inv.bullets = inv.bullets.filter((b) => {
      if (b.y < 0) return false;
      const hitIdx = inv.enemies.findIndex((e) => e.x === b.x && e.y === b.y);
      if (hitIdx >= 0) {
        inv.enemies.splice(hitIdx, 1);
        this.score += 20;
        this._updateScoreUI();
        return false;
      }
      return true;
    });

    // Enemy movement every 4 ticks
    if (inv.stepCount % 4 === 0 && inv.enemies.length > 0) {
      const hitEdge = inv.enemies.some((e) => (e.x + inv.dir < 0) || (e.x + inv.dir >= this.w));
      if (hitEdge) {
        inv.dir *= -1;
        inv.enemies.forEach((e) => { e.y += 1; });
      } else {
        inv.enemies.forEach((e) => { e.x += inv.dir; });
      }
      if (inv.enemies.some((e) => e.y >= this.h - 2)) {
        this.gameOver = true;
        this._updateScoreUI();
      }
    }

    // Random enemy shot
    if (inv.stepCount % 9 === 0 && inv.enemies.length > 0 && inv.enemyBullets.length < 2) {
      const shooter = inv.enemies[Math.floor(Math.random() * inv.enemies.length)];
      inv.enemyBullets.push({ x: shooter.x, y: shooter.y + 1 });
    }
    inv.enemyBullets.forEach((b) => { b.y += 1; });
    inv.enemyBullets = inv.enemyBullets.filter((b) => {
      if (b.y >= this.h) return false;
      if (b.y >= this.h - 1 && Math.abs(b.x - inv.shipX) <= 1) {
        this.gameOver = true;
        this._updateScoreUI();
        return false;
      }
      return true;
    });

    if (inv.enemies.length === 0) {
      this._spawnInvaderWave();
    }
  }

  /* ==================== 4. PONG (Player vs AI) ==================== */
  _initPong() {
    const padH = Math.max(3, Math.floor(this.h * 0.25));
    this.pong = {
      padH,
      p1: Math.floor((this.h - padH) / 2),
      ai: Math.floor((this.h - padH) / 2),
      bx: Math.floor(this.w / 2),
      by: Math.floor(this.h / 2),
      vx: 1,
      vy: 1,
    };
  }

  _tickPong() {
    const p = this.pong;
    p.bx += p.vx;
    p.by += p.vy;
    if (p.by <= 0 || p.by >= this.h - 1) p.vy *= -1;
    p.by = Math.max(0, Math.min(this.h - 1, p.by));

    const aiMid = p.ai + Math.floor(p.padH / 2);
    if (p.by < aiMid && p.ai > 0) p.ai--;
    else if (p.by > aiMid && p.ai < this.h - p.padH) p.ai++;

    if (p.bx <= 1 && p.by >= p.p1 && p.by < p.p1 + p.padH) {
      p.vx = 1;
      this.score += 10;
      this._updateScoreUI();
    } else if (p.bx >= this.w - 2 && p.by >= p.ai && p.by < p.ai + p.padH) {
      p.vx = -1;
    } else if (p.bx < 0) {
      this.gameOver = true;
      this._updateScoreUI();
    } else if (p.bx >= this.w) {
      this.score += 50;
      this._updateScoreUI();
      p.bx = Math.floor(this.w / 2);
      p.by = Math.floor(this.h / 2);
      p.vx = -1;
    }
  }

  /* ==================== 5. BREAKOUT (Casse-Briques) ==================== */
  _initBreakout() {
    const padW = Math.max(3, Math.floor(this.w * 0.28));
    const bricks = [];
    const rows = Math.max(2, Math.min(4, Math.floor(this.h * 0.25)));
    const cols = ['#ef4444', '#f97316', '#facc15', '#22c55e'];
    for (let y = 1; y <= rows; y++) {
      for (let x = 0; x < this.w; x++) {
        bricks.push({ x, y, color: cols[(y - 1) % cols.length] });
      }
    }
    this.breakout = {
      padW,
      padX: Math.floor((this.w - padW) / 2),
      bx: Math.floor(this.w / 2),
      by: this.h - 3,
      vx: 1,
      vy: -1,
      bricks,
    };
  }

  _tickBreakout() {
    const b = this.breakout;
    b.bx += b.vx;
    b.by += b.vy;
    if (b.bx <= 0 || b.bx >= this.w - 1) {
      b.vx *= -1;
      b.bx = Math.max(0, Math.min(this.w - 1, b.bx));
    }
    if (b.by <= 0) {
      b.vy = 1;
      b.by = 0;
    }
    const hitIdx = b.bricks.findIndex((br) => br.x === b.bx && br.y === b.by);
    if (hitIdx >= 0) {
      b.bricks.splice(hitIdx, 1);
      b.vy *= -1;
      this.score += 20;
      this._updateScoreUI();
      if (b.bricks.length === 0) this._initBreakout();
    }
    if (b.by >= this.h - 2 && b.bx >= b.padX && b.bx < b.padX + b.padW && b.vy > 0) {
      b.vy = -1;
      if (b.bx === b.padX) b.vx = -1;
      else if (b.bx === b.padX + b.padW - 1) b.vx = 1;
    } else if (b.by >= this.h) {
      this.gameOver = true;
      this._updateScoreUI();
    }
  }

  /* ==================== RENDER ==================== */
  _render() {
    const ctx = this.liveCtx;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, this.w, this.h);

    if (this.game === 'snake' && this.snake) {
      // Apple
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(this.snake.food.x, this.snake.food.y, 1, 1);
      // Snake
      this.snake.body.forEach((p, idx) => {
        ctx.fillStyle = idx === 0 ? '#a7f3d0' : '#22c55e';
        ctx.fillRect(p.x, p.y, 1, 1);
      });
    } else if (this.game === 'tetris' && this.tetris) {
      const t = this.tetris;
      // Side walls
      ctx.fillStyle = '#1e293b';
      if (t.ox > 0) ctx.fillRect(t.ox - 1, 0, 1, this.h);
      if (t.ox + t.cols < this.w) ctx.fillRect(t.ox + t.cols, 0, 1, this.h);
      // Locked blocks
      for (let y = 0; y < t.rows; y++) {
        for (let x = 0; x < t.cols; x++) {
          if (t.board[y][x]) {
            ctx.fillStyle = t.board[y][x];
            ctx.fillRect(t.ox + x, y, 1, 1);
          }
        }
      }
      // Active piece
      if (t.cur) {
        ctx.fillStyle = t.cur.color;
        t.cur.shape.forEach((row, y) => {
          row.forEach((v, x) => {
            if (v) ctx.fillRect(t.ox + t.cur.x + x, t.cur.y + y, 1, 1);
          });
        });
      }
    } else if (this.game === 'pong' && this.pong) {
      const p = this.pong;
      ctx.fillStyle = '#1e293b';
      for (let y = 0; y < this.h; y += 2) ctx.fillRect(Math.floor(this.w / 2), y, 1, 1);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(0, p.p1, 1, p.padH);
      ctx.fillStyle = '#ec4899';
      ctx.fillRect(this.w - 1, p.ai, 1, p.padH);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(p.bx, p.by, 1, 1);
    } else if (this.game === 'breakout' && this.breakout) {
      const b = this.breakout;
      b.bricks.forEach((br) => { ctx.fillStyle = br.color; ctx.fillRect(br.x, br.y, 1, 1); });
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(b.padX, this.h - 1, b.padW, 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(b.bx, b.by, 1, 1);
    } else if (this.game === 'pong2p' && this.pong2p) {
      const p = this.pong2p;
      ctx.fillStyle = '#1e293b';
      for (let y = 0; y < this.h; y += 2) ctx.fillRect(Math.floor(this.w / 2), y, 1, 1);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(0, p.p1, 1, p.padH);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(this.w - 1, p.p2, 1, p.padH);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(p.bx, p.by, 1, 1);
    } else if (this.game === 'tictactoe' && this.ttt) {
      // Exact cell boundaries (gives 3 crisp 2x2 cells on 8x8, 5/4/5 on 16x16, etc.)
      const x1 = Math.floor(this.w / 3);
      const x2 = Math.floor((this.w * 2) / 3);
      const y1 = Math.floor(this.h / 3);
      const y2 = Math.floor((this.h * 2) / 3);
      const xs = [0, x1, x2, this.w];
      const ys = [0, y1, y2, this.h];
      ctx.fillStyle = '#334155';
      ctx.fillRect(x1, 0, 1, this.h);
      ctx.fillRect(x2, 0, 1, this.h);
      ctx.fillRect(0, y1, this.w, 1);
      ctx.fillRect(0, y2, this.w, 1);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const val = this.ttt.grid[r * 3 + c];
          const xStart = c === 0 ? 0 : xs[c] + 1;
          const xEnd = c === 2 ? this.w : xs[c + 1];
          const yStart = r === 0 ? 0 : ys[r] + 1;
          const yEnd = r === 2 ? this.h : ys[r + 1];
          const cellW = Math.max(1, xEnd - xStart);
          const cellH = Math.max(1, yEnd - yStart);
          const sz = Math.min(cellW, cellH);
          const x0 = xStart + Math.floor((cellW - sz) / 2);
          const y0 = yStart + Math.floor((cellH - sz) / 2);
          if (val === 1) {
            ctx.fillStyle = '#22d3ee';
            if (sz <= 2) {
              ctx.fillRect(x0, y0, sz, sz);
            } else {
              for (let k = 0; k < sz; k++) {
                ctx.fillRect(x0 + k, y0 + k, 1, 1);
                ctx.fillRect(x0 + sz - 1 - k, y0 + k, 1, 1);
              }
            }
          } else if (val === 2) {
            ctx.fillStyle = '#ec4899';
            if (sz <= 2) {
              ctx.fillRect(x0, y0, sz, sz);
            } else {
              ctx.fillRect(x0, y0, sz, 1);
              ctx.fillRect(x0, y0 + sz - 1, sz, 1);
              ctx.fillRect(x0, y0, 1, sz);
              ctx.fillRect(x0 + sz - 1, y0, 1, sz);
            }
          } else if (c === this.ttt.cx && r === this.ttt.cy && !this.gameOver) {
            ctx.fillStyle = this.ttt.turn === 1 ? 'rgba(34,211,238,0.45)' : 'rgba(236,72,153,0.45)';
            ctx.fillRect(xStart, yStart, cellW, cellH);
          }
        }
      }
    } else if (this.game === 'invaders' && this.invaders) {
      const inv = this.invaders;
      inv.enemies.forEach((e) => {
        ctx.fillStyle = e.color;
        ctx.fillRect(e.x, e.y, 1, 1);
      });
      ctx.fillStyle = '#facc15';
      inv.bullets.forEach((b) => ctx.fillRect(b.x, b.y, 1, 1));
      ctx.fillStyle = '#ef4444';
      inv.enemyBullets.forEach((b) => ctx.fillRect(b.x, b.y, 1, 1));
      // Player cannon ship
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(inv.shipX - 1, this.h - 1, 3, 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(inv.shipX, this.h - 2, 1, 1);
    }

    if (this.gameOver) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
      ctx.fillRect(0, 0, this.w, this.h);
    }
  }

  _initPong2P() {
    const padH = Math.max(2, Math.floor(this.h / 4));
    this.pong2p = {
      padH, p1: Math.floor((this.h - padH) / 2), p2: Math.floor((this.h - padH) / 2),
      bx: Math.floor(this.w / 2), by: Math.floor(this.h / 2),
      vx: 1, vy: 1, s1: 0, s2: 0,
    };
    document.getElementById('game-score').textContent = 'J1 0 - 0 J2';
  }

  _tickPong2P() {
    const p = this.pong2p;
    p.bx += p.vx; p.by += p.vy;
    if (p.by <= 0 || p.by >= this.h - 1) p.vy = -p.vy;
    if (p.bx === 1 && p.by >= p.p1 && p.by < p.p1 + p.padH) p.vx = 1;
    else if (p.bx === this.w - 2 && p.by >= p.p2 && p.by < p.p2 + p.padH) p.vx = -1;
    else if (p.bx < 0) {
      p.s2++; p.bx = Math.floor(this.w / 2); p.by = Math.floor(this.h / 2); p.vx = 1;
      document.getElementById('game-score').textContent = `J1 ${p.s1} - ${p.s2} J2`;
      this._pushPadState();
    } else if (p.bx >= this.w) {
      p.s1++; p.bx = Math.floor(this.w / 2); p.by = Math.floor(this.h / 2); p.vx = -1;
      document.getElementById('game-score').textContent = `J1 ${p.s1} - ${p.s2} J2`;
      this._pushPadState();
    }
  }

  _initTicTacToe() {
    this.ttt = { grid: new Array(9).fill(0), turn: 1, cx: 1, cy: 1 };
    document.getElementById('game-score').textContent = 'Tour : J1 (X)';
  }

  _tttPlace(c, r) {
    const idx = r * 3 + c;
    if (this.ttt.grid[idx] !== 0) return;
    this.ttt.grid[idx] = this.ttt.turn;
    const g = this.ttt.grid;
    const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
    for (const [a, b, d] of lines) {
      if (g[a] && g[a] === g[b] && g[a] === g[d]) {
        this.gameOver = true;
        document.getElementById('game-score').textContent = `🏆 J${g[a]} GAGNE !`;
        this._pushPadState();
        return;
      }
    }
    if (!g.includes(0)) {
      this.gameOver = true;
      document.getElementById('game-score').textContent = 'Égalité !';
      this._pushPadState();
      return;
    }
    this.ttt.turn = this.ttt.turn === 1 ? 2 : 1;
    document.getElementById('game-score').textContent = `Tour : J${this.ttt.turn} (${this.ttt.turn === 1 ? 'X' : 'O'})`;
    this._pushPadState();
  }
}
