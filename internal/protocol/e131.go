package protocol

import (
	"encoding/binary"
	"fmt"
	"net"
)

const (
	e131HeaderSize  = 126
	e131MaxChannels = 510 // 170 RGB pixels per universe
)

var (
	e131PacketID = [12]byte{'A', 'S', 'C', '-', 'E', '1', '.', '1', '7', 0, 0, 0}
	e131CID      = [16]byte{0x57, 0x4C, 0x45, 0x44, 0x53, 0x74, 0x75, 0x64, 0x69, 0x6F, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05}
)

// SendE131 splits an RGB byte buffer across ANSI E1.31 (sACN) universes.
// When multicast is true, packets are sent to 239.255.(u>>8).(u&0xFF):port.
func SendE131(
	conn *net.UDPConn,
	unicastAddr *net.UDPAddr,
	port int,
	multicast bool,
	rgb []byte,
	startUniverse int,
	priority int,
	seq uint8,
) (int, int, error) {
	if len(rgb) == 0 {
		return 0, 0, nil
	}
	if startUniverse < 1 {
		startUniverse = 1
	}
	if priority <= 0 || priority > 200 {
		priority = 100
	}

	var pkt [e131HeaderSize + 512]byte

	// --- Root Layer (bytes 0..37) ---
	binary.BigEndian.PutUint16(pkt[0:2], 0x0010) // Preamble size
	binary.BigEndian.PutUint16(pkt[2:4], 0x0000) // Post-amble size
	copy(pkt[4:16], e131PacketID[:])
	// Vector: VECTOR_ROOT_E131_DATA = 0x00000004
	binary.BigEndian.PutUint32(pkt[18:22], 0x00000004)
	copy(pkt[22:38], e131CID[:])

	// --- Framing Layer (bytes 38..114) ---
	// Vector: VECTOR_E131_DATA_PACKET = 0x00000002
	binary.BigEndian.PutUint32(pkt[40:44], 0x00000002)
	copy(pkt[44:108], "WLEDStudio")
	pkt[108] = byte(priority)
	// Sync address = 0 (bytes 109..110)
	pkt[111] = seq
	pkt[112] = 0x00 // Options

	// --- DMP Layer (bytes 115..125) ---
	pkt[117] = 0x02 // VECTOR_DMP_SET_PROPERTY
	pkt[118] = 0xA1 // Address Type & Data Type
	// First Property Address = 0x0000 (bytes 119..120)
	binary.BigEndian.PutUint16(pkt[121:123], 0x0001) // Address Increment
	pkt[125] = 0x00                                  // DMX Start Code

	packets := 0
	totalBytes := 0
	universe := startUniverse

	for offset := 0; offset < len(rgb); offset += e131MaxChannels {
		chunk := len(rgb) - offset
		if chunk > e131MaxChannels {
			chunk = e131MaxChannels
		}

		totalLen := e131HeaderSize + chunk
		// Update flags+length fields
		binary.BigEndian.PutUint16(pkt[16:18], uint16(0x7000|(totalLen-16)))
		binary.BigEndian.PutUint16(pkt[38:40], uint16(0x7000|(totalLen-38)))
		binary.BigEndian.PutUint16(pkt[113:115], uint16(universe))
		binary.BigEndian.PutUint16(pkt[115:117], uint16(0x7000|(totalLen-115)))
		binary.BigEndian.PutUint16(pkt[123:125], uint16(1+chunk))

		copy(pkt[e131HeaderSize:e131HeaderSize+chunk], rgb[offset:offset+chunk])

		dst := unicastAddr
		if multicast {
			mIP := fmt.Sprintf("239.255.%d.%d", (universe>>8)&0xFF, universe&0xFF)
			dst = &net.UDPAddr{IP: net.ParseIP(mIP), Port: port}
		}
		if dst == nil {
			universe++
			continue
		}

		n, err := conn.WriteToUDP(pkt[:totalLen], dst)
		if err != nil {
			return packets, totalBytes, err
		}
		packets++
		totalBytes += n
		universe++
	}
	return packets, totalBytes, nil
}
