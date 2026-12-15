package server

import (
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"strings"
	"time"

	"wledsync/internal/config"
	"wledsync/internal/engine"
	"wledsync/internal/mqtt"
	"wledsync/internal/protocol"
	"wledsync/internal/wled"
)

// Server wires HTTP, REST API, WebSocket streaming, and static PWA assets.
type Server struct {
	store      *config.Store
	animStore  *config.AnimationStore
	dispatcher *protocol.Dispatcher
	manager    *engine.Manager
	wledClient *wled.Client
	audioSync  *wled.AudioSyncReceiver
	mqttClient *mqtt.Client
	collab     collabBoard
	webFS      fs.FS
	port       string
	httpsPort  string
	version    string
	mux        *http.ServeMux
}

// SetMQTTClient attaches the optional native MQTT 3.1.1 client for status & live reload.
func (s *Server) SetMQTTClient(mc *mqtt.Client) {
	s.mqttClient = mc
}

// New constructs the HTTP server handler.
func New(
	store *config.Store,
	animStore *config.AnimationStore,
	dispatcher *protocol.Dispatcher,
	mgr *engine.Manager,
	wledClient *wled.Client,
	audioSync *wled.AudioSyncReceiver,
	webFS fs.FS,
	port string,
	httpsPort string,
	version string,
) *Server {
	s := &Server{
		store:      store,
		animStore:  animStore,
		dispatcher: dispatcher,
		manager:    mgr,
		wledClient: wledClient,
		audioSync:  audioSync,
		webFS:      webFS,
		port:       port,
		httpsPort:  httpsPort,
		version:    version,
		mux:        http.NewServeMux(),
	}
	s.registerRoutes()
	engine.StartPetLifeDaemon(store)
	return s
}

// Handler returns the root http.Handler with CORS and security headers.
func (s *Server) Handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if r.Body != nil && !strings.HasPrefix(r.URL.Path, "/ws/") {
			limit := int64(16 << 20)
			if r.URL.Path == "/api/audio/upload" {
				limit = 64 << 20 // streamed directly to disk with 32 KB buffer
			}
			r.Body = http.MaxBytesReader(w, r.Body, limit)
		}
		s.mux.ServeHTTP(w, r)
	})
}

