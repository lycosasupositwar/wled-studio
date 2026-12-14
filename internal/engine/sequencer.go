package engine

import (
	"math"
	"time"

	"wledsync/internal/config"
)

// StartSequence plays a multi-track xLights-like sequence 24/7 on the Go server,
// driving each track's target panel/room independently in sync (including saved 2D & 3D animations)!
func (m *Manager) StartSequence(seq config.Sequence, animStore *config.AnimationStore) {
	if seq.DurationSec <= 0 {
		seq.DurationSec = 30
	}
	eng := m.TargetForStart("all")
	eng.Stop()

	eng.mu.Lock()
	eng.running = true
	eng.effect = "seq:" + seq.Name
	eng.params = map[string]any{"id": seq.ID, "duration": seq.DurationSec, "loop": seq.Loop}
	stopCh := make(chan struct{})
	eng.stopCh = stopCh
	eng.mu.Unlock()

	LogEvent("effect", "🎛️ Séquenceur Pro lancé : "+seq.Name)

	// Pre-decode any saved 2D / 3D animations referenced by clips for zero-allocation 30 FPS playback
	animCache := map[string]struct {
		anim   config.Animation
		frames [][]byte
	}{}
	if animStore != nil {
		for _, tr := range seq.Tracks {
			for _, cl := range tr.Clips {
				if cl.Effect == "animation" && cl.AnimationID != "" {
					if _, exists := animCache[cl.AnimationID]; !exists {
						if a, ok := animStore.Get(cl.AnimationID); ok {
							animCache[cl.AnimationID] = struct {
								anim   config.Animation
								frames [][]byte
							}{anim: a, frames: decodeAnimFrames(a)}
						}
					}
				}
			}
		}
	}

	go func() {
		start := time.Now()
		for {
			select {
			case <-stopCh:
				return
			default:
			}
			elapsed := time.Since(start).Seconds()
			if elapsed >= seq.DurationSec {
				if seq.Loop {
					start = time.Now()
					elapsed = 0
				} else {
					eng.Stop()
					return
				}
			}

			cfg := m.store.Get()
			for _, tr := range seq.Tracks {
				if tr.Muted {
					continue
				}
				w, h := m.dimensionsForTarget(cfg, tr.TargetID)
				if w <= 0 || h <= 0 {
					continue
				}
				// Detect if this track hosts a Singing Character (Tree/Bulb/Snowman/Pumpkin/Coro Prop)
				// so its outline & blinking eyes stay continuously lit with ZERO blackouts between lyrics!
				var baseSinging *config.SequenceClip
				for i := range tr.Clips {
					if tr.Clips[i].Effect == "singing" || tr.Clips[i].Effect == "singing-prop" {
						cCopy := tr.Clips[i]
						baseSinging = &cCopy
						break
					}
				}

				// Check if an active clip on this track drives a physical Coro Singing Prop by exact LED zones!
				var propClip *config.SequenceClip
				var propLocalT float64
				for i := range tr.Clips {
					clip := tr.Clips[i]
					if elapsed >= clip.StartSec && elapsed <= clip.EndSec && clip.Effect == "singing-prop" {
						cCopy := clip
						propClip = &cCopy
						propLocalT = elapsed - clip.StartSec
						break
					}
				}
				if propClip != nil {
					m.renderSingingPropFrame(cfg, tr.TargetID, *propClip, propLocalT, 1.0)
					continue
				}

				// Check if an active clip plays a physical 3D/1D saved animation (e.g. 600-LED Twinkly 3D Tree)
				var physAnimHandled bool
				for i := range tr.Clips {
					clip := tr.Clips[i]
					if elapsed >= clip.StartSec && elapsed <= clip.EndSec && clip.Effect == "animation" && clip.AnimationID != "" {
						entry, ok := animCache[clip.AnimationID]
						if ok && len(entry.frames) > 0 && entry.anim.Height == 1 && entry.anim.Width > 1 {
							lt := elapsed - clip.StartSec
							cd := math.Max(0.05, clip.EndSec-clip.StartSec)
							al := 1.0
							if clip.FadeIn > 0 && lt < clip.FadeIn {
								al = math.Min(al, lt/clip.FadeIn)
							}
							if clip.FadeOut > 0 && (cd-lt) < clip.FadeOut {
								al = math.Min(al, (cd-lt)/clip.FadeOut)
							}
							if al < 0 {
								al = 0
							}
							fps := float64(entry.anim.FPS)
							if fps <= 0 {
								fps = 8
							}
							spd := clip.Speed
							if spd <= 0 {
								spd = 1
							}
							fi := int(lt*fps*spd) % len(entry.frames)
							src := entry.frames[fi]
							scaled := make([]byte, len(src))
							for k, v := range src {
								scaled[k] = byte(float64(v) * al)
							}
							for _, d := range cfg.Devices {
								if !d.Enabled || d.Host == "" {
									continue
								}
								if tr.TargetID != "" && tr.TargetID != "all" && d.ID != tr.TargetID {
									continue
								}
								_ = m.dispatcher.SendRawPhysical(scaled, d)
							}
							physAnimHandled = true
							break
						}
					}
				}
				if physAnimHandled {
					continue
				}

				buf := make([]byte, w*h*3)
				anyActive := false
				for _, clip := range tr.Clips {
					if elapsed >= clip.StartSec && elapsed <= clip.EndSec {
						anyActive = true
						localT := elapsed - clip.StartSec
						clipDur := math.Max(0.05, clip.EndSec-clip.StartSec)
						alpha := 1.0
						// Never fade singing character outlines to black between consecutive lyrics!
						if clip.Effect != "singing" && clip.Effect != "singing-prop" {
							if clip.FadeIn > 0 && localT < clip.FadeIn {
								alpha = math.Min(alpha, localT/clip.FadeIn)
							}
							if clip.FadeOut > 0 && (clipDur-localT) < clip.FadeOut {
								alpha = math.Min(alpha, (clipDur-localT)/clip.FadeOut)
							}
							if alpha < 0 {
								alpha = 0
							}
						}
						if clip.Effect == "animation" && clip.AnimationID != "" {
							if entry, ok := animCache[clip.AnimationID]; ok && len(entry.frames) > 0 {
								fps := float64(entry.anim.FPS)
								if fps <= 0 {
									fps = 8
								}
								spd := clip.Speed
								if spd <= 0 {
									spd = 1
								}
								fi := int(localT*fps*spd) % len(entry.frames)
								frame := scaleRGBNearest(entry.frames[fi], entry.anim.Width, entry.anim.Height, w, h)
								for k := 0; k < len(buf) && k < len(frame); k++ {
									v := float64(buf[k]) + float64(frame[k])*alpha
									if v > 255 {
										v = 255
									}
									buf[k] = byte(v)
								}
							}
							continue
						}
						renderSequenceClip(buf, w, h, clip, localT, alpha)
					}
				}
				// Between lyric clips (intro, pauses, choir turns, outro), keep singing character outline & eyes lit!
				if !anyActive && baseSinging != nil {
					if baseSinging.Effect == "singing-prop" {
						idleProp := *baseSinging
						idleProp.Text = ""
						idleProp.MouthTrack = "0"
						m.renderSingingPropFrame(cfg, tr.TargetID, idleProp, elapsed, 1.0)
						continue
					}
					idleClip := *baseSinging
					idleClip.Text = ""
					idleClip.MouthTrack = "0"
					renderSequenceClip(buf, w, h, idleClip, elapsed, 1.0)
				}
				m.dispatcher.SendFrameTo(buf, w, h, "seq:"+seq.Name, cfg, tr.TargetID)
			}

			select {
			case <-stopCh:
				return
			case <-time.After(33 * time.Millisecond):
			}
		}
	}()
}

