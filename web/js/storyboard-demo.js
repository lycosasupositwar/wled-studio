// Demo Storyboard Generator: "The Pixel Art Adventurer" (3 scenes adapted to each panel's native resolution!)
// Scene 1: Jungle & Vine Climb (exits top)
// Scene 2: Wooden Bridge over River (enters bottom-left, runs across bridge, exits right)
// Scene 3: Treasure Cave (enters left, opens glowing golden chest & celebrates!)

function mk(w, h) {
  return new Uint8ClampedArray(w * h * 3);
}

function px(buf, w, h, x, y, r, g, b) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const o = (y * w + x) * 3;
  buf[o] = r; buf[o + 1] = g; buf[o + 2] = b;
}

function fillRect(buf, w, h, x0, y0, rw, rh, r, g, b) {
  for (let y = y0; y < y0 + rh; y++) {
    for (let x = x0; x < x0 + rw; x++) px(buf, w, h, x, y, r, g, b);
  }
}

// Compact Pixel Art Adventurer (works crisp on 8x8, 16x16, and 32x32!)
function drawAdventurer(buf, w, h, cx, feetY, pose, scale = 1) {
  // pose: 'runA' | 'runB' | 'climbA' | 'climbB' | 'cheer'
  const put = (dx, dy, r, g, b) => {
    for (let sy = 0; sy < scale; sy++) {
      for (let sx = 0; sx < scale; sx++) {
        px(buf, w, h, cx + dx * scale + sx, feetY + dy * scale + sy, r, g, b);
      }
    }
  };
  // Explorer hat (brown + gold band)
  put(-1, -5, 130, 72, 28); put(0, -5, 165, 95, 38); put(1, -5, 130, 72, 28);
  put(0, -6, 150, 82, 32);
  // Face
  put(0, -4, 255, 205, 165); put(1, -4, 255, 205, 165);
  // Tunic (emerald/teal) + backpack (amber)
  put(-1, -3, 217, 119, 6); put(0, -3, 16, 185, 129); put(1, -3, 16, 185, 129);
  put(0, -2, 14, 150, 105); put(1, -2, 14, 150, 105);

  if (pose === 'climbA') {
    put(1, -4, 255, 205, 165); // right arm up
    put(-1, -2, 255, 205, 165);
    put(0, -1, 59, 130, 246); put(1, 0, 59, 130, 246);
  } else if (pose === 'climbB') {
    put(-1, -4, 255, 205, 165); // left arm up
    put(1, -2, 255, 205, 165);
    put(0, 0, 59, 130, 246); put(1, -1, 59, 130, 246);
  } else if (pose === 'cheer') {
    put(-1, -5, 255, 205, 165); put(2, -5, 255, 205, 165); // arms raised!
    put(0, -1, 59, 130, 246); put(1, -1, 59, 130, 246);
  } else if (pose === 'runA') {
    put(-1, -1, 59, 130, 246); put(1, 0, 59, 130, 246);
  } else {
    put(0, 0, 59, 130, 246); put(1, -1, 59, 130, 246);
  }
}

/* ==================== SCENE 1 : JUNGLE & VINE CLIMB ==================== */
function buildScene1Vine(w, h) {
  const frames = [];
  const total = 18;
  const vineX = Math.floor(w * 0.62);
  const scale = Math.min(w, h) >= 28 ? 2 : 1;
  const groundY = h - Math.max(1, Math.floor(h * 0.12));

  for (let f = 0; f < total; f++) {
    const buf = mk(w, h);
    // Deep jungle twilight sky
    for (let y = 0; y < groundY; y++) {
      const k = y / Math.max(1, groundY);
      fillRect(buf, w, h, 0, y, w, 1, Math.round(6 + k * 8), Math.round(28 + k * 20), Math.round(40 + k * 14));
    }
    // Lush grassy floor
    fillRect(buf, w, h, 0, groundY, w, h - groundY, 20, 135, 55);
    fillRect(buf, w, h, 0, groundY, w, 1, 52, 211, 105);

    // Jungle canopy leaves at top-left
    for (let x = 0; x < Math.floor(w * 0.45); x++) {
      px(buf, w, h, x, 0, 16, 115, 48);
      if (x % 2 === 0) px(buf, w, h, x, 1, 22, 145, 60);
    }

    // Climbing vine with swaying leaves from top to ground
    for (let y = 0; y < groundY; y++) {
      const sway = Math.round(Math.sin(y * 0.35 + f * 0.25) * 0.6);
      px(buf, w, h, vineX + sway, y, 34, 197, 94);
      if (y % 4 === 1) px(buf, w, h, vineX + sway + 1, y, 74, 222, 128);
      if (y % 4 === 3) px(buf, w, h, vineX + sway - 1, y, 22, 163, 74);
    }

    // Adventurer walks in (f 0..5), climbs vine up and exits top (f 6..16), empty vine on last frame (17)
    if (f <= 5) {
      const x = Math.round(-1 + (f / 5) * (vineX - 1));
      drawAdventurer(buf, w, h, x, groundY - 1, f % 2 === 0 ? 'runA' : 'runB', scale);
    } else if (f < total - 1) {
      const t = (f - 5) / (total - 6);
      const y = Math.round((groundY - 1) - t * (groundY + 5 * scale));
      drawAdventurer(buf, w, h, vineX - scale, y, f % 2 === 0 ? 'climbA' : 'climbB', scale);
    }
    frames.push(buf);
  }
  return { name: '1-Aventurier Liane', width: w, height: h, fps: 9, frames };
}

