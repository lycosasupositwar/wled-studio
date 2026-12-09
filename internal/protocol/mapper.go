package protocol

import (
	"math"

	"wledsync/internal/config"
)

// BuildGammaLUT generates a 256-entry brightness+gamma lookup table.
func BuildGammaLUT(brightness, gamma float64) [256]byte {
	var lut [256]byte
	if brightness < 0 {
		brightness = 0
	}
	if brightness > 1 {
		brightness = 1
	}
	if gamma <= 0 {
		gamma = 1.0
	}
	for i := 0; i < 256; i++ {
		norm := float64(i) / 255.0
		if gamma != 1.0 {
			norm = math.Pow(norm, gamma)
		}
		v := math.Round(norm * brightness * 255.0)
		if v < 0 {
			v = 0
		} else if v > 255 {
			v = 255
		}
		lut[i] = byte(v)
	}
	return lut
}

// MapDeviceFrame extracts the sub-region for a device from the virtual RGB canvas,
// applies rotation, flips, serpentine wiring, color ordering, brightness, and gamma,
// and writes the resulting RGB byte stream into dst (resizing if necessary).
func MapDeviceFrame(
	canvas []byte,
	canvasW, canvasH int,
	dev config.Device,
	masterBrightness, masterGamma float64,
	dst []byte,
) []byte {
	dw, dh := dev.Width, dev.Height
	if dw <= 0 || dh <= 0 {
		return dst[:0]
	}
	needed := dw * dh * 3
	if cap(dst) < needed {
		dst = make([]byte, needed)
	} else {
		dst = dst[:needed]
	}

	effBrightness := masterBrightness * dev.Brightness
	effGamma := masterGamma
	if dev.Gamma > 0 && dev.Gamma != 1.0 {
		effGamma = dev.Gamma
	}
	lut := BuildGammaLUT(effBrightness, effGamma)

	vertical := dev.SerpentineDir == "vertical"
	idx := 0

	if !vertical {
		// Horizontal scan (row by row)
		for y := 0; y < dh; y++ {
			for x := 0; x < dw; x++ {
				lx := x
				if dev.Serpentine && (y%2 == 1) {
					lx = dw - 1 - x
				}
				r, g, b := sampleDevicePixel(canvas, canvasW, canvasH, dev, lx, y)
				writeColorOrder(dst, idx, lut[r], lut[g], lut[b], dev.ColorOrder)
				idx += 3
			}
		}
	} else {
		// Vertical scan (column by column)
		for x := 0; x < dw; x++ {
			for y := 0; y < dh; y++ {
				ly := y
				if dev.Serpentine && (x%2 == 1) {
					ly = dh - 1 - y
				}
				r, g, b := sampleDevicePixel(canvas, canvasW, canvasH, dev, x, ly)
				writeColorOrder(dst, idx, lut[r], lut[g], lut[b], dev.ColorOrder)
				idx += 3
			}
		}
	}
	return dst
}

func sampleDevicePixel(canvas []byte, canvasW, canvasH int, dev config.Device, x, y int) (byte, byte, byte) {
	dw, dh := dev.Width, dev.Height

	// Apply flip before rotation
	if dev.FlipX {
		x = dw - 1 - x
	}
	if dev.FlipY {
		y = dh - 1 - y
	}

	// Apply rotation in device-local coordinates
	var sx, sy int
	switch dev.Rotation {
	case 90:
		sx = y
		sy = dw - 1 - x
	case 180:
		sx = dw - 1 - x
		sy = dh - 1 - y
	case 270:
		sx = dh - 1 - y
		sy = x
	default:
		sx = x
		sy = y
	}

	cx := dev.OffsetX + sx
	cy := dev.OffsetY + sy
	if cx < 0 || cy < 0 || cx >= canvasW || cy >= canvasH {
		return 0, 0, 0
	}
	off := (cy*canvasW + cx) * 3
	if off+2 >= len(canvas) {
		return 0, 0, 0
	}
	return canvas[off], canvas[off+1], canvas[off+2]
}

func writeColorOrder(dst []byte, idx int, r, g, b byte, order config.ColorOrder) {
	switch order {
	case config.OrderGRB:
		dst[idx], dst[idx+1], dst[idx+2] = g, r, b
	case config.OrderBRG:
		dst[idx], dst[idx+1], dst[idx+2] = b, r, g
	case config.OrderRBG:
		dst[idx], dst[idx+1], dst[idx+2] = r, b, g
	case config.OrderBGR:
		dst[idx], dst[idx+1], dst[idx+2] = b, g, r
	case config.OrderGBR:
		dst[idx], dst[idx+1], dst[idx+2] = g, b, r
	default:
		dst[idx], dst[idx+1], dst[idx+2] = r, g, b
	}
}
