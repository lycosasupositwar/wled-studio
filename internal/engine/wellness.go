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
	// Draw clean rounded die border
	for x := 1; x < w-1; x++ {
		setPixSafe(buf, w, h, x, 0, 50, 62, 88)
		setPixSafe(buf, w, h, x, h-1, 50, 62, 88)
	}
	for y := 1; y < h-1; y++ {
		setPixSafe(buf, w, h, 0, y, 50, 62, 88)
		setPixSafe(buf, w, h, w-1, y, 50, 62, 88)
	}
	pip := maxInt(1, minInt(w, h)/6)
	lx := maxInt(2, w/4)
	mx := w / 2
	rx := minInt(w-2-pip, (w*3)/4)
	ty := maxInt(2, h/4)
	my := h / 2
	by := minInt(h-2-pip, (h*3)/4)

	dot := func(cx, cy int) {
		fillRectSafe(buf, w, h, cx-pip/2, cy-pip/2, pip, pip, r, g, b)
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
				rx := math.Max(1.0, (float64(w)*0.38)*math.Abs(math.Cos(float64(step)*0.55)))
				ry := float64(h) * 0.38
				for y := 0; y < h; y++ {
					for x := 0; x < w; x++ {
						dx := (float64(x) - cx) / rx
						dy := (float64(y) - cy) / ry
						if dx*dx+dy*dy <= 1.0 {
							setPixSafe(buf, w, h, x, y, 250, 204, 21)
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
		// Display final PILE (cyan) or FACE (gold)
		var r, g, b byte = 56, 189, 248
		if res == "FACE" {
			r, g, b = 250, 204, 21
		}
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
				tw := measureText(res)
				drawBitmapText(buf, w, h, res, (w-tw)/2, maxInt(0, (h-5)/2), r, g, b)
				e.send(buf, w, h, "coin", cfg)
			}
			select {
			case <-stopCh:
				return
			case <-time.After(350 * time.Millisecond):
			}
		}
	}()
	return res
}