/* ==================== SCENE 2 : WOODEN BRIDGE OVER RIVER ==================== */
function buildScene2Bridge(w, h) {
  const frames = [];
  const total = 20;
  const scale = Math.min(w, h) >= 28 ? 2 : 1;
  const bridgeY = Math.floor(h * 0.66);
  const riverY = Math.max(bridgeY + 2, h - Math.max(2, Math.floor(h * 0.20)));

  for (let f = 0; f < total; f++) {
    const buf = mk(w, h);
    // Sunset mountain sky
    for (let y = 0; y < riverY; y++) {
      const k = y / Math.max(1, riverY);
      fillRect(buf, w, h, 0, y, w, 1, Math.round(35 + k * 65), Math.round(18 + k * 25), Math.round(68 + k * 22));
    }
    // Distant mountain silhouette
    for (let x = 0; x < w; x++) {
      const mh = Math.max(2, Math.round(Math.sin(x * 0.28) * (h * 0.16) + h * 0.22));
      for (let y = bridgeY - mh; y < bridgeY; y++) {
        if (y >= 0) px(buf, w, h, x, y, 42, 32, 68);
      }
    }
    // Flowing blue river with white ripples
    for (let y = riverY; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const ripple = (x + f + y * 2) % 6 === 0;
        px(buf, w, h, x, y, ripple ? 180 : 18, ripple ? 235 : 95, ripple ? 255 : 210);
      }
    }
    // Wooden bridge planks + side ropes
    for (let x = 0; x < w; x++) {
      const sag = Math.round(Math.sin((x / Math.max(1, w - 1)) * Math.PI) * Math.max(1, Math.floor(h * 0.06)));
      const py = bridgeY + sag;
      px(buf, w, h, x, py, 165, 95, 40);
      px(buf, w, h, x, py + 1, 115, 62, 24);
      if (x % 4 === 0) {
        px(buf, w, h, x, py - 2, 140, 82, 36);
        px(buf, w, h, x, py - 1, 140, 82, 36);
      } else {
        px(buf, w, h, x, py - 2, 210, 165, 95);
      }
    }

    // Adventurer climbs up onto left of bridge (f 0..3), then runs across bridge & exits right (f 4..18)
    if (f <= 3) {
      const y = Math.round(h + 2 - (f / 3) * (h - bridgeY + 2));
      drawAdventurer(buf, w, h, Math.max(1, Math.floor(w * 0.12)), y, f % 2 === 0 ? 'climbA' : 'climbB', scale);
    } else if (f < total - 1) {
      const t = (f - 4) / (total - 5);
      const x = Math.round(w * 0.12 + t * (w * 0.96 + 2 * scale));
      const sag = Math.round(Math.sin(Math.min(1, Math.max(0, x / Math.max(1, w - 1))) * Math.PI) * Math.max(1, Math.floor(h * 0.06)));
      const hop = (f === 10 || f === 11) ? 2 * scale : 0; // playful jump mid-bridge!
      drawAdventurer(buf, w, h, x, bridgeY + sag - 1 - hop, f % 2 === 0 ? 'runA' : 'runB', scale);
    }
    frames.push(buf);
  }
  return { name: '2-Aventurier Pont', width: w, height: h, fps: 10, frames };
}

