package engine

import (
	"encoding/base64"
	"math"
	"strings"
	"sync"
	"time"

	"wledsync/internal/config"
	"wledsync/internal/protocol"
	"wledsync/internal/wled"
)

// Manager coordinates independent autonomous engines per device ID as well as the global "all" wall engine.
type Manager struct {
	mu         sync.Mutex
	store      *config.Store
	dispatcher *protocol.Dispatcher
	audioSync  *wled.AudioSyncReceiver

	wall    *Engine
	devices map[string]*Engine
}

// NewManager creates a multi-zone engine manager.
func NewManager(store *config.Store, dispatcher *protocol.Dispatcher, audioSync *wled.AudioSyncReceiver) *Manager {
	return &Manager{
		store:      store,
		dispatcher: dispatcher,
		audioSync:  audioSync,
		wall:       NewForTarget(store, dispatcher, audioSync, "all"),
		devices:    make(map[string]*Engine),
	}
}

func (m *Manager) resolveTargetDeviceIDs(targetID string) []string {
	if strings.HasPrefix(targetID, "room:") {
		roomID := strings.TrimPrefix(targetID, "room:")
		for _, r := range m.store.Get().Rooms {
			if r.ID == roomID {
				return r.DeviceIDs
			}
		}
		return nil
	}
	if targetID != "" && targetID != "all" {
		return []string{targetID}
	}
	return nil
}

// TargetForStart returns the Engine for targetID ("" or "all" => wall engine; otherwise per-device/room engine).
// When starting on "all", all per-device engines stop and all panels re-join the wall.
// When starting on a specific panel/room, ONLY that panel/room is detached from the wall so other panels keep playing!
func (m *Manager) TargetForStart(targetID string) *Engine {
	m.mu.Lock()
	defer m.mu.Unlock()

	if targetID == "" || targetID == "all" {
		for _, eng := range m.devices {
			eng.Stop()
		}
		m.dispatcher.ClearWallExclusions()
		return m.wall
	}

	// Split this specific panel/room off from any running "all" wall stream without stopping the other panels!
	m.dispatcher.ExcludeFromWall(m.resolveTargetDeviceIDs(targetID)...)
	eng, ok := m.devices[targetID]
	if !ok {
		eng = NewForTarget(m.store, m.dispatcher, m.audioSync, targetID)
		m.devices[targetID] = eng
	}
	return eng
}

// StopTarget stops a specific targetID (and detaches it from any running "all" wall stream!)
// or stops everything when targetID == "" or "all".
func (m *Manager) StopTarget(targetID string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if targetID == "" || targetID == "all" {
		m.wall.Stop()
		for _, eng := range m.devices {
			eng.Stop()
		}
		m.dispatcher.ClearWallExclusions()
		return
	}
	// Exclude this panel/room from any running global "all" stream so it stays cleanly stopped/off!
	m.dispatcher.ExcludeFromWall(m.resolveTargetDeviceIDs(targetID)...)
	if eng, ok := m.devices[targetID]; ok {
		eng.Stop()
	}
}

// StopAll stops all running engines cleanly.
func (m *Manager) StopAll() {
	m.StopTarget("all")
}

// WallStatus returns the status of the global virtual wall engine.
func (m *Manager) WallStatus() Status {
	return m.wall.Status()
}

// DeviceStatuses returns a map of deviceID -> Status for all currently running independent devices.
func (m *Manager) DeviceStatuses() map[string]Status {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make(map[string]Status)
	for id, eng := range m.devices {
		st := eng.Status()
		if st.Running {
			out[id] = st
		}
	}
	return out
}

// StartScheduler starts the daily schedule watcher on the wall engine.
func (m *Manager) StartScheduler(animStore *config.AnimationStore) {
	m.wall.StartScheduler(animStore)
}

