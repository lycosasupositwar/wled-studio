package wled

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Info is a simplified subset of WLED's /json/info response.
type Info struct {
	Host     string `json:"host"`
	Name     string `json:"name"`
	Version  string `json:"ver"`
	Arch     string `json:"arch,omitempty"`
	LEDCount int    `json:"ledCount"`
	PowerMA  int    `json:"powerMa"`
	MatrixW  int    `json:"matrixW"`
	MatrixH  int    `json:"matrixH"`
	MAC      string `json:"mac"`
	RSSI     int    `json:"rssi"`
	Signal   int    `json:"signal"`
	FreeHeap int    `json:"freeHeap"`
	Uptime   int    `json:"uptime"`
	Live     bool   `json:"live"`
	Online   bool   `json:"online"`
}

type rawWLEDInfo struct {
	Ver      string `json:"ver"`
	Name     string `json:"name"`
	Arch     string `json:"arch"`
	MAC      string `json:"mac"`
	Live     bool   `json:"live"`
	FreeHeap int    `json:"freeheap"`
	Uptime   int    `json:"uptime"`
	Leds     struct {
		Count  int `json:"count"`
		Pwr    int `json:"pwr"`
		Matrix struct {
			W int `json:"w"`
			H int `json:"h"`
		} `json:"matrix"`
	} `json:"leds"`
	Wifi struct {
		RSSI   int `json:"rssi"`
		Signal int `json:"signal"`
	} `json:"wifi"`
}

// StateRequest controls WLED device state via /json/state.
type StateRequest struct {
	On  *bool `json:"on,omitempty"`
	Bri *int  `json:"bri,omitempty"`
	Lor *int  `json:"lor,omitempty"` // Live data override (0=off, 1=until live ends, 2=until reboot)
}

// Client communicates with WLED devices over their JSON HTTP API.
type Client struct {
	http *http.Client
}

// NewClient creates a WLED API client with sensible timeouts.
func NewClient() *Client {
	return &Client{
		http: &http.Client{
			Timeout: 1500 * time.Millisecond,
		},
	}
}

// GetInfo fetches /json/info from a single WLED host.
func (c *Client) GetInfo(ctx context.Context, host string) (*Info, error) {
	host = strings.TrimSpace(host)
	if host == "" {
		return nil, fmt.Errorf("empty host")
	}
	url := fmt.Sprintf("http://%s/json/info", host)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("http %d", resp.StatusCode)
	}
	var raw rawWLEDInfo
	if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		return nil, err
	}
	// Basic validation that this is actually a WLED endpoint
	if raw.Ver == "" && raw.Leds.Count == 0 {
		return nil, fmt.Errorf("not a WLED device")
	}
	return &Info{
		Host:     host,
		Name:     raw.Name,
		Version:  raw.Ver,
		Arch:     raw.Arch,
		LEDCount: raw.Leds.Count,
		PowerMA:  raw.Leds.Pwr,
		MatrixW:  raw.Leds.Matrix.W,
		MatrixH:  raw.Leds.Matrix.H,
		MAC:      raw.MAC,
		RSSI:     raw.Wifi.RSSI,
		Signal:   raw.Wifi.Signal,
		FreeHeap: raw.FreeHeap,
		Uptime:   raw.Uptime,
		Live:     raw.Live,
		Online:   true,
	}, nil
}

// SetState updates power, brightness, or live override on a WLED device.
func (c *Client) SetState(ctx context.Context, host string, st StateRequest) error {
	payload, err := json.Marshal(st)
	if err != nil {
		return err
	}
	url := fmt.Sprintf("http://%s/json/state", strings.TrimSpace(host))
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("wled returned HTTP %d", resp.StatusCode)
	}
	return nil
}

// NativePreset represents a preset stored inside a WLED controller's flash memory (/presets.json).
type NativePreset struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

