package config

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
)

// Protocol defines the LED streaming transport protocol.
type Protocol string

const (
	ProtocolDDP    Protocol = "ddp"
	ProtocolArtNet Protocol = "artnet"
	ProtocolE131   Protocol = "e131"
)

// ColorOrder defines the byte order per LED pixel.
type ColorOrder string

const (
	OrderRGB ColorOrder = "RGB"
	OrderGRB ColorOrder = "GRB"
	OrderBRG ColorOrder = "BRG"
	OrderRBG ColorOrder = "RBG"
	OrderBGR ColorOrder = "BGR"
	OrderGBR ColorOrder = "GBR"
)

// Device represents a single WLED (or DDP/Art-Net/E1.31) target controller
// and its position/mapping inside the virtual matrix canvas.
type Device struct {
	ID            string     `json:"id"`
	Name          string     `json:"name"`
	Host          string     `json:"host"`
	Port          int        `json:"port"`
	Protocol      Protocol   `json:"protocol"`
	Enabled       bool       `json:"enabled"`
	Width         int        `json:"width"`
	Height        int        `json:"height"`
	OffsetX       int        `json:"offsetX"`
	OffsetY       int        `json:"offsetY"`
	Serpentine    bool       `json:"serpentine"`
	SerpentineDir string     `json:"serpentineDir"` // "horizontal" or "vertical"
	FlipX         bool       `json:"flipX"`
	FlipY         bool       `json:"flipY"`
	Rotation      int        `json:"rotation"` // 0, 90, 180, 270
	ColorOrder    ColorOrder `json:"colorOrder"`
	Brightness    float64    `json:"brightness"` // 0.0 - 1.0
	Gamma         float64    `json:"gamma"`      // 1.0 - 3.0 (default 2.2)
	StartUniverse int        `json:"startUniverse"`
	Multicast     bool       `json:"multicast"` // For E1.31
	Priority      int        `json:"priority"`  // For E1.31 (0-200, default 100)
}

// MatrixConfig defines the virtual canvas dimensions and global streaming settings.
type MatrixConfig struct {
	Width      int     `json:"width"`
	Height     int     `json:"height"`
	TargetFPS  int     `json:"targetFps"`
	Brightness float64 `json:"brightness"` // Global master brightness 0.0 - 1.0
	Gamma      float64 `json:"gamma"`
}

// Preset stores a reusable configuration or server-side effect preset.
type Preset struct {
	ID       string            `json:"id"`
	Name     string            `json:"name"`
	Type     string            `json:"type"` // "effect" | "solid" | "scene"
	Effect   string            `json:"effect"`
	Params   map[string]any    `json:"params"`
	Color    string            `json:"color,omitempty"`
}

// ScheduleRule triggers an autonomous action at a daily HH:MM time.
type ScheduleRule struct {
	ID       string `json:"id"`
	Enabled  bool   `json:"enabled"`
	Time     string `json:"time"`   // "HH:MM"
	Action   string `json:"action"` // "effect" | "animation" | "clock" | "playlist" | "blackout"
	Target   string `json:"target"` // effect name or animation ID
}

// PlaylistItem defines one step of the autonomous server-side playlist.
type PlaylistItem struct {
	ID       string `json:"id"`
	Type     string `json:"type"`     // "effect" | "animation" | "clock" | "text"
	Value    string `json:"value"`    // effect name, animation ID, or text
	Duration int    `json:"duration"` // seconds
	Color    string `json:"color,omitempty"`
}

// WeatherConfig stores coordinates/city for autonomous Open-Meteo clock & weather mode.
type WeatherConfig struct {
	City string  `json:"city"`
	Lat  float64 `json:"lat"`
	Lon  float64 `json:"lon"`
}

// StoryboardStep persists one step of a saved multi-matrix storyboard.
type StoryboardStep struct {
	DeviceID      string `json:"deviceId"`
	AnimationID   string `json:"animationId,omitempty"`
	StartFrame    int    `json:"startFrame,omitempty"`
	EndFrame      int    `json:"endFrame,omitempty"`
	Direction     string `json:"direction"`
	Gap           int    `json:"gap"`
	KeepLastFrame bool   `json:"keepLastFrame"`
}

// SavedStoryboard stores a named reusable multi-matrix storyboard or relay path.
type SavedStoryboard struct {
	ID          string           `json:"id"`
	Name        string           `json:"name"`
	AnimationID string           `json:"animationId"`
	Speed       float64          `json:"speed"`
	Steps       []StoryboardStep `json:"steps"`
}

// AppConfig is the root persistent configuration.
type AppConfig struct {
	Matrix         MatrixConfig      `json:"matrix"`
	Devices        []Device          `json:"devices"`
	Presets        []Preset          `json:"presets"`
	Schedules      []ScheduleRule    `json:"schedules"`
	ServerPlaylist []PlaylistItem    `json:"serverPlaylist"`
	Storyboards    []SavedStoryboard `json:"storyboards"`
	Weather        WeatherConfig     `json:"weather"`
}

