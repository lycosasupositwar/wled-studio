package wled

import (
	"bytes"
	"encoding/binary"
	"math"
	"net"
	"sync"
	"time"
)

const (
	// AudioSyncPort is the default WLED AudioReactive UDP Sound Sync port.
	AudioSyncPort = 11988
	// AudioSyncMulticastAddr is the default WLED AudioSync multicast group.
	AudioSyncMulticastAddr = "239.0.0.1:11988"
)

// AudioSyncData holds the latest decoded WLED AudioReactive UDP packet.
type AudioSyncData struct {
	Active      bool      `json:"active"`
	SenderIP    string    `json:"senderIp,omitempty"`
	Version     int       `json:"version"`
	SampleRaw   float32   `json:"sampleRaw"`
	SampleSmth  float32   `json:"sampleSmth"`
	SamplePeak  uint8     `json:"samplePeak"`
	FFT         [16]uint8 `json:"fft"`
	Magnitude   float32   `json:"magnitude"`
	MajorPeakHz float32   `json:"majorPeakHz"`
	UpdatedAt   int64     `json:"updatedAt"`
}

// AudioSyncReceiver listens for WLED AudioReactive UDP Sound Sync packets (V1 & V2).
type AudioSyncReceiver struct {
	mu       sync.RWMutex
	conn     *net.UDPConn
	stopCh   chan struct{}
	latest   AudioSyncData
	lastRecv time.Time
}

// NewAudioSyncReceiver starts listening on UDP 11988 (multicast 239.0.0.1 with unicast/broadcast fallback).
func NewAudioSyncReceiver() *AudioSyncReceiver {
	r := &AudioSyncReceiver{
		stopCh: make(chan struct{}),
	}

	// Prefer multicast listener on 239.0.0.1:11988 (WLED AudioSync default),
	// which also receives broadcast/unicast UDP on port 11988 on Linux.
	gaddr, err := net.ResolveUDPAddr("udp4", AudioSyncMulticastAddr)
	if err == nil {
		if conn, err := net.ListenMulticastUDP("udp4", nil, gaddr); err == nil {
			r.conn = conn
		}
	}
	if r.conn == nil {
		if conn, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4zero, Port: AudioSyncPort}); err == nil {
			r.conn = conn
		}
	}

	if r.conn != nil {
		_ = r.conn.SetReadBuffer(65536)
		go r.readLoop()
	}
	return r
}

// Close stops the UDP listener cleanly.
func (r *AudioSyncReceiver) Close() {
	select {
	case <-r.stopCh:
	default:
		close(r.stopCh)
	}
	if r.conn != nil {
		_ = r.conn.Close()
	}
}

// Latest returns the most recent AudioSync snapshot (Active=false if no packet in last 2s).
func (r *AudioSyncReceiver) Latest() AudioSyncData {
	r.mu.RLock()
	defer r.mu.RUnlock()
	d := r.latest
	d.Active = !r.lastRecv.IsZero() && time.Since(r.lastRecv) < 2*time.Second
	return d
}

func (r *AudioSyncReceiver) readLoop() {
	buf := make([]byte, 256)
	for {
		select {
		case <-r.stopCh:
			return
		default:
		}
		_ = r.conn.SetReadDeadline(time.Now().Add(500 * time.Millisecond))
		n, src, err := r.conn.ReadFromUDP(buf)
		if err != nil {
			if ne, ok := err.(net.Error); ok && ne.Timeout() {
				continue
			}
			select {
			case <-r.stopCh:
				return
			default:
				continue
			}
		}
		if parsed, ok := parseAudioSyncPacket(buf[:n]); ok {
			if src != nil {
				parsed.SenderIP = src.IP.String()
			}
			parsed.UpdatedAt = time.Now().UnixMilli()
			r.mu.Lock()
			r.latest = parsed
			r.lastRecv = time.Now()
			r.mu.Unlock()
		}
	}
}

func parseAudioSyncPacket(b []byte) (AudioSyncData, bool) {
	// WLED AudioSync V2: header "00002\0" (44 bytes packed struct)
	if len(b) >= 42 && bytes.HasPrefix(b, []byte("00002")) {
		var d AudioSyncData
		d.Version = 2
		d.SampleRaw = math.Float32frombits(binary.LittleEndian.Uint32(b[6:10]))
		d.SampleSmth = math.Float32frombits(binary.LittleEndian.Uint32(b[10:14]))
		d.SamplePeak = b[14]
		copy(d.FFT[:], b[16:32])
		d.Magnitude = math.Float32frombits(binary.LittleEndian.Uint32(b[34:38]))
		d.MajorPeakHz = math.Float32frombits(binary.LittleEndian.Uint32(b[38:42]))
		return d, true
	}

	// WLED AudioSync V1 fallback: header "00001\0" (36+ bytes)
	if len(b) >= 36 && bytes.HasPrefix(b, []byte("00001")) {
		var d AudioSyncData
		d.Version = 1
		d.SampleRaw = float32(binary.LittleEndian.Uint16(b[6:8]))
		d.SampleSmth = float32(binary.LittleEndian.Uint16(b[8:10]))
		d.SamplePeak = b[10]
		copy(d.FFT[:], b[12:28])
		return d, true
	}

	return AudioSyncData{}, false
}
