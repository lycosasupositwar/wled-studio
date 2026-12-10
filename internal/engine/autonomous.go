package engine

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"sync"
	"time"

	"wledsync/internal/config"
)

type weatherSnapshot struct {
	TempC     float64
	WMOCode   int
	Sunrise   string // "HH:MM"
	Sunset    string // "HH:MM"
	FetchedAt time.Time
	Valid     bool
}

type aqiSnapshot struct {
	AQI       int
	UV        float64
	FetchedAt time.Time
	Valid     bool
}

var (
	weatherMu   sync.Mutex
	weatherData weatherSnapshot
	aqiData     aqiSnapshot
	weatherHTTP = &http.Client{Timeout: 4 * time.Second}
)

func extractHHMM(iso string) string {
	// Open-Meteo returns "2026-12-10T08:15"
	if len(iso) >= 16 {
		return iso[11:16]
	}
	return ""
}

func fetchWeatherIfNeeded(wc config.WeatherConfig) weatherSnapshot {
	weatherMu.Lock()
	if weatherData.Valid && time.Since(weatherData.FetchedAt) < 15*time.Minute {
		snap := weatherData
		weatherMu.Unlock()
		return snap
	}
	weatherMu.Unlock()

	url := fmt.Sprintf(
		"https://api.open-meteo.com/v1/forecast?latitude=%.4f&longitude=%.4f&current=temperature_2m,weather_code&daily=sunrise,sunset&timezone=auto&forecast_days=1",
		wc.Lat, wc.Lon,
	)
	resp, err := weatherHTTP.Get(url)
	if err != nil {
		weatherMu.Lock()
		snap := weatherData
		weatherMu.Unlock()
		return snap
	}
	defer resp.Body.Close()

	var payload struct {
		Current struct {
			Temp float64 `json:"temperature_2m"`
			Code int     `json:"weather_code"`
		} `json:"current"`
		Daily struct {
			Sunrise []string `json:"sunrise"`
			Sunset  []string `json:"sunset"`
		} `json:"daily"`
	}
	if json.NewDecoder(resp.Body).Decode(&payload) == nil {
		sr, ss := "07:00", "20:30"
		if len(payload.Daily.Sunrise) > 0 {
			if s := extractHHMM(payload.Daily.Sunrise[0]); s != "" {
				sr = s
			}
		}
		if len(payload.Daily.Sunset) > 0 {
			if s := extractHHMM(payload.Daily.Sunset[0]); s != "" {
				ss = s
			}
		}
		weatherMu.Lock()
		weatherData = weatherSnapshot{
			TempC:     payload.Current.Temp,
			WMOCode:   payload.Current.Code,
			Sunrise:   sr,
			Sunset:    ss,
			FetchedAt: time.Now(),
			Valid:     true,
		}
		snap := weatherData
		weatherMu.Unlock()
		return snap
	}
	weatherMu.Lock()
	snap := weatherData
	weatherMu.Unlock()
	return snap
}

func fetchAQIIfNeeded(wc config.WeatherConfig) aqiSnapshot {
	weatherMu.Lock()
	if aqiData.Valid && time.Since(aqiData.FetchedAt) < 15*time.Minute {
		snap := aqiData
		weatherMu.Unlock()
		return snap
	}
	weatherMu.Unlock()

	url := fmt.Sprintf(
		"https://air-quality-api.open-meteo.com/v1/air-quality?latitude=%.4f&longitude=%.4f&current=european_aqi,uv_index&timezone=auto",
		wc.Lat, wc.Lon,
	)
	resp, err := weatherHTTP.Get(url)
	if err != nil {
		weatherMu.Lock()
		snap := aqiData
		weatherMu.Unlock()
		return snap
	}
	defer resp.Body.Close()

	var payload struct {
		Current struct {
			AQI int     `json:"european_aqi"`
			UV  float64 `json:"uv_index"`
		} `json:"current"`
	}
	if json.NewDecoder(resp.Body).Decode(&payload) == nil {
		weatherMu.Lock()
		aqiData = aqiSnapshot{
			AQI:       payload.Current.AQI,
			UV:        payload.Current.UV,
			FetchedAt: time.Now(),
			Valid:     true,
		}
		snap := aqiData
		weatherMu.Unlock()
		return snap
	}
	weatherMu.Lock()
	snap := aqiData
	weatherMu.Unlock()
	return snap
}

