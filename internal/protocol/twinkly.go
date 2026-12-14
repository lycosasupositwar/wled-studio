package protocol

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

// TwinklyInfo describes a discovered or probed Twinkly controller (Strings, Curtain, Squares, Flex, Dots).
type TwinklyInfo struct {
	Host        string `json:"host"`
	Name        string `json:"name"`
	Product     string `json:"product"`
	LEDCount    int    `json:"ledCount"`
	LEDProfile  string `json:"ledProfile"` // "RGB" | "RGBW" | "AWW"
	CustomMap   []int  `json:"customMap,omitempty"`
	HasLayout   bool   `json:"hasLayout"`
}

type twinklySession struct {
	tokenStr  string
	token8    [8]byte
	expiresAt time.Time
	rtActive  bool
}

var (
	twMu       sync.Mutex
	twSessions = map[string]*twinklySession{}
	twHTTP     = &http.Client{Timeout: 2500 * time.Millisecond}
)

// ensureTwinklyRT authenticates with a Twinkly controller (/xled/v1/login + /verify)
// and switches it to Real-Time UDP streaming mode ("rt"), caching the 8-byte token.
func ensureTwinklyRT(host string) ([8]byte, error) {
	host = strings.TrimSpace(host)
	twMu.Lock()
	sess, ok := twSessions[host]
	if ok && time.Now().Before(sess.expiresAt) && sess.rtActive {
		tok := sess.token8
		twMu.Unlock()
		return tok, nil
	}
	twMu.Unlock()

	tokStr, tok8, err := twinklyLogin(context.Background(), host)
	if err != nil {
		return [8]byte{}, err
	}
	// Switch controller to real-time UDP mode
	_ = twinklyPostAuth(context.Background(), host, tokStr, "/xled/v1/led/mode", map[string]any{"mode": "rt"})

	twMu.Lock()
	twSessions[host] = &twinklySession{
		tokenStr:  tokStr,
		token8:    tok8,
		expiresAt: time.Now().Add(3*time.Hour + 30*time.Minute),
		rtActive:  true,
	}
	twMu.Unlock()
	return tok8, nil
}

func twinklyLogin(ctx context.Context, host string) (string, [8]byte, error) {
	var zero [8]byte
	chal := make([]byte, 32)
	_, _ = rand.Read(chal)
	body, _ := json.Marshal(map[string]string{
		"challenge": base64.StdEncoding.EncodeToString(chal),
	})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, fmt.Sprintf("http://%s/xled/v1/login", host), bytes.NewReader(body))
	if err != nil {
		return "", zero, err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := twHTTP.Do(req)
	if err != nil {
		return "", zero, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return "", zero, fmt.Errorf("twinkly login HTTP %d", resp.StatusCode)
	}
	var loginRes struct {
		AuthToken         string `json:"authentication_token"`
		ChallengeResponse string `json:"challenge-response"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&loginRes); err != nil {
		return "", zero, err
	}
	rawTok, err := base64.StdEncoding.DecodeString(loginRes.AuthToken)
	if err != nil || len(rawTok) < 8 {
		return "", zero, fmt.Errorf("invalid twinkly auth token")
	}
	var tok8 [8]byte
	copy(tok8[:], rawTok[:8])

	// Verify challenge response to activate the session token
	if err := twinklyPostAuth(ctx, host, loginRes.AuthToken, "/xled/v1/verify", map[string]string{
		"challenge-response": loginRes.ChallengeResponse,
	}); err != nil {
		return "", zero, err
	}
	return loginRes.AuthToken, tok8, nil
}

func twinklyPostAuth(ctx context.Context, host, token, path string, payload any) error {
	raw, _ := json.Marshal(payload)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, fmt.Sprintf("http://%s%s", host, path), bytes.NewReader(raw))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Auth-Token", token)
	resp, err := twHTTP.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("twinkly %s HTTP %d", path, resp.StatusCode)
	}
	return nil
}

// sendTwinklyRT streams RGB pixels to a Twinkly controller using Real-Time UDP v3 (port 7777).
func sendTwinklyRT(conn *net.UDPConn, addr *net.UDPAddr, host string, rgb []byte) (int, int, error) {
	tok8, err := ensureTwinklyRT(host)
	if err != nil {
		return 0, 0, err
	}
	const maxChunk = 900 // 300 RGB LEDs per UDP fragment (Twinkly RT v3 limit)
	packets, totalBytes := 0, 0
	frag := byte(0)
	for offset := 0; offset < len(rgb); offset += maxChunk {
		end := offset + maxChunk
		if end > len(rgb) {
			end = len(rgb)
		}
		chunk := rgb[offset:end]
		pkt := make([]byte, 12+len(chunk))
		pkt[0] = 0x03 // RT Protocol v3
		copy(pkt[1:9], tok8[:])
		pkt[9] = 0x00
		pkt[10] = 0x00
		pkt[11] = frag
		copy(pkt[12:], chunk)
		n, err := conn.WriteToUDP(pkt, addr)
		if err != nil {
			return packets, totalBytes, err
		}
		packets++
		totalBytes += n
		frag++
	}
	return packets, totalBytes, nil
}

// TwinklySetMode switches a Twinkly controller between "off", "movie" (native effects), or "rt".
func TwinklySetMode(ctx context.Context, host, mode string) error {
	host = strings.TrimSpace(host)
	tokStr, _, err := twinklyLogin(ctx, host)
	if err != nil {
		return err
	}
	if err := twinklyPostAuth(ctx, host, tokStr, "/xled/v1/led/mode", map[string]string{"mode": mode}); err != nil {
		return err
	}
	twMu.Lock()
	if s, ok := twSessions[host]; ok {
		s.rtActive = (mode == "rt")
	}
	twMu.Unlock()
	return nil
}

// TwinklyProbe queries /xled/v1/gestalt and optionally imports the 2D/3D LED layout (/xled/v1/led/layout/full)!
func TwinklyProbe(ctx context.Context, host string, includeLayout bool) (TwinklyInfo, error) {
	host = strings.TrimSpace(host)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, fmt.Sprintf("http://%s/xled/v1/gestalt", host), nil)
	if err != nil {
		return TwinklyInfo{}, err
	}
	resp, err := twHTTP.Do(req)
	if err != nil {
		return TwinklyInfo{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return TwinklyInfo{}, fmt.Errorf("twinkly gestalt HTTP %d", resp.StatusCode)
	}
	var g struct {
		DeviceName  string `json:"device_name"`
		ProductName string `json:"product_name"`
		NumLED      int    `json:"number_of_led"`
		LEDProfile  string `json:"led_profile"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&g); err != nil {
		return TwinklyInfo{}, err
	}
	name := g.DeviceName
	if name == "" {
		name = g.ProductName
	}
	if name == "" {
		name = "Twinkly " + host
	}
	info := TwinklyInfo{
		Host:       host,
		Name:       name,
		Product:    g.ProductName,
		LEDCount:   g.NumLED,
		LEDProfile: g.LEDProfile,
	}

	if includeLayout {
		if cm, err := TwinklyFetchLayout(ctx, host); err == nil && len(cm) >= 4 {
			info.CustomMap = cm
			info.HasLayout = true
		}
	}
	return info, nil
}

