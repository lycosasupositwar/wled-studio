package engine

import (
	"fmt"
	"math"
	"math/rand"
	"sync"
	"time"
)

/* ============================================================
   1. AUTONOMOUS CLASSIC TAMAGOTCHI LED PET (Cat / Robot / Alien)
   ============================================================ */

type PetStatus struct {
	Species   string `json:"species"`
	Rarity    string `json:"rarity"`    // "common" | "rare" | "epic" | "legendary" | "shiny"
	Variant   string `json:"variant"`   // e.g. "Roux", "Sakura", "Roi Doré", "Chromatique"
	Happiness int    `json:"happiness"` // 0 - 100
	Hunger    int    `json:"hunger"`    // 0 - 100 (100 = full)
	Poop      bool   `json:"poop"`      // needs cleaning!
	Sick      bool   `json:"sick"`      // needs medicine!
	Alive     bool   `json:"alive"`     // false => angel ghost!
	Age       int    `json:"age"`       // in virtual cycles
	Mood      string `json:"mood"`      // "happy" | "sleep" | "excited" | "hungry" | "sick" | "angel"
}

var (
	petMu        sync.Mutex
	petRng       = rand.New(rand.NewSource(time.Now().UnixNano()))
	petState     = PetStatus{Species: "cat", Rarity: "common", Variant: "Classique", Happiness: 85, Hunger: 85, Alive: true, Mood: "happy"}
	petBoostEnd  time.Time
	petBoostType string
)

func rollPetRarity(species string) (string, string) {
	roll := petRng.Intn(100) // 0..99
	switch {
	case roll == 0: // 1% SHINY!
		return "shiny", "Chromatique ✨"
	case roll < 5: // 4% LEGENDARY!
		switch species {
		case "robot":
			return "legendary", "Méca-Roi Doré 👑"
		case "alien":
			return "legendary", "Empereur Galactique 👑"
		default:
			return "legendary", "Chat Royal Doré 👑"
		}
	case roll < 15: // 10% EPIC!
		switch species {
		case "robot":
			return "epic", "Cyber-Plasma"
		case "alien":
			return "epic", "Nébuleuse Néon"
		default:
			return "epic", "Sakura Néon"
		}
	case roll < 35: // 20% RARE!
		switch species {
		case "robot":
			return "rare", "Titane Glacé"
		case "alien":
			return "rare", "Cosmique Violet"
		default:
			return "rare", "Siamois Minuit"
		}
	default: // 65% COMMON
		switch species {
		case "robot":
			return "common", "Acier Bleu"
		case "alien":
			return "common", "Martien Vert"
		default:
			return "common", "Chat Roux"
		}
	}
}

// GetPetState returns the current live state of the LED Tamagotchi.
func GetPetState() PetStatus {
	petMu.Lock()
	defer petMu.Unlock()
	return petState
}

// InteractPet feeds, pets, plays, cleans poop, heals sickness, or hatches a new egg!
func InteractPet(action string) PetStatus {
	petMu.Lock()
	defer petMu.Unlock()

	if action == "revive" {
		rar, variant := rollPetRarity(petState.Species)
		petState.Rarity = rar
		petState.Variant = variant
		petState.Alive = true
		petState.Sick = false
		petState.Poop = false
		petState.Hunger = 85
		petState.Happiness = 85
		petState.Age = 0
		petState.Mood = "excited"
		petBoostType = "star"
		petBoostEnd = time.Now().Add(4 * time.Second)
		LogEvent("info", fmt.Sprintf("🥚 Éclosion : %s (%s — %s)", petState.Species, rar, variant))
		return petState
	}

	if !petState.Alive {
		return petState
	}

	switch action {
	case "feed":
		petState.Hunger = minInt(100, petState.Hunger+25)
		petState.Happiness = minInt(100, petState.Happiness+8)
		petBoostType = "food"
	case "pet":
		petState.Happiness = minInt(100, petState.Happiness+20)
		petBoostType = "heart"
	case "play":
		petState.Happiness = minInt(100, petState.Happiness+25)
		petState.Hunger = maxInt(0, petState.Hunger-8)
		petBoostType = "star"
	case "clean":
		petState.Poop = false
		petState.Happiness = minInt(100, petState.Happiness+12)
		petBoostType = "star"
	case "heal":
		petState.Sick = false
		petState.Happiness = minInt(100, petState.Happiness+15)
		petBoostType = "heart"
	}
	petState.Mood = "excited"
	petBoostEnd = time.Now().Add(4 * time.Second)
	LogEvent("info", "Tamagotchi LED : "+action)
	return petState
}

