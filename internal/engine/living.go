package engine

import (
	"fmt"
	"math"
	"math/rand"
	"sync"
	"time"

	"wledsync/internal/config"
)

/* ============================================================
   1. AUTONOMOUS CLASSIC TAMAGOTCHI LED PET (6 Species + Rarity + Evolution)
   ============================================================ */

type PetStatus struct {
	Species        string `json:"species"`        // "cat" | "robot" | "alien" | "dragon" | "dino" | "ghost"
	Rarity         string `json:"rarity"`         // "common" | "rare" | "epic" | "legendary" | "shiny"
	Variant        string `json:"variant"`        // e.g. "Roux", "Sakura", "Roi Doré", "Chromatique"
	Stage          string `json:"stage"`          // "Bébé" | "Enfant" | "Ado" | "Adulte"
	Happiness      int    `json:"happiness"`      // 0 - 100 (4 hearts)
	Hunger         int    `json:"hunger"`         // 0 - 100 (4 hearts, 100 = full)
	Poop           bool   `json:"poop"`           // true if PoopCount > 0
	PoopCount      int    `json:"poopCount"`      // 0..3 piles on the floor!
	Sick           bool   `json:"sick"`           // skull icon 💀, needs medicine!
	LightsOff      bool   `json:"lightsOff"`      // bedroom lamp switch (turn off at night!)
	Alive          bool   `json:"alive"`          // false => angel ghost + tombstone!
	Age            int    `json:"age"`            // in virtual cycles
	Generation     int    `json:"generation"`     // Gen 1, Gen 2, Gen 3...
	CareMistakes   int    `json:"careMistakes"`   // ignored attention calls
	NeedsAttention bool   `json:"needsAttention"` // classic 🔔 beep call!
	LastGameResult string `json:"lastGameResult,omitempty"`
	DeathCause     string `json:"deathCause,omitempty"`
	Mood           string `json:"mood"` // "happy" | "sleep" | "excited" | "hungry" | "sick" | "angel"
}

var (
	petMu        sync.Mutex
	petOnce      sync.Once
	petStore     *config.Store
	petInited    bool
	petSickTicks int
	petRng       = rand.New(rand.NewSource(time.Now().UnixNano()))
	petState     = PetStatus{Species: "cat", Rarity: "common", Variant: "Chat Roux", Stage: "Bébé", Happiness: 85, Hunger: 85, Alive: true, Mood: "happy"}
	petBoostEnd  time.Time
	petBoostType string
)

func savePetLocked() {
	if petStore == nil {
		return
	}
	st := config.SavedPetState{
		Species:        petState.Species,
		Rarity:         petState.Rarity,
		Variant:        petState.Variant,
		Stage:          petState.Stage,
		Happiness:      petState.Happiness,
		Hunger:         petState.Hunger,
		Poop:           petState.Poop,
		PoopCount:      petState.PoopCount,
		Sick:           petState.Sick,
		LightsOff:      petState.LightsOff,
		Alive:          petState.Alive,
		Age:            petState.Age,
		Generation:     petState.Generation,
		CareMistakes:   petState.CareMistakes,
		NeedsAttention: petState.NeedsAttention,
		DeathCause:     petState.DeathCause,
		Mood:           petState.Mood,
		SickTicks:      petSickTicks,
	}
	go func() { _ = petStore.SaveActivePet(st) }()
}

func recordPetDeathLocked(cause string) {
	petState.Alive = false
	petState.DeathCause = cause
	petState.Mood = "angel"
	petState.NeedsAttention = false
	if petStore != nil {
		m := config.PetMemorialEntry{
			Generation: maxInt(1, petState.Generation),
			Species:    petState.Species,
			Rarity:     petState.Rarity,
			Variant:    petState.Variant,
			Age:        petState.Age,
			DeathCause: cause,
			DiedAt:     time.Now().Format("02/01 15:04"),
		}
		go func() { _ = petStore.AddPetMemorial(m) }()
	}
}

func refreshPetMoodLocked() {
	hour := time.Now().Hour()
	sleeping := hour >= 22 || hour < 7
	if !sleeping && petState.LightsOff {
		petState.LightsOff = false // Morning sunrise turns room light back on automatically
	}
	excited := time.Now().Before(petBoostEnd)
	petState.Poop = petState.PoopCount > 0
	petState.NeedsAttention = petState.Alive && (petState.Hunger <= 25 || petState.Happiness <= 25 || petState.PoopCount > 0 || petState.Sick || (sleeping && !petState.LightsOff))
	if !petState.Alive {
		petState.Mood = "angel"
	} else if sleeping && !excited {
		petState.Mood = "sleep"
	} else if excited {
		petState.Mood = "excited"
	} else if petState.Sick {
		petState.Mood = "sick"
	} else if petState.Hunger <= 25 {
		petState.Mood = "hungry"
	} else {
		petState.Mood = "happy"
	}
}