// GetPresets fetches /presets.json from a WLED controller.
func (c *Client) GetPresets(ctx context.Context, host string) ([]NativePreset, error) {
	url := fmt.Sprintf("http://%s/presets.json", strings.TrimSpace(host))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("http %d", resp.StatusCode)
	}
	var raw map[string]map[string]any
	if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		return nil, err
	}
	out := make([]NativePreset, 0, len(raw))
	for k, v := range raw {
		id, err := strconv.Atoi(k)
		if err != nil || id <= 0 {
			continue
		}
		name, _ := v["n"].(string)
		if name == "" {
			name = fmt.Sprintf("Preset #%d", id)
		}
		out = append(out, NativePreset{ID: id, Name: name})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

// ActivatePreset triggers a native preset stored in WLED's flash memory.
func (c *Client) ActivatePreset(ctx context.Context, host string, psID int) error {
	payload, _ := json.Marshal(map[string]any{"on": true, "ps": psID})
	url := fmt.Sprintf("http://%s/json/state", strings.TrimSpace(host))
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("wled returned HTTP %d", resp.StatusCode)
	}
	return nil
}

// compressPixelsWLED encodes an array of "RRGGBB" strings using WLED's native
// range-compressed seg[0].i format ([start, stopExclusive, "RRGGBB"]) to keep
// /presets.json small and fast on ESP32 flash memory.
func compressPixelsWLED(hexPixels []string) []any {
	out := make([]any, 0, len(hexPixels)/2+4)
	n := len(hexPixels)
	cursor := 0
	for i := 0; i < n; {
		col := hexPixels[i]
		j := i + 1
		for j < n && hexPixels[j] == col {
			j++
		}
		if j-i >= 2 {
			out = append(out, i, j, col)
			cursor = -1 // force explicit index for next single pixel
		} else {
			if i != cursor {
				out = append(out, i)
			}
			out = append(out, col)
			cursor = i + 1
		}
		i = j
	}
	return out
}

func (c *Client) postJSONState(ctx context.Context, host string, body map[string]any) error {
	payload, err := json.Marshal(body)
	if err != nil {
		return err
	}
	longClient := &http.Client{Timeout: 8 * time.Second}
	url := fmt.Sprintf("http://%s/json/state", strings.TrimSpace(host))
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := longClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("wled returned HTTP %d", resp.StatusCode)
	}
	return nil
}

// SavePixelPreset pushes a Pixel Art frame directly into WLED's internal flash as a standalone offline preset!
func (c *Client) SavePixelPreset(ctx context.Context, host string, slot int, name string, hexPixels []string) error {
	if slot < 1 || slot > 250 {
		slot = 100
	}
	if name == "" {
		name = "WLED Studio"
	}
	body := map[string]any{
		"on":         true,
		"transition": 0,
		"psave":      slot,
		"n":          name,
		"seg": []map[string]any{
			{"id": 0, "fx": 0, "frz": true, "i": compressPixelsWLED(hexPixels)},
		},
	}
	if err := c.postJSONState(ctx, host, body); err != nil {
		return err
	}
	time.Sleep(150 * time.Millisecond)
	return c.ActivatePreset(ctx, host, slot)
}