func setPixSafe(buf []byte, w, h, x, y int, r, g, b byte) {
	if x < 0 || x >= w || y < 0 || y >= h {
		return
	}
	o := (y*w + x) * 3
	buf[o], buf[o+1], buf[o+2] = r, g, b
}

// StartPet launches the classic autonomous 24/7 LED Tamagotchi companion on the matrix.
func (e *Engine) StartPet(species string) {
	if species != "robot" && species != "alien" {
		species = "cat"
	}
	petMu.Lock()
	if petState.Species != species || petState.Rarity == "" || !petState.Alive {
		rar, variant := rollPetRarity(species)
		petState.Rarity = rar
		petState.Variant = variant
	}
	petState.Species = species
	if !petState.Alive {
		petState.Alive = true
		petState.Hunger = 85
		petState.Happiness = 85
		petState.Sick = false
		petState.Poop = false
	}
	petMu.Unlock()

	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "pet:" + species
	e.params = map[string]any{"species": species}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	LogEvent("effect", "Tamagotchi LED lancé ("+species+")")

	go func() {
		posX := 4.0
		dir := 0.25
		tick := 0
		sickTicks := 0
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
				hour := time.Now().Hour()
				sleeping := hour >= 23 || hour < 7

				petMu.Lock()
				alive := petState.Alive
				sick := petState.Sick
				poop := petState.Poop
				excited := time.Now().Before(petBoostEnd)
				boostKind := petBoostType

				// Classic Tamagotchi life decay (~every 3.5 min while awake)
				if alive && !sleeping && tick%1900 == 0 && tick > 0 {
					petState.Age++
					petState.Hunger = maxInt(0, petState.Hunger-1)
					petState.Happiness = maxInt(0, petState.Happiness-1)
					if petState.Poop {
						petState.Happiness = maxInt(0, petState.Happiness-2)
						sickTicks++
						if sickTicks >= 6 {
							petState.Sick = true
						}
					} else if petState.Age%5 == 0 {
						petState.Poop = true
					}
					if petState.Sick {
						petState.Hunger = maxInt(0, petState.Hunger-2)
						petState.Happiness = maxInt(0, petState.Happiness-2)
					}
					if petState.Hunger == 0 && petState.Happiness == 0 {
						petState.Alive = false
						petState.Mood = "angel"
						LogEvent("notify", "👼 Votre Tamagotchi LED est parti au paradis des pixels !")
					}
				}

				if !petState.Alive {
					petState.Mood = "angel"
				} else if sleeping && !excited {
					petState.Mood = "sleep"
				} else if excited {
					petState.Mood = "excited"
				} else if petState.Sick {
					petState.Mood = "sick"
				} else if petState.Hunger < 30 {
					petState.Mood = "hungry"
				} else {
					petState.Mood = "happy"
				}
				alive = petState.Alive
				sick = petState.Sick
				poop = petState.Poop
				rarity := petState.Rarity
				petMu.Unlock()

				// Soft room floor & ambient background
				floorY := h - 2
				for y := 0; y < h; y++ {
					for x := 0; x < w; x++ {
						if !alive {
							setPixSafe(buf, w, h, x, y, 6, 10, 24)
						} else if y >= floorY {
							setPixSafe(buf, w, h, x, y, 22, 34, 52)
						} else if sleeping {
							setPixSafe(buf, w, h, x, y, 4, 6, 16)
						} else {
							setPixSafe(buf, w, h, x, y, 8, 12, 26)
						}
					}
				}

				if !alive {
					// Floating Angel Ghost with golden halo 👼
					cx := w / 2
					cy := h/2 + int(math.Round(math.Sin(float64(tick)*0.18)*1.6))
					// Golden halo
					setPixSafe(buf, w, h, cx-1, cy-3, 250, 204, 21)
					setPixSafe(buf, w, h, cx, cy-3, 253, 224, 71)
					setPixSafe(buf, w, h, cx+1, cy-3, 250, 204, 21)
					// Ghost body
					for dy := -1; dy <= 1; dy++ {
						for dx := -1; dx <= 1; dx++ {
							setPixSafe(buf, w, h, cx+dx, cy+dy, 226, 232, 240)
						}
					}
					// Little wings flapping
					wingY := cy + ((tick / 4) % 2)
					setPixSafe(buf, w, h, cx-2, wingY, 186, 230, 253)
					setPixSafe(buf, w, h, cx+2, wingY, 186, 230, 253)
					// Closed peaceful eyes
					setPixSafe(buf, w, h, cx-1, cy, 71, 85, 105)
					setPixSafe(buf, w, h, cx+1, cy, 71, 85, 105)
					e.send(buf, w, h, "pet", cfg)
					tick++
					select {
					case <-stopCh:
						return
					case <-time.After(110 * time.Millisecond):
					}
					continue
				}

				// Draw little pixelated 💩 on the floor if poop == true
				if poop {
					px, py := maxInt(1, w-3), floorY-1
					setPixSafe(buf, w, h, px, py-1, 146, 86, 42)
					setPixSafe(buf, w, h, px-1, py, 120, 68, 32)
					setPixSafe(buf, w, h, px, py, 120, 68, 32)
					setPixSafe(buf, w, h, px+1, py, 120, 68, 32)
					if (tick/5)%2 == 0 {
						setPixSafe(buf, w, h, px, py-2, 163, 230, 53) // little stink wave
					}
				}

				if (!sleeping && !sick) || excited {
					posX += dir
					if posX < 3 {
						posX = 3
						dir = 0.22
					}
					if posX > float64(w-4) {
						posX = float64(w - 4)
						dir = -0.22
					}
				}
				cx := int(math.Round(posX))
				jump := 0
				if excited {
					jump = int(math.Abs(math.Sin(float64(tick)*0.55)) * 2.4)
				} else if !sleeping && !sick && (tick/6)%2 == 0 {
					jump = 1
				}
				cy := floorY - 2 - jump
				blink := (tick % 32) == 0

				// Body color per species & rarity (turns pale greenish when sick!)
				var br, bg, bb byte = 249, 115, 22 // cat common orange
				var er, eg, eb byte = 34, 197, 94   // green eyes
				if species == "robot" {
					br, bg, bb = 96, 165, 250
					er, eg, eb = 250, 204, 21
				} else if species == "alien" {
					br, bg, bb = 52, 211, 153
					er, eg, eb = 236, 72, 153
				}

				switch rarity {
				case "rare":
					if species == "cat" {
						br, bg, bb = 99, 102, 241 // midnight blue cat
						er, eg, eb = 56, 189, 248
					} else if species == "robot" {
						br, bg, bb = 34, 211, 238 // ice titanium robot
						er, eg, eb = 255, 255, 255
					} else {
						br, bg, bb = 168, 85, 247 // cosmic violet alien
						er, eg, eb = 250, 204, 21
					}
				case "epic":
					if species == "cat" {
						br, bg, bb = 236, 72, 153 // sakura neon cat
						er, eg, eb = 254, 240, 138
					} else if species == "robot" {
						br, bg, bb = 192, 38, 211 // cyber plasma robot
						er, eg, eb = 34, 211, 238
					} else {
						br, bg, bb = 244, 63, 94 // crimson nebula alien
						er, eg, eb = 56, 189, 248
					}
				case "legendary":
					br, bg, bb = 250, 204, 21 // royal gold!
					er, eg, eb = 56, 189, 248
				case "shiny":
					// Animated iridescent rainbow shift!
					br, bg, bb = hsvToRGB(math.Mod(float64(tick)*0.03, 1.0), 0.9, 1.0)
					er, eg, eb = 255, 255, 255
				}
				if sick {
					br, bg, bb = 132, 180, 95
					er, eg, eb = 239, 68, 68
				}

				// Draw cute 5x4 pixel-art pet centered on (cx, cy)
				for dy := -1; dy <= 1; dy++ {
					for dx := -2; dx <= 2; dx++ {
						setPixSafe(buf, w, h, cx+dx, cy+dy, br, bg, bb)
					}
				}
				// Ears / Antenna
				if species == "cat" {
					setPixSafe(buf, w, h, cx-2, cy-2, br, bg, bb)
					setPixSafe(buf, w, h, cx+2, cy-2, br, bg, bb)
					tailDir := -3
					if dir < 0 {
						tailDir = 3
					}
					setPixSafe(buf, w, h, cx+tailDir, cy-((tick/3)%2), br, bg, bb)
				} else if species == "robot" {
					setPixSafe(buf, w, h, cx, cy-2, 180, 195, 220)
					setPixSafe(buf, w, h, cx, cy-3, 239, 68, 68)
				} else {
					setPixSafe(buf, w, h, cx-1, cy-2, br, bg, bb)
					setPixSafe(buf, w, h, cx+1, cy-2, br, bg, bb)
				}
				// Feet
				setPixSafe(buf, w, h, cx-1, cy+2, br/2, bg/2, bb/2)
				setPixSafe(buf, w, h, cx+1, cy+2, br/2, bg/2, bb/2)
				// Eyes
				if !sleeping && !blink {
					setPixSafe(buf, w, h, cx-1, cy, er, eg, eb)
					setPixSafe(buf, w, h, cx+1, cy, er, eg, eb)
				} else {
					setPixSafe(buf, w, h, cx-1, cy, 30, 35, 50)
					setPixSafe(buf, w, h, cx+1, cy, 30, 35, 50)
				}

				// Legendary Golden Crown 👑 or Shiny Orbiting Sparkles ✨
				if rarity == "legendary" {
					setPixSafe(buf, w, h, cx-1, cy-3, 253, 224, 71)
					setPixSafe(buf, w, h, cx, cy-3, 250, 204, 21)
					setPixSafe(buf, w, h, cx+1, cy-3, 253, 224, 71)
					setPixSafe(buf, w, h, cx, cy-4, 239, 68, 68) // ruby gem
				} else if rarity == "shiny" {
					ang := float64(tick) * 0.28
					sx1 := cx + int(math.Round(math.Cos(ang)*3.5))
					sy1 := cy + int(math.Round(math.Sin(ang)*2.5))
					sx2 := cx + int(math.Round(math.Cos(ang+math.Pi)*3.5))
					sy2 := cy + int(math.Round(math.Sin(ang+math.Pi)*2.5))
					setPixSafe(buf, w, h, sx1, sy1, 255, 255, 255)
					setPixSafe(buf, w, h, sx2, sy2, 253, 224, 71)
				}

				// Floating reaction particle (heart / food / star / sick alert / Zzz)
				if excited {
					py := cy - 3 - (tick % 4)
					if boostKind == "heart" {
						setPixSafe(buf, w, h, cx-1, py, 236, 72, 153)
						setPixSafe(buf, w, h, cx+1, py, 236, 72, 153)
						setPixSafe(buf, w, h, cx, py+1, 236, 72, 153)
					} else if boostKind == "food" {
						setPixSafe(buf, w, h, cx, py, 250, 204, 21)
						setPixSafe(buf, w, h, cx+1, py, 249, 115, 22)
					} else {
						setPixSafe(buf, w, h, cx, py, 56, 189, 248)
					}
				} else if sick && (tick/4)%2 == 0 {
					setPixSafe(buf, w, h, cx, cy-3, 239, 68, 68)
					setPixSafe(buf, w, h, cx, cy-4, 239, 68, 68)
				} else if sleeping && h >= 12 {
					zy := maxInt(1, cy-4-(tick/6)%3)
					drawBitmapText(buf, w, h, "Z", minInt(w-4, cx+2), zy, 148, 163, 184)
				}

				e.send(buf, w, h, "pet", cfg)
			}
			tick++
			select {
			case <-stopCh:
				return
			case <-time.After(110 * time.Millisecond):
			}
		}
	}()
}

