// Rich, multi-frame Pixel Art Animation Templates for WLED Studio
// Each generator returns { name, fps, frames: Uint8ClampedArray[] } adapted to (w, h).

function mkFrame(w, h) {
  return new Uint8ClampedArray(w * h * 3);
}

function setPx(buf, w, h, x, y, r, g, b) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const o = (y * w + x) * 3;
  buf[o] = r;
  buf[o + 1] = g;
  buf[o + 2] = b;
}

function blendPx(buf, w, h, x, y, r, g, b, a) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const o = (y * w + x) * 3;
  buf[o] = Math.min(255, Math.round(buf[o] * (1 - a) + r * a));
  buf[o + 1] = Math.min(255, Math.round(buf[o + 1] * (1 - a) + g * a));
  buf[o + 2] = Math.min(255, Math.round(buf[o + 2] * (1 - a) + b * a));
}

function drawSprite(buf, w, h, sprite, palette, ox, oy) {
  for (let sy = 0; sy < sprite.length; sy++) {
    const row = sprite[sy];
    for (let sx = 0; sx < row.length; sx++) {
      const col = palette[row[sx]];
      if (col) setPx(buf, w, h, ox + sx, oy + sy, col[0], col[1], col[2]);
    }
  }
}

function drawScaledSprite(buf, w, h, sprite, palette) {
  const gh = sprite.length;
  const gw = sprite[0].length;
  for (let y = 0; y < h; y++) {
    const gy = Math.min(gh - 1, Math.floor((y / h) * gh));
    for (let x = 0; x < w; x++) {
      const gx = Math.min(gw - 1, Math.floor((x / w) * gw));
      const col = palette[sprite[gy][gx]];
      if (col) setPx(buf, w, h, x, y, col[0], col[1], col[2]);
    }
  }
}

/* ==================== 1. SANTA'S FLYING SLEIGH (36 frames) ==================== */
function genSantaSleigh(w, h) {
  const frameCount = 36;
  const frames = [];

  // 22x9 detailed sprite: Santa in red/gold sleigh + gift bag + 2 galloping reindeer + Rudolph red nose
  const sleighRunA = [
    '....WW.............A..',
    '...RRRR...........AA..',
    '...RPP..BB...A...BBBB.',
    '..RRRRRGGYY.AA..BBBBBN',
    '.RRRRRRRRRRBBBBBBBB...',
    '.RRRRRRRRRR.B..B..B...',
    '..GGGGGGGG..B.....B...',
    '.G........G...........',
  ];
  const sleighRunB = [
    '....WW............A...',
    '...RRRR..........AA...',
    '...RPP..BB..A...BBBB..',
    '..RRRRRGGYYAA..BBBBBN.',
    '.RRRRRRRRRRBBBBBBBB...',
    '.RRRRRRRRRR..B.B...B..',
    '..GGGGGGGG..B....B....',
    '.G........G...........',
  ];
  const pal = {
    R: [230, 25, 40],   // Santa suit & sleigh red
    W: [255, 255, 255], // Hat trim & beard
    P: [255, 200, 165], // Face
    G: [250, 204, 21],  // Gold runners & gifts
    Y: [34, 197, 94],   // Green gift
    B: [165, 100, 48],  // Reindeer brown
    A: [215, 165, 105], // Antlers
    N: [255, 30, 30],   // Rudolph glowing red nose!
  };

  // Deterministic stars & snow
  const stars = Array.from({ length: 14 }, (_, i) => ({
    x: (i * 19 + 5) % w,
    y: (i * 7 + 1) % Math.max(4, Math.floor(h * 0.55)),
    phase: i * 0.7,
  }));
  const snow = Array.from({ length: 16 }, (_, i) => ({
    x: (i * 13 + 3) % w,
    y: (i * 11) % h,
    sp: 0.4 + (i % 3) * 0.25,
  }));

  const spriteW = sleighRunA[0].length;
  const totalTravel = w + spriteW + 4;

  for (let f = 0; f < frameCount; f++) {
    const buf = mkFrame(w, h);

    // Deep midnight blue sky gradient
    for (let y = 0; y < h; y++) {
      const k = y / Math.max(1, h - 1);
      const r = Math.round(4 + k * 8);
      const g = Math.round(8 + k * 14);
      const b = Math.round(28 + k * 24);
      for (let x = 0; x < w; x++) setPx(buf, w, h, x, y, r, g, b);
    }

    // Golden crescent moon in top-right
    const mx = Math.max(3, w - 5);
    const my = 3;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx * dx + dy * dy <= 5 && !((dx - 1) * (dx - 1) + dy * dy <= 3)) {
          setPx(buf, w, h, mx + dx, my + dy, 255, 232, 120);
        }
      }
    }

    // Twinkling stars
    for (const s of stars) {
      const tw = 0.45 + 0.55 * Math.sin(f * 0.45 + s.phase);
      blendPx(buf, w, h, s.x, s.y, 240, 248, 255, tw);
    }

    // Snowy ground & miniature pine trees at bottom
    const groundY = Math.max(h - 3, Math.floor(h * 0.88));
    for (let y = groundY; y < h; y++) {
      for (let x = 0; x < w; x++) setPx(buf, w, h, x, y, 200, 220, 245);
    }
    for (let tx = 3; tx < w - 2; tx += 9) {
      setPx(buf, w, h, tx, groundY - 4, 20, 125, 55);
      for (let dx = -1; dx <= 1; dx++) setPx(buf, w, h, tx + dx, groundY - 3, 18, 110, 48);
      for (let dx = -1; dx <= 1; dx++) setPx(buf, w, h, tx + dx, groundY - 2, 14, 95, 42);
      for (let dx = -2; dx <= 2; dx++) setPx(buf, w, h, tx + dx, groundY - 1, 12, 85, 38);
      setPx(buf, w, h, tx, groundY - 4, 220, 240, 255); // snow tip
    }

    // Flying sleigh position (left to right with gentle magical sine arc)
    const progress = f / frameCount;
    const ox = Math.round(-spriteW + progress * totalTravel);
    const baseY = Math.max(2, Math.floor(h * 0.30));
    const oy = baseY + Math.round(Math.sin(progress * Math.PI * 2) * Math.max(1, h * 0.10));

    // Golden stardust magic trail behind the sleigh
    for (let t = 1; t <= 10; t++) {
      const tx = ox - t;
      const ty = oy + 5 + Math.round(Math.sin(f * 0.6 + t) * 1.4);
      const fade = 1 - t / 11;
      blendPx(buf, w, h, tx, ty, 255, 215, 70, fade);
      if (t % 2 === 0) blendPx(buf, w, h, tx, ty - 1, 255, 250, 200, fade * 0.7);
    }

    // Draw Santa + Reindeer (alternating gallop legs)
    const spr = f % 2 === 0 ? sleighRunA : sleighRunB;
    drawSprite(buf, w, h, spr, pal, ox, oy);

    // Gentle falling snow
    for (const fl of snow) {
      const sy = (fl.y + Math.floor(f * fl.sp)) % h;
      const sx = (fl.x + Math.round(Math.sin(f * 0.25 + fl.y) * 1)) % w;
      blendPx(buf, w, h, (sx + w) % w, sy, 255, 255, 255, 0.75);
    }

    frames.push(buf);
  }
  return { name: 'Traîneau du Père Noël', fps: 10, frames };
}

