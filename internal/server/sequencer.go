package server

import (
	"bytes"
	"context"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"wledsync/internal/config"
	"wledsync/internal/wled"
)

// SpeakerInfo represents a discovered or manually saved Home Assistant media_player or LAN Wi-Fi DLNA/UPnP speaker.
type SpeakerInfo struct {
	ID       string `json:"id"`                 // "ha:media_player.salon" or "dlna:http://..."
	CustomID string `json:"customId,omitempty"` // non-empty when manually saved in config.json
	Name     string `json:"name"`
	Kind     string `json:"kind"`               // "ha" | "dlna"
	Target   string `json:"target,omitempty"`
	State    string `json:"state"`              // "idle" | "playing" | "available" | "manual"
}

func (s *Server) audioDir() string {
	dir := filepath.Join(s.store.DataDir(), "audio")
	_ = os.MkdirAll(dir, 0o755)
	return dir
}

func sanitizeAudioFilename(name string) string {
	base := filepath.Base(strings.TrimSpace(name))
	var b strings.Builder
	for _, r := range base {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '.' || r == '-' || r == '_' {
			b.WriteRune(r)
		} else {
			b.WriteByte('_')
		}
	}
	res := b.String()
	if res == "" || res == "." || res == ".." {
		res = fmt.Sprintf("track-%d.mp3", time.Now().Unix())
	}
	return res
}

func (s *Server) handleAudioUpload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	// Stream multipart upload directly to disk using a 32 KB buffer (zero RAM spike & zero /tmp usage!)
	mr, err := r.MultipartReader()
	if err != nil {
		writeError(w, http.StatusBadRequest, "requête multipart invalide")
		return
	}
	const maxAudioBytes = 60 << 20 // 60 Mo max
	for {
		part, err := mr.NextPart()
		if err == io.EOF {
			writeError(w, http.StatusBadRequest, "champ 'audio' manquant")
			return
		}
		if err != nil {
			writeError(w, http.StatusBadRequest, "erreur lecture fichier audio : "+err.Error())
			return
		}
		if part.FormName() != "audio" {
			_, _ = io.Copy(io.Discard, io.LimitReader(part, 1<<20))
			_ = part.Close()
			continue
		}

		origName := part.FileName()
		ext := strings.ToLower(filepath.Ext(origName))
		switch ext {
		case ".mp3", ".wav", ".ogg", ".m4a", ".flac", ".aac":
		default:
			_ = part.Close()
			writeError(w, http.StatusBadRequest, "format audio non supporté (MP3, WAV, OGG, M4A, FLAC, AAC)")
			return
		}

		safeName := fmt.Sprintf("%d_%s", time.Now().Unix(), sanitizeAudioFilename(origName))
		dstPath := filepath.Join(s.audioDir(), safeName)
		dst, err := os.Create(dstPath)
		if err != nil {
			_ = part.Close()
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		buf := make([]byte, 32*1024)
		n, copyErr := io.CopyBuffer(dst, io.LimitReader(part, maxAudioBytes+1), buf)
		_ = part.Close()
		closeErr := dst.Close()
		if copyErr != nil || closeErr != nil {
			_ = os.Remove(dstPath)
			writeError(w, http.StatusInternalServerError, "échec écriture fichier audio")
			return
		}
		if n > maxAudioBytes {
			_ = os.Remove(dstPath)
			writeError(w, http.StatusRequestEntityTooLarge, "fichier audio trop lourd (max 60 Mo)")
			return
		}
		analysis := analyzeAudioFile(dstPath)
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":          true,
			"file":        safeName,
			"name":        origName,
			"size":        n,
			"url":         "api/audio/" + url.PathEscape(safeName),
			"durationSec": analysis.DurationSec,
			"peaks":       analysis.Peaks,
			"env16":       analysis.Env16,
		})
		return
	}
}

func (s *Server) handleAudioAnalyze(w http.ResponseWriter, r *http.Request) {
	file := strings.TrimSpace(r.URL.Query().Get("file"))
	if file == "" {
		writeError(w, http.StatusBadRequest, "paramètre 'file' manquant")
		return
	}
	safe := filepath.Base(file)
	fullPath := filepath.Join(s.audioDir(), safe)
	if _, err := os.Stat(fullPath); err != nil {
		writeError(w, http.StatusNotFound, "fichier audio introuvable")
		return
	}
	writeJSON(w, http.StatusOK, analyzeAudioFile(fullPath))
}

