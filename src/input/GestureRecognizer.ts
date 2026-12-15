/**
 * GestureRecognizer — แปลง RawFrame จาก Source ใด ๆ ให้เป็นสถานะท่าทางที่เกมใช้
 *  - ตำแหน่งมือ: วิ่งตามค่าจากกล้องทุกเฟรมภาพ + เดาล่วงหน้าจากความเร็วระหว่างรอภาพกล้องถัดไป
 *  - มือหลุดชั่วครู่ (holdMs) ถือว่ายังอยู่ที่เดิม
 *  - Fist: ต้องเห็นติดกันอย่างน้อย N เฟรม (นับเฟรมกล้อง) + cooldown
 *  - Alternating Hands (ท่า 67): ใช้ wristDiff เทียบ threshold + cooldown
 *  - Freeze: ระยะเคลื่อนไหวของข้อมือ/ข้อศอก/ไหล่ ภายใน window
 */
import { Config } from "../config";
import { clamp, damp } from "../core/utils";
import type { FistEvent, GestureState, HandState, RawFrame, Vec2 } from "./types";

/** ตำแหน่งล่าสุดจากกล้องของมือหนึ่งข้าง และความเร็ว (สัดส่วนจอ/วินาที) */
interface Track {
  x: number; y: number; vx: number; vy: number;
  /** เวลาของภาพกล้อง / เวลาที่ผลมาถึง / ระยะห่างเฉลี่ยระหว่างผล / เวลาที่เห็นมือล่าสุด (ms) */
  t: number; arrivedAt: number; gap: number; seenAt: number;
}
const blankTrack = (): Track => ({ x: 0.5, y: 0.5, vx: 0, vy: 0, t: -Infinity, arrivedAt: 0, gap: 33, seenAt: -Infinity });

export class GestureRecognizer {
  private tracks: [Track, Track] = [blankTrack(), blankTrack()];
  private lastTime = 0;
  private smooth: [HandState, HandState] = [this.blank(), this.blank()];
  private fistFrames = [0, 0];
  private fistLatched = [false, false];
  private lastFistAt = [-Infinity, -Infinity];
  private altSide: -1 | 0 | 1 = 0;
  private lastBeatAt = -Infinity;
  private history: { t: number; pts: Vec2[] }[] = [];
  /** นับจังหวะรวม (ใช้ debug) */
  totalBeats = 0;
  totalFists = 0;
  state: GestureState | null = null;

  private blank(): HandState {
    return { visible: false, x: 0.5, y: 0.5, open: false, fist: false };
  }

  reset() {
    this.smooth = [this.blank(), this.blank()];
    this.tracks = [blankTrack(), blankTrack()];
    this.fistFrames = [0, 0];
    this.fistLatched = [false, false];
    this.altSide = 0;
    this.history = [];
  }

  /** รับตำแหน่งใหม่ ถ้ามาจากกล้อง (มีเวลาถ่ายภาพ t) จะคิดความเร็วไว้เดาล่วงหน้าด้วย */
  private track(tr: Track, p: Vec2, now: number, t?: number) {
    const gap = t === undefined ? 0 : t - tr.t;
    if (gap > 0 && gap < 250) {
      // เวลาถ่ายของกล้องแกว่งได้ ไม่ให้ช่วงที่สั้นผิดปกติทำให้ความเร็วพุ่ง
      const perSec = 1000 / Math.max(gap, Config.input.minGapMs);
      tr.vx += ((p.x - tr.x) * perSec - tr.vx) * 0.6;
      tr.vy += ((p.y - tr.y) * perSec - tr.vy) * 0.6;
      tr.gap += (gap - tr.gap) * 0.2;
    } else tr.vx = tr.vy = 0;
    tr.x = p.x; tr.y = p.y; tr.t = t ?? now; tr.arrivedAt = now;
  }

