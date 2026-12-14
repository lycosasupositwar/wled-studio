package engine

import (
	"encoding/base64"
	"math"
	"math/rand"
	"strconv"
	"strings"
	"sync"
	"time"

	"wledsync/internal/config"
	"wledsync/internal/protocol"
	"wledsync/internal/wled"
)

// Status describes the autonomous server-side effect generator state.
type Status struct {
	Running bool           `json:"running"`
	Effect  string         `json:"effect"`
	Params  map[string]any `json:"params"`
}

// Engine runs autonomous server-side effects, animations, and WLED AudioSync visualizers
// for either the virtual wall ("all") or an individual target device ID.
type Engine struct {
	mu         sync.Mutex
	store      *config.Store
	dispatcher *protocol.Dispatcher
	audioSync  *wled.AudioSyncReceiver
	targetID   string

	running    bool
	effect     string
	params     map[string]any
	stopCh     chan struct{}
	heat       []float64
	drops      []float64
	dropSpeeds []float64
}

// New creates a new headless effects engine targeting all enabled devices (virtual wall).
func New(store *config.Store, dispatcher *protocol.Dispatcher, audioSync *wled.AudioSyncReceiver) *Engine {
	return NewForTarget(store, dispatcher, audioSync, "")
}

// NewForTarget creates an independent engine bound to a specific device ID (or "" for all).
func NewForTarget(store *config.Store, dispatcher *protocol.Dispatcher, audioSync *wled.AudioSyncReceiver, targetID string) *Engine {
	return &Engine{
		store:      store,
		dispatcher: dispatcher,
		audioSync:  audioSync,
		targetID:   targetID,
		params:     map[string]any{},
	}
}

func (e *Engine) targetDimensions(cfg config.AppConfig) (int, int) {
	if e.targetID != "" && e.targetID != "all" {
		for _, d := range cfg.Devices {
			if d.ID == e.targetID && d.Width > 0 && d.Height > 0 {
				return d.Width, d.Height
			}
		}
	}
	return cfg.Matrix.Width, cfg.Matrix.Height
}

func (e *Engine) send(buf []byte, w, h int, source string, cfg config.AppConfig) {
	e.dispatcher.SendFrameTo(buf, w, h, source, cfg, e.targetID)
}

// Start launches the requested server-side effect or audio visualizer loop.
func (e *Engine) Start(effect string, params map[string]any) {
	e.Stop()

	e.mu.Lock()
	e.running = true
	e.effect = effect
	if params == nil {
		params = map[string]any{}
	}
	e.params = params
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.heat = nil
	e.drops = nil
	e.dropSpeeds = nil
	e.mu.Unlock()

	go e.loop(stopCh)
}

// Stop halts any running server-side effect or animation.
func (e *Engine) Stop() {
	e.mu.Lock()
	if e.running && e.stopCh != nil {
		close(e.stopCh)
		e.stopCh = nil
	}
	e.running = false
	e.mu.Unlock()
}

// StartAnimation plays a saved Pixel Art animation autonomously on the server.
func (e *Engine) StartAnimation(anim config.Animation) {
	e.Stop()
	if len(anim.Frames) == 0 || anim.Width <= 0 || anim.Height <= 0 {
		return
	}
	decoded := make([][]byte, 0, len(anim.Frames))
	expected := anim.Width * anim.Height * 3
	for _, f := range anim.Frames {
		raw, err := base64.StdEncoding.DecodeString(f)
		if err == nil && len(raw) >= expected {
			decoded = append(decoded, raw[:expected])
		}
	}
	if len(decoded) == 0 {
		return
	}

	e.mu.Lock()
	e.running = true
	e.effect = "anim:" + anim.Name
	e.params = map[string]any{"animationId": anim.ID, "fps": anim.FPS}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	fps := anim.FPS
	if fps <= 0 || fps > 60 {
		fps = 10
	}
	interval := time.Second / time.Duration(fps)

	go func() {
		idx := 0
		for {
			select {
			case <-stopCh:
				return
			default:
			}
			cfg := e.store.Get()
			tw, th := e.targetDimensions(cfg)
			frame := scaleRGBNearest(decoded[idx], anim.Width, anim.Height, tw, th)
			e.send(frame, tw, th, "anim:"+anim.Name, cfg)
			idx = (idx + 1) % len(decoded)

			select {
			case <-stopCh:
				return
			case <-time.After(interval):
			}
		}
	}()
}