/* ==================== 2. CHRISTMAS TREE (20 frames) ==================== */
function genChristmasTree(w, h) {
  const frameCount = 20;
  const frames = [];
  const cx = Math.floor(w / 2);

  const snow = Array.from({ length: 18 }, (_, i) => ({
    x: (i * 11 + 2) % w,
    y: (i * 7) % h,
  }));

  for (let f = 0; f < frameCount; f++) {
    const buf = mkFrame(w, h);
    // Dark winter night
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) setPx(buf, w, h, x, y, 4, 8, 20);
    }

    // Snow ground
    for (let x = 0; x < w; x++) setPx(buf, w, h, x, h - 1, 210, 230, 255);

    // Trunk
    const trunkTop = Math.max(4, h - Math.max(3, Math.floor(h * 0.16)));
    for (let y = trunkTop; y < h - 1; y++) {
      for (let dx = -1; dx <= 1; dx++) setPx(buf, w, h, cx + dx, y, 120, 68, 30);
    }

    // Layered pine tree
    const topY = Math.max(2, Math.floor(h * 0.14));
    const treeH = Math.max(4, trunkTop - topY);
    for (let i = 0; i < treeH; i++) {
      const y = topY + i;
      const halfW = Math.max(1, Math.round((i / treeH) * (w * 0.38)));
      for (let dx = -halfW; dx <= halfW; dx++) {
        const shade = 14 + Math.round((1 - Math.abs(dx) / (halfW + 1)) * 22);
        setPx(buf, w, h, cx + dx, y, 10, 95 + shade, 36);
      }
    }

    // Twinkling ornaments / garland lights
    const ornamentCols = [
      [255, 40, 60], [250, 204, 21], [56, 189, 248], [236, 72, 153], [167, 139, 250],
    ];
    for (let i = 2; i < treeH - 1; i += 3) {
      const y = topY + i;
      const halfW = Math.max(1, Math.round((i / treeH) * (w * 0.34)));
      for (let dx = -halfW + 1; dx <= halfW - 1; dx += 3) {
        const idx = Math.abs(i * 3 + dx);
        const col = ornamentCols[(idx + Math.floor(f / 4)) % ornamentCols.length];
        const glow = ((idx + f) % 6) < 4 ? 1.0 : 0.35;
        setPx(buf, w, h, cx + dx, y, Math.round(col[0] * glow), Math.round(col[1] * glow), Math.round(col[2] * glow));
      }
    }

    // Glowing golden star on top
    const pulse = 0.7 + 0.3 * Math.sin(f * 0.65);
    setPx(buf, w, h, cx, topY - 1, Math.round(255 * pulse), Math.round(230 * pulse), 60);
    setPx(buf, w, h, cx, topY - 2, Math.round(255 * pulse), Math.round(215 * pulse), 40);
    setPx(buf, w, h, cx - 1, topY - 1, Math.round(255 * pulse), Math.round(200 * pulse), 30);
    setPx(buf, w, h, cx + 1, topY - 1, Math.round(255 * pulse), Math.round(200 * pulse), 30);

    // Gifts under the tree
    if (w >= 16) {
      for (let dy = 0; dy < 3; dy++) {
        for (let dx = 0; dx < 3; dx++) {
          setPx(buf, w, h, cx - 5 + dx, h - 4 + dy, dx === 1 ? 255 : 230, dx === 1 ? 215 : 35, dx === 1 ? 0 : 60);
          setPx(buf, w, h, cx + 3 + dx, h - 4 + dy, dx === 1 ? 255 : 50, dx === 1 ? 255 : 130, dx === 1 ? 255 : 245);
        }
      }
    }

    // Falling snow
    for (const s of snow) {
      const sy = (s.y + f) % h;
      const sx = (s.x + Math.round(Math.sin(f * 0.3 + s.y))) % w;
      blendPx(buf, w, h, (sx + w) % w, sy, 235, 245, 255, 0.7);
    }

    frames.push(buf);
  }
  return { name: 'Sapin de Noël', fps: 8, frames };
}