// RelayStep defines one customizable leg of a cross-matrix animation or storyboard path.
type RelayStep struct {
	DeviceID      string `json:"deviceId"`
	AnimationID   string `json:"animationId,omitempty"` // Optional per-step animation (defaults to root animation)
	StartFrame    int    `json:"startFrame,omitempty"`  // 1-based start frame (0 = first)
	EndFrame      int    `json:"endFrame,omitempty"`    // 1-based end frame (0 = last)
	Direction     string `json:"direction"`             // "play" (in-place storyboard) | "right" | "left" | "down" | "up"
	Gap           int    `json:"gap"`                   // virtual spacing in pixels (glide) or pause ticks (play)
	KeepLastFrame bool   `json:"keepLastFrame"`         // keep last frame (e.g. empty background) lit while next panel plays
}

func decodeAnimFrames(anim config.Animation) [][]byte {
	decoded := make([][]byte, 0, len(anim.Frames))
	expected := anim.Width * anim.Height * 3
	for _, f := range anim.Frames {
		if raw, err := base64.StdEncoding.DecodeString(f); err == nil && len(raw) >= expected {
			decoded = append(decoded, raw[:expected])
		}
	}
	return decoded
}

// scaleRGBNearest adapts an RGB frame cleanly to a target panel's exact resolution (dw x dh)
// using crisp pixel-art nearest-neighbor scaling when source and panel dimensions differ.
func scaleRGBNearest(src []byte, sw, sh, dw, dh int) []byte {
	if sw == dw && sh == dh {
		return src
	}
	if sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0 {
		return src
	}
	dst := make([]byte, dw*dh*3)
	for y := 0; y < dh; y++ {
		sy := (y * sh) / dh
		for x := 0; x < dw; x++ {
			sx := (x * sw) / dw
			so := (sy*sw + sx) * 3
			do := (y*dw + x) * 3
			dst[do] = src[so]
			dst[do+1] = src[so+1]
			dst[do+2] = src[so+2]
		}
	}
	return dst
}

