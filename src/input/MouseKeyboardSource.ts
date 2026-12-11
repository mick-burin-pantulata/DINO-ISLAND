/**
 * Development Mode input
 *  - เมาส์เลื่อน = ตำแหน่งมือ
 *  - คลิก (กดค้าง) = กำมือ
 *  - Space / A / L = ท่า 67 (Space สลับมือสูง-ต่ำ, A = มือซ้ายขึ้น, L = มือขวาขึ้น)
 *  - กด F ค้าง = บังคับหยุดนิ่ง (Freeze)   (ปกติถ้าไม่ขยับเมาส์/ไม่กดปุ่ม ก็นับว่านิ่ง)
 *  - P = จำลองผู้เล่นเข้า/ออกจากกล้อง
 */
import { Config } from "../config";
import { emptyHand, type InputSource, type RawFrame } from "./types";

export class MouseKeyboardSource implements InputSource {
  readonly kind = "mouse" as const;
  present = false;
  private mx = 0.5;
  private my = 0.6;
  private mpx = { x: 0, y: 0 };
  private down = false;
  private alt: -1 | 0 | 1 = 0;
  private freezeHeld = false;

  constructor(target: HTMLElement) {
    target.addEventListener("pointermove", (e) => {
      this.mx = e.clientX / window.innerWidth;
      this.my = e.clientY / window.innerHeight;
      this.mpx = { x: e.clientX, y: e.clientY };
    });
    target.addEventListener("pointerdown", (e) => {
      if ((e.target as HTMLElement).closest("button")) return;
      this.down = true;
      this.present = true;
    });
    window.addEventListener("pointerup", () => (this.down = false));
    window.addEventListener("keydown", (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === " ") { this.alt = this.alt === 1 ? -1 : 1; e.preventDefault(); }
      else if (k === "a") this.alt = -1;
      else if (k === "l") this.alt = 1;
      else if (k === "f" && !e.shiftKey) this.freezeHeld = true;
      else if (k === "p") this.present = !this.present;
    });
    window.addEventListener("keyup", (e) => {
      if (e.key.toLowerCase() === "f") this.freezeHeld = false;
    });
  }

  read(now: number): RawFrame {
    const right = { visible: this.present, x: this.mx, y: this.my, gesture: (this.down ? "fist" : "open") as "fist" | "open" };
    const left = emptyHand();
    // หน่วยของการขยับเมาส์: เลื่อน mouseMotionPx พิกเซล = threshold ของ Freeze พอดี
    const k = Config.input.freeze.threshold / Config.input.mouseMotionPx;
    const motionPoints = this.freezeHeld
      ? [{ x: 0, y: 0 }, { x: 0, y: 0 }]
      : [{ x: this.mpx.x * k, y: this.mpx.y * k }, { x: this.alt, y: 0 }];
    return {
      time: now,
      present: this.present,
      inZone: this.present,
      hands: [left, right],
      wristDiff: this.alt * 0.5,
      motionPoints: this.present ? motionPoints : null,
      debug: { note: "mouse/keyboard" },
    };
  }

  resetLock() {
    this.present = false;
    this.alt = 0;
  }
}