// StartClockWeather launches the autonomous Clock + Open-Meteo Weather mode.
func (e *Engine) StartClockWeather(colorHex string) {
	if colorHex == "" {
		colorHex = "#22d3ee"
	}
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "clock"
	e.params = map[string]any{"color": colorHex}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	go func() {
		r, g, b := parseHexColor(colorHex)
		frame := 0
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
				e.renderClockWeatherFrame(buf, w, h, cfg.Weather, r, g, b, frame)
				e.send(buf, w, h, "server:clock", cfg)
			}
			frame++
			select {
			case <-stopCh:
				return
			case <-time.After(250 * time.Millisecond):
			}
		}
	}()
}

func (e *Engine) renderClockWeatherFrame(buf []byte, w, h int, wc config.WeatherConfig, r, g, b byte, frame int) {
	now := time.Now()
	sep := ":"
	if frame%4 >= 2 {
		sep = " "
	}
	timeStr := fmt.Sprintf("%02d%s%02d", now.Hour(), sep, now.Minute())
	snap := fetchWeatherIfNeeded(wc)

	if h >= 14 {
		// Top half: Clock centered
		tw := measureText(timeStr)
		tx := (w - tw) / 2
		ty := maxInt(1, h/2-6)
		drawBitmapText(buf, w, h, timeStr, tx, ty, r, g, b)

		// Bottom half: Weather icon + temperature
		if snap.Valid {
			tempStr := fmt.Sprintf("%d°", int(math.Round(snap.TempC)))
			totalW := 8 + measureText(tempStr)
			bx := (w - totalW) / 2
			by := minInt(h-6, h/2+2)
			drawWeatherIcon(buf, w, h, snap.WMOCode, bx, by-1, frame/2)
			drawBitmapText(buf, w, h, tempStr, bx+8, by, 255, 215, 90)
		}
	} else {
		// Compact 8-row panel: alternate clock and weather every 4 seconds
		if (frame/16)%2 == 0 || !snap.Valid {
			tw := measureText(timeStr)
			drawBitmapText(buf, w, h, timeStr, (w-tw)/2, maxInt(0, (h-5)/2), r, g, b)
		} else {
			tempStr := fmt.Sprintf("%d°", int(math.Round(snap.TempC)))
			tw := measureText(tempStr)
			drawBitmapText(buf, w, h, tempStr, (w-tw)/2, maxInt(0, (h-5)/2), 255, 215, 90)
		}
	}
}

// Notify displays a high-priority scrolling flash notification on the matrix for durationSec seconds,
// then automatically resumes whatever autonomous effect/clock was running before!
func (e *Engine) Notify(text, colorHex string, durationSec int) {
	if text == "" {
		return
	}
	LogEvent("notify", "Flash: "+text)
	if colorHex == "" {
		colorHex = "#facc15"
	}
	if durationSec <= 0 || durationSec > 60 {
		durationSec = 8
	}

	// Snapshot previous autonomous state to resume afterward
	prev := e.Status()
	e.Stop()

	e.mu.Lock()
	e.running = true
	e.effect = "notify:" + text
	e.params = map[string]any{"text": text, "color": colorHex, "duration": durationSec}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	go func() {
		r, g, b := parseHexColor(colorHex)
		tw := measureText(text)
		deadline := time.Now().Add(time.Duration(durationSec) * time.Second)
		scrollX := float64(e.store.Get().Matrix.Width)

		for time.Now().Before(deadline) {
			select {
			case <-stopCh:
				return
			default:
			}
			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				// Subtle colored top & bottom alert bars
				for x := 0; x < w; x++ {
					buf[x*3], buf[x*3+1], buf[x*3+2] = r/3, g/3, b/3
					bo := ((h - 1) * w + x) * 3
					buf[bo], buf[bo+1], buf[bo+2] = r/3, g/3, b/3
				}
				ty := maxInt(1, (h-5)/2)
				drawBitmapText(buf, w, h, text, int(math.Round(scrollX)), ty, r, g, b)
				e.send(buf, w, h, "notify", cfg)

				scrollX -= 0.65
				if scrollX < float64(-tw-2) {
					scrollX = float64(w + 2)
				}
			}
			select {
			case <-stopCh:
				return
			case <-time.After(45 * time.Millisecond):
			}
		}

		// Resume previous autonomous mode if it was running
		if prev.Running {
			if prev.Effect == "clock" {
				e.StartClockWeather(paramString(prev.Params, "color", "#22d3ee"))
			} else if len(prev.Effect) > 0 && prev.Effect != "notify:"+text && prev.Effect[:4] != "anim" && prev.Effect != "playlist" {
				e.Start(prev.Effect, prev.Params)
			} else {
				e.Stop()
			}
		} else {
			e.Stop()
		}
	}()
}