func (s *Server) handleAudioServe(w http.ResponseWriter, r *http.Request) {
	name := strings.TrimPrefix(r.URL.Path, "/api/audio/")
	if name == "" {
		// List uploaded audio files
		entries, _ := os.ReadDir(s.audioDir())
		list := make([]map[string]any, 0, len(entries))
		for _, e := range entries {
			if e.IsDir() || strings.HasSuffix(e.Name(), ".meta.json") {
				continue
			}
			info, _ := e.Info()
			sz := int64(0)
			if info != nil {
				sz = info.Size()
			}
			list = append(list, map[string]any{
				"file": e.Name(),
				"size": sz,
				"url":  "api/audio/" + url.PathEscape(e.Name()),
			})
		}
		writeJSON(w, http.StatusOK, list)
		return
	}
	safe := filepath.Base(name)
	fullPath := filepath.Join(s.audioDir(), safe)

	if r.Method == http.MethodDelete {
		_ = os.Remove(fullPath)
		_ = os.Remove(fullPath + ".meta.json")
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}
	// http.ServeFile automatically supports HTTP Range requests required by Sonos / Chromecast / DLNA / HA!
	http.ServeFile(w, r, fullPath)
}

func (s *Server) haEndpoint() (baseURL, token string) {
	// 1. Automatic Home Assistant OS Add-on Supervisor detection
	if supTok := os.Getenv("SUPERVISOR_TOKEN"); supTok != "" {
		return "http://supervisor/core", supTok
	}
	// 2. Manual Home Assistant URL + Long-Lived Access Token from Settings
	ha := s.store.Get().HomeAssistant
	if strings.TrimSpace(ha.URL) != "" && strings.TrimSpace(ha.Token) != "" {
		return strings.TrimRight(strings.TrimSpace(ha.URL), "/"), strings.TrimSpace(ha.Token)
	}
	return "", ""
}

func (s *Server) handleHAConfig(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		ha := s.store.Get().HomeAssistant
		writeJSON(w, http.StatusOK, map[string]any{
			"url":            ha.URL,
			"hasToken":       ha.Token != "",
			"supervisorAuto": os.Getenv("SUPERVISOR_TOKEN") != "",
		})
	case http.MethodPut, http.MethodPost:
		var body config.HomeAssistantConfig
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		// Keep existing token if user left token blank when editing URL
		if strings.TrimSpace(body.Token) == "" {
			body.Token = s.store.Get().HomeAssistant.Token
		}
		if err := s.store.UpdateHomeAssistant(body); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handleSpeakersList(w http.ResponseWriter, r *http.Request) {
	out := make([]SpeakerInfo, 0, 8)
	seen := map[string]bool{}
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	// 0. Include manually saved speakers first
	for _, sp := range s.store.Get().Speakers {
		fullID := sp.Kind + ":" + sp.Target
		if seen[fullID] {
			continue
		}
		seen[fullID] = true
		ico := "📶 "
		if sp.Kind == "ha" {
			ico = "🏠 "
		}
		out = append(out, SpeakerInfo{
			ID:       fullID,
			CustomID: sp.ID,
			Name:     ico + sp.Name,
			Kind:     sp.Kind,
			Target:   sp.Target,
			State:    "manual",
		})
	}

	// 1. Query Home Assistant media_player.* entities (if HA Add-on or configured)
	if haURL, haTok := s.haEndpoint(); haURL != "" {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, haURL+"/api/states", nil)
		if err == nil {
			req.Header.Set("Authorization", "Bearer "+haTok)
			resp, err := (&http.Client{Timeout: 2500 * time.Millisecond}).Do(req)
			if err == nil {
				var states []struct {
					EntityID string         `json:"entity_id"`
					State    string         `json:"state"`
					Attrs    map[string]any `json:"attributes"`
				}
				if json.NewDecoder(resp.Body).Decode(&states) == nil {
					for _, st := range states {
						if !strings.HasPrefix(st.EntityID, "media_player.") || st.State == "unavailable" {
							continue
						}
						fullID := "ha:" + st.EntityID
						if seen[fullID] {
							continue
						}
						seen[fullID] = true
						name := st.EntityID
						if fn, ok := st.Attrs["friendly_name"].(string); ok && fn != "" {
							name = fn
						}
						out = append(out, SpeakerInfo{
							ID:     fullID,
							Name:   "🏠 " + name,
							Kind:   "ha",
							Target: st.EntityID,
							State:  st.State,
						})
					}
				}
				_ = resp.Body.Close()
			}
		}
	}

	// 2. Discover local Wi-Fi DLNA / UPnP MediaRenderers via UDP SSDP (zero external deps!)
	dlna := discoverDLNASpeakers(900 * time.Millisecond)
	for _, d := range dlna {
		if !seen[d.ID] {
			seen[d.ID] = true
			out = append(out, d)
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"speakers":    out,
		"haConnected": os.Getenv("SUPERVISOR_TOKEN") != "" || (s.store.Get().HomeAssistant.URL != "" && s.store.Get().HomeAssistant.Token != ""),
	})
}

