/**
 * hand-input.ts
 * ใช้มือเป็น input สำหรับเกมบนเว็บ ทำงานบน MediaPipe Hand Landmarker (@mediapipe/tasks-vision)
 *
 * สิ่งที่ได้ต่อมือแต่ละข้าง:
 *  - id ที่คงที่ข้ามเฟรม (เล่น 2 มือ / 2 คนแล้วไม่สลับกัน)
 *  - landmark 21 จุดที่ผ่าน One Euro filter แล้ว (นิ่งตอนมือนิ่ง และตามทันตอนขยับเร็ว)
 *  - cursor (ปลายนิ้วชี้) กับ pinchPoint (จุดกึ่งกลางระหว่างนิ้วโป้งกับนิ้วชี้)
 *  - gesture ที่ผ่าน latch แล้ว: open_palm | fist | peace | ok | point
 *  - pinch แบบมี hysteresis และค่า pinchStrength 0..1
 *  - event: frame, handenter, handleave, gesturechange, pinchstart, pinchend, status, error
 *
 * พิกัดทั้งหมดเป็น normalized 0..1 และกลับด้านแบบกระจกไว้แล้วเป็นค่าเริ่มต้น
 * ให้ตรงกับภาพ <video> ที่ใส่ style="transform: scaleX(-1)"
 * ใช้ toScreen() เพื่อแปลงเป็นพิกเซลของ canvas หรือ stage ของเกม
 *
 * การใช้แบบไม่ผูก framework:
 *   const hands = new HandInput();
 *   hands.on("pinchstart", (h) => game.click(toScreen(h.pinchPoint, W, H)));
 *   await hands.start(videoEl);
 *   // ทางเลือก: ตั้ง autoLoop:false แล้วเรียก hands.tick() เองใน update() ของ Phaser/Pixi
 *
 * ทดสอบกับ @mediapipe/tasks-vision 1.2.3 ถ้าเปลี่ยนเวอร์ชัน npm ให้เปลี่ยน DEFAULT_WASM ให้ตรงกันด้วย
 * กล้องต้องรันบน HTTPS หรือ localhost
 */
import {
  FilesetResolver,
  HandLandmarker,
  type HandLandmarkerResult,
} from "@mediapipe/tasks-vision";

// ---------------------------------------------------------------------------
// ค่าเริ่มต้น
// ---------------------------------------------------------------------------

export const DEFAULT_WASM =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm";
export const DEFAULT_MODEL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Vec3 { x: number; y: number; z: number }
export interface Vec2 { x: number; y: number }

export type Gesture = "open_palm" | "fist" | "peace" | "ok" | "point";
export type Handedness = "Left" | "Right";
export type HandInputStatus = "idle" | "loading" | "running" | "stopped" | "error";

export interface TrackedHand {
  /** id ที่คงที่ตลอดที่ยังมองเห็นมือข้างนี้ */
  readonly id: number;
  /** มือซ้ายหรือขวาของผู้เล่นเอง (ไม่ใช่มุมมองของคนดู) */
  handedness: Handedness;
  handednessScore: number;
  /** 21 จุดที่ smooth แล้ว พิกัด normalized 0..1 (กลับด้านแบบกระจกถ้า mirror=true) */
  landmarks: Vec3[];
  /** 21 จุดดิบหน่วยเมตร เทียบกับจุดกึ่งกลางมือ ใช้แยกท่ามือ */
  world: Vec3[];
  /** ปลายนิ้วชี้ (landmark 8) ที่ smooth แล้ว */
  cursor: Vec2;
  /** จุดกึ่งกลางระหว่างปลายนิ้วโป้งกับปลายนิ้วชี้ ตำแหน่งนิ่งกว่าตอน pinch */
  pinchPoint: Vec2;
  /** ท่ามือหลังผ่าน latch แล้ว (ค่านี้ควรใช้ใน game logic) */
  gesture: Gesture | null;
  /** ท่ามือดิบของเฟรมนี้ (ใช้ debug) */
  rawGesture: Gesture | null;
  pinching: boolean;
  /** 0 = นิ้วห่างกัน, 1 = นิ้วแตะกัน */
  pinchStrength: number;
  /** เวลาของเฟรมล่าสุดที่เห็นมือนี้ (ms, performance.now) */
  lastSeen: number;
}

