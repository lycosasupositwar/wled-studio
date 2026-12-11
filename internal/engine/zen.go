package engine

import (
	"fmt"
	"math"
	"math/rand"
	"time"
)

/* ============================================================
   1. LIVING AQUARIUM (Autonomous swimming fish, bubbles & kelp)
   ============================================================ */

func (e *Engine) StartAquarium() {
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "zen:aquarium"
	e.params = map[string]any{}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	LogEvent("effect", "🐠 Aquarium Vivant lancé")

	go func() {
		rng := rand.New(rand.NewSource(time.Now().UnixNano()))
		type fish struct {
			nx, ny, vx float64 // normalized 0..1 coordinates so every matrix size looks balanced
			r, g, b    byte
		}
		school := []fish{
			{nx: 0.22, ny: 0.28, vx: 0.015, r: 249, g: 115, b: 22},
			{nx: 0.72, ny: 0.52, vx: -0.012, r: 250, g: 204, b: 21},
			{nx: 0.45, ny: 0.70, vx: 0.018, r: 236, g: 72, b: 153},
			{nx: 0.80, ny: 0.35, vx: -0.016, r: 56, g: 189, b: 248},
			{nx: 0.15, ny: 0.60, vx: 0.013, r: 52, g: 211, b: 153},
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
				sandH := maxInt(1, h/8)
				waterH := maxInt(2, h-sandH)
				// Deep ocean gradient + sandy bottom
				for y := 0; y < h; y++ {
					ny := float64(y) / float64(maxInt(1, h-1))
					for x := 0; x < w; x++ {
						if y >= waterH {
							setPixSafe(buf, w, h, x, y, 160, 130, 75) // sand
						} else {
							setPixSafe(buf, w, h, x, y, byte(4+ny*6), byte(28+(1-ny)*48), byte(70+(1-ny)*95))
						}
					}
				}
				// Swaying seaweed scaled to panel
				kelpStep := maxInt(4, w/4)
				for kx := maxInt(1, w/8); kx < w-1; kx += kelpStep {
					kh := maxInt(2, waterH/3)
					for dy := 0; dy < kh; dy++ {
						sway := int(math.Round(math.Sin(float64(tick)*0.12+float64(dy)*0.5+float64(kx)) * 0.7))
						setPixSafe(buf, w, h, kx+sway, waterH-1-dy, 22, 163, 74)
					}
				}
				// Rising bubbles
				for i := 0; i < maxInt(1, w/6); i++ {
					bx := (i*7 + 3) % w
					by := waterH - 1 - ((tick/2 + i*5) % maxInt(1, waterH))
					setPixSafe(buf, w, h, bx, by, 186, 230, 253)
				}
				// Swimming fish count & sprite size adapted to matrix size
				fishCount := len(school)
				if minInt(w, h) <= 8 {
					fishCount = 2
				} else if minInt(w, h) <= 16 {
					fishCount = 3
				}
				sc := maxInt(1, minInt(w, h)/20)
				for i := 0; i < fishCount; i++ {
					f := &school[i]
					f.nx += f.vx
					if f.nx < 0.08 {
						f.nx = 0.08
						f.vx = 0.011 + rng.Float64()*0.011
					}
					if f.nx > 0.92 {
						f.nx = 0.92
						f.vx = -(0.011 + rng.Float64()*0.011)
					}
					fx := int(math.Round(f.nx * float64(w-1)))
					fy := int(math.Round(f.ny*float64(maxInt(1, waterH-2)) + math.Sin(float64(tick)*0.15+float64(i))*0.6))
					if fy < 1 {
						fy = 1
					}
					if fy >= waterH {
						fy = waterH - 1
					}
					dir := 1
					if f.vx < 0 {
						dir = -1
					}
					if minInt(w, h) <= 8 {
						// Crisp 2px fish on 8x8
						setPixSafe(buf, w, h, fx, fy, f.r, f.g, f.b)
						setPixSafe(buf, w, h, fx-dir, fy, f.r/2, f.g/2, f.b/2)
					} else {
						fillRectSafe(buf, w, h, fx, fy, sc, sc, f.r, f.g, f.b)
						fillRectSafe(buf, w, h, fx-dir*sc, fy, sc, sc, f.r, f.g, f.b)
						fillRectSafe(buf, w, h, fx-dir*2*sc, fy-((tick/3)%2)*sc, sc, sc, f.r/2, f.g/2, f.b/2) // tail
						fillRectSafe(buf, w, h, fx+dir*sc, fy, sc, sc, 255, 255, 255)                           // eye
					}
				}
				e.send(buf, w, h, "aquarium", cfg)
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
   2. NORTHERN LIGHTS / AURORA BOREALIS (Silky 24/7 Zen Curtain)
   ============================================================ */

func (e *Engine) StartAurora() {
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "zen:aurora"
	e.params = map[string]any{}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	LogEvent("effect", "🌌 Aurores Boréales lancées")

	go func() {
		start := time.Now()
		for {
			select {
			case <-stopCh:
				return
			default:
			}
			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			t := time.Since(start).Seconds()
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				for y := 0; y < h; y++ {
					ny := float64(y) / float64(maxInt(1, h-1))
					for x := 0; x < w; x++ {
						nx := float64(x) / float64(maxInt(1, w-1))
						wave := math.Sin(nx*5.5+t*0.9)*0.5 + math.Sin(nx*9.0-t*0.5+ny*2.2)*0.5
						curtain := math.Max(0, 1.0-math.Abs(ny-(0.45+wave*0.25))*2.6)
						curtain = math.Pow(curtain, 1.5)
						// Green/cyan core transitioning into violet top
						r := byte(math.Min(255, curtain*(110*(1-ny)+20)))
						g := byte(math.Min(255, curtain*(245*ny+60)))
						b := byte(math.Min(255, curtain*(210*(1-ny*0.4))+18))
						setPixSafe(buf, w, h, x, y, r, g, b)
					}
				}
				e.send(buf, w, h, "aurora", cfg)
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
   3. FIREWORKS / CELEBRATION (Gravity rockets & colorful bursts)
   ============================================================ */

func (e *Engine) StartFireworks() {
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "zen:fireworks"
	e.params = map[string]any{}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	LogEvent("effect", "🎆 Feu d'Artifice lancé !")

	go func() {
		rng := rand.New(rand.NewSource(time.Now().UnixNano()))
		type spark struct {
			x, y, vx, vy float64
			r, g, b      byte
			life         float64
		}
		sparks := make([]spark, 0, 128)
		var buf []byte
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
				if len(buf) != w*h*3 {
					buf = make([]byte, w*h*3)
				}
				// Soft trail fade
				for i := range buf {
					buf[i] = byte(float64(buf[i]) * 0.72)
				}
				// Spawn a new burst scaled proportionally to matrix size (8x8 -> gentle, 32x32+ -> grand)
				scale := float64(minInt(w, h)) / 16.0
				if scale < 0.45 {
					scale = 0.45
				}
				if tick%18 == 0 {
					bx := float64(maxInt(1, w/5) + rng.Intn(maxInt(1, w-(w*2)/5)))
					by := float64(maxInt(1, h/6) + rng.Intn(maxInt(1, h/2)))
					hue := rng.Float64()
					cr, cg, cb := hsvToRGB(hue, 0.95, 1.0)
					count := maxInt(10, int(20.0*scale))
					if count > 40 {
						count = 40
					}
					for k := 0; k < count; k++ {
						ang := (float64(k) / float64(count)) * math.Pi * 2.0
						spd := (0.22 + rng.Float64()*0.48) * scale
						sparks = append(sparks, spark{
							x: bx, y: by,
							vx: math.Cos(ang) * spd,
							vy: math.Sin(ang) * spd,
							r:  cr, g: cg, b: cb,
							life: 1.0,
						})
					}
				}
				aliveSparks := sparks[:0]
				for _, sp := range sparks {
					sp.x += sp.vx
					sp.y += sp.vy
					sp.vy += 0.032 * scale // proportional gravity
					sp.life -= 0.055
					if sp.life > 0 {
						setPixSafe(buf, w, h, int(math.Round(sp.x)), int(math.Round(sp.y)),
							byte(float64(sp.r)*sp.life), byte(float64(sp.g)*sp.life), byte(float64(sp.b)*sp.life))
						aliveSparks = append(aliveSparks, sp)
					}
				}
				sparks = aliveSparks
				e.send(buf, w, h, "fireworks", cfg)
			}
			tick++
			select {
			case <-stopCh:
				return
			case <-time.After(45 * time.Millisecond):
			}
		}
	}()
}

/* ============================================================
   4. LIVE SPORT / GAME SCOREBOARD (Team A vs Team B)
   ============================================================ */

func (e *Engine) StartScoreboard(nameA, nameB string, scoreA, scoreB int, colorA, colorB string) {
	if colorA == "" {
		colorA = "#22d3ee"
	}
	if colorB == "" {
		colorB = "#ec4899"
	}
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "scoreboard"
	e.params = map[string]any{"scoreA": scoreA, "scoreB": scoreB}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	go func() {
		rA, gA, bA := parseHexColor(colorA)
		rB, gB, bB := parseHexColor(colorB)
		sA := fmt.Sprintf("%d", scoreA)
		sB := fmt.Sprintf("%d", scoreB)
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
				mid := w / 2
				// Colored top accents for each team
				for x := 0; x < mid; x++ {
					setPixSafe(buf, w, h, x, 0, rA, gA, bA)
				}
				for x := mid; x < w; x++ {
					setPixSafe(buf, w, h, x, 0, rB, gB, bB)
				}
				// Center divider (skip on ultra-narrow 8px panels so digits have room!)
				if w >= 12 {
					for y := 2; y < h-1; y += 2 {
						setPixSafe(buf, w, h, mid, y, 60, 72, 95)
					}
				}
				// Pick largest fitting integer scale for both scores inside each half
				halfW := mid
				if w >= 12 {
					halfW = mid - 1
				}
				availH := maxInt(5, h-2)
				sc := maxInt(1, availH/6)
				for sc > 1 && (measureCompactText(sA, sc) > halfW || measureCompactText(sB, sc) > halfW) {
					sc--
				}
				wA := measureCompactText(sA, sc)
				wB := measureCompactText(sB, sc)
				if wA <= halfW && wB <= halfW {
					sy := 1 + maxInt(0, (h-1-5*sc)/2)
					drawCompactText(buf, w, h, sA, maxInt(0, (halfW-wA)/2), sy, sc, rA, gA, bA)
					drawCompactText(buf, w, h, sB, w-halfW+maxInt(0, (halfW-wB)/2), sy, sc, rB, gB, bB)
				} else {
					// If 2-digit scores exceed an 8x8 width, alternate Team A / Team B cleanly
					if (tick/10)%2 == 0 {
						drawAutoText(buf, w, h, sA, 1, h-1, tick, rA, gA, bA)
					} else {
						drawAutoText(buf, w, h, sB, 1, h-1, tick, rB, gB, bB)
					}
				}
				e.send(buf, w, h, "scoreboard", cfg)
			}
			tick++
			select {
			case <-stopCh:
				return
			case <-time.After(180 * time.Millisecond):
			}
		}
	}()
}

/* ============================================================
   5. VISUAL DJ LAUNCHPAD (1-tap burst / ripple / laser / strobe)
   ============================================================ */

func (e *Engine) TriggerLaunchpad(pad, colorHex string) {
	if colorHex == "" {
		colorHex = "#22d3ee"
	}
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "launchpad:" + pad
	e.params = map[string]any{"pad": pad, "color": colorHex}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	go func() {
		r, g, b := parseHexColor(colorHex)
		const steps = 16
		for s := 0; s < steps; s++ {
			select {
			case <-stopCh:
				return
			default:
			}
			p := float64(s) / float64(steps-1)
			fade := 1.0 - p
			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				cx, cy := float64(w-1)/2.0, float64(h-1)/2.0
				maxR := math.Hypot(cx, cy) + 1
				switch pad {
				case "ripple":
					ring := p * maxR
					for y := 0; y < h; y++ {
						for x := 0; x < w; x++ {
							d := math.Abs(math.Hypot(float64(x)-cx, float64(y)-cy) - ring)
							if d < 1.6 {
								setPixSafe(buf, w, h, x, y, byte(float64(r)*fade), byte(float64(g)*fade), byte(float64(b)*fade))
							}
						}
					}
				case "sweep-h":
					sx := int(math.Round(p * float64(w-1)))
					for y := 0; y < h; y++ {
						setPixSafe(buf, w, h, sx, y, r, g, b)
						setPixSafe(buf, w, h, sx-1, y, r/2, g/2, b/2)
					}
				case "sweep-v":
					sy := int(math.Round(p * float64(h-1)))
					for x := 0; x < w; x++ {
						setPixSafe(buf, w, h, x, sy, r, g, b)
						setPixSafe(buf, w, h, x, sy-1, r/2, g/2, b/2)
					}
				case "cross":
					for x := 0; x < w; x++ {
						setPixSafe(buf, w, h, x, int(cy), byte(float64(r)*fade), byte(float64(g)*fade), byte(float64(b)*fade))
					}
					for y := 0; y < h; y++ {
						setPixSafe(buf, w, h, int(cx), y, byte(float64(r)*fade), byte(float64(g)*fade), byte(float64(b)*fade))
					}
				default: // "flash"
					for i := 0; i < len(buf); i += 3 {
						buf[i], buf[i+1], buf[i+2] = byte(float64(r)*fade), byte(float64(g)*fade), byte(float64(b)*fade)
					}
				}
				e.send(buf, w, h, "launchpad", cfg)
			}
			select {
			case <-stopCh:
				return
			case <-time.After(32 * time.Millisecond):
			}
		}
	}()
}

/* ============================================================
   6. SPATIAL TOUCH RIPPLE (Expands from exact clicked (nx, ny))
   ============================================================ */

func (e *Engine) TriggerSpatialRipple(nx, ny float64, colorHex string) {
	if colorHex == "" {
		colorHex = "#22d3ee"
	}
	if nx < 0 {
		nx = 0
	}
	if nx > 1 {
		nx = 1
	}
	if ny < 0 {
		ny = 0
	}
	if ny > 1 {
		ny = 1
	}
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "spatial:ripple"
	e.params = map[string]any{"nx": nx, "ny": ny, "color": colorHex}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	go func() {
		r, g, b := parseHexColor(colorHex)
		const steps = 22
		for s := 0; s < steps; s++ {
			select {
			case <-stopCh:
				return
			default:
			}
			p := float64(s) / float64(steps-1)
			fade := 1.0 - p*0.85
			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				cx := nx * float64(w-1)
				cy := ny * float64(h-1)
				maxR := math.Hypot(float64(w), float64(h))
				ring := p * maxR
				for y := 0; y < h; y++ {
					for x := 0; x < w; x++ {
						d := math.Abs(math.Hypot(float64(x)-cx, float64(y)-cy) - ring)
						if d < 1.8 {
							wgt := (1.0 - d/1.8) * fade
							setPixSafe(buf, w, h, x, y, byte(float64(r)*wgt), byte(float64(g)*wgt), byte(float64(b)*wgt))
						}
					}
				}
				e.send(buf, w, h, "spatial-ripple", cfg)
			}
			select {
			case <-stopCh:
				return
			case <-time.After(30 * time.Millisecond):
			}
		}
	}()
}

