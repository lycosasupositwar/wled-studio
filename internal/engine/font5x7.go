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

// measureText returns width in pixels for the 4x5 bitmap font.
func measureText(s string) int {
	rs := []rune(normalizeText(s))
	if len(rs) == 0 {
		return 0
	}
	return len(rs)*5 - 1
}

// drawBitmapText renders crisp bitmap text into an RGB buffer at (ox, oy).
func drawBitmapText(buf []byte, w, h int, text string, ox, oy int, r, g, b byte) {
	rs := []rune(normalizeText(text))
	cx := ox
	for _, ch := range rs {
		glyph, ok := font4x5[ch]
		if !ok {
			glyph = font4x5[' ']
		}
		for row := 0; row < 5; row++ {
			bits := glyph[row]
			py := oy + row
			if py < 0 || py >= h {
				continue
			}
			for col := 0; col < 4; col++ {
				if (bits & (1 << (3 - col))) != 0 {
					px := cx + col
					if px >= 0 && px < w {
						off := (py*w + px) * 3
						buf[off], buf[off+1], buf[off+2] = r, g, b
					}
				}
			}
		}
		cx += 5
	}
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