func (m *Manager) dimensionsForTarget(cfg config.AppConfig, targetID string) (int, int) {
	if targetID != "" && targetID != "all" {
		for _, d := range cfg.Devices {
			if d.ID == targetID && d.Width > 0 && d.Height > 0 {
				return d.Width, d.Height
			}
		}
	}
	return cfg.Matrix.Width, cfg.Matrix.Height
}

func mouthFromClip(clip config.SequenceClip, localT, clipDur float64) int {
	if clip.MouthTrack != "" {
		idx := int(localT * 16.0)
		if idx < 0 || idx >= len(clip.MouthTrack) {
			return 0
		}
		v := int(clip.MouthTrack[idx] - '0')
		if v < 0 {
			return 0
		}
		if v > 4 {
			return 4
		}
		return v
	}
	spd := clip.Speed
	if spd <= 0 {
		spd = 1.0
	}
	txt := clip.Text
	if txt == "" {
		txt = "LA LA LA !"
	}
	return syllableMouthAt(txt, (localT*spd)/math.Max(0.2, clipDur))
}

func (m *Manager) renderSingingPropFrame(cfg config.AppConfig, targetID string, clip config.SequenceClip, localT, alpha float64) {
	prop := cfg.SingingProp
	or, og, ob := parseHexColor(prop.OutlineColor)
	if prop.OutlineColor == "" {
		or, og, ob = 34, 197, 94
	}
	er, eg, eb := parseHexColor(prop.EyesColor)
	if prop.EyesColor == "" {
		er, eg, eb = 255, 255, 255
	}
	mr, mg, mb := parseHexColor(prop.MouthColor)
	if prop.MouthColor == "" {
		mr, mg, mb = 255, 45, 95
	}
	clipDur := math.Max(0.2, clip.EndSec-clip.StartSec)
	// Use baked 16 fps vocal-wave mouthTrack when available, fallback to syllable lip-sync
	mouth := mouthFromClip(clip, localT, clipDur)
	blink := math.Mod(localT, 3.6) > 3.44

	scale := func(v byte) byte { return byte(float64(v) * alpha) }

	for _, d := range cfg.Devices {
		if !d.Enabled || d.Host == "" {
			continue
		}
		if targetID != "" && targetID != "all" && d.ID != targetID {
			continue
		}
		n := d.Width * d.Height
		if n <= 0 {
			n = 150
		}
		raw := make([]byte, n*3)
		paint := func(indices []int, r, g, b byte) {
			sr, sg, sb := scale(r), scale(g), scale(b)
			for _, idx := range indices {
				o := idx * 3
				raw[o], raw[o+1], raw[o+2] = sr, sg, sb
			}
		}
		paint(parseLEDRanges(prop.Outline, n), or, og, ob)
		if blink && prop.EyesClosed != "" {
			paint(parseLEDRanges(prop.EyesClosed, n), er, eg, eb)
		} else {
			paint(parseLEDRanges(prop.EyesOpen, n), er, eg, eb)
		}
		switch mouth {
		case 0, 1:
			paint(parseLEDRanges(prop.MouthRest, n), mr, mg, mb)
		case 2:
			if prop.MouthO != "" {
				paint(parseLEDRanges(prop.MouthO, n), mr, mg, mb)
			} else {
				paint(parseLEDRanges(prop.MouthRest, n), mr, mg, mb)
			}
		default:
			if prop.MouthOpen != "" {
				paint(parseLEDRanges(prop.MouthOpen, n), mr, mg, mb)
			} else {
				paint(parseLEDRanges(prop.MouthRest, n), mr, mg, mb)
			}
		}
		_ = m.dispatcher.SendRawPhysical(raw, d)
	}
}