// StartServerPlaylist runs a 24/7 autonomous multi-item playlist directly on the Go server.
func (e *Engine) StartServerPlaylist(items []config.PlaylistItem, animStore *config.AnimationStore) {
	if len(items) == 0 {
		return
	}
	e.Stop()

	e.mu.Lock()
	e.running = true
	e.effect = "playlist"
	e.params = map[string]any{"count": len(items)}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	go func() {
		idx := 0
		for {
			select {
			case <-stopCh:
				return
			default:
			}
			item := items[idx%len(items)]
			dur := item.Duration
			if dur < 2 {
				dur = 10
			}
			endAt := time.Now().Add(time.Duration(dur) * time.Second)

			switch item.Type {
			case "clock":
				r, g, b := parseHexColor(item.Color)
				if item.Color == "" {
					r, g, b = 34, 211, 238
				}
				frame := 0
				for time.Now().Before(endAt) {
					select {
					case <-stopCh:
						return
					default:
					}
					cfg := e.store.Get()
					w, h := e.targetDimensions(cfg)
					if w > 0 && h > 0 {
						buf := make([]byte, w*h*3)
						e.renderClockWeatherFrame(buf, w, h, cfg.Weather, r, g, b, frame)
						e.send(buf, w, h, "playlist:clock", cfg)
					}
					frame++
					select {
					case <-stopCh:
						return
					case <-time.After(250 * time.Millisecond):
					}
				}

			case "text":
				r, g, b := parseHexColor(item.Color)
				if item.Color == "" {
					r, g, b = 255, 255, 255
				}
				tw := measureText(item.Value)
				scrollX := float64(e.store.Get().Matrix.Width)
				for time.Now().Before(endAt) {
					select {
					case <-stopCh:
						return
					default:
					}
					cfg := e.store.Get()
					w, h := e.targetDimensions(cfg)
					if w > 0 && h > 0 {
						buf := make([]byte, w*h*3)
						drawBitmapText(buf, w, h, item.Value, int(math.Round(scrollX)), maxInt(0, (h-5)/2), r, g, b)
						e.send(buf, w, h, "playlist:text", cfg)
						scrollX -= 0.6
						if scrollX < float64(-tw-2) {
							scrollX = float64(w + 2)
						}
					}
					select {
					case <-stopCh:
						return
					case <-time.After(45 * time.Millisecond):
					}
				}

			case "animation":
				if animStore != nil {
					if anim, ok := animStore.Get(item.Value); ok && len(anim.Frames) > 0 {
						expected := anim.Width * anim.Height * 3
						decoded := make([][]byte, 0, len(anim.Frames))
						for _, f := range anim.Frames {
							if raw, err := base64.StdEncoding.DecodeString(f); err == nil && len(raw) >= expected {
								decoded = append(decoded, raw[:expected])
							}
						}
						fps := anim.FPS
						if fps <= 0 || fps > 60 {
							fps = 10
						}
						step := time.Second / time.Duration(fps)
						fi := 0
						for time.Now().Before(endAt) && len(decoded) > 0 {
							select {
							case <-stopCh:
								return
							default:
							}
							cfg := e.store.Get()
							e.send(decoded[fi%len(decoded)], anim.Width, anim.Height, "playlist:"+anim.Name, cfg)
							fi++
							select {
							case <-stopCh:
								return
							case <-time.After(step):
							}
						}
					}
				}

			default: // "effect"
				start := time.Now()
				var buf []byte
				rng := newRand()
				e.heat = nil
				e.drops = nil
				e.dropSpeeds = nil
				for time.Now().Before(endAt) {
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
						e.render(buf, w, h, item.Value, map[string]any{"speed": 1.0, "scale": 1.0}, time.Since(start).Seconds(), rng)
						e.send(buf, w, h, "playlist:"+item.Value, cfg)
					}
					fps := cfg.Matrix.TargetFPS
					if fps <= 0 {
						fps = 30
					}
					select {
					case <-stopCh:
						return
					case <-time.After(time.Second / time.Duration(fps)):
					}
				}
			}
			idx++
		}
	}()
}

