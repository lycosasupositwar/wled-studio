package engine

import (
	"fmt"
	"math"
	"math/rand"
	"sync"
	"time"
)

/* ============================================================
   1. CARDIAC COHERENCE / GUIDED BREATHING (5s inhale / 5s exhale)
   ============================================================ */

func (e *Engine) StartBreathing(inhaleSec, exhaleSec int) {
	if inhaleSec < 2 || inhaleSec > 12 {
		inhaleSec = 5
	}
	if exhaleSec < 2 || exhaleSec > 12 {
		exhaleSec = 5
	}
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "breathing"
	e.params = map[string]any{"inhale": inhaleSec, "exhale": exhaleSec}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	LogEvent("effect", fmt.Sprintf("🧘 Cohérence Cardiaque (%ds/%ds)", inhaleSec, exhaleSec))

	go func() {
		start := time.Now()
		cycle := float64(inhaleSec + exhaleSec)
		for {
			select {
			case <-stopCh:
				return
			default:
			}
			elapsed := math.Mod(time.Since(start).Seconds(), cycle)
			var phase float64
			if elapsed < float64(inhaleSec) {
				// Smooth ease-in-out inhale (0 -> 1)
				u := elapsed / float64(inhaleSec)
				phase = 0.5 - 0.5*math.Cos(u*math.Pi)
			} else {
				// Smooth ease-in-out exhale (1 -> 0)
				u := (elapsed - float64(inhaleSec)) / float64(exhaleSec)
				phase = 0.5 + 0.5*math.Cos(u*math.Pi)
			}

			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				cx, cy := float64(w-1)/2.0, float64(h-1)/2.0
				maxR := math.Min(cx, cy) + 0.8
				rad := maxR * (0.18 + 0.82*phase)
				for y := 0; y < h; y++ {
					for x := 0; x < w; x++ {
						d := math.Hypot(float64(x)-cx, float64(y)-cy)
						if d <= rad+1.2 {
							soft := math.Max(0, 1.0-d/(rad+1.2))
							soft = math.Pow(soft, 0.85) * (0.28 + 0.72*phase)
							// Calm deep indigo -> soothing turquoise at peak inhale
							r := byte(math.Min(255, soft*(30+phase*35)))
							g := byte(math.Min(255, soft*(110+phase*135)))
							b := byte(math.Min(255, soft*(195+phase*60)))
							setPixSafe(buf, w, h, x, y, r, g, b)
						}
					}
				}
				e.send(buf, w, h, "breathing", cfg)
			}
			select {
			case <-stopCh:
				return
			case <-time.After(45 * time.Millisecond):
			}
		}
	}()
}

/* ============================================================
   2. SLEEP TIMER (Gentle brightness fade-out -> Auto Blackout)
   ============================================================ */

var (
	sleepMu     sync.Mutex
	sleepCancel chan struct{}
	sleepEndAt  time.Time
)

// StartSleepTimer smoothly dims the global matrix brightness to 0 over `minutes` and turns LEDs off.
func (m *Manager) StartSleepTimer(minutes int) {
	sleepMu.Lock()
	if sleepCancel != nil {
		close(sleepCancel)
		sleepCancel = nil
	}
	if minutes <= 0 {
		sleepEndAt = time.Time{}
		sleepMu.Unlock()
		return
	}
	if minutes > 180 {
		minutes = 180
	}
	ch := make(chan struct{})
	sleepCancel = ch
	sleepEndAt = time.Now().Add(time.Duration(minutes) * time.Minute)
	sleepMu.Unlock()

	LogEvent("info", fmt.Sprintf("😴 Sleep Timer activé (%d min)", minutes))

	go func() {
		origBri := m.store.Get().Matrix.Brightness
		if origBri <= 0.05 {
			origBri = 0.8
		}
		total := time.Duration(minutes) * time.Minute
		start := time.Now()
		tk := time.NewTicker(5 * time.Second)
		defer tk.Stop()

		for {
			select {
			case <-ch:
				return
			case <-tk.C:
				elapsed := time.Since(start)
				if elapsed >= total {
					m.StopAll()
					cfg := m.store.Get()
					m.dispatcher.Blackout(cfg)
					// Restore original brightness for next day's startup
					mat := cfg.Matrix
					mat.Brightness = origBri
					_ = m.store.UpdateMatrix(mat)
					LogEvent("info", "😴 Sleep Timer terminé — extinction complète")
					return
				}
				remFrac := 1.0 - (float64(elapsed) / float64(total))
				newBri := math.Max(0.04, origBri*remFrac)
				mat := m.store.Get().Matrix
				mat.Brightness = newBri
				_ = m.store.UpdateMatrix(mat)
			}
		}
	}()
}

