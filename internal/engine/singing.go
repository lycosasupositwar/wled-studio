package engine

import (
	"math"
	"strconv"
	"strings"
	"time"

	"wledsync/internal/config"
)

// parseLEDRanges parses 1-based LED index specs like "1-48, 52, 60-72" into 0-based indices.
func parseLEDRanges(spec string, maxLED int) []int {
	var out []int
	seen := map[int]bool{}
	for _, part := range strings.Split(spec, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		if dash := strings.IndexByte(part, '-'); dash >= 0 {
			a, err1 := strconv.Atoi(strings.TrimSpace(part[:dash]))
			b, err2 := strconv.Atoi(strings.TrimSpace(part[dash+1:]))
			if err1 != nil || err2 != nil {
				continue
			}
			if a > b {
				a, b = b, a
			}
			for v := a; v <= b; v++ {
				idx := v - 1
				if idx >= 0 && idx < maxLED && !seen[idx] {
					seen[idx] = true
					out = append(out, idx)
				}
			}
		} else if v, err := strconv.Atoi(part); err == nil {
			idx := v - 1
			if idx >= 0 && idx < maxLED && !seen[idx] {
				seen[idx] = true
				out = append(out, idx)
			}
		}
	}
	return out
}

// StartSingingProp drives a physical Coro Singing Prop (e.g. Coroplast Singing Tree / Bulb)
// directly by exact LED index zones (Outline, Eyes Open/Closed, Mouth Rest/O/Open) in 24/7 mode!
func (e *Engine) StartSingingProp(prop config.SingingPropConfig, text string, reactive bool, speed float64) {
	if strings.TrimSpace(text) == "" {
		text = "JOYEUX NOEL A TOUS ! LA LA LA !"
	}
	if speed <= 0 {
		speed = 1.0
	}
	if speed > 3.0 {
		speed = 3.0
	}

	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "singing:prop"
	e.params = map[string]any{"text": text, "reactive": reactive, "speed": speed}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	LogEvent("effect", "🎄 Prop Chantant Coro lancé (zones LED physiques)")

	go func() {
		or, og, ob := parseHexColor(prop.OutlineColor)
		if prop.OutlineColor == "" {
			or, og, ob = 34, 197, 94
		}
		er, eg, eb := parseHexColor(prop.EyesColor)
		if prop.EyesColor == "" {
			er, eg, eb = 255, 255, 255
		}
		mr, mg, mb := parseHexColor(prop.MouthColor)
		if prop.MouthColor == "" {
			mr, mg, mb = 255, 45, 95
		}

		runes := []rune(text)
		start := time.Now()

		for {
			select {
			case <-stopCh:
				return
			default:
			}
			cfg := e.store.Get()
			// Find target device(s)
			var devs []config.Device
			for _, d := range cfg.Devices {
				if !d.Enabled || d.Host == "" {
					continue
				}
				if e.targetID == "" || e.targetID == "all" || d.ID == e.targetID {
					devs = append(devs, d)
				}
			}

			elapsed := time.Since(start).Seconds()
			blink := math.Mod(elapsed, 3.6) > 3.44

			mouth := 0
			if reactive && e.audioSync != nil {
				as := e.audioSync.Latest()
				if as.Active {
					lvl := float64(as.SampleSmth) / 60.0
					if lvl < 0.14 {
						mouth = 0
					} else if lvl < 0.45 {
						mouth = 2
					} else {
						mouth = 4
					}
				} else {
					idx := int(elapsed*5.0*speed) % len(runes)
					mouth = phonemeForRune(runes[idx])
				}
			} else {
				idx := int(elapsed*5.5*speed) % len(runes)
				mouth = phonemeForRune(runes[idx])
			}

			for _, d := range devs {
				n := d.Width * d.Height
				if n <= 0 {
					n = 150
				}
				raw := make([]byte, n*3)
				paint := func(indices []int, r, g, b byte) {
					for _, idx := range indices {
						o := idx * 3
						raw[o], raw[o+1], raw[o+2] = r, g, b
					}
				}
				// 1. Always-lit outline
				paint(parseLEDRanges(prop.Outline, n), or, og, ob)
				// 2. Blinking eyes (mutually exclusive: Open vs Closed!)
				if blink && strings.TrimSpace(prop.EyesClosed) != "" {
					paint(parseLEDRanges(prop.EyesClosed, n), er, eg, eb)
				} else {
					paint(parseLEDRanges(prop.EyesOpen, n), er, eg, eb)
				}
				// 3. Phoneme mouth (mutually exclusive!)
				switch mouth {
				case 0, 1:
					paint(parseLEDRanges(prop.MouthRest, n), mr, mg, mb)
				case 2:
					if strings.TrimSpace(prop.MouthO) != "" {
						paint(parseLEDRanges(prop.MouthO, n), mr, mg, mb)
					} else {
						paint(parseLEDRanges(prop.MouthRest, n), mr, mg, mb)
					}
				default: // 3 or 4: wide open!
					if strings.TrimSpace(prop.MouthOpen) != "" {
						paint(parseLEDRanges(prop.MouthOpen, n), mr, mg, mb)
					} else {
						paint(parseLEDRanges(prop.MouthRest, n), mr, mg, mb)
					}
				}
				_ = e.dispatcher.SendRawPhysical(raw, d)
			}

			select {
			case <-stopCh:
				return
			case <-time.After(45 * time.Millisecond):
			}
		}
	}()
}