/* ============================================================
   2. LIVING FULL-SCREEN WEATHER WINDOW (Synced to Open-Meteo)
   ============================================================ */

// StartWeatherWindow turns the LED matrix into a live animated weather scene matching your real city's weather & day/night.
func (e *Engine) StartWeatherWindow() {
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "weather-window"
	e.params = map[string]any{}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	LogEvent("effect", "Fenêtre Météo Vivante activée")

	go func() {
		tick := 0
		for {
			select {
			case <-stopCh:
				return
			default:
			}
			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			snap := fetchWeatherIfNeeded(cfg.Weather)
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				hm := time.Now().Format("15:04")
				sr, ss := snap.Sunrise, snap.Sunset
				if sr == "" {
					sr = "07:00"
				}
				if ss == "" {
					ss = "20:30"
				}
				isDay := hm >= sr && hm < ss
				code := snap.WMOCode

				// Sky gradient
				for y := 0; y < h; y++ {
					ny := float64(y) / float64(maxInt(1, h-1))
					for x := 0; x < w; x++ {
						if isDay {
							if code >= 51 { // overcast / rain / storm
								setPixSafe(buf, w, h, x, y, byte(30+ny*25), byte(42+ny*30), byte(65+ny*35))
							} else { // bright blue sky
								setPixSafe(buf, w, h, x, y, byte(20+ny*45), byte(95+ny*75), byte(195+ny*45))
							}
						} else {
							setPixSafe(buf, w, h, x, y, byte(6+ny*10), byte(10+ny*14), byte(28+ny*22))
						}
					}
				}

				// Sun or Moon + Stars
				if code <= 2 {
					sx, sy := maxInt(2, w/4), maxInt(2, h/4)
					if isDay {
						for dy := -2; dy <= 2; dy++ {
							for dx := -2; dx <= 2; dx++ {
								if dx*dx+dy*dy <= 4 {
									setPixSafe(buf, w, h, sx+dx, sy+dy, 253, 224, 71)
								}
							}
						}
						if (tick/4)%2 == 0 {
							setPixSafe(buf, w, h, sx-3, sy, 250, 204, 21)
							setPixSafe(buf, w, h, sx+3, sy, 250, 204, 21)
							setPixSafe(buf, w, h, sx, sy-3, 250, 204, 21)
							setPixSafe(buf, w, h, sx, sy+3, 250, 204, 21)
						}
					} else {
						// Moon + twinkling stars
						for dy := -1; dy <= 1; dy++ {
							for dx := -1; dx <= 1; dx++ {
								setPixSafe(buf, w, h, sx+dx, sy+dy, 226, 232, 240)
							}
						}
						for i := 0; i < 8; i++ {
							tw := byte(120 + ((tick+i*7)%3)*45)
							setPixSafe(buf, w, h, (i*13+5)%w, (i*7+2)%maxInt(1, h-2), tw, tw, 255)
						}
					}
				}

				// Drifting clouds (code >= 2)
				if code >= 2 {
					cx := (tick / 3) % (w + 6) - 3
					for dx := 0; dx < maxInt(4, w/3); dx++ {
						setPixSafe(buf, w, h, cx+dx, maxInt(1, h/5), 205, 215, 230)
						setPixSafe(buf, w, h, cx+dx-1, maxInt(2, h/5+1), 175, 190, 210)
					}
				}

				// Rain (51-67, 80-82, 95-99)
				if (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95 {
					for i := 0; i < maxInt(5, w); i++ {
						rx := (i*5 + tick/2) % w
						ry := (i*3 + tick) % h
						setPixSafe(buf, w, h, rx, ry, 56, 189, 248)
					}
				}
				// Snow (71-77, 85-86)
				if (code >= 71 && code <= 77) || code == 85 || code == 86 {
					for i := 0; i < maxInt(6, w); i++ {
						sx := (i*7 + int(math.Sin(float64(tick+i)*0.3)*2) + w) % w
						sy := (i*4 + tick/2) % h
						setPixSafe(buf, w, h, sx, sy, 248, 250, 252)
					}
				}
				// Lightning (95+)
				if code >= 95 && (tick%25 == 0 || tick%25 == 2) {
					lx := w / 2
					for y := 2; y < h; y++ {
						setPixSafe(buf, w, h, lx+(y%2), y, 254, 249, 195)
					}
				}

				e.send(buf, w, h, "weather-window", cfg)
			}
			tick++
			select {
			case <-stopCh:
				return
			case <-time.After(90 * time.Millisecond):
			}
		}
	}()
}