/* ==================== 3. FIREWORKS SHOW (32 frames) ==================== */
function genFireworks(w, h) {
  const frameCount = 32;
  const frames = [];

  const bursts = [
    { start: 0, x: Math.floor(w * 0.32), targetY: Math.floor(h * 0.30), col: [255, 90, 60], col2: [255, 220, 80] },
    { start: 10, x: Math.floor(w * 0.70), targetY: Math.floor(h * 0.28), col: [56, 189, 248], col2: [168, 85, 247] },
    { start: 20, x: Math.floor(w * 0.50), targetY: Math.floor(h * 0.24), col: [236, 72, 153], col2: [52, 211, 153] },
  ];

  const rays = 14;
  for (let f = 0; f < frameCount; f++) {
    const buf = mkFrame(w, h);
    for (const b of bursts) {
      const age = (f - b.start + frameCount) % frameCount;
      if (age < 6) {
        // Rising rocket trail
        const y = h - 1 - Math.round((age / 5) * (h - 1 - b.targetY));
        setPx(buf, w, h, b.x, y, 255, 255, 220);
        setPx(buf, w, h, b.x, y + 1, 255, 180, 60);
        setPx(buf, w, h, b.x, y + 2, 180, 70, 20);
      } else if (age < 18) {
        // Expanding colorful burst with gravity
        const t = (age - 6) / 11;
        const maxR = Math.max(4, Math.min(w, h) * 0.36);
        const r = t * maxR;
        const fade = Math.max(0, 1 - t * t);
        const grav = t * t * Math.max(2, h * 0.18);
        for (let i = 0; i < rays; i++) {
          const a = (i / rays) * Math.PI * 2;
          const px = b.x + Math.cos(a) * r;
          const py = b.targetY + Math.sin(a) * r + grav;
          const c = i % 2 === 0 ? b.col : b.col2;
          blendPx(buf, w, h, px, py, c[0], c[1], c[2], fade);
          blendPx(buf, w, h, px - Math.cos(a), py - Math.sin(a), c[0], c[1], c[2], fade * 0.45);
        }
        if (age === 6) {
          setPx(buf, w, h, b.x, b.targetY, 255, 255, 255);
        }
      }
    }
    frames.push(buf);
  }
  return { name: 'Feu d’Artifice', fps: 12, frames };
}

/* ==================== 4. SPACE ROCKET (28 frames) ==================== */
function genSpaceRocket(w, h) {
  const frameCount = 28;
  const frames = [];
  const rocketSpr = [
    '..RR....',
    '..RRWW..',
    'FFWWBBWR',
    'FFWWBBWR',
    '..RRWW..',
    '..RR....',
  ];
  const palA = {
    R: [239, 68, 68],
    W: [241, 245, 249],
    B: [56, 189, 248],
    F: [250, 204, 21],
  };
  const palB = { ...palA, F: [249, 115, 22] };

  const stars = Array.from({ length: 20 }, (_, i) => ({
    x: (i * 17) % w,
    y: (i * 11 + 2) % h,
    sp: 1 + (i % 3),
  }));

  for (let f = 0; f < frameCount; f++) {
    const buf = mkFrame(w, h);
    // Deep space
    for (let i = 0; i < w * h; i++) {
      buf[i * 3] = 5; buf[i * 3 + 1] = 6; buf[i * 3 + 2] = 18;
    }

    // Scrolling starfield
    for (const s of stars) {
      const sx = ((s.x - f * s.sp) % w + w) % w;
      const br = s.sp === 3 ? 255 : s.sp === 2 ? 170 : 100;
      setPx(buf, w, h, sx, s.y, br, br, 255);
    }

    // Ringed planet drifting slowly in background
    const px = ((w - Math.floor(f * 0.6)) % (w + 10) + (w + 10)) % (w + 10) - 5;
    const py = Math.max(3, Math.floor(h * 0.22));
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx * dx + dy * dy <= 4) setPx(buf, w, h, px + dx, py + dy, 139, 92, 246);
      }
    }
    for (let dx = -4; dx <= 4; dx++) setPx(buf, w, h, px + dx, py, 244, 114, 182);

    // Rocket cruising with gentle bobbing & animated flame exhaust
    const rx = Math.round((w - 8) * 0.48 + Math.sin(f * 0.22) * Math.max(1, w * 0.12));
    const ry = Math.round((h - 6) * 0.55 + Math.cos(f * 0.45) * Math.max(1, h * 0.10));
    drawSprite(buf, w, h, rocketSpr, f % 2 === 0 ? palA : palB, rx, ry);
    // Flame tail sparks
    setPx(buf, w, h, rx - 1, ry + 2 + (f % 2), 255, 80, 30);
    setPx(buf, w, h, rx - 2, ry + 3 - (f % 2), 255, 190, 40);

    frames.push(buf);
  }
  return { name: 'Fusée Spatiale', fps: 12, frames };
}