// StartWidget displays a live domotics sensor/counter (label + value, e.g. "SOLAIRE" / "1850W") autonomously.
func (e *Engine) StartWidget(label, value, colorHex string) {
	if colorHex == "" {
		colorHex = "#34d399"
	}
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "widget:" + label
	e.params = map[string]any{"label": label, "value": value, "color": colorHex}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	go func() {
		r, g, b := parseHexColor(colorHex)
		scroll := 0.0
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
				if h >= 14 && label != "" {
					// Top row: label (scroll if wider than panel), Bottom row: bright value
					lw := measureText(label)
					lx := (w - lw) / 2
					if lw > w {
						lx = w - int(math.Mod(scroll, float64(lw+w+2)))
					}
					drawBitmapText(buf, w, h, label, lx, maxInt(1, h/2-6), 165, 180, 210)
					vw := measureText(value)
					vx := (w - vw) / 2
					if vw > w {
						vx = w - int(math.Mod(scroll, float64(vw+w+2)))
					}
					drawBitmapText(buf, w, h, value, vx, minInt(h-6, h/2+2), r, g, b)
				} else {
					combined := value
					if label != "" {
						combined = label + " " + value
					}
					tw := measureText(combined)
					x := (w - tw) / 2
					if tw > w {
						x = w - int(math.Mod(scroll, float64(tw+w+2)))
					}
					drawBitmapText(buf, w, h, combined, x, maxInt(0, (h-5)/2), r, g, b)
				}
				e.send(buf, w, h, "widget:"+label, cfg)
				scroll += 0.5
			}
			select {
			case <-stopCh:
				return
			case <-time.After(60 * time.Millisecond):
			}
		}
	}()
}

// StartCountdown displays an autonomous live countdown (either from seconds or until a target RFC3339/YYYY-MM-DD date).
func (e *Engine) StartCountdown(title string, seconds int, targetDate string, colorHex string) {
	if colorHex == "" {
		colorHex = "#f97316"
	}
	var target time.Time
	if seconds > 0 {
		target = time.Now().Add(time.Duration(seconds) * time.Second)
	} else if targetDate != "" {
		if t, err := time.Parse("2006-01-02", targetDate); err == nil {
			target = t
		} else if t, err := time.Parse(time.RFC3339, targetDate); err == nil {
			target = t
		}
	}
	if target.IsZero() {
		target = time.Now().Add(5 * time.Minute)
	}

	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "countdown:" + title
	e.params = map[string]any{"title": title, "color": colorHex}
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
			rem := time.Until(target)
			var val string
			if rem <= 0 {
				// Auto-launch Fireworks celebration when Countdown hits 00:00!
				go e.StartFireworks()
				return
			} else if rem >= 24*time.Hour {
				days := int(rem.Hours() / 24)
				val = fmt.Sprintf("J-%d", days)
			} else if rem >= time.Hour {
				hrs := int(rem.Hours())
				mins := int(rem.Minutes()) % 60
				val = fmt.Sprintf("%02d:%02d", hrs, mins)
			} else {
				mins := int(rem.Minutes())
				secs := int(rem.Seconds()) % 60
				val = fmt.Sprintf("%02d:%02d", mins, secs)
			}

			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				if h >= 14 && title != "" {
					tw := measureText(title)
					drawBitmapText(buf, w, h, title, (w-tw)/2, maxInt(1, h/2-6), 200, 215, 240)
					vw := measureText(val)
					drawBitmapText(buf, w, h, val, (w-vw)/2, minInt(h-6, h/2+2), r, g, b)
				} else {
					vw := measureText(val)
					drawBitmapText(buf, w, h, val, (w-vw)/2, maxInt(0, (h-5)/2), r, g, b)
				}
				e.send(buf, w, h, "countdown", cfg)
			}
			select {
			case <-stopCh:
				return
			case <-time.After(500 * time.Millisecond):
			}
		}
	}()
}

