/**
 * babyTricks — ท่าประจำตัวของลูกไดโนแต่ละพันธุ์ (เล่นตอนเข้ากลุ่ม แล้วเล่นซ้ำเป็นครั้งคราว)
 * ภาพเป็นแผ่นหันขวา จึงขยับได้แค่ เลื่อน / กระโดด / เอียง / ยืดหด · จุดหมุนอยู่ที่เท้า
 */
import type { BabyKind } from "../config";
import { clamp } from "../core/utils";

/** จังหวะที่มีเอฟเฟกต์: dust = ฝุ่นที่เท้า, ring = วงคลื่นเสียงที่หัว, stars = ดาวที่หัว */
export type Cue = "dust" | "ring" | "stars";

export interface TrickPose {
  /** เลื่อนไปข้างหน้า / ขึ้นบน (หน่วยโมเดล) */
  x: number;
  y: number;
  /** เรเดียน บวก = เงยหลัง, ลบ = ก้มไปข้างหน้า */
  turn: number;
  sx: number;
  sy: number;
}

interface Trick {
  sec: number;
  cues: [number, Cue][];
  /** k = 0..1 ตลอดท่า */
  pose: (k: number) => Partial<TrickPose>;
}

/** ขึ้นแล้วลง 0 → 1 → 0 ในช่วง a..b */
const arc = (k: number, a: number, b: number) => Math.sin(Math.PI * clamp((k - a) / (b - a), 0, 1));

export const TRICKS: Record<BabyKind, Trick> = {
  /** เป่าแตรจากหงอน 3 ครั้ง */
  para: {
    sec: 1.2, cues: [[0.36, "ring"], [0.58, "ring"], [0.8, "ring"]],
    pose: (k) => {
      const toot = arc(k, 0.3, 0.5) + arc(k, 0.52, 0.72) + arc(k, 0.74, 0.96);
      return { turn: 0.16 * arc(k, 0, 0.36) - 0.1 * toot, sy: 1 + 0.1 * toot, sx: 1 - 0.04 * toot };
    },
  },
  /** กระทืบเท้าสองที */
  stego: {
    sec: 1, cues: [[0.4, "dust"], [0.82, "dust"]],
    pose: (k) => ({ y: 0.5 * (arc(k, 0, 0.4) + arc(k, 0.46, 0.82)), sy: 1 - 0.16 * (arc(k, 0.38, 0.52) + arc(k, 0.8, 1)), sx: 1 + 0.1 * (arc(k, 0.38, 0.52) + arc(k, 0.8, 1)) }),
  },
  /** ยกหางค้อนแล้วฟาดพื้น */
  anky: {
    sec: 1, cues: [[0.55, "dust"], [0.57, "stars"]],
    pose: (k) => ({ turn: (k < 0.55 ? -0.34 * Math.sin((Math.PI / 2) * clamp(k / 0.4, 0, 1)) * (1 - clamp((k - 0.44) / 0.11, 0, 1)) : 0.1 * arc(k, 0.55, 0.8)), sy: 1 - 0.12 * arc(k, 0.53, 0.72) }),
  },
  /** ถอยตั้งหลักแล้วพุ่งโขกหัว */
  pachy: {
    sec: 1, cues: [[0.52, "stars"]],
    pose: (k) => ({ x: -0.3 * arc(k, 0, 0.42) + 0.8 * arc(k, 0.36, 0.8), turn: 0.14 * arc(k, 0, 0.4) - 0.34 * arc(k, 0.34, 0.7) }),
  },
  /** กระโดดกางครีบสะบัด */
  spino: {
    sec: 1.1, cues: [[0.2, "ring"], [0.72, "dust"]],
    pose: (k) => { const f = Math.sin(k * Math.PI * 8) * arc(k, 0.05, 0.8); return { y: 0.75 * arc(k, 0.12, 0.72), sx: 1 + 0.1 * f, sy: 1 - 0.06 * f, turn: 0.1 * arc(k, 0.1, 0.7) }; },
  },
  /** วิ่งพุ่งออกไปแล้วกลับมา */
  carno: {
    sec: 1.1, cues: [[0.12, "dust"], [0.28, "dust"], [0.44, "dust"]],
    pose: (k) => ({ x: 1.3 * arc(k, 0.12, 1), y: 0.12 * Math.abs(Math.sin(k * Math.PI * 7)) * arc(k, 0.05, 1), turn: 0.1 * arc(k, 0, 0.2) - 0.2 * arc(k, 0.12, 0.6) }),
  },
  /** สูดลมแล้วคำรามตัวพอง */
  trex: {
    sec: 1.1, cues: [[0.38, "ring"], [0.55, "ring"]],
    pose: (k) => { const r = arc(k, 0.3, 0.95); return { x: Math.sin(k * 90) * 0.03 * r, turn: 0.16 * arc(k, 0, 0.36) - 0.16 * r, sy: 1 - 0.14 * arc(k, 0, 0.32) + 0.2 * r, sx: 1 + 0.16 * r }; },
  },
  /** ก้มหัวแล้วขวิดขึ้น */
  trike: {
    sec: 1, cues: [[0.5, "stars"]],
    pose: (k) => ({ x: 0.45 * arc(k, 0.3, 0.85), turn: -0.24 * arc(k, 0, 0.46) + 0.3 * arc(k, 0.4, 0.85), y: 0.16 * arc(k, 0.42, 0.8) }),
  },
  /** ยืดคอสูงแล้วส่ายไปมา */
  bronto: {
    sec: 1.3, cues: [[0.4, "stars"]],
    pose: (k) => { const s = arc(k, 0, 1); return { sy: 1 + 0.26 * s, sx: 1 - 0.1 * s, turn: 0.1 * Math.sin(k * Math.PI * 4) * s }; },
  },
};
