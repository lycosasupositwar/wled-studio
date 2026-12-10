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
	LEDCount int    `json:"ledCount"`
	MatrixW  int    `json:"matrixW"`
	MatrixH  int    `json:"matrixH"`
	MAC      string `json:"mac"`
	RSSI     int    `json:"rssi"`
	Live     bool   `json:"live"`
	Online   bool   `json:"online"`
}

type rawWLEDInfo struct {
	Ver  string `json:"ver"`
	Name string `json:"name"`
	MAC  string `json:"mac"`
	Live bool   `json:"live"`
	Leds struct {
		Count  int `json:"count"`
		Matrix struct {
			W int `json:"w"`
			H int `json:"h"`
		} `json:"matrix"`
	} `json:"leds"`
	Wifi struct {
		RSSI int `json:"rssi"`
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
		LEDCount: raw.Leds.Count,
		MatrixW:  raw.Leds.Matrix.W,
		MatrixH:  raw.Leds.Matrix.H,
		MAC:      raw.MAC,
		RSSI:     raw.Wifi.RSSI,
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

// SavePixelPreset pushes a Pixel Art frame directly into WLED's internal flash as a standalone offline preset!
func (c *Client) SavePixelPreset(ctx context.Context, host string, slot int, name string, hexPixels []string) error {
	if slot < 1 || slot > 250 {
		slot = 1
	}
	if name == "" {
		name = "WLED Studio"
	}
	// WLED seg[0].i accepts hex color strings ["RRGGBB", ...]
	payload, err := json.Marshal(map[string]any{
		"on":    true,
		"psave": slot,
		"n":     name,
		"seg": []map[string]any{
			{"id": 0, "i": hexPixels},
		},
	})
	if err != nil {
		return err
	}
	longClient := &http.Client{Timeout: 6 * time.Second}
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