// SaveAnimationPlaylist flashes a multi-frame Pixel Art animation into standard WLED
// as sequential frame presets (playlistSlot+1..playlistSlot+N) + a native looping
// WLED Playlist Preset at playlistSlot, then activates it immediately.
func (c *Client) SaveAnimationPlaylist(ctx context.Context, host string, playlistSlot int, name string, fps int, frames [][]string) (int, error) {
	if playlistSlot < 1 || playlistSlot > 220 {
		playlistSlot = 100
	}
	if name == "" {
		name = "WLED Anim"
	}
	if fps <= 0 {
		fps = 5
	}
	if len(frames) == 0 {
		return 0, fmt.Errorf("no frames provided")
	}

	// Cap to 20 frames max (evenly sampled) so ESP32 /presets.json stays fast & safe
	const maxFrames = 20
	selected := frames
	if len(frames) > maxFrames {
		selected = make([][]string, maxFrames)
		for i := 0; i < maxFrames; i++ {
			idx := (i * len(frames)) / maxFrames
			selected[i] = frames[idx]
		}
	}

	// WLED playlist duration is in tenths of a second (min 1 = 0.1s -> up to 10 FPS)
	dur := (10 + fps/2) / fps
	if dur < 1 {
		dur = 1
	}

	psIDs := make([]int, 0, len(selected))
	durs := make([]int, 0, len(selected))
	transitions := make([]int, 0, len(selected))

	for i, px := range selected {
		slot := playlistSlot + 1 + i
		frameBody := map[string]any{
			"on":         true,
			"transition": 0,
			"psave":      slot,
			"n":          fmt.Sprintf("%s_f%d", name, i+1),
			"seg": []map[string]any{
				{"id": 0, "fx": 0, "frz": true, "i": compressPixelsWLED(px)},
			},
		}
		if err := c.postJSONState(ctx, host, frameBody); err != nil {
			return i, fmt.Errorf("frame %d (slot %d): %w", i+1, slot, err)
		}
		psIDs = append(psIDs, slot)
		durs = append(durs, dur)
		transitions = append(transitions, 0)
		// Let ESP32 LittleFS commit /presets.json cleanly before next write
		select {
		case <-ctx.Done():
			return i + 1, ctx.Err()
		case <-time.After(180 * time.Millisecond):
		}
	}

	// Save the native WLED Playlist Preset at playlistSlot
	playlistBody := map[string]any{
		"psave": playlistSlot,
		"n":     name,
		"playlist": map[string]any{
			"ps":         psIDs,
			"dur":        durs,
			"transition": transitions,
			"repeat":     0,
			"end":        0,
			"r":          false,
		},
	}
	if err := c.postJSONState(ctx, host, playlistBody); err != nil {
		return len(selected), fmt.Errorf("playlist slot %d: %w", playlistSlot, err)
	}
	select {
	case <-ctx.Done():
		return len(selected), ctx.Err()
	case <-time.After(220 * time.Millisecond):
	}

	// Activate immediately so the animation starts playing standalone on WLED!
	_ = c.ActivatePreset(ctx, host, playlistSlot)
	return len(selected), nil
}

// DeletePresetsRange deletes a playlist slot and its associated frame slots (startSlot..startSlot+count)
// from WLED's internal flash using {"pdel": slot}.
func (c *Client) DeletePresetsRange(ctx context.Context, host string, startSlot, count int) error {
	if startSlot < 1 || startSlot > 250 {
		return fmt.Errorf("invalid slot")
	}
	if count < 0 {
		count = 0
	}
	if count > 24 {
		count = 24
	}
	for i := 0; i <= count; i++ {
		slot := startSlot + i
		if slot > 250 {
			break
		}
		if err := c.postJSONState(ctx, host, map[string]any{"pdel": slot}); err != nil {
			return err
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(110 * time.Millisecond):
		}
	}
	return nil
}

// UploadFile uploads a binary file (e.g. animated .gif) directly to WLED's LittleFS (/upload).
func (c *Client) UploadFile(ctx context.Context, host, filename string, data []byte) error {
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	if !strings.HasPrefix(filename, "/") {
		filename = "/" + filename
	}
	part, err := writer.CreateFormFile("data", filename)
	if err != nil {
		return err
	}
	if _, err := io.Copy(part, bytes.NewReader(data)); err != nil {
		return err
	}
	_ = writer.Close()

	longClient := &http.Client{Timeout: 12 * time.Second}
	url := fmt.Sprintf("http://%s/upload", strings.TrimSpace(host))
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, &body)
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", writer.FormDataContentType())
	resp, err := longClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("wled upload HTTP %d", resp.StatusCode)
	}
	return nil
}

// MatrixPanel represents one physical WLED 2D panel entry inside /json/cfg -> hw.led.matrix.panels.
type MatrixPanel struct {
	B bool `json:"b"` // First LED at bottom
	R bool `json:"r"` // First LED at right
	V bool `json:"v"` // Vertical orientation
	S bool `json:"s"` // Serpentine wiring
	X int  `json:"x"` // Panel X offset in virtual 2D matrix
	Y int  `json:"y"` // Panel Y offset in virtual 2D matrix
	W int  `json:"w"` // Panel width
	H int  `json:"h"` // Panel height
}

