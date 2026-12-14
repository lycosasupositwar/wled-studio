package engine

import (
	"encoding/base64"
	"time"

	"wledsync/internal/config"
)

// StartPhysicalAnimation plays a 24/7 loop of raw physical-LED RGB frames (e.g. 600-LED Twinkly 3D Tree animation)
// directly on the target controller without 2D matrix resampling!
func (e *Engine) StartPhysicalAnimation(name string, dev config.Device, framesB64 []string, fps float64) {
	if len(framesB64) == 0 {
		return
	}
	if fps <= 0 {
		fps = 8
	}
	if fps > 40 {
		fps = 40
	}
	decoded := make([][]byte, 0, len(framesB64))
	for _, f := range framesB64 {
		if raw, err := base64.StdEncoding.DecodeString(f); err == nil && len(raw) >= 3 {
			decoded = append(decoded, raw)
		}
	}
	if len(decoded) == 0 {
		return
	}
	if name == "" {
		name = "Création 3D"
	}

	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "3d:" + name
	e.params = map[string]any{"frames": len(decoded), "fps": fps, "deviceId": dev.ID}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	LogEvent("effect", "🎄 Animation 3D lancée sur "+dev.Name)

	go func() {
		interval := time.Duration(1000.0/fps) * time.Millisecond
		idx := 0
		for {
			select {
			case <-stopCh:
				return
			default:
			}
			_ = e.dispatcher.SendRawPhysical(decoded[idx], dev)
			idx = (idx + 1) % len(decoded)
			select {
			case <-stopCh:
				return
			case <-time.After(interval):
			}
		}
	}()
}