export interface HandInputOptions {
  numHands?: number;
  delegate?: "GPU" | "CPU";
  wasmPath?: string;
  modelPath?: string;
  minDetectionConfidence?: number;
  minPresenceConfidence?: number;
  minTrackingConfidence?: number;
  /** กลับด้านแกน x ให้เหมือนกระจก (ค่าเริ่มต้น true) */
  mirror?: boolean;
  /** ตั้งเป็น true เฉพาะเมื่อเฟรมที่ส่งเข้าโมเดลถูกกลับด้านมาแล้ว เช่นจาก canvas ที่วาดแบบกลับด้าน */
  swapHandedness?: boolean;
  /** ตัวเลือกกล้อง ใช้เฉพาะเมื่อ start() ต้องเปิดกล้องเอง */
  camera?: { width?: number; height?: number; facingMode?: string; deviceId?: string };
  /** ค่าของ One Euro filter หรือใส่ false เพื่อปิด smoothing */
  smoothing?: { minCutoff?: number; beta?: number; dCutoff?: number } | false;
  /** หน่วงเวลาของท่ามือ: ต้องค้างกี่ ms ถึงนับ (confirm) และต้องหายไปกี่ ms ถึงปล่อย (release) */
  gesture?: { confirmMs?: number; releaseMs?: number };
  /** เกณฑ์ pinch เทียบระยะนิ้วโป้ง-นิ้วชี้กับขนาดฝ่ามือ (เริ่มเมื่อต่ำกว่า on, ปล่อยเมื่อสูงกว่า off) */
  pinch?: { on?: number; off?: number };
  /** เก็บ track ของมือที่หายไปไว้นานเท่าไรเพื่อรอจับคู่กลับ (ms) */
  lostTimeoutMs?: number;
  /** ระยะสูงสุด (normalized) ที่ยังนับว่าเป็นมือเดิมจากเฟรมก่อน */
  maxMatchDistance?: number;
  /** ให้ HandInput วน requestAnimationFrame เอง ถ้า false ต้องเรียก tick() เอง */
  autoLoop?: boolean;
}

export interface HandInputEvents {
  frame: (hands: readonly TrackedHand[]) => void;
  handenter: (hand: TrackedHand) => void;
  handleave: (hand: TrackedHand) => void;
  gesturechange: (hand: TrackedHand, previous: Gesture | null) => void;
  pinchstart: (hand: TrackedHand) => void;
  pinchend: (hand: TrackedHand) => void;
  status: (status: HandInputStatus) => void;
  error: (error: unknown) => void;
}

// ---------------------------------------------------------------------------
// ฟังก์ชันคำนวณเวกเตอร์
// ---------------------------------------------------------------------------

type P = { x: number; y: number; z?: number };
const dist = (a: P, b: P) =>
  Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));