type phonemeSeg struct {
	mouth  int
	weight float64
}

func isVowelRune(r rune) bool {
	switch r {
	case 'a', 'à', 'â', 'e', 'é', 'è', 'ê', 'i', 'î', 'ï', 'o', 'ô', 'u', 'û', 'ù', 'y':
		return true
	}
	return false
}

// buildSyllableTimeline converts lyrics into smooth Papagayo/xLights-style weighted phoneme segments:
// vowel clusters sustain naturally (~75% of singing time), consonants articulate briefly, and silent
// characters / apostrophes never cause jittery mouth flickering!
func buildSyllableTimeline(text string) []phonemeSeg {
	runes := []rune(strings.ToLower(strings.TrimSpace(text)))
	if len(runes) == 0 {
		return nil
	}
	segs := make([]phonemeSeg, 0, len(runes))
	for i := 0; i < len(runes); {
		r := runes[i]
		// Apostrophes, quotes, silent H -> ignore cleanly
		if r == '\'' || r == '’' || r == '"' || r == 'h' {
			i++
			continue
		}
		// Punctuation -> natural breath pause
		if r == ',' || r == ';' || r == ':' || r == '.' || r == '!' || r == '?' || r == '-' {
			segs = append(segs, phonemeSeg{mouth: 0, weight: 1.5})
			i++
			continue
		}
		// Word space -> short closed lip pause
		if r == ' ' || r == '\t' || r == '\n' {
			segs = append(segs, phonemeSeg{mouth: 0, weight: 0.75})
			for i < len(runes) && (runes[i] == ' ' || runes[i] == '\t') {
				i++
			}
			continue
		}
		// Bilabial consonants (M, B, P) -> crisp closed lip snap
		if r == 'm' || r == 'b' || r == 'p' {
			segs = append(segs, phonemeSeg{mouth: 0, weight: 0.45})
			i++
			continue
		}
		// Vowel cluster -> ONE sustained syllable nucleus!
		if isVowelRune(r) {
			j := i
			hasO, hasA, hasE := false, false, false
			for j < len(runes) && isVowelRune(runes[j]) {
				switch runes[j] {
				case 'o', 'ô', 'u', 'û', 'ù':
					hasO = true
				case 'a', 'à', 'â':
					hasA = true
				default:
					hasE = true
				}
				j++
			}
			// Skip silent trailing 'e' at end of word if preceded by consonant (e.g. "love", "chante")
			if j-i == 1 && r == 'e' && i > 0 && !isVowelRune(runes[i-1]) && (j == len(runes) || runes[j] == ' ' || runes[j] == ',' || runes[j] == '.') {
				i = j
				continue
			}
			mouth := 1 // E / I smile
			w := 2.6
			if hasA && !hasO {
				mouth = 4 // Wide A
				w = 3.0
			} else if hasO {
				mouth = 2 // Round O / OU / AU
				w = 2.8
			} else if hasE {
				mouth = 1
				w = 2.6
			}
			segs = append(segs, phonemeSeg{mouth: mouth, weight: w})
			i = j
			continue
		}
		// Other consonant cluster (merge consecutive consonants into one brief articulation)
		j := i
		for j < len(runes) && !isVowelRune(runes[j]) && runes[j] != ' ' && runes[j] != 'm' && runes[j] != 'b' && runes[j] != 'p' && runes[j] != '\'' && runes[j] != '’' && runes[j] != ',' && runes[j] != '.' && runes[j] != '!' && runes[j] != '?' {
			j++
		}
		segs = append(segs, phonemeSeg{mouth: 3, weight: 0.55})
		i = j
	}
	return segs
}