/* ============================================================
   3. BOARD GAME NIGHT: ANIMATED LED DICE (1-6) & COIN FLIP
   ============================================================ */

func drawDieFace(buf []byte, w, h, val int, r, g, b byte) {
	// Always render a centered square die so rectangular panels (32x8, 32x16) never stretch
	side := minInt(w, h)
	ox := (w - side) / 2
	oy := (h - side) / 2

	// Rounded die border
	for x := 1; x < side-1; x++ {
		setPixSafe(buf, w, h, ox+x, oy, 55, 68, 96)
		setPixSafe(buf, w, h, ox+x, oy+side-1, 55, 68, 96)
	}
	for y := 1; y < side-1; y++ {
		setPixSafe(buf, w, h, ox, oy+y, 55, 68, 96)
		setPixSafe(buf, w, h, ox+side-1, oy+y, 55, 68, 96)
	}

	if side <= 8 {
		// Pixel-perfect symmetric 8x8 die layout
		if val == 1 {
			fillRectSafe(buf, w, h, ox+side/2-1, oy+side/2-1, 2, 2, r, g, b)
			return
		}
		lx, rx := ox+2, ox+side-3
		ty, by := oy+2, oy+side-3
		mx, my := ox+side/2, oy+side/2
		if side%2 == 0 {
			mx, my = ox+side/2-1, oy+side/2-1
		}
		if val == 3 || val == 5 {
			setPixSafe(buf, w, h, mx, my, r, g, b)
		}
		if val >= 2 {
			setPixSafe(buf, w, h, lx, ty, r, g, b)
			setPixSafe(buf, w, h, rx, by, r, g, b)
		}
		if val >= 4 {
			setPixSafe(buf, w, h, rx, ty, r, g, b)
			setPixSafe(buf, w, h, lx, by, r, g, b)
		}
		if val == 6 {
			setPixSafe(buf, w, h, lx, my, r, g, b)
			setPixSafe(buf, w, h, rx, my, r, g, b)
		}
		return
	}

	// Scaled symmetric pips for 9x9, 16x16, 32x32, 64x64+
	pip := maxInt(1, side/6)
	pad := maxInt(2, side/4)
	lx := ox + pad - pip/2
	mx := ox + (side-pip)/2
	rx := ox + side - pad - (pip+1)/2
	ty := oy + pad - pip/2
	my := oy + (side-pip)/2
	by := oy + side - pad - (pip+1)/2

	dot := func(px, py int) {
		fillRectSafe(buf, w, h, px, py, pip, pip, r, g, b)
	}
	if val == 1 || val == 3 || val == 5 {
		dot(mx, my)
	}
	if val >= 2 {
		dot(lx, ty)
		dot(rx, by)
	}
	if val >= 4 {
		dot(rx, ty)
		dot(lx, by)
	}
	if val == 6 {
		dot(lx, my)
		dot(rx, my)
	}
}

// StartDiceRoll animates a rolling LED die and lands on a random 1..6 result.
func (e *Engine) StartDiceRoll() int {
	rng := rand.New(rand.NewSource(time.Now().UnixNano()))
	result := rng.Intn(6) + 1

	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "dice"
	e.params = map[string]any{"result": result}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	LogEvent("info", fmt.Sprintf("🎲 Dé lancé → %d", result))

	go func() {
		for step := 0; step < 14; step++ {
			select {
			case <-stopCh:
				return
			default:
			}
			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				face := rng.Intn(6) + 1
				if step == 13 {
					face = result
				}
				var r, g, b byte = 34, 211, 238
				if step == 13 {
					if result == 6 {
						r, g, b = 250, 204, 21 // Golden 6!
					} else {
						r, g, b = 248, 250, 252
					}
				}
				drawDieFace(buf, w, h, face, r, g, b)
				e.send(buf, w, h, "dice", cfg)
			}
			delay := time.Duration(65+step*18) * time.Millisecond
			select {
			case <-stopCh:
				return
			case <-time.After(delay):
			}
		}
		// Hold final result cleanly on screen
		for {
			select {
			case <-stopCh:
				return
			case <-time.After(400 * time.Millisecond):
				cfg := e.store.Get()
				w, h := e.targetDimensions(cfg)
				if w > 0 && h > 0 {
					buf := make([]byte, w*h*3)
					var r, g, b byte = 248, 250, 252
					if result == 6 {
						r, g, b = 250, 204, 21
					}
					drawDieFace(buf, w, h, result, r, g, b)
					e.send(buf, w, h, "dice", cfg)
				}
			}
		}
	}()
	return result
}

