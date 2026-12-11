package engine

import "strings"

// Compact 3x5 / 4x5 uppercase & digits bitmap font (each glyph is 5 rows of 4 bits)
// Super crisp on 8x8, 16x16, 32x16, and 32x32 LED matrices!
var font4x5 = map[rune][5]uint8{
	'0': {0b0110, 0b1001, 0b1001, 0b1001, 0b0110},
	'1': {0b0010, 0b0110, 0b0010, 0b0010, 0b0111},
	'2': {0b1110, 0b0001, 0b0110, 0b1000, 0b1111},
	'3': {0b1110, 0b0001, 0b0110, 0b0001, 0b1110},
	'4': {0b1001, 0b1001, 0b1111, 0b0001, 0b0001},
	'5': {0b1111, 0b1000, 0b1110, 0b0001, 0b1110},
	'6': {0b0111, 0b1000, 0b1110, 0b1001, 0b0110},
	'7': {0b1111, 0b0001, 0b0010, 0b0100, 0b0100},
	'8': {0b0110, 0b1001, 0b0110, 0b1001, 0b0110},
	'9': {0b0110, 0b1001, 0b0111, 0b0001, 0b1110},
	'A': {0b0110, 0b1001, 0b1111, 0b1001, 0b1001},
	'B': {0b1110, 0b1001, 0b1110, 0b1001, 0b1110},
	'C': {0b0111, 0b1000, 0b1000, 0b1000, 0b0111},
	'D': {0b1110, 0b1001, 0b1001, 0b1001, 0b1110},
	'E': {0b1111, 0b1000, 0b1110, 0b1000, 0b1111},
	'F': {0b1111, 0b1000, 0b1110, 0b1000, 0b1000},
	'G': {0b0111, 0b1000, 0b1011, 0b1001, 0b0111},
	'H': {0b1001, 0b1001, 0b1111, 0b1001, 0b1001},
	'I': {0b0111, 0b0010, 0b0010, 0b0010, 0b0111},
	'J': {0b0001, 0b0001, 0b0001, 0b1001, 0b0110},
	'K': {0b1001, 0b1010, 0b1100, 0b1010, 0b1001},
	'L': {0b1000, 0b1000, 0b1000, 0b1000, 0b1111},
	'M': {0b1001, 0b1111, 0b1111, 0b1001, 0b1001},
	'N': {0b1001, 0b1101, 0b1011, 0b1001, 0b1001},
	'O': {0b0110, 0b1001, 0b1001, 0b1001, 0b0110},
	'P': {0b1110, 0b1001, 0b1110, 0b1000, 0b1000},
	'Q': {0b0110, 0b1001, 0b1001, 0b1011, 0b0111},
	'R': {0b1110, 0b1001, 0b1110, 0b1010, 0b1001},
	'S': {0b0111, 0b1000, 0b0110, 0b0001, 0b1110},
	'T': {0b1111, 0b0100, 0b0100, 0b0100, 0b0100},
	'U': {0b1001, 0b1001, 0b1001, 0b1001, 0b0110},
	'V': {0b1001, 0b1001, 0b1001, 0b0110, 0b0110},
	'W': {0b1001, 0b1001, 0b1111, 0b1111, 0b1001},
	'X': {0b1001, 0b0110, 0b0110, 0b0110, 0b1001},
	'Y': {0b1001, 0b1001, 0b0110, 0b0010, 0b0010},
	'Z': {0b1111, 0b0010, 0b0100, 0b1000, 0b1111},
	':': {0b0000, 0b0100, 0b0000, 0b0100, 0b0000},
	'.': {0b0000, 0b0000, 0b0000, 0b0000, 0b0100},
	'!': {0b0100, 0b0100, 0b0100, 0b0000, 0b0100},
	'?': {0b1110, 0b0001, 0b0110, 0b0000, 0b0100},
	'-': {0b0000, 0b0000, 0b1110, 0b0000, 0b0000},
	'+': {0b0000, 0b0100, 0b1110, 0b0100, 0b0000},
	'°': {0b0110, 0b0110, 0b0000, 0b0000, 0b0000},
	'%': {0b1001, 0b0010, 0b0100, 0b1000, 0b1001},
	'/': {0b0001, 0b0010, 0b0100, 0b1000, 0b0000},
	' ': {0b0000, 0b0000, 0b0000, 0b0000, 0b0000},
}