// syllableMouthAt returns the natural mouth shape (0..4) for progress in [0..1].
func syllableMouthAt(text string, progress float64) int {
	if progress < 0 || progress >= 0.93 {
		return 0
	}
	segs := buildSyllableTimeline(text)
	if len(segs) == 0 {
		return 0
	}
	totalW := 0.0
	for _, s := range segs {
		totalW += s.weight
	}
	if totalW <= 0 {
		return 0
	}
	target := (progress / 0.93) * totalW
	acc := 0.0
	for _, s := range segs {
		acc += s.weight
		if target <= acc {
			return s.mouth
		}
	}
	return 0
}

// phonemeForRune maps any French/English letter to one of 5 classic Singing Face mouth shapes:
// 0 = closed (rest/M/B/P), 1 = wide smile (E/I), 2 = small round (O/U), 3 = medium open (A/consonant), 4 = wide open (loud/!)
func phonemeForRune(r rune) int {
	switch r {
	case ' ', '.', ',', ';', ':', '-', 'M', 'B', 'P', 'm', 'b', 'p':
		return 0
	case 'E', 'É', 'È', 'Ê', 'I', 'Y', 'e', 'é', 'è', 'ê', 'i', 'y':
		return 1
	case 'O', 'Ô', 'U', 'Û', 'Ù', 'W', 'o', 'ô', 'u', 'û', 'ù', 'w':
		return 2
	case 'A', 'À', 'Â', 'a', 'à', 'â':
		return 4
	case '!':
		return 4
	default:
		return 3
	}
}

// StartSingingFace runs a 24/7 talking/singing character (Christmas Tree, Singing Bulb, Snowman, Pumpkin)
// with automatic vowel lip-sync OR WLED AudioSync microphone reactivity on any matrix, 1D strip, or CustomMap!
func (e *Engine) StartSingingFace(character, text, colorHex string, reactive bool, speed float64) {
	if character == "" {
		character = "tree"
	}
	if strings.TrimSpace(text) == "" {
		text = "JOYEUX NOEL A TOUS ! LA LA LA !"
	}
	if speed <= 0 {
		speed = 1.0
	}
	if speed > 3.0 {
		speed = 3.0
	}

	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "singing:" + character
	e.params = map[string]any{"character": character, "text": text, "reactive": reactive, "speed": speed}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	LogEvent("effect", "🎤 Forme Chantante lancée : "+character)

	go func() {
		r, g, b := parseHexColor(colorHex)
		if colorHex == "" {
			switch character {
			case "bulb":
				r, g, b = 250, 204, 21
			case "snowman":
				r, g, b = 226, 232, 240
			case "pumpkin":
				r, g, b = 249, 115, 22
			default: // "tree"
				r, g, b = 34, 197, 94
			}
		}
		runes := []rune(text)
		start := time.Now()
		for {
			select {
			case <-stopCh:
				return
			default:
			}
			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			if w > 0 && h > 0 {
				elapsed := time.Since(start).Seconds()
				blink := math.Mod(elapsed, 3.6) > 3.44

				mouth := 0
				if reactive && e.audioSync != nil {
					as := e.audioSync.Latest()
					if as.Active {
						lvl := float64(as.SampleSmth) / 60.0
						if lvl < 0.12 {
							mouth = 0
						} else if lvl < 0.30 {
							mouth = 1
						} else if lvl < 0.55 {
							mouth = 2
						} else if lvl < 0.80 {
							mouth = 3
						} else {
							mouth = 4
						}
					} else {
						// Gentle idle singing fallback when no mic audio is playing yet
						idx := int(elapsed*5.0*speed) % len(runes)
						mouth = phonemeForRune(runes[idx])
					}
				} else {
					idx := int(elapsed*5.5*speed) % len(runes)
					mouth = phonemeForRune(runes[idx])
				}

				buf := make([]byte, w*h*3)
				drawSingingFace(buf, w, h, character, mouth, blink, r, g, b)
				e.send(buf, w, h, "singing", cfg)
			}
			select {
			case <-stopCh:
				return
			case <-time.After(45 * time.Millisecond):
			}
		}
	}()
}

