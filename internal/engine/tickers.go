package engine

import (
	"encoding/json"
	"encoding/xml"
	"fmt"
	"math"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

type rssFeed struct {
	Channel struct {
		Items []struct {
			Title string `xml:"title"`
		} `xml:"item"`
	} `xml:"channel"`
	Entries []struct {
		Title string `xml:"title"`
	} `xml:"entry"`
}

func fetchRSSHeadlines(feedURL string) string {
	if feedURL == "" {
		feedURL = "https://www.francetvinfo.fr/titres.rss"
	}
	client := &http.Client{Timeout: 6 * time.Second}
	req, err := http.NewRequest(http.MethodGet, feedURL, nil)
	if err != nil {
		return "RSS ERROR"
	}
	req.Header.Set("User-Agent", "WLED-Studio/1.0")
	resp, err := client.Do(req)
	if err != nil {
		return "RSS OFFLINE"
	}
	defer resp.Body.Close()
	var feed rssFeed
	if err := xml.NewDecoder(resp.Body).Decode(&feed); err != nil {
		return "RSS PARSE ERROR"
	}
	titles := make([]string, 0, 8)
	for _, it := range feed.Channel.Items {
		t := strings.TrimSpace(it.Title)
		if t != "" {
			titles = append(titles, t)
		}
		if len(titles) >= 8 {
			break
		}
	}
	if len(titles) == 0 {
		for _, en := range feed.Entries {
			t := strings.TrimSpace(en.Title)
			if t != "" {
				titles = append(titles, t)
			}
			if len(titles) >= 8 {
				break
			}
		}
	}
	if len(titles) == 0 {
		return "NO RSS ITEMS"
	}
	return strings.Join(titles, "  •  ")
}

// StartRSSTicker fetches any RSS/Atom feed and scrolls live headlines autonomously on the matrix.
func (e *Engine) StartRSSTicker(feedURL, colorHex string) {
	if feedURL == "" {
		feedURL = "https://www.francetvinfo.fr/titres.rss"
	}
	if colorHex == "" {
		colorHex = "#38bdf8"
	}
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "rss"
	e.params = map[string]any{"url": feedURL, "color": colorHex}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	go func() {
		r, g, b := parseHexColor(colorHex)
		text := fetchRSSHeadlines(feedURL)
		lastFetch := time.Now()
		tw := measureText(text)
		scrollX := float64(e.store.Get().Matrix.Width)

		for {
			select {
			case <-stopCh:
				return
			default:
			}
			if time.Since(lastFetch) > 10*time.Minute {
				text = fetchRSSHeadlines(feedURL)
				tw = measureText(text)
				lastFetch = time.Now()
			}
			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				if h >= 14 {
					topH := maxInt(6, h/3)
					drawAutoText(buf, w, h, "NEWS", 0, topH, 0, 248, 113, 113)
					sc := maxInt(1, (h-topH)/8)
					tw = measureScaledText(text, sc)
					ty := topH + maxInt(0, (h-topH-5*sc)/2)
					drawScaledText(buf, w, h, text, int(math.Round(scrollX)), ty, sc, r, g, b)
				} else {
					drawCompactText(buf, w, h, text, int(math.Round(scrollX)), maxInt(0, (h-5)/2), 1, r, g, b)
					tw = measureCompactText(text, 1)
				}
				e.send(buf, w, h, "rss", cfg)
				scrollX -= 0.48
				if scrollX < float64(-tw-4) {
					scrollX = float64(w + 2)
				}
			}
			select {
			case <-stopCh:
				return
			case <-time.After(48 * time.Millisecond):
			}
		}
	}()
}

type cryptoQuote struct {
	Symbol string
	Price  float64
	Change float64
}

func fetchCryptoQuotes(coins string) []cryptoQuote {
	if strings.TrimSpace(coins) == "" {
		coins = "bitcoin,ethereum,solana"
	}
	url := fmt.Sprintf(
		"https://api.coingecko.com/api/v3/simple/price?ids=%s&vs_currencies=eur&include_24hr_change=true",
		strings.ToLower(strings.ReplaceAll(coins, " ", "")),
	)
	client := &http.Client{Timeout: 6 * time.Second}
	resp, err := client.Get(url)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()

	var raw map[string]struct {
		EUR    float64 `json:"eur"`
		Change float64 `json:"eur_24h_change"`
	}
	if json.NewDecoder(resp.Body).Decode(&raw) != nil {
		return nil
	}
	symMap := map[string]string{
		"bitcoin": "BTC", "ethereum": "ETH", "solana": "SOL",
		"cardano": "ADA", "ripple": "XRP", "dogecoin": "DOGE",
	}
	order := strings.Split(strings.ToLower(strings.ReplaceAll(coins, " ", "")), ",")
	out := make([]cryptoQuote, 0, len(order))
	for _, id := range order {
		if v, ok := raw[id]; ok {
			sym := symMap[id]
			if sym == "" {
				sym = strings.ToUpper(id)
				if len(sym) > 4 {
					sym = sym[:4]
				}
			}
			out = append(out, cryptoQuote{Symbol: sym, Price: v.EUR, Change: v.Change})
		}
	}
	return out
}