// Status returns the current state of the headless engine.
func (e *Engine) Status() Status {
	e.mu.Lock()
	defer e.mu.Unlock()
	cp := make(map[string]any, len(e.params))
	for k, v := range e.params {
		cp[k] = v
	}
	return Status{
		Running: e.running,
		Effect:  e.effect,
		Params:  cp,
	}
}

func (e *Engine) loop(stopCh chan struct{}) {
	start := time.Now()
	var buf []byte
	rng := rand.New(rand.NewSource(time.Now().UnixNano()))

	for {
		cfg := e.store.Get()
		fps := cfg.Matrix.TargetFPS
		if fps <= 0 {
			fps = 30
		}
		interval := time.Second / time.Duration(fps)

		select {
		case <-stopCh:
			return
		default:
		}

		w, h := e.targetDimensions(cfg)
		if w <= 0 || h <= 0 {
			time.Sleep(100 * time.Millisecond)
			continue
		}
		needed := w * h * 3
		if len(buf) != needed {
			buf = make([]byte, needed)
		}

		e.mu.Lock()
		effect := e.effect
		params := e.params
		e.mu.Unlock()

		t := time.Since(start).Seconds()
		e.render(buf, w, h, effect, params, t, rng)
		e.send(buf, w, h, "server:"+effect, cfg)

		select {
		case <-stopCh:
			return
		case <-time.After(interval):
		}
	}
}

