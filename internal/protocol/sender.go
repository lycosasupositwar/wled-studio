package protocol

import (
	"fmt"
	"net"
	"strings"
	"sync"
	"time"

	"wledsync/internal/config"
)

// Stats holds real-time streaming telemetry.
type Stats struct {
	Active         bool    `json:"active"`
	Source         string  `json:"source"`
	FPS            float64 `json:"fps"`
	PacketsPerSec  float64 `json:"packetsPerSec"`
	Kbps           float64 `json:"kbps"`
	TotalFrames    uint64  `json:"totalFrames"`
	TotalPackets   uint64  `json:"totalPackets"`
	ActiveDevices  int     `json:"activeDevices"`
	LastError      string  `json:"lastError,omitempty"`
	CanvasWidth    int     `json:"canvasWidth"`
	CanvasHeight   int     `json:"canvasHeight"`
}

type frameSnapshot struct {
	rgb    []byte
	width  int
	height int
	at     time.Time
}

// Dispatcher sends RGB frames to all enabled devices concurrently and tracks telemetry.
type Dispatcher struct {
	mu          sync.Mutex
	conn        *net.UDPConn
	addrCache   map[string]*net.UDPAddr
	devBufs      map[string][]byte
	lastFrames   map[string]*frameSnapshot
	wallExcluded map[string]bool
	ddpSeq       uint8
	artSeq      uint8
	e131Seq     uint8

	// Telemetry window
	winStart    time.Time
	winFrames   int
	winPackets  int
	winBytes    int
	lastFrameAt time.Time
	stats       Stats
}

// NewDispatcher initializes a reusable UDP socket for outbound LED streaming.
func NewDispatcher() (*Dispatcher, error) {
	conn, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4zero, Port: 0})
	if err != nil {
		return nil, err
	}
	_ = conn.SetWriteBuffer(1024 * 1024)
	return &Dispatcher{
		conn:       conn,
		addrCache:  make(map[string]*net.UDPAddr),
		devBufs:      make(map[string][]byte),
		lastFrames:   make(map[string]*frameSnapshot),
		wallExcluded: make(map[string]bool),
		ddpSeq:       1,
		artSeq:     1,
		e131Seq:    1,
		winStart:   time.Now(),
	}, nil
}

// Close closes the underlying UDP socket.
func (d *Dispatcher) Close() error {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.conn != nil {
		return d.conn.Close()
	}
	return nil
}

// ClearAddrCache invalidates cached DNS/IP resolutions when config changes.
func (d *Dispatcher) ClearAddrCache() {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.addrCache = make(map[string]*net.UDPAddr)
}

// ExcludeFromWall stops the global "all" stream from overwriting specific device IDs,
// allowing individual panels to be turned off or run an independent effect while "all" keeps playing on the rest.
func (d *Dispatcher) ExcludeFromWall(deviceIDs ...string) {
	d.mu.Lock()
	defer d.mu.Unlock()
	for _, id := range deviceIDs {
		if id != "" {
			d.wallExcluded[id] = true
		}
	}
}

// ClearWallExclusions re-attaches all devices to the global "all" stream.
func (d *Dispatcher) ClearWallExclusions() {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.wallExcluded = make(map[string]bool)
}

// SendFrame dispatches a single RGB frame across all enabled devices in cfg.
func (d *Dispatcher) SendFrame(rgb []byte, width, height int, source string, cfg config.AppConfig) {
	d.SendFrameTo(rgb, width, height, source, cfg, "")
}