func normalizeText(s string) string {
	s = strings.ToUpper(s)
	repl := strings.NewReplacer(
		"É", "E", "È", "E", "Ê", "E", "Ë", "E",
		"À", "A", "Â", "A", "Ä", "A",
		"Ù", "U", "Û", "U", "Ü", "U",
		"Î", "I", "Ï", "I",
		"Ô", "O", "Ö", "O",
		"Ç", "C", "Œ", "OE",
	)
	return repl.Replace(s)
}

// Compact 3x5 proportional bitmap font for tight matrices (8x8, 16x16)
// Every glyph is 5 rows, width 1..3 px (stored right-aligned in low `width` bits)
type glyph3x5 struct {
	w    int
	rows [5]uint8
}

var font3x5 = map[rune]glyph3x5{
	'0': {3, [5]uint8{0b111, 0b101, 0b101, 0b101, 0b111}},
	'1': {3, [5]uint8{0b010, 0b110, 0b010, 0b010, 0b111}},
	'2': {3, [5]uint8{0b111, 0b001, 0b111, 0b100, 0b111}},
	'3': {3, [5]uint8{0b111, 0b001, 0b111, 0b001, 0b111}},
	'4': {3, [5]uint8{0b101, 0b101, 0b111, 0b001, 0b001}},
	'5': {3, [5]uint8{0b111, 0b100, 0b111, 0b001, 0b111}},
	'6': {3, [5]uint8{0b111, 0b100, 0b111, 0b101, 0b111}},
	'7': {3, [5]uint8{0b111, 0b001, 0b001, 0b010, 0b010}},
	'8': {3, [5]uint8{0b111, 0b101, 0b111, 0b101, 0b111}},
	'9': {3, [5]uint8{0b111, 0b101, 0b111, 0b001, 0b111}},
	'A': {3, [5]uint8{0b010, 0b101, 0b111, 0b101, 0b101}},
	'B': {3, [5]uint8{0b110, 0b101, 0b110, 0b101, 0b110}},
	'C': {3, [5]uint8{0b111, 0b100, 0b100, 0b100, 0b111}},
	'D': {3, [5]uint8{0b110, 0b101, 0b101, 0b101, 0b110}},
	'E': {3, [5]uint8{0b111, 0b100, 0b110, 0b100, 0b111}},
	'F': {3, [5]uint8{0b111, 0b100, 0b110, 0b100, 0b100}},
	'G': {3, [5]uint8{0b111, 0b100, 0b101, 0b101, 0b111}},
	'H': {3, [5]uint8{0b101, 0b101, 0b111, 0b101, 0b101}},
	'I': {3, [5]uint8{0b111, 0b010, 0b010, 0b010, 0b111}},
	'J': {3, [5]uint8{0b001, 0b001, 0b001, 0b101, 0b111}},
	'K': {3, [5]uint8{0b101, 0b101, 0b110, 0b101, 0b101}},
	'L': {3, [5]uint8{0b100, 0b100, 0b100, 0b100, 0b111}},
	'M': {3, [5]uint8{0b101, 0b111, 0b111, 0b101, 0b101}},
	'N': {3, [5]uint8{0b111, 0b101, 0b101, 0b101, 0b101}},
	'O': {3, [5]uint8{0b111, 0b101, 0b101, 0b101, 0b111}},
	'P': {3, [5]uint8{0b111, 0b101, 0b111, 0b100, 0b100}},
	'Q': {3, [5]uint8{0b111, 0b101, 0b101, 0b111, 0b001}},
	'R': {3, [5]uint8{0b110, 0b101, 0b110, 0b101, 0b101}},
	'S': {3, [5]uint8{0b111, 0b100, 0b111, 0b001, 0b111}},
	'T': {3, [5]uint8{0b111, 0b010, 0b010, 0b010, 0b010}},
	'U': {3, [5]uint8{0b101, 0b101, 0b101, 0b101, 0b111}},
	'V': {3, [5]uint8{0b101, 0b101, 0b101, 0b101, 0b010}},
	'W': {3, [5]uint8{0b101, 0b101, 0b111, 0b111, 0b101}},
	'X': {3, [5]uint8{0b101, 0b101, 0b010, 0b101, 0b101}},
	'Y': {3, [5]uint8{0b101, 0b101, 0b010, 0b010, 0b010}},
	'Z': {3, [5]uint8{0b111, 0b001, 0b010, 0b100, 0b111}},
	':': {1, [5]uint8{0, 1, 0, 1, 0}},
	'.': {1, [5]uint8{0, 0, 0, 0, 1}},
	'!': {1, [5]uint8{1, 1, 1, 0, 1}},
	'?': {3, [5]uint8{0b110, 0b001, 0b010, 0b000, 0b010}},
	'-': {2, [5]uint8{0, 0, 0b11, 0, 0}},
	'+': {3, [5]uint8{0, 0b010, 0b111, 0b010, 0}},
	'°': {2, [5]uint8{0b11, 0b11, 0, 0, 0}},
	'%': {3, [5]uint8{0b101, 0b001, 0b010, 0b100, 0b101}},
	'/': {3, [5]uint8{0b001, 0b001, 0b010, 0b100, 0b100}},
	' ': {2, [5]uint8{0, 0, 0, 0, 0}},
}