func (s *Server) registerRoutes() {
	// WebSocket real-time RGB frame stream
	s.mux.HandleFunc("/ws/stream", s.handleWSStream)

	// Configuration API
	s.mux.HandleFunc("/api/config", s.handleConfig)
	s.mux.HandleFunc("/api/matrix", s.handleMatrix)
	s.mux.HandleFunc("/api/mosaic", s.handleMosaic)
	s.mux.HandleFunc("/api/autodim", s.handleAutoDim)
	s.mux.HandleFunc("/api/backup", s.handleBackup)
	s.mux.HandleFunc("/api/restore", s.handleRestore)
	s.mux.HandleFunc("/api/devices", s.handleDevices)
	s.mux.HandleFunc("/api/devices/", s.handleDeviceByID)
	s.mux.HandleFunc("/api/presets", s.handlePresets)
	s.mux.HandleFunc("/api/presets/", s.handlePresetByID)

	// Telemetry & System Info
	s.mux.HandleFunc("/api/stats", s.handleStats)
	s.mux.HandleFunc("/api/preview/frame", s.handlePreviewFrame)
	s.mux.HandleFunc("/api/audiosync", s.handleAudioSync)
	s.mux.HandleFunc("/api/network", s.handleNetwork)
	s.mux.HandleFunc("/api/blackout", s.handleBlackout)

	// Server-side headless effects, Pixel Art animations, Clock/Weather, Notify, Playlist & Schedules
	s.mux.HandleFunc("/api/effect/start", s.handleEffectStart)
	s.mux.HandleFunc("/api/effect/stop", s.handleEffectStop)
	s.mux.HandleFunc("/api/effect/capture", s.handleEffectCapture)
	s.mux.HandleFunc("/api/autovj/start", s.handleAutoVJStart)
	s.mux.HandleFunc("/api/events", s.handleEvents)
	s.mux.HandleFunc("/api/clock/start", s.handleClockStart)
	s.mux.HandleFunc("/api/clock/style", s.handleClockStyle)
	s.mux.HandleFunc("/api/text/start", s.handleTextStart)
	s.mux.HandleFunc("/api/weather-window/start", s.handleWeatherWindowStart)
	s.mux.HandleFunc("/api/pet/start", s.handlePetStart)
	s.mux.HandleFunc("/api/pet/interact", s.handlePetInteract)
	s.mux.HandleFunc("/api/pet/recall", s.handlePetRecall)
	s.mux.HandleFunc("/api/pet/state", s.handlePetState)
	s.mux.HandleFunc("/api/zen/start", s.handleZenStart)
	s.mux.HandleFunc("/api/scoreboard", s.handleScoreboard)
	s.mux.HandleFunc("/api/launchpad", s.handleLaunchpad)
	s.mux.HandleFunc("/api/calibrate/raw", s.handleCalibrateRaw)
	s.mux.HandleFunc("/api/calibrate/pattern", s.handleCalibratePattern)
	s.mux.HandleFunc("/api/wled/ledmap/export", s.handleWLEDLedmapExport)
	s.mux.HandleFunc("/api/wled/matrix-cfg/push", s.handleWLEDMatrixCfgPush)
	s.mux.HandleFunc("/api/spatial/ripple", s.handleSpatialRipple)
	s.mux.HandleFunc("/api/spatial/effect", s.handleSpatialEffect)
	s.mux.HandleFunc("/api/breathing/start", s.handleBreathingStart)
	s.mux.HandleFunc("/api/sleep-timer", s.handleSleepTimer)
	s.mux.HandleFunc("/api/dice/roll", s.handleDiceRoll)
	s.mux.HandleFunc("/api/coin/flip", s.handleCoinFlip)
	s.mux.HandleFunc("/remote", s.handleRemotePage)
	s.mux.HandleFunc("/pad", s.handlePadPage)
	s.mux.HandleFunc("/api/pad/input", s.handlePadInput)
	s.mux.HandleFunc("/api/pad/events", s.handlePadEvents)
	s.mux.HandleFunc("/api/pad/state", s.handlePadState)
	s.mux.HandleFunc("/buzzer", s.handleBuzzerPage)
	s.mux.HandleFunc("/api/buzzer/state", s.handleBuzzerState)
	s.mux.HandleFunc("/api/buzzer/buzz", s.handleBuzzerBuzz)
	s.mux.HandleFunc("/api/buzzer/reset", s.handleBuzzerReset)
	s.mux.HandleFunc("/api/buzzer/score", s.handleBuzzerScore)
	s.mux.HandleFunc("/api/gradient1d/start", s.handleGradient1DStart)
	s.mux.HandleFunc("/api/wled/handover", s.handleWLEDHandover)
	s.mux.HandleFunc("/api/status-sign", s.handleStatusSign)
	s.mux.HandleFunc("/api/wheel/spin", s.handleWheelSpin)
	s.mux.HandleFunc("/api/singing/start", s.handleSingingStart)
	s.mux.HandleFunc("/api/singing/prop", s.handleSingingPropConfig)
	s.mux.HandleFunc("/api/singing/prop/start", s.handleSingingPropStart)
	s.mux.HandleFunc("/guest", s.handleGuestPage)
	s.mux.HandleFunc("/api/guest/action", s.handleGuestAction)

	// Sequencer Pro (xLights-like), Server Audio Hosting & HA / DLNA Wi-Fi Speakers
	s.mux.HandleFunc("/api/audio/upload", s.handleAudioUpload)
	s.mux.HandleFunc("/api/audio/analyze", s.handleAudioAnalyze)
	s.mux.HandleFunc("/api/audio/", s.handleAudioServe)
	s.mux.HandleFunc("/api/audio", s.handleAudioServe)
	s.mux.HandleFunc("/api/ha-config", s.handleHAConfig)
	s.mux.HandleFunc("/api/speakers", s.handleSpeakersList)
	s.mux.HandleFunc("/api/speakers/custom", s.handleCustomSpeakers)
	s.mux.HandleFunc("/api/speakers/custom/", s.handleCustomSpeakerByID)
	s.mux.HandleFunc("/api/speakers/play", s.handleSpeakerPlay)
	s.mux.HandleFunc("/api/speakers/stop", s.handleSpeakerStop)
	s.mux.HandleFunc("/api/sequences", s.handleSequences)
	s.mux.HandleFunc("/api/sequences/", s.handleSequenceByID)
	s.mux.HandleFunc("/api/sequences/play", s.handleSequencePlay)
	s.mux.HandleFunc("/api/lyrics/sync", s.handleLyricsSync)

	// Twinkly Native LAN Support (UDP 7777 RT v3 + Auto-Discovery + Layout Import + Power)
	s.mux.HandleFunc("/api/twinkly/discover", s.handleTwinklyDiscover)
	s.mux.HandleFunc("/api/twinkly/probe", s.handleTwinklyProbe)
	s.mux.HandleFunc("/api/twinkly/power", s.handleTwinklyPower)
	s.mux.HandleFunc("/api/twinkly/layout/import", s.handleTwinklyLayoutImport)

	// 3D Tree / Sculpture Painter Studio (Live preview + 24/7 physical-LED playback)
	s.mux.HandleFunc("/api/studio3d/frame", s.handleStudio3DFrame)
	s.mux.HandleFunc("/api/studio3d/play", s.handleStudio3DPlay)
	s.mux.HandleFunc("/api/macros", s.handleMacros)
	s.mux.HandleFunc("/api/macros/", s.handleMacroByID)
	s.mux.HandleFunc("/api/weather", s.handleWeather)
	s.mux.HandleFunc("/api/notify", s.handleNotify)
	s.mux.HandleFunc("/api/widget", s.handleWidget)
	s.mux.HandleFunc("/api/sparkline", s.handleSparkline)
	s.mux.HandleFunc("/api/nowplaying", s.handleNowPlaying)
	s.mux.HandleFunc("/api/countdown", s.handleCountdown)
	s.mux.HandleFunc("/api/pomodoro/start", s.handlePomodoroStart)
	s.mux.HandleFunc("/api/aqi/start", s.handleAQIStart)
	s.mux.HandleFunc("/api/sunrise/start", s.handleSunriseStart)
	s.mux.HandleFunc("/api/scenes", s.handleScenes)
	s.mux.HandleFunc("/api/scenes/", s.handleSceneByID)
	s.mux.HandleFunc("/api/scene/play/", s.handleScenePlay)
	s.mux.HandleFunc("/api/rooms", s.handleRooms)
	s.mux.HandleFunc("/api/rooms/", s.handleRoomByID)
	s.mux.HandleFunc("/api/uptime", s.handleUptime)
	s.mux.HandleFunc("/api/uptime/", s.handleUptimeByID)
	s.mux.HandleFunc("/api/rss/start", s.handleRSSStart)
	s.mux.HandleFunc("/api/crypto/start", s.handleCryptoStart)
	s.mux.HandleFunc("/api/collab/state", s.handleCollabState)
	s.mux.HandleFunc("/api/collab/pixel", s.handleCollabPixel)
	s.mux.HandleFunc("/api/collab/clear", s.handleCollabClear)
	s.mux.HandleFunc("/draw", s.handleCollabPage)
	s.mux.HandleFunc("/api/mqtt", s.handleMQTT)
	s.mux.HandleFunc("/api/playlist", s.handlePlaylist)
	s.mux.HandleFunc("/api/playlist/start", s.handlePlaylistStart)
	s.mux.HandleFunc("/api/playlist/stop", s.handlePlaylistStop)
	s.mux.HandleFunc("/api/schedules", s.handleSchedules)
	s.mux.HandleFunc("/api/storyboards", s.handleStoryboards)
	s.mux.HandleFunc("/api/storyboards/", s.handleStoryboardByID)
	s.mux.HandleFunc("/api/storyboard/play/", s.handleStoryboardPlay)
	s.mux.HandleFunc("/api/animations", s.handleAnimations)
	s.mux.HandleFunc("/api/animations/", s.handleAnimationByID)
	s.mux.HandleFunc("/api/animation/play/", s.handleAnimationPlay)
	s.mux.HandleFunc("/api/animation/relay/", s.handleAnimationRelay)

	// WLED discovery, native presets & offline flash upload proxy
	s.mux.HandleFunc("/api/wled/discover", s.handleWLEDDiscover)
	s.mux.HandleFunc("/api/wled/info", s.handleWLEDInfo)
	s.mux.HandleFunc("/api/wled/state", s.handleWLEDState)
	s.mux.HandleFunc("/api/wled/presets", s.handleWLEDPresets)
	s.mux.HandleFunc("/api/wled/preset/activate", s.handleWLEDPresetActivate)
	s.mux.HandleFunc("/api/wled/preset/save", s.handleWLEDPresetSave)
	s.mux.HandleFunc("/api/wled/preset/save-anim", s.handleWLEDPresetSaveAnim)
	s.mux.HandleFunc("/api/wled/preset/delete", s.handleWLEDPresetDelete)
	s.mux.HandleFunc("/api/wled/upload", s.handleWLEDUpload)

	// Dynamic PWA PNG icons (zero binary bloat in repo)
	s.mux.HandleFunc("/icons/icon-192.png", s.handleIconPNG(192))
	s.mux.HandleFunc("/icons/icon-512.png", s.handleIconPNG(512))

	// Static Web & Mobile PWA assets
	fileServer := http.FileServer(http.FS(s.webFS))
	s.mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/sw.js" {
			w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
			w.Header().Set("Service-Worker-Allowed", "/")
		} else if r.URL.Path == "/manifest.json" {
			w.Header().Set("Content-Type", "application/manifest+json")
		}
		fileServer.ServeHTTP(w, r)
	})
}