// renderSequenceClip renders xLights-inspired procedural effects cleanly into buf with fade alpha.
func renderSequenceClip(buf []byte, w, h int, clip config.SequenceClip, localT, alpha float64) {
	if alpha <= 0.001 || clip.Effect == "blackout" {
		return
	}
	spd := clip.Speed
	if spd <= 0 {
		spd = 1.0
	}
	t := localT * spd
	r1, g1, b1 := parseHexColor(clip.Color1)
	if clip.Color1 == "" {
		r1, g1, b1 = 124, 108, 255
	}
	r2, g2, b2 := parseHexColor(clip.Color2)
	if clip.Color2 == "" {
		r2, g2, b2 = 34, 211, 238
	}

	tmp := make([]byte, w*h*3)
	cx, cy := float64(w-1)/2.0, float64(h-1)/2.0

	switch clip.Effect {
	case "solid":
		for i := 0; i < w*h; i++ {
			tmp[i*3], tmp[i*3+1], tmp[i*3+2] = r1, g1, b1
		}

	case "gradient":
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				p := math.Mod(float64(x)/math.Max(1, float64(w))+t*0.25, 1.0)
				if p < 0 {
					p += 1.0
				}
				mix := 0.5 - 0.5*math.Cos(p*math.Pi*2)
				o := (y*w + x) * 3
				tmp[o] = byte(float64(r1)*(1-mix) + float64(r2)*mix)
				tmp[o+1] = byte(float64(g1)*(1-mix) + float64(g2)*mix)
				tmp[o+2] = byte(float64(b1)*(1-mix) + float64(b2)*mix)
			}
		}

	case "bars":
		if h == 1 {
			// 1D LED strip: chase colored bars horizontally along the strip!
			segW := math.Max(2, float64(w)/8.0)
			for x := 0; x < w; x++ {
				band := int(math.Floor(float64(x)/segW + t*3.0))
				rr, gg, bb := r1, g1, b1
				if band%2 != 0 {
					rr, gg, bb = r2, g2, b2
				}
				tmp[x*3], tmp[x*3+1], tmp[x*3+2] = rr, gg, bb
			}
		} else {
			for y := 0; y < h; y++ {
				band := int(math.Floor(float64(y)/math.Max(1, float64(h)/4.0) + t*2.5))
				rr, gg, bb := r1, g1, b1
				if band%2 != 0 {
					rr, gg, bb = r2, g2, b2
				}
				for x := 0; x < w; x++ {
					o := (y*w + x) * 3
					tmp[o], tmp[o+1], tmp[o+2] = rr, gg, bb
				}
			}
		}

	case "pinwheel":
		if h == 1 {
			// 1D strip: symmetric pulsing wave radiating from the center
			for x := 0; x < w; x++ {
				d := math.Abs(float64(x)-cx) / math.Max(1, float64(w)*0.5)
				mix := (math.Sin(d*8.0-t*4.5) + 1.0) * 0.5
				tmp[x*3] = byte(float64(r1)*(1-mix) + float64(r2)*mix)
				tmp[x*3+1] = byte(float64(g1)*(1-mix) + float64(g2)*mix)
				tmp[x*3+2] = byte(float64(b1)*(1-mix) + float64(b2)*mix)
			}
		} else {
			for y := 0; y < h; y++ {
				for x := 0; x < w; x++ {
					ang := math.Atan2(float64(y)-cy, float64(x)-cx) + t*2.8
					arm := math.Sin(ang * 4.0)
					mix := (arm + 1.0) * 0.5
					o := (y*w + x) * 3
					tmp[o] = byte(float64(r1)*(1-mix) + float64(r2)*mix)
					tmp[o+1] = byte(float64(g1)*(1-mix) + float64(g2)*mix)
					tmp[o+2] = byte(float64(b1)*(1-mix) + float64(b2)*mix)
				}
			}
		}

	case "spiral":
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				dx, dy := float64(x)-cx, float64(y)-cy
				dist := math.Hypot(dx, dy)
				ang := math.Atan2(dy, dx)
				v := math.Sin(dist*0.7 - ang*2.0 - t*4.0)
				mix := (v + 1.0) * 0.5
				o := (y*w + x) * 3
				tmp[o] = byte(float64(r1)*(1-mix) + float64(r2)*mix)
				tmp[o+1] = byte(float64(g1)*(1-mix) + float64(g2)*mix)
				tmp[o+2] = byte(float64(b1)*(1-mix) + float64(b2)*mix)
			}
		}

	case "butterfly":
		for y := 0; y < h; y++ {
			ny := float64(y) / math.Max(1, float64(h))
			for x := 0; x < w; x++ {
				nx := float64(x) / math.Max(1, float64(w))
				n := math.Sin((nx*nx-ny*ny)*6.0+t*2.2) + math.Cos((nx*ny)*8.0-t*1.8)
				hue := math.Mod(math.Abs(n*0.25+t*0.12), 1.0)
				rr, gg, bb := hsvToRGB(hue, 0.95, 1.0)
				o := (y*w + x) * 3
				tmp[o], tmp[o+1], tmp[o+2] = rr, gg, bb
			}
		}

	case "meteors":
		if h == 1 {
			// 1D LED strip: glowing comets shooting along the strip!
			tail := math.Max(4, float64(w)*0.16)
			head := math.Mod(t*math.Max(10, float64(w)*0.45), float64(w)+tail)
			for x := 0; x < w; x++ {
				dist := head - float64(x)
				if dist >= 0 && dist < tail {
					inten := 1.0 - dist/tail
					tmp[x*3] = byte(float64(r1) * inten)
					tmp[x*3+1] = byte(float64(g1) * inten)
					tmp[x*3+2] = byte(float64(b1) * inten)
				}
			}
		} else {
			for x := 0; x < w; x++ {
				phase := math.Mod(t*6.0+float64((x*37)%19)*0.7, float64(h+6))
				for y := 0; y < h; y++ {
					dist := phase - float64(y)
					if dist >= 0 && dist < 4.5 {
						inten := 1.0 - dist/4.5
						o := (y*w + x) * 3
						tmp[o] = byte(float64(r1) * inten)
						tmp[o+1] = byte(float64(g1) * inten)
						tmp[o+2] = byte(float64(b1) * inten)
					}
				}
			}
		}

	case "fire":
		if h == 1 {
			// 1D LED strip: warm flickering embers & flames along the full strip
			for x := 0; x < w; x++ {
				heat := 0.45 + 0.35*math.Sin(float64(x)*0.45+t*6.5) + 0.25*math.Cos(float64(x)*1.1-t*9.2)
				if heat < 0 {
					heat = 0
				}
				if heat > 1 {
					heat = 1
				}
				tmp[x*3] = byte(math.Min(255, heat*320))
				tmp[x*3+1] = byte(math.Max(0, (heat-0.32)*270))
				tmp[x*3+2] = byte(math.Max(0, (heat-0.78)*240))
			}
		} else {
			for y := 0; y < h; y++ {
				ny := 1.0 - float64(y)/math.Max(1, float64(h-1))
				for x := 0; x < w; x++ {
					flick := 0.5 + 0.5*math.Sin(float64(x)*1.3+t*7.0)*math.Cos(float64(y)*0.9-t*9.0)
					heat := ny*0.85 + flick*0.35 - 0.15
					if heat < 0 {
						heat = 0
					}
					if heat > 1 {
						heat = 1
					}
					o := (y*w + x) * 3
					tmp[o] = byte(math.Min(255, heat*320))
					tmp[o+1] = byte(math.Max(0, (heat-0.35)*280))
					tmp[o+2] = byte(math.Max(0, (heat-0.78)*260))
				}
			}
		}

	case "waves":
		if h == 1 {
			// 1D LED strip: smooth traveling sine wave of color 1 / color 2
			for x := 0; x < w; x++ {
				inten := 0.5 + 0.5*math.Sin(float64(x)*0.35-t*5.0)
				tmp[x*3] = byte(float64(r1)*inten + float64(r2)*(1-inten))
				tmp[x*3+1] = byte(float64(g1)*inten + float64(g2)*(1-inten))
				tmp[x*3+2] = byte(float64(b1)*inten + float64(b2)*(1-inten))
			}
		} else {
			for y := 0; y < h; y++ {
				for x := 0; x < w; x++ {
					wPos := cy + math.Sin(float64(x)*0.55+t*4.5)*(float64(h)*0.32)
					d := math.Abs(float64(y) - wPos)
					inten := math.Max(0, 1.0-d/math.Max(1.5, float64(h)*0.22))
					o := (y*w + x) * 3
					tmp[o] = byte(float64(r1)*inten + float64(r2)*(1-inten)*0.25)
					tmp[o+1] = byte(float64(g1)*inten + float64(g2)*(1-inten)*0.25)
					tmp[o+2] = byte(float64(b1)*inten + float64(b2)*(1-inten)*0.25)
				}
			}
		}

	case "strobe":
		on := int(math.Floor(t*10.0))%2 == 0
		if on {
			for i := 0; i < w*h; i++ {
				tmp[i*3], tmp[i*3+1], tmp[i*3+2] = r1, g1, b1
			}
		}

	case "text":
		txt := clip.Text
		if txt == "" {
			txt = "SHOW"
		}
		drawAutoText(tmp, w, h, txt, 0, h, int(t*14), r1, g1, b1)

	case "singing":
		// Singing Face (Tree / Bulb / Snowman / Pumpkin) locked to 16 fps vocal-wave mouthTrack!
		char := clip.Character
		if char == "" {
			char = "tree"
		}
		clipDur := math.Max(0.2, clip.EndSec-clip.StartSec)
		mouth := mouthFromClip(clip, localT, clipDur)
		blink := math.Mod(localT, 3.6) > 3.44
		drawSingingFace(tmp, w, h, char, mouth, blink, r1, g1, b1)

	default: // "rainbow"
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				hue := math.Mod(float64(x+y)/math.Max(1, float64(w+h))+t*0.35, 1.0)
				rr, gg, bb := hsvToRGB(hue, 0.95, 1.0)
				o := (y*w + x) * 3
				tmp[o], tmp[o+1], tmp[o+2] = rr, gg, bb
			}
		}
	}

	for i := range buf {
		v := float64(buf[i]) + float64(tmp[i])*alpha
		if v > 255 {
			v = 255
		}
		buf[i] = byte(v)
	}
}