func (e *Engine) render(buf []byte, w, h int, effect string, params map[string]any, t float64, rng *rand.Rand) {
	speed := paramFloat(params, "speed", 1.0)
	scale := paramFloat(params, "scale", 1.0)
	ts := t * speed

	if strings.HasPrefix(effect, "audio:") {
		e.renderAudioSync(buf, w, h, strings.TrimPrefix(effect, "audio:"), params)
		return
	}

	switch effect {
	case "solid":
		r, g, b := parseHexColor(paramString(params, "color1", paramString(params, "color", "#7c3aed")))
		for i := 0; i < len(buf); i += 3 {
			buf[i], buf[i+1], buf[i+2] = r, g, b
		}

	case "gradient":
		r1, g1, b1 := parseHexColor(paramString(params, "color1", "#7c3aed"))
		r2, g2, b2 := parseHexColor(paramString(params, "color2", "#06b6d4"))
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				u := (float64(x)/float64(maxInt(w-1, 1)) + float64(y)/float64(maxInt(h-1, 1))) * 0.5 * scale
				mix := 0.5 + 0.5*math.Sin((u*math.Pi*2)-ts*1.6)
				off := (y*w + x) * 3
				buf[off] = byte(float64(r1)*(1-mix) + float64(r2)*mix)
				buf[off+1] = byte(float64(g1)*(1-mix) + float64(g2)*mix)
				buf[off+2] = byte(float64(b1)*(1-mix) + float64(b2)*mix)
			}
		}

	case "rainbow":
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				hue := math.Mod((float64(x)/float64(w)+float64(y)/float64(h)*0.5)*scale-ts*0.35, 1.0)
				if hue < 0 {
					hue += 1
				}
				r, g, b := hsvToRGB(hue, 1.0, 1.0)
				off := (y*w + x) * 3
				buf[off], buf[off+1], buf[off+2] = r, g, b
			}
		}

	case "fire":
		// DOOM-style 2D Fire with dancing tongues, horizontal wind jitter, and black top
		if len(e.heat) != w*h {
			e.heat = make([]float64, w*h)
		}
		if h == 1 {
			// 1D LED strip: smooth flickering warm fire embers along the full strip
			for x := 0; x < w; x++ {
				flick := 0.45 + 0.35*math.Sin(float64(x)*0.45+ts*5.5) + 0.25*math.Cos(float64(x)*1.15-ts*8.2)
				val := math.Max(0, math.Min(255, flick*245+rng.Float64()*22))
				r, g, b := firePalette(byte(val))
				buf[x*3], buf[x*3+1], buf[x*3+2] = r, g, b
			}
			return
		}
		// Seed bottom 2 rows with dynamic ember pockets so distinct flame tongues form
		for x := 0; x < w; x++ {
			wave := 0.5 + 0.5*math.Sin(float64(x)*0.7+ts*4.0)*math.Cos(float64(x)*0.35-ts*2.7)
			baseHeat := 165.0 + wave*75.0 + rng.Float64()*35.0
			if rng.Float64() < 0.18 {
				baseHeat = 255.0 // hot spark
			}
			if baseHeat > 255.0 {
				baseHeat = 255.0
			}
			e.heat[(h-1)*w+x] = baseHeat
		}
		// Cooling calibrated so flames die out around 75-85% height on any matrix size
		maxCool := 440.0 / float64(maxInt(h, 6))
		for y := 0; y < h-1; y++ {
			for x := 0; x < w; x++ {
				// Slight random horizontal drift for natural flickering tongues
				drift := rng.Intn(3) - 1
				sx := (x + drift + w) % w
				srcHeat := e.heat[(y+1)*w+sx]
				// Blend slightly with direct below to stay smooth
				below := e.heat[(y+1)*w+x]
				val := (srcHeat*0.65 + below*0.35) - rng.Float64()*maxCool
				if val < 0 {
					val = 0
				}
				e.heat[y*w+x] = val
			}
		}
		for i := 0; i < w*h; i++ {
			r, g, b := firePalette(byte(math.Min(255, e.heat[i])))
			buf[i*3], buf[i*3+1], buf[i*3+2] = r, g, b
		}

	case "matrix":
		if h == 1 {
			// 1D LED strip: green Matrix data comets shooting horizontally along the strip
			for i := range buf {
				buf[i] = 0
			}
			tail := math.Max(4.0, float64(w)*0.15)
			numComets := maxInt(1, w/18)
			for c := 0; c < numComets; c++ {
				head := math.Mod(ts*math.Max(8, float64(w)*0.32)+float64(c)*float64(w)/float64(numComets), float64(w)+tail)
				for x := 0; x < w; x++ {
					dist := head - float64(x)
					if dist >= 0 && dist < tail {
						off := x * 3
						if dist < 1.0 {
							buf[off], buf[off+1], buf[off+2] = 225, 255, 230
						} else {
							fade := math.Pow(1.0-dist/tail, 1.7)
							g := byte(math.Min(255, float64(buf[off+1])+235.0*fade))
							buf[off+1] = g
							buf[off+2] = byte(math.Min(255, float64(buf[off+2])+30.0*fade))
						}
					}
				}
			}
			return
		}
		// Classic Matrix Digital Rain: spaced columns with bright white-green head and long emerald tail
		if len(e.drops) != w {
			e.drops = make([]float64, w)
			e.dropSpeeds = make([]float64, w)
			for i := range e.drops {
				e.drops[i] = -rng.Float64() * float64(h*2)
				e.dropSpeeds[i] = 0.22 + rng.Float64()*0.38
			}
		}
		// Clear frame and draw crisp analytical tails so trails look identical at any FPS
		for i := range buf {
			buf[i] = 0
		}
		tailLen := math.Max(4.0, float64(h)*0.45)
		for x := 0; x < w; x++ {
			e.drops[x] += e.dropSpeeds[x] * speed
			if e.drops[x]-tailLen > float64(h) {
				e.drops[x] = -rng.Float64() * float64(h)
				e.dropSpeeds[x] = 0.22 + rng.Float64()*0.38
			}
			headY := int(math.Floor(e.drops[x]))
			for tIdx := 0; tIdx <= int(tailLen); tIdx++ {
				y := headY - tIdx
				if y < 0 || y >= h {
					continue
				}
				off := (y*w + x) * 3
				if tIdx == 0 {
					buf[off], buf[off+1], buf[off+2] = 225, 255, 230
				} else {
					fade := math.Pow(1.0-float64(tIdx)/tailLen, 1.7)
					buf[off] = 0
					buf[off+1] = byte(240.0 * fade)
					buf[off+2] = byte(65.0 * fade)
				}
			}
		}

	case "strobe":
		// Punchy strobe flash (short 20% bright flash, 80% dark)
		phase := math.Mod(ts*6.0, 1.0)
		if phase < 0 {
			phase += 1.0
		}
		on := phase < 0.22
		r, g, b := parseHexColor(paramString(params, "color1", paramString(params, "color", "#ffffff")))
		if !on {
			r, g, b = 0, 0, 0
		}
		for i := 0; i < len(buf); i += 3 {
			buf[i], buf[i+1], buf[i+2] = r, g, b
		}

	case "testgrid":
		// Calibration grid: white border, R/G/B/Y corners, center cyan crosshair
		cx, cy := w/2, h/2
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				off := (y*w + x) * 3
				var r, g, b byte
				if x == 0 || y == 0 || x == w-1 || y == h-1 {
					r, g, b = 120, 120, 120
				} else if x == cx || y == cy {
					r, g, b = 0, 140, 180
				}
				if x < 2 && y < 2 {
					r, g, b = 255, 0, 0
				} else if x >= w-2 && y < 2 {
					r, g, b = 0, 255, 0
				} else if x < 2 && y >= h-2 {
					r, g, b = 0, 90, 255
				} else if x >= w-2 && y >= h-2 {
					r, g, b = 255, 220, 0
				}
				buf[off], buf[off+1], buf[off+2] = r, g, b
			}
		}

	case "starfield":
		// 3D Hyperspace Starfield flying from center outward
		for i := range buf {
			buf[i] = byte(float64(buf[i]) * 0.65)
		}
		cx, cy := float64(w-1)/2.0, float64(h-1)/2.0
		maxR := math.Hypot(cx, cy) + 1.0
		const starCount = 24
		for i := 0; i < starCount; i++ {
			angle := float64(i) * 2.3999632 // golden angle distribution
			z := math.Mod(ts*0.75+float64(i)/float64(starCount), 1.0)
			if z < 0 {
				z += 1.0
			}
			dist := z * z * maxR
			sx := int(math.Round(cx + math.Cos(angle)*dist))
			sy := int(math.Round(cy + math.Sin(angle)*dist))
			if sx >= 0 && sx < w && sy >= 0 && sy < h {
				br := byte(math.Min(255, 60+z*195))
				off := (sy*w + sx) * 3
				buf[off], buf[off+1], buf[off+2] = br, br, byte(math.Min(255, float64(br)+35))
			}
		}

	case "lavalamp":
		// Smooth Metaballs Lava Lamp using color1 & color2
		r1, g1, b1 := parseHexColor(paramString(params, "color1", "#ec4899"))
		r2, g2, b2 := parseHexColor(paramString(params, "color2", "#7c3aed"))
		blobs := [4][2]float64{
			{float64(w) * (0.5 + 0.35*math.Sin(ts*0.9)), float64(h) * (0.5 + 0.38*math.Cos(ts*0.7))},
			{float64(w) * (0.5 + 0.35*math.Cos(ts*1.1+1.5)), float64(h) * (0.5 + 0.38*math.Sin(ts*0.8+0.7))},
			{float64(w) * (0.5 + 0.32*math.Sin(ts*0.6+3.1)), float64(h) * (0.5 + 0.35*math.Cos(ts*1.2+2.0))},
			{float64(w) * (0.5 + 0.30*math.Cos(ts*0.8+4.2)), float64(h) * (0.5 + 0.32*math.Sin(ts*0.6+1.1))},
		}
		rad := math.Max(2.5, float64(minInt(w, h))*0.24*scale)
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				sum := 0.0
				for _, bl := range blobs {
					dx := float64(x) - bl[0]
					dy := float64(y) - bl[1]
					sum += (rad * rad) / (dx*dx + dy*dy + 1.0)
				}
				off := (y*w + x) * 3
				if sum > 1.35 {
					mix := math.Min(1.0, (sum-1.35)*0.9)
					buf[off] = byte(float64(r2)*(1-mix) + float64(r1)*mix)
					buf[off+1] = byte(float64(g2)*(1-mix) + float64(g1)*mix)
					buf[off+2] = byte(float64(b2)*(1-mix) + float64(b1)*mix)
				} else if sum > 0.75 {
					glow := (sum - 0.75) / 0.60
					buf[off] = byte(float64(r2) * glow * 0.45)
					buf[off+1] = byte(float64(g2) * glow * 0.45)
					buf[off+2] = byte(float64(b2) * glow * 0.45)
				} else {
					buf[off], buf[off+1], buf[off+2] = 6, 4, 16
				}
			}
		}

	case "ocean":
		// Rolling turquoise & deep-blue ocean waves with sparkling seafoam
		for y := 0; y < h; y++ {
			ny := float64(y) / float64(maxInt(h-1, 1))
			for x := 0; x < w; x++ {
				nx := float64(x) / float64(maxInt(w-1, 1)) * 4.5 * scale
				w1 := math.Sin(nx + ts*1.5 + ny*3.0)
				w2 := math.Cos(nx*1.4 - ts*1.1 + ny*2.2)
				v := 0.5 + 0.25*(w1+w2)
				off := (y*w + x) * 3
				if v > 0.86 {
					buf[off], buf[off+1], buf[off+2] = 200, 245, 255 // seafoam sparkle
				} else {
					buf[off] = byte(6 + v*20)
					buf[off+1] = byte(45 + v*165)
					buf[off+2] = byte(95 + v*155)
				}
			}
		}

	case "confetti":
		// Festive twinkling colorful sparkles fading smoothly
		for i := range buf {
			buf[i] = byte(float64(buf[i]) * 0.88)
		}
		sparks := maxInt(1, (w*h)/120)
		for s := 0; s < sparks; s++ {
			px := rng.Intn(w)
			py := rng.Intn(h)
			r, g, b := hsvToRGB(rng.Float64(), 0.95, 1.0)
			off := (py*w + px) * 3
			buf[off], buf[off+1], buf[off+2] = r, g, b
		}

	default: // "plasma"
		for y := 0; y < h; y++ {
			ny := float64(y) / float64(h) * 4.0 * scale
			for x := 0; x < w; x++ {
				nx := float64(x) / float64(w) * 4.0 * scale
				v := math.Sin(nx+ts) +
					math.Sin(ny+ts*0.7) +
					math.Sin((nx+ny+ts)*0.6) +
					math.Sin(math.Hypot(nx-2.0*scale, ny-2.0*scale)+ts*1.3)
				hue := math.Mod((v+4.0)/8.0+ts*0.05, 1.0)
				if hue < 0 {
					hue += 1
				}
				r, g, b := hsvToRGB(hue, 0.95, 1.0)
				off := (y*w + x) * 3
				buf[off], buf[off+1], buf[off+2] = r, g, b
			}
		}
	}
}