/* ==================== 5. PAC-MAN CHASE (32 frames) ==================== */
function genPacMan(w, h) {
  const frameCount = 32;
  const frames = [];
  const pacOpen = [
    '.YYYY.',
    'YYYY..',
    'YYY...',
    'YYYY..',
    '.YYYY.',
  ];
  const pacClosed = [
    '.YYYY.',
    'YYYYYY',
    'YYYYYY',
    'YYYYYY',
    '.YYYY.',
  ];
  const ghost = [
    '.RRRR.',
    'RWBRWB',
    'RRRRRR',
    'RRRRRR',
    'R.RR.R',
  ];
  const pal = {
    Y: [250, 204, 21],
    R: [239, 68, 68],
    W: [255, 255, 255],
    B: [30, 64, 175],
  };

  const cy = Math.max(2, Math.floor((h - 5) / 2));
  const total = w + 18;

  for (let f = 0; f < frameCount; f++) {
    const buf = mkFrame(w, h);
    // Arcade blue maze borders top & bottom
    for (let x = 0; x < w; x++) {
      setPx(buf, w, h, x, 0, 37, 99, 235);
      setPx(buf, w, h, x, h - 1, 37, 99, 235);
    }

    const pacX = Math.round(-6 + (f / frameCount) * total);
    const ghostX = pacX - 10;

    // Pac-dots ahead of Pac-Man
    for (let dx = 3; dx < w - 2; dx += 4) {
      if (dx > pacX + 4) {
        setPx(buf, w, h, dx, cy + 2, 255, 230, 180);
      }
    }

    drawSprite(buf, w, h, f % 2 === 0 ? pacOpen : pacClosed, pal, pacX, cy);
    drawSprite(buf, w, h, ghost, pal, ghostX, cy);
    frames.push(buf);
  }
  return { name: 'Pac-Man Arcade', fps: 10, frames };
}

/* ==================== 6. AQUARIUM (30 frames) ==================== */
function genAquarium(w, h) {
  const frameCount = 30;
  const frames = [];
  const fishR = [
    '..OO..',
    'O.OWOO',
    'O.OOOO',
    '..OO..',
  ];
  const fishL = [
    '..BB..',
    'BBWB.B',
    'BBBB.B',
    '..BB..',
  ];
  const pal = {
    O: [249, 115, 22],
    W: [255, 255, 255],
    B: [56, 189, 248],
  };

  for (let f = 0; f < frameCount; f++) {
    const buf = mkFrame(w, h);
    // Ocean depth gradient
    for (let y = 0; y < h; y++) {
      const k = y / Math.max(1, h - 1);
      for (let x = 0; x < w; x++) {
        setPx(buf, w, h, x, y, 4, Math.round(28 - k * 14), Math.round(68 - k * 28));
      }
    }

    // Sandy bottom + swaying green kelp
    for (let x = 0; x < w; x++) setPx(buf, w, h, x, h - 1, 185, 155, 95);
    for (let kx = 3; kx < w - 2; kx += 7) {
      const kh = Math.max(3, Math.floor(h * 0.32));
      for (let i = 0; i < kh; i++) {
        const sway = Math.round(Math.sin(f * 0.4 + kx + i * 0.5));
        setPx(buf, w, h, kx + sway, h - 2 - i, 16, 165, 95);
      }
    }

    // Rising bubbles
    for (let b = 0; b < 5; b++) {
      const bx = (b * 7 + 4) % w;
      const by = h - 2 - ((f + b * 6) % Math.max(4, h - 2));
      blendPx(buf, w, h, bx, by, 190, 240, 255, 0.8);
    }

    // Fish 1 swimming right, Fish 2 swimming left
    const f1x = Math.round(-6 + (f / frameCount) * (w + 10));
    const f1y = Math.max(1, Math.floor(h * 0.25) + Math.round(Math.sin(f * 0.35) * 1.5));
    drawSprite(buf, w, h, fishR, pal, f1x, f1y);

    const f2x = Math.round(w + 2 - (f / frameCount) * (w + 10));
    const f2y = Math.max(1, Math.floor(h * 0.56) + Math.round(Math.cos(f * 0.35) * 1.5));
    drawSprite(buf, w, h, fishL, pal, f2x, f2y);

    frames.push(buf);
  }
  return { name: 'Aquarium Tropical', fps: 10, frames };
}

/* ==================== 7. BEATING HEART (12 frames) ==================== */
function genHeart(w, h) {
  const big = [
    '........',
    '.RR..RR.',
    'RWRRRRRR',
    'RRRRRRRR',
    '.RRRRRR.',
    '..RRRR..',
    '...RR...',
    '........',
  ];
  const small = [
    '........',
    '........',
    '..R..R..',
    '.RWRRRR.',
    '..RRRR..',
    '...RR...',
    '........',
    '........',
  ];
  const seq = [small, big, big, small, big, small, small, small, small, small, small, small];
  const frames = seq.map((spr, i) => {
    const buf = mkFrame(w, h);
    const bright = i === 1 || i === 4;
    drawScaledSprite(buf, w, h, spr, {
      R: bright ? [255, 30, 95] : [205, 18, 60],
      W: [255, 190, 215],
    });
    return buf;
  });
  return { name: 'Cœur Battant', fps: 10, frames };
}

/* ==================== 8. SPACE INVADER LASER (16 frames) ==================== */
function genInvader(w, h) {
  const frameCount = 16;
  const g1 = [
    '..G.....G..',
    '...G...G...',
    '..GGGGGGG..',
    '.GG.GGG.GG.',
    'GGGGGGGGGGG',
    'G.GGGGGGG.G',
    'G.G.....G.G',
    '...GG.GG...',
  ];
  const g2 = [
    '..G.....G..',
    'G..G...G..G',
    'G.GGGGGGG.G',
    'GGG.GGG.GGG',
    'GGGGGGGGGGG',
    '.GGGGGGGGG.',
    '..G.....G..',
    '.G.......G.',
  ];
  const frames = [];
  for (let f = 0; f < frameCount; f++) {
    const buf = mkFrame(w, h);
    const ox = Math.round(((w - 11) / 2) + Math.sin((f / frameCount) * Math.PI * 2) * Math.max(1, (w - 12) / 2));
    const oy = Math.max(1, Math.floor(h * 0.16));
    drawSprite(buf, w, h, f % 2 === 0 ? g1 : g2, {
      G: f % 2 === 0 ? [34, 211, 238] : [139, 92, 246],
    }, ox, oy);
    // Laser beam firing downward
    const ly = oy + 8 + ((f * 2) % Math.max(4, h - oy - 8));
    setPx(buf, w, h, ox + 5, ly, 255, 60, 120);
    setPx(buf, w, h, ox + 5, ly + 1, 255, 220, 240);
    frames.push(buf);
  }
  return { name: 'Space Invader', fps: 8, frames };
}