// measureText returns width in pixels for the 4x5 bitmap font.
func measureText(s string) int {
	rs := []rune(normalizeText(s))
	if len(rs) == 0 {
		return 0
	}
	return len(rs)*5 - 1
}

// measureScaledText returns width in pixels for the 4x5 bitmap font at integer `scale`.
func measureScaledText(s string, scale int) int {
	if scale < 1 {
		scale = 1
	}
	return measureText(s) * scale
}

// measureCompactText returns width in pixels for the proportional 3x5 font at integer `scale`.
func measureCompactText(s string, scale int) int {
	if scale < 1 {
		scale = 1
	}
	rs := []rune(normalizeText(s))
	if len(rs) == 0 {
		return 0
	}
	total := 0
	for i, ch := range rs {
		g, ok := font3x5[ch]
		if !ok {
			g = font3x5[' ']
		}
		total += g.w
		if i < len(rs)-1 {
			total++
		}
	}
	return total * scale
}

// drawBitmapText renders crisp 4x5 bitmap text into an RGB buffer at (ox, oy).
func drawBitmapText(buf []byte, w, h int, text string, ox, oy int, r, g, b byte) {
	drawScaledText(buf, w, h, text, ox, oy, 1, r, g, b)
}

// drawScaledText renders 4x5 bitmap text scaled by integer `scale` (>= 1).
func drawScaledText(buf []byte, w, h int, text string, ox, oy, scale int, r, g, b byte) {
	if scale < 1 {
		scale = 1
	}
	rs := []rune(normalizeText(text))
	cx := ox
	for _, ch := range rs {
		glyph, ok := font4x5[ch]
		if !ok {
			glyph = font4x5[' ']
		}
		for row := 0; row < 5; row++ {
			bits := glyph[row]
			for col := 0; col < 4; col++ {
				if (bits & (1 << (3 - col))) != 0 {
					fillRectSafe(buf, w, h, cx+col*scale, oy+row*scale, scale, scale, r, g, b)
				}
			}
		}
		cx += 5 * scale
	}
}

// drawCompactText renders proportional 3x5 bitmap text scaled by integer `scale` (>= 1).
func drawCompactText(buf []byte, w, h int, text string, ox, oy, scale int, r, g, b byte) {
	if scale < 1 {
		scale = 1
	}
	rs := []rune(normalizeText(text))
	cx := ox
	for _, ch := range rs {
		gl, ok := font3x5[ch]
		if !ok {
			gl = font3x5[' ']
		}
		for row := 0; row < 5; row++ {
			bits := gl.rows[row]
			for col := 0; col < gl.w; col++ {
				if (bits & (1 << (gl.w - 1 - col))) != 0 {
					fillRectSafe(buf, w, h, cx+col*scale, oy+row*scale, scale, scale, r, g, b)
				}
			}
		}
		cx += (gl.w + 1) * scale
	}
}