// StartPetLifeDaemon restores the single active Tamagotchi from config.json and runs its 24/7 Gen-1 life clock
// continuously in the background, even when the LED matrix is showing another effect or turned off!
func StartPetLifeDaemon(store *config.Store) {
	petOnce.Do(func() {
		petMu.Lock()
		petStore = store
		if store != nil {
			if saved := store.Get().ActivePet; saved != nil && saved.Species != "" {
				gen := saved.Generation
				if gen < 1 {
					gen = 1
				}
				poops := saved.PoopCount
				if poops == 0 && saved.Poop {
					poops = 1
				}
				petState = PetStatus{
					Species:        normalizeSpecies(saved.Species),
					Rarity:         saved.Rarity,
					Variant:        saved.Variant,
					Stage:          saved.Stage,
					Happiness:      saved.Happiness,
					Hunger:         saved.Hunger,
					Poop:           poops > 0,
					PoopCount:      poops,
					Sick:           saved.Sick,
					LightsOff:      saved.LightsOff,
					Alive:          saved.Alive,
					Age:            saved.Age,
					Generation:     gen,
					CareMistakes:   saved.CareMistakes,
					NeedsAttention: saved.NeedsAttention,
					DeathCause:     saved.DeathCause,
					Mood:           saved.Mood,
				}
				if petState.Stage == "" {
					petState.Stage = petStageForAge(petState.Age)
				}
				petSickTicks = saved.SickTicks
				petInited = true
				refreshPetMoodLocked()
			} else {
				// Fresh installation: hatch the first random Gen-1 Tamagotchi immediately so UI and panel match!
				sp := rollRandomSpecies()
				rar, variant := rollPetRarity(sp)
				petState = PetStatus{
					Species:    sp,
					Rarity:     rar,
					Variant:    variant,
					Stage:      "Bébé",
					Happiness:  75,
					Hunger:     75,
					Alive:      true,
					Age:        0,
					Generation: 1,
					Mood:       "happy",
				}
				petSickTicks = 0
				petInited = true
				refreshPetMoodLocked()
				savePetLocked()
				_ = store.UnlockTamadex(config.TamadexEntry{
					Key:     petState.Species + ":" + petState.Rarity,
					Species: petState.Species,
					Rarity:  petState.Rarity,
					Variant: petState.Variant,
					FoundAt: time.Now().Format("02/01 15:04"),
				})
			}
		}
		petMu.Unlock()

		// Background 24/7 authentic 1996 Gen-1 Tamagotchi life cycle (every 3 minutes while awake 07:00–22:00)
		go func() {
			ticker := time.NewTicker(180 * time.Second)
			defer ticker.Stop()
			for range ticker.C {
				hour := time.Now().Hour()
				sleeping := hour >= 22 || hour < 7

				petMu.Lock()
				if petInited && petState.Alive && !sleeping {
					petState.Age++
					petState.Stage = petStageForAge(petState.Age)
					// Natural hunger & happiness decay
					petState.Hunger = maxInt(0, petState.Hunger-3)
					petState.Happiness = maxInt(0, petState.Happiness-2)

					// Poop accumulates up to 3 piles if not cleaned!
					if petState.Age%4 == 0 && petState.PoopCount < 3 {
						petState.PoopCount++
						petState.Poop = true
					}
					// Uncleaned poop drains happiness and causes sickness!
					if petState.PoopCount > 0 {
						petState.Happiness = maxInt(0, petState.Happiness-petState.PoopCount*2)
						petSickTicks += petState.PoopCount
						if petSickTicks >= 4 && !petState.Sick {
							petState.Sick = true
							petState.CareMistakes++
							LogEvent("notify", "🤒 Votre Tamagotchi est tombé malade (caca non nettoyé) !")
						}
					}

					// Untreated sickness is fatal if ignored (just like Gen 1!)
					if petState.Sick {
						petSickTicks++
						petState.Hunger = maxInt(0, petState.Hunger-4)
						petState.Happiness = maxInt(0, petState.Happiness-4)
						if petSickTicks >= 12 {
							recordPetDeathLocked("Maladie non soignée 🤒")
							LogEvent("notify", "👼 Votre Tamagotchi est mort de maladie non soignée...")
						}
					}

					// Starvation / total neglect is fatal!
					if petState.Alive && petState.Hunger == 0 {
						petState.CareMistakes++
						if petState.Happiness <= 10 || petState.CareMistakes >= 8 {
							recordPetDeathLocked("Faim & abandon 🍖")
							LogEvent("notify", "👼 Votre Tamagotchi est mort de faim...")
						}
					}

					refreshPetMoodLocked()
					savePetLocked()
				} else if petInited && petState.Alive && sleeping && !petState.LightsOff {
					// Leaving lights on while sleeping causes a gentle care mistake!
					petState.CareMistakes++
					petState.Happiness = maxInt(0, petState.Happiness-1)
					refreshPetMoodLocked()
					savePetLocked()
				}
				petMu.Unlock()
			}
		}()
	})
}