// Store manages thread-safe access and JSON persistence for AppConfig.
type Store struct {
	mu   sync.RWMutex
	path string
	cfg  AppConfig
}

// DefaultConfig returns sensible initial settings for a quick start.
func DefaultConfig() AppConfig {
	return AppConfig{
		Matrix: MatrixConfig{
			Width:      32,
			Height:     32,
			TargetFPS:  30,
			Brightness: 1.0,
			Gamma:      2.2,
		},
		Devices: []Device{
			{
				ID:            "wled-main",
				Name:          "WLED Matrice Principale",
				Host:          "192.168.1.100",
				Port:          4048,
				Protocol:      ProtocolDDP,
				Enabled:       true,
				Width:         32,
				Height:        32,
				OffsetX:       0,
				OffsetY:       0,
				Serpentine:    true,
				SerpentineDir: "horizontal",
				ColorOrder:    OrderRGB,
				Brightness:    1.0,
				Gamma:         1.0,
				StartUniverse: 1,
				Priority:      100,
			},
		},
		Presets: []Preset{
			{
				ID:     "preset-plasma",
				Name:   "Plasma Néon",
				Type:   "effect",
				Effect: "plasma",
				Params: map[string]any{"speed": 1.0, "scale": 1.0},
			},
			{
				ID:     "preset-fire",
				Name:   "Feu de Cheminée",
				Type:   "effect",
				Effect: "fire",
				Params: map[string]any{"speed": 1.2, "intensity": 0.85},
			},
			{
				ID:     "preset-rainbow",
				Name:   "Vague Arc-en-Ciel",
				Type:   "effect",
				Effect: "rainbow",
				Params: map[string]any{"speed": 1.0, "scale": 1.0},
			},
			{
				ID:     "preset-matrix",
				Name:   "Pluie Matrix",
				Type:   "effect",
				Effect: "matrix",
				Params: map[string]any{"speed": 1.1, "color": "#00ff66"},
			},
		},
		Schedules: []ScheduleRule{},
		ServerPlaylist: []PlaylistItem{
			{ID: "sp-1", Type: "clock", Value: "", Duration: 12, Color: "#22d3ee"},
			{ID: "sp-2", Type: "effect", Value: "fire", Duration: 15},
			{ID: "sp-3", Type: "effect", Value: "plasma", Duration: 15},
		},
		Weather: WeatherConfig{
			City: "Paris",
			Lat:  48.8566,
			Lon:  2.3522,
		},
	}
}

// NewStore loads configuration from dataDir/config.json or initializes defaults.
func NewStore(dataDir string) (*Store, error) {
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		return nil, err
	}
	s := &Store{
		path: filepath.Join(dataDir, "config.json"),
		cfg:  DefaultConfig(),
	}
	if data, err := os.ReadFile(s.path); err == nil {
		var loaded AppConfig
		if err := json.Unmarshal(data, &loaded); err == nil {
			s.cfg = normalizeConfig(loaded)
		}
	} else {
		_ = s.saveLocked()
	}
	return s, nil
}

func normalizeConfig(c AppConfig) AppConfig {
	if c.Matrix.Width <= 0 {
		c.Matrix.Width = 32
	}
	if c.Matrix.Height <= 0 {
		c.Matrix.Height = 32
	}
	if c.Matrix.TargetFPS <= 0 || c.Matrix.TargetFPS > 120 {
		c.Matrix.TargetFPS = 30
	}
	if c.Matrix.Brightness <= 0 || c.Matrix.Brightness > 1 {
		c.Matrix.Brightness = 1.0
	}
	if c.Matrix.Gamma <= 0 {
		c.Matrix.Gamma = 2.2
	}
	for i := range c.Devices {
		d := &c.Devices[i]
		if d.Protocol == "" {
			d.Protocol = ProtocolDDP
		}
		if d.Port <= 0 {
			d.Port = DefaultPort(d.Protocol)
		}
		if d.Width <= 0 {
			d.Width = c.Matrix.Width
		}
		if d.Height <= 0 {
			d.Height = c.Matrix.Height
		}
		if d.ColorOrder == "" {
			d.ColorOrder = OrderRGB
		}
		if d.SerpentineDir == "" {
			d.SerpentineDir = "horizontal"
		}
		if d.Brightness <= 0 || d.Brightness > 1 {
			d.Brightness = 1.0
		}
		if d.Gamma <= 0 {
			d.Gamma = 1.0
		}
		if d.Priority <= 0 || d.Priority > 200 {
			d.Priority = 100
		}
	}
	if c.Devices == nil {
		c.Devices = []Device{}
	}
	if c.Presets == nil {
		c.Presets = []Preset{}
	}
	if c.Schedules == nil {
		c.Schedules = []ScheduleRule{}
	}
	if c.ServerPlaylist == nil {
		c.ServerPlaylist = []PlaylistItem{}
	}
	if c.Storyboards == nil {
		c.Storyboards = []SavedStoryboard{}
	}
	if c.Weather.City == "" && c.Weather.Lat == 0 && c.Weather.Lon == 0 {
		c.Weather = WeatherConfig{City: "Paris", Lat: 48.8566, Lon: 2.3522}
	}
	return c
}

