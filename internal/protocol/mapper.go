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

// BuildChannelLUTs builds independent R, G, B 256-entry lookup tables combining
// brightness, gamma, per-channel white-balance gains, and warm/cool color temperature.
func BuildChannelLUTs(brightness, gamma, gainR, gainG, gainB float64, colorTemp int) ([256]byte, [256]byte, [256]byte) {
	if gainR <= 0 {
		gainR = 1.0
	}
	if gainG <= 0 {
		gainG = 1.0
	}
	if gainB <= 0 {
		gainB = 1.0
	}
	// Apply subtle warm (-100) to cool (+100) color temperature shift
	if colorTemp < -100 {
		colorTemp = -100
	}
	if colorTemp > 100 {
		colorTemp = 100
	}
	ct := float64(colorTemp) / 100.0
	tR, tG, tB := 1.0, 1.0, 1.0
	if ct < 0 { // warmer: reduce blue & slightly green
		tB = 1.0 + ct*0.42
		tG = 1.0 + ct*0.14
	} else if ct > 0 { // cooler: reduce red & slightly green
		tR = 1.0 - ct*0.32
		tG = 1.0 - ct*0.08
	}

	makeLUT := func(chGain float64) [256]byte {
		var lut [256]byte
		if brightness < 0 {
			brightness = 0
		}
		if brightness > 1 {
			brightness = 1
		}
		g := gamma
		if g <= 0 {
			g = 1.0
		}
		for i := 0; i < 256; i++ {
			norm := float64(i) / 255.0
			if g != 1.0 {
				norm = math.Pow(norm, g)
			}
			v := math.Round(norm * brightness * chGain * 255.0)
			if v < 0 {
				v = 0
			} else if v > 255 {
				v = 255
			}
			lut[i] = byte(v)
		}
		return lut
	}
	return makeLUT(gainR * tR), makeLUT(gainG * tG), makeLUT(gainB * tB)
}

// MapDeviceFrame extracts the sub-region for a device from the virtual RGB canvas,
// applies rotation, flips, serpentine wiring (or camera CustomMap), per-channel RGB
// white balance, color temperature, brightness, gamma, and color ordering.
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
	if dev.Gamma > 0 {
		effGamma = dev.Gamma
	}
	lutR, lutG, lutB := BuildChannelLUTs(effBrightness, effGamma, dev.GainR, dev.GainG, dev.GainB, dev.ColorTemp)

	// If this controller has a Camera Auto-Calibrated CustomMap ([x0,y0,...] in 0..1000), use it directly!
	if len(dev.CustomMap) >= dw*dh*2 {
		zoom := dev.MapZoom
		if zoom <= 0 {
			zoom = 1.0
		}
		rad := float64(dev.MapAngle) * math.Pi / 180.0
		cosA, sinA := math.Cos(rad), math.Sin(rad)
		idx := 0
		for i := 0; i < dw*dh; i++ {
			fx := (float64(dev.CustomMap[i*2]) - 500.0) / zoom
			fy := (float64(dev.CustomMap[i*2+1]) - 500.0) / zoom
			rx := fx*cosA - fy*sinA + 500.0
			ry := fx*sinA + fy*cosA + 500.0
			cx := dev.OffsetX + int((rx*float64(dw))/1001.0)
			cy := dev.OffsetY + int((ry*float64(dh))/1001.0)
			var r, g, b byte
			if cx >= 0 && cy >= 0 && cx < canvasW && cy < canvasH {
				off := (cy*canvasW + cx) * 3
				if off+2 < len(canvas) {
					r, g, b = canvas[off], canvas[off+1], canvas[off+2]
				}
			}
			writeColorOrder(dst, idx, lutR[r], lutG[g], lutB[b], dev.ColorOrder)
			idx += 3
		}
		return dst
	}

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
				writeColorOrder(dst, idx, lutR[r], lutG[g], lutB[b], dev.ColorOrder)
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
				writeColorOrder(dst, idx, lutR[r], lutG[g], lutB[b], dev.ColorOrder)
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