/* ============================================================
   7. 4 SPATIAL 360° / POLAR EFFECTS + TREE-TOP STAR ZONE
   ============================================================ */

func (e *Engine) StartSpatialEffect(mode string, treeStar bool) {
	if mode == "" {
		mode = "vortex"
	}
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "spatial:" + mode
	e.params = map[string]any{"mode": mode, "treeStar": treeStar}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	LogEvent("effect", "🌀 Effet Spatial 360° : "+mode)

	go func() {
		start := time.Now()
		tick := 0
		for {
			select {
			case <-stopCh:
				return
			default:
			}
			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			t := time.Since(start).Seconds()
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				cx, cy := float64(w-1)/2.0, float64(h-1)/2.0
				maxR := math.Hypot(cx, cy) + 0.001
				starLimit := h / 6
				if starLimit < 2 {
					starLimit = 2
				}

				for y := 0; y < h; y++ {
					for x := 0; x < w; x++ {
						// Optional Multi-Zone Tree-Top Golden Star (top 16% of canvas!)
						if treeStar && y < starLimit {
							twinkle := 0.72 + 0.28*math.Sin(t*7.5+float64(x+y)*1.7)
							setPixSafe(buf, w, h, x, y, byte(255*twinkle), byte(215*twinkle), byte(55*twinkle))
							continue
						}

						dx, dy := float64(x)-cx, float64(y)-cy
						dist := math.Hypot(dx, dy) / maxR
						ang := math.Atan2(dy, dx) // -pi..pi

						switch mode {
						case "radar":
							beam := math.Mod(t*2.4, math.Pi*2.0) - math.Pi
							diff := math.Mod(beam-ang+math.Pi*4.0, math.Pi*2.0)
							if diff < 1.35 {
								fade := math.Pow(1.0-diff/1.35, 2.2)
								setPixSafe(buf, w, h, x, y, byte(30*fade), byte(255*fade), byte(190*fade))
							} else {
								setPixSafe(buf, w, h, x, y, 2, 10, 12)
							}
						case "snowfall":
							// Deep winter night sky + true vertical gravity snowflakes!
							setPixSafe(buf, w, h, x, y, 6, 14, 34)
							seed := (x*17 + 13) % 29
							fallY := (tick/2 + seed*3) % maxInt(1, h)
							if y == fallY && (x+seed)%3 == 0 {
								setPixSafe(buf, w, h, x, y, 240, 248, 255)
							} else if y == (fallY+h/2)%maxInt(1, h) && (x+seed)%4 == 1 {
								setPixSafe(buf, w, h, x, y, 165, 215, 250)
							}
						case "supernova":
							hue := math.Mod(dist*1.4-t*0.75+10.0, 1.0)
							pulse := 0.55 + 0.45*math.Sin(dist*10.0-t*5.0)
							r, g, b := hsvToRGB(hue, 0.95, pulse)
							setPixSafe(buf, w, h, x, y, r, g, b)
						default: // "vortex" 360° polar spiral
							hue := math.Mod((ang/(math.Pi*2.0))+dist*1.3-t*0.55+10.0, 1.0)
							val := 0.5 + 0.5*math.Sin(ang*3.0+dist*9.0-t*4.0)
							r, g, b := hsvToRGB(hue, 0.95, 0.25+0.75*val)
							setPixSafe(buf, w, h, x, y, r, g, b)
						}
					}
				}
				e.send(buf, w, h, "spatial:"+mode, cfg)
			}
			tick++
			select {
			case <-stopCh:
				return
			case <-time.After(40 * time.Millisecond):
			}
		}
	}()
}