/* ==================== SCENE 3 : TREASURE CAVE ==================== */
function buildScene3Treasure(w, h) {
  const frames = [];
  const total = 20;
  const scale = Math.min(w, h) >= 28 ? 2 : 1;
  const floorY = h - Math.max(1, Math.floor(h * 0.15));
  const chestX = Math.max(4, Math.floor(w * 0.65));

  for (let f = 0; f < total; f++) {
    const buf = mk(w, h);
    // Dark rocky cave interior
    fillRect(buf, w, h, 0, 0, w, floorY, 14, 12, 24);
    fillRect(buf, w, h, 0, floorY, w, h - floorY, 55, 48, 65);
    // Cave ceiling stalactites
    for (let x = 0; x < w; x++) {
      const st = (x * 7) % 3;
      for (let y = 0; y <= st; y++) px(buf, w, h, x, y, 34, 30, 48);
    }

    // Flickering wall torch on left
    const tx = Math.max(2, Math.floor(w * 0.18));
    const ty = Math.max(3, Math.floor(h * 0.35));
    px(buf, w, h, tx, ty + 1, 130, 75, 30);
    px(buf, w, h, tx, ty + 2, 100, 55, 22);
    px(buf, w, h, tx, ty, 255, f % 2 === 0 ? 185 : 135, 25);
    px(buf, w, h, tx, ty - 1, 255, f % 2 === 0 ? 245 : 195, 70);

    // Treasure chest (closed until f >= 10, then opens with golden light & diamond!)
    const opened = f >= 10;
    const cw = Math.max(3, 3 * scale);
    const ch = Math.max(2, 2 * scale);
    fillRect(buf, w, h, chestX, floorY - ch, cw, ch, 155, 85, 28);
    fillRect(buf, w, h, chestX, floorY - ch, cw, 1, 250, 204, 21); // gold trim
    if (opened) {
      // Open lid + glowing cyan diamond & rising gold sparkles!
      fillRect(buf, w, h, chestX, floorY - ch - scale, cw, scale, 250, 204, 21);
      const lift = Math.min(4 * scale, (f - 10));
      px(buf, w, h, chestX + Math.floor(cw / 2), floorY - ch - 1 - lift, 56, 235, 255);
      px(buf, w, h, chestX + Math.floor(cw / 2) - 1, floorY - ch - lift, 140, 248, 255);
      px(buf, w, h, chestX + Math.floor(cw / 2) + 1, floorY - ch - lift, 140, 248, 255);
      // Golden celebration sparks
      for (let s = 0; s < 5; s++) {
        const sx = chestX + Math.round(Math.sin(f * 0.9 + s * 1.7) * (3 + scale * 2));
        const sy = floorY - ch - 1 - ((f - 10 + s * 2) % Math.max(4, floorY - 2));
        px(buf, w, h, sx, sy, 255, 230, 80);
      }
    }

    // Adventurer runs in from left (f 0..9), then jumps & cheers beside chest (f 10..19)
    if (f < 10) {
      const x = Math.round(-1 + (f / 9) * (chestX - 2 * scale));
      drawAdventurer(buf, w, h, x, floorY - 1, f % 2 === 0 ? 'runA' : 'runB', scale);
    } else {
      const jump = (f % 4 < 2) ? scale : 0;
      drawAdventurer(buf, w, h, chestX - 2 * scale, floorY - 1 - jump, 'cheer', scale);
    }
    frames.push(buf);
  }
  return { name: '3-Aventurier Trésor', width: w, height: h, fps: 10, frames };
}

export function buildAdventurerStoryboard(devices, fallbackW, fallbackH) {
  const devs = (devices && devices.length > 0)
    ? devices
    : [{ id: 'wled-main', name: 'Panneau 1', width: fallbackW || 16, height: fallbackH || 16 }];

  const d1 = devs[0];
  const d2 = devs[1 % devs.length];
  const d3 = devs[2 % devs.length];

  const s1 = buildScene1Vine(d1.width || fallbackW || 16, d1.height || fallbackH || 16);
  const s2 = buildScene2Bridge(d2.width || fallbackW || 16, d2.height || fallbackH || 16);
  const s3 = buildScene3Treasure(d3.width || fallbackW || 16, d3.height || fallbackH || 16);

  return {
    scenes: [
      { device: d1, anim: s1 },
      { device: d2, anim: s2 },
      { device: d3, anim: s3 },
    ],
  };
}
