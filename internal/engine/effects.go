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
)

// Status describes the autonomous server-side effect generator state.
type Status struct {
	Running bool           `json:"running"`
	Effect  string         `json:"effect"`
	Params  map[string]any `json:"params"`
}

// Engine runs autonomous server-side effects even when no browser is connected.
type Engine struct {
	mu         sync.Mutex
	store      *config.Store
	dispatcher *protocol.Dispatcher

	running bool
	effect  string
	params  map[string]any
	stopCh  chan struct{}
	heat    []byte
	drops   []float64
}

// New creates a new headless effects engine.
func New(store *config.Store, dispatcher *protocol.Dispatcher) *Engine {
	return &Engine{
		store:      store,
		dispatcher: dispatcher,
		params:     map[string]any{},
	}
}

// Start launches the requested server-side effect loop.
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
			e.dispatcher.SendFrame(decoded[idx], anim.Width, anim.Height, "anim:"+anim.Name, cfg)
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

		w, h := cfg.Matrix.Width, cfg.Matrix.Height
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
		e.dispatcher.SendFrame(buf, w, h, "server:"+effect, cfg)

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

	switch effect {
	case "solid":
		r, g, b := parseHexColor(paramString(params, "color", "#7c3aed"))
		for i := 0; i < len(buf); i += 3 {
			buf[i], buf[i+1], buf[i+2] = r, g, b
		}

	case "gradient":
		r1, g1, b1 := parseHexColor(paramString(params, "color1", "#7c3aed"))
		r2, g2, b2 := parseHexColor(paramString(params, "color2", "#06b6d4"))
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				u := (float64(x)/float64(maxInt(w-1, 1)) + float64(y)/float64(maxInt(h-1, 1))) * 0.5
				u = 0.5 + 0.5*math.Sin((u*math.Pi*2)+ts)
				off := (y*w + x) * 3
				buf[off] = byte(float64(r1)*(1-u) + float64(r2)*u)
				buf[off+1] = byte(float64(g1)*(1-u) + float64(g2)*u)
				buf[off+2] = byte(float64(b1)*(1-u) + float64(b2)*u)
			}
		}

	case "rainbow":
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				hue := math.Mod((float64(x)/float64(w)+float64(y)/float64(h)*0.5)*scale+ts*0.25, 1.0)
				if hue < 0 {
					hue += 1
				}
				r, g, b := hsvToRGB(hue, 1.0, 1.0)
				off := (y*w + x) * 3
				buf[off], buf[off+1], buf[off+2] = r, g, b
			}
		}

	case "fire":
		if len(e.heat) != w*h {
			e.heat = make([]byte, w*h)
		}
		// Seed bottom row
		for x := 0; x < w; x++ {
			e.heat[(h-1)*w+x] = byte(180 + rng.Intn(76))
		}
		// Propagate heat upward
		for y := 0; y < h-1; y++ {
			for x := 0; x < w; x++ {
				xl := (x - 1 + w) % w
				xr := (x + 1) % w
				y1 := y + 1
				y2 := y + 2
				if y2 >= h {
					y2 = h - 1
				}
				sum := int(e.heat[y1*w+xl]) + int(e.heat[y1*w+x]) + int(e.heat[y1*w+xr]) + int(e.heat[y2*w+x])
				cool := rng.Intn(18)
				val := sum/4 - cool
				if val < 0 {
					val = 0
				}
				e.heat[y*w+x] = byte(val)
			}
		}
		for i := 0; i < w*h; i++ {
			v := e.heat[i]
			r, g, b := heatColor(v)
			buf[i*3], buf[i*3+1], buf[i*3+2] = r, g, b
		}

	case "matrix":
		if len(e.drops) != w {
			e.drops = make([]float64, w)
			for i := range e.drops {
				e.drops[i] = rng.Float64() * float64(h)
			}
		}
		cr, cg, cb := parseHexColor(paramString(params, "color", "#00ff66"))
		// Fade existing frame
		for i := range buf {
			buf[i] = byte(float64(buf[i]) * 0.78)
		}
		for x := 0; x < w; x++ {
			e.drops[x] += 0.45 * speed
			if e.drops[x] >= float64(h)+4 {
				e.drops[x] = -rng.Float64() * 6
			}
			y := int(e.drops[x])
			if y >= 0 && y < h {
				off := (y*w + x) * 3
				buf[off], buf[off+1], buf[off+2] = 220, 255, 220
			}
			if y-1 >= 0 && y-1 < h {
				off := ((y-1)*w + x) * 3
				buf[off], buf[off+1], buf[off+2] = cr, cg, cb
			}
		}

	case "strobe":
		on := int(ts*8)%2 == 0
		r, g, b := parseHexColor(paramString(params, "color", "#ffffff"))
		if !on {
			r, g, b = 0, 0, 0
		}
		for i := 0; i < len(buf); i += 3 {
			buf[i], buf[i+1], buf[i+2] = r, g, b
		}

	case "testgrid":
		// Calibration grid: border white, top-left Red, top-right Green, bottom-left Blue, bottom-right Yellow
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				off := (y*w + x) * 3
				var r, g, b byte
				if x == 0 || y == 0 || x == w-1 || y == h-1 {
					r, g, b = 80, 80, 80
				}
				if x < 2 && y < 2 {
					r, g, b = 255, 0, 0
				} else if x >= w-2 && y < 2 {
					r, g, b = 0, 255, 0
				} else if x < 2 && y >= h-2 {
					r, g, b = 0, 80, 255
				} else if x >= w-2 && y >= h-2 {
					r, g, b = 255, 220, 0
				} else if (x+y)%4 == 0 && x > 1 && y > 1 && x < w-2 && y < h-2 {
					r, g, b = 20, 20, 35
				}
				buf[off], buf[off+1], buf[off+2] = r, g, b
			}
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

func heatColor(t byte) (byte, byte, byte) {
	if t < 85 {
		return t * 3, 0, 0
	}
	if t < 170 {
		return 255, (t - 85) * 3, 0
	}
	return 255, 255, (t - 170) * 3
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}
