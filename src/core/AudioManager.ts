/**
 * AudioManager — Sound Feedback ทุกการกระทำ + เพลงประกอบ + เสียงพากย์ภาษาไทย
 * ตอนนี้สังเคราะห์เสียงด้วย WebAudio (ไม่ต้องมีไฟล์) และใช้ Text-to-Speech ภาษาไทยเป็นเสียงพากย์ชั่วคราว
 * Step 5: ใส่ไฟล์เสียงจริงใน VOICE_FILES / SFX_FILES แล้วระบบจะใช้ไฟล์แทนอัตโนมัติ
 */
import { Config } from "../config";

export type Sfx =
  | "catch" | "catchSpotted" | "catchGold" | "combo" | "miss" | "lava" | "burn"
  | "hit" | "whiff" | "steal" | "beat" | "hatch" | "warn" | "roar" | "freezeOk"
  | "count" | "go" | "star" | "cheer" | "pop" | "detect" | "clear" | "tick"
  | "chirp";

/** ใส่ path ไฟล์เสียงพากย์จริงตาม key ได้ที่นี่ เช่น { m1: "./audio/vo_m1.mp3" } */
export const VOICE_FILES: Record<string, string> = {};

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicGain!: GainNode;
  private musicTimer = 0;
  private musicStep = 0;
  private noiseBuf: AudioBuffer | null = null;
  muted = !Config.audio.enabled;

  constructor() {
    const unlock = () => this.ensure();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    this.ensure();
  }

  private ensure() {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain();
        this.master.gain.value = Config.audio.masterVolume;
        this.master.connect(this.ctx.destination);
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0.16;
        this.musicGain.connect(this.master);
        const len = this.ctx.sampleRate * 0.6;
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      } catch {
        return null;
      }
    }
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  private tone(freq: number, dur: number, type: OscillatorType = "sine", vol = 0.3, delay = 0, slideTo?: number) {
    const c = this.ensure();
    if (!c || this.muted) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noise(dur: number, vol = 0.3, filter = 1200, delay = 0, type: BiquadFilterType = "lowpass") {
    const c = this.ensure();
    if (!c || this.muted || !this.noiseBuf) return;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = filter;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t);
    s.stop(t + dur + 0.05);
  }

  play(s: Sfx, pitch = 1) {
    switch (s) {
      case "catch": this.tone(660 * pitch, 0.12, "triangle", 0.3); this.tone(990 * pitch, 0.14, "triangle", 0.22, 0.06); break;
      case "catchSpotted": [660, 880, 1100].forEach((f, i) => this.tone(f, 0.13, "triangle", 0.26, i * 0.05)); break;
      case "catchGold": [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.18, "sine", 0.26, i * 0.06)); this.noise(0.4, 0.06, 6000, 0, "highpass"); break;
      case "combo": [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.12, "square", 0.12, i * 0.05)); break;
      case "miss": this.tone(300, 0.2, "sine", 0.15, 0, 180); break;
      case "lava": this.noise(0.5, 0.45, 500); this.tone(120, 0.4, "sawtooth", 0.2, 0, 50); break;
      case "burn": this.noise(0.8, 0.2, 3000, 0.05, "highpass"); break;
      case "hit": this.tone(220, 0.12, "square", 0.25, 0, 90); this.noise(0.12, 0.35, 2000); this.tone(1200, 0.25, "sine", 0.15, 0.08, 1800); break;
      case "whiff": this.noise(0.15, 0.12, 2500, 0, "bandpass"); break;
      case "steal": this.tone(500, 0.18, "triangle", 0.2, 0, 300); this.tone(300, 0.25, "triangle", 0.2, 0.15, 200); break;
      case "beat": this.tone(420 * pitch, 0.09, "triangle", 0.25); this.noise(0.05, 0.12, 4000, 0, "highpass"); break;
      case "hatch": [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.22, "triangle", 0.25, i * 0.07)); this.noise(0.25, 0.25, 3000); break;
      case "warn": this.tone(90, 0.9, "sawtooth", 0.18, 0, 70); this.tone(660, 0.12, "square", 0.1, 0); this.tone(660, 0.12, "square", 0.1, 0.3); break;
      case "roar": this.noise(0.9, 0.5, 700); this.tone(110, 0.8, "sawtooth", 0.25, 0, 60); break;
      case "freezeOk": [880, 1175, 1568].forEach((f, i) => this.tone(f, 0.25, "sine", 0.22, i * 0.08)); break;
      case "count": this.tone(660, 0.18, "square", 0.15); break;
      case "go": this.tone(990, 0.4, "square", 0.18); this.tone(1320, 0.4, "triangle", 0.18, 0.05); break;
      case "star": this.tone(1047 * pitch, 0.3, "triangle", 0.25); this.tone(1568 * pitch, 0.3, "sine", 0.15, 0.05); break;
      case "cheer": for (let i = 0; i < 6; i++) this.noise(0.25, 0.12, 2500 + i * 300, i * 0.08, "bandpass"); [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.3, "triangle", 0.2, 0.1 + i * 0.1)); break;
      case "pop": this.tone(500 * pitch, 0.08, "sine", 0.25, 0, 900 * pitch); break;
      case "chirp": this.tone(620 * pitch, 0.12, "triangle", 0.24, 0, 980 * pitch); this.tone(980 * pitch, 0.16, "triangle", 0.2, 0.12, 760 * pitch); break;
      case "detect": this.tone(523, 0.12, "sine", 0.2); this.tone(784, 0.18, "sine", 0.2, 0.1); break;
      case "clear": [659, 784, 1047, 1319, 1568].forEach((f, i) => this.tone(f, 0.25, "triangle", 0.22, i * 0.09)); break;
      case "tick": this.tone(1500, 0.04, "square", 0.06); break;
    }
  }

  /** เสียงพากย์: ใช้ไฟล์ถ้ามี ไม่งั้นใช้ TTS ภาษาไทย */
  voice(key: string, text: string) {
    if (this.muted) return;
    const file = VOICE_FILES[key];
    if (file) {
      new Audio(file).play().catch(() => {});
      return;
    }
    if (!("speechSynthesis" in window)) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = Config.audio.voiceLang;
      u.rate = Config.audio.voiceRate;
      u.pitch = Config.audio.voicePitch;
      const th = speechSynthesis.getVoices().find((v) => v.lang.startsWith("th"));
      if (th) u.voice = th;
      speechSynthesis.speak(u);
    } catch { /* ignore */ }
  }

  /** เพลงประกอบแบบ procedural (มาริมบ้าสดใส) */
  updateMusic(dt: number, intense = false) {
    const c = this.ctx;
    if (!c || c.state !== "running" || this.muted) return;
    const bpm = intense ? 132 : 112;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer += 60 / bpm / 2;
    const scale = [523, 587, 659, 784, 880, 1047];
    const pattern = [0, 2, 4, 2, 3, 5, 4, 2, 0, 2, 3, 1, 2, 4, 3, -1];
    const bass = [131, 131, 175, 175, 196, 196, 165, 165];
    const step = this.musicStep++;
    const n = pattern[step % pattern.length];
    const t = c.currentTime;
    if (n >= 0) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = "triangle";
      o.frequency.value = scale[n];
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.5, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g).connect(this.musicGain);
      o.start(t); o.stop(t + 0.3);
    }
    if (step % 2 === 0) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = "sine";
      o.frequency.value = bass[(step / 2) % bass.length];
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.6, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g).connect(this.musicGain);
      o.start(t); o.stop(t + 0.4);
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted && "speechSynthesis" in window) speechSynthesis.cancel();
    return this.muted;
  }
}
