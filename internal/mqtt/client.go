package mqtt

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"strconv"
	"strings"
	"sync"
	"time"

	"wledsync/internal/config"
	"wledsync/internal/engine"
	"wledsync/internal/protocol"
)

// Client is an ultra-lightweight zero-dependency MQTT 3.1.1 subscriber for WLED Studio.
type Client struct {
	store      *config.Store
	animStore  *config.AnimationStore
	manager    *engine.Manager
	dispatcher *protocol.Dispatcher

	mu        sync.Mutex
	connected bool
	lastErr   string
	reloadCh  chan struct{}
	stopCh    chan struct{}
	conn      net.Conn
}

// NewClient constructs a background MQTT bridge client.
func NewClient(store *config.Store, animStore *config.AnimationStore, mgr *engine.Manager, disp *protocol.Dispatcher) *Client {
	return &Client{
		store:      store,
		animStore:  animStore,
		manager:    mgr,
		dispatcher: disp,
		reloadCh:   make(chan struct{}, 1),
		stopCh:     make(chan struct{}),
	}
}

// Start runs the background MQTT connection loop.
func (c *Client) Start() {
	go c.runLoop()
}

// Reload forces a clean reconnect with updated config settings.
func (c *Client) Reload() {
	c.mu.Lock()
	if c.conn != nil {
		_ = c.conn.Close()
	}
	c.mu.Unlock()
	select {
	case c.reloadCh <- struct{}{}:
	default:
	}
}

// Stop terminates the MQTT client cleanly.
func (c *Client) Stop() {
	close(c.stopCh)
	c.mu.Lock()
	if c.conn != nil {
		_ = c.conn.Close()
	}
	c.mu.Unlock()
}

// Status returns live MQTT connection telemetry.
func (c *Client) Status() map[string]any {
	c.mu.Lock()
	defer c.mu.Unlock()
	cfg := c.store.Get().MQTT
	return map[string]any{
		"enabled":     cfg.Enabled,
		"broker":      cfg.Broker,
		"topicPrefix": cfg.TopicPrefix,
		"connected":   c.connected,
		"lastError":   c.lastErr,
	}
}

func (c *Client) setStatus(ok bool, errMsg string) {
	c.mu.Lock()
	c.connected = ok
	c.lastErr = errMsg
	c.mu.Unlock()
}

func (c *Client) runLoop() {
	for {
		select {
		case <-c.stopCh:
			return
		default:
		}

		cfg := c.store.Get().MQTT
		if !cfg.Enabled || strings.TrimSpace(cfg.Broker) == "" {
			c.setStatus(false, "")
			select {
			case <-c.stopCh:
				return
			case <-c.reloadCh:
			case <-time.After(5 * time.Second):
			}
			continue
		}

		broker := strings.TrimSpace(cfg.Broker)
		broker = strings.TrimPrefix(broker, "mqtt://")
		broker = strings.TrimPrefix(broker, "tcp://")
		if !strings.Contains(broker, ":") {
			broker += ":1883"
		}
		prefix := strings.Trim(strings.TrimSpace(cfg.TopicPrefix), "/")
		if prefix == "" {
			prefix = "wled-studio"
		}

		if err := c.connectAndServe(broker, cfg.Username, cfg.Password, prefix); err != nil {
			c.setStatus(false, err.Error())
		}

		select {
		case <-c.stopCh:
			return
		case <-c.reloadCh:
		case <-time.After(5 * time.Second):
		}
	}
}