func (s *Server) handleWSStream(w http.ResponseWriter, r *http.Request) {
	ws, err := upgradeWebSocket(w, r)
	if err != nil {
		return
	}
	defer ws.Close()

	sourceName := r.URL.Query().Get("source")
	if sourceName == "" {
		sourceName = "web"
	}
	targetID := r.URL.Query().Get("target")

	// Stop autonomous engine for this target when a live browser stream connects
	s.manager.StopTarget(targetID)

	const maxFrameBytes = 4 * 1024 * 1024 // 4 MB safety cap
	for {
		op, payload, err := ws.ReadMessage(maxFrameBytes)
		if err != nil {
			return
		}
		if op == wsOpBinary && len(payload) >= 4 {
			width := int(binary.BigEndian.Uint16(payload[0:2]))
			height := int(binary.BigEndian.Uint16(payload[2:4]))
			rgb := payload[4:]
			if width > 0 && height > 0 && len(rgb) >= width*height*3 {
				cfg := s.store.Get()
				s.dispatcher.SendFrameTo(rgb, width, height, sourceName, cfg, targetID)
			}
		} else if op == wsOpText {
			var msg struct {
				Source string `json:"source"`
				Target string `json:"target"`
			}
			if json.Unmarshal(payload, &msg) == nil {
				if msg.Source != "" {
					sourceName = msg.Source
				}
				if msg.Target != "" {
					targetID = msg.Target
					s.manager.StopTarget(targetID)
				}
			}
		}
	}
}

func (s *Server) handleConfig(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, s.store.Get())
	case http.MethodPut:
		var cfg config.AppConfig
		if err := json.NewDecoder(r.Body).Decode(&cfg); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if err := s.store.Update(cfg); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		s.dispatcher.ClearAddrCache()
		writeJSON(w, http.StatusOK, s.store.Get())
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handleMatrix(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPut {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var m config.MatrixConfig
	if err := json.NewDecoder(r.Body).Decode(&m); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := s.store.UpdateMatrix(m); err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, s.store.Get().Matrix)
}

func (s *Server) handleDevices(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, s.store.Get().Devices)
	case http.MethodPost:
		var dev config.Device
		if err := json.NewDecoder(r.Body).Decode(&dev); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if dev.ID == "" {
			dev.ID = "dev-" + time.Now().Format("20060102150405.000")
		}
		if err := s.store.UpsertDevice(dev); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		s.dispatcher.ClearAddrCache()
		writeJSON(w, http.StatusOK, s.store.Get().Devices)
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handleDeviceByID(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimPrefix(r.URL.Path, "/api/devices/")
	if id == "" {
		writeError(w, http.StatusBadRequest, "missing device id")
		return
	}
	switch r.Method {
	case http.MethodPut:
		var dev config.Device
		if err := json.NewDecoder(r.Body).Decode(&dev); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		dev.ID = id
		if err := s.store.UpsertDevice(dev); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		s.dispatcher.ClearAddrCache()
		writeJSON(w, http.StatusOK, s.store.Get().Devices)
	case http.MethodDelete:
		if err := s.store.DeleteDevice(id); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		s.dispatcher.ClearAddrCache()
		writeJSON(w, http.StatusOK, s.store.Get().Devices)
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handlePresets(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, s.store.Get().Presets)
	case http.MethodPost:
		var p config.Preset
		if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if p.ID == "" {
			p.ID = "preset-" + time.Now().Format("20060102150405.000")
		}
		if err := s.store.UpsertPreset(p); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, s.store.Get().Presets)
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handlePresetByID(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimPrefix(r.URL.Path, "/api/presets/")
	if r.Method != http.MethodDelete || id == "" {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	if err := s.store.DeletePreset(id); err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, s.store.Get().Presets)
}

func (s *Server) handleStats(w http.ResponseWriter, r *http.Request) {
	var as wled.AudioSyncData
	if s.audioSync != nil {
		as = s.audioSync.Latest()
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"stream":        s.dispatcher.Stats(),
		"server":        s.manager.WallStatus(),
		"deviceEngines": s.manager.DeviceStatuses(),
		"audioSync":     as,
		"version":       s.version,
	})
}

func (s *Server) handlePreviewFrame(w http.ResponseWriter, r *http.Request) {
	target := r.URL.Query().Get("target")
	rgb, width, height, ok := s.dispatcher.LastFrame(target)
	if !ok {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	out := make([]byte, 4+len(rgb))
	binary.BigEndian.PutUint16(out[0:2], uint16(width))
	binary.BigEndian.PutUint16(out[2:4], uint16(height))
	copy(out[4:], rgb)
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(out)
}

func (s *Server) handleAudioSync(w http.ResponseWriter, r *http.Request) {
	if s.audioSync == nil {
		writeJSON(w, http.StatusOK, wled.AudioSyncData{})
		return
	}
	writeJSON(w, http.StatusOK, s.audioSync.Latest())
}

func (s *Server) handleNetwork(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"ips":       wled.LocalIPs(),
		"port":      s.port,
		"httpsPort": s.httpsPort,
	})
}

