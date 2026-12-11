package engine

import (
	"encoding/base64"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"math"
	"math/rand"
	"net/http"
	"strings"
	"time"

	"wledsync/internal/config"
)

// CaptureEffectFrames renders `count` sequential frames of any server-side procedural effect
// into base64-encoded RGB buffers so they can be edited in the Pixel Art Studio or flashed offline to WLED.
func CaptureEffectFrames(effect string, w, h, count int, params map[string]any) []string {
	if w <= 0 || w > 128 {
		w = 16
	}
	if h <= 0 || h > 128 {
		h = 16
	}
	if count <= 0 || count > 32 {
		count = 16
	}
	if params == nil {
		params = map[string]any{"speed": 1.0, "scale": 1.0}
	}

	tmp := &Engine{}
	rng := rand.New(rand.NewSource(42))
	buf := make([]byte, w*h*3)

	// Warmup stateful effects (fire, matrix, confetti) so frame #1 already looks full and vivid
	for i := 0; i < 18; i++ {
		tmp.render(buf, w, h, effect, params, float64(i)*0.1, rng)
	}

	frames := make([]string, 0, count)
	for i := 0; i < count; i++ {
		t := float64(18+i) * 0.14
		tmp.render(buf, w, h, effect, params, t, rng)
		frames = append(frames, base64.StdEncoding.EncodeToString(buf))
	}
	return frames
}

