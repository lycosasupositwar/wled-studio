package config

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// Protocol defines the LED streaming transport protocol.
type Protocol string

const (
	ProtocolDDP     Protocol = "ddp"
	ProtocolArtNet  Protocol = "artnet"
	ProtocolE131    Protocol = "e131"
	ProtocolTwinkly Protocol = "twinkly"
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
	DeviceType    string     `json:"deviceType,omitempty"` // "matrix" (default) | "strip" (1D) | "string" (garland/tree/facade)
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
	Brightness    float64    `json:"brightness"`          // 0.0 - 1.0
	Gamma         float64    `json:"gamma"`               // 1.0 - 3.0 (1.0 recommended when WLED gamma is enabled)
	GainR         float64    `json:"gainR,omitempty"`     // 0.1 - 1.5 (default 1.0)
	GainG         float64    `json:"gainG,omitempty"`     // 0.1 - 1.5 (default 1.0)
	GainB         float64    `json:"gainB,omitempty"`     // 0.1 - 1.5 (default 1.0)
	ColorTemp     int        `json:"colorTemp,omitempty"` // -100 (warm) .. 0 (neutral) .. +100 (cool)
	CustomMap     []int      `json:"customMap,omitempty"`   // Optional camera-calibrated [x0,y0,x1,y1...] in 0..1000
	CustomMap3D   []int      `json:"customMap3d,omitempty"` // Optional 3D [x0,y0,z0, ...] in 0..1000 (e.g. Twinkly 3D tree!)
	MapAngle      int        `json:"mapAngle,omitempty"`    // 0..360 degree rotation for CustomMap
	MapZoom       float64    `json:"mapZoom,omitempty"`   // 0.5..2.0 zoom for CustomMap (default 1.0)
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

// AutoDimConfig controls adaptive day/night brightness using Open-Meteo sunrise/sunset.
type AutoDimConfig struct {
	Enabled         bool    `json:"enabled"`
	DayBrightness   float64 `json:"dayBrightness"`   // 0.05 - 1.0 (default 1.0)
	NightBrightness float64 `json:"nightBrightness"` // 0.05 - 1.0 (default 0.2)
	Sunrise         string  `json:"sunrise,omitempty"`
	Sunset          string  `json:"sunset,omitempty"`
}

// SceneItem assigns an autonomous mode to one specific panel inside a multi-panel Scene.
type SceneItem struct {
	DeviceID string `json:"deviceId"`
	Mode     string `json:"mode"`  // "effect" | "animation" | "clock" | "aqi" | "pomodoro" | "sunrise" | "blackout"
	Value    string `json:"value"` // effect name or animation ID
	Color    string `json:"color,omitempty"`
}

// Scene stores a named multi-panel snapshot that launches different modes on multiple panels in 1 click.
type Scene struct {
	ID    string      `json:"id"`
	Name  string      `json:"name"`
	Items []SceneItem `json:"items"`
}

// SingingPropConfig defines physical LED index ranges (1-based, e.g. "1-48, 50-55") for Coro singing props
// (Singing Christmas Tree, Singing Bulb, Pumpkin, Snowman) just like xLights Face Definitions!
type SingingPropConfig struct {
	Outline      string `json:"outline"`      // e.g. "1-48"
	EyesOpen     string `json:"eyesOpen"`     // e.g. "49-64"
	EyesClosed   string `json:"eyesClosed"`   // e.g. "65-72"
	MouthRest    string `json:"mouthRest"`    // e.g. "73-84" (closed / E-I smile)
	MouthO       string `json:"mouthO"`       // e.g. "85-96" (small round O / U)
	MouthOpen    string `json:"mouthOpen"`    // e.g. "97-115" (wide open A / loud)
	OutlineColor string `json:"outlineColor"` // default "#22c55e"
	EyesColor    string `json:"eyesColor"`    // default "#ffffff"
	MouthColor   string `json:"mouthColor"`   // default "#ff2e63"
}

// SavedSpeaker represents a manually added Home Assistant or Wi-Fi DLNA speaker persisted in config.json.
type SavedSpeaker struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Kind   string `json:"kind"`   // "ha" | "dlna"
	Target string `json:"target"` // "media_player.salon" or DLNA control URL / IP
}

