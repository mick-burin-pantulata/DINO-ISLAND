/**
 * Input Layer — แยกจาก Gameplay
 * Source (กล้อง / เมาส์+คีย์บอร์ด / บอทตอน Attract) สร้าง RawFrame
 * GestureRecognizer แปลง RawFrame → GestureState ที่ Gameplay ใช้
 */

export interface Vec2 { x: number; y: number }

export type HandGesture = "open" | "fist" | null;

export interface RawHand {
  visible: boolean;
  /** ตำแหน่งบนจอ normalized 0..1 (กระจกแล้ว, 0 = ซ้ายจอ) */
  x: number;
  y: number;
  gesture: HandGesture;
}

/** มือข้างที่ด่านต้องการรู้ท่า กำ/แบ (0 = ซ้าย, 1 = ขวา, null = ไม่ใช้) */
export type HandNeed = 0 | 1 | null;

export interface DebugPoint { x: number; y: number; v?: number }

export interface RawFrame {
  time: number;
  /** แหล่ง input (ไม่ระบุ = บอท/อื่น ๆ) */
  source?: "camera" | "mouse";
  /** ผู้เล่นที่ล็อกไว้ (หรือผู้เล่นที่จะถูกเลือก) มองเห็นอยู่ */
  present: boolean;
  /** ยืนอยู่ในโซนเล่น (ใช้ตอน Player Detection) */
  inZone: boolean;
  /** ยกแขนสองข้างขึ้นเหนือหัว (ท่าเริ่มเกม) */
  armsUp: boolean;
  /** [มือซ้าย, มือขวา] ของผู้เล่น */
  hands: [RawHand, RawHand];
  /** (ข้อมือซ้าย.y - ข้อมือขวา.y) / ความกว้างไหล่  ค่าบวก = มือขวาสูงกว่า, null = ไม่รู้ */
  wristDiff: number | null;
  /**
   * ข้อมูลของภาพกล้องที่ใช้คำนวณเฟรมนี้ (เกมวาดภาพถี่กว่ากล้อง ค่าเดิมจึงถูกอ่านซ้ำหลายเฟรม)
   * ไม่ระบุ (เมาส์/บอท) = ข้อมูลใหม่ทุกเฟรม
   */
  sample?: {
    /** เวลาของภาพกล้อง (ms) */
    t: number;
    /** เฟรมนี้มีผลจับร่างกาย / ท่ามือ ชุดใหม่ */
    pose: boolean;
    hands: boolean;
  };
  /** จุดสำหรับตรวจการหยุดนิ่ง (ข้อมือ ข้อศอก ไหล่) หน่วยความกว้างไหล่ */
  motionPoints: Vec2[] | null;
  /** ข้อมูลสำหรับ Debug Overlay */
  debug?: {
    trackingId?: number | null;
    people?: number;
    pose?: DebugPoint[];
    hands?: DebugPoint[][];
    detectFps?: number;
    /** สรุปความเร็วตัวตรวจจับ (fps, ms ต่อภาพ, รันที่ไหน) */
    detectors?: string;
    note?: string;
  };
}

export interface HandState {
  visible: boolean;
  /** ตำแหน่งที่ทำให้เนียนแล้ว (normalized จอ) */
  x: number;
  y: number;
  open: boolean;
  fist: boolean;
}

export interface FistEvent { hand: 0 | 1; x: number; y: number }

export interface GestureState {
  present: boolean;
  inZone: boolean;
  armsUp: boolean;
  hands: [HandState, HandState];
  /** กำมือที่ยืนยันแล้วในเฟรมนี้ (ผ่าน 2 เฟรม + cooldown) */
  fistEvents: FistEvent[];
  /** จำนวนจังหวะท่า 67 ในเฟรมนี้ */
  beats: number;
  /** -1 มือซ้ายสูง, 1 มือขวาสูง, 0 ยังไม่รู้ */
  altSide: -1 | 0 | 1;
  wristDiff: number | null;
  /** ระยะเคลื่อนไหวใน window (หน่วยความกว้างไหล่) */
  motion: number;
  frozen: boolean;
  raw: RawFrame;
}

export interface InputSource {
  readonly kind: "camera" | "mouse" | "bot";
  /** อ่านค่าเฟรมล่าสุด */
  read(now: number): RawFrame;
  /** ล้างการล็อกผู้เล่น (เมื่อกลับหน้า Attract) */
  resetLock?(): void;
  /** ล็อกผู้เล่นคนปัจจุบัน (เมื่อเริ่มเกม) */
  lockPlayer?(): void;
}

export const emptyHand = (): RawHand => ({ visible: false, x: 0.5, y: 0.5, gesture: null });