/* ==================== 9. HALLOWEEN PUMPKIN & BAT (28 frames) ==================== */
function genHalloween(w, h) {
  const frameCount = 28;
  const frames = [];
  const batA = [
    'P.....P',
    'PP.P.PP',
    '.PPPPP.',
    '..P.P..',
  ];
  const batB = [
    '..P.P..',
    '.PPPPP.',
    'PP...PP',
    'P.....P',
  ];
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h * 0.62);
  const rx = Math.max(4, Math.floor(w * 0.30));
  const ry = Math.max(3, Math.floor(h * 0.28));

  for (let f = 0; f < frameCount; f++) {
    const buf = mkFrame(w, h);
    // Spooky purple-black night sky
    for (let y = 0; y < h; y++) {
      const k = y / Math.max(1, h - 1);
      for (let x = 0; x < w; x++) {
        setPx(buf, w, h, x, y, Math.round(18 + k * 24), 4, Math.round(30 + k * 14));
      }
    }

    // Full spooky pale moon top-left
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx * dx + dy * dy <= 5) setPx(buf, w, h, 4 + dx, 4 + dy, 255, 240, 180);
      }
    }

    // Flying bat across upper sky
    const bx = Math.round(-7 + (f / frameCount) * (w + 12));
    const by = 2 + Math.round(Math.sin(f * 0.5) * 1.5);
    drawSprite(buf, w, h, f % 2 === 0 ? batA : batB, { P: [15, 10, 25] }, bx, by);

    // Pumpkin body
    for (let y = cy - ry; y <= cy + ry; y++) {
      for (let x = cx - rx; x <= cx + rx; x++) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny <= 1.0) {
          const rib = Math.abs(Math.sin(nx * Math.PI * 2.5));
          setPx(buf, w, h, x, y, Math.round(215 + rib * 40), Math.round(85 + rib * 30), 8);
        }
      }
    }
    // Green stem
    setPx(buf, w, h, cx, cy - ry - 1, 34, 150, 50);
    setPx(buf, w, h, cx + 1, cy - ry - 2, 24, 120, 40);

    // Flickering candle-lit eyes & jagged mouth
    const flicker = 0.72 + 0.28 * Math.sin(f * 1.3) * Math.cos(f * 0.7);
    const gr = Math.round(255 * flicker);
    const gg = Math.round(220 * flicker);
    const gb = Math.round(40 * flicker);
    const eyeOffX = Math.max(2, Math.floor(rx * 0.42));
    const eyeY = cy - Math.max(1, Math.floor(ry * 0.25));
    // Triangular glowing eyes
    for (const ex of [cx - eyeOffX, cx + eyeOffX]) {
      setPx(buf, w, h, ex, eyeY - 1, gr, gg, gb);
      setPx(buf, w, h, ex - 1, eyeY, gr, gg, gb);
      setPx(buf, w, h, ex, eyeY, gr, gg, gb);
      setPx(buf, w, h, ex + 1, eyeY, gr, gg, gb);
    }
    // Jagged smile
    const mouthY = cy + Math.max(1, Math.floor(ry * 0.35));
    for (let dx = -eyeOffX; dx <= eyeOffX; dx++) {
      const zig = Math.abs(dx) % 2 === 0 ? 0 : -1;
      setPx(buf, w, h, cx + dx, mouthY + zig, gr, gg, gb);
    }

    frames.push(buf);
  }
  return { name: 'Citrouille Halloween', fps: 10, frames };
}

/* ==================== 10. WAVING SNOWMAN (24 frames) ==================== */
function genSnowman(w, h) {
  const frameCount = 24;
  const frames = [];
  const cx = Math.floor(w / 2);
  const snow = Array.from({ length: 16 }, (_, i) => ({ x: (i * 13 + 1) % w, y: (i * 9) % h }));

  for (let f = 0; f < frameCount; f++) {
    const buf = mkFrame(w, h);
    // Crisp winter blue sky
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) setPx(buf, w, h, x, y, 8, 20, 48);
    }
    // Snow ground
    for (let y = h - 2; y < h; y++) {
      for (let x = 0; x < w; x++) setPx(buf, w, h, x, y, 225, 240, 255);
    }

    // Bottom snowball
    const bR = Math.max(3, Math.floor(h * 0.20));
    const bY = h - 2 - bR;
    for (let dy = -bR; dy <= bR; dy++) {
      for (let dx = -bR; dx <= bR; dx++) {
        if (dx * dx + dy * dy <= bR * bR) setPx(buf, w, h, cx + dx, bY + dy, 235, 245, 255);
      }
    }
    // Coal buttons
    setPx(buf, w, h, cx, bY - 1, 20, 25, 35);
    setPx(buf, w, h, cx, bY + 1, 20, 25, 35);

    // Head snowball
    const hR = Math.max(2, Math.floor(h * 0.14));
    const hY = bY - bR - hR + 1;
    for (let dy = -hR; dy <= hR; dy++) {
      for (let dx = -hR; dx <= hR; dx++) {
        if (dx * dx + dy * dy <= hR * hR) setPx(buf, w, h, cx + dx, hY + dy, 245, 250, 255);
      }
    }
    // Red scarf
    for (let dx = -hR; dx <= hR; dx++) setPx(buf, w, h, cx + dx, hY + hR, 235, 30, 50);
    setPx(buf, w, h, cx + hR - 1, hY + hR + 1, 235, 30, 50);
    setPx(buf, w, h, cx + hR - 1, hY + hR + 2, 200, 20, 40);

    // Eyes & carrot nose
    setPx(buf, w, h, cx - 1, hY - 1, 15, 20, 30);
    setPx(buf, w, h, cx + 1, hY - 1, 15, 20, 30);
    setPx(buf, w, h, cx, hY, 249, 115, 22);
    setPx(buf, w, h, cx + 1, hY, 249, 115, 22);

    // Top hat
    const hatY = hY - hR;
    for (let dx = -hR - 1; dx <= hR + 1; dx++) setPx(buf, w, h, cx + dx, hatY, 20, 22, 30);
    for (let dy = 1; dy <= 3; dy++) {
      for (let dx = -hR + 1; dx <= hR - 1; dx++) {
        setPx(buf, w, h, cx + dx, hatY - dy, dy === 1 ? 225 : 25, dy === 1 ? 30 : 28, dy === 1 ? 50 : 38);
      }
    }

    // Waving stick arms
    const wave = Math.round(Math.sin(f * 0.55) * 2);
    for (let i = 1; i <= 4; i++) {
      setPx(buf, w, h, cx - bR - i + 1, bY - 1 - Math.round((i * wave) / 4), 130, 78, 35);
      setPx(buf, w, h, cx + bR + i - 1, bY - 1 + Math.round((i * wave) / 4), 130, 78, 35);
    }

    // Falling snow
    for (const s of snow) {
      const sy = (s.y + f) % h;
      blendPx(buf, w, h, s.x, sy, 255, 255, 255, 0.7);
    }
    frames.push(buf);
  }
  return { name: 'Bonhomme de Neige', fps: 8, frames };
}