// SendFrameTo dispatches an RGB frame either to all enabled devices (targetID == "" or "all")
// or to a single specific device (filling that device independently from offset 0,0).
func (d *Dispatcher) SendFrameTo(rgb []byte, width, height int, source string, cfg config.AppConfig, targetID string) {
	d.mu.Lock()
	defer d.mu.Unlock()

	if len(rgb) < width*height*3 || width <= 0 || height <= 0 {
		return
	}

	d.ddpSeq++
	if d.ddpSeq > 15 || d.ddpSeq == 0 {
		d.ddpSeq = 1
	}
	d.artSeq++
	if d.artSeq == 0 {
		d.artSeq = 1
	}
	d.e131Seq++

	isRoom := strings.HasPrefix(targetID, "room:")
	var roomDevs map[string]bool
	if isRoom {
		roomID := strings.TrimPrefix(targetID, "room:")
		roomDevs = make(map[string]bool)
		for _, r := range cfg.Rooms {
			if r.ID == roomID {
				for _, did := range r.DeviceIDs {
					roomDevs[did] = true
				}
				break
			}
		}
	}

	singleTarget := targetID != "" && targetID != "all" && !isRoom
	activeCount := 0
	framePackets := 0
	frameBytes := 0
	var lastErr string

	for _, dev := range cfg.Devices {
		if isRoom {
			if !roomDevs[dev.ID] || dev.Host == "" {
				continue
			}
			dev.OffsetX = 0
			dev.OffsetY = 0
		} else if singleTarget {
			if dev.ID != targetID || dev.Host == "" {
				continue
			}
			// Independent mode: render starting at (0,0) for this specific matrix
			dev.OffsetX = 0
			dev.OffsetY = 0
		} else {
			if !dev.Enabled || dev.Host == "" || d.wallExcluded[dev.ID] {
				continue
			}
		}
		activeCount++

		port := dev.Port
		if port <= 0 {
			port = config.DefaultPort(dev.Protocol)
		}

		var addr *net.UDPAddr
		if !(dev.Protocol == config.ProtocolE131 && dev.Multicast) {
			key := fmt.Sprintf("%s:%d", dev.Host, port)
			var ok bool
			addr, ok = d.addrCache[key]
			if !ok {
				resolved, err := net.ResolveUDPAddr("udp4", key)
				if err != nil {
					lastErr = fmt.Sprintf("%s: %v", dev.Name, err)
					continue
				}
				d.addrCache[key] = resolved
				addr = resolved
			}
		}

		mapped := MapDeviceFrame(rgb, width, height, dev, cfg.Matrix.Brightness, cfg.Matrix.Gamma, d.devBufs[dev.ID])
		d.devBufs[dev.ID] = mapped

		var pkts, bytesSent int
		var err error
		switch dev.Protocol {
		case config.ProtocolArtNet:
			pkts, bytesSent, err = SendArtNet(d.conn, addr, mapped, dev.StartUniverse, d.artSeq)
		case config.ProtocolE131:
			pkts, bytesSent, err = SendE131(d.conn, addr, port, dev.Multicast, mapped, dev.StartUniverse, dev.Priority, d.e131Seq)
		case config.ProtocolTwinkly:
			pkts, bytesSent, err = sendTwinklyRT(d.conn, addr, dev.Host, mapped)
		default:
			pkts, bytesSent, err = SendDDP(d.conn, addr, mapped, d.ddpSeq)
		}
		if err != nil {
			lastErr = fmt.Sprintf("%s: %v", dev.Name, err)
		}
		framePackets += pkts
		frameBytes += bytesSent
	}

	now := time.Now()
	d.lastFrameAt = now

	// Store latest raw RGB snapshot for live UI preview (per targetID and global "all")
	snapKey := "all"
	if singleTarget {
		snapKey = targetID
	}
	frameLen := width * height * 3
	snap, ok := d.lastFrames[snapKey]
	if !ok || cap(snap.rgb) < frameLen {
		snap = &frameSnapshot{rgb: make([]byte, frameLen)}
		d.lastFrames[snapKey] = snap
	}
	snap.rgb = snap.rgb[:frameLen]
	copy(snap.rgb, rgb[:frameLen])
	snap.width = width
	snap.height = height
	snap.at = now
	if !singleTarget {
		// Also expose latest global frame as fallback
		d.lastFrames["all"] = snap
	}

	d.winFrames++
	d.winPackets += framePackets
	d.winBytes += frameBytes
	d.stats.TotalFrames++
	d.stats.TotalPackets += uint64(framePackets)
	d.stats.ActiveDevices = activeCount
	d.stats.Source = source
	d.stats.CanvasWidth = width
	d.stats.CanvasHeight = height
	d.stats.LastError = lastErr
	d.stats.Active = true

	elapsed := now.Sub(d.winStart).Seconds()
	if elapsed >= 0.5 {
		d.stats.FPS = float64(d.winFrames) / elapsed
		d.stats.PacketsPerSec = float64(d.winPackets) / elapsed
		d.stats.Kbps = (float64(d.winBytes) * 8.0 / 1000.0) / elapsed
		d.winStart = now
		d.winFrames = 0
		d.winPackets = 0
		d.winBytes = 0
	}
}