// StartSparkline displays a live animated LED bar/sparkline chart for time-series data
// (e.g. solar power, electricity usage, temperature history, network ping).
func (e *Engine) StartSparkline(label string, values []float64, colorHex string) {
	if len(values) == 0 {
		values = []float64{12, 18, 25, 42, 38, 55, 70, 64, 82, 76, 90, 85}
	}
	if colorHex == "" {
		colorHex = "#34d399"
	}
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "sparkline:" + label
	e.params = map[string]any{"label": label, "color": colorHex, "count": len(values)}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	go func() {
		r, g, b := parseHexColor(colorHex)
		minV, maxV := values[0], values[0]
		for _, v := range values {
			if v < minV {
				minV = v
			}
			if v > maxV {
				maxV = v
			}
		}
		if maxV == minV {
			maxV = minV + 1
		}
		latest := values[len(values)-1]
		topText := strings.TrimSpace(fmt.Sprintf("%s %.0f", label, latest))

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
				chartTop := 0
				if h >= 12 && topText != "" {
					headerH := maxInt(6, h/3)
					drawAutoText(buf, w, h, topText, 0, headerH, tick, 220, 232, 255)
					chartTop = headerH + 1
				}
				chartH := maxInt(2, h-chartTop)

				for x := 0; x < w; x++ {
					// Resample values across matrix width
					idx := (x * len(values)) / maxInt(1, w)
					if idx >= len(values) {
						idx = len(values) - 1
					}
					norm := (values[idx] - minV) / (maxV - minV)
					barH := int(math.Round(norm * float64(chartH-1)))
					topY := h - 1 - barH
					// Subtle shimmer pulse traveling left-to-right
					pulse := 0.85 + 0.15*math.Sin(float64(tick)*0.2-float64(x)*0.35)
					for y := topY; y < h; y++ {
						fade := 0.35 + 0.65*float64(h-y)/float64(maxInt(1, h-topY))
						o := (y*w + x) * 3
						if y == topY {
							// Crisp bright cap pixel on the curve top
							buf[o] = byte(math.Min(255, float64(r)*1.2*pulse))
							buf[o+1] = byte(math.Min(255, float64(g)*1.2*pulse))
							buf[o+2] = byte(math.Min(255, float64(b)*1.2*pulse))
						} else {
							buf[o] = byte(float64(r) * fade * 0.6 * pulse)
							buf[o+1] = byte(float64(g) * fade * 0.6 * pulse)
							buf[o+2] = byte(float64(b) * fade * 0.6 * pulse)
						}
					}
				}
				e.send(buf, w, h, "sparkline", cfg)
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

// fetchCoverArt downloads a JPEG/PNG album cover URL and downscales it to (tw x th) RGB bytes.
func fetchCoverArt(imageURL string, tw, th int) []byte {
	if imageURL == "" || tw <= 0 || th <= 0 {
		return nil
	}
	client := &http.Client{Timeout: 4 * time.Second}
	resp, err := client.Get(imageURL)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil
	}
	img, _, err := image.Decode(resp.Body)
	if err != nil {
		return nil
	}
	bounds := img.Bounds()
	sw, sh := bounds.Dx(), bounds.Dy()
	if sw <= 0 || sh <= 0 {
		return nil
	}
	out := make([]byte, tw*th*3)
	for y := 0; y < th; y++ {
		sy := bounds.Min.Y + (y*sh)/th
		for x := 0; x < tw; x++ {
			sx := bounds.Min.X + (x*sw)/tw
			r, g, b, _ := img.At(sx, sy).RGBA()
			o := (y*tw + x) * 3
			out[o] = byte(r >> 8)
			out[o+1] = byte(g >> 8)
			out[o+2] = byte(b >> 8)
		}
	}
	return out
}

// StartNowPlaying displays pixelated album artwork (if imageURL is provided) + scrolling "ARTIST - TITLE".
func (e *Engine) StartNowPlaying(title, artist, imageURL string) {
	text := strings.TrimSpace(title)
	if artist != "" && text != "" {
		text = strings.TrimSpace(artist) + " - " + text
	} else if artist != "" {
		text = strings.TrimSpace(artist)
	}
	if text == "" {
		text = "NOW PLAYING"
	}

	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "nowplaying:" + text
	e.params = map[string]any{"title": title, "artist": artist, "imageUrl": imageURL}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	go func() {
		cfg0 := e.store.Get()
		w0, h0 := e.targetDimensions(cfg0)
		art := fetchCoverArt(imageURL, w0, h0)
		tw := measureText(text)
		scrollX := float64(w0)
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
				if len(art) == w*h*3 {
					// Draw dimmed album art background (brighter on top, darker behind text)
					for y := 0; y < h; y++ {
						dim := 0.72
						if y >= h-8 {
							dim = 0.22
						}
						for x := 0; x < w; x++ {
							o := (y*w + x) * 3
							buf[o] = byte(float64(art[o]) * dim)
							buf[o+1] = byte(float64(art[o+1]) * dim)
							buf[o+2] = byte(float64(art[o+2]) * dim)
						}
					}
				} else {
					// Animated music equalizer backdrop when no cover art URL is provided
					for x := 0; x < w; x++ {
						bar := int((0.35 + 0.35*math.Sin(float64(tick)*0.18+float64(x)*0.55)) * float64(maxInt(1, h-7)))
						for y := h - 7 - bar; y < h-7; y++ {
							if y >= 0 && y < h {
								o := (y*w + x) * 3
								buf[o], buf[o+1], buf[o+2] = 90, 40, 175
							}
						}
					}
				}
				ty := maxInt(0, h-6)
				drawBitmapText(buf, w, h, text, int(math.Round(scrollX)), ty, 248, 250, 252)
				e.send(buf, w, h, "nowplaying", cfg)

				scrollX -= 0.45
				if scrollX < float64(-tw-4) {
					scrollX = float64(w + 2)
				}
			}
			tick++
			select {
			case <-stopCh:
				return
			case <-time.After(55 * time.Millisecond):
			}
		}
	}()
}

// StartScene launches a saved Multi-Panel Scene, running a different mode concurrently on each assigned panel.
func (m *Manager) StartScene(sc config.Scene, animStore *config.AnimationStore) {
	if len(sc.Items) == 0 {
		return
	}
	m.StopAll()
	cfg := m.store.Get()

	for _, item := range sc.Items {
		target := item.DeviceID
		if target == "" {
			target = "all"
		}
		eng := m.TargetForStart(target)
		switch item.Mode {
		case "blackout":
			eng.Stop()
			m.dispatcher.BlackoutTarget(cfg, target)
		case "clock":
			eng.StartClockWeather(item.Color)
		case "aqi":
			eng.StartAirQuality()
		case "pomodoro":
			eng.StartPomodoro(25, 5)
		case "sunrise":
			eng.StartSunrise(15)
		case "animation":
			if animStore != nil {
				if anim, ok := animStore.Get(item.Value); ok {
					eng.StartAnimation(anim)
				}
			}
		default:
			fx := item.Value
			if fx == "" {
				fx = "plasma"
			}
			eng.Start(fx, map[string]any{"speed": 1.0, "scale": 1.0, "color1": item.Color})
		}
	}
}
