import { SafeStorage } from './storage';

type AudioContextConstructor = typeof AudioContext;

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: AudioContextConstructor;
}

export class SynthAudio {
  private ctx: AudioContext | null = null;
  public muted: boolean;

  constructor() {
    this.muted = SafeStorage.get('nda_muted', '0') === '1';
  }

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // Ignore audio initialization failures
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    SafeStorage.set('nda_muted', this.muted ? '1' : '0');
    if (!this.muted) {
      this.unlock();
      this.tone(480, 720, 0.09, 'sine', 0.08);
    }
    return this.muted;
  }

  public tone(
    fStart: number,
    fEnd: number,
    dur: number,
    type: OscillatorType = 'sine',
    vol = 0.1,
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(fStart, now);
      if (fEnd !== fStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), now + dur);
      }
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch {
      // Ignore synthesis failures
    }
  }

  public orb(combo: number): void {
    const base = 520 + Math.min(combo, 8) * 65;
    this.tone(base, base * 1.4, 0.1, 'triangle', 0.1);
  }

  public nearMiss(combo: number): void {
    const base = 340 + Math.min(combo, 6) * 90;
    this.tone(base, base * 1.9, 0.16, 'sine', 0.12);
    window.setTimeout(() => this.tone(base * 1.5, base * 2.1, 0.12, 'triangle', 0.08), 45);
  }

  public powerup(): void {
    this.tone(360, 720, 0.16, 'sine', 0.11);
    window.setTimeout(() => this.tone(540, 1080, 0.2, 'triangle', 0.1), 65);
  }

  public levelUp(): void {
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((n, i) => {
      window.setTimeout(() => this.tone(n, n * 1.02, 0.22, 'triangle', 0.1), i * 65);
    });
  }

  public shieldBreak(): void {
    this.tone(520, 130, 0.25, 'sawtooth', 0.13);
  }

  public crash(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime;
      const len = Math.floor(this.ctx.sampleRate * 0.32);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1000, now);
      filter.frequency.exponentialRampToValueAtTime(110, now + 0.32);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
      this.tone(145, 38, 0.34, 'sawtooth', 0.16);
    } catch {
      // Ignore crash sound failures
    }
  }

  public dispose(): void {
    try {
      if (this.ctx) {
        void this.ctx.close();
        this.ctx = null;
      }
    } catch {
      // Ignore dispose errors
    }
  }
}