func (e *Engine) renderAudioSync(buf []byte, w, h int, mode string, params map[string]any) {
	// Soft persistence fade
	for i := range buf {
		buf[i] = byte(float64(buf[i]) * 0.55)
	}
	if e.audioSync == nil {
		return
	}
	data := e.audioSync.Latest()
	if !data.Active {
		return
	}
	gain := paramFloat(params, "gain", 1.5)

	switch mode {
	case "radial":
		var sum float64
		for i := 0; i < 8; i++ {
			sum += float64(data.FFT[i])
		}
		energy := math.Min(1.0, (sum/(8.0*255.0))*gain)
		cx, cy := float64(w-1)/2.0, float64(h-1)/2.0
		maxR := math.Hypot(cx, cy)
		rad := maxR * energy
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				d := math.Hypot(float64(x)-cx, float64(y)-cy)
				if d <= rad && rad > 0.2 {
					norm := d / rad
					hue := math.Mod(0.85-norm*0.35, 1.0)
					r, g, b := hsvToRGB(hue, 0.95, 1.0-norm*0.4)
					off := (y*w + x) * 3
					buf[off], buf[off+1], buf[off+2] = r, g, b
				}
			}
		}

	case "3band":
		var bass, mid, high float64
		for i := 0; i < 4; i++ {
			bass += float64(data.FFT[i])
		}
		for i := 4; i < 10; i++ {
			mid += float64(data.FFT[i])
		}
		for i := 10; i < 16; i++ {
			high += float64(data.FFT[i])
		}
		vals := [3]float64{
			math.Min(1.0, (bass/(4.0*255.0))*gain),
			math.Min(1.0, (mid/(6.0*255.0))*gain),
			math.Min(1.0, (high/(6.0*255.0))*gain),
		}
		cols := [3][3]byte{{239, 68, 68}, {34, 197, 94}, {59, 130, 246}}
		colW := maxInt(1, w/3)
		for b := 0; b < 3; b++ {
			barH := int(math.Round(vals[b] * float64(h)))
			x0 := b * colW
			x1 := minInt(w, x0+colW)
			if b == 2 {
				x1 = w
			}
			for y := h - barH; y < h; y++ {
				if y < 0 {
					continue
				}
				for x := x0; x < x1; x++ {
					off := (y*w + x) * 3
					buf[off], buf[off+1], buf[off+2] = cols[b][0], cols[b][1], cols[b][2]
				}
			}
		}

	case "kick":
		var bass float64
		for i := 0; i < 3; i++ {
			bass += float64(data.FFT[i])
		}
		lvl := math.Min(1.0, (bass/(3.0*255.0))*gain)
		if lvl > 0.52 {
			intensity := (lvl - 0.4) / 0.6
			if intensity > 1 {
				intensity = 1
			}
			r, g, b := hsvToRGB(math.Mod(lvl*0.9, 1.0), 0.85, intensity)
			for i := 0; i < len(buf); i += 3 {
				buf[i], buf[i+1], buf[i+2] = r, g, b
			}
		}

	case "vu":
		var bass, mid, high float64
		for i := 0; i < 4; i++ {
			bass += float64(data.FFT[i])
		}
		for i := 4; i < 10; i++ {
			mid += float64(data.FFT[i])
		}
		for i := 10; i < 16; i++ {
			high += float64(data.FFT[i])
		}
		vals := [3]float64{
			math.Min(1.0, (bass/(4.0*255.0))*gain),
			math.Min(1.0, (mid/(6.0*255.0))*gain),
			math.Min(1.0, (high/(6.0*255.0))*gain),
		}
		cols := [3][3]byte{{239, 68, 68}, {139, 92, 246}, {6, 182, 212}}
		bandH := maxInt(1, h/3)
		for b := 0; b < 3; b++ {
			fillW := int(math.Round(vals[b] * float64(w)))
			y0 := b * bandH
			y1 := minInt(h, y0+bandH)
			for y := y0; y < y1; y++ {
				for x := 0; x < fillW && x < w; x++ {
					off := (y*w + x) * 3
					buf[off], buf[off+1], buf[off+2] = cols[b][0], cols[b][1], cols[b][2]
				}
			}
		}

	default: // "bars" or "mirror"
		for x := 0; x < w; x++ {
			bin := (x * 16) / w
			if bin > 15 {
				bin = 15
			}
			amp := math.Min(1.0, (float64(data.FFT[bin])/255.0)*gain)
			barH := int(math.Round(amp * float64(h)))
			hue := math.Mod(float64(x)/float64(w)*0.75+0.5, 1.0)
			r, g, b := hsvToRGB(hue, 0.95, 1.0)

			if mode == "mirror" {
				half := barH / 2
				midY := h / 2
				for y := maxInt(0, midY-half); y < minInt(h, midY+half+1); y++ {
					off := (y*w + x) * 3
					buf[off], buf[off+1], buf[off+2] = r, g, b
				}
			} else {
				for y := h - barH; y < h; y++ {
					if y < 0 {
						continue
					}
					off := (y*w + x) * 3
					buf[off], buf[off+1], buf[off+2] = r, g, b
				}
			}
		}
	}
}