// StartCoinFlip animates a spinning coin and lands on PILE or FACE.
func (e *Engine) StartCoinFlip() string {
	rng := rand.New(rand.NewSource(time.Now().UnixNano()))
	res := "PILE"
	if rng.Intn(2) == 1 {
		res = "FACE"
	}

	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "coin"
	e.params = map[string]any{"result": res}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	LogEvent("info", "🪙 Pile ou Face → "+res)

	go func() {
		for step := 0; step < 18; step++ {
			select {
			case <-stopCh:
				return
			default:
			}
			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				cx, cy := float64(w-1)/2.0, float64(h-1)/2.0
				rBase := float64(minInt(w, h)) * 0.43
				cosVal := math.Cos(float64(step) * 0.55)
				rx := math.Max(0.85, rBase*math.Abs(cosVal))
				ry := rBase
				// Alternate cyan (PILE) and gold (FACE) sides while spinning
				var cr, cg, cb byte = 250, 204, 21
				if cosVal < 0 {
					cr, cg, cb = 56, 189, 248
				}
				for y := 0; y < h; y++ {
					for x := 0; x < w; x++ {
						dx := (float64(x) - cx) / rx
						dy := (float64(y) - cy) / ry
						d2 := dx*dx + dy*dy
						if d2 <= 1.0 {
							if d2 >= 0.62 {
								setPixSafe(buf, w, h, x, y, cr, cg, cb) // bright rim
							} else {
								setPixSafe(buf, w, h, x, y, byte(float64(cr)*0.65), byte(float64(cg)*0.65), byte(float64(cb)*0.65))
							}
						}
					}
				}
				e.send(buf, w, h, "coin", cfg)
			}
			select {
			case <-stopCh:
				return
			case <-time.After(55 * time.Millisecond):
			}
		}
		// Display final PILE (cyan) or FACE (gold) adapted to every matrix resolution
		var r, g, b byte = 56, 189, 248
		initial := "P"
		if res == "FACE" {
			r, g, b = 250, 204, 21
			initial = "F"
		}
		tick := 0
		for {
			select {
			case <-stopCh:
				return
			default:
			}
			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				cx, cy := float64(w-1)/2.0, float64(h-1)/2.0
				rad := float64(minInt(w, h)) * 0.46
				// Subtle circular coin halo in background
				for y := 0; y < h; y++ {
					for x := 0; x < w; x++ {
						d := math.Hypot(float64(x)-cx, float64(y)-cy)
						if d <= rad && d >= rad-1.15 {
							setPixSafe(buf, w, h, x, y, r/3, g/3, b/3)
						}
					}
				}
				if w < 15 {
					// Compact matrices (e.g. 8x8): alternate crisp centered coin letter ("P"/"F") and scrolling "PILE"/"FACE"
					if (tick/20)%2 == 0 {
						drawAutoText(buf, w, h, initial, 0, h, 0, r, g, b)
					} else {
						drawAutoText(buf, w, h, res, 0, h, tick/2, r, g, b)
					}
				} else {
					// 16x16, 32x16, 32x32, 64x64+: centered auto-scaled "PILE" / "FACE"
					drawAutoText(buf, w, h, res, 0, h, tick/2, r, g, b)
				}
				e.send(buf, w, h, "coin", cfg)
			}
			tick++
			select {
			case <-stopCh:
				return
			case <-time.After(85 * time.Millisecond):
			}
		}
	}()
	return res
}

/* ============================================================
   4. QUICK DOOR STATUS SIGN (ON AIR / EN REUNION / EN GAME / PAUSE / DISPO)
   ============================================================ */