// HomeAssistantConfig allows connecting to Home Assistant media_player speakers even outside HAOS Add-on mode.
type HomeAssistantConfig struct {
	URL   string `json:"url"`
	Token string `json:"token"`
}

// SequenceClip represents a single timed effect block on a Sequencer Pro (xLights-like) track.
type SequenceClip struct {
	ID       string  `json:"id"`
	Effect   string  `json:"effect"`   // bars | spiral | pinwheel | butterfly | meteors | fire | waves | rainbow | strobe | solid | gradient | text | blackout
	StartSec float64 `json:"startSec"` // seconds from start
	EndSec   float64 `json:"endSec"`
	Color1   string  `json:"color1"`
	Color2   string  `json:"color2"`
	Speed    float64 `json:"speed"`
	FadeIn      float64 `json:"fadeIn"`  // seconds
	FadeOut     float64 `json:"fadeOut"` // seconds
	Text        string  `json:"text,omitempty"`
	Character   string  `json:"character,omitempty"`   // tree | bulb | snowman | pumpkin (for singing effect)
	AnimationID string  `json:"animationId,omitempty"` // saved 2D Pixel Art or 3D Tree animation ID
	MouthTrack  string  `json:"mouthTrack,omitempty"`  // 16 fps vocal-wave-synced mouth shapes ("0".."4")
}

// SequenceTrack binds a list of timed clips to a specific target ("all", deviceId, or "room:<id>").
type SequenceTrack struct {
	TargetID string         `json:"targetId"`
	Name     string         `json:"name"`
	Muted    bool           `json:"muted,omitempty"`
	Clips    []SequenceClip `json:"clips"`
}

// AudioClip represents one audio track placed on the Sequencer Pro audio lane (movable & trimmable).
type AudioClip struct {
	ID              string  `json:"id"`
	File            string  `json:"file"`
	Name            string  `json:"name"`
	StartSec        float64 `json:"startSec"`
	DurationSec     float64 `json:"durationSec"`
	TrimStartSec    float64 `json:"trimStartSec,omitempty"`
	OrigDurationSec float64 `json:"origDurationSec,omitempty"`
}

// Sequence represents a complete multi-track show (xLights-like) with optional chained audio tracks & speaker sync.
type Sequence struct {
	ID            string          `json:"id"`
	Name          string          `json:"name"`
	DurationSec   float64         `json:"durationSec"`
	BPM           int             `json:"bpm"`
	Loop          bool            `json:"loop"`
	AudioFile     string          `json:"audioFile,omitempty"`     // legacy single-track filename
	AudioName     string          `json:"audioName,omitempty"`     // legacy display name
	AudioClips    []AudioClip     `json:"audioClips,omitempty"`    // sequential medley of audio tracks!
	AudioOffsetMs int             `json:"audioOffsetMs,omitempty"` // speaker Wi-Fi latency compensation (-2000..+2000 ms)
	Tracks        []SequenceTrack `json:"tracks"`
}

// MQTTConfig configures the built-in zero-dependency MQTT 3.1.1 client.
type MQTTConfig struct {
	Enabled     bool   `json:"enabled"`
	Broker      string `json:"broker"`      // e.g. "192.168.1.10:1883"
	Username    string `json:"username"`
	Password    string `json:"password"`
	TopicPrefix string `json:"topicPrefix"` // default "wled-studio"
}

// Room groups multiple WLED panels under a named room (e.g. Living Room, Office).
type Room struct {
	ID        string   `json:"id"`
	Name      string   `json:"name"`
	DeviceIDs []string `json:"deviceIds"`
}

// UptimeCheck monitors an HTTP/HTTPS URL or host:port and flashes an alert if it goes down.
type UptimeCheck struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	URL     string `json:"url"`
	Enabled bool   `json:"enabled"`
}