// drawSingingFace renders a crisp, expressive talking/singing character scaled to ANY resolution (8x8..64x64)
// and also gracefully adapts to 1D LED strips (h == 1) as a pulsing luminous vocal mouth!
func drawSingingFace(buf []byte, w, h int, character string, mouth int, blink bool, cr, cg, cb byte) {
	if h == 1 {
		// 1D LED strip / single bulb string: symmetric vocal mouth opening from the center!
		cx := float64(w-1) / 2.0
		halfSpan := (float64(mouth) / 4.0) * (float64(w) * 0.44)
		for x := 0; x < w; x++ {
			d := math.Abs(float64(x) - cx)
			o := x * 3
			if d <= halfSpan && mouth > 0 {
				buf[o], buf[o+1], buf[o+2] = 255, 65, 95
			} else {
				buf[o], buf[o+1], buf[o+2] = cr/4, cg/4, cb/4
			}
		}
		return
	}

	cx := float64(w-1) / 2.0
	cy := float64(h-1) / 2.0

	// 1. Character silhouette / body outline
	for y := 0; y < h; y++ {
		ny := float64(y) / math.Max(1, float64(h-1))
		for x := 0; x < w; x++ {
			nx := (float64(x) - cx) / math.Max(1, float64(w)*0.5)
			switch character {
			case "tree":
				// Conical Christmas tree + golden star on top + brown trunk
				if ny < 0.14 && math.Abs(nx) < 0.16 {
					setPixSafe(buf, w, h, x, y, 250, 204, 21) // Star
				} else if ny >= 0.14 && ny <= 0.86 {
					halfW := 0.12 + (ny-0.14)*1.12
					if math.Abs(nx) <= halfW {
						// Subtle outline brighter than interior so eyes & mouth pop!
						edge := math.Abs(nx) > halfW-0.18 || ny > 0.80
						if edge {
							setPixSafe(buf, w, h, x, y, cr, cg, cb)
						} else {
							setPixSafe(buf, w, h, x, y, cr/5, cg/5, cb/5)
						}
					}
				} else if ny > 0.86 && math.Abs(nx) < 0.18 {
					setPixSafe(buf, w, h, x, y, 130, 75, 30) // Trunk
				}
			case "bulb":
				// Classic Singing Light Bulb (round glowing bulb + silver screw base at bottom)
				if ny <= 0.76 {
					dx := nx
					dy := (ny - 0.38) / 0.42
					dist := math.Hypot(dx, dy)
					if dist <= 0.92 {
						if dist >= 0.72 {
							setPixSafe(buf, w, h, x, y, cr, cg, cb)
						} else {
							setPixSafe(buf, w, h, x, y, cr/5, cg/5, cb/5)
						}
					}
				} else if math.Abs(nx) < 0.36 {
					shade := byte(145)
					if y%2 == 0 {
						shade = 95
					}
					setPixSafe(buf, w, h, x, y, shade, shade, shade+15)
				}
			case "snowman":
				// Top hat + round white head
				if ny < 0.18 && math.Abs(nx) < 0.42 {
					setPixSafe(buf, w, h, x, y, 50, 65, 110)
				} else if ny >= 0.18 && ny < 0.24 && math.Abs(nx) < 0.62 {
					setPixSafe(buf, w, h, x, y, 220, 45, 55) // Red hat band
				} else {
					dx := nx
					dy := (ny - 0.60) / 0.42
					dist := math.Hypot(dx, dy)
					if dist <= 0.92 {
						if dist >= 0.74 {
							setPixSafe(buf, w, h, x, y, cr, cg, cb)
						} else {
							setPixSafe(buf, w, h, x, y, cr/6, cg/6, cb/6)
						}
					}
				}
			default: // "pumpkin"
				if ny < 0.16 && math.Abs(nx) < 0.14 {
					setPixSafe(buf, w, h, x, y, 34, 197, 94) // Stem
				} else {
					dx := nx * 0.95
					dy := (ny - 0.56) / 0.44
					dist := math.Hypot(dx, dy)
					if dist <= 0.94 {
						if dist >= 0.75 {
							setPixSafe(buf, w, h, x, y, cr, cg, cb)
						} else {
							setPixSafe(buf, w, h, x, y, cr/5, cg/5, cb/5)
						}
					}
				}
			}
		}
	}

	// 2. Expressive Eyes (blink smoothly every ~3.5s)
	eyeY := int(math.Round(float64(h) * 0.40))
	eyeOffX := maxInt(2, int(math.Round(float64(w)*0.20)))
	eyeR := maxInt(1, minInt(w, h)/12)
	lx, rx := int(math.Round(cx))-eyeOffX, int(math.Round(cx))+eyeOffX
	var er, eg, eb byte = 255, 255, 255
	if character == "pumpkin" {
		er, eg, eb = 250, 225, 45
	} else if character == "snowman" {
		er, eg, eb = 56, 189, 248
	}
	for _, ex := range []int{lx, rx} {
		if blink {
			for dx := -eyeR; dx <= eyeR; dx++ {
				setPixSafe(buf, w, h, ex+dx, eyeY, er, eg, eb)
			}
		} else {
			for dy := -eyeR; dy <= eyeR; dy++ {
				for dx := -eyeR; dx <= eyeR; dx++ {
					if dx*dx+dy*dy <= eyeR*eyeR {
						setPixSafe(buf, w, h, ex+dx, eyeY+dy, er, eg, eb)
					}
				}
			}
		}
	}

	// Optional carrot nose for snowman
	if character == "snowman" && h >= 10 {
		ny := int(math.Round(cy))
		setPixSafe(buf, w, h, int(math.Round(cx)), ny, 249, 115, 22)
		setPixSafe(buf, w, h, int(math.Round(cx))+1, ny, 249, 115, 22)
	}

	// 3. 5-Shape Singing Mouth (Phoneme Lip-Sync!)
	mouthY := int(math.Round(float64(h) * 0.67))
	mw := maxInt(2, int(math.Round(float64(w)*0.26)))
	mh := maxInt(1, int(math.Round(float64(h)*0.14)))
	var mr, mg, mb byte = 255, 55, 95
	if character == "pumpkin" {
		mr, mg, mb = 255, 230, 50
	} else if character == "bulb" {
		mr, mg, mb = 255, 80, 120
	}

	switch mouth {
	case 0: // Closed horizontal line
		for dx := -mw + 1; dx <= mw-1; dx++ {
			setPixSafe(buf, w, h, int(math.Round(cx))+dx, mouthY, mr, mg, mb)
		}
	case 1: // Wide E/I smile
		for dx := -mw; dx <= mw; dx++ {
			dy := 0
			if math.Abs(float64(dx)) >= float64(mw)-0.5 {
				dy = -1
			}
			setPixSafe(buf, w, h, int(math.Round(cx))+dx, mouthY+dy, mr, mg, mb)
		}
	case 2: // Small round O/U
		rad := math.Max(1.2, float64(mh)*0.95)
		for dy := -int(rad) - 1; dy <= int(rad)+1; dy++ {
			for dx := -int(rad) - 1; dx <= int(rad)+1; dx++ {
				d := math.Hypot(float64(dx), float64(dy))
				if d <= rad+0.4 && d >= rad-0.95 {
					setPixSafe(buf, w, h, int(math.Round(cx))+dx, mouthY+dy, mr, mg, mb)
				}
			}
		}
	case 3: // Medium open oval (A / consonant)
		rxM := float64(mw) * 0.85
		ryM := math.Max(1.2, float64(mh)*0.95)
		for dy := -int(ryM) - 1; dy <= int(ryM)+1; dy++ {
			for dx := -int(rxM) - 1; dx <= int(rxM)+1; dx++ {
				eVal := (float64(dx*dx))/(rxM*rxM) + (float64(dy*dy))/(ryM*ryM)
				if eVal <= 1.15 && eVal >= 0.35 {
					setPixSafe(buf, w, h, int(math.Round(cx))+dx, mouthY+dy, mr, mg, mb)
				}
			}
		}
	default: // 4: Wide open singing mouth!
		rxM := float64(mw) * 1.05
		ryM := math.Max(1.8, float64(mh)*1.35)
		for dy := -int(ryM) - 1; dy <= int(ryM)+1; dy++ {
			for dx := -int(rxM) - 1; dx <= int(rxM)+1; dx++ {
				eVal := (float64(dx*dx))/(rxM*rxM) + (float64(dy*dy))/(ryM*ryM)
				if eVal <= 1.1 {
					if eVal >= 0.55 {
						setPixSafe(buf, w, h, int(math.Round(cx))+dx, mouthY+dy, mr, mg, mb)
					} else {
						// Bright tongue/inner glow
						setPixSafe(buf, w, h, int(math.Round(cx))+dx, mouthY+dy, mr/2, mg/2, mb/2)
					}
				}
			}
		}
	}
}