func (s *Server) handleCustomSpeakers(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var sp config.SavedSpeaker
	if err := json.NewDecoder(r.Body).Decode(&sp); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	sp.Name = strings.TrimSpace(sp.Name)
	sp.Target = strings.TrimSpace(sp.Target)
	if sp.Kind != "ha" && sp.Kind != "dlna" {
		sp.Kind = "dlna"
	}
	if sp.Name == "" || sp.Target == "" {
		writeError(w, http.StatusBadRequest, "nom et cible requis")
		return
	}
	// Convenience: if user entered a bare IP for Sonos/DLNA, expand to Sonos standard AVTransport URL
	if sp.Kind == "dlna" && !strings.HasPrefix(sp.Target, "http://") && !strings.HasPrefix(sp.Target, "https://") {
		sp.Target = "http://" + sp.Target + ":1400/MediaRenderer/AVTransport/Control"
	}
	if sp.Kind == "ha" && !strings.HasPrefix(sp.Target, "media_player.") {
		sp.Target = "media_player." + sp.Target
	}
	if err := s.store.UpsertSpeaker(sp); err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, sp)
}

func (s *Server) handleCustomSpeakerByID(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimPrefix(r.URL.Path, "/api/speakers/custom/")
	if id == "" {
		writeError(w, http.StatusBadRequest, "missing id")
		return
	}
	if r.Method == http.MethodDelete {
		_ = s.store.DeleteSpeaker(id)
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}
	writeError(w, http.StatusMethodNotAllowed, "method not allowed")
}

func (s *Server) buildLANAudioURL(audioFile string) string {
	ips := wled.LocalIPs()
	host := "127.0.0.1"
	if len(ips) > 0 {
		host = ips[0]
	}
	return fmt.Sprintf("http://%s:%s/api/audio/%s", host, s.port, url.PathEscape(filepath.Base(audioFile)))
}

func (s *Server) playOnSpeaker(ctx context.Context, speakerID, audioFile string) error {
	if speakerID == "" || speakerID == "browser" || audioFile == "" {
		return nil
	}
	mediaURL := s.buildLANAudioURL(audioFile)

	if strings.HasPrefix(speakerID, "ha:") {
		entityID := strings.TrimPrefix(speakerID, "ha:")
		haURL, haTok := s.haEndpoint()
		if haURL == "" {
			return fmt.Errorf("Home Assistant non configuré")
		}
		payload, _ := json.Marshal(map[string]any{
			"entity_id":          entityID,
			"media_content_id":   mediaURL,
			"media_content_type": "music",
		})
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, haURL+"/api/services/media_player/play_media", bytes.NewReader(payload))
		if err != nil {
			return err
		}
		req.Header.Set("Authorization", "Bearer "+haTok)
		req.Header.Set("Content-Type", "application/json")
		resp, err := (&http.Client{Timeout: 4 * time.Second}).Do(req)
		if err != nil {
			return err
		}
		defer resp.Body.Close()
		if resp.StatusCode >= 300 {
			return fmt.Errorf("HA media_player HTTP %d", resp.StatusCode)
		}
		return nil
	}

	if strings.HasPrefix(speakerID, "dlna:") {
		ctrlURL := strings.TrimPrefix(speakerID, "dlna:")
		return dlnaPlay(ctx, ctrlURL, mediaURL)
	}
	return fmt.Errorf("type d'enceinte inconnu")
}