// PushMatrixConfig sends 1 or multiple 2D LED matrix panels (e.g. 1x 16x16 or 4x 8x8 tiles chained on 1 ESP32)
// directly to WLED's /json/cfg endpoint without overwriting the user's GPIO pin setup.
func (c *Client) PushMatrixConfig(ctx context.Context, host string, panels []MatrixPanel) error {
	if len(panels) == 0 {
		return fmt.Errorf("no matrix panels provided")
	}
	cfgPayload := map[string]any{
		"hw": map[string]any{
			"led": map[string]any{
				"matrix": map[string]any{
					"mpc":    len(panels),
					"panels": panels,
				},
			},
		},
	}
	payload, err := json.Marshal(cfgPayload)
	if err != nil {
		return err
	}
	url := fmt.Sprintf("http://%s/json/cfg", strings.TrimSpace(host))
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("wled /json/cfg HTTP %d", resp.StatusCode)
	}
	return nil
}

// Discover scans a /24 subnet concurrently for WLED controllers.
// If subnetPrefix is empty (e.g. ""), it auto-detects the local LAN IPv4 prefix (e.g. "192.168.1").
func (c *Client) Discover(ctx context.Context, subnetPrefix string) []Info {
	prefixes := []string{}
	if strings.TrimSpace(subnetPrefix) != "" {
		prefixes = append(prefixes, strings.TrimSuffix(strings.TrimSpace(subnetPrefix), "."))
	} else {
		prefixes = localIPv4Prefixes()
	}
	if len(prefixes) == 0 {
		return []Info{}
	}

	scanClient := &Client{
		http: &http.Client{Timeout: 650 * time.Millisecond},
	}

	var (
		mu      sync.Mutex
		wg      sync.WaitGroup
		results = make([]Info, 0)
		sem     = make(chan struct{}, 64)
	)

	for _, prefix := range prefixes {
		for i := 1; i <= 254; i++ {
			ip := fmt.Sprintf("%s.%d", prefix, i)
			wg.Add(1)
			sem <- struct{}{}
			go func(target string) {
				defer wg.Done()
				defer func() { <-sem }()
				if info, err := scanClient.GetInfo(ctx, target); err == nil && info != nil {
					mu.Lock()
					results = append(results, *info)
					mu.Unlock()
				}
			}(ip)
		}
	}
	wg.Wait()
	return results
}

// LocalIPs returns prioritized non-loopback LAN IPv4 addresses (excluding Docker/virtual bridges).
func LocalIPs() []string {
	ifaces, err := net.Interfaces()
	if err != nil {
		return nil
	}
	preferred := make([]string, 0, 4)
	fallback := make([]string, 0, 4)

	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		name := strings.ToLower(iface.Name)
		if isVirtualInterface(name) {
			continue
		}
		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}
		for _, a := range addrs {
			ipNet, ok := a.(*net.IPNet)
			if !ok || ipNet.IP.IsLoopback() {
				continue
			}
			v4 := ipNet.IP.To4()
			if v4 == nil || v4.IsLinkLocalUnicast() {
				continue
			}
			ipStr := v4.String()
			// Prioritize classic home/box LAN ranges (192.168.x.x, 10.x.x.x)
			if v4[0] == 192 && v4[1] == 168 || v4[0] == 10 {
				preferred = append(preferred, ipStr)
			} else {
				fallback = append(fallback, ipStr)
			}
		}
	}
	return append(preferred, fallback...)
}

func isVirtualInterface(name string) bool {
	prefixes := []string{"docker", "br-", "veth", "virbr", "cni", "flannel", "kube", "lo", "wg", "zt"}
	for _, p := range prefixes {
		if strings.HasPrefix(name, p) {
			return true
		}
	}
	return false
}

func localIPv4Prefixes() []string {
	seen := make(map[string]bool)
	out := make([]string, 0, 2)
	for _, ip := range LocalIPs() {
		parts := strings.Split(ip, ".")
		if len(parts) == 4 {
			prefix := strings.Join(parts[:3], ".")
			if !seen[prefix] {
				seen[prefix] = true
				out = append(out, prefix)
			}
		}
	}
	return out
}