// StartRelayAnimation runs either:
// - Storyboard mode (when any step uses direction=="play", custom AnimationID, or StartFrame/EndFrame):
//   plays each step's exact frame range on its assigned panel in sequence, optionally keeping the last frame
//   (background scenery) visible on previous panels while the character moves to the next panel!
// - Continuous Glide mode (classic portal slide across panels in any direction right/left/down/up).
func (m *Manager) StartRelayAnimation(anim config.Animation, animStore *config.AnimationStore, gapPixels int, speed float64, customSteps []RelayStep) {
	if speed <= 0 {
		speed = 1.0
	}
	if gapPixels < 0 {
		gapPixels = 0
	}

	// Detect if this is a per-step storyboard (play in-place, custom frame ranges, or per-step animations)
	isStoryboard := false
	for _, st := range customSteps {
		if st.Direction == "play" || st.AnimationID != "" || st.StartFrame > 0 || st.EndFrame > 0 || st.KeepLastFrame {
			isStoryboard = true
			break
		}
	}
	if isStoryboard {
		m.startStoryboard(anim, animStore, speed, customSteps)
		return
	}

	if len(anim.Frames) == 0 || anim.Width <= 0 || anim.Height <= 0 {
		return
	}
	decoded := decodeAnimFrames(anim)
	if len(decoded) == 0 {
		return
	}

	eng := m.TargetForStart("all")
	eng.Stop()

	eng.mu.Lock()
	eng.running = true
	eng.effect = "relay:" + anim.Name
	eng.params = map[string]any{"animationId": anim.ID, "gap": gapPixels, "speed": speed, "steps": len(customSteps)}
	stopCh := make(chan struct{})
	eng.stopCh = stopCh
	eng.mu.Unlock()

	go func() {
		start := time.Now()
		animFPS := float64(anim.FPS)
		if animFPS <= 0 {
			animFPS = 10
		}
		tickInterval := 33 * time.Millisecond

		type resolvedStep struct {
			dev      config.Device
			dir      string
			startPos float64
			span     float64
			animSpan float64
		}

		for {
			select {
			case <-stopCh:
				return
			default:
			}

			cfg := m.store.Get()
			devMap := make(map[string]config.Device, len(cfg.Devices))
			for _, d := range cfg.Devices {
				devMap[d.ID] = d
			}

			steps := customSteps
			if len(steps) == 0 {
				steps = make([]RelayStep, 0, len(cfg.Devices))
				for _, d := range cfg.Devices {
					if d.Enabled && d.Host != "" {
						steps = append(steps, RelayStep{DeviceID: d.ID, Direction: "right", Gap: gapPixels})
					}
				}
			}

			resolved := make([]resolvedStep, 0, len(steps))
			cursor := 0.0
			for _, st := range steps {
				d, ok := devMap[st.DeviceID]
				if !ok || d.Host == "" || d.Width <= 0 || d.Height <= 0 {
					continue
				}
				dir := st.Direction
				if dir != "left" && dir != "down" && dir != "up" {
					dir = "right"
				}
				span := float64(d.Width)
				animSpan := float64(anim.Width)
				if dir == "down" || dir == "up" {
					span = float64(d.Height)
					animSpan = float64(anim.Height)
				}
				gap := st.Gap
				if gap < 0 {
					gap = 0
				}
				resolved = append(resolved, resolvedStep{
					dev:      d,
					dir:      dir,
					startPos: cursor,
					span:     span,
					animSpan: animSpan,
				})
				cursor += span + float64(gap)
			}

			if len(resolved) == 0 || cursor <= 0 {
				time.Sleep(200 * time.Millisecond)
				continue
			}

			elapsed := time.Since(start).Seconds()
			frameIdx := int(math.Floor(elapsed*animFPS)) % len(decoded)
			srcFrame := decoded[frameIdx]

			totalCycle := cursor
			pos := math.Mod(elapsed*14.0*speed, totalCycle)

			devBufs := make(map[string][]byte, len(resolved))
			for _, rs := range resolved {
				if _, exists := devBufs[rs.dev.ID]; !exists {
					devBufs[rs.dev.ID] = make([]byte, rs.dev.Width*rs.dev.Height*3)
				}
			}

			for _, rs := range resolved {
				buf := devBufs[rs.dev.ID]
				for _, offset := range []float64{0, totalCycle, -totalCycle} {
					local := (pos + offset) - rs.startPos
					if local <= -rs.animSpan || local >= rs.span {
						continue
					}

					var relX, relY int
					switch rs.dir {
					case "left":
						relX = rs.dev.Width - anim.Width - int(math.Round(local))
					case "down":
						relY = int(math.Round(local))
					case "up":
						relY = rs.dev.Height - anim.Height - int(math.Round(local))
					default:
						relX = int(math.Round(local))
					}

					for y := 0; y < rs.dev.Height; y++ {
						var sy int
						if rs.dir == "down" || rs.dir == "up" {
							sy = y - relY
						} else {
							sy = (y * anim.Height) / rs.dev.Height
						}
						if sy < 0 || sy >= anim.Height {
							continue
						}
						for x := 0; x < rs.dev.Width; x++ {
							var sx int
							if rs.dir == "down" || rs.dir == "up" {
								sx = (x * anim.Width) / rs.dev.Width
							} else {
								sx = x - relX
							}
							if sx < 0 || sx >= anim.Width {
								continue
							}
							so := (sy*anim.Width + sx) * 3
							do := (y*rs.dev.Width + x) * 3
							if srcFrame[so]+srcFrame[so+1]+srcFrame[so+2] > 0 {
								buf[do] = srcFrame[so]
								buf[do+1] = srcFrame[so+1]
								buf[do+2] = srcFrame[so+2]
							}
						}
					}
				}
			}

			for id, buf := range devBufs {
				d := devMap[id]
				m.dispatcher.SendFrameTo(buf, d.Width, d.Height, "relay:"+anim.Name, cfg, id)
			}

			select {
			case <-stopCh:
				return
			case <-time.After(tickInterval):
			}
		}
	}()
}