/* ==================== 11. SYNTHWAVE RETRO SUNSET (28 frames) ==================== */
function genSynthwave(w, h) {
  const frameCount = 28;
  const frames = [];
  const horizon = Math.floor(h * 0.56);
  const cx = (w - 1) / 2;
  const sunR = Math.max(4, Math.min(w, h) * 0.30);

  for (let f = 0; f < frameCount; f++) {
    const buf = mkFrame(w, h);
    const scroll = f / frameCount;

    // Sky gradient (deep indigo -> violet -> hot pink at horizon)
    for (let y = 0; y < horizon; y++) {
      const k = y / Math.max(1, horizon - 1);
      const r = Math.round(14 + k * 110);
      const g = Math.round(6 + k * 14);
      const b = Math.round(48 + k * 75);
      for (let x = 0; x < w; x++) setPx(buf, w, h, x, y, r, g, b);
    }

    // Striped retro sun
    for (let y = 0; y < horizon; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x - cx;
        const dy = y - (horizon - sunR * 0.55);
        if (dx * dx + dy * dy <= sunR * sunR) {
          // Horizontal scanline cutouts in lower half of sun
          if (y > horizon - sunR * 0.45 && (y + Math.floor(f / 7)) % 3 === 0) continue;
          const sy = (y - (horizon - sunR * 1.55)) / (sunR * 1.8);
          const r = 255;
          const g = Math.max(20, Math.min(230, Math.round(230 - sy * 185)));
          const b = Math.max(10, Math.min(180, Math.round(40 + sy * 120)));
          setPx(buf, w, h, x, y, r, g, b);
        }
      }
    }

    // Neon perspective grid below horizon
    for (let y = horizon; y < h; y++) {
      const dy = (y - horizon + 1) / Math.max(1, h - horizon);
      for (let x = 0; x < w; x++) {
        setPx(buf, w, h, x, y, 12, 5, 28);
      }
      // Scrolling horizontal grid lines
      const z = (1.5 / dy + scroll * 2.0) % 1.0;
      const isHLine = z < 0.14;
      for (let x = 0; x < w; x++) {
        const px = ((x - cx) / Math.max(0.25, dy)) * 0.25;
        const gx = Math.abs((px % 1 + 1) % 1 - 0.5);
        const isVLine = gx < 0.08;
        if (isHLine || isVLine) {
          const glow = 0.45 + 0.55 * dy;
          setPx(buf, w, h, x, y, Math.round(30 * glow), Math.round(220 * glow), Math.round(255 * glow));
        }
      }
    }
    // Bright magenta horizon line
    for (let x = 0; x < w; x++) setPx(buf, w, h, x, horizon, 244, 63, 180);

    frames.push(buf);
  }
  return { name: 'Synthwave Rétro', fps: 12, frames };
}

/* ==================== 12. THUNDERSTORM & LIGHTNING (30 frames) ==================== */
function genStorm(w, h) {
  const frameCount = 30;
  const frames = [];
  const drops = Array.from({ length: 22 }, (_, i) => ({
    x: (i * 11 + 3) % w,
    y: (i * 7) % h,
  }));
  const boltFrames = new Set([6, 7, 19, 20, 21]);

  for (let f = 0; f < frameCount; f++) {
    const buf = mkFrame(w, h);
    const flash = boltFrames.has(f);
    const bgR = flash ? 35 : 5;
    const bgG = flash ? 45 : 8;
    const bgB = flash ? 75 : 22;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) setPx(buf, w, h, x, y, bgR, bgG, bgB);
    }

    // Dark storm clouds at top
    const cloudH = Math.max(3, Math.floor(h * 0.25));
    for (let y = 0; y < cloudH; y++) {
      for (let x = 0; x < w; x++) {
        const puff = Math.sin((x + f * 0.4) * 0.55) * 1.4;
        if (y < cloudH - 1 + puff) {
          const c = flash ? 120 : 38 + (cloudH - y) * 6;
          setPx(buf, w, h, x, y, c, c + 5, c + 18);
        }
      }
    }

    // Slanted rain streaks
    for (const d of drops) {
      const ry = (d.y + f * 2) % h;
      const rx = ((d.x - f) % w + w) % w;
      if (ry >= cloudH) {
        blendPx(buf, w, h, rx, ry, 100, 175, 255, 0.75);
        blendPx(buf, w, h, (rx + 1) % w, Math.max(cloudH, ry - 1), 60, 110, 200, 0.4);
      }
    }

    // Zigzag lightning bolt
    if (flash) {
      let lx = f < 14 ? Math.floor(w * 0.35) : Math.floor(w * 0.68);
      for (let y = cloudH - 1; y < h; y++) {
        setPx(buf, w, h, lx, y, 255, 255, 255);
        blendPx(buf, w, h, lx - 1, y, 140, 210, 255, 0.7);
        blendPx(buf, w, h, lx + 1, y, 140, 210, 255, 0.7);
        lx += ((y + f) % 3 === 0 ? 1 : (y % 2 === 0 ? -1 : 0));
      }
    }
    frames.push(buf);
  }
  return { name: 'Orage & Éclairs', fps: 14, frames };
}