// StartCryptoTicker scrolls live free CoinGecko crypto prices with green/red 24h change coloring.
func (e *Engine) StartCryptoTicker(coins string) {
	if strings.TrimSpace(coins) == "" {
		coins = "bitcoin,ethereum,solana"
	}
	e.Stop()
	e.mu.Lock()
	e.running = true
	e.effect = "crypto"
	e.params = map[string]any{"coins": coins}
	stopCh := make(chan struct{})
	e.stopCh = stopCh
	e.mu.Unlock()

	go func() {
		quotes := fetchCryptoQuotes(coins)
		lastFetch := time.Now()
		idx := 0
		scrollX := float64(e.store.Get().Matrix.Width)

		for {
			select {
			case <-stopCh:
				return
			default:
			}
			if time.Since(lastFetch) > 3*time.Minute {
				if q := fetchCryptoQuotes(coins); len(q) > 0 {
					quotes = q
				}
				lastFetch = time.Now()
			}
			var line string
			var r, g, b byte = 34, 197, 94
			if len(quotes) == 0 {
				line = "CRYPTO OFFLINE"
				r, g, b = 248, 113, 113
			} else {
				q := quotes[idx%len(quotes)]
				sign := "+"
				if q.Change < 0 {
					sign = ""
					r, g, b = 239, 68, 68
				}
				if q.Price >= 100 {
					line = fmt.Sprintf("%s %.0fE %s%.1f%%", q.Symbol, q.Price, sign, q.Change)
				} else {
					line = fmt.Sprintf("%s %.2fE %s%.1f%%", q.Symbol, q.Price, sign, q.Change)
				}
			}
			cfg := e.store.Get()
			w, h := e.targetDimensions(cfg)
			if w > 0 && h > 0 {
				buf := make([]byte, w*h*3)
				sc := maxInt(1, h/10)
				tw := measureScaledText(line, sc)
				if h <= 10 {
					tw = measureCompactText(line, 1)
					drawCompactText(buf, w, h, line, int(math.Round(scrollX)), maxInt(0, (h-5)/2), 1, r, g, b)
				} else {
					drawScaledText(buf, w, h, line, int(math.Round(scrollX)), maxInt(0, (h-5*sc)/2), sc, r, g, b)
				}
				e.send(buf, w, h, "crypto", cfg)
				scrollX -= 0.48 * float64(sc)
				if scrollX < float64(-tw-4) {
					scrollX = float64(w + 2)
					idx++
				}
			}
			select {
			case <-stopCh:
				return
			case <-time.After(50 * time.Millisecond):
			}
		}
	}()
}

// UptimeStatus stores the live health result of one monitored URL/service.
type UptimeStatus struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	URL       string `json:"url"`
	Up        bool   `json:"up"`
	LatencyMs int64  `json:"latencyMs"`
	CheckedAt string `json:"checkedAt"`
}

var (
	uptimeMu     sync.RWMutex
	uptimeStates = make(map[string]UptimeStatus)
)

// UptimeStatuses returns a snapshot of all monitored services' current status.
func UptimeStatuses() map[string]UptimeStatus {
	uptimeMu.RLock()
	defer uptimeMu.RUnlock()
	out := make(map[string]UptimeStatus, len(uptimeStates))
	for k, v := range uptimeStates {
		out[k] = v
	}
	return out
}

func probeTarget(rawURL string) (bool, int64) {
	t0 := time.Now()
	u := strings.TrimSpace(rawURL)
	if u == "" {
		return false, 0
	}
	if strings.HasPrefix(u, "http://") || strings.HasPrefix(u, "https://") {
		c := &http.Client{Timeout: 4 * time.Second}
		resp, err := c.Get(u)
		if err != nil {
			return false, time.Since(t0).Milliseconds()
		}
		_ = resp.Body.Close()
		return resp.StatusCode < 500, time.Since(t0).Milliseconds()
	}
	// TCP host:port probe
	if !strings.Contains(u, ":") {
		u += ":80"
	}
	conn, err := net.DialTimeout("tcp", u, 3*time.Second)
	if err != nil {
		return false, time.Since(t0).Milliseconds()
	}
	_ = conn.Close()
	return true, time.Since(t0).Milliseconds()
}

// StartUptimeMonitor launches a background service health watcher that flashes a red alert on WLED when a service drops.
func (m *Manager) StartUptimeMonitor() {
	go func() {
		prevUp := make(map[string]bool)
		for {
			cfg := m.store.Get()
			for _, chk := range cfg.UptimeChecks {
				if !chk.Enabled || chk.URL == "" {
					continue
				}
				up, ms := probeTarget(chk.URL)
				uptimeMu.Lock()
				uptimeStates[chk.ID] = UptimeStatus{
					ID:        chk.ID,
					Name:      chk.Name,
					URL:       chk.URL,
					Up:        up,
					LatencyMs: ms,
					CheckedAt: time.Now().Format("15:04:05"),
				}
				uptimeMu.Unlock()

				wasUp, seen := prevUp[chk.ID]
				prevUp[chk.ID] = up
				if (!seen || wasUp) && !up {
					// Service just went DOWN -> flash red alert!
					LogEvent("uptime", "DOWN: "+chk.Name+" ("+chk.URL+")")
					m.TargetForStart("all").Notify("DOWN: "+chk.Name, "#ef4444", 10)
				}
			}
			time.Sleep(60 * time.Second)
		}
	}()
}
