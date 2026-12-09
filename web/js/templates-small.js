// Dedicated pixel-perfect 8x8 and 16x16 animation templates for all 16 scenes

function mkFrame(w, h) {
  return new Uint8ClampedArray(w * h * 3);
}

function setPx(buf, w, h, x, y, r, g, b) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const o = (y * w + x) * 3;
  buf[o] = r; buf[o + 1] = g; buf[o + 2] = b;
}

function drawSprite(buf, w, h, sprite, pal, ox, oy) {
  for (let sy = 0; sy < sprite.length; sy++) {
    const row = sprite[sy];
    for (let sx = 0; sx < row.length; sx++) {
      const c = pal[row[sx]];
      if (c) setPx(buf, w, h, ox + sx, oy + sy, c[0], c[1], c[2]);
    }
  }
}

function fillBg(buf, w, h, r, g, b) {
  for (let i = 0; i < w * h; i++) {
    buf[i * 3] = r; buf[i * 3 + 1] = g; buf[i * 3 + 2] = b;
  }
}

/* =====================================================================
 *  TIER 1 : 8x8 MICRO PIXEL ART (every single pixel handcrafted!)
 * ===================================================================== */
export function generateTemplate8x8(id, w, h) {
  const ox = Math.floor((w - 8) / 2);
  const oy = Math.floor((h - 8) / 2);

  switch (id) {
    case 'halloween': {
      // Crisp 8x8 carved pumpkin with flickering eyes & mouth
      const spr = [
        '...GG...',
        '.OOOOOO.',
        'OOYOOYOO',
        'OOOOOOOO',
        'OOOYOOOO',
        'OYYYYYYO',
        '.OOOOOO.',
        '..DDDD..',
      ];
      const frames = Array.from({ length: 12 }, (_, f) => {
        const buf = mkFrame(w, h);
        fillBg(buf, w, h, 14, 4, 28);
        const k = 0.65 + 0.35 * Math.sin(f * 1.1);
        drawSprite(buf, w, h, spr, {
          G: [40, 185, 55],
          O: [255, 115, 10],
          D: [185, 65, 5],
          Y: [Math.round(255 * k), Math.round(230 * k), Math.round(45 * k)],
        }, ox, oy);
        return buf;
      });
      return { name: 'Halloween 8×8', fps: 8, frames };
    }

    case 'nyan': {
      // Iconic 8x8 Nyan Cat (Pop-Tart + grey cat head + animated 4-band rainbow!)
      const rCols = [[255, 30, 30], [255, 180, 0], [40, 225, 70], [40, 160, 255]];
      const frames = Array.from({ length: 16 }, (_, f) => {
        const buf = mkFrame(w, h);
        fillBg(buf, w, h, 8, 22, 62);
        // Star
        setPx(buf, w, h, ((7 - f) % w + w) % w, 0, 255, 255, 255);
        setPx(buf, w, h, ((11 - f) % w + w) % w, 7, 200, 230, 255);
        // Rainbow tail on left
        for (let x = 0; x < 3; x++) {
          const shift = (x + f) % 2;
          for (let b = 0; b < 4; b++) {
            const c = rCols[b];
            setPx(buf, w, h, ox + x, oy + 2 + b + (shift ? 0 : 0), c[0], c[1], c[2]);
          }
        }
        const bob = f % 2;
        const cat = [
          '..TTT...',
          '.TPPPTG.',
          '.TPKPTGG',
          '.TPPPTGW',
          '..TTT.GG',
        ];
        drawSprite(buf, w, h, cat, {
          T: [245, 200, 135],
          P: [255, 125, 195],
          K: [230, 40, 140],
          G: [170, 180, 195],
          W: [255, 255, 255],
        }, ox, oy + 1 + bob);
        return buf;
      });
      return { name: 'Nyan Cat 8×8', fps: 8, frames };
    }

    case 'santa': {
      // Flying Santa sleigh + Rudolph scrolling across 8x8 starry night
      const spr = [
        '.W.....A',
        'RR.G.BBN',
        'RRRR.BB.',
        '.GGG....',
      ];
      const pal = {
        W: [255, 255, 255], R: [240, 25, 40], G: [250, 204, 21],
        B: [175, 105, 50], A: [220, 175, 110], N: [255, 30, 30],
      };
      const frames = Array.from({ length: 18 }, (_, f) => {
        const buf = mkFrame(w, h);
        fillBg(buf, w, h, 5, 10, 32);
        setPx(buf, w, h, w - 1, 0, 255, 235, 120); // moon
        for (let x = 0; x < w; x++) setPx(buf, w, h, x, h - 1, 210, 230, 255); // snow
        const sx = -8 + f;
        const sy = 1 + (f % 4 < 2 ? 0 : 1);
        setPx(buf, w, h, sx - 1, sy + 2, 255, 215, 60); // magic spark
        drawSprite(buf, w, h, spr, pal, sx, sy);
        return buf;
      });
      return { name: 'Traîneau Noël 8×8', fps: 6, frames };
    }

    case 'tree': {
      const spr = [
        '...Y....',
        '...G....',
        '..GGG...',
        '.GGRGG..',
        '.GBGGG..',
        'GGGGYGG.',
        '...B....',
        'WWWWWWWW',
      ];
      const lights = [[255, 40, 60], [56, 189, 248], [250, 204, 21], [236, 72, 153]];
      const frames = Array.from({ length: 12 }, (_, f) => {
        const buf = mkFrame(w, h);
        fillBg(buf, w, h, 4, 8, 22);
        drawSprite(buf, w, h, spr, {
          Y: [255, 225, 50],
          G: [18, 145, 52],
          R: lights[f % 4],
          B: lights[(f + 2) % 4],
          W: [215, 235, 255],
        }, ox, oy);
        return buf;
      });
      return { name: 'Sapin Noël 8×8', fps: 6, frames };
    }

    case 'snowman': {
      const sprA = [
        '..KKKK..',
        '..RRRR..',
        '..WKWK..',
        '..WWO...',
        'B.RRRR.B',
        '.WWWWWW.',
        '.WWKWWW.',
        'SSSSSSSS',
      ];
      const sprB = [
        '..KKKK..',
        '..RRRR..',
        '..WKWK..',
        'B.WWO..B',
        '..RRRR..',
        '.WWWWWW.',
        '.WWKWWW.',
        'SSSSSSSS',
      ];
      const pal = {
        K: [20, 24, 34], R: [235, 35, 55], W: [240, 248, 255],
        O: [255, 125, 20], B: [140, 82, 36], S: [195, 225, 255],
      };
      const frames = Array.from({ length: 12 }, (_, f) => {
        const buf = mkFrame(w, h);
        fillBg(buf, w, h, 8, 20, 48);
        drawSprite(buf, w, h, f % 4 < 2 ? sprA : sprB, pal, ox, oy);
        setPx(buf, w, h, (f * 3) % w, f % h, 255, 255, 255);
        return buf;
      });
      return { name: 'Bonhomme Neige 8×8', fps: 6, frames };
    }

    case 'pacman': {
      const pacO = ['..YY.', '.YYY.', '.YY..', '.YYY.', '..YY.'];
      const pacC = ['..YY.', '.YYYY', '.YYYY', '.YYYY', '..YY.'];
      const gh = ['.RRR.', 'RWRWR', 'RRRRR', 'RRRRR', 'R.R.R'];
      const pal = { Y: [255, 215, 0], R: [255, 35, 35], W: [255, 255, 255] };
      const frames = Array.from({ length: 18 }, (_, f) => {
        const buf = mkFrame(w, h);
        for (let x = 0; x < w; x++) { setPx(buf, w, h, x, 0, 30, 80, 240); setPx(buf, w, h, x, h - 1, 30, 80, 240); }
        const px = -5 + f;
        for (let d = 2; d < w; d += 2) if (d > px + 3) setPx(buf, w, h, d, 4, 255, 225, 175);
        drawSprite(buf, w, h, f % 2 === 0 ? pacO : pacC, pal, px, 2);
        drawSprite(buf, w, h, gh, pal, px - 6, 2);
        return buf;
      });
      return { name: 'Pac-Man 8×8', fps: 8, frames };
    }

    case 'heart': {
      const big = [
        '........', '.RR..RR.', 'RWRRRRRR', 'RRRRRRRR',
        '.RRRRRR.', '..RRRR..', '...RR...', '........',
      ];
      const small = [
        '........', '........', '..R..R..', '.RWRRRR.',
        '..RRRR..', '...RR...', '........', '........',
      ];
      const seq = [small, big, big, small, big, small, small, small];
      const frames = seq.map((spr, i) => {
        const buf = mkFrame(w, h);
        drawSprite(buf, w, h, spr, {
          R: i === 1 || i === 4 ? [255, 30, 95] : [205, 18, 60],
          W: [255, 200, 220],
        }, ox, oy);
        return buf;
      });
      return { name: 'Cœur 8×8', fps: 8, frames };
    }

    case 'invader': {
      const a = ['.G...G..', '..GGG...', '.GWGWG..', 'GGGGGGG.', 'G.GGG.G.', '..G.G...'];
      const b = ['G.....G.', '.GGGGG..', '.GWGWG..', 'GGGGGGG.', '.GGGGG..', '.G...G..'];
      const frames = Array.from({ length: 12 }, (_, f) => {
        const buf = mkFrame(w, h);
        drawSprite(buf, w, h, f % 2 === 0 ? a : b, {
          G: f % 2 === 0 ? [34, 211, 238] : [139, 92, 246],
          W: [255, 255, 255],
        }, ox, oy);
        setPx(buf, w, h, ox + 3, oy + 6 + (f % 2), 255, 50, 120);
        return buf;
      });
      return { name: 'Invader 8×8', fps: 6, frames };
    }

    case 'fireworks': {
      const cols = [[255, 80, 50], [56, 189, 248], [236, 72, 153]];
      const frames = Array.from({ length: 18 }, (_, f) => {
        const buf = mkFrame(w, h);
        const phase = f % 6;
        const c = cols[Math.floor(f / 6) % 3];
        const cx = 2 + (Math.floor(f / 6) * 2) % 4;
        if (phase < 3) {
          setPx(buf, w, h, cx, 7 - phase * 2, 255, 240, 180);
        } else {
          const r = phase - 2;
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            setPx(buf, w, h, cx + Math.cos(a) * r, 3 + Math.sin(a) * r, c[0], c[1], c[2]);
          }
        }
        return buf;
      });
      return { name: 'Feu d’Artifice 8×8', fps: 8, frames };
    }

    case 'rocket': {
      const spr = ['.R...', 'RWWR.', 'FWWBR', 'RWWR.', '.R...'];
      const frames = Array.from({ length: 14 }, (_, f) => {
        const buf = mkFrame(w, h);
        fillBg(buf, w, h, 5, 6, 20);
        setPx(buf, w, h, ((7 - f) % w + w) % w, 0, 255, 255, 255);
        setPx(buf, w, h, ((11 - f) % w + w) % w, 7, 180, 210, 255);
        drawSprite(buf, w, h, spr, {
          R: [239, 68, 68], W: [245, 248, 255], B: [56, 189, 248],
          F: f % 2 === 0 ? [255, 215, 30] : [255, 95, 20],
        }, ox + 1, oy + 1 + (f % 4 < 2 ? 0 : 1));
        return buf;
      });
      return { name: 'Fusée 8×8', fps: 8, frames };
    }

    case 'ufo': {
      const spr = ['..CCC...', '.CGGGC..', 'SLSLSLSL'];
      const frames = Array.from({ length: 16 }, (_, f) => {
        const buf = mkFrame(w, h);
        fillBg(buf, w, h, 5, 8, 22);
        for (let x = 0; x < w; x++) setPx(buf, w, h, x, h - 1, 20, 95, 50);
        const beam = f >= 4 && f < 12;
        if (beam) {
          for (let y = 3; y < h - 1; y++) {
            const hw = y - 2;
            for (let dx = -Math.min(2, hw); dx <= Math.min(2, hw); dx++) {
              setPx(buf, w, h, ox + 3 + dx, y, 40, (y + f) % 2 === 0 ? 255 : 150, 120);
            }
          }
        }
        drawSprite(buf, w, h, spr, {
          C: [80, 215, 255], G: [74, 222, 128], S: [190, 205, 220],
          L: f % 2 === 0 ? [250, 204, 21] : [236, 72, 153],
        }, ox, oy + (f % 2));
        return buf;
      });
      return { name: 'OVNI 8×8', fps: 8, frames };
    }

    case 'dino': {
      const dA = ['..GGG', '..GWG', 'G.GG.', 'GGGG.', '.G.G.'];
      const dB = ['..GGG', '..GWG', 'G.GG.', 'GGGG.', '..G..'];
      const frames = Array.from({ length: 16 }, (_, f) => {
        const buf = mkFrame(w, h);
        fillBg(buf, w, h, 10, 14, 26);
        for (let x = 0; x < w; x++) setPx(buf, w, h, x, h - 1, 210, 170, 90);
        const cx = 9 - f;
        setPx(buf, w, h, cx, h - 2, 34, 197, 94);
        setPx(buf, w, h, cx, h - 3, 34, 197, 94);
        const jump = (cx >= 1 && cx <= 5) ? 2 : 0;
        drawSprite(buf, w, h, f % 2 === 0 ? dA : dB, { G: [52, 211, 153], W: [255, 255, 255] }, 1, h - 6 - jump);
        return buf;
      });
      return { name: 'Dino 8×8', fps: 8, frames };
    }

    case 'aquarium': {
      const nemo = ['O.OO', 'OWOO', 'O.OO'];
      const frames = Array.from({ length: 16 }, (_, f) => {
        const buf = mkFrame(w, h);
        fillBg(buf, w, h, 4, 28, 72);
        for (let x = 0; x < w; x++) setPx(buf, w, h, x, h - 1, 195, 165, 100);
        setPx(buf, w, h, 1, h - 2, 20, 185, 100);
        setPx(buf, w, h, 1 + (f % 2), h - 3, 20, 185, 100);
        setPx(buf, w, h, 6, h - 2 - (f % 6), 200, 245, 255);
        drawSprite(buf, w, h, nemo, { O: [255, 115, 20], W: [255, 255, 255] }, -4 + f, 2 + (f % 4 < 2 ? 0 : 1));
        return buf;
      });
      return { name: 'Aquarium 8×8', fps: 8, frames };
    }

    case 'synthwave': {
      const frames = Array.from({ length: 12 }, (_, f) => {
        const buf = mkFrame(w, h);
        for (let y = 0; y < 5; y++) {
          for (let x = 0; x < w; x++) setPx(buf, w, h, x, y, 40 + y * 22, 8, 70 + y * 10);
        }
        // Sun
        for (let y = 1; y <= 4; y++) {
          for (let x = 2; x <= 5; x++) setPx(buf, w, h, x, y, 255, 220 - y * 40, 40 + y * 20);
        }
        for (let x = 0; x < w; x++) setPx(buf, w, h, x, 5, 244, 63, 180);
        for (let y = 6; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const on = ((y + f) % 2 === 0) || (x % 3 === 1);
            setPx(buf, w, h, x, y, on ? 25 : 10, on ? 210 : 5, on ? 255 : 28);
          }
        }
        return buf;
      });
      return { name: 'Synthwave 8×8', fps: 8, frames };
    }

    case 'storm': {
      const frames = Array.from({ length: 16 }, (_, f) => {
        const buf = mkFrame(w, h);
        const flash = f === 4 || f === 5 || f === 12;
        fillBg(buf, w, h, flash ? 40 : 6, flash ? 50 : 10, flash ? 85 : 24);
        for (let x = 0; x < w; x++) { setPx(buf, w, h, x, 0, 70, 75, 95); setPx(buf, w, h, x, 1, 55, 60, 80); }
        setPx(buf, w, h, (7 - f + 16) % w, 2 + (f % 6), 110, 185, 255);
        setPx(buf, w, h, (11 - f + 16) % w, 2 + ((f + 3) % 6), 110, 185, 255);
        if (flash) {
          setPx(buf, w, h, 4, 2, 255, 255, 255);
          setPx(buf, w, h, 3, 3, 255, 255, 255);
          setPx(buf, w, h, 4, 4, 255, 255, 255);
          setPx(buf, w, h, 5, 5, 255, 255, 255);
          setPx(buf, w, h, 4, 6, 255, 255, 255);
          setPx(buf, w, h, 4, 7, 255, 255, 255);
        }
        return buf;
      });
      return { name: 'Orage 8×8', fps: 10, frames };
    }

    case 'campfire':
    default: {
      const frames = Array.from({ length: 12 }, (_, f) => {
        const buf = mkFrame(w, h);
        fillBg(buf, w, h, 5, 7, 18);
        setPx(buf, w, h, 1, 0, 230, 240, 255);
        setPx(buf, w, h, 6, 1, 200, 220, 255);
        for (let x = 2; x <= 5; x++) setPx(buf, w, h, x, 7, 125, 70, 28);
        const sway = f % 2;
        setPx(buf, w, h, 3, 6, 255, 235, 110); setPx(buf, w, h, 4, 6, 255, 235, 110);
        setPx(buf, w, h, 2, 6, 255, 120, 15); setPx(buf, w, h, 5, 6, 255, 120, 15);
        setPx(buf, w, h, 3 + sway, 5, 255, 200, 50); setPx(buf, w, h, 4 - sway, 5, 255, 115, 15);
        setPx(buf, w, h, 3 + sway, 4, 235, 55, 10);
        setPx(buf, w, h, 3 + (f % 3 - 1), 3 - (f % 3), 255, 180, 40);
        return buf;
      });
      return { name: 'Feu de Camp 8×8', fps: 8, frames };
    }
  }
}