  update(raw: RawFrame): GestureState {
    const cfg = Config.input;
    const now = raw.time;
    const dt = clamp((now - this.lastTime) / 1000, 0, 0.1);
    this.lastTime = now;
    const sample = raw.sample;
    const fistEvents: FistEvent[] = [];

    raw.hands.forEach((h, i) => {
      const s = this.smooth[i];
      const tr = this.tracks[i];
      if (h.visible && (!sample || sample.pose)) this.track(tr, h, now, sample?.t);
      if (h.visible) tr.seenAt = now;
      const visible = h.visible || now - tr.seenAt < cfg.holdMs;
      // ไหลต่อด้วยความเร็วเดิมจนกว่าผลถัดไปจะมา (มือหลุดอยู่ → ค้างที่ตำแหน่งล่าสุด ไม่เดาต่อ)
      const ahead = h.visible && sample && cfg.predictMs > 0
        ? (cfg.leadMs + Math.min(now - tr.arrivedAt, tr.gap * 1.25, cfg.predictMs)) / 1000
        : 0;
      const x = tr.x + tr.vx * ahead, y = tr.y + tr.vy * ahead;
      if (visible) {
        s.x = s.visible ? damp(s.x, x, cfg.handFollow, dt) : tr.x;
        s.y = s.visible ? damp(s.y, y, cfg.handFollow, dt) : tr.y;
      }
      s.visible = visible;
      s.open = h.visible && h.gesture === "open";

      // Fist: ต้องเห็นอย่างน้อย minFrames เฟรมติดกัน และพ้น cooldown
      const isFist = h.visible && h.gesture === "fist";
      if (!isFist) this.fistFrames[i] = 0;
      else if (!sample || sample.hands) this.fistFrames[i]++;
      if (!isFist) this.fistLatched[i] = false;
      if (isFist && !this.fistLatched[i] && this.fistFrames[i] >= cfg.fist.minFrames &&
          now - this.lastFistAt[i] >= cfg.fist.cooldownMs) {
        this.fistLatched[i] = true;
        this.lastFistAt[i] = now;
        fistEvents.push({ hand: i as 0 | 1, x: s.x, y: s.y });
        this.totalFists++;
      }
      s.fist = this.fistLatched[i] || (isFist && this.fistFrames[i] >= cfg.fist.minFrames);
    });

    // ท่า 67: สลับฝั่งเมื่อ |diff| เกิน threshold
    let beats = 0;
    const d = raw.wristDiff;
    if (d !== null) {
      const th = cfg.alternate.threshold;
      const side: -1 | 0 | 1 = d > th ? 1 : d < -th ? -1 : 0;
      if (side !== 0 && side !== this.altSide) {
        if (this.altSide !== 0 && now - this.lastBeatAt >= cfg.alternate.cooldownMs) {
          beats = 1;
          this.totalBeats++;
          this.lastBeatAt = now;
        }
        this.altSide = side;
      }
    }

    // Freeze: ระยะสูงสุดที่จุดใดจุดหนึ่งเคลื่อนภายใน window
    let motion = 0;
    if (raw.motionPoints) {
      this.history.push({ t: now, pts: raw.motionPoints });
      while (this.history.length > 1 && now - this.history[0].t > cfg.freeze.windowMs) this.history.shift();
      const n = raw.motionPoints.length;
      for (let k = 0; k < n; k++) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const h of this.history) {
          const p = h.pts[k];
          if (!p) continue;
          minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
          minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
        }
        if (minX !== Infinity) motion = Math.max(motion, Math.hypot(maxX - minX, maxY - minY));
      }
    } else {
      this.history = [];
    }
    const frozen = raw.present && raw.motionPoints !== null && motion < cfg.freeze.threshold;

    this.state = {
      present: raw.present,
      inZone: raw.inZone,
      armsUp: raw.present && raw.armsUp,
      hands: [{ ...this.smooth[0] }, { ...this.smooth[1] }],
      fistEvents,
      beats,
      altSide: this.altSide,
      wristDiff: d,
      motion,
      frozen,
      raw,
    };
    return this.state;
  }
}