// StartPomodoro runs an autonomous visual Pomodoro timer (work/break cycles) with a live LED progress bar.
func (e *Engine) StartPomodoro(workMin, breakMin int) {
	if workMin <= 0 || workMin > 120 {
		workMin = 25
	}
	if breakMin <= 0 || breakMin > 60 {
		breakMin = 5
	}
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "pomodoro"
	e.params = map[string]any{"workMin": workMin, "breakMin": breakMin}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	go func() {
		isBreak := false
		phaseTotal := time.Duration(workMin) * time.Minute
		phaseStart := time.Now()
		for {
			select {
			case <-stopCh:
				return
			default:
			}
			elapsed := time.Since(phaseStart)
			if elapsed >= phaseTotal {
				isBreak = !isBreak
				if isBreak {
					phaseTotal = time.Duration(breakMin) * time.Minute
				} else {
					phaseTotal = time.Duration(workMin) * time.Minute
				}
				phaseStart = time.Now()
				elapsed = 0
			}
			rem := phaseTotal - elapsed
			if rem < 0 {
				rem = 0
			}
			mins := int(rem.Minutes())
			secs := int(rem.Seconds()) % 60
			timeStr := fmt.Sprintf("%02d:%02d", mins, secs)
			progress := float64(elapsed) / float64(phaseTotal)
			if progress < 0 {
				progress = 0
			}
			if progress > 1 {
				progress = 1
			}

			var r, g, b byte = 249, 115, 22 // Focus orange-red
			label := "FOCUS"
			if isBreak {
				r, g, b = 34, 197, 94 // Break green
				label = "PAUSE"
			}

			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				if h >= 14 {
					lw := measureText(label)
					drawBitmapText(buf, w, h, label, (w-lw)/2, 1, r, g, b)
					tw := measureText(timeStr)
					drawBitmapText(buf, w, h, timeStr, (w-tw)/2, maxInt(7, h/2-2), 240, 244, 255)
				} else {
					tw := measureText(timeStr)
					drawBitmapText(buf, w, h, timeStr, (w-tw)/2, maxInt(0, (h-6)/2), r, g, b)
				}
				// Bottom progress bar (2 rows high if h >= 12)
				barH := 1
				if h >= 12 {
					barH = 2
				}
				filled := int(math.Round(progress * float64(w)))
				for y := h - barH; y < h; y++ {
					for x := 0; x < w; x++ {
						o := (y*w + x) * 3
						if x < filled {
							buf[o], buf[o+1], buf[o+2] = r, g, b
						} else {
							buf[o], buf[o+1], buf[o+2] = 25, 28, 38
						}
					}
				}
				e.send(buf, w, h, "pomodoro", cfg)
			}
			select {
			case <-stopCh:
				return
			case <-time.After(250 * time.Millisecond):
			}
		}
	}()
}

// StartAirQuality displays live European AQI and UV Index from Open-Meteo (free, no API key).
func (e *Engine) StartAirQuality() {
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "aqi"
	e.params = map[string]any{}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	go func() {
		frame := 0
		for {
			select {
			case <-stopCh:
				return
			default:
			}
			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			snap := fetchAQIIfNeeded(cfg.Weather)
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				var r, g, b byte = 34, 197, 94
				if snap.AQI > 80 {
					r, g, b = 239, 68, 68
				} else if snap.AQI > 60 {
					r, g, b = 249, 115, 22
				} else if snap.AQI > 40 {
					r, g, b = 250, 204, 21
				} else if snap.AQI > 20 {
					r, g, b = 132, 204, 22
				}

				aqiStr := fmt.Sprintf("AQ %d", snap.AQI)
				uvStr := fmt.Sprintf("UV %.1f", snap.UV)
				if !snap.Valid {
					aqiStr = "AQ --"
					uvStr = "UV --"
				}
				if h >= 14 {
					aw := measureText(aqiStr)
					drawBitmapText(buf, w, h, aqiStr, (w-aw)/2, maxInt(1, h/2-6), r, g, b)
					uw := measureText(uvStr)
					drawBitmapText(buf, w, h, uvStr, (w-uw)/2, minInt(h-6, h/2+2), 250, 204, 21)
				} else {
					if (frame/12)%2 == 0 {
						aw := measureText(aqiStr)
						drawBitmapText(buf, w, h, aqiStr, (w-aw)/2, maxInt(0, (h-5)/2), r, g, b)
					} else {
						uw := measureText(uvStr)
						drawBitmapText(buf, w, h, uvStr, (w-uw)/2, maxInt(0, (h-5)/2), 250, 204, 21)
					}
				}
				e.send(buf, w, h, "aqi", cfg)
			}
			frame++
			select {
			case <-stopCh:
				return
			case <-time.After(350 * time.Millisecond):
			}
		}
	}()
}

