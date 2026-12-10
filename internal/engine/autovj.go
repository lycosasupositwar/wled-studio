package engine

import (
	"math/rand"
	"sync"
	"time"

	"wledsync/internal/config"
)

// EventEntry represents one live event in WLED Studio's in-memory audit/activity log.
type EventEntry struct {
	Time    string `json:"time"`
	Kind    string `json:"kind"` // "info" | "effect" | "notify" | "mqtt" | "uptime" | "scene"
	Message string `json:"message"`
}

var (
	eventsMu  sync.RWMutex
	eventsBuf = make([]EventEntry, 0, 50)
)

// LogEvent records a timestamped event into the live ring buffer (latest 50 kept).
func LogEvent(kind, msg string) {
	if msg == "" {
		return
	}
	eventsMu.Lock()
	defer eventsMu.Unlock()
	entry := EventEntry{
		Time:    time.Now().Format("15:04:05"),
		Kind:    kind,
		Message: msg,
	}
	eventsBuf = append(eventsBuf, entry)
	if len(eventsBuf) > 50 {
		eventsBuf = eventsBuf[len(eventsBuf)-50:]
	}
}

// GetEvents returns the most recent events (newest first).
func GetEvents() []EventEntry {
	eventsMu.RLock()
	defer eventsMu.RUnlock()
	n := len(eventsBuf)
	out := make([]EventEntry, n)
	for i := 0; i < n; i++ {
		out[i] = eventsBuf[n-1-i]
	}
	return out
}

// StartAutoVJ runs an autonomous party/ambient visual DJ that randomly cycles
// through procedural effects, curated color palettes, and saved Pixel Art animations.
func (e *Engine) StartAutoVJ(intervalSec int, animStore *config.AnimationStore) {
	if intervalSec < 5 {
		intervalSec = 15
	}
	if intervalSec > 300 {
		intervalSec = 300
	}
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "autovj"
	e.params = map[string]any{"intervalSec": intervalSec}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	LogEvent("effect", "Auto-VJ démarré")

	go func() {
		rng := rand.New(rand.NewSource(time.Now().UnixNano()))
		fxPool := []string{"plasma", "fire", "starfield", "lavalamp", "ocean", "confetti", "rainbow", "matrix", "gradient"}
		palettes := [][2]string{
			{"#7c3aed", "#06b6d4"},
			{"#ec4899", "#facc15"},
			{"#22c55e", "#0ea5e9"},
			{"#f97316", "#a855f7"},
			{"#ef4444", "#3b82f6"},
		}

		for {
			select {
			case <-stopCh:
				return
			default:
			}

			fx := fxPool[rng.Intn(len(fxPool))]
			pal := palettes[rng.Intn(len(palettes))]
			params := map[string]any{
				"speed":  0.8 + rng.Float64()*0.8,
				"scale":  0.8 + rng.Float64()*0.6,
				"color1": pal[0],
				"color2": pal[1],
			}
			LogEvent("effect", "Auto-VJ → "+fx)

			// Reset stateful buffers for fire/matrix
			e.heat = nil
			e.drops = nil
			e.dropSpeeds = nil

			endAt := time.Now().Add(time.Duration(intervalSec) * time.Second)
			start := time.Now()
			var buf []byte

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
					e.render(buf, w, h, fx, params, time.Since(start).Seconds(), rng)
					e.send(buf, w, h, "autovj:"+fx, cfg)
				}
				select {
				case <-stopCh:
					return
				case <-time.After(33 * time.Millisecond):
				}
			}
		}
	}()
}