// startStoryboard plays a multi-panel sequential story where each step assigns specific frames
// (and optionally a different animation) to a panel, keeping background scenery on previous panels if requested.
func (m *Manager) startStoryboard(defaultAnim config.Animation, animStore *config.AnimationStore, speed float64, steps []RelayStep) {
	eng := m.TargetForStart("all")
	eng.Stop()

	eng.mu.Lock()
	eng.running = true
	eng.effect = "story:" + defaultAnim.Name
	eng.params = map[string]any{"steps": len(steps), "speed": speed}
	stopCh := make(chan struct{})
	eng.stopCh = stopCh
	eng.mu.Unlock()

	go func() {
		// Pre-decode animations referenced by steps
		animCache := map[string]config.Animation{}
		framesCache := map[string][][]byte{}
		if defaultAnim.ID != "" {
			animCache[defaultAnim.ID] = defaultAnim
			framesCache[defaultAnim.ID] = decodeAnimFrames(defaultAnim)
		}

		for {
			cfg := m.store.Get()
			// Start of story cycle: clear panels that don't keep last frame
			for _, st := range steps {
				if !st.KeepLastFrame {
					m.dispatcher.BlackoutTarget(cfg, st.DeviceID)
				}
			}

			for _, st := range steps {
				select {
				case <-stopCh:
					return
				default:
				}

				animID := st.AnimationID
				if animID == "" {
					animID = defaultAnim.ID
				}
				an, ok := animCache[animID]
				if !ok && animStore != nil {
					if loaded, found := animStore.Get(animID); found {
						an = loaded
						animCache[animID] = loaded
						framesCache[animID] = decodeAnimFrames(loaded)
						ok = true
					}
				}
				if !ok {
					an = defaultAnim
				}
				decoded := framesCache[an.ID]
				if len(decoded) == 0 {
					continue
				}

				// Slice requested 1-based frame range [StartFrame..EndFrame]
				sIdx := 0
				if st.StartFrame > 1 {
					sIdx = st.StartFrame - 1
				}
				eIdx := len(decoded) - 1
				if st.EndFrame > 0 && st.EndFrame-1 < eIdx {
					eIdx = st.EndFrame - 1
				}
				if sIdx > eIdx || sIdx >= len(decoded) {
					sIdx, eIdx = 0, len(decoded)-1
				}

				fps := float64(an.FPS) * speed
				if fps < 1 {
					fps = 8
				}
				if fps > 60 {
					fps = 60
				}
				frameDelay := time.Duration(float64(time.Second) / fps)

				for fi := sIdx; fi <= eIdx; fi++ {
					select {
					case <-stopCh:
						return
					default:
					}
					cfg = m.store.Get()
					targetW, targetH := an.Width, an.Height
					for _, d := range cfg.Devices {
						if d.ID == st.DeviceID && d.Width > 0 && d.Height > 0 {
							targetW, targetH = d.Width, d.Height
							break
						}
					}
					frameBuf := scaleRGBNearest(decoded[fi], an.Width, an.Height, targetW, targetH)
					m.dispatcher.SendFrameTo(frameBuf, targetW, targetH, "story:"+an.Name, cfg, st.DeviceID)

					select {
					case <-stopCh:
						return
					case <-time.After(frameDelay):
					}
				}

				if !st.KeepLastFrame {
					m.dispatcher.BlackoutTarget(m.store.Get(), st.DeviceID)
				}
				if st.Gap > 0 {
					select {
					case <-stopCh:
						return
					case <-time.After(time.Duration(st.Gap*50) * time.Millisecond):
					}
				}
			}
		}
	}()
}