func petStageForAge(age int) string {
	if age >= 13 {
		return "Adulte"
	}
	if age >= 7 {
		return "Ado"
	}
	if age >= 3 {
		return "Enfant"
	}
	return "Bébé"
}

func rollRandomSpecies() string {
	all := []string{"cat", "robot", "alien", "dragon", "dino", "ghost"}
	return all[petRng.Intn(len(all))]
}

func normalizeSpecies(s string) string {
	switch s {
	case "robot", "alien", "dragon", "dino", "ghost":
		return s
	default:
		return "cat"
	}
}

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
		case "dragon":
			return "legendary", "Dragon Solaire 👑"
		case "dino":
			return "legendary", "T-Rex Doré 👑"
		case "ghost":
			return "legendary", "Roi Boo Doré 👑"
		default:
			return "legendary", "Chat Royal Doré 👑"
		}
	case roll < 15: // 10% EPIC!
		switch species {
		case "robot":
			return "epic", "Cyber-Plasma"
		case "alien":
			return "epic", "Nébuleuse Néon"
		case "dragon":
			return "epic", "Dragon Améthyste"
		case "dino":
			return "epic", "Dino Magma"
		case "ghost":
			return "epic", "Spectre Néon"
		default:
			return "epic", "Sakura Néon"
		}
	case roll < 35: // 20% RARE!
		switch species {
		case "robot":
			return "rare", "Titane Glacé"
		case "alien":
			return "rare", "Cosmique Violet"
		case "dragon":
			return "rare", "Dragon de Glace"
		case "dino":
			return "rare", "Dino Cobalt"
		case "ghost":
			return "rare", "Fantôme Cyan"
		default:
			return "rare", "Siamois Minuit"
		}
	default: // 65% COMMON
		switch species {
		case "robot":
			return "common", "Acier Bleu"
		case "alien":
			return "common", "Martien Vert"
		case "dragon":
			return "common", "Dragon Écarlate"
		case "dino":
			return "common", "Dino Émeraude"
		case "ghost":
			return "common", "Petit Fantôme"
		default:
			return "common", "Chat Roux"
		}
	}
}

// GetPetState returns the current live state of the single active LED Tamagotchi.
func GetPetState() PetStatus {
	petMu.Lock()
	defer petMu.Unlock()
	refreshPetMoodLocked()
	return petState
}