/* ==================== 13. DINO RUNNER JUMP (32 frames) ==================== */
function genDinoRunner(w, h) {
  const frameCount = 32;
  const frames = [];
  const dinoA = [
    '...GGGG',
    '...GWG.',
    '...GGGG',
    'G..GGG.',
    'GGGGGG.',
    '.GGGG..',
    '..G..G.',
  ];
  const dinoB = [
    '...GGGG',
    '...GWG.',
    '...GGGG',
    'G..GGG.',
    'GGGGGG.',
    '.GGGG..',
    '.G..G..',
  ];
  const cactus = [
    '..C..',
    'C.C.C',
    'CCC.C',
    '..CCC',
    '..C..',
  ];
  const pal = {
    G: [52, 211, 153],
    W: [255, 255, 255],
    C: [34, 197, 94],
  };

  const groundY = h - 2;
  const dinoX = Math.max(2, Math.floor(w * 0.16));

  for (let f = 0; f < frameCount; f++) {
    const buf = mkFrame(w, h);
    // Warm desert sky
    for (let y = 0; y < groundY; y++) {
      for (let x = 0; x < w; x++) setPx(buf, w, h, x, y, 12, 16, 28);
    }
    // Desert sand ground with moving pebbles
    for (let x = 0; x < w; x++) {
      setPx(buf, w, h, x, groundY, 217, 175, 98);
      setPx(buf, w, h, x, groundY + 1, 160, 120, 62);
      if ((x + f) % 6 === 0) setPx(buf, w, h, x, groundY + 1, 120, 88, 42);
    }

    // Cactus approaching from right to left
    const cacX = Math.round(w + 2 - (f / frameCount) * (w + 10));
    drawSprite(buf, w, h, cactus, pal, cacX, groundY - 5);

    // Dino jumps smoothly when cactus is near!
    const dist = cacX - (dinoX + 3);
    let jumpH = 0;
    if (dist > -6 && dist < 8) {
      const phase = (8 - dist) / 14; // 0..1
      jumpH = Math.round(Math.sin(phase * Math.PI) * Math.max(6, h * 0.34));
    }
    const dinoY = groundY - 7 - jumpH;
    drawSprite(buf, w, h, f % 2 === 0 ? dinoA : dinoB, pal, dinoX, dinoY);

    frames.push(buf);
  }
  return { name: 'Dino Runner', fps: 12, frames };
}

/* ==================== 14. STARRY CAMPFIRE (24 frames) ==================== */
function genCampfire(w, h) {
  const frameCount = 24;
  const frames = [];
  const cx = Math.floor(w / 2);
  const stars = Array.from({ length: 12 }, (_, i) => ({ x: (i * 17 + 2) % w, y: (i * 5 + 1) % Math.max(3, Math.floor(h * 0.45)) }));

  for (let f = 0; f < frameCount; f++) {
    const buf = mkFrame(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) setPx(buf, w, h, x, y, 4, 6, 16);
    }
    // Stars
    for (let i = 0; i < stars.length; i++) {
      const tw = 0.4 + 0.6 * Math.sin(f * 0.5 + i);
      blendPx(buf, w, h, stars[i].x, stars[i].y, 230, 240, 255, tw);
    }
    // Ground
    for (let x = 0; x < w; x++) setPx(buf, w, h, x, h - 1, 22, 34, 24);
    // Crossed wooden logs
    for (let dx = -4; dx <= 4; dx++) {
      setPx(buf, w, h, cx + dx, h - 2, 125, 70, 30);
      if (Math.abs(dx) <= 3) setPx(buf, w, h, cx + dx, h - 3, 95, 50, 22);
    }
    // Layered dancing flame
    const flameH = Math.max(5, Math.floor(h * 0.42));
    for (let dy = 0; dy < flameH; dy++) {
      const k = dy / flameH;
      const sway = Math.round(Math.sin(f * 0.65 + dy * 0.6) * (1 + k));
      const halfW = Math.max(0, Math.round((1 - k) * Math.max(3, w * 0.14)));
      for (let dx = -halfW; dx <= halfW; dx++) {
        const y = h - 3 - dy;
        const inner = Math.abs(dx) <= halfW * 0.45 && k < 0.65;
        if (inner) setPx(buf, w, h, cx + dx + sway, y, 255, 240, 120);
        else if (k < 0.55) setPx(buf, w, h, cx + dx + sway, y, 255, 130, 15);
        else setPx(buf, w, h, cx + dx + sway, y, 220, 40, 10);
      }
    }
    // Floating embers rising into the sky
    for (let e = 0; e < 4; e++) {
      const ey = h - 5 - ((f + e * 6) % Math.max(5, Math.floor(h * 0.7)));
      const ex = cx + Math.round(Math.sin(f * 0.4 + e * 2.1) * 3);
      blendPx(buf, w, h, ex, ey, 255, 180, 50, 0.85);
    }
    frames.push(buf);
  }
  return { name: 'Feu de Camp', fps: 10, frames };
}