func paramFloat(m map[string]any, key string, def float64) float64 {
	if v, ok := m[key]; ok {
		switch n := v.(type) {
		case float64:
			return n
		case int:
			return float64(n)
		}
	}
	return def
}

func paramString(m map[string]any, key, def string) string {
	if v, ok := m[key]; ok {
		if s, ok := v.(string); ok && s != "" {
			return s
		}
	}
	return def
}

func parseHexColor(hex string) (byte, byte, byte) {
	hex = strings.TrimPrefix(strings.TrimSpace(hex), "#")
	if len(hex) != 6 {
		return 124, 58, 237
	}
	r, _ := strconv.ParseUint(hex[0:2], 16, 8)
	g, _ := strconv.ParseUint(hex[2:4], 16, 8)
	b, _ := strconv.ParseUint(hex[4:6], 16, 8)
	return byte(r), byte(g), byte(b)
}

func hsvToRGB(h, s, v float64) (byte, byte, byte) {
	i := math.Floor(h * 6)
	f := h*6 - i
	p := v * (1 - s)
	q := v * (1 - f*s)
	t := v * (1 - (1-f)*s)
	var r, g, b float64
	switch int(i) % 6 {
	case 0:
		r, g, b = v, t, p
	case 1:
		r, g, b = q, v, p
	case 2:
		r, g, b = p, v, t
	case 3:
		r, g, b = p, q, v
	case 4:
		r, g, b = t, p, v
	case 5:
		r, g, b = v, p, q
	}
	return byte(r * 255), byte(g * 255), byte(b * 255)
}

func firePalette(t byte) (byte, byte, byte) {
	// Realistic BlackBody flame palette: Black -> Deep Red -> Bright Orange -> Golden Yellow -> White Core
	v := float64(t)
	if v < 25 {
		return 0, 0, 0
	}
	if v < 110 {
		// Deep ember red -> bright fire red
		u := (v - 25) / 85.0
		return byte(255.0 * u), byte(12.0 * u * u), 0
	}
	if v < 195 {
		// Red -> vibrant orange -> golden yellow
		u := (v - 110) / 85.0
		return 255, byte(12.0 + 188.0*u), 0
	}
	// Golden yellow -> incandescent white core
	u := (v - 195) / 60.0
	return 255, byte(200.0 + 55.0*u), byte(220.0 * u * u)
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func newRand() *rand.Rand {
	return rand.New(rand.NewSource(time.Now().UnixNano()))
}
