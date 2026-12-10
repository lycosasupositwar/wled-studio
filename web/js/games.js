// Playable LED Matrix Arcade Games: Snake, Tetris, and Space Invaders
// Works on Desktop (keyboard) & Mobile PWA (touch D-Pad), streams live to WLED!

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

    this._bindEvents();
  }

  setMatrixSize(w, h) {
    this.w = Math.max(8, Math.min(64, Math.round(w) || 16));
    this.h = Math.max(8, Math.min(64, Math.round(h) || 16));
    this.liveCanvas.width = this.w;
    this.liveCanvas.height = this.h;
    if (this.running) this.startGame(this.game);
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

    // Keyboard controls when Arcade view is active
    window.addEventListener('keydown', (e) => {
      const view = document.getElementById('view-arcade');
      if (!view || !view.classList.contains('active')) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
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
    else if (name === 'breakout') this._initBreakout();
    else this._initInvaders();

    // Automatically switch stream source to Arcade & start streaming!
    this.app.sources.stopStreams();
    this.app.sources.activeType = 'game';
    this.app._markActiveSource('game', `Arcade : ${name.toUpperCase()}`);
    if (!this.app.streaming) this.app.startStream();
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
}
