package engine

import (
	"fmt"
	"math"
	"time"
)

// StartGradient1D runs a smooth 2-to-6 color 1D Gradient / Garland Twinkle / Breathe effect autonomously 24/7.
// Ideal for 1D LED strips, Christmas trees, house facades, and also looks silky on 2D matrices.
func (e *Engine) StartGradient1D(colors []string, motion string, speed float64) {
	if len(colors) < 2 {
		colors = []string{"#7c6cff", "#06b6d4", "#ec4899"}
	}
	if len(colors) > 6 {
		colors = colors[:6]
	}
	if motion == "" {
		motion = "flow"
	}
	if speed <= 0.1 || speed > 5.0 {
		speed = 1.0
	}

	palette := make([][3]byte, len(colors))
	for i, c := range colors {
		r, g, b := parseHexColor(c)
		palette[i] = [3]byte{r, g, b}
	}

	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "gradient1d:" + motion
	e.params = map[string]any{"colors": colors, "motion": motion, "speed": speed}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	LogEvent("effect", fmt.Sprintf("🌈 Dégradé 1D (%s, %d couleurs)", motion, len(palette)))

	samplePalette := func(u float64) (byte, byte, byte) {
		u = math.Mod(u, 1.0)
		if u < 0 {
			u += 1.0
		}
		seg := u * float64(len(palette))
		i0 := int(math.Floor(seg)) % len(palette)
		i1 := (i0 + 1) % len(palette)
		f := seg - math.Floor(seg)
		c0, c1 := palette[i0], palette[i1]
		r := byte(float64(c0[0])*(1-f) + float64(c1[0])*f)
		g := byte(float64(c0[1])*(1-f) + float64(c1[1])*f)
		b := byte(float64(c0[2])*(1-f) + float64(c1[2])*f)
		return r, g, b
	}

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
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				t := time.Since(start).Seconds() * speed
				total := w * h
				for idx := 0; idx < total; idx++ {
					pos := float64(idx) / float64(maxInt(1, total-1))
					if h > 1 && w > 1 {
						// On 2D matrices, blend along X for clean horizontal ribbon look
						pos = float64(idx%w) / float64(maxInt(1, w-1))
					}
					var u float64
					mult := 1.0
					switch motion {
					case "static":
						u = pos
					case "breathe":
						u = pos
						mult = 0.25 + 0.75*(0.5+0.5*math.Sin(t*2.2))
					case "twinkle":
						u = pos + t*0.04
						tw := math.Sin(t*4.5 + float64(idx)*1.73)
						if tw > 0.72 {
							mult = 1.0
						} else {
							mult = 0.38 + 0.35*(0.5+0.5*tw)
						}
					default: // "flow"
						u = pos - t*0.18
					}
					r, g, b := samplePalette(u)
					o := idx * 3
					buf[o] = byte(math.Min(255, float64(r)*mult))
					buf[o+1] = byte(math.Min(255, float64(g)*mult))
					buf[o+2] = byte(math.Min(255, float64(b)*mult))
				}
				e.send(buf, w, h, "gradient1d:"+motion, cfg)
			}
			select {
			case <-stopCh:
				return
			case <-time.After(40 * time.Millisecond):
			}
		}
	}()
}
