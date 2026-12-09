package protocol

import (
	"encoding/binary"
	"net"
)

const (
	ddpHeaderSize    = 10
	ddpMaxDataLength = 1440 // 480 RGB pixels per UDP packet (safe within 1500 MTU)
	ddpFlagVer1      = 0x40
	ddpFlagPush      = 0x01
	ddpDataTypeRGB8  = 0x0B // RGB, 8 bits per channel
	ddpDestDefault   = 0x01
)

// SendDDP splits an RGB byte buffer into DDP packets and sends them over UDP.
// Returns packets sent, bytes sent, and any error.
func SendDDP(conn *net.UDPConn, addr *net.UDPAddr, rgb []byte, seq uint8) (int, int, error) {
	if len(rgb) == 0 {
		return 0, 0, nil
	}
	var pkt [ddpHeaderSize + ddpMaxDataLength]byte
	packets := 0
	totalBytes := 0
	totalLen := len(rgb)

	for offset := 0; offset < totalLen; offset += ddpMaxDataLength {
		chunk := totalLen - offset
		if chunk > ddpMaxDataLength {
			chunk = ddpMaxDataLength
		}
		isLast := offset+chunk >= totalLen

		flags := byte(ddpFlagVer1)
		if isLast {
			flags |= ddpFlagPush
		}

		pkt[0] = flags
		pkt[1] = seq & 0x0F
		pkt[2] = ddpDataTypeRGB8
		pkt[3] = ddpDestDefault
		binary.BigEndian.PutUint32(pkt[4:8], uint32(offset))
		binary.BigEndian.PutUint16(pkt[8:10], uint16(chunk))
		copy(pkt[ddpHeaderSize:ddpHeaderSize+chunk], rgb[offset:offset+chunk])

		n, err := conn.WriteToUDP(pkt[:ddpHeaderSize+chunk], addr)
		if err != nil {
			return packets, totalBytes, err
		}
		packets++
		totalBytes += n
	}
	return packets, totalBytes, nil
}