func (c *Client) connectAndServe(broker, user, pass, prefix string) error {
	conn, err := net.DialTimeout("tcp", broker, 5*time.Second)
	if err != nil {
		return err
	}
	c.mu.Lock()
	c.conn = conn
	c.mu.Unlock()
	defer func() {
		_ = conn.Close()
		c.mu.Lock()
		if c.conn == conn {
			c.conn = nil
		}
		c.connected = false
		c.mu.Unlock()
	}()

	// 1. Send MQTT 3.1.1 CONNECT packet
	clientID := fmt.Sprintf("wled-studio-%d", time.Now().Unix()%100000)
	if _, err := conn.Write(buildConnectPacket(clientID, user, pass, 30)); err != nil {
		return err
	}

	r := bufio.NewReader(conn)
	_ = conn.SetReadDeadline(time.Now().Add(5 * time.Second))
	pktType, body, err := readPacket(r)
	if err != nil {
		return fmt.Errorf("connack read: %w", err)
	}
	if pktType != 0x20 || len(body) < 2 || body[1] != 0 {
		return fmt.Errorf("mqtt broker rejected connect (code %v)", body)
	}

	// 2. Subscribe to <prefix>/#
	if _, err := conn.Write(buildSubscribePacket(1, prefix+"/#")); err != nil {
		return err
	}
	c.setStatus(true, "")
	log.Printf("MQTT connected to %s (topic %s/#)", broker, prefix)

	// 3. Keepalive PINGREQ goroutine
	pingStop := make(chan struct{})
	defer close(pingStop)
	go func() {
		tk := time.NewTicker(20 * time.Second)
		defer tk.Stop()
		for {
			select {
			case <-pingStop:
				return
			case <-tk.C:
				_, _ = conn.Write([]byte{0xC0, 0x00})
			}
		}
	}()

	// 4. Read loop
	for {
		_ = conn.SetReadDeadline(time.Now().Add(65 * time.Second))
		pType, payload, err := readPacket(r)
		if err != nil {
			return err
		}
		if pType&0xF0 == 0x30 { // PUBLISH
			qos := (pType >> 1) & 0x03
			topic, msg := parsePublish(payload, qos)
			if topic != "" {
				c.handleMessage(prefix, topic, msg)
			}
		}
	}
}

func (c *Client) handleMessage(prefix, topic, payload string) {
	sub := strings.TrimPrefix(topic, prefix+"/")
	sub = strings.TrimSpace(sub)
	payload = strings.TrimSpace(payload)
	engine.LogEvent("mqtt", sub+" → "+payload)

	switch sub {
	case "notify":
		var body struct {
			Text     string `json:"text"`
			Color    string `json:"color"`
			Duration int    `json:"duration"`
			Target   string `json:"target"`
		}
		if json.Unmarshal([]byte(payload), &body) == nil && body.Text != "" {
			c.manager.TargetForStart(body.Target).Notify(body.Text, body.Color, body.Duration)
		} else if payload != "" {
			c.manager.TargetForStart("all").Notify(payload, "#facc15", 8)
		}

	case "effect":
		var body struct {
			Effect string         `json:"effect"`
			Target string         `json:"target"`
			Params map[string]any `json:"params"`
		}
		if json.Unmarshal([]byte(payload), &body) == nil && body.Effect != "" {
			c.manager.TargetForStart(body.Target).Start(body.Effect, body.Params)
		} else if payload != "" {
			c.manager.TargetForStart("all").Start(payload, map[string]any{"speed": 1.0, "scale": 1.0})
		}

	case "animation":
		for _, a := range c.animStore.List() {
			if a.ID == payload || strings.EqualFold(a.Name, payload) {
				c.manager.TargetForStart("all").StartAnimation(a)
				return
			}
		}

	case "scene":
		for _, sc := range c.store.Get().Scenes {
			if sc.ID == payload || strings.EqualFold(sc.Name, payload) {
				c.manager.StartScene(sc, c.animStore)
				return
			}
		}

	case "widget":
		var body struct {
			Label  string `json:"label"`
			Value  string `json:"value"`
			Color  string `json:"color"`
			Target string `json:"target"`
		}
		if json.Unmarshal([]byte(payload), &body) == nil {
			c.manager.TargetForStart(body.Target).StartWidget(body.Label, body.Value, body.Color)
		}

	case "sparkline":
		var body struct {
			Label  string    `json:"label"`
			Values []float64 `json:"values"`
			Color  string    `json:"color"`
			Target string    `json:"target"`
		}
		if json.Unmarshal([]byte(payload), &body) == nil {
			c.manager.TargetForStart(body.Target).StartSparkline(body.Label, body.Values, body.Color)
		}

	case "nowplaying":
		var body struct {
			Title    string `json:"title"`
			Artist   string `json:"artist"`
			ImageURL string `json:"imageUrl"`
			Target   string `json:"target"`
		}
		if json.Unmarshal([]byte(payload), &body) == nil {
			c.manager.TargetForStart(body.Target).StartNowPlaying(body.Title, body.Artist, body.ImageURL)
		}

	case "brightness":
		if v, err := strconv.ParseFloat(payload, 64); err == nil {
			if v > 1 {
				v = v / 100.0
			}
			if v < 0.05 {
				v = 0.05
			}
			if v > 1 {
				v = 1
			}
			m := c.store.Get().Matrix
			m.Brightness = v
			_ = c.store.UpdateMatrix(m)
		}

	case "blackout":
		c.manager.StopAll()
		c.dispatcher.Blackout(c.store.Get())
	}
}