// TwinklyFetchLayout downloads the controller's mapped LED coordinates from /xled/v1/led/layout/full
// and normalizes them into WLED Studio's [x0, y0, x1, y1, ...] (0..1000) CustomMap format!
func TwinklyFetchLayout(ctx context.Context, host string) ([]int, error) {
	tokStr, _, err := twinklyLogin(ctx, strings.TrimSpace(host))
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, fmt.Sprintf("http://%s/xled/v1/led/layout/full", strings.TrimSpace(host)), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("X-Auth-Token", tokStr)
	resp, err := twHTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return nil, fmt.Errorf("twinkly layout HTTP %d", resp.StatusCode)
	}
	var lay struct {
		Coordinates []struct {
			X float64 `json:"x"`
			Y float64 `json:"y"`
		} `json:"coordinates"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&lay); err != nil {
		return nil, err
	}
	if len(lay.Coordinates) < 2 {
		return nil, fmt.Errorf("no mapped coordinates in Twinkly")
	}
	minX, maxX := lay.Coordinates[0].X, lay.Coordinates[0].X
	minY, maxY := lay.Coordinates[0].Y, lay.Coordinates[0].Y
	for _, c := range lay.Coordinates {
		if c.X < minX {
			minX = c.X
		}
		if c.X > maxX {
			maxX = c.X
		}
		if c.Y < minY {
			minY = c.Y
		}
		if c.Y > maxY {
			maxY = c.Y
		}
	}
	spanX := maxX - minX
	if spanX < 0.0001 {
		spanX = 1
	}
	spanY := maxY - minY
	if spanY < 0.0001 {
		spanY = 1
	}
	out := make([]int, len(lay.Coordinates)*2)
	for i, c := range lay.Coordinates {
		nx := int(((c.X - minX) / spanX) * 1000.0)
		// Twinkly Y axis points upward (1 = top, 0 = bottom), invert for screen coordinates (0 = top)
		ny := int((1.0 - (c.Y-minY)/spanY) * 1000.0)
		if nx < 0 {
			nx = 0
		} else if nx > 1000 {
			nx = 1000
		}
		if ny < 0 {
			ny = 0
		} else if ny > 1000 {
			ny = 1000
		}
		out[i*2] = nx
		out[i*2+1] = ny
	}
	return out, nil
}

// TwinklyDiscover broadcasts the official Twinkly LAN discovery packet on UDP port 5555.
func TwinklyDiscover(ctx context.Context) []TwinklyInfo {
	conn, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4zero, Port: 0})
	if err != nil {
		return nil
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(900 * time.Millisecond))

	_, _ = conn.WriteToUDP([]byte("\x01discover"), &net.UDPAddr{IP: net.IPv4bcast, Port: 5555})

	seen := map[string]bool{}
	buf := make([]byte, 512)
	for {
		n, raddr, err := conn.ReadFromUDP(buf)
		if err != nil || n == 0 {
			break
		}
		if raddr != nil {
			seen[raddr.IP.String()] = true
		}
	}

	out := make([]TwinklyInfo, 0, len(seen))
	for ip := range seen {
		if info, err := TwinklyProbe(ctx, ip, true); err == nil {
			out = append(out, info)
		}
	}
	return out
}
