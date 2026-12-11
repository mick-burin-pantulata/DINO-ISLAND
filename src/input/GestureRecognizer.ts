/**
 * GestureRecognizer — แปลง RawFrame จาก Source ใด ๆ ให้เป็นสถานะท่าทางที่เกมใช้
 *  - EMA smoothing ตำแหน่งมือ
 *  - Fist: ต้องเห็นติดกันอย่างน้อย N เฟรม + cooldown
 *  - Alternating Hands (ท่า 67): ใช้ wristDiff เทียบ threshold + cooldown
 *  - Freeze: ระยะเคลื่อนไหวของข้อมือ/ข้อศอก/ไหล่ ภายใน window
 */
import { Config } from "../config";
import type { FistEvent, GestureState, HandState, RawFrame, Vec2 } from "./types";

export class GestureRecognizer {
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
    this.fistFrames = [0, 0];
    this.fistLatched = [false, false];
    this.altSide = 0;
    this.history = [];
  }

  update(raw: RawFrame): GestureState {
    const cfg = Config.input;
    const now = raw.time;
    const a = cfg.emaAlpha;
    const fistEvents: FistEvent[] = [];

    raw.hands.forEach((h, i) => {
      const s = this.smooth[i];
      if (h.visible) {
        if (!s.visible) { s.x = h.x; s.y = h.y; }
        else { s.x += (h.x - s.x) * a; s.y += (h.y - s.y) * a; }
      }
      s.visible = h.visible;
      s.open = h.visible && h.gesture === "open";

      // Fist: ต้องเห็นอย่างน้อย minFrames เฟรมติดกัน และพ้น cooldown
      const isFist = h.visible && h.gesture === "fist";
      this.fistFrames[i] = isFist ? this.fistFrames[i] + 1 : 0;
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