// drawAutoText automatically adapts text to any matrix size (8x8, 16x16, 32x8, 32x32, 64x64...):
// 1) Picks the largest integer scale that fits inside (w x maxH) with 4x5 font.
// 2) Falls back to proportional 3x5 compact font if 4x5 is slightly too wide (e.g. "PILE" or "12:34" on 16x16!).
// 3) Automatically scrolls horizontally using `scrollTick` if still wider than `w` (e.g. on 8x8), never clipping!
func drawAutoText(buf []byte, w, h int, text string, y, maxH, scrollTick int, r, g, b byte) {
	if text == "" || w <= 0 || h <= 0 {
		return
	}
	if maxH <= 0 {
		maxH = h - y
	}
	if maxH < 5 {
		maxH = 5
	}
	maxScale := maxH / 5
	if maxScale < 1 {
		maxScale = 1
	}
	if maxScale > 6 {
		maxScale = 6
	}

	// Try largest fitting 4x5 scale first
	for sc := maxScale; sc >= 1; sc-- {
		tw := measureScaledText(text, sc)
		if tw <= w {
			oy := y + (maxH-5*sc)/2
			drawScaledText(buf, w, h, text, (w-tw)/2, oy, sc, r, g, b)
			return
		}
	}

	// Next try largest fitting compact 3x5 scale (e.g. fits "PILE", "FACE", "12:34" on 16x16!)
	for sc := maxScale; sc >= 1; sc-- {
		tw := measureCompactText(text, sc)
		if tw <= w {
			oy := y + (maxH-5*sc)/2
			drawCompactText(buf, w, h, text, (w-tw)/2, oy, sc, r, g, b)
			return
		}
	}

	// Still wider than w (e.g. 8x8 matrix): smooth horizontal marquee with compact 3x5 font
	sc := maxInt(1, maxH/9)
	tw := measureCompactText(text, sc)
	oy := y + (maxH-5*sc)/2
	span := tw + w + 2*sc
	if span < 1 {
		span = 1
	}
	ox := w - (scrollTick % span)
	drawCompactText(buf, w, h, text, ox, oy, sc, r, g, b)
}

// drawWeatherIcon draws a tiny 7x6 animated weather icon (sun, cloud, rain, snow, storm).
func drawWeatherIcon(buf []byte, w, h int, wmoCode int, ox, oy int, frame int) {
	put := func(x, y int, r, g, b byte) {
		px, py := ox+x, oy+y
		if px >= 0 && py >= 0 && px < w && py < h {
			off := (py*w + px) * 3
			buf[off], buf[off+1], buf[off+2] = r, g, b
		}
	}
	switch {
	case wmoCode == 0 || wmoCode == 1: // Clear / Sunny
		for dy := 1; dy <= 3; dy++ {
			for dx := 2; dx <= 4; dx++ {
				put(dx, dy, 255, 210, 30)
			}
		}
		if frame%2 == 0 {
			put(3, 0, 255, 175, 20)
			put(3, 4, 255, 175, 20)
			put(1, 2, 255, 175, 20)
			put(5, 2, 255, 175, 20)
		} else {
			put(1, 0, 255, 175, 20)
			put(5, 0, 255, 175, 20)
			put(1, 4, 255, 175, 20)
			put(5, 4, 255, 175, 20)
		}
	case wmoCode >= 71 && wmoCode <= 77: // Snow
		for dx := 1; dx <= 5; dx++ {
			put(dx, 1, 180, 195, 220)
			put(dx, 2, 160, 175, 205)
		}
		put(2, 3+(frame%2), 230, 245, 255)
		put(4, 4-(frame%2), 230, 245, 255)
	case wmoCode >= 95: // Storm
		for dx := 1; dx <= 5; dx++ {
			put(dx, 1, 100, 110, 140)
			put(dx, 2, 85, 95, 125)
		}
		if frame%3 == 0 {
			put(3, 3, 255, 240, 80)
			put(2, 4, 255, 240, 80)
			put(3, 5, 255, 240, 80)
		}
	case wmoCode >= 51: // Rain / Drizzle
		for dx := 1; dx <= 5; dx++ {
			put(dx, 1, 140, 155, 185)
			put(dx, 2, 120, 135, 165)
		}
		put(2, 3+(frame%2), 56, 189, 248)
		put(4, 4-(frame%2), 56, 189, 248)
	default: // Cloudy / Partly cloudy
		put(1, 0, 255, 205, 40)
		put(2, 0, 255, 205, 40)
		for dx := 2; dx <= 5; dx++ {
			put(dx, 1, 200, 210, 225)
		}
		for dx := 1; dx <= 6; dx++ {
			put(dx, 2, 180, 195, 215)
			put(dx, 3, 150, 165, 190)
		}
	}
}