/* ---- Minimal MQTT 3.1.1 Wire Framing ---- */

func writeUTF8(buf *bytes.Buffer, s string) {
	_ = binary.Write(buf, binary.BigEndian, uint16(len(s)))
	buf.WriteString(s)
}

func encodeRemLen(n int) []byte {
	var out []byte
	for {
		b := byte(n % 128)
		n /= 128
		if n > 0 {
			b |= 0x80
		}
		out = append(out, b)
		if n == 0 {
			break
		}
	}
	return out
}

func buildConnectPacket(clientID, user, pass string, keepAlive uint16) []byte {
	var body bytes.Buffer
	writeUTF8(&body, "MQTT")
	body.WriteByte(0x04) // MQTT 3.1.1
	flags := byte(0x02)  // Clean Session
	if user != "" {
		flags |= 0x80
	}
	if pass != "" {
		flags |= 0x40
	}
	body.WriteByte(flags)
	_ = binary.Write(&body, binary.BigEndian, keepAlive)
	writeUTF8(&body, clientID)
	if user != "" {
		writeUTF8(&body, user)
	}
	if pass != "" {
		writeUTF8(&body, pass)
	}
	var pkt bytes.Buffer
	pkt.WriteByte(0x10)
	pkt.Write(encodeRemLen(body.Len()))
	pkt.Write(body.Bytes())
	return pkt.Bytes()
}

func buildSubscribePacket(packetID uint16, topic string) []byte {
	var body bytes.Buffer
	_ = binary.Write(&body, binary.BigEndian, packetID)
	writeUTF8(&body, topic)
	body.WriteByte(0x00) // QoS 0
	var pkt bytes.Buffer
	pkt.WriteByte(0x82)
	pkt.Write(encodeRemLen(body.Len()))
	pkt.Write(body.Bytes())
	return pkt.Bytes()
}

func readPacket(r *bufio.Reader) (byte, []byte, error) {
	hdr, err := r.ReadByte()
	if err != nil {
		return 0, nil, err
	}
	mult := 1
	remLen := 0
	for i := 0; i < 4; i++ {
		b, err := r.ReadByte()
		if err != nil {
			return 0, nil, err
		}
		remLen += int(b&0x7F) * mult
		if b&0x80 == 0 {
			break
		}
		mult *= 128
	}
	if remLen > 2*1024*1024 {
		return 0, nil, fmt.Errorf("mqtt packet too large")
	}
	body := make([]byte, remLen)
	if _, err := io.ReadFull(r, body); err != nil {
		return 0, nil, err
	}
	return hdr, body, nil
}

func parsePublish(body []byte, qos byte) (string, string) {
	if len(body) < 2 {
		return "", ""
	}
	tLen := int(binary.BigEndian.Uint16(body[0:2]))
	idx := 2 + tLen
	if idx > len(body) {
		return "", ""
	}
	topic := string(body[2:idx])
	if qos > 0 {
		idx += 2 // skip packet identifier
	}
	if idx > len(body) {
		return topic, ""
	}
	return topic, string(body[idx:])
}