func (s *Server) handleBlackout(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	target := r.URL.Query().Get("target")
	s.manager.StopTarget(target)
	s.dispatcher.BlackoutTarget(s.store.Get(), target)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleEffectStart(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Effect string         `json:"effect"`
		Params map[string]any `json:"params"`
		Target string         `json:"target"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if body.Effect == "" {
		body.Effect = "plasma"
	}
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	eng := s.manager.TargetForStart(target)
	eng.Start(body.Effect, body.Params)
	writeJSON(w, http.StatusOK, eng.Status())
}

func (s *Server) handleEffectStop(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	target := r.URL.Query().Get("target")
	s.manager.StopTarget(target)
	writeJSON(w, http.StatusOK, s.manager.WallStatus())
}

func (s *Server) handleAnimations(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, s.animStore.List())
	case http.MethodPost:
		var anim config.Animation
		if err := json.NewDecoder(r.Body).Decode(&anim); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if anim.ID == "" {
			anim.ID = "anim-" + time.Now().Format("20060102150405.000")
		}
		if anim.Name == "" {
			anim.Name = "Animation"
		}
		if err := s.animStore.Upsert(anim); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, anim)
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handleAnimationByID(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimPrefix(r.URL.Path, "/api/animations/")
	if id == "" {
		writeError(w, http.StatusBadRequest, "missing animation id")
		return
	}
	switch r.Method {
	case http.MethodGet:
		anim, ok := s.animStore.Get(id)
		if !ok {
			writeError(w, http.StatusNotFound, "animation not found")
			return
		}
		writeJSON(w, http.StatusOK, anim)
	case http.MethodPut:
		var anim config.Animation
		if err := json.NewDecoder(r.Body).Decode(&anim); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		anim.ID = id
		if err := s.animStore.Upsert(anim); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, anim)
	case http.MethodDelete:
		if err := s.animStore.Delete(id); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handleAnimationPlay(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	id := strings.TrimPrefix(r.URL.Path, "/api/animation/play/")
	anim, ok := s.animStore.Get(id)
	if !ok {
		writeError(w, http.StatusNotFound, "animation not found")
		return
	}
	target := r.URL.Query().Get("target")
	eng := s.manager.TargetForStart(target)
	eng.StartAnimation(anim)
	writeJSON(w, http.StatusOK, eng.Status())
}

func (s *Server) handleAnimationRelay(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	id := strings.TrimPrefix(r.URL.Path, "/api/animation/relay/")
	anim, ok := s.animStore.Get(id)
	if !ok {
		writeError(w, http.StatusNotFound, "animation not found")
		return
	}
	var body struct {
		Gap   int                `json:"gap"`
		Speed float64            `json:"speed"`
		Steps []engine.RelayStep `json:"steps"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	s.manager.StartRelayAnimation(anim, s.animStore, body.Gap, body.Speed, body.Steps)
	writeJSON(w, http.StatusOK, s.manager.WallStatus())
}

func (s *Server) handleClockStart(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Color  string `json:"color"`
		Target string `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	eng := s.manager.TargetForStart(target)
	eng.StartClockWeather(body.Color)
	writeJSON(w, http.StatusOK, eng.Status())
}

func (s *Server) handleWeather(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, s.store.Get().Weather)
	case http.MethodPut:
		var wc config.WeatherConfig
		if err := json.NewDecoder(r.Body).Decode(&wc); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if err := s.store.UpdateWeather(wc); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, s.store.Get().Weather)
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handleNotify(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Text     string `json:"text"`
		Color    string `json:"color"`
		Duration int    `json:"duration"`
		Target   string `json:"target"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if strings.TrimSpace(body.Text) == "" {
		writeError(w, http.StatusBadRequest, "missing text")
		return
	}
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	eng := s.manager.TargetForStart(target)
	eng.Notify(body.Text, body.Color, body.Duration)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handlePlaylist(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, s.store.Get().ServerPlaylist)
	case http.MethodPut:
		var items []config.PlaylistItem
		if err := json.NewDecoder(r.Body).Decode(&items); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if err := s.store.UpdateServerPlaylist(items); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, s.store.Get().ServerPlaylist)
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handlePlaylistStart(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	items := s.store.Get().ServerPlaylist
	if len(items) == 0 {
		writeError(w, http.StatusBadRequest, "playlist is empty")
		return
	}
	target := r.URL.Query().Get("target")
	eng := s.manager.TargetForStart(target)
	eng.StartServerPlaylist(items, s.animStore)
	writeJSON(w, http.StatusOK, eng.Status())
}

func (s *Server) handlePlaylistStop(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	target := r.URL.Query().Get("target")
	s.manager.StopTarget(target)
	writeJSON(w, http.StatusOK, s.manager.WallStatus())
}

func (s *Server) handleSchedules(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, s.store.Get().Schedules)
	case http.MethodPut:
		var rules []config.ScheduleRule
		if err := json.NewDecoder(r.Body).Decode(&rules); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if err := s.store.UpdateSchedules(rules); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, s.store.Get().Schedules)
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handleWidget(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Label  string `json:"label"`
		Value  string `json:"value"`
		Color  string `json:"color"`
		Target string `json:"target"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	eng := s.manager.TargetForStart(target)
	eng.StartWidget(body.Label, body.Value, body.Color)
	writeJSON(w, http.StatusOK, eng.Status())
}

func (s *Server) handleCountdown(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Title      string `json:"title"`
		Seconds    int    `json:"seconds"`
		TargetDate string `json:"targetDate"`
		Color      string `json:"color"`
		Target     string `json:"target"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	eng := s.manager.TargetForStart(target)
	eng.StartCountdown(body.Title, body.Seconds, body.TargetDate, body.Color)
	writeJSON(w, http.StatusOK, eng.Status())
}

func (s *Server) handleStoryboards(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, s.store.Get().Storyboards)
	case http.MethodPost:
		var sb config.SavedStoryboard
		if err := json.NewDecoder(r.Body).Decode(&sb); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if sb.ID == "" {
			sb.ID = "sb-" + time.Now().Format("20060102150405.000")
		}
		if sb.Name == "" {
			sb.Name = "Storyboard"
		}
		if err := s.store.UpsertStoryboard(sb); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, sb)
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handleStoryboardByID(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimPrefix(r.URL.Path, "/api/storyboards/")
	if r.Method != http.MethodDelete || id == "" {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	if err := s.store.DeleteStoryboard(id); err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, s.store.Get().Storyboards)
}

func (s *Server) handleStoryboardPlay(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	id := strings.TrimPrefix(r.URL.Path, "/api/storyboard/play/")
	for _, sb := range s.store.Get().Storyboards {
		if sb.ID == id {
			anim, _ := s.animStore.Get(sb.AnimationID)
			steps := make([]engine.RelayStep, len(sb.Steps))
			for i, st := range sb.Steps {
				steps[i] = engine.RelayStep{
					DeviceID:      st.DeviceID,
					AnimationID:   st.AnimationID,
					StartFrame:    st.StartFrame,
					EndFrame:      st.EndFrame,
					Direction:     st.Direction,
					Gap:           st.Gap,
					KeepLastFrame: st.KeepLastFrame,
				}
			}
			s.manager.StartRelayAnimation(anim, s.animStore, 0, sb.Speed, steps)
			writeJSON(w, http.StatusOK, s.manager.WallStatus())
			return
		}
	}
	writeError(w, http.StatusNotFound, "storyboard not found")
}

func (s *Server) handleWLEDDiscover(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	subnet := r.URL.Query().Get("subnet")
	devices := s.wledClient.Discover(ctx, subnet)
	writeJSON(w, http.StatusOK, devices)
}

func (s *Server) handleWLEDInfo(w http.ResponseWriter, r *http.Request) {
	host := r.URL.Query().Get("host")
	if host == "" {
		writeError(w, http.StatusBadRequest, "missing host parameter")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	info, err := s.wledClient.GetInfo(ctx, host)
	if err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, info)
}

