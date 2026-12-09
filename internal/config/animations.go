package config

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
)

// Animation stores a user-created multi-frame Pixel Art animation.
// Each entry in Frames is a Base64-encoded raw RGB byte slice (Width * Height * 3 bytes).
type Animation struct {
	ID     string   `json:"id"`
	Name   string   `json:"name"`
	Width  int      `json:"width"`
	Height int      `json:"height"`
	FPS    int      `json:"fps"`
	Frames []string `json:"frames"`
}

// AnimationStore manages persistent Pixel Art animations in dataDir/animations.json.
type AnimationStore struct {
	mu    sync.RWMutex
	path  string
	items []Animation
}

// NewAnimationStore loads animations from disk or starts with an empty library.
func NewAnimationStore(dataDir string) (*AnimationStore, error) {
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		return nil, err
	}
	s := &AnimationStore{
		path:  filepath.Join(dataDir, "animations.json"),
		items: []Animation{},
	}
	if data, err := os.ReadFile(s.path); err == nil {
		var loaded []Animation
		if err := json.Unmarshal(data, &loaded); err == nil && loaded != nil {
			s.items = loaded
		}
	}
	return s, nil
}

// List returns all saved animations.
func (s *AnimationStore) List() []Animation {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]Animation, len(s.items))
	copy(out, s.items)
	return out
}

// Get finds an animation by ID.
func (s *AnimationStore) Get(id string) (Animation, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, a := range s.items {
		if a.ID == id {
			return a, true
		}
	}
	return Animation{}, false
}

// Upsert saves or updates an animation.
func (s *AnimationStore) Upsert(a Animation) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if a.FPS <= 0 || a.FPS > 60 {
		a.FPS = 10
	}
	found := false
	for i := range s.items {
		if s.items[i].ID == a.ID {
			s.items[i] = a
			found = true
			break
		}
	}
	if !found {
		s.items = append(s.items, a)
	}
	return s.saveLocked()
}

// Delete removes an animation by ID.
func (s *AnimationStore) Delete(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]Animation, 0, len(s.items))
	for _, a := range s.items {
		if a.ID != id {
			out = append(out, a)
		}
	}
	s.items = out
	return s.saveLocked()
}

func (s *AnimationStore) saveLocked() error {
	data, err := json.Marshal(s.items)
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}