func (s *Server) stopOnSpeaker(ctx context.Context, speakerID string) error {
	if speakerID == "" || speakerID == "browser" {
		return nil
	}
	if strings.HasPrefix(speakerID, "ha:") {
		entityID := strings.TrimPrefix(speakerID, "ha:")
		haURL, haTok := s.haEndpoint()
		if haURL == "" {
			return nil
		}
		payload, _ := json.Marshal(map[string]any{"entity_id": entityID})
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, haURL+"/api/services/media_player/media_stop", bytes.NewReader(payload))
		if err != nil {
			return err
		}
		req.Header.Set("Authorization", "Bearer "+haTok)
		req.Header.Set("Content-Type", "application/json")
		resp, err := (&http.Client{Timeout: 3 * time.Second}).Do(req)
		if err != nil {
			return err
		}
		defer resp.Body.Close()
		return nil
	}
	if strings.HasPrefix(speakerID, "dlna:") {
		return dlnaStop(ctx, strings.TrimPrefix(speakerID, "dlna:"))
	}
	return nil
}

func (s *Server) handleSpeakerPlay(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var body struct {
		SpeakerID string `json:"speakerId"`
		AudioFile string `json:"audioFile"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	if err := s.playOnSpeaker(ctx, body.SpeakerID, body.AudioFile); err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleSpeakerStop(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var body struct {
		SpeakerID string `json:"speakerId"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()
	_ = s.stopOnSpeaker(ctx, body.SpeakerID)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleSequences(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, s.store.Get().Sequences)
	case http.MethodPost:
		var seq config.Sequence
		if err := json.NewDecoder(r.Body).Decode(&seq); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if seq.ID == "" {
			seq.ID = fmt.Sprintf("seq-%d", time.Now().UnixMilli())
		}
		if err := s.store.UpsertSequence(seq); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, seq)
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (s *Server) handleSequenceByID(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimPrefix(r.URL.Path, "/api/sequences/")
	if id == "" {
		writeError(w, http.StatusBadRequest, "missing id")
		return
	}
	if r.Method == http.MethodDelete {
		_ = s.store.DeleteSequence(id)
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}
	writeError(w, http.StatusMethodNotAllowed, "method not allowed")
}

func (s *Server) handleSequencePlay(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var body struct {
		Sequence  config.Sequence `json:"sequence"`
		SpeakerID string          `json:"speakerId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	// Build ordered audio queue (supports both multi-song AudioClips medley and legacy single AudioFile)
	clips := body.Sequence.AudioClips
	if len(clips) == 0 && body.Sequence.AudioFile != "" {
		clips = []config.AudioClip{{
			File:        body.Sequence.AudioFile,
			Name:        body.Sequence.AudioName,
			StartSec:    0,
			DurationSec: body.Sequence.DurationSec,
		}}
	}

	// Optional synchronized playback on Home Assistant / Wi-Fi DLNA speaker with latency offset & medley chaining!
	if body.SpeakerID != "" && body.SpeakerID != "browser" && len(clips) > 0 {
		offset := body.Sequence.AudioOffsetMs
		playQueue := func() {
			for i, c := range clips {
				if i > 0 {
					waitDur := time.Duration(clips[i-1].DurationSec * float64(time.Second))
					if waitDur < time.Second {
						waitDur = time.Second
					}
					time.Sleep(waitDur)
					// Stop chaining if the LED sequence was stopped in the meantime
					if !s.manager.WallStatus().Running {
						return
					}
				}
				ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
				_ = s.playOnSpeaker(ctx, body.SpeakerID, c.File)
				cancel()
			}
		}
		if offset > 0 {
			go playQueue()
			time.AfterFunc(time.Duration(offset)*time.Millisecond, func() {
				s.manager.StartSequence(body.Sequence, s.animStore)
			})
		} else {
			s.manager.StartSequence(body.Sequence, s.animStore)
			go func() {
				if offset < 0 {
					time.Sleep(time.Duration(-offset) * time.Millisecond)
				}
				playQueue()
			}()
		}
	} else {
		s.manager.StartSequence(body.Sequence, s.animStore)
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

/* ---- Minimal Zero-Dependency DLNA / UPnP Wi-Fi Speaker Discovery & Control ---- */

type upnpDesc struct {
	Device struct {
		FriendlyName string `xml:"friendlyName"`
		ServiceList  struct {
			Services []struct {
				ServiceType string `xml:"serviceType"`
				ControlURL  string `xml:"controlURL"`
			} `xml:"service"`
		} `xml:"serviceList"`
	} `xml:"device"`
}

func discoverDLNASpeakers(timeout time.Duration) []SpeakerInfo {
	conn, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4zero, Port: 0})
	if err != nil {
		return nil
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(timeout))

	msearch := "M-SEARCH * HTTP/1.1\r\n" +
		"HOST: 239.255.255.250:1900\r\n" +
		"MAN: \"ssdp:discover\"\r\n" +
		"MX: 1\r\n" +
		"ST: urn:schemas-upnp-org:service:AVTransport:1\r\n\r\n"
	_, _ = conn.WriteToUDP([]byte(msearch), &net.UDPAddr{IP: net.IPv4(239, 255, 255, 250), Port: 1900})

	seenLoc := map[string]bool{}
	buf := make([]byte, 2048)
	for {
		n, _, err := conn.ReadFromUDP(buf)
		if err != nil {
			break
		}
		for _, line := range strings.Split(string(buf[:n]), "\r\n") {
			if strings.HasPrefix(strings.ToUpper(line), "LOCATION:") {
				loc := strings.TrimSpace(line[9:])
				if loc != "" {
					seenLoc[loc] = true
				}
			}
		}
	}

	out := make([]SpeakerInfo, 0, len(seenLoc))
	client := &http.Client{Timeout: 900 * time.Millisecond}
	for loc := range seenLoc {
		resp, err := client.Get(loc)
		if err != nil {
			continue
		}
		var desc upnpDesc
		_ = xml.NewDecoder(resp.Body).Decode(&desc)
		_ = resp.Body.Close()

		base, err := url.Parse(loc)
		if err != nil {
			continue
		}
		for _, svc := range desc.Device.ServiceList.Services {
			if strings.Contains(svc.ServiceType, "AVTransport") && svc.ControlURL != "" {
				rel, err := url.Parse(svc.ControlURL)
				if err != nil {
					continue
				}
				ctrl := base.ResolveReference(rel).String()
				name := desc.Device.FriendlyName
				if name == "" {
					name = base.Hostname()
				}
				out = append(out, SpeakerInfo{
					ID:    "dlna:" + ctrl,
					Name:  "📶 " + name + " (Wi-Fi DLNA)",
					Kind:  "dlna",
					State: "available",
				})
				break
			}
		}
	}
	return out
}

func dlnaSOAP(ctx context.Context, ctrlURL, action, bodyXML string) error {
	env := `<?xml version="1.0" encoding="utf-8"?>` +
		`<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">` +
		`<s:Body>` + bodyXML + `</s:Body></s:Envelope>`
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, ctrlURL, strings.NewReader(env))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", `text/xml; charset="utf-8"`)
	req.Header.Set("SOAPACTION", `"urn:schemas-upnp-org:service:AVTransport:1#`+action+`"`)
	resp, err := (&http.Client{Timeout: 3 * time.Second}).Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("DLNA %s HTTP %d", action, resp.StatusCode)
	}
	return nil
}