/** มุมที่จุด b ของ a-b-c หน่วยองศา (180 = ตรง) */
function angleAt(a: P, b: P, c: P): number {
  const ux = a.x - b.x, uy = a.y - b.y, uz = (a.z ?? 0) - (b.z ?? 0);
  const vx = c.x - b.x, vy = c.y - b.y, vz = (c.z ?? 0) - (b.z ?? 0);
  const n = Math.hypot(ux, uy, uz) * Math.hypot(vx, vy, vz);
  if (n < 1e-12) return 180;
  const cos = Math.min(1, Math.max(-1, (ux * vx + uy * vy + uz * vz) / n));
  return (Math.acos(cos) * 180) / Math.PI;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** แปลงจุด normalized เป็นพิกเซล (ถ้าวิดีโอแสดงแบบ object-fit: cover ต้องปรับเรื่องการครอปเพิ่มเอง) */
export const toScreen = (p: Vec2, width: number, height: number): Vec2 => ({
  x: p.x * width,
  y: p.y * height,
});

// ---------------------------------------------------------------------------
// One Euro filter (Casiez et al., 2012)
// ---------------------------------------------------------------------------

export class OneEuroFilter {
  private x: number | undefined;
  private dx = 0;
  private t: number | undefined;

  constructor(
    public minCutoff = 1.2,
    public beta = 12,
    public dCutoff = 1.0,
  ) {}

  private static alpha(cutoff: number, dt: number) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  filter(value: number, tMs: number): number {
    if (this.x === undefined || this.t === undefined) {
      this.x = value;
      this.t = tMs;
      return value;
    }
    const dt = Math.max((tMs - this.t) / 1000, 1e-3);
    this.t = tMs;
    const rawDx = (value - this.x) / dt;
    this.dx += OneEuroFilter.alpha(this.dCutoff, dt) * (rawDx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuroFilter.alpha(cutoff, dt) * (value - this.x);
    return this.x;
  }

  reset() {
    this.x = this.t = undefined;
    this.dx = 0;
  }
}

class PointFilter {
  private fx: OneEuroFilter;
  private fy: OneEuroFilter;
  private fz: OneEuroFilter;
  constructor(minCutoff: number, beta: number, dCutoff: number) {
    this.fx = new OneEuroFilter(minCutoff, beta, dCutoff);
    this.fy = new OneEuroFilter(minCutoff, beta, dCutoff);
    this.fz = new OneEuroFilter(minCutoff, beta, dCutoff);
  }
  filter(p: Vec3, t: number): Vec3 {
    return { x: this.fx.filter(p.x, t), y: this.fy.filter(p.y, t), z: this.fz.filter(p.z, t) };
  }
}

// ---------------------------------------------------------------------------
// Latch สำหรับท่ามือ: ท่าใหม่ต้องค้างอยู่นานพอถึงจะนับ และต้องหายไปนานพอถึงจะปล่อย
// ---------------------------------------------------------------------------

export class GestureLatch<T> {
  value: T | null = null;
  private candidate: T | null = null;
  private candidateSince = 0;
  private lastSupported = 0;

  constructor(public confirmMs = 150, public releaseMs = 300) {}

  update(candidate: T | null, now: number): T | null {
    if (candidate !== this.candidate) {
      this.candidate = candidate;
      this.candidateSince = now;
    }
    if (candidate !== null) {
      if (candidate === this.value) this.lastSupported = now;
      else if (now - this.candidateSince >= this.confirmMs) {
        this.value = candidate;
        this.lastSupported = now;
      }
    }
    if (this.value !== null && now - this.lastSupported > this.releaseMs) this.value = null;
    return this.value;
  }

  reset() {
    this.value = this.candidate = null;
    this.candidateSince = this.lastSupported = 0;
  }
}

// ---------------------------------------------------------------------------
// การแยกท่ามือ ใช้ world landmarks 3D ก่อน ถ้าไม่ได้ผลค่อยใช้พิกัด 2D บนภาพ
// ---------------------------------------------------------------------------

const FINGERS = [
  [5, 6, 7, 8], // นิ้วชี้
  [9, 10, 11, 12], // นิ้วกลาง
  [13, 14, 15, 16], // นิ้วนาง
  [17, 18, 19, 20], // นิ้วก้อย
] as const;

export interface FingerState { extended: boolean; curled: boolean; bend: number }

export function fingerStates(pts: readonly P[]): FingerState[] {
  const wrist = pts[0];
  return FINGERS.map(([m, p, d, t]) => {
    // องศาที่นิ้วงอรวมกันตรงข้อ PIP และ DIP (0 = นิ้วตรง)
    const bend = 360 - angleAt(pts[m], pts[p], pts[d]) - angleAt(pts[p], pts[d], pts[t]);
    // ระยะข้อมือถึงปลายนิ้ว เทียบกับระยะข้อมือถึงข้อ PIP
    const reach = dist(pts[t], wrist) / Math.max(dist(pts[p], wrist), 1e-9);
    return {
      bend,
      extended: bend < 50 && reach > 1.15,
      curled: bend > 95 || reach < 1.0,
    };
  });
}

/** แยกท่ามือจากจุด 21 จุด (3D หรือ 2D ก็ได้ เพราะใช้แต่อัตราส่วนกับมุม ไม่ใช้หน่วยจริง) */
export function classifyPose(pts: readonly P[]): Gesture | null {
  if (pts.length !== 21) return null;
  const palm = dist(pts[0], pts[9]);
  if (!(palm > 1e-9)) return null;

  const f = fingerStates(pts);
  const thumbIndexGap = dist(pts[4], pts[8]) / palm;
  const thumbOut =
    angleAt(pts[2], pts[3], pts[4]) > 145 && dist(pts[4], pts[5]) / palm > 0.5;

  // OK: นิ้วโป้งกับนิ้วชี้ชนกันเป็นวง ส่วนอีก 3 นิ้วไม่ได้งอ
  if (thumbIndexGap < 0.3 && !f[1].curled && !f[2].curled && !f[3].curled && f[1].bend < 70)
    return "ok";
  if (f.every((s) => s.extended) && dist(pts[4], pts[5]) / palm > 0.45) return "open_palm";
  if (f[0].extended && f[1].extended && f[2].curled && f[3].curled &&
      dist(pts[8], pts[12]) / palm > 0.3)
    return "peace";
  if (f[0].extended && f[1].curled && f[2].curled && f[3].curled) return "point";
  if (f.every((s) => s.curled) && !thumbOut) return "fist";
  return null;
}

/**
 * ใช้ world landmarks ก่อนเพราะไม่ขึ้นกับมุมกล้อง ถ้าแยกท่าไม่ได้
 * จะลองใช้พิกัดบนภาพแทน (ต้องปรับตามสัดส่วนภาพแล้ว) ช่วยกรณีที่ค่า z ของ world ไม่แม่น
 */
export function classifyGesture(world: readonly P[], image?: readonly P[]): Gesture | null {
  return classifyPose(world) ?? (image ? classifyPose(image) : null);
}

/** อัตราส่วนระยะปลายนิ้วโป้งถึงปลายนิ้วชี้ เทียบกับขนาดฝ่ามือ */
export function pinchRatio(world: readonly P[]): number {
  const palm = dist(world[0], world[9]);
  return palm > 1e-9 ? dist(world[4], world[8]) / palm : Infinity;
}

// ---------------------------------------------------------------------------
// HandInput
// ---------------------------------------------------------------------------

interface Track {
  hand: TrackedHand;
  filters: PointFilter[] | null;
  latch: GestureLatch<Gesture>;
  center: Vec2;
  visible: boolean;
}

interface Detection {
  image: Vec3[]; // พิกัด normalized กลับด้านตาม option mirror แล้ว
  world: Vec3[];
  handedness: Handedness;
  score: number;
  center: Vec2;
}

type Listeners = { [K in keyof HandInputEvents]: Set<HandInputEvents[K]> };

export class HandInput {
  readonly options: Required<Omit<HandInputOptions, "smoothing" | "camera" | "gesture" | "pinch">> & {
    smoothing: { minCutoff: number; beta: number; dCutoff: number } | false;
    camera: NonNullable<HandInputOptions["camera"]>;
    gesture: { confirmMs: number; releaseMs: number };
    pinch: { on: number; off: number };
  };

  status: HandInputStatus = "idle";
  /** มือที่มองเห็นในเฟรมล่าสุด */
  hands: readonly TrackedHand[] = [];
  /** อัตราการตรวจจับ (เฟรมต่อวินาที) แบบเฉลี่ยเคลื่อนที่ */
  fps = 0;

  private landmarker: HandLandmarker | null = null;
  private loading: Promise<HandLandmarker> | null = null;
  private video: HTMLVideoElement | null = null;
  private ownedStream: MediaStream | null = null;
  private raf = 0;
  private lastVideoTime = -1;
  private lastTs = 0;
  private tracks: Track[] = [];
  private nextId = 1;
  private disposed = false;
  private runToken = 0;
  private listeners: Listeners = {
    frame: new Set(), handenter: new Set(), handleave: new Set(), gesturechange: new Set(),
    pinchstart: new Set(), pinchend: new Set(), status: new Set(), error: new Set(),
  };

  constructor(opts: HandInputOptions = {}) {
    this.options = {
      numHands: opts.numHands ?? 2,
      delegate: opts.delegate ?? "GPU",
      wasmPath: opts.wasmPath ?? DEFAULT_WASM,
      modelPath: opts.modelPath ?? DEFAULT_MODEL,
      minDetectionConfidence: opts.minDetectionConfidence ?? 0.5,
      minPresenceConfidence: opts.minPresenceConfidence ?? 0.5,
      minTrackingConfidence: opts.minTrackingConfidence ?? 0.5,
      mirror: opts.mirror ?? true,
      swapHandedness: opts.swapHandedness ?? false,
      camera: { width: 640, height: 480, facingMode: "user", ...opts.camera },
      smoothing: opts.smoothing === false
        ? false
        : { minCutoff: 1.2, beta: 12, dCutoff: 1.0, ...opts.smoothing },
      gesture: { confirmMs: 150, releaseMs: 300, ...opts.gesture },
      pinch: { on: 0.3, off: 0.45, ...opts.pinch },
      lostTimeoutMs: opts.lostTimeoutMs ?? 300,
      maxMatchDistance: opts.maxMatchDistance ?? 0.25,
      autoLoop: opts.autoLoop ?? true,
    };
  }

  // ----- events -----------------------------------------------------------

  on<K extends keyof HandInputEvents>(event: K, fn: HandInputEvents[K]): () => void {
    (this.listeners[event] as Set<HandInputEvents[K]>).add(fn);
    return () => this.off(event, fn);
  }

  off<K extends keyof HandInputEvents>(event: K, fn: HandInputEvents[K]) {
    (this.listeners[event] as Set<HandInputEvents[K]>).delete(fn);
  }

  private emit<K extends keyof HandInputEvents>(event: K, ...args: Parameters<HandInputEvents[K]>) {
    for (const fn of this.listeners[event] as Set<(...a: unknown[]) => void>) {
      try { fn(...args); } catch (e) { console.error(`[hand-input] ${event} listener`, e); }
    }
  }

  private setStatus(s: HandInputStatus) {
    if (this.status === s) return;
    this.status = s;
    this.emit("status", s);
  }

  // ----- lifecycle --------------------------------------------------------

  /** โหลดโมเดลล่วงหน้าได้ (เช่นตอนหน้า loading) แล้ว start() จะเร็วขึ้น */
  load(): Promise<HandLandmarker> {
    if (this.landmarker) return Promise.resolve(this.landmarker);
    if (!this.loading) {
      this.loading = this.createLandmarker().catch((e) => {
        this.loading = null;
        throw e;
      });
    }
    return this.loading;
  }

  private async createLandmarker(): Promise<HandLandmarker> {
    const o = this.options;
    const vision = await FilesetResolver.forVisionTasks(o.wasmPath);
    const make = (delegate: "GPU" | "CPU") =>
      HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: o.modelPath, delegate },
        runningMode: "VIDEO",
        numHands: o.numHands,
        minHandDetectionConfidence: o.minDetectionConfidence,
        minHandPresenceConfidence: o.minPresenceConfidence,
        minTrackingConfidence: o.minTrackingConfidence,
      });
    let lm: HandLandmarker;
    try {
      lm = await make(o.delegate);
    } catch (e) {
      if (o.delegate !== "GPU") throw e;
      console.warn("[hand-input] ใช้ GPU delegate ไม่ได้ เปลี่ยนไปใช้ CPU", e);
      lm = await make("CPU");
    }
    if (this.disposed) {
      lm.close();
      throw new Error("HandInput disposed");
    }
    this.landmarker = lm;
    return lm;
  }

  /**
   * เริ่มตรวจจับมือจาก <video>
   * ถ้า video ยังไม่มี srcObject ฟังก์ชันนี้จะเปิดกล้องให้ และปิดกล้องเองตอน stop()
   */
  async start(video: HTMLVideoElement): Promise<void> {
    if (this.disposed) throw new Error("HandInput disposed");
    this.stop();
    const token = ++this.runToken;
    this.setStatus("loading");
    try {
      if (!video.srcObject) {
        const c = this.options.camera;
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            width: { ideal: c.width },
            height: { ideal: c.height },
            ...(c.deviceId ? { deviceId: { exact: c.deviceId } } : { facingMode: c.facingMode }),
          },
        });
        if (token !== this.runToken) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        this.ownedStream = stream;
        video.srcObject = stream;
      }
      video.muted = true;
      video.playsInline = true;
      await Promise.all([video.play(), this.load()]);
      if (token !== this.runToken) return;
      this.video = video;
      this.lastVideoTime = -1;
      this.setStatus("running");
      if (this.options.autoLoop) {
        const loop = () => {
          if (token !== this.runToken) return;
          this.tick();
          this.raf = requestAnimationFrame(loop);
        };
        this.raf = requestAnimationFrame(loop);
      }
    } catch (e) {
      if (token !== this.runToken) return;
      this.releaseCamera();
      this.setStatus("error");
      this.emit("error", e);
      throw e;
    }
  }

  /** หยุดวน loop และปิดกล้องที่ HandInput เปิดเอง แต่ยังเก็บโมเดลไว้ */
  stop() {
    this.runToken++;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.releaseCamera();
    this.video = null;
    for (const t of this.tracks) if (t.visible) this.emit("handleave", t.hand);
    this.tracks = [];
    this.hands = [];
    if (this.status === "running" || this.status === "loading") this.setStatus("stopped");
  }

  /** stop() แล้วคืนหน่วยความจำของโมเดล WASM/GPU หลังจากนี้ใช้ instance นี้ต่อไม่ได้ */
  dispose() {
    this.stop();
    this.disposed = true;
    this.landmarker?.close();
    this.landmarker = null;
    for (const set of Object.values(this.listeners)) set.clear();
  }

  private releaseCamera() {
    if (!this.ownedStream) return;
    this.ownedStream.getTracks().forEach((t) => t.stop());
    if (this.video && this.video.srcObject === this.ownedStream) this.video.srcObject = null;
    this.ownedStream = null;
  }

  // ----- per frame --------------------------------------------------------

  /**
   * ตรวจจับมือหนึ่งครั้ง ถ้าวิดีโอยังไม่มีเฟรมใหม่จะไม่ทำอะไร
   * ถ้าใช้ autoLoop:false ให้เรียกจาก game loop เอง
   * หมายเหตุ: detectForVideo ทำงานแบบ synchronous และ block main thread ราว 5-20ms
   */
  tick(now: number = performance.now()): readonly TrackedHand[] {
    const v = this.video;
    const lm = this.landmarker;
    if (!v || !lm || v.readyState < 2 || v.currentTime === this.lastVideoTime) return this.hands;
    this.lastVideoTime = v.currentTime;
    const ts = Math.max(this.lastTs + 1, Math.round(now));
    let result: HandLandmarkerResult;
    try {
      result = lm.detectForVideo(v, ts);
    } catch (e) {
      this.emit("error", e);
      return this.hands;
    }
    if (this.lastTs > 0) {
      const inst = 1000 / Math.max(ts - this.lastTs, 1);
      this.fps = this.fps === 0 ? inst : this.fps * 0.9 + inst * 0.1;
    }
    this.lastTs = ts;
    this.ingest(result, ts, v.videoWidth / Math.max(v.videoHeight, 1));
    return this.hands;
  }

  /** ส่งผลลัพธ์ที่ได้จากที่อื่นเข้ามาเอง เช่นจาก Web Worker */
  ingest(result: HandLandmarkerResult, now: number, aspect = 4 / 3) {
    const o = this.options;
    const detections: Detection[] = result.landmarks.map((raw, i) => {
      const image = raw.map((p) => ({ x: o.mirror ? 1 - p.x : p.x, y: p.y, z: p.z }));
      const cat = result.handedness[i]?.[0];
      let label: Handedness = cat?.categoryName === "Left" ? "Left" : "Right";
      if (o.swapHandedness) label = label === "Left" ? "Right" : "Left";
      const c = [0, 5, 9, 17].reduce((a, k) => ({ x: a.x + image[k].x / 4, y: a.y + image[k].y / 4 }), { x: 0, y: 0 });
      return {
        image,
        world: (result.worldLandmarks[i] ?? []).map((p) => ({ x: p.x, y: p.y, z: p.z })),
        handedness: label,
        score: cat?.score ?? 0,
        center: c,
      };
    });

    // จับคู่มือในเฟรมนี้กับ track เดิมแบบ greedy โดยเลือกคู่ที่ใกล้ที่สุดก่อน
    // ถ้าซ้าย/ขวาไม่ตรงกันจะบวกระยะเพิ่มเป็นการลงโทษ
    const alive = this.tracks.filter((t) => now - t.hand.lastSeen <= o.lostTimeoutMs);
    const pairs: { d: number; di: number; ti: number }[] = [];
    detections.forEach((det, di) =>
      alive.forEach((t, ti) => {
        const d = Math.hypot(det.center.x - t.center.x, det.center.y - t.center.y) +
          (det.handedness === t.hand.handedness ? 0 : 0.08);
        if (d <= o.maxMatchDistance) pairs.push({ d, di, ti });
      }),
    );
    pairs.sort((a, b) => a.d - b.d);
    const detToTrack = new Map<number, Track>();
    const usedTracks = new Set<number>();
    for (const { di, ti } of pairs) {
      if (detToTrack.has(di) || usedTracks.has(ti)) continue;
      detToTrack.set(di, alive[ti]);
      usedTracks.add(ti);
    }

    const seen: Track[] = [];
    detections.forEach((det, di) => {
      const track = detToTrack.get(di) ?? this.createTrack(det, now);
      this.updateTrack(track, det, now, aspect);
      seen.push(track);
    });

    // มือที่ไม่เห็นในเฟรมนี้: ส่ง handleave ครั้งเดียว แต่เก็บ track ไว้ก่อนเผื่อจับคู่กลับได้
    for (const t of this.tracks) {
      if (!seen.includes(t) && t.visible) {
        t.visible = false;
        if (t.hand.pinching) {
          t.hand.pinching = false;
          this.emit("pinchend", t.hand);
        }
        if (t.hand.gesture !== null) {
          const prev = t.hand.gesture;
          t.hand.gesture = null;
          t.latch.reset();
          this.emit("gesturechange", t.hand, prev);
        }
        this.emit("handleave", t.hand);
      }
    }
    this.tracks = [...seen, ...alive.filter((t) => !seen.includes(t))];
    this.hands = seen.map((t) => t.hand);
    this.emit("frame", this.hands);
  }

  private createTrack(det: Detection, now: number): Track {
    const s = this.options.smoothing;
    const hand: TrackedHand = {
      id: this.nextId++,
      handedness: det.handedness,
      handednessScore: det.score,
      landmarks: det.image,
      world: det.world,
      cursor: { x: det.image[8].x, y: det.image[8].y },
      pinchPoint: { x: det.image[8].x, y: det.image[8].y },
      gesture: null,
      rawGesture: null,
      pinching: false,
      pinchStrength: 0,
      lastSeen: now,
    };
    const track: Track = {
      hand,
      filters: s ? det.image.map(() => new PointFilter(s.minCutoff, s.beta, s.dCutoff)) : null,
      latch: new GestureLatch<Gesture>(this.options.gesture.confirmMs, this.options.gesture.releaseMs),
      center: det.center,
      visible: false,
    };
    this.tracks.push(track);
    return track;
  }

  private updateTrack(track: Track, det: Detection, now: number, aspect: number) {
    const h = track.hand;
    const o = this.options;

    // ถ้ามือหายไปแล้วกลับมาใน track เดิม ให้ตั้ง filter ใหม่ ไม่งั้นตำแหน่งจะลากมาจากจุดเก่า
    if (!track.visible && track.filters && h.lastSeen !== now) {
      const s = o.smoothing as Exclude<typeof o.smoothing, false>;
      track.filters = det.image.map(() => new PointFilter(s.minCutoff, s.beta, s.dCutoff));
    }

    h.landmarks = track.filters ? det.image.map((p, i) => track.filters![i].filter(p, now)) : det.image;
    h.world = det.world;
    h.handedness = det.handedness;
    h.handednessScore = det.score;
    h.lastSeen = now;
    h.cursor = { x: h.landmarks[8].x, y: h.landmarks[8].y };
    h.pinchPoint = {
      x: (h.landmarks[4].x + h.landmarks[8].x) / 2,
      y: (h.landmarks[4].y + h.landmarks[8].y) / 2,
    };
    track.center = det.center;

    if (!track.visible) {
      track.visible = true;
      this.emit("handenter", h);
    }

    // ท่ามือ: ปรับพิกัดบนภาพตามสัดส่วนภาพก่อน เพื่อให้เทียบระยะและมุมได้ถูกต้อง
    const image2d = det.image.map((p) => ({ x: p.x * aspect, y: p.y }));
    h.rawGesture = det.world.length === 21 ? classifyGesture(det.world, image2d) : classifyPose(image2d);
    const prev = h.gesture;
    h.gesture = track.latch.update(h.rawGesture, now);
    if (h.gesture !== prev) this.emit("gesturechange", h, prev);

    // pinch แบบมี hysteresis: เริ่มเมื่อต่ำกว่า on และปล่อยเมื่อสูงกว่า off
    const ratio = pinchRatio(det.world.length === 21 ? det.world : image2d);
    h.pinchStrength = clamp01((0.8 - ratio) / (0.8 - 0.15));
    if (!h.pinching && ratio < o.pinch.on) {
      h.pinching = true;
      this.emit("pinchstart", h);
    } else if (h.pinching && ratio > o.pinch.off) {
      h.pinching = false;
      this.emit("pinchend", h);
    }
  }
}