/* ============================================================
   3. 4 AUTONOMOUS CLOCK STYLES (Digital / Analog / Binary / Big)
   ============================================================ */

func drawLineRGB(buf []byte, w, h, x0, y0, x1, y1 int, r, g, b byte) {
	dx := x1 - x0
	if dx < 0 {
		dx = -dx
	}
	dy := y1 - y0
	if dy < 0 {
		dy = -dy
	}
	sx := -1
	if x0 < x1 {
		sx = 1
	}
	sy := -1
	if y0 < y1 {
		sy = 1
	}
	err := dx - dy
	for {
		setPixSafe(buf, w, h, x0, y0, r, g, b)
		if x0 == x1 && y0 == y1 {
			break
		}
		e2 := 2 * err
		if e2 > -dy {
			err -= dy
			x0 += sx
		}
		if e2 < dx {
			err += dx
			y0 += sy
		}
	}
}

// StartClockStyle launches one of 4 autonomous clock faces: "digital", "analog", "binary", or "big".
func (e *Engine) StartClockStyle(style, colorHex string) {
	if style == "" || style == "digital" {
		e.StartClockWeather(colorHex)
		return
	}
	if colorHex == "" {
		colorHex = "#22d3ee"
	}
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "clock:" + style
	e.params = map[string]any{"style": style, "color": colorHex}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	go func() {
		r, g, b := parseHexColor(colorHex)
		for {
			select {
			case <-stopCh:
				return
			default:
			}
			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			now := time.Now()
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				switch style {
				case "analog":
					cx, cy := float64(w-1)/2.0, float64(h-1)/2.0
					rad := math.Min(cx, cy)
					// 12 hour markers
					for m := 0; m < 12; m++ {
						ang := float64(m)*math.Pi/6.0 - math.Pi/2.0
						mx := int(math.Round(cx + math.Cos(ang)*rad))
						my := int(math.Round(cy + math.Sin(ang)*rad))
						setPixSafe(buf, w, h, mx, my, 80, 95, 130)
					}
					// Hour hand
					hAng := (float64(now.Hour()%12)+float64(now.Minute())/60.0)*math.Pi/6.0 - math.Pi/2.0
					drawLineRGB(buf, w, h, int(math.Round(cx)), int(math.Round(cy)),
						int(math.Round(cx+math.Cos(hAng)*rad*0.52)), int(math.Round(cy+math.Sin(hAng)*rad*0.52)), r, g, b)
					// Minute hand
					mAng := float64(now.Minute())*math.Pi/30.0 - math.Pi/2.0
					drawLineRGB(buf, w, h, int(math.Round(cx)), int(math.Round(cy)),
						int(math.Round(cx+math.Cos(mAng)*rad*0.80)), int(math.Round(cy+math.Sin(mAng)*rad*0.80)), 240, 245, 255)
					// Second dot
					sAng := float64(now.Second())*math.Pi/30.0 - math.Pi/2.0
					setPixSafe(buf, w, h, int(math.Round(cx+math.Cos(sAng)*rad*0.9)), int(math.Round(cy+math.Sin(sAng)*rad*0.9)), 239, 68, 68)
					setPixSafe(buf, w, h, int(math.Round(cx)), int(math.Round(cy)), 255, 255, 255)

				case "binary":
					// 6-column BCD binary clock (H1, H2, M1, M2, S1, S2)
					digits := [6]int{now.Hour() / 10, now.Hour() % 10, now.Minute() / 10, now.Minute() % 10, now.Second() / 10, now.Second() % 10}
					cols := [6][3]byte{{r, g, b}, {r, g, b}, {34, 197, 94}, {34, 197, 94}, {236, 72, 153}, {236, 72, 153}}
					cellW := maxInt(1, w/6)
					cellH := maxInt(1, h/4)
					for c := 0; c < 6; c++ {
						for bit := 0; bit < 4; bit++ {
							on := (digits[c]>>bit)&1 == 1
							x0 := c * cellW
							y0 := h - (bit+1)*cellH
							for dy := 0; dy < cellH; dy++ {
								for dx := 0; dx < cellW; dx++ {
									if cellW >= 3 && dx == cellW-1 {
										continue
									}
									if cellH >= 3 && dy == cellH-1 {
										continue
									}
									if on {
										setPixSafe(buf, w, h, x0+dx, y0+dy, cols[c][0], cols[c][1], cols[c][2])
									} else {
										setPixSafe(buf, w, h, x0+dx, y0+dy, 16, 20, 32)
									}
								}
							}
						}
					}

				default: // "big" full-screen HH:MM
					top := fmt.Sprintf("%02d", now.Hour())
					bot := fmt.Sprintf("%02d", now.Minute())
					if h >= 14 {
						tw := measureText(top)
						drawBitmapText(buf, w, h, top, (w-tw)/2, maxInt(1, h/2-6), r, g, b)
						bw := measureText(bot)
						drawBitmapText(buf, w, h, bot, (w-bw)/2, minInt(h-6, h/2+1), 248, 250, 252)
					} else {
						line := top + ":" + bot
						lw := measureText(line)
						drawBitmapText(buf, w, h, line, (w-lw)/2, maxInt(0, (h-5)/2), r, g, b)
					}
				}
				e.send(buf, w, h, "clock:"+style, cfg)
			}
			select {
			case <-stopCh:
				return
			case <-time.After(250 * time.Millisecond):
			}
		}
	}()
}