// InteractPet feeds, pets, plays, cleans poop, heals sickness, or hatches a new egg (optional species).
func InteractPet(action string, species ...string) PetStatus {
	petMu.Lock()
	defer petMu.Unlock()

	if action == "revive" {
		// Authentic Gen-1 rule: cannot replace a living Tamagotchi with a new egg!
		if petInited && petState.Alive {
			refreshPetMoodLocked()
			return petState
		}
		sp := rollRandomSpecies()
		nextGen := petState.Generation + 1
		if nextGen < 1 {
			nextGen = 1
		}
		rar, variant := rollPetRarity(sp)
		petState = PetStatus{
			Species:    sp,
			Rarity:     rar,
			Variant:    variant,
			Stage:      "Bébé",
			Alive:      true,
			Sick:       false,
			Poop:       false,
			PoopCount:  0,
			Hunger:     75,
			Happiness:  75,
			Age:        0,
			Generation: nextGen,
			Mood:       "excited",
		}
		petSickTicks = 0
		petInited = true
		petBoostType = "star"
		petBoostEnd = time.Now().Add(4 * time.Second)
		savePetLocked()
		LogEvent("info", fmt.Sprintf("🥚 Gen %d — Éclosion : %s (%s — %s)", nextGen, petState.Species, rar, variant))
		return petState
	}

	if !petState.Alive {
		return petState
	}

	// Authentic Gen-1 rule: when sick, refuses food & play until given medicine!
	if petState.Sick && (action == "feed" || action == "play") {
		refreshPetMoodLocked()
		return petState
	}

	switch action {
	case "feed":
		petState.Hunger = minInt(100, petState.Hunger+25)
		petState.Happiness = minInt(100, petState.Happiness+5)
		petBoostType = "food"
	case "pet":
		petState.Happiness = minInt(100, petState.Happiness+18)
		petBoostType = "heart"
	case "play":
		petState.Happiness = minInt(100, petState.Happiness+25)
		petState.Hunger = maxInt(0, petState.Hunger-5)
		petBoostType = "star"
	case "clean":
		petState.Poop = false
		petState.PoopCount = 0
		petSickTicks = 0
		petState.Happiness = minInt(100, petState.Happiness+12)
		petBoostType = "star"
	case "heal":
		petState.Sick = false
		petSickTicks = 0
		petState.Happiness = minInt(100, petState.Happiness+15)
		petBoostType = "heart"
	case "light":
		petState.LightsOff = !petState.LightsOff
		refreshPetMoodLocked()
		savePetLocked()
		return petState
	case "guess-left", "guess-right":
		// Classic 1996 Gen-1 "Left or Right" guessing mini-game!
		guessLeft := action == "guess-left"
		petLookedLeft := petRng.Intn(2) == 0
		if guessLeft == petLookedLeft {
			petState.Happiness = minInt(100, petState.Happiness+20)
			petState.Hunger = maxInt(0, petState.Hunger-3)
			petState.LastGameResult = "Gagné ! Il a regardé " + map[bool]string{true: "à GAUCHE ◀", false: "à DROITE ▶"}[petLookedLeft]
			petBoostType = "star"
		} else {
			petState.Happiness = minInt(100, petState.Happiness+4)
			petState.Hunger = maxInt(0, petState.Hunger-3)
			petState.LastGameResult = "Perdu ! Il a regardé " + map[bool]string{true: "à GAUCHE ◀", false: "à DROITE ▶"}[petLookedLeft]
			petBoostType = "heart"
		}
	}
	petState.Mood = "excited"
	petBoostEnd = time.Now().Add(4 * time.Second)
	refreshPetMoodLocked()
	savePetLocked()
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

func fillRectSafe(buf []byte, w, h, x, y, rw, rh int, r, g, b byte) {
	for dy := 0; dy < rh; dy++ {
		for dx := 0; dx < rw; dx++ {
			setPixSafe(buf, w, h, x+dx, y+dy, r, g, b)
		}
	}
}

// StartPetRecall displays the single active Tamagotchi on the LED matrix without ever resetting its live stats.
// In authentic Gen-1 mode, a living Tamagotchi cannot be swapped out for another creature until it passes away.
func (e *Engine) StartPetRecall(species, rarity, variant string) {
	petMu.Lock()
	if !petInited {
		sp := normalizeSpecies(species)
		petState = PetStatus{
			Species:    sp,
			Rarity:     rarity,
			Variant:    variant,
			Stage:      "Bébé",
			Happiness:  75,
			Hunger:     75,
			Alive:      true,
			Age:        0,
			Generation: 1,
			Mood:       "happy",
		}
		petInited = true
		savePetLocked()
	}
	activeSp := petState.Species
	petMu.Unlock()
	e.StartPet(activeSp)
}

// StartPet displays the SINGLE active autonomous 24/7 LED Tamagotchi on the matrix without resetting its live stats.
// Only if no Tamagotchi has ever been hatched yet does it roll an initial companion.
func (e *Engine) StartPet(species string) {
	petMu.Lock()
	if !petInited {
		sp := rollRandomSpecies()
		rar, variant := rollPetRarity(sp)
		petState = PetStatus{
			Species:    sp,
			Rarity:     rar,
			Variant:    variant,
			Stage:      "Bébé",
			Happiness:  75,
			Hunger:     75,
			Alive:      true,
			Age:        0,
			Generation: 1,
			Mood:       "happy",
		}
		petSickTicks = 0
		petInited = true
		savePetLocked()
	}
	activeSpecies := petState.Species
	entry := config.TamadexEntry{
		Key:     petState.Species + ":" + petState.Rarity,
		Species: petState.Species,
		Rarity:  petState.Rarity,
		Variant: petState.Variant,
		FoundAt: time.Now().Format("02/01 15:04"),
	}
	petMu.Unlock()
	_ = e.store.UnlockTamadex(entry)

	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "pet:" + activeSpecies
	e.params = map[string]any{"species": activeSpecies}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	LogEvent("effect", "Tamagotchi LED affiché ("+activeSpecies+")")

	go func() {
		posX := 4.0
		dir := 0.25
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
				hour := time.Now().Hour()
				sleeping := hour >= 23 || hour < 7

				petMu.Lock()
				refreshPetMoodLocked()
				species = petState.Species
				alive := petState.Alive
				sick := petState.Sick
				poop := petState.Poop
				excited := time.Now().Before(petBoostEnd)
				boostKind := petBoostType
				rarity := petState.Rarity
				happiness := petState.Happiness
				hunger := petState.Hunger
				petMu.Unlock()

				minDim := minInt(w, h)
				sc := 1
				if minDim >= 28 {
					sc = minDim / 16
					if sc < 2 {
						sc = 2
					}
				}
				detailed := minDim >= 14

				// 1. Cozy Room Background & Floor (richer at 16x16 and 32x32+)
				floorH := maxInt(2, sc*2)
				floorY := h - floorH
				for y := 0; y < h; y++ {
					for x := 0; x < w; x++ {
						if !alive {
							setPixSafe(buf, w, h, x, y, 6, 10, 24)
						} else if y >= floorY {
							// Subtle wooden plank pattern on larger matrices
							if detailed && (x/maxInt(1, sc)+y)%4 == 0 {
								setPixSafe(buf, w, h, x, y, 36, 48, 72)
							} else {
								setPixSafe(buf, w, h, x, y, 22, 34, 52)
							}
						} else if sleeping {
							setPixSafe(buf, w, h, x, y, 4, 6, 16)
						} else {
							setPixSafe(buf, w, h, x, y, 9, 14, 30)
						}
					}
				}

				// Room Window + Potted Plant + Top Status HUD on 16x16 and 32x32+
				if detailed && alive {
					// Top HUD: Happiness (left, pink) & Hunger (right, green/amber)
					hudH := maxInt(1, sc/2)
					halfW := maxInt(4, w/2-1)
					hapFill := (happiness * halfW) / 100
					hunFill := (hunger * halfW) / 100
					fillRectSafe(buf, w, h, 0, 0, halfW, hudH, 30, 20, 35)
					fillRectSafe(buf, w, h, 0, 0, hapFill, hudH, 236, 72, 153)
					fillRectSafe(buf, w, h, w-halfW, 0, halfW, hudH, 20, 32, 24)
					var hr, hg, hb byte = 34, 197, 94
					if hunger < 35 {
						hr, hg, hb = 249, 115, 22
					}
					fillRectSafe(buf, w, h, w-halfW, 0, hunFill, hudH, hr, hg, hb)

					// Cozy Bedroom Window showing Day Sky+Sun or Night Sky+Moon
					winW := 4 * sc
					winH := 4 * sc
					winX := 1 * sc
					winY := 2 * sc
					if winY+winH < floorY-1 {
						// Frame
						fillRectSafe(buf, w, h, winX, winY, winW+2, winH+2, 55, 70, 98)
						if sleeping {
							fillRectSafe(buf, w, h, winX+1, winY+1, winW, winH, 8, 12, 36)
							fillRectSafe(buf, w, h, winX+1+sc, winY+1, sc, sc, 248, 250, 252) // Moon
							if (tick/6)%2 == 0 {
								setPixSafe(buf, w, h, winX+winW-1, winY+winH-1, 253, 224, 71) // Star
							}
						} else {
							fillRectSafe(buf, w, h, winX+1, winY+1, winW, winH, 56, 189, 248)
							fillRectSafe(buf, w, h, winX+1, winY+1, sc, sc, 253, 224, 71) // Sun
						}
					}

					// Potted plant in far-left corner on 32x32+
					if minDim >= 28 {
						px := w - 3*sc - 1
						py := floorY - 3*sc
						fillRectSafe(buf, w, h, px+sc/2, py+2*sc, sc*2, sc, 165, 85, 45)    // pot
						fillRectSafe(buf, w, h, px+sc, py+sc, sc, sc, 34, 197, 94)          // stem
						fillRectSafe(buf, w, h, px, py+sc/2, sc, sc, 22, 163, 74)           // left leaf
						fillRectSafe(buf, w, h, px+2*sc, py+sc/2, sc, sc, 74, 222, 128)     // right leaf
					}
				}

				if !alive {
					// Floating Angel Ghost with golden halo 👼 (scaled cleanly to matrix size!)
					cx := w / 2
					cy := h/2 + int(math.Round(math.Sin(float64(tick)*0.18)*float64(sc)*1.4))
					dp := func(ox, oy int, r, g, b byte) {
						fillRectSafe(buf, w, h, cx+ox*sc, cy+oy*sc, sc, sc, r, g, b)
					}
					// Golden halo
					dp(-1, -3, 250, 204, 21)
					dp(0, -3, 253, 224, 71)
					dp(1, -3, 250, 204, 21)
					// Ghost body
					for dy := -1; dy <= 1; dy++ {
						for dx := -1; dx <= 1; dx++ {
							dp(dx, dy, 226, 232, 240)
						}
					}
					// Flapping wings
					wy := (tick / 4) % 2
					dp(-2, wy, 186, 230, 253)
					dp(2, wy, 186, 230, 253)
					if detailed {
						dp(-3, wy-1, 125, 211, 252)
						dp(3, wy-1, 125, 211, 252)
					}
					// Peaceful closed eyes
					dp(-1, 0, 71, 85, 105)
					dp(1, 0, 71, 85, 105)
					e.send(buf, w, h, "pet", cfg)
					tick++
					select {
					case <-stopCh:
						return
					case <-time.After(110 * time.Millisecond):
					}
					continue
				}

				// Draw scaled pixelated 💩 on the floor if poop == true
				if poop {
					px, py := maxInt(sc, w-3*sc), floorY-sc
					fillRectSafe(buf, w, h, px, py-sc, sc, sc, 146, 86, 42)
					fillRectSafe(buf, w, h, px-sc, py, sc*3, sc, 120, 68, 32)
					if (tick/5)%2 == 0 {
						fillRectSafe(buf, w, h, px, py-2*sc, sc, sc, 163, 230, 53)
					}
				}

				// Movement bounds adapted to sprite width
				margin := float64(maxInt(3, 4*sc))
				if (!sleeping && !sick) || excited {
					posX += dir * float64(sc)
					if posX < margin {
						posX = margin
						dir = 0.22
					}
					if posX > float64(w)-margin {
						posX = float64(w) - margin
						dir = -0.22
					}
				}
				cx := int(math.Round(posX))
				jump := 0
				if excited {
					jump = int(math.Abs(math.Sin(float64(tick)*0.55)) * 2.4 * float64(sc))
				} else if !sleeping && !sick && (tick/6)%2 == 0 {
					jump = sc
				}
				cy := floorY - 3*sc - jump
				if !detailed {
					cy = floorY - 2 - jump
				}
				blink := (tick % 32) == 0

				// Body color per species & rarity (turns pale greenish when sick!)
				var br, bg, bb byte = 249, 115, 22 // cat common orange
				var er, eg, eb byte = 34, 197, 94   // green eyes
				switch species {
				case "robot":
					br, bg, bb = 96, 165, 250
					er, eg, eb = 250, 204, 21
				case "alien":
					br, bg, bb = 52, 211, 153
					er, eg, eb = 236, 72, 153
				case "dragon":
					br, bg, bb = 220, 38, 38
					er, eg, eb = 253, 224, 71
				case "dino":
					br, bg, bb = 22, 163, 74
					er, eg, eb = 250, 204, 21
				case "ghost":
					br, bg, bb = 226, 232, 240
					er, eg, eb = 56, 189, 248
				}

				switch rarity {
				case "rare":
					switch species {
					case "cat":
						br, bg, bb = 99, 102, 241
					case "robot", "ghost":
						br, bg, bb = 34, 211, 238
					case "dragon":
						br, bg, bb = 56, 189, 248 // ice dragon
					case "dino":
						br, bg, bb = 59, 130, 246 // cobalt dino
					default:
						br, bg, bb = 168, 85, 247
					}
					er, eg, eb = 250, 204, 21
				case "epic":
					switch species {
					case "cat":
						br, bg, bb = 236, 72, 153
					case "robot", "dragon":
						br, bg, bb = 192, 38, 211
					case "dino":
						br, bg, bb = 249, 115, 22 // magma dino
					default:
						br, bg, bb = 244, 63, 94
					}
					er, eg, eb = 34, 211, 238
				case "legendary":
					br, bg, bb = 250, 204, 21
					er, eg, eb = 56, 189, 248
				case "shiny":
					br, bg, bb = hsvToRGB(math.Mod(float64(tick)*0.03, 1.0), 0.9, 1.0)
					er, eg, eb = 255, 255, 255
				}
				if sick {
					br, bg, bb = 132, 180, 95
					er, eg, eb = 239, 68, 68
				}

				// Darker shade & highlight for richer 16x16 / 32x32+ rendering
				dr, dg, db := byte(float64(br)*0.68), byte(float64(bg)*0.68), byte(float64(bb)*0.68)
				lr, lg, lb := byte(math.Min(255, float64(br)*1.25)), byte(math.Min(255, float64(bg)*1.25)), byte(math.Min(255, float64(bb)*1.25))

				// Helper to draw one logical sprite pixel scaled by `sc`
				dp := func(ox, oy int, r, g, b byte) {
					fillRectSafe(buf, w, h, cx+ox*sc, cy+oy*sc, sc, sc, r, g, b)
				}

				if !detailed {
					// Compact 8x8 sprite (5x4)
					for dy := -1; dy <= 1; dy++ {
						for dx := -2; dx <= 2; dx++ {
							dp(dx, dy, br, bg, bb)
						}
					}
					if species == "cat" {
						dp(-2, -2, br, bg, bb)
						dp(2, -2, br, bg, bb)
					} else if species == "robot" {
						dp(0, -2, 180, 195, 220)
						dp(0, -3, 239, 68, 68)
					} else {
						dp(-1, -2, br, bg, bb)
						dp(1, -2, br, bg, bb)
					}
					dp(-1, 2, dr, dg, db)
					dp(1, 2, dr, dg, db)
					if !sleeping && !blink {
						dp(-1, 0, er, eg, eb)
						dp(1, 0, er, eg, eb)
					} else {
						dp(-1, 0, 30, 35, 50)
						dp(1, 0, 30, 35, 50)
					}
				} else {
					// Detailed 7x6 sprite (scaled 1x on 16x16, 2x on 32x32, 4x on 64x64!)
					// Rounded shaded body
					for dy := -2; dy <= 1; dy++ {
						for dx := -3; dx <= 3; dx++ {
							if (dx == -3 || dx == 3) && (dy == -2 || dy == 1) {
								continue
							}
							if dy == -2 {
								dp(dx, dy, lr, lg, lb) // top highlight
							} else if dy == 1 {
								dp(dx, dy, dr, dg, db) // bottom shadow
							} else {
								dp(dx, dy, br, bg, bb)
							}
						}
					}

					// Species-specific rich features
					if species == "cat" {
						// Pointy ears + pink inner ear
						dp(-3, -3, br, bg, bb)
						dp(-2, -3, 244, 114, 182)
						dp(3, -3, br, bg, bb)
						dp(2, -3, 244, 114, 182)
						// Rosy cheeks + cute nose
						dp(-2, 0, 244, 114, 182)
						dp(2, 0, 244, 114, 182)
						dp(0, 0, 254, 205, 211)
						// Animated curling tail
						tSide := -4
						if dir < 0 {
							tSide = 4
						}
						dp(tSide, 0, br, bg, bb)
						dp(tSide, -1-((tick/4)%2), lr, lg, lb)
					} else if species == "robot" {
						// Antenna with blinking red beacon + visor + chest core
						dp(0, -3, 180, 195, 220)
						if (tick/4)%2 == 0 {
							dp(0, -4, 239, 68, 68)
						} else {
							dp(0, -4, 250, 204, 21)
						}
						for dx := -2; dx <= 2; dx++ {
							dp(dx, -1, 15, 23, 42) // dark visor
						}
						dp(0, 1, 56, 189, 248) // glowing power core
					} else if species == "dragon" {
						// Dragon horns, flapping wings & occasional fire puff!
						dp(-2, -3, 253, 224, 71)
						dp(2, -3, 253, 224, 71)
						wy := -1 - ((tick / 3) % 2)
						dp(-4, wy, dr, dg, db)
						dp(4, wy, dr, dg, db)
						if (tick/5)%4 == 0 && !sleeping {
							fDir := 4
							if dir < 0 {
								fDir = -4
							}
							dp(fDir, 0, 249, 115, 22)
							dp(fDir+(fDir/4), 0, 253, 224, 71)
						}
					} else if species == "dino" {
						// Cute dorsal spikes + tail
						dp(-1, -3, 250, 204, 21)
						dp(1, -3, 250, 204, 21)
						tSide := -4
						if dir < 0 {
							tSide = 4
						}
						dp(tSide, 1, br, bg, bb)
					} else if species == "ghost" {
						// Floating wavy sheet bottom
						for dx := -2; dx <= 2; dx += 2 {
							dp(dx, 2, br, bg, bb)
						}
					} else {
						// Alien twin glowing antennae + big saucer face + smile
						dp(-2, -3, br, bg, bb)
						dp(-2, -4, er, eg, eb)
						dp(2, -3, br, bg, bb)
						dp(2, -4, er, eg, eb)
						dp(-1, 0, 20, 30, 45)
						dp(0, 0, 20, 30, 45)
						dp(1, 0, 20, 30, 45)
					}

					// Animated walking paws
					step := (tick / 4) % 2
					dp(-2, 2+step*0, dr, dg, db)
					dp(2, 2, dr, dg, db)
					if step == 1 && !sleeping {
						dp(-1, 2, dr, dg, db)
					} else {
						dp(1, 2, dr, dg, db)
					}

					// Expressive eyes
					if !sleeping && !blink {
						dp(-1, -1, er, eg, eb)
						dp(1, -1, er, eg, eb)
					} else {
						dp(-1, -1, 30, 35, 50)
						dp(1, -1, 30, 35, 50)
					}
				}

				// Legendary Golden Crown 👑 or Shiny Orbiting Sparkles ✨
				crownY := -3
				if detailed {
					crownY = -4
				}
				if rarity == "legendary" {
					dp(-1, crownY, 253, 224, 71)
					dp(0, crownY, 250, 204, 21)
					dp(1, crownY, 253, 224, 71)
					dp(0, crownY-1, 239, 68, 68) // ruby gem
				} else if rarity == "shiny" {
					ang := float64(tick) * 0.28
					for k := 0; k < 3; k++ {
						a := ang + float64(k)*2.09
						sx := cx + int(math.Round(math.Cos(a)*4.2*float64(sc)))
						sy := cy + int(math.Round(math.Sin(a)*3.0*float64(sc)))
						fillRectSafe(buf, w, h, sx, sy, sc, sc, 255, 255, 220)
					}
				}

				// Floating reaction particle (heart / food / star / sick alert / Zzz)
				if excited {
					py := crownY - 1 - (tick % 3)
					if boostKind == "heart" {
						dp(-1, py, 236, 72, 153)
						dp(1, py, 236, 72, 153)
						dp(0, py+1, 236, 72, 153)
					} else if boostKind == "food" {
						dp(0, py, 250, 204, 21)
						dp(1, py, 249, 115, 22)
					} else {
						dp(0, py, 56, 189, 248)
					}
				} else if sick && (tick/4)%2 == 0 {
					dp(0, crownY, 239, 68, 68)
					dp(0, crownY-1, 239, 68, 68)
				} else if sleeping && h >= 12 {
					zy := maxInt(2, cy-4*sc-(tick/6)%3)
					drawBitmapText(buf, w, h, "Z", minInt(w-4, cx+3*sc), zy, 148, 163, 184)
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

				// Sun or Moon + Stars (scaled cleanly to matrix size!)
				if code <= 2 {
					sx, sy := maxInt(1, w/4), maxInt(1, h/4)
					sunR := maxInt(1, minInt(w, h)/8)
					if isDay {
						for dy := -sunR; dy <= sunR; dy++ {
							for dx := -sunR; dx <= sunR; dx++ {
								if dx*dx+dy*dy <= sunR*sunR {
									setPixSafe(buf, w, h, sx+dx, sy+dy, 253, 224, 71)
								}
							}
						}
						if (tick/4)%2 == 0 {
							ray := sunR + 1
							setPixSafe(buf, w, h, sx-ray, sy, 250, 204, 21)
							setPixSafe(buf, w, h, sx+ray, sy, 250, 204, 21)
							setPixSafe(buf, w, h, sx, sy-ray, 250, 204, 21)
							setPixSafe(buf, w, h, sx, sy+ray, 250, 204, 21)
						}
					} else {
						// Moon + twinkling stars
						moonR := maxInt(1, sunR-1)
						for dy := -moonR; dy <= moonR; dy++ {
							for dx := -moonR; dx <= moonR; dx++ {
								setPixSafe(buf, w, h, sx+dx, sy+dy, 226, 232, 240)
							}
						}
						for i := 0; i < maxInt(3, w/2); i++ {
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
		tick := 0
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
					// 4 cardinal markers on compact 8x8, 12 hour markers on 12x12+
					step := 1
					if minInt(w, h) < 12 {
						step = 3
					}
					for m := 0; m < 12; m += step {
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
					// 6-column BCD binary clock centered horizontally & vertically
					digits := [6]int{now.Hour() / 10, now.Hour() % 10, now.Minute() / 10, now.Minute() % 10, now.Second() / 10, now.Second() % 10}
					cols := [6][3]byte{{r, g, b}, {r, g, b}, {34, 197, 94}, {34, 197, 94}, {236, 72, 153}, {236, 72, 153}}
					cellW := maxInt(1, w/6)
					cellH := maxInt(1, h/4)
					ox := (w - cellW*6) / 2
					oy := (h - cellH*4) / 2
					for c := 0; c < 6; c++ {
						for bit := 0; bit < 4; bit++ {
							on := (digits[c]>>bit)&1 == 1
							x0 := ox + c*cellW
							y0 := oy + (3-bit)*cellH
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

				default: // "big" full-screen auto-scaled HH / MM
					top := fmt.Sprintf("%02d", now.Hour())
					bot := fmt.Sprintf("%02d", now.Minute())
					if h >= 12 {
						topH := h / 2
						drawAutoText(buf, w, h, top, 0, topH, tick, r, g, b)
						drawAutoText(buf, w, h, bot, topH, h-topH, tick, 248, 250, 252)
					} else {
						line := top + ":" + bot
						drawAutoText(buf, w, h, line, 0, h, tick, r, g, b)
					}
				}
				e.send(buf, w, h, "clock:"+style, cfg)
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
