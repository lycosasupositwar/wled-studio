package web

import "embed"

// Assets embeds the complete Web & Mobile PWA frontend inside the Go binary.
//
//go:embed index.html manifest.json sw.js css js icons
var Assets embed.FS