// QuickMacro defines a customizable 1-tap Stream Deck shortcut button on the home dashboard.
type QuickMacro struct {
	ID     string `json:"id"`
	Label  string `json:"label"`
	Color  string `json:"color"`
	Action string `json:"action"` // "notify" | "effect" | "scene" | "clock" | "weather-window" | "pet" | "blackout"
	Value  string `json:"value"`
}

// TamadexEntry records one discovered Tamagotchi species+rarity combination.
type TamadexEntry struct {
	Key     string `json:"key"` // e.g. "cat:shiny"
	Species string `json:"species"`
	Rarity  string `json:"rarity"`
	Variant string `json:"variant"`
	FoundAt string `json:"foundAt"`
}

// PetMemorialEntry records a past Tamagotchi generation in the Hall of Fame.
type PetMemorialEntry struct {
	Generation int    `json:"generation"`
	Species    string `json:"species"`
	Rarity     string `json:"rarity"`
	Variant    string `json:"variant"`
	Age        int    `json:"age"`
	DeathCause string `json:"deathCause"`
	DiedAt     string `json:"diedAt"`
}

// SavedPetState persists the single active Tamagotchi 24/7 across restarts and display switches.
type SavedPetState struct {
	Species        string `json:"species"`
	Rarity         string `json:"rarity"`
	Variant        string `json:"variant"`
	Stage          string `json:"stage"`
	Happiness      int    `json:"happiness"`
	Hunger         int    `json:"hunger"`
	Poop           bool   `json:"poop"`
	PoopCount      int    `json:"poopCount"`
	Sick           bool   `json:"sick"`
	LightsOff      bool   `json:"lightsOff"`
	Alive          bool   `json:"alive"`
	Age            int    `json:"age"`
	Generation     int    `json:"generation"`
	CareMistakes   int    `json:"careMistakes"`
	NeedsAttention bool   `json:"needsAttention"`
	DeathCause     string `json:"deathCause,omitempty"`
	Mood           string `json:"mood"`
	SickTicks      int    `json:"sickTicks"`
}

// AppConfig is the root persistent configuration.
type AppConfig struct {
	Matrix         MatrixConfig      `json:"matrix"`
	Devices        []Device          `json:"devices"`
	Presets        []Preset          `json:"presets"`
	Schedules      []ScheduleRule    `json:"schedules"`
	ServerPlaylist []PlaylistItem    `json:"serverPlaylist"`
	Storyboards    []SavedStoryboard `json:"storyboards"`
	Scenes         []Scene           `json:"scenes"`
	Rooms          []Room            `json:"rooms"`
	UptimeChecks   []UptimeCheck     `json:"uptimeChecks"`
	Macros         []QuickMacro      `json:"macros"`
	Tamadex        []TamadexEntry     `json:"tamadex"`
	PetMemorial    []PetMemorialEntry `json:"petMemorial,omitempty"`
	ActivePet      *SavedPetState     `json:"activePet,omitempty"`
	Weather        WeatherConfig       `json:"weather"`
	AutoDim        AutoDimConfig       `json:"autoDim"`
	MQTT           MQTTConfig          `json:"mqtt"`
	HomeAssistant  HomeAssistantConfig `json:"homeAssistant"`
	SingingProp    SingingPropConfig   `json:"singingProp"`
	Speakers       []SavedSpeaker      `json:"speakers,omitempty"`
	Sequences      []Sequence          `json:"sequences,omitempty"`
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
	case ProtocolTwinkly:
		return 7777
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

// UpdateAutoDim saves adaptive day/night brightness settings.
func (s *Store) UpdateAutoDim(a AutoDimConfig) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if a.DayBrightness <= 0 || a.DayBrightness > 1 {
		a.DayBrightness = 1.0
	}
	if a.NightBrightness <= 0 || a.NightBrightness > 1 {
		a.NightBrightness = 0.2
	}
	s.cfg.AutoDim = a
	return s.saveLocked()
}

// DataDir returns the directory containing config.json (used for audio uploads etc.).
func (s *Store) DataDir() string {
	return filepath.Dir(s.path)
}

// UpdateHomeAssistant saves optional Home Assistant URL & Long-Lived Token for speaker integration.
func (s *Store) UpdateHomeAssistant(ha HomeAssistantConfig) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cfg.HomeAssistant = ha
	return s.saveLocked()
}

