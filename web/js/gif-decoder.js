// Multi-frame animated GIF / WebP player using WebCodecs ImageDecoder API
// Automatically decodes every frame + exact per-frame timing into canvases.

export class AnimatedImagePlayer {
  constructor() {
    this.frames = []; // [{ canvas, durationMs }]
    this.currentIndex = 0;
    this.lastSwitchAt = 0;
    this.playing = true;
  }

  async loadFile(file) {
    this.clear();
    if (typeof window.ImageDecoder !== 'function') {
      return false; // Caller falls back to <img>
    }
    try {
      const supported = await window.ImageDecoder.isTypeSupported(file.type);
      if (!supported) return false;

      const data = await file.arrayBuffer();
      const decoder = new window.ImageDecoder({ data, type: file.type });
      await decoder.tracks.ready;
      const track = decoder.tracks.selectedTrack;
      const count = Math.min(track ? track.frameCount : 1, 300);
      if (count <= 1) {
        decoder.close();
        return false; // Static image
      }

      for (let i = 0; i < count; i++) {
        const res = await decoder.decode({ frameIndex: i });
        const vf = res.image;
        const c = document.createElement('canvas');
        c.width = vf.displayWidth || vf.codedWidth;
        c.height = vf.displayHeight || vf.codedHeight;
        c.getContext('2d').drawImage(vf, 0, 0);
        const durationMs = Math.max(20, Math.round((vf.duration || 80000) / 1000));
        vf.close();
        this.frames.push({ canvas: c, durationMs });
      }
      decoder.close();
      this.currentIndex = 0;
      this.lastSwitchAt = performance.now();
      this.playing = true;
      return this.frames.length > 1;
    } catch {
      this.clear();
      return false;
    }
  }

  getCurrentCanvas() {
    if (this.frames.length === 0) return null;
    if (this.playing) {
      const now = performance.now();
      const cur = this.frames[this.currentIndex];
      if (now - this.lastSwitchAt >= cur.durationMs) {
        this.lastSwitchAt = now;
        this.currentIndex = (this.currentIndex + 1) % this.frames.length;
      }
    }
    return this.frames[this.currentIndex].canvas;
  }

  clear() {
    this.frames = [];
    this.currentIndex = 0;
  }
}