/* =====================================================================
 *  TIER 2 : 16x16 PIXEL ART (compact sprites scaled cleanly for 16x16)
 * ===================================================================== */
export function generateTemplate16x16(id, w, h) {
  const ox = Math.floor((w - 16) / 2);
  const oy = Math.floor((h - 16) / 2);

  switch (id) {
    case 'halloween': {
      // Crisp 14x12 Jack-o'-Lantern centered on 16x16 with golden moon + bat
      const pumpkin = [
        '......GG......',
        '....DDOODD....',
        '..DOOOOOOOOD..',
        '.DOOODDOODDOD.',
        'DOOLLLOOLLLOOD',
        'DOLLLLOOLLLLOD',
        'DOOOOOLLOOOOOD',
        'DOOLOOOOOOLOOD',
        '.DOLLLLLLLLOD.',
        '.DDOOLLLLOOOD.',
        '..DDOOOOOODD..',
        '....DDDDDD....',
      ];
      const frames = Array.from({ length: 18 }, (_, f) => {
        const buf = mkFrame(w, h);
        fillBg(buf, w, h, 22, 6, 44);
        // Moon top-right
        for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) setPx(buf, w, h, w - 4 + dx, 1 + dy, 255, 232, 130);
        // Flying bat
        const bx = -4 + f;
        setPx(buf, w, h, bx, 2 + (f % 2), 15, 10, 25);
        setPx(buf, w, h, bx + 1, 2, 255, 35, 35);
        setPx(buf, w, h, bx + 2, 2 + (f % 2), 15, 10, 25);
        const fl = 0.75 + 0.25 * Math.sin(f * 1.2);
        drawSprite(buf, w, h, pumpkin, {
          G: [40, 180, 55], D: [185, 62, 5], O: [255, 118, 12],
          L: [Math.round(255 * fl), Math.round(235 * fl), Math.round(50 * fl)],
        }, ox + 1, oy + 4);
        return buf;
      });
      return { name: 'Halloween 16×16', fps: 8, frames };
    }

    case 'nyan': {
      // Crisp 11x7 Nyan Cat centered on 16x16 with full 5-band wavy rainbow
      const catA = [
        '.KKKKKK....',
        'KTTTTTTKK.K',
        'KTPKPPKTGGG',
        'KTPPPPKGWKW',
        'KTPKPPKGCKC',
        'KTTTTTTKGGG',
        '.GG.GG..GG.',
      ];
      const catB = [
        '.KKKKKK....',
        'KTTTTTTKK.K',
        'KTPKPPKTGGG',
        'KTPPPPKGWKW',
        'KTPKPPKGCKC',
        'KTTTTTTKGGG',
        'GG..GG.GG..',
      ];
      const pal = {
        K: [18, 18, 28], T: [245, 205, 145], P: [255, 130, 195],
        G: [165, 175, 190], W: [255, 255, 255], C: [255, 110, 145],
      };
      const rCols = [[255, 30, 30], [255, 165, 0], [255, 235, 0], [40, 225, 70], [40, 165, 255]];
      const frames = Array.from({ length: 20 }, (_, f) => {
        const buf = mkFrame(w, h);
        fillBg(buf, w, h, 8, 26, 72);
        setPx(buf, w, h, ((15 - f * 2) % w + w) % w, 1, 255, 255, 255);
        setPx(buf, w, h, ((9 - f * 2) % w + w) % w, h - 2, 200, 230, 255);
        for (let x = 0; x <= ox + 5; x++) {
          const wv = Math.floor((x + f) / 3) % 2;
          for (let b = 0; b < 5; b++) setPx(buf, w, h, x, oy + 5 + b + wv, rCols[b][0], rCols[b][1], rCols[b][2]);
        }
        drawSprite(buf, w, h, f % 2 === 0 ? catA : catB, pal, ox + 5, oy + 4 + (f % 4 < 2 ? 0 : 1));
        return buf;
      });
      return { name: 'Nyan Cat 16×16', fps: 10, frames };
    }

    case 'santa': {
      // Compact 14x6 flying Santa + Rudolph tailored for 16x16
      const sprA = [
        '..WW........A.',
        '.RRRR..G...BBN',
        '.RRRRRGG.BBBB.',
        '.RRRRRRR.B..B.',
        '..GGGGG.......',
      ];
      const sprB = [
        '..WW.......A..',
        '.RRRR..G..BBN.',
        '.RRRRRGG.BBBB.',
        '.RRRRRRR..BB..',
        '..GGGGG.......',
      ];
      const pal = {
        W: [255, 255, 255], R: [235, 25, 40], G: [250, 204, 21],
        B: [170, 100, 48], A: [220, 175, 110], N: [255, 30, 30],
      };
      const frames = Array.from({ length: 28 }, (_, f) => {
        const buf = mkFrame(w, h);
        fillBg(buf, w, h, 6, 12, 36);
        setPx(buf, w, h, w - 2, 1, 255, 235, 120);
        setPx(buf, w, h, w - 3, 2, 255, 235, 120);
        for (let x = 0; x < w; x++) setPx(buf, w, h, x, h - 1, 215, 235, 255);
        const sx = Math.round(-14 + (f / 28) * (w + 16));
        const sy = 4 + Math.round(Math.sin((f / 28) * Math.PI * 2) * 1.5);
        setPx(buf, w, h, sx - 1, sy + 3, 255, 215, 65);
        setPx(buf, w, h, sx - 3, sy + 3, 255, 190, 40);
        drawSprite(buf, w, h, f % 2 === 0 ? sprA : sprB, pal, sx, sy);
        return buf;
      });
      return { name: 'Traîneau Noël 16×16', fps: 9, frames };
    }

    default:
      return null; // Other 16x16 templates adapt cleanly using the scalable generator
  }
}