// StartStatusSign displays a crisp, auto-scaled door/desk status banner with pulsing colored indicator bars.
func (e *Engine) StartStatusSign(preset string) {
	label, colorHex := "EN REUNION", "#ef4444"
	switch preset {
	case "onair":
		label, colorHex = "ON AIR", "#ef4444"
	case "gaming":
		label, colorHex = "EN GAME", "#8b5cf6"
	case "break":
		label, colorHex = "PAUSE", "#f59e0b"
	case "free":
		label, colorHex = "DISPO", "#22c55e"
	}

	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "status:" + preset
	e.params = map[string]any{"preset": preset, "label": label, "color": colorHex}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	LogEvent("effect", "🔴 Statut affiché : "+label)

	go func() {
		r, g, b := parseHexColor(colorHex)
		tick := 0
		for {
			select {
			case <-stopCh:
				return
			default:
			}
			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				pulse := 0.45 + 0.55*(0.5+0.5*math.Sin(float64(tick)*0.22))
				br, bg, bb := byte(float64(r)*pulse), byte(float64(g)*pulse), byte(float64(b)*pulse)
				// Top & bottom pulsing status accent bars
				for x := 0; x < w; x++ {
					setPixSafe(buf, w, h, x, 0, br, bg, bb)
					setPixSafe(buf, w, h, x, h-1, br, bg, bb)
				}
				drawAutoText(buf, w, h, label, 1, maxInt(5, h-2), tick/2, r, g, b)
				e.send(buf, w, h, "status:"+preset, cfg)
			}
			tick++
			select {
			case <-stopCh:
				return
			case <-time.After(75 * time.Millisecond):
			}
		}
	}()
}

/* ============================================================
   5. DECISION WHEEL / RANDOM PICKER (2..8 choices with suspense!)
   ============================================================ */

// StartWheelSpin animates a slowing colorful LED wheel and lands on a randomly picked winner.
func (e *Engine) StartWheelSpin(choices []string) string {
	clean := make([]string, 0, len(choices))
	for _, c := range choices {
		if len(c) > 0 {
			clean = append(clean, c)
		}
		if len(clean) >= 8 {
			break
		}
	}
	if len(clean) < 2 {
		clean = []string{"PIZZA", "SUSHI", "BURGER", "TACOS"}
	}
	rng := rand.New(rand.NewSource(time.Now().UnixNano()))
	winIdx := rng.Intn(len(clean))
	winner := clean[winIdx]

	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "wheel"
	e.params = map[string]any{"winner": winner, "count": len(clean)}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	LogEvent("info", "🎡 Roulette LED → "+winner)

	go func() {
		// Suspenseful slowing spin across 24 steps
		const steps = 24
		for step := 0; step < steps; step++ {
			select {
			case <-stopCh:
				return
			default:
			}
			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				cx, cy := float64(w-1)/2.0, float64(h-1)/2.0
				maxR := math.Min(cx, cy) + 0.6
				spinAng := float64(step) * 0.68
				nSeg := float64(len(clean))
				for y := 0; y < h; y++ {
					for x := 0; x < w; x++ {
						dx, dy := float64(x)-cx, float64(y)-cy
						if math.Hypot(dx, dy) <= maxR {
							ang := math.Atan2(dy, dx) + math.Pi + spinAng
							seg := int(math.Mod(ang/(math.Pi*2.0)*nSeg, nSeg))
							hue := float64(seg) / nSeg
							r, g, b := hsvToRGB(hue, 0.92, 0.95)
							setPixSafe(buf, w, h, x, y, r, g, b)
						}
					}
				}
				// Top white pointer indicator
				setPixSafe(buf, w, h, w/2, 0, 255, 255, 255)
				e.send(buf, w, h, "wheel", cfg)
			}
			delay := time.Duration(45+step*14) * time.Millisecond
			select {
			case <-stopCh:
				return
			case <-time.After(delay):
			}
		}

		// Announce winner cleanly (auto-scaled or auto-scrolled on any matrix size!)
		wr, wg, wb := hsvToRGB(float64(winIdx)/float64(len(clean)), 0.85, 1.0)
		tick := 0
		for {
			select {
			case <-stopCh:
				return
			default:
			}
			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				drawAutoText(buf, w, h, winner, 0, h, tick/2, wr, wg, wb)
				e.send(buf, w, h, "wheel", cfg)
			}
			tick++
			select {
			case <-stopCh:
				return
			case <-time.After(85 * time.Millisecond):
			}
		}
	}()
	return winner
}