// UpdateSingingProp saves Coro Singing Prop LED zone definitions.
func (s *Store) UpdateSingingProp(p SingingPropConfig) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cfg.SingingProp = p
	return s.saveLocked()
}

// UpsertSpeaker adds or updates a manually configured speaker.
func (s *Store) UpsertSpeaker(sp SavedSpeaker) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if sp.ID == "" {
		sp.ID = fmt.Sprintf("spk-%d", time.Now().UnixMilli())
	}
	for i := range s.cfg.Speakers {
		if s.cfg.Speakers[i].ID == sp.ID {
			s.cfg.Speakers[i] = sp
			return s.saveLocked()
		}
	}
	s.cfg.Speakers = append(s.cfg.Speakers, sp)
	return s.saveLocked()
}

// DeleteSpeaker removes a manually configured speaker by ID.
func (s *Store) DeleteSpeaker(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.cfg.Speakers[:0]
	for _, sp := range s.cfg.Speakers {
		if sp.ID != id {
			out = append(out, sp)
		}
	}
	s.cfg.Speakers = out
	return s.saveLocked()
}

// UpsertSequence adds or updates a Sequencer Pro multi-track show.
func (s *Store) UpsertSequence(seq Sequence) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if seq.ID == "" {
		seq.ID = fmt.Sprintf("seq-%d", time.Now().UnixMilli())
	}
	for i := range s.cfg.Sequences {
		if s.cfg.Sequences[i].ID == seq.ID {
			s.cfg.Sequences[i] = seq
			return s.saveLocked()
		}
	}
	s.cfg.Sequences = append(s.cfg.Sequences, seq)
	return s.saveLocked()
}

// DeleteSequence removes a saved Sequencer Pro show by ID.
func (s *Store) DeleteSequence(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.cfg.Sequences[:0]
	for _, sq := range s.cfg.Sequences {
		if sq.ID != id {
			out = append(out, sq)
		}
	}
	s.cfg.Sequences = out
	return s.saveLocked()
}

// UpdateMQTT saves MQTT broker settings.
func (s *Store) UpdateMQTT(m MQTTConfig) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if m.TopicPrefix == "" {
		m.TopicPrefix = "wled-studio"
	}
	s.cfg.MQTT = m
	return s.saveLocked()
}

// UpsertScene adds or updates a multi-panel Scene.
func (s *Store) UpsertScene(sc Scene) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.cfg.Scenes {
		if s.cfg.Scenes[i].ID == sc.ID {
			s.cfg.Scenes[i] = sc
			return s.saveLocked()
		}
	}
	s.cfg.Scenes = append(s.cfg.Scenes, sc)
	return s.saveLocked()
}

// DeleteScene removes a Scene by ID.
func (s *Store) DeleteScene(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]Scene, 0, len(s.cfg.Scenes))
	for _, sc := range s.cfg.Scenes {
		if sc.ID != id {
			out = append(out, sc)
		}
	}
	s.cfg.Scenes = out
	return s.saveLocked()
}

// UpsertRoom adds or updates a Room group.
func (s *Store) UpsertRoom(r Room) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.cfg.Rooms {
		if s.cfg.Rooms[i].ID == r.ID {
			s.cfg.Rooms[i] = r
			return s.saveLocked()
		}
	}
	s.cfg.Rooms = append(s.cfg.Rooms, r)
	return s.saveLocked()
}

// DeleteRoom removes a Room group by ID.
func (s *Store) DeleteRoom(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]Room, 0, len(s.cfg.Rooms))
	for _, r := range s.cfg.Rooms {
		if r.ID != id {
			out = append(out, r)
		}
	}
	s.cfg.Rooms = out
	return s.saveLocked()
}

// UpsertUptimeCheck adds or updates an Uptime monitor target.
func (s *Store) UpsertUptimeCheck(u UptimeCheck) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.cfg.UptimeChecks {
		if s.cfg.UptimeChecks[i].ID == u.ID {
			s.cfg.UptimeChecks[i] = u
			return s.saveLocked()
		}
	}
	s.cfg.UptimeChecks = append(s.cfg.UptimeChecks, u)
	return s.saveLocked()
}

