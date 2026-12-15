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
	"sort"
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
	CustomMap3D []int  `json:"customMap3d,omitempty"`
	HasLayout   bool   `json:"hasLayout"`
	Is3D        bool   `json:"is3d"`
}

type twinklySession struct {
	tokenStr   string
	token8     [8]byte
	expiresAt  time.Time
	lastSentAt time.Time
	rtActive   bool
	isRGBW     bool
}

var (
	twMu       sync.Mutex
	twSessions = map[string]*twinklySession{}
	twHTTP     = &http.Client{Timeout: 2500 * time.Millisecond}
)

// detectTwinklyRGBW queries unauthenticated /xled/v1/gestalt to check if the string uses 4-byte RGBW pixels.
func detectTwinklyRGBW(ctx context.Context, host string) bool {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, fmt.Sprintf("http://%s/xled/v1/gestalt", host), nil)
	if err != nil {
		return false
	}
	resp, err := twHTTP.Do(req)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	var g struct {
		LEDProfile string `json:"led_profile"`
	}
	if json.NewDecoder(resp.Body).Decode(&g) != nil {
		return false
	}
	return strings.Contains(strings.ToUpper(g.LEDProfile), "RGBW")
}

// ensureTwinklyRT authenticates with a Twinkly controller (/xled/v1/login + /verify)
// and switches it to Real-Time UDP streaming mode ("rt"), caching the 8-byte token and RGBW profile.
// If idle for >15s (Twinkly exits RT mode automatically after ~30s of silence), it re-activates RT mode!
func ensureTwinklyRT(host string) ([8]byte, bool, error) {
	host = strings.TrimSpace(host)
	now := time.Now()
	twMu.Lock()
	sess, ok := twSessions[host]
	if ok && now.Before(sess.expiresAt) && sess.rtActive && now.Sub(sess.lastSentAt) < 15*time.Second {
		sess.lastSentAt = now
		tok := sess.token8
		rgbw := sess.isRGBW
		twMu.Unlock()
		return tok, rgbw, nil
	}
	var cachedTokStr string
	var cachedTok8 [8]byte
	var cachedRGBW bool
	hasValidToken := ok && now.Before(sess.expiresAt) && sess.tokenStr != ""
	if hasValidToken {
		cachedTokStr = sess.tokenStr
		cachedTok8 = sess.token8
		cachedRGBW = sess.isRGBW
	}
	twMu.Unlock()

	ctx, cancel := context.WithTimeout(context.Background(), 2500*time.Millisecond)
	defer cancel()

	// Fast path: token still valid, just re-enable "rt" mode after idle gap
	if hasValidToken {
		if err := twinklyPostAuth(ctx, host, cachedTokStr, "/xled/v1/led/mode", map[string]any{"mode": "rt"}); err == nil {
			twMu.Lock()
			if s, exists := twSessions[host]; exists && s.tokenStr == cachedTokStr {
				s.rtActive = true
				s.lastSentAt = time.Now()
			}
			twMu.Unlock()
			return cachedTok8, cachedRGBW, nil
		}
	}

	// Full login + verify + detect RGBW + switch to "rt"
	isRGBW := detectTwinklyRGBW(ctx, host)
	tokStr, tok8, err := twinklyLogin(ctx, host)
	if err != nil {
		return [8]byte{}, false, err
	}
	if err := twinklyPostAuth(ctx, host, tokStr, "/xled/v1/led/mode", map[string]any{"mode": "rt"}); err != nil {
		return [8]byte{}, false, err
	}

	twMu.Lock()
	twSessions[host] = &twinklySession{
		tokenStr:   tokStr,
		token8:     tok8,
		expiresAt:  time.Now().Add(3*time.Hour + 30*time.Minute),
		lastSentAt: time.Now(),
		rtActive:   true,
		isRGBW:     isRGBW,
	}
	twMu.Unlock()
	return tok8, isRGBW, nil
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

// sendTwinklyRT streams RGB (or RGBW for RGB+W strings) pixels to a Twinkly controller using Real-Time UDP v3 (port 7777).
func sendTwinklyRT(conn *net.UDPConn, addr *net.UDPAddr, host string, rgb []byte) (int, int, error) {
	tok8, isRGBW, err := ensureTwinklyRT(host)
	if err != nil {
		return 0, 0, err
	}
	payload := rgb
	if isRGBW {
		// Twinkly RGBW expects 4 bytes per LED in W, R, G, B order!
		nLEDs := len(rgb) / 3
		payload = make([]byte, nLEDs*4)
		for i := 0; i < nLEDs; i++ {
			r, g, b := rgb[i*3], rgb[i*3+1], rgb[i*3+2]
			w := r
			if g < w {
				w = g
			}
			if b < w {
				w = b
			}
			payload[i*4] = w
			payload[i*4+1] = r - w
			payload[i*4+2] = g - w
			payload[i*4+3] = b - w
		}
	}
	const maxChunk = 900 // Twinkly RT v3 max 900 bytes per UDP fragment
	packets, totalBytes := 0, 0
	frag := byte(0)
	for offset := 0; offset < len(payload); offset += maxChunk {
		end := offset + maxChunk
		if end > len(payload) {
			end = len(payload)
		}
		chunk := payload[offset:end]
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
	isRGBW := detectTwinklyRGBW(ctx, host)
	tokStr, tok8, err := twinklyLogin(ctx, host)
	if err != nil {
		return err
	}
	if err := twinklyPostAuth(ctx, host, tokStr, "/xled/v1/led/mode", map[string]string{"mode": mode}); err != nil {
		return err
	}
	twMu.Lock()
	twSessions[host] = &twinklySession{
		tokenStr:   tokStr,
		token8:     tok8,
		expiresAt:  time.Now().Add(3*time.Hour + 30*time.Minute),
		lastSentAt: time.Now(),
		rtActive:   mode == "rt",
		isRGBW:     isRGBW,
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
		if cm2d, cm3d, is3d, err := TwinklyFetchLayout3D(ctx, host); err == nil && len(cm2d) >= 4 {
			info.CustomMap = cm2d
			info.CustomMap3D = cm3d
			info.HasLayout = true
			info.Is3D = is3d
		}
	}
	return info, nil
}

// TwinklyFetchLayout3D downloads the controller's mapped 2D & 3D LED coordinates from /xled/v1/led/layout/full
// and normalizes them into [x0, y0, ...] (2D) and [x0, y0, z0, ...] (3D) in 0..1000 space!
func TwinklyFetchLayout3D(ctx context.Context, host string) ([]int, []int, bool, error) {
	host = strings.TrimSpace(host)
	isRGBW := detectTwinklyRGBW(ctx, host)
	tokStr, tok8, err := twinklyLogin(ctx, host)
	if err != nil {
		return nil, nil, false, err
	}
	// Keep session cache in sync so logging in here never leaves a stale token for RT streaming!
	twMu.Lock()
	twSessions[host] = &twinklySession{
		tokenStr:  tokStr,
		token8:    tok8,
		expiresAt: time.Now().Add(3*time.Hour + 30*time.Minute),
		rtActive:  false,
		isRGBW:    isRGBW,
	}
	twMu.Unlock()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, fmt.Sprintf("http://%s/xled/v1/led/layout/full", host), nil)
	if err != nil {
		return nil, nil, false, err
	}
	req.Header.Set("X-Auth-Token", tokStr)
	resp, err := twHTTP.Do(req)
	if err != nil {
		return nil, nil, false, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return nil, nil, false, fmt.Errorf("twinkly layout HTTP %d", resp.StatusCode)
	}
	var lay struct {
		Source      string `json:"source"`
		Coordinates []struct {
			X float64 `json:"x"`
			Y float64 `json:"y"`
			Z float64 `json:"z"`
		} `json:"coordinates"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&lay); err != nil {
		return nil, nil, false, err
	}
	if len(lay.Coordinates) < 2 {
		return nil, nil, false, fmt.Errorf("no mapped coordinates in Twinkly")
	}
	n := len(lay.Coordinates)
	xs := make([]float64, n)
	ys := make([]float64, n)
	zs := make([]float64, n)
	for i, c := range lay.Coordinates {
		xs[i] = c.X
		ys[i] = c.Y
		zs[i] = c.Z
	}
	robustBounds := func(vals []float64) (float64, float64) {
		cp := make([]float64, len(vals))
		copy(cp, vals)
		sort.Float64s(cp)
		loIdx, hiIdx := 0, len(cp)-1
		if len(cp) >= 25 {
			trim := len(cp) / 50 // 2% trim on each side to ignore stray outlier LEDs
			loIdx = trim
			hiIdx = len(cp) - 1 - trim
		}
		return cp[loIdx], cp[hiIdx]
	}
	minX, maxX := robustBounds(xs)
	minY, maxY := robustBounds(ys)
	minZ, maxZ := robustBounds(zs)

	spanX := maxX - minX
	spanY := maxY - minY
	spanZ := maxZ - minZ
	is3D := spanZ > 0.001 || strings.Contains(strings.ToLower(lay.Source), "3d")

	midX := (minX + maxX) * 0.5
	midY := (minY + maxY) * 0.5
	midZ := (minZ + maxZ) * 0.5

	// Preserve true aspect ratio and strictly center around (500, 500, 500) with 4% clean margin!
	maxSpan2D := spanX
	if spanY > maxSpan2D {
		maxSpan2D = spanY
	}
	if maxSpan2D < 0.0001 {
		maxSpan2D = 1
	}
	maxSpan3D := maxSpan2D
	if is3D && spanZ > maxSpan3D {
		maxSpan3D = spanZ
	}

	clamp1000 := func(v float64) int {
		iv := int(v + 0.5)
		if iv < 0 {
			return 0
		}
		if iv > 1000 {
			return 1000
		}
		return iv
	}

	out2D := make([]int, n*2)
	out3D := make([]int, n*3)
	const usable = 920.0 // maps [-0.5..+0.5] into [40..960], centered at 500
	for i, c := range lay.Coordinates {
		nx2 := clamp1000(500.0 + ((c.X-midX)/maxSpan2D)*usable)
		// Twinkly Y axis points upward (1 = top, 0 = bottom), invert for screen coordinates (0 = top)
		ny2 := clamp1000(500.0 - ((c.Y-midY)/maxSpan2D)*usable)
		out2D[i*2] = nx2
		out2D[i*2+1] = ny2

		nx3 := clamp1000(500.0 + ((c.X-midX)/maxSpan3D)*usable)
		ny3 := clamp1000(500.0 - ((c.Y-midY)/maxSpan3D)*usable)
		nz3 := 500
		if is3D {
			nz3 = clamp1000(500.0 + ((c.Z-midZ)/maxSpan3D)*usable)
		}
		out3D[i*3] = nx3
		out3D[i*3+1] = ny3
		out3D[i*3+2] = nz3
	}
	return out2D, out3D, is3D, nil
}

// TwinklyDiscover finds all Twinkly controllers on the local LAN using BOTH:
// 1. Official UDP port 5555 broadcast ("\x01discover") on 255.255.255.255 + every local /24 broadcast address, AND
// 2. Concurrent HTTP /xled/v1/gestalt subnet sweep (works even in Docker bridge mode or when UDP broadcast is filtered!).
func TwinklyDiscover(ctx context.Context) []TwinklyInfo {
	seenMu := sync.Mutex{}
	seenIPs := map[string]bool{}
	addIP := func(ip string) {
		seenMu.Lock()
		seenIPs[ip] = true
		seenMu.Unlock()
	}

	// Collect local LAN IPv4 /24 prefixes (e.g. "192.168.1")
	prefixes := localLANPrefixes()

	// Phase 1: Official Twinkly UDP 5555 discovery (2 bursts on global + subnet broadcasts)
	if conn, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4zero, Port: 0}); err == nil {
		defer conn.Close()
		_ = conn.SetDeadline(time.Now().Add(1400 * time.Millisecond))

		targets := []*net.UDPAddr{{IP: net.IPv4bcast, Port: 5555}}
		for _, pref := range prefixes {
			if bcast := net.ParseIP(pref + ".255"); bcast != nil {
				targets = append(targets, &net.UDPAddr{IP: bcast, Port: 5555})
			}
		}
		for burst := 0; burst < 2; burst++ {
			for _, dst := range targets {
				_, _ = conn.WriteToUDP([]byte("\x01discover"), dst)
			}
			if burst == 0 {
				time.Sleep(220 * time.Millisecond)
			}
		}

		buf := make([]byte, 512)
		for {
			n, raddr, err := conn.ReadFromUDP(buf)
			if err != nil || n == 0 {
				break
			}
			if raddr != nil {
				addIP(raddr.IP.String())
			}
			// Twinkly UDP reply also encodes the controller IP in bytes 0..3 reversed (ip[3].ip[2].ip[1].ip[0]) before "OK"
			if n >= 6 && buf[4] == 'O' && buf[5] == 'K' {
				revIP := fmt.Sprintf("%d.%d.%d.%d", buf[3], buf[2], buf[1], buf[0])
				if net.ParseIP(revIP) != nil {
					addIP(revIP)
				}
			}
		}
	}

	// Phase 2: Fast concurrent /24 HTTP /xled/v1/gestalt sweep (fallback when UDP broadcast is blocked by router/Docker)
	fastClient := &http.Client{Timeout: 450 * time.Millisecond}
	sem := make(chan struct{}, 64)
	var wg sync.WaitGroup
	for _, pref := range prefixes {
		for hostNum := 1; hostNum <= 254; hostNum++ {
			ip := fmt.Sprintf("%s.%d", pref, hostNum)
			seenMu.Lock()
			already := seenIPs[ip]
			seenMu.Unlock()
			if already {
				continue
			}
			wg.Add(1)
			sem <- struct{}{}
			go func(targetIP string) {
				defer wg.Done()
				defer func() { <-sem }()
				req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://"+targetIP+"/xled/v1/gestalt", nil)
				if err != nil {
					return
				}
				resp, err := fastClient.Do(req)
				if err != nil {
					return
				}
				defer resp.Body.Close()
				if resp.StatusCode == http.StatusOK {
					var g struct {
						NumLED int `json:"number_of_led"`
					}
					if json.NewDecoder(resp.Body).Decode(&g) == nil && g.NumLED > 0 {
						addIP(targetIP)
					}
				}
			}(ip)
		}
	}
	wg.Wait()

	// Probe all discovered Twinkly IPs (including 2D/3D layout import!)
	out := make([]TwinklyInfo, 0, len(seenIPs))
	for ip := range seenIPs {
		if info, err := TwinklyProbe(ctx, ip, true); err == nil {
			out = append(out, info)
		}
	}
	return out
}

func localLANPrefixes() []string {
	seen := map[string]bool{}
	out := []string{}
	ifaces, err := net.Interfaces()
	if err != nil {
		return out
	}
	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}
		for _, a := range addrs {
			ipNet, ok := a.(*net.IPNet)
			if !ok || ipNet.IP == nil {
				continue
			}
			v4 := ipNet.IP.To4()
			if v4 == nil || v4.IsLoopback() {
				continue
			}
			// Skip Docker bridge 172.17-31 if we want real LAN, still allow private LANs
			pref := fmt.Sprintf("%d.%d.%d", v4[0], v4[1], v4[2])
			if !seen[pref] {
				seen[pref] = true
				out = append(out, pref)
			}
		}
	}
	return out
}