func dlnaPlay(ctx context.Context, ctrlURL, mediaURL string) error {
	setBody := `<u:SetAVTransportURI xmlns:u="urn:schemas-upnp-org:service:AVTransport:1">` +
		`<InstanceID>0</InstanceID><CurrentURI>` + mediaURL + `</CurrentURI><CurrentURIMetaData></CurrentURIMetaData>` +
		`</u:SetAVTransportURI>`
	if err := dlnaSOAP(ctx, ctrlURL, "SetAVTransportURI", setBody); err != nil {
		return err
	}
	playBody := `<u:Play xmlns:u="urn:schemas-upnp-org:service:AVTransport:1"><InstanceID>0</InstanceID><Speed>1</Speed></u:Play>`
	return dlnaSOAP(ctx, ctrlURL, "Play", playBody)
}

func dlnaStop(ctx context.Context, ctrlURL string) error {
	stopBody := `<u:Stop xmlns:u="urn:schemas-upnp-org:service:AVTransport:1"><InstanceID>0</InstanceID></u:Stop>`
	return dlnaSOAP(ctx, ctrlURL, "Stop", stopBody)
}

/* ---- Automatic Synced Lyrics (LRC) Lookup via LRCLIB.net (Free, Open, Zero-Key API) ---- */

type syncedLyricLine struct {
	StartSec float64 `json:"startSec"`
	EndSec   float64 `json:"endSec"`
	Text     string  `json:"text"`
}