func (s *Server) handleWLEDState(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	host := r.URL.Query().Get("host")
	if host == "" {
		writeError(w, http.StatusBadRequest, "missing host parameter")
		return
	}
	var st wled.StateRequest
	if err := json.NewDecoder(r.Body).Decode(&st); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	if err := s.wledClient.SetState(ctx, host, st); err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleWLEDPresets(w http.ResponseWriter, r *http.Request) {
	host := r.URL.Query().Get("host")
	if host == "" {
		writeError(w, http.StatusBadRequest, "missing host")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()
	presets, err := s.wledClient.GetPresets(ctx, host)
	if err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, presets)
}

func (s *Server) handleWLEDPresetActivate(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	host := r.URL.Query().Get("host")
	var body struct {
		PS int `json:"ps"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || host == "" {
		writeError(w, http.StatusBadRequest, "invalid request")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()
	if err := s.wledClient.ActivatePreset(ctx, host, body.PS); err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleWLEDPresetSave(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	host := r.URL.Query().Get("host")
	var body struct {
		Slot   int      `json:"slot"`
		Name   string   `json:"name"`
		Pixels []string `json:"pixels"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || host == "" || len(body.Pixels) == 0 {
		writeError(w, http.StatusBadRequest, "invalid preset payload")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	if err := s.wledClient.SavePixelPreset(ctx, host, body.Slot, body.Name, body.Pixels); err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleWLEDPresetSaveAnim(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	host := r.URL.Query().Get("host")
	var body struct {
		Slot   int        `json:"slot"`
		Name   string     `json:"name"`
		FPS    int        `json:"fps"`
		Frames [][]string `json:"frames"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || host == "" || len(body.Frames) == 0 {
		writeError(w, http.StatusBadRequest, "invalid animation preset payload")
		return
	}
	if body.Slot < 1 || body.Slot > 220 {
		body.Slot = 100
	}
	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()
	saved, err := s.wledClient.SaveAnimationPlaylist(ctx, host, body.Slot, body.Name, body.FPS, body.Frames)
	if err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":           true,
		"playlistSlot": body.Slot,
		"savedFrames":  saved,
	})
}

func (s *Server) handleWLEDPresetDelete(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	host := r.URL.Query().Get("host")
	var body struct {
		Slot  int `json:"slot"`
		Count int `json:"count"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || host == "" || body.Slot < 1 {
		writeError(w, http.StatusBadRequest, "invalid delete payload")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	if err := s.wledClient.DeletePresetsRange(ctx, host, body.Slot, body.Count); err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleMosaic(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Positions []config.MosaicPosition `json:"positions"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := s.store.ApplyMosaic(body.Positions); err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, s.store.Get())
}

func (s *Server) handleAutoDim(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, s.store.Get().AutoDim)
	case http.MethodPut, http.MethodPost:
		var ad config.AutoDimConfig
		if err := json.NewDecoder(r.Body).Decode(&ad); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if err := s.store.UpdateAutoDim(ad); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, s.store.Get().AutoDim)
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handleBackup(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	payload := map[string]any{
		"version":    1,
		"exportedAt": time.Now().Format(time.RFC3339),
		"config":     s.store.Get(),
		"animations": s.animStore.List(),
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="wled-studio-backup.json"`)
	_ = json.NewEncoder(w).Encode(payload)
}

func (s *Server) handleRestore(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var payload struct {
		Config     config.AppConfig   `json:"config"`
		Animations []config.Animation `json:"animations"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 20*1024*1024)).Decode(&payload); err != nil {
		writeError(w, http.StatusBadRequest, "invalid backup file: "+err.Error())
		return
	}
	if err := s.store.ReplaceAll(payload.Config); err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	for _, anim := range payload.Animations {
		_ = s.animStore.Upsert(anim)
	}
	s.dispatcher.ClearAddrCache()
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":         true,
		"animations": len(payload.Animations),
	})
}

func (s *Server) handlePomodoroStart(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		WorkMin  int `json:"workMin"`
		BreakMin int `json:"breakMin"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := r.URL.Query().Get("target")
	s.manager.TargetForStart(target).StartPomodoro(body.WorkMin, body.BreakMin)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleAQIStart(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	target := r.URL.Query().Get("target")
	s.manager.TargetForStart(target).StartAirQuality()
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleSunriseStart(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		DurationMin int `json:"durationMin"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := r.URL.Query().Get("target")
	s.manager.TargetForStart(target).StartSunrise(body.DurationMin)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleEffectCapture(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Effect string         `json:"effect"`
		Width  int            `json:"width"`
		Height int            `json:"height"`
		Count  int            `json:"count"`
		Params map[string]any `json:"params"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Effect == "" {
		writeError(w, http.StatusBadRequest, "missing effect")
		return
	}
	frames := engine.CaptureEffectFrames(body.Effect, body.Width, body.Height, body.Count, body.Params)
	writeJSON(w, http.StatusOK, map[string]any{
		"effect": body.Effect,
		"width":  body.Width,
		"height": body.Height,
		"frames": frames,
	})
}

func (s *Server) handleSparkline(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Label  string    `json:"label"`
		Values []float64 `json:"values"`
		Color  string    `json:"color"`
		Target string    `json:"target"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	s.manager.TargetForStart(target).StartSparkline(body.Label, body.Values, body.Color)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleNowPlaying(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Title    string `json:"title"`
		Artist   string `json:"artist"`
		ImageURL string `json:"imageUrl"`
		Target   string `json:"target"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	s.manager.TargetForStart(target).StartNowPlaying(body.Title, body.Artist, body.ImageURL)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleScenes(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, s.store.Get().Scenes)
	case http.MethodPost:
		var sc config.Scene
		if err := json.NewDecoder(r.Body).Decode(&sc); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if sc.ID == "" {
			sc.ID = fmt.Sprintf("scene-%d", time.Now().UnixMilli())
		}
		if sc.Name == "" {
			sc.Name = "Ma Scène"
		}
		if err := s.store.UpsertScene(sc); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, sc)
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handleSceneByID(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimPrefix(r.URL.Path, "/api/scenes/")
	if id == "" {
		writeError(w, http.StatusBadRequest, "missing scene id")
		return
	}
	if r.Method == http.MethodDelete {
		if err := s.store.DeleteScene(id); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}
	writeError(w, http.StatusMethodNotAllowed, "method not allowed")
}

func (s *Server) handleScenePlay(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	id := strings.TrimPrefix(r.URL.Path, "/api/scene/play/")
	for _, sc := range s.store.Get().Scenes {
		if sc.ID == id {
			s.manager.StartScene(sc, s.animStore)
			writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
			return
		}
	}
	writeError(w, http.StatusNotFound, "scene not found")
}

func (s *Server) handleMQTT(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		cfg := s.store.Get().MQTT
		out := map[string]any{
			"enabled":     cfg.Enabled,
			"broker":      cfg.Broker,
			"username":    cfg.Username,
			"topicPrefix": cfg.TopicPrefix,
			"connected":   false,
			"lastError":   "",
		}
		if s.mqttClient != nil {
			st := s.mqttClient.Status()
			out["connected"] = st["connected"]
			out["lastError"] = st["lastError"]
		}
		writeJSON(w, http.StatusOK, out)
	case http.MethodPut, http.MethodPost:
		var m config.MQTTConfig
		if err := json.NewDecoder(r.Body).Decode(&m); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		// Keep existing password if left blank on update
		if m.Password == "" {
			m.Password = s.store.Get().MQTT.Password
		}
		if err := s.store.UpdateMQTT(m); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if s.mqttClient != nil {
			s.mqttClient.Reload()
		}
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handleRSSStart(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		URL    string `json:"url"`
		Color  string `json:"color"`
		Target string `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	s.manager.TargetForStart(target).StartRSSTicker(body.URL, body.Color)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleCryptoStart(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Coins  string `json:"coins"`
		Target string `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	s.manager.TargetForStart(target).StartCryptoTicker(body.Coins)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleRooms(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, s.store.Get().Rooms)
	case http.MethodPost:
		var rm config.Room
		if err := json.NewDecoder(r.Body).Decode(&rm); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if rm.ID == "" {
			rm.ID = fmt.Sprintf("room-%d", time.Now().UnixMilli())
		}
		if rm.Name == "" {
			rm.Name = "Pièce"
		}
		if err := s.store.UpsertRoom(rm); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, rm)
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handleRoomByID(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimPrefix(r.URL.Path, "/api/rooms/")
	if r.Method == http.MethodDelete && id != "" {
		_ = s.store.DeleteRoom(id)
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}
	writeError(w, http.StatusMethodNotAllowed, "method not allowed")
}

func (s *Server) handleUptime(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, map[string]any{
			"checks":   s.store.Get().UptimeChecks,
			"statuses": engine.UptimeStatuses(),
		})
	case http.MethodPost:
		var u config.UptimeCheck
		if err := json.NewDecoder(r.Body).Decode(&u); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if u.ID == "" {
			u.ID = fmt.Sprintf("up-%d", time.Now().UnixMilli())
		}
		u.Enabled = true
		if err := s.store.UpsertUptimeCheck(u); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, u)
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handleUptimeByID(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimPrefix(r.URL.Path, "/api/uptime/")
	if r.Method == http.MethodDelete && id != "" {
		_ = s.store.DeleteUptimeCheck(id)
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}
	writeError(w, http.StatusMethodNotAllowed, "method not allowed")
}

func (s *Server) handleAutoVJStart(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		IntervalSec int    `json:"intervalSec"`
		Target      string `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	s.manager.TargetForStart(target).StartAutoVJ(body.IntervalSec, s.animStore)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleEvents(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, engine.GetEvents())
}

func (s *Server) handleClockStyle(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Style  string `json:"style"`
		Color  string `json:"color"`
		Target string `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	s.manager.TargetForStart(target).StartClockStyle(body.Style, body.Color)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleWeatherWindowStart(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	target := r.URL.Query().Get("target")
	s.manager.TargetForStart(target).StartWeatherWindow()
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handlePetStart(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Species string `json:"species"`
		Target  string `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	if engine.GetPetState().Species == "" {
		writeError(w, http.StatusConflict, "Aucun compagnon actif : faites d'abord éclore un œuf !")
		return
	}
	s.manager.TargetForStart(target).StartPet(body.Species)
	writeJSON(w, http.StatusOK, engine.GetPetState())
}

func (s *Server) handlePetInteract(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Action  string `json:"action"`
		Species string `json:"species"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	if body.Action == "revive" && engine.GetPetState().Alive {
		writeError(w, http.StatusConflict, "votre Tamagotchi est encore vivant : impossible d'éclore un nouvel œuf")
		return
	}
	st := engine.InteractPet(body.Action, body.Species)
	if body.Action == "revive" && st.Alive {
		_ = s.store.UnlockTamadex(config.TamadexEntry{
			Key:     st.Species + ":" + st.Rarity,
			Species: st.Species,
			Rarity:  st.Rarity,
			Variant: st.Variant,
			FoundAt: time.Now().Format("02/01 15:04"),
		})
	}
	writeJSON(w, http.StatusOK, st)
}

func (s *Server) handlePetRecall(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Species string `json:"species"`
		Rarity  string `json:"rarity"`
		Variant string `json:"variant"`
		Target  string `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	s.manager.TargetForStart(target).StartPetRecall(body.Species, body.Rarity, body.Variant)
	writeJSON(w, http.StatusOK, engine.GetPetState())
}

func (s *Server) handleZenStart(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Mode   string `json:"mode"`
		Target string `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	eng := s.manager.TargetForStart(target)
	switch body.Mode {
	case "aurora":
		eng.StartAurora()
	case "fireworks":
		eng.StartFireworks()
	default:
		eng.StartAquarium()
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleScoreboard(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		NameA  string `json:"nameA"`
		NameB  string `json:"nameB"`
		ScoreA int    `json:"scoreA"`
		ScoreB int    `json:"scoreB"`
		ColorA string `json:"colorA"`
		ColorB string `json:"colorB"`
		Target string `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	s.manager.TargetForStart(target).StartScoreboard(body.NameA, body.NameB, body.ScoreA, body.ScoreB, body.ColorA, body.ColorB)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleLaunchpad(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Pad    string `json:"pad"`
		Color  string `json:"color"`
		Target string `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	s.manager.TargetForStart(target).TriggerLaunchpad(body.Pad, body.Color)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleCalibrateRaw(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		DeviceID string `json:"deviceId"`
		Mode     string `json:"mode"`    // "dark" | "all" | "channel" | "led" | "graybit" | "statusmap"
		Channel  int    `json:"channel"` // 0, 1, 2
		Index    int    `json:"index"`   // single LED index
		Bit      int    `json:"bit"`     // Gray-code bit index
		Level    int    `json:"level"`   // 0..255 (default 65 to avoid camera bloom)
		States   []int  `json:"states"`  // for "statusmap": 2=green(ok), 1=orange(near/estimated), 0=red(missing)
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	cfg := s.store.Get()
	var dev *config.Device
	for i := range cfg.Devices {
		if cfg.Devices[i].ID == body.DeviceID {
			dev = &cfg.Devices[i]
			break
		}
	}
	if dev == nil {
		writeError(w, http.StatusNotFound, "device not found")
		return
	}
	s.manager.StopTarget(dev.ID)
	s.manager.StopTarget("all")

	n := dev.Width * dev.Height
	if n <= 0 {
		n = 64
	}
	lvl := byte(65)
	if body.Level > 0 && body.Level <= 255 {
		lvl = byte(body.Level)
	}
	raw := make([]byte, n*3)

	switch body.Mode {
	case "all":
		for i := 0; i < n; i++ {
			o := i * 3
			raw[o], raw[o+1], raw[o+2] = lvl, lvl, lvl
		}
	case "channel":
		ch := body.Channel
		if ch < 0 || ch > 2 {
			ch = 0
		}
		for i := 0; i < n; i++ {
			raw[i*3+ch] = lvl
		}
	case "led":
		if body.Index >= 0 && body.Index < n {
			o := body.Index * 3
			raw[o], raw[o+1], raw[o+2] = lvl, lvl, lvl
		}
	case "graybit":
		for i := 0; i < n; i++ {
			gray := i ^ (i >> 1)
			if (gray>>body.Bit)&1 == 1 {
				o := i * 3
				raw[o], raw[o+1], raw[o+2] = lvl, lvl, lvl
			}
		}
	case "statusmap":
		// Twinkly-style physical LED visual feedback: 2=Green (confirmed), 1=Orange (estimated), 0=Red (missing)
		for i := 0; i < n && i < len(body.States); i++ {
			o := i * 3
			switch body.States[i] {
			case 2: // Green
				raw[o], raw[o+1], raw[o+2] = 0, 190, 35
			case 1: // Orange
				raw[o], raw[o+1], raw[o+2] = 225, 105, 0
			default: // Red
				raw[o], raw[o+1], raw[o+2] = 220, 15, 15
			}
		}
	}
	if err := s.dispatcher.SendRawPhysical(raw, *dev); err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleCalibratePattern(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		DeviceID string `json:"deviceId"`
		Pattern  string `json:"pattern"` // "colorbars" | "white" | "gray" | "rgb"
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	cfg := s.store.Get()
	var dev *config.Device
	for i := range cfg.Devices {
		if cfg.Devices[i].ID == body.DeviceID {
			dev = &cfg.Devices[i]
			break
		}
	}
	if dev == nil {
		writeError(w, http.StatusNotFound, "device not found")
		return
	}
	s.manager.StopTarget(dev.ID)
	s.manager.StopTarget("all")

	dw, dh := dev.Width, dev.Height
	if dw <= 0 || dh <= 0 {
		dw, dh = 16, 16
	}
	buf := make([]byte, dw*dh*3)
	for y := 0; y < dh; y++ {
		for x := 0; x < dw; x++ {
			var rC, gC, bC byte
			switch body.Pattern {
			case "white":
				rC, gC, bC = 255, 255, 255
			case "gray":
				rC, gC, bC = 128, 128, 128
			case "rgb":
				sec := (x * 3) / dw
				if sec == 0 {
					rC = 255
				} else if sec == 1 {
					gC = 255
				} else {
					bC = 255
				}
			default: // "colorbars": White, Gray, Red, Green, Blue, Warm Orange
				sec := (x * 6) / dw
				switch sec {
				case 0:
					rC, gC, bC = 255, 255, 255
				case 1:
					rC, gC, bC = 128, 128, 128
				case 2:
					rC = 255
				case 3:
					gC = 255
				case 4:
					bC = 255
				default:
					rC, gC, bC = 255, 160, 60
				}
			}
			o := (y*dw + x) * 3
			buf[o], buf[o+1], buf[o+2] = rC, gC, bC
		}
	}
	s.dispatcher.SendFrameTo(buf, dw, dh, "calibrate", cfg, dev.ID)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleWLEDLedmapExport(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	devID := r.URL.Query().Get("deviceId")
	cfg := s.store.Get()
	var dev *config.Device
	for i := range cfg.Devices {
		if cfg.Devices[i].ID == devID {
			dev = &cfg.Devices[i]
			break
		}
	}
	if dev == nil || dev.Host == "" {
		writeError(w, http.StatusNotFound, "device not found")
		return
	}
	dw, dh := dev.Width, dev.Height
	if dw <= 0 || dh <= 0 {
		dw, dh = 16, 16
	}
	grid := make([]int, dw*dh)
	for i := range grid {
		grid[i] = -1
	}
	if len(dev.CustomMap) >= 2 {
		n := len(dev.CustomMap) / 2
		for i := 0; i < n; i++ {
			gx := (dev.CustomMap[i*2] * dw) / 1001
			gy := (dev.CustomMap[i*2+1] * dh) / 1001
			if gx >= 0 && gx < dw && gy >= 0 && gy < dh {
				grid[gy*dw+gx] = i
			}
		}
	} else {
		for i := range grid {
			grid[i] = i
		}
	}
	ledmap, _ := json.Marshal(map[string]any{
		"n":      "WLED Studio",
		"width":  dw,
		"height": dh,
		"map":    grid,
	})
	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	if err := s.wledClient.UploadFile(ctx, dev.Host, "/ledmap.json", ledmap); err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleSpatialRipple(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		NX     float64 `json:"nx"`
		NY     float64 `json:"ny"`
		Color  string  `json:"color"`
		Target string  `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	s.manager.TargetForStart(target).TriggerSpatialRipple(body.NX, body.NY, body.Color)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleSpatialEffect(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Mode     string `json:"mode"`
		TreeStar bool   `json:"treeStar"`
		Target   string `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	s.manager.TargetForStart(target).StartSpatialEffect(body.Mode, body.TreeStar)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleBreathingStart(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Inhale int    `json:"inhale"`
		Exhale int    `json:"exhale"`
		Target string `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	s.manager.TargetForStart(target).StartBreathing(body.Inhale, body.Exhale)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleSleepTimer(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Minutes int `json:"minutes"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	s.manager.StartSleepTimer(body.Minutes)
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "minutes": body.Minutes})
}

func (s *Server) handleDiceRoll(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	target := r.URL.Query().Get("target")
	res := s.manager.TargetForStart(target).StartDiceRoll()
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "result": res})
}

func (s *Server) handleCoinFlip(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	target := r.URL.Query().Get("target")
	res := s.manager.TargetForStart(target).StartCoinFlip()
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "result": res})
}

func (s *Server) handlePetState(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, engine.GetPetState())
}

func (s *Server) handleGradient1DStart(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var body struct {
		Colors []string `json:"colors"`
		Motion string   `json:"motion"`
		Speed  float64  `json:"speed"`
		Target string   `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	s.manager.TargetForStart(target).StartGradient1D(body.Colors, body.Motion, body.Speed)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleWLEDHandover(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	target := r.URL.Query().Get("target")
	if target == "" || target == "all" {
		s.manager.StopAll()
	} else {
		s.manager.StopTarget(target)
	}
	cfg := s.store.Get()
	roomSet := map[string]bool{}
	if strings.HasPrefix(target, "room:") {
		roomID := strings.TrimPrefix(target, "room:")
		for _, rm := range cfg.Rooms {
			if rm.ID == roomID {
				for _, did := range rm.DeviceIDs {
					roomSet[did] = true
				}
				break
			}
		}
	}
	on := true
	handed := 0
	for _, dev := range cfg.Devices {
		if !dev.Enabled || dev.Host == "" {
			continue
		}
		if strings.HasPrefix(target, "room:") {
			if !roomSet[dev.ID] {
				continue
			}
		} else if target != "" && target != "all" && dev.ID != target {
			continue
		}
		ctx, cancel := context.WithTimeout(r.Context(), 1500*time.Millisecond)
		_ = s.wledClient.SetState(ctx, dev.Host, wled.StateRequest{On: &on})
		cancel()
		handed++
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "handedOver": handed})
}

func (s *Server) handleTextStart(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	var body struct {
		Text   string  `json:"text"`
		Color  string  `json:"color"`
		Bg     string  `json:"bg"`
		Speed  float64 `json:"speed"`
		Target string  `json:"target"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	s.manager.TargetForStart(target).StartText(body.Text, body.Color, body.Bg, body.Speed)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleTwinklyLayoutImport(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	devID := strings.TrimSpace(r.URL.Query().Get("deviceId"))
	cfg := s.store.Get()
	var dev *config.Device
	for i := range cfg.Devices {
		if cfg.Devices[i].ID == devID {
			d := cfg.Devices[i]
			dev = &d
			break
		}
	}
	if dev == nil || dev.Host == "" {
		writeError(w, http.StatusNotFound, "device not found")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 6*time.Second)
	defer cancel()
	cm2d, cm3d, is3d, err := protocol.TwinklyFetchLayout3D(ctx, dev.Host)
	if err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	dev.CustomMap = cm2d
	dev.CustomMap3D = cm3d
	if err := s.store.UpsertDevice(*dev); err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":    true,
		"count": len(cm3d) / 3,
		"is3d":  is3d,
	})
}

func (s *Server) handleStudio3DFrame(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var body struct {
		DeviceID string `json:"deviceId"`
		RGB      string `json:"rgb"` // base64 raw RGB bytes (N * 3)
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	raw, err := base64.StdEncoding.DecodeString(body.RGB)
	if err != nil || len(raw) < 3 {
		writeError(w, http.StatusBadRequest, "invalid rgb payload")
		return
	}
	cfg := s.store.Get()
	for _, d := range cfg.Devices {
		if d.ID == body.DeviceID {
			s.manager.StopTarget(d.ID)
			if err := s.dispatcher.SendRawPhysical(raw, d); err != nil {
				writeError(w, http.StatusBadGateway, err.Error())
				return
			}
			writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
			return
		}
	}
	writeError(w, http.StatusNotFound, "device not found")
}

func (s *Server) handleStudio3DPlay(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var body struct {
		DeviceID string   `json:"deviceId"`
		Name     string   `json:"name"`
		FPS      float64  `json:"fps"`
		Frames   []string `json:"frames"` // base64 raw RGB frames
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	cfg := s.store.Get()
	for _, d := range cfg.Devices {
		if d.ID == body.DeviceID {
			s.manager.TargetForStart(d.ID).StartPhysicalAnimation(body.Name, d, body.Frames, body.FPS)
			writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
			return
		}
	}
	writeError(w, http.StatusNotFound, "device not found")
}

func (s *Server) handleTwinklyDiscover(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
	defer cancel()
	found := protocol.TwinklyDiscover(ctx)
	writeJSON(w, http.StatusOK, found)
}

func (s *Server) handleTwinklyProbe(w http.ResponseWriter, r *http.Request) {
	host := strings.TrimSpace(r.URL.Query().Get("host"))
	if host == "" {
		writeError(w, http.StatusBadRequest, "missing host")
		return
	}
	includeLayout := r.URL.Query().Get("layout") != "0"
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	info, err := protocol.TwinklyProbe(ctx, host, includeLayout)
	if err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, info)
}

func (s *Server) handleTwinklyPower(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	host := strings.TrimSpace(r.URL.Query().Get("host"))
	if host == "" {
		writeError(w, http.StatusBadRequest, "missing host")
		return
	}
	var body struct {
		On   bool   `json:"on"`
		Mode string `json:"mode"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	mode := body.Mode
	if mode == "" {
		if body.On {
			mode = "movie"
		} else {
			mode = "off"
		}
	}
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()
	if err := protocol.TwinklySetMode(ctx, host, mode); err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "mode": mode})
}

func (s *Server) handleWLEDMatrixCfgPush(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	devID := r.URL.Query().Get("deviceId")
	cfg := s.store.Get()
	var dev *config.Device
	for i := range cfg.Devices {
		if cfg.Devices[i].ID == devID {
			dev = &cfg.Devices[i]
			break
		}
	}
	if dev == nil || dev.Host == "" {
		writeError(w, http.StatusNotFound, "device not found")
		return
	}
	dw, dh := dev.Width, dev.Height
	if dw <= 0 || dh <= 0 {
		dw, dh = 16, 16
	}

	var body struct {
		Panels []wled.MatrixPanel `json:"panels"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)

	panels := body.Panels
	if len(panels) == 0 {
		panels = []wled.MatrixPanel{
			{
				B: dev.FlipY,
				R: dev.FlipX,
				V: dev.SerpentineDir == "vertical",
				S: dev.Serpentine,
				X: 0,
				Y: 0,
				W: dw,
				H: dh,
			},
		}
	}

	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	if err := s.wledClient.PushMatrixConfig(ctx, dev.Host, panels); err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":     true,
		"mpc":    len(panels),
		"panels": panels,
	})
}

func (s *Server) handleSingingStart(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var body struct {
		Character string  `json:"character"` // tree | bulb | snowman | pumpkin
		Text      string  `json:"text"`
		Color     string  `json:"color"`
		Reactive  bool    `json:"reactive"`
		Speed     float64 `json:"speed"`
		Target    string  `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	s.manager.TargetForStart(target).StartSingingFace(body.Character, body.Text, body.Color, body.Reactive, body.Speed)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleSingingPropConfig(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, s.store.Get().SingingProp)
	case http.MethodPut, http.MethodPost:
		var p config.SingingPropConfig
		if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if err := s.store.UpdateSingingProp(p); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, p)
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handleSingingPropStart(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var body struct {
		Prop     *config.SingingPropConfig `json:"prop"`
		Text     string                    `json:"text"`
		Reactive bool                      `json:"reactive"`
		Speed    float64                   `json:"speed"`
		Target   string                    `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	prop := s.store.Get().SingingProp
	if body.Prop != nil {
		prop = *body.Prop
	}
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	s.manager.TargetForStart(target).StartSingingProp(prop, body.Text, body.Reactive, body.Speed)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleStatusSign(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var body struct {
		Status string `json:"status"`
		Target string `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	s.manager.TargetForStart(target).StartStatusSign(body.Status)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleWheelSpin(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var body struct {
		Choices []string `json:"choices"`
		Target  string   `json:"target"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	target := body.Target
	if target == "" {
		target = r.URL.Query().Get("target")
	}
	winner := s.manager.TargetForStart(target).StartWheelSpin(body.Choices)
	writeJSON(w, http.StatusOK, map[string]any{"winner": winner, "spinDurationMs": 4950})
}

func (s *Server) handleMacros(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, s.store.Get().Macros)
	case http.MethodPost:
		var m config.QuickMacro
		if err := json.NewDecoder(r.Body).Decode(&m); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if m.ID == "" {
			m.ID = fmt.Sprintf("mac-%d", time.Now().UnixMilli())
		}
		if m.Label == "" {
			m.Label = "Bouton"
		}
		if m.Color == "" {
			m.Color = "#8b5cf6"
		}
		if err := s.store.UpsertMacro(m); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, m)
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handleMacroByID(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimPrefix(r.URL.Path, "/api/macros/")
	if r.Method == http.MethodDelete && id != "" {
		_ = s.store.DeleteMacro(id)
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}
	writeError(w, http.StatusMethodNotAllowed, "method not allowed")
}

func (s *Server) handleWLEDUpload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	host := r.URL.Query().Get("host")
	filename := r.URL.Query().Get("filename")
	if host == "" || filename == "" {
		writeError(w, http.StatusBadRequest, "missing host or filename")
		return
	}
	data, err := io.ReadAll(io.LimitReader(r.Body, 2*1024*1024))
	if err != nil || len(data) == 0 {
		writeError(w, http.StatusBadRequest, "empty file")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	if err := s.wledClient.UploadFile(ctx, host, filename, data); err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}