// DefaultPort returns the standard UDP port for a given protocol.
func DefaultPort(p Protocol) int {
	switch p {
	case ProtocolArtNet:
		return 6454
	case ProtocolE131:
		return 5568
	default:
		return 4048
	}
}

// Get returns a deep-enough copy of the current config.
func (s *Store) Get() AppConfig {
	s.mu.RLock()
	defer s.mu.RUnlock()
	cp := s.cfg
	cp.Devices = append([]Device(nil), s.cfg.Devices...)
	cp.Presets = append([]Preset(nil), s.cfg.Presets...)
	cp.Schedules = append([]ScheduleRule(nil), s.cfg.Schedules...)
	cp.ServerPlaylist = append([]PlaylistItem(nil), s.cfg.ServerPlaylist...)
	cp.Storyboards = append([]SavedStoryboard(nil), s.cfg.Storyboards...)
	return cp
}

// UpsertStoryboard saves or updates a named multi-matrix storyboard.
func (s *Store) UpsertStoryboard(sb SavedStoryboard) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if sb.Speed <= 0 {
		sb.Speed = 1.0
	}
	found := false
	for i := range s.cfg.Storyboards {
		if s.cfg.Storyboards[i].ID == sb.ID {
			s.cfg.Storyboards[i] = sb
			found = true
			break
		}
	}
	if !found {
		s.cfg.Storyboards = append(s.cfg.Storyboards, sb)
	}
	return s.saveLocked()
}

// DeleteStoryboard removes a saved storyboard by ID.
func (s *Store) DeleteStoryboard(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]SavedStoryboard, 0, len(s.cfg.Storyboards))
	for _, sb := range s.cfg.Storyboards {
		if sb.ID != id {
			out = append(out, sb)
		}
	}
	s.cfg.Storyboards = out
	return s.saveLocked()
}

// UpdateSchedules replaces the daily schedule rules and saves to disk.
func (s *Store) UpdateSchedules(rules []ScheduleRule) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cfg.Schedules = rules
	s.cfg = normalizeConfig(s.cfg)
	return s.saveLocked()
}

// UpdateServerPlaylist replaces the autonomous server playlist and saves to disk.
func (s *Store) UpdateServerPlaylist(items []PlaylistItem) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cfg.ServerPlaylist = items
	s.cfg = normalizeConfig(s.cfg)
	return s.saveLocked()
}

// UpdateWeather updates the Open-Meteo location settings.
func (s *Store) UpdateWeather(w WeatherConfig) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cfg.Weather = w
	s.cfg = normalizeConfig(s.cfg)
	return s.saveLocked()
}

// Update replaces the full config and saves it to disk.
func (s *Store) Update(cfg AppConfig) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cfg = normalizeConfig(cfg)
	return s.saveLocked()
}

// UpdateMatrix updates only the virtual matrix settings.
func (s *Store) UpdateMatrix(m MatrixConfig) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cfg.Matrix = m
	s.cfg = normalizeConfig(s.cfg)
	return s.saveLocked()
}

// UpsertDevice adds or updates a device by ID.
func (s *Store) UpsertDevice(dev Device) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	found := false
	for i := range s.cfg.Devices {
		if s.cfg.Devices[i].ID == dev.ID {
			s.cfg.Devices[i] = dev
			found = true
			break
		}
	}
	if !found {
		s.cfg.Devices = append(s.cfg.Devices, dev)
	}
	s.cfg = normalizeConfig(s.cfg)
	return s.saveLocked()
}

// DeleteDevice removes a device by ID.
func (s *Store) DeleteDevice(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]Device, 0, len(s.cfg.Devices))
	for _, d := range s.cfg.Devices {
		if d.ID != id {
			out = append(out, d)
		}
	}
	s.cfg.Devices = out
	return s.saveLocked()
}

// UpsertPreset adds or updates a preset by ID.
func (s *Store) UpsertPreset(p Preset) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	found := false
	for i := range s.cfg.Presets {
		if s.cfg.Presets[i].ID == p.ID {
			s.cfg.Presets[i] = p
			found = true
			break
		}
	}
	if !found {
		s.cfg.Presets = append(s.cfg.Presets, p)
	}
	return s.saveLocked()
}

// DeletePreset removes a preset by ID.
func (s *Store) DeletePreset(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]Preset, 0, len(s.cfg.Presets))
	for _, p := range s.cfg.Presets {
		if p.ID != id {
			out = append(out, p)
		}
	}
	s.cfg.Presets = out
	return s.saveLocked()
}

func (s *Store) saveLocked() error {
	data, err := json.MarshalIndent(s.cfg, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}
