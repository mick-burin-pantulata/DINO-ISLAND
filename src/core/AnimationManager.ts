/**
 * AnimationManager — tween และ procedural animation แบบเบา ๆ
 * ทุกอย่างอัปเดตจาก game loop เดียว เพื่อให้หยุด/เร่งเวลาได้พร้อมกัน (pause, time scale)
 */
import { clamp } from "./utils";

type Ease = (t: number) => number;
const linear: Ease = (t) => t;

interface Tween {
  t: number;
  dur: number;
  delay: number;
  ease: Ease;
  onUpdate: (k: number) => void;
  onDone?: () => void;
  tag?: unknown;
}

export class AnimationManager {
  private tweens: Tween[] = [];

  /** เรียก onUpdate(k) โดย k วิ่ง 0..1 ตาม ease */
  tween(dur: number, onUpdate: (k: number) => void, opts: { ease?: Ease; delay?: number; onDone?: () => void; tag?: unknown } = {}) {
    const tw: Tween = { t: 0, dur: Math.max(dur, 1e-4), delay: opts.delay ?? 0, ease: opts.ease ?? linear, onUpdate, onDone: opts.onDone, tag: opts.tag };
    this.tweens.push(tw);
    return tw;
  }

  /** รอเวลาแล้วเรียก fn (ใช้เวลาเกม ไม่ใช่ setTimeout) */
  delay(sec: number, fn: () => void, tag?: unknown) {
    return this.tween(0.0001, () => {}, { delay: sec, onDone: fn, tag });
  }

  /** ยกเลิก tween ตาม tag */
  kill(tag: unknown) {
    this.tweens = this.tweens.filter((t) => t.tag !== tag);
  }

  clear() {
    this.tweens = [];
  }

  update(dt: number) {
    const list = this.tweens;
    this.tweens = [];
    const keep: Tween[] = [];
    for (const tw of list) {
      if (tw.delay > 0) {
        tw.delay -= dt;
        keep.push(tw);
        continue;
      }
      tw.t += dt;
      const k = clamp(tw.t / tw.dur, 0, 1);
      tw.onUpdate(tw.ease(k));
      if (k >= 1) tw.onDone?.();
      else keep.push(tw);
    }
    // tween ที่ถูกสร้างระหว่าง update จะอยู่ใน this.tweens
    this.tweens = keep.concat(this.tweens);
  }
}
