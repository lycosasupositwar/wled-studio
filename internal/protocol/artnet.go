package protocol

import (
	"encoding/binary"
	"net"
)

const (
	artNetHeaderSize = 18
	artNetMaxChannels = 510 // 170 RGB pixels per universe
)

var artNetID = [8]byte{'A', 'r', 't', '-', 'N', 'e', 't', 0x00}

// SendArtNet splits an RGB byte buffer across Art-Net ArtDMX universes (510 channels each).
func SendArtNet(conn *net.UDPConn, addr *net.UDPAddr, rgb []byte, startUniverse int, seq uint8) (int, int, error) {
	if len(rgb) == 0 {
		return 0, 0, nil
	}
	var pkt [artNetHeaderSize + 512]byte
	copy(pkt[0:8], artNetID[:])
	// OpCode ArtDMX = 0x5000 (little-endian)
	pkt[8] = 0x00
	pkt[9] = 0x50
	// Protocol version = 14 (big-endian)
	pkt[10] = 0x00
	pkt[11] = 0x0E
	pkt[12] = seq
	pkt[13] = 0x00 // Physical port

	packets := 0
	totalBytes := 0
	universe := startUniverse

	for offset := 0; offset < len(rgb); offset += artNetMaxChannels {
		chunk := len(rgb) - offset
		if chunk > artNetMaxChannels {
			chunk = artNetMaxChannels
		}
		// Art-Net DMX length must be even (2..512)
		dmxLen := chunk
		if dmxLen%2 == 1 {
			dmxLen++
		}
		if dmxLen < 2 {
			dmxLen = 2
		}

		// Universe (15-bit little-endian: SubUni in byte 14, Net in byte 15)
		binary.LittleEndian.PutUint16(pkt[14:16], uint16(universe&0x7FFF))
		// Length (big-endian)
		binary.BigEndian.PutUint16(pkt[16:18], uint16(dmxLen))

		copy(pkt[artNetHeaderSize:artNetHeaderSize+chunk], rgb[offset:offset+chunk])
		if dmxLen > chunk {
			pkt[artNetHeaderSize+chunk] = 0
		}

		n, err := conn.WriteToUDP(pkt[:artNetHeaderSize+dmxLen], addr)
		if err != nil {
			return packets, totalBytes, err
		}
		packets++
		totalBytes += n
		universe++
	}
	return packets, totalBytes, nil
}
