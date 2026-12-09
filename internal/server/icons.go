package server

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"math"
	"net/http"
	"sync"
)

var (
	iconCacheMu sync.Mutex
	iconCache   = map[int][]byte{}
)

func renderLEDIconPNG(size int) []byte {
	iconCacheMu.Lock()
	if cached, ok := iconCache[size]; ok {
		iconCacheMu.Unlock()
		return cached
	}
	iconCacheMu.Unlock()

	img := image.NewRGBA(image.Rect(0, 0, size, size))
	// Background #0b0f19
	bg := color.RGBA{11, 15, 25, 255}
	for y := 0; y < size; y++ {
		for x := 0; x < size; x++ {
			img.SetRGBA(x, y, bg)
		}
	}

	palette := [16]color.RGBA{
		{139, 92, 246, 255}, {168, 85, 247, 255}, {236, 72, 153, 255}, {244, 63, 94, 255},
		{99, 102, 241, 255}, {56, 189, 248, 255}, {244, 114, 182, 255}, {251, 146, 60, 255},
		{59, 130, 246, 255}, {34, 211, 238, 255}, {52, 211, 153, 255}, {250, 204, 21, 255},
		{6, 182, 212, 255}, {16, 185, 129, 255}, {132, 204, 22, 255}, {234, 179, 8, 255},
	}

	pad := float64(size) * 0.20
	step := (float64(size) - 2*pad) / 3.0
	rad := float64(size) * 0.075
	glowRad := rad * 1.8

	for gy := 0; gy < 4; gy++ {
		for gx := 0; gx < 4; gx++ {
			c := palette[gy*4+gx]
			cx := pad + float64(gx)*step
			cy := pad + float64(gy)*step

			minX := int(math.Max(0, math.Floor(cx-glowRad)))
			maxX := int(math.Min(float64(size-1), math.Ceil(cx+glowRad)))
			minY := int(math.Max(0, math.Floor(cy-glowRad)))
			maxY := int(math.Min(float64(size-1), math.Ceil(cy+glowRad)))

			for y := minY; y <= maxY; y++ {
				for x := minX; x <= maxX; x++ {
					d := math.Hypot(float64(x)-cx, float64(y)-cy)
					if d > glowRad {
						continue
					}
					var alpha float64
					if d <= rad {
						alpha = 1.0
					} else {
						t := 1.0 - (d-rad)/(glowRad-rad)
						alpha = t * t * 0.45
					}
					dst := img.RGBAAt(x, y)
					r := uint8(math.Min(255, float64(dst.R)*(1-alpha)+float64(c.R)*alpha))
					g := uint8(math.Min(255, float64(dst.G)*(1-alpha)+float64(c.G)*alpha))
					b := uint8(math.Min(255, float64(dst.B)*(1-alpha)+float64(c.B)*alpha))
					img.SetRGBA(x, y, color.RGBA{r, g, b, 255})
				}
			}
		}
	}

	var buf bytes.Buffer
	_ = png.Encode(&buf, img)
	out := buf.Bytes()

	iconCacheMu.Lock()
	iconCache[size] = out
	iconCacheMu.Unlock()
	return out
}

func (s *Server) handleIconPNG(size int) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		data := renderLEDIconPNG(size)
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", "public, max-age=86400")
		_, _ = w.Write(data)
	}
}