/* ==================== 15. NYAN RAINBOW CAT (28 frames) ==================== */
function genNyanCat(w, h) {
  const frameCount = 28;
  const frames = [];
  const catSpr = [
    '.PPPPPP..G.G',
    'PPKPKPP.GGGG',
    'PPPPPPP.GWGW',
    'PPKPPKP.GGGG',
    '.PPPPPP..GG.',
    '.G..G....G.G',
  ];
  const pal = {
    P: [244, 114, 182],
    K: [236, 72, 153],
    G: [148, 163, 184],
    W: [255, 255, 255],
  };
  const rainbowCols = [
    [239, 68, 68], [249, 115, 22], [250, 204, 21],
    [34, 197, 94], [56, 189, 248], [139, 92, 246],
  ];

  const catX = Math.max(4, Math.floor(w * 0.48));
  const cy = Math.max(2, Math.floor((h - 6) / 2));

  for (let f = 0; f < frameCount; f++) {
    const buf = mkFrame(w, h);
    // Deep blue space
    for (let i = 0; i < w * h; i++) {
      buf[i * 3] = 8; buf[i * 3 + 1] = 18; buf[i * 3 + 2] = 54;
    }
    // Fast stars
    for (let s = 0; s < 14; s++) {
      const sx = (((s * 13) - f * 2) % w + w) % w;
      const sy = (s * 7 + 1) % h;
      setPx(buf, w, h, sx, sy, 240, 248, 255);
    }
    // Wavy 6-band rainbow trail behind cat
    for (let x = 0; x <= catX + 1; x++) {
      const wave = Math.round(Math.sin((x - f * 1.4) * 0.55));
      for (let b = 0; b < 6; b++) {
        const c = rainbowCols[b];
        setPx(buf, w, h, x, cy + b + wave, c[0], c[1], c[2]);
      }
    }
    // Cat bobbing slightly
    const bob = f % 4 < 2 ? 0 : 1;
    drawSprite(buf, w, h, catSpr, pal, catX, cy + bob);
    frames.push(buf);
  }
  return { name: 'Nyan Arc-en-Ciel', fps: 12, frames };
}

/* ==================== 16. UFO TRACTOR BEAM (32 frames) ==================== */
function genUFO(w, h) {
  const frameCount = 32;
  const frames = [];
  const ufoSpr = [
    '...CCC...',
    '..CCCCC..',
    '.SSSSSSS.',
    'SLSLSLSLS',
    '.SSSSSSS.',
  ];

  for (let f = 0; f < frameCount; f++) {
    const buf = mkFrame(w, h);
    // Starry night + green hills at bottom
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) setPx(buf, w, h, x, y, 5, 8, 22);
    }
    for (let x = 0; x < w; x++) {
      const hill = h - 2 - Math.round(Math.sin(x * 0.25) * 1.2);
      for (let y = hill; y < h; y++) setPx(buf, w, h, x, y, 16, 75, 42);
    }

    // UFO flies in, hovers in center to fire tractor beam, then flies out
    const cx = Math.floor((w - 9) / 2);
    let ux = cx;
    let beamOn = false;
    if (f < 8) {
      ux = Math.round(-9 + (f / 8) * (cx + 9));
    } else if (f < 24) {
      ux = cx;
      beamOn = true;
    } else {
      ux = Math.round(cx + ((f - 24) / 8) * (w - cx + 2));
    }
    const uy = Math.max(1, Math.floor(h * 0.16) + Math.round(Math.sin(f * 0.6) * 1));

    // Glowing green tractor beam cone
    if (beamOn) {
      const beamCx = ux + 4;
      for (let y = uy + 5; y < h - 1; y++) {
        const progress = (y - (uy + 5)) / Math.max(1, h - 1 - (uy + 5));
        const halfW = Math.round(1 + progress * 4);
        const pulse = ((y - f) % 3 === 0) ? 0.85 : 0.40;
        for (let dx = -halfW; dx <= halfW; dx++) {
          blendPx(buf, w, h, beamCx + dx, y, 52, 255, 140, pulse);
        }
      }
    }

    const lightCol = f % 2 === 0 ? [250, 204, 21] : [236, 72, 153];
    drawSprite(buf, w, h, ufoSpr, {
      C: [56, 189, 248],
      S: [148, 163, 184],
      L: lightCol,
    }, ux, uy);

    frames.push(buf);
  }
  return { name: 'OVNI Rayon Tracteur', fps: 10, frames };
}

export function generateTemplate(id, w, h) {
  switch (id) {
    case 'santa': return genSantaSleigh(w, h);
    case 'tree': return genChristmasTree(w, h);
    case 'fireworks': return genFireworks(w, h);
    case 'rocket': return genSpaceRocket(w, h);
    case 'pacman': return genPacMan(w, h);
    case 'aquarium': return genAquarium(w, h);
    case 'invader': return genInvader(w, h);
    case 'halloween': return genHalloween(w, h);
    case 'snowman': return genSnowman(w, h);
    case 'synthwave': return genSynthwave(w, h);
    case 'storm': return genStorm(w, h);
    case 'dino': return genDinoRunner(w, h);
    case 'campfire': return genCampfire(w, h);
    case 'nyan': return genNyanCat(w, h);
    case 'ufo': return genUFO(w, h);
    case 'heart':
    default: return genHeart(w, h);
  }
}