// StartSunrise runs a smooth progressive sunrise / wake-up lamp simulation over durationMin minutes.
func (e *Engine) StartSunrise(durationMin int) {
	if durationMin <= 0 || durationMin > 90 {
		durationMin = 15
	}
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "sunrise"
	e.params = map[string]any{"durationMin": durationMin}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	go func() {
		start := time.Now()
		total := time.Duration(durationMin) * time.Minute
		for {
			select {
			case <-stopCh:
				return
			default:
			}
			p := float64(time.Since(start)) / float64(total)
			if p > 1 {
				p = 1
			}
			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				sunX := float64(w-1) * 0.5
				// Sun rises from below bottom edge to upper-middle
				sunY := float64(h) * (1.15 - p*0.75)
				maxR := math.Hypot(float64(w), float64(h)) * (0.25 + p*0.95)
				for y := 0; y < h; y++ {
					ny := float64(y) / float64(maxInt(1, h-1))
					for x := 0; x < w; x++ {
						d := math.Hypot(float64(x)-sunX, float64(y)-sunY)
						glow := math.Max(0, 1.0-d/maxR)
						// Horizon warm wash + rising sun core
						horizon := ny * p
						intensity := math.Min(1, glow*0.85+horizon*0.55) * (0.12 + 0.88*p)
						r := math.Min(255, intensity*255)
						g := math.Min(255, math.Pow(intensity, 1.45)*230*math.Min(1, p*1.35))
						b := math.Min(255, math.Pow(intensity, 2.2)*190*math.Max(0, (p-0.35)/0.65))
						o := (y*w + x) * 3
						buf[o] = byte(r)
						buf[o+1] = byte(g)
						buf[o+2] = byte(b)
					}
				}
				e.send(buf, w, h, "sunrise", cfg)
			}
			select {
			case <-stopCh:
				return
			case <-time.After(120 * time.Millisecond):
			}
		}
	}()
}

// StartScheduler runs a lightweight background loop checking daily HH:MM schedule rules
// and applying adaptive Day/Night brightness based on Open-Meteo sunrise/sunset.
func (e *Engine) StartScheduler(animStore *config.AnimationStore) {
	go func() {
		lastMin := ""
		for {
			now := time.Now()
			hm := fmt.Sprintf("%02d:%02d", now.Hour(), now.Minute())
			if hm != lastMin {
				lastMin = hm
				cfg := e.store.Get()

				// Adaptive Day/Night brightness check
				if cfg.AutoDim.Enabled {
					snap := fetchWeatherIfNeeded(cfg.Weather)
					sr := snap.Sunrise
					ss := snap.Sunset
					if sr == "" {
						sr = "07:00"
					}
					if ss == "" {
						ss = "20:30"
					}
					isDay := hm >= sr && hm < ss
					targetBri := cfg.AutoDim.NightBrightness
					if isDay {
						targetBri = cfg.AutoDim.DayBrightness
					}
					if targetBri <= 0 || targetBri > 1 {
						targetBri = 0.5
					}
					if math.Abs(cfg.Matrix.Brightness-targetBri) > 0.01 {
						m := cfg.Matrix
						m.Brightness = targetBri
						_ = e.store.UpdateMatrix(m)
					}
					if cfg.AutoDim.Sunrise != sr || cfg.AutoDim.Sunset != ss {
						ad := cfg.AutoDim
						ad.Sunrise = sr
						ad.Sunset = ss
						_ = e.store.UpdateAutoDim(ad)
					}
				}

				for _, rule := range cfg.Schedules {
					if !rule.Enabled || rule.Time != hm {
						continue
					}
					switch rule.Action {
					case "blackout":
						e.Stop()
						e.dispatcher.Blackout(cfg)
					case "clock":
						e.StartClockWeather("#22d3ee")
					case "sunrise":
						e.StartSunrise(15)
					case "playlist":
						e.StartServerPlaylist(cfg.ServerPlaylist, animStore)
					case "animation":
						if animStore != nil {
							if anim, ok := animStore.Get(rule.Target); ok {
								e.StartAnimation(anim)
							}
						}
					case "effect":
						e.Start(rule.Target, map[string]any{"speed": 1.0, "scale": 1.0})
					}
				}
			}
			time.Sleep(15 * time.Second)
		}
	}()
}