// DeleteUptimeCheck removes an Uptime monitor target by ID.
func (s *Store) DeleteUptimeCheck(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]UptimeCheck, 0, len(s.cfg.UptimeChecks))
	for _, u := range s.cfg.UptimeChecks {
		if u.ID != id {
			out = append(out, u)
		}
	}
	s.cfg.UptimeChecks = out
	return s.saveLocked()
}

// UpsertMacro adds or updates a QuickMacro shortcut button.
func (s *Store) UpsertMacro(m QuickMacro) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.cfg.Macros {
		if s.cfg.Macros[i].ID == m.ID {
			s.cfg.Macros[i] = m
			return s.saveLocked()
		}
	}
	s.cfg.Macros = append(s.cfg.Macros, m)
	return s.saveLocked()
}

// DeleteMacro removes a QuickMacro by ID.
func (s *Store) DeleteMacro(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]QuickMacro, 0, len(s.cfg.Macros))
	for _, m := range s.cfg.Macros {
		if m.ID != id {
			out = append(out, m)
		}
	}
	s.cfg.Macros = out
	return s.saveLocked()
}

// UnlockTamadex records a discovered Tamagotchi species+rarity in persistent config.json (deduplicated).
func (s *Store) UnlockTamadex(entry TamadexEntry) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, existing := range s.cfg.Tamadex {
		if existing.Key == entry.Key {
			return nil
		}
	}
	s.cfg.Tamadex = append(s.cfg.Tamadex, entry)
	return s.saveLocked()
}

// SaveActivePet persists the single active Tamagotchi's live state to config.json.
func (s *Store) SaveActivePet(p SavedPetState) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	cp := p
	s.cfg.ActivePet = &cp
	return s.saveLocked()
}

// AddPetMemorial archives a passed Tamagotchi generation in config.json (keeps latest 20).
func (s *Store) AddPetMemorial(m PetMemorialEntry) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cfg.PetMemorial = append([]PetMemorialEntry{m}, s.cfg.PetMemorial...)
	if len(s.cfg.PetMemorial) > 20 {
		s.cfg.PetMemorial = s.cfg.PetMemorial[:20]
	}
	return s.saveLocked()
}

// ReplaceAll replaces the entire AppConfig (used by full backup restore).
func (s *Store) ReplaceAll(cfg AppConfig) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cfg = normalizeConfig(cfg)
	return s.saveLocked()
}

// MosaicPosition defines the (OffsetX, OffsetY) placement of one panel in a 2D Video Wall.
type MosaicPosition struct {
	ID      string `json:"id"`
	OffsetX int    `json:"offsetX"`
	OffsetY int    `json:"offsetY"`
}

// ApplyMosaic updates panel offsets and auto-sizes the virtual matrix canvas for a 2D Video Wall.
func (s *Store) ApplyMosaic(positions []MosaicPosition) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	posMap := make(map[string]MosaicPosition, len(positions))
	for _, p := range positions {
		posMap[p.ID] = p
	}
	maxW, maxH := 0, 0
	for i := range s.cfg.Devices {
		if p, ok := posMap[s.cfg.Devices[i].ID]; ok {
			if p.OffsetX < 0 {
				p.OffsetX = 0
			}
			if p.OffsetY < 0 {
				p.OffsetY = 0
			}
			s.cfg.Devices[i].OffsetX = p.OffsetX
			s.cfg.Devices[i].OffsetY = p.OffsetY
		}
		if s.cfg.Devices[i].Enabled {
			if ex := s.cfg.Devices[i].OffsetX + s.cfg.Devices[i].Width; ex > maxW {
				maxW = ex
			}
			if ey := s.cfg.Devices[i].OffsetY + s.cfg.Devices[i].Height; ey > maxH {
				maxH = ey
			}
		}
	}
	if maxW > 0 && maxH > 0 {
		s.cfg.Matrix.Width = maxW
		s.cfg.Matrix.Height = maxH
	}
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