func parseLRC(lrc string, totalDuration float64) []syncedLyricLine {
	var raw []syncedLyricLine
	for _, line := range strings.Split(lrc, "\n") {
		line = strings.TrimSpace(line)
		if !strings.HasPrefix(line, "[") {
			continue
		}
		closeIdx := strings.IndexByte(line, ']')
		if closeIdx < 4 {
			continue
		}
		ts := line[1:closeIdx]
		txt := strings.TrimSpace(line[closeIdx+1:])
		if txt == "" {
			continue
		}
		colon := strings.IndexByte(ts, ':')
		if colon < 1 {
			continue
		}
		var minF, secF float64
		if _, err := fmt.Sscanf(ts[:colon], "%f", &minF); err != nil {
			continue
		}
		if _, err := fmt.Sscanf(ts[colon+1:], "%f", &secF); err != nil {
			continue
		}
		raw = append(raw, syncedLyricLine{
			StartSec: minF*60.0 + secF,
			Text:     txt,
		})
	}
	for i := range raw {
		if i+1 < len(raw) {
			end := raw[i+1].StartSec - 0.1
			if end < raw[i].StartSec+0.6 {
				end = raw[i].StartSec + 0.6
			}
			raw[i].EndSec = end
		} else {
			end := raw[i].StartSec + 4.0
			if totalDuration > raw[i].StartSec+0.5 && end > totalDuration {
				end = totalDuration
			}
			raw[i].EndSec = end
		}
	}
	return raw
}

func (s *Server) handleLyricsSync(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if q == "" {
		writeError(w, http.StatusBadRequest, "missing query q")
		return
	}
	var wantDur float64
	_, _ = fmt.Sscanf(r.URL.Query().Get("duration"), "%f", &wantDur)

	apiURL := "https://lrclib.net/api/search?q=" + url.QueryEscape(q)
	ctx, cancel := context.WithTimeout(r.Context(), 6*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, apiURL, nil)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	req.Header.Set("User-Agent", "WLED-Studio/1.0 (https://github.com/lycosasupositwar/wled-studio)")
	resp, err := (&http.Client{Timeout: 6 * time.Second}).Do(req)
	if err != nil {
		writeError(w, http.StatusBadGateway, "LRCLIB inaccessible: "+err.Error())
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		writeError(w, http.StatusBadGateway, fmt.Sprintf("LRCLIB HTTP %d", resp.StatusCode))
		return
	}

	var results []struct {
		TrackName    string  `json:"trackName"`
		ArtistName   string  `json:"artistName"`
		Duration     float64 `json:"duration"`
		SyncedLyrics string  `json:"syncedLyrics"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 2<<20)).Decode(&results); err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}

	bestIdx := -1
	bestDiff := 1e9
	for i, res := range results {
		if strings.TrimSpace(res.SyncedLyrics) == "" {
			continue
		}
		diff := 0.0
		if wantDur > 0 && res.Duration > 0 {
			diff = res.Duration - wantDur
			if diff < 0 {
				diff = -diff
			}
		}
		if bestIdx == -1 || diff < bestDiff {
			bestIdx = i
			bestDiff = diff
		}
	}
	if bestIdx == -1 {
		writeError(w, http.StatusNotFound, "Aucune parole synchronisée trouvée pour ce titre")
		return
	}

	chosen := results[bestIdx]
	lines := parseLRC(chosen.SyncedLyrics, wantDur)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":         true,
		"trackName":  chosen.TrackName,
		"artistName": chosen.ArtistName,
		"duration":   chosen.Duration,
		"lines":      lines,
	})
}