// SendRawPhysical sends raw physical LED bytes directly to a single controller,
// bypassing rotation, flip, serpentine, and color order (used by Camera Auto-Calibration).
func (d *Dispatcher) SendRawPhysical(rawRGB []byte, dev config.Device) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	if dev.Host == "" || len(rawRGB) == 0 {
		return fmt.Errorf("invalid device or payload")
	}
	d.ddpSeq++
	if d.ddpSeq > 15 || d.ddpSeq == 0 {
		d.ddpSeq = 1
	}
	d.artSeq++
	if d.artSeq == 0 {
		d.artSeq = 1
	}
	d.e131Seq++

	port := dev.Port
	if port <= 0 {
		port = config.DefaultPort(dev.Protocol)
	}
	var addr *net.UDPAddr
	if !(dev.Protocol == config.ProtocolE131 && dev.Multicast) {
		key := fmt.Sprintf("%s:%d", dev.Host, port)
		resolved, ok := d.addrCache[key]
		if !ok {
			var err error
			resolved, err = net.ResolveUDPAddr("udp4", key)
			if err != nil {
				return err
			}
			d.addrCache[key] = resolved
		}
		addr = resolved
	}
	var err error
	switch dev.Protocol {
	case config.ProtocolArtNet:
		_, _, err = SendArtNet(d.conn, addr, rawRGB, dev.StartUniverse, d.artSeq)
	case config.ProtocolE131:
		_, _, err = SendE131(d.conn, addr, port, dev.Multicast, rawRGB, dev.StartUniverse, dev.Priority, d.e131Seq)
	case config.ProtocolTwinkly:
		_, _, err = sendTwinklyRT(d.conn, addr, dev.Host, rawRGB)
	default:
		_, _, err = SendDDP(d.conn, addr, rawRGB, d.ddpSeq)
	}
	return err
}

// Blackout sends an all-black frame to all enabled devices (or a single targetID).
func (d *Dispatcher) Blackout(cfg config.AppConfig) {
	d.BlackoutTarget(cfg, "")
}

// BlackoutTarget sends a smooth brief fade-out to black on a specific device or all devices.
func (d *Dispatcher) BlackoutTarget(cfg config.AppConfig, targetID string) {
	if prev, pw, ph, ok := d.LastFrame(targetID); ok && len(prev) == pw*ph*3 {
		fade := make([]byte, len(prev))
		for _, factor := range []float64{0.55, 0.22} {
			for i, v := range prev {
				fade[i] = byte(float64(v) * factor)
			}
			d.SendFrameTo(fade, pw, ph, "blackout", cfg, targetID)
			time.Sleep(35 * time.Millisecond)
		}
	}
	w, h := cfg.Matrix.Width, cfg.Matrix.Height
	if targetID != "" && targetID != "all" {
		for _, dev := range cfg.Devices {
			if dev.ID == targetID && dev.Width > 0 && dev.Height > 0 {
				w, h = dev.Width, dev.Height
				break
			}
		}
	}
	if w <= 0 || h <= 0 {
		return
	}
	black := make([]byte, w*h*3)
	d.SendFrameTo(black, w, h, "blackout", cfg, targetID)
}

// LastFrame returns a copy of the most recent RGB frame sent to targetID (or global "all").
func (d *Dispatcher) LastFrame(targetID string) ([]byte, int, int, bool) {
	d.mu.Lock()
	defer d.mu.Unlock()
	key := targetID
	if key == "" {
		key = "all"
	}
	snap, ok := d.lastFrames[key]
	if (!ok || time.Since(snap.at) > 5*time.Second) && key != "all" {
		snap, ok = d.lastFrames["all"]
	}
	if !ok || len(snap.rgb) == 0 || time.Since(snap.at) > 5*time.Second {
		return nil, 0, 0, false
	}
	cp := make([]byte, len(snap.rgb))
	copy(cp, snap.rgb)
	return cp, snap.width, snap.height, true
}

// Stats returns a snapshot of current streaming metrics.
func (d *Dispatcher) Stats() Stats {
	d.mu.Lock()
	defer d.mu.Unlock()
	st := d.stats
	if time.Since(d.lastFrameAt) > 1500*time.Millisecond {
		st.Active = false
		st.FPS = 0
		st.PacketsPerSec = 0
		st.Kbps = 0
	}
	return st
}
