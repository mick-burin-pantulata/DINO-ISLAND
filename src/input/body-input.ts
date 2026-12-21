/**
 * body-input.ts
 * ใช้ทั้งตัวเป็น input สำหรับเกมบนเว็บ รองรับ 1-5 คน ทำงานบน MediaPipe Pose Landmarker (@mediapipe/tasks-vision)
 *
 * สิ่งที่ได้ต่อคน:
 *  - id ที่คงที่ข้ามเฟรม และ slot ผู้เล่น (0..maxPeople-1) ที่คงที่ตลอดที่คนนั้นยังอยู่ในจอ
 *  - landmark 33 จุดที่ผ่าน One Euro filter แล้ว (ดูชื่อจุดได้ที่ POSE)
 *  - bbox, center (กลางลำตัว), velocity ของ center (หน่วย normalized ต่อวินาที)
 *  - event: frame, personenter, personleave, status, error
 *
 * เปลี่ยนจำนวนคนได้ระหว่างเล่นด้วย setMaxPeople(n) โดยไม่ต้องโหลดโมเดลใหม่
 *
 *   const body = new BodyInput({ maxPeople: 3, model: "lite" });
 *   body.on("personenter", (p) => spawnPlayer(p.slot));
 *   body.on("frame", (people) => people.forEach((p) => movePlayer(p.slot, p.center)));
 *   await body.start(videoEl);
 *
 * ข้อจำกัดของ MediaPipe Pose ที่ควรรู้:
 *  - ยิ่งมีคนมาก ยิ่งช้าลง เพราะต้องรันโมเดล landmark แยกทีละคน
 *  - ตัวตรวจจับคนอาศัยใบหน้าช่วย ถ้าคนหันหลังหรือยืนซ้อนกันจะหลุดง่าย
 *  - ถ้าคนเดินตัดกันเร็ว id อาจสลับกันได้ ฝั่งเกมควรรับมือกับกรณีนี้ด้วย
 */
import { FilesetResolver, PoseLandmarker, type PoseLandmarkerResult } from "@mediapipe/tasks-vision";
import { DEFAULT_WASM, OneEuroFilter, type Vec2 } from "./hand-input";

export { toScreen } from "./hand-input";

export const POSE_MODELS = {
  lite: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
  full: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task",
  heavy: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task",
} as const;

/** index ของ landmark 33 จุด (left/right หมายถึงข้างของผู้เล่นเอง) */
export const POSE = {
  NOSE: 0, LEFT_EYE: 2, RIGHT_EYE: 5, LEFT_EAR: 7, RIGHT_EAR: 8,
  LEFT_SHOULDER: 11, RIGHT_SHOULDER: 12, LEFT_ELBOW: 13, RIGHT_ELBOW: 14,
  LEFT_WRIST: 15, RIGHT_WRIST: 16, LEFT_INDEX: 19, RIGHT_INDEX: 20,
  LEFT_HIP: 23, RIGHT_HIP: 24, LEFT_KNEE: 25, RIGHT_KNEE: 26,
  LEFT_ANKLE: 27, RIGHT_ANKLE: 28, LEFT_FOOT: 31, RIGHT_FOOT: 32,
} as const;

/** คู่ของจุดที่ใช้ลากเส้นโครงกระดูก */
export const POSE_BONES: readonly [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 31], [24, 26], [26, 28], [28, 32], [0, 11], [0, 12],
];

export interface BodyPoint { x: number; y: number; z: number; visibility: number }

export interface TrackedPerson {
  readonly id: number;
  /** ช่องผู้เล่น 0..maxPeople-1 ใช้จับคู่กับตัวละครในเกม (ช่องที่ว่างเลขต่ำสุดจะถูกใช้ก่อน) */
  slot: number;
  /** 33 จุดที่ smooth แล้ว พิกัด normalized 0..1 (กลับด้านแบบกระจกถ้า mirror=true) */
  landmarks: BodyPoint[];
  /** 33 จุดดิบหน่วยเมตร จุดศูนย์กลางอยู่ที่สะโพก */
  world: BodyPoint[];
  bbox: { x: number; y: number; w: number; h: number };
  /** กลางลำตัว (ค่าเฉลี่ยของไหล่กับสะโพก) */
  center: Vec2;
  /** ความเร็วของ center (normalized ต่อวินาที) ใช้ตรวจการกระโดดหรือการเหวี่ยงตัว */
  velocity: Vec2;
  /** ค่าเฉลี่ย visibility ของจุดลำตัว 0..1 */
  confidence: number;
  lastSeen: number;
}

export type BodyInputStatus = "idle" | "loading" | "running" | "stopped" | "error";

export interface BodyInputOptions {
  /** จำนวนคนสูงสุด 1-5 (ค่าเริ่มต้น 2) */
  maxPeople?: number;
  /** lite = เร็วสุด, full = สมดุล, heavy = แม่นสุดแต่ช้า (ถ้าเล่นหลายคนแนะนำ lite) */
  model?: keyof typeof POSE_MODELS;
  modelPath?: string;
  wasmPath?: string;
  delegate?: "GPU" | "CPU";
  minDetectionConfidence?: number;
  minPresenceConfidence?: number;
  minTrackingConfidence?: number;
  mirror?: boolean;
  camera?: { width?: number; height?: number; facingMode?: string; deviceId?: string };
  smoothing?: { minCutoff?: number; beta?: number; dCutoff?: number } | false;
  /** เก็บ track ของคนที่หายไปไว้นานเท่าไรเพื่อรอจับคู่กลับ (ms) ตัวคนหลุดบ่อยกว่ามือ จึงตั้งค่าเริ่มต้นไว้นานกว่า */
  lostTimeoutMs?: number;
  /** ระยะสูงสุดของ center (normalized) ที่ยังนับว่าเป็นคนเดิม */
  maxMatchDistance?: number;
  autoLoop?: boolean;
}

export interface BodyInputEvents {
  frame: (people: readonly TrackedPerson[]) => void;
  personenter: (person: TrackedPerson) => void;
  personleave: (person: TrackedPerson) => void;
  status: (status: BodyInputStatus) => void;
  error: (error: unknown) => void;
}

// ---------------------------------------------------------------------------
// ฟังก์ชันช่วยตรวจท่าทาง
// ---------------------------------------------------------------------------

const vis = (p: BodyPoint, min: number) => p.visibility >= min;

/** ยกมือขึ้นสูงกว่าจมูก (side = ข้างของผู้เล่น) */
export function isHandRaised(
  p: TrackedPerson,
  side: "left" | "right" | "any" | "both" = "any",
  minVisibility = 0.5,
): boolean {
  const nose = p.landmarks[POSE.NOSE];
  const up = (w: BodyPoint) => vis(w, minVisibility) && vis(nose, minVisibility) && w.y < nose.y;
  const l = up(p.landmarks[POSE.LEFT_WRIST]);
  const r = up(p.landmarks[POSE.RIGHT_WRIST]);
  return side === "left" ? l : side === "right" ? r : side === "both" ? l && r : l || r;
}

/** กางแขนออกด้านข้าง: ข้อมือทั้งสองข้างอยู่ห่างกันเกิน 2.2 เท่าของความกว้างไหล่ */
export function isArmsSpread(p: TrackedPerson, minVisibility = 0.5): boolean {
  const L = p.landmarks;
  const pts = [L[POSE.LEFT_SHOULDER], L[POSE.RIGHT_SHOULDER], L[POSE.LEFT_WRIST], L[POSE.RIGHT_WRIST]];
  if (!pts.every((q) => vis(q, minVisibility))) return false;
  const shoulder = Math.abs(pts[0].x - pts[1].x);
  return shoulder > 1e-3 && Math.abs(pts[2].x - pts[3].x) > shoulder * 2.2;
}

/** ตัวกำลังเคลื่อนขึ้นเร็ว (ใช้ตรวจการกระโดด) threshold เป็นจำนวนความสูงลำตัวต่อวินาที */
export function isMovingUp(p: TrackedPerson, threshold = 1.5): boolean {
  const L = p.landmarks;
  const torso = Math.abs((L[POSE.LEFT_HIP].y + L[POSE.RIGHT_HIP].y) / 2 -
    (L[POSE.LEFT_SHOULDER].y + L[POSE.RIGHT_SHOULDER].y) / 2);
  return torso > 1e-3 && -p.velocity.y / torso > threshold;
}

// ---------------------------------------------------------------------------
// BodyInput
// ---------------------------------------------------------------------------

const TORSO = [POSE.LEFT_SHOULDER, POSE.RIGHT_SHOULDER, POSE.LEFT_HIP, POSE.RIGHT_HIP];

interface Detection {
  image: BodyPoint[];
  world: BodyPoint[];
  bbox: TrackedPerson["bbox"];
  center: Vec2;
  confidence: number;
}

interface Track {
  person: TrackedPerson;
  filters: OneEuroFilter[] | null; // 33 * 3
  rawCenter: Vec2;
  visible: boolean;
}

type Listeners = { [K in keyof BodyInputEvents]: Set<BodyInputEvents[K]> };

const clampPeople = (n: number) => Math.min(5, Math.max(1, Math.round(n)));

function iou(a: TrackedPerson["bbox"], b: TrackedPerson["bbox"]) {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

export class BodyInput {
  readonly options: {
    maxPeople: number; modelPath: string; wasmPath: string; delegate: "GPU" | "CPU";
    minDetectionConfidence: number; minPresenceConfidence: number; minTrackingConfidence: number;
    mirror: boolean; camera: NonNullable<BodyInputOptions["camera"]>;
    smoothing: { minCutoff: number; beta: number; dCutoff: number } | false;
    lostTimeoutMs: number; maxMatchDistance: number; autoLoop: boolean;
  };

  status: BodyInputStatus = "idle";
  people: readonly TrackedPerson[] = [];
  fps = 0;

  private landmarker: PoseLandmarker | null = null;
  private loading: Promise<PoseLandmarker> | null = null;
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
    frame: new Set(), personenter: new Set(), personleave: new Set(), status: new Set(), error: new Set(),
  };

  constructor(opts: BodyInputOptions = {}) {
    this.options = {
      maxPeople: clampPeople(opts.maxPeople ?? 2),
      modelPath: opts.modelPath ?? POSE_MODELS[opts.model ?? "lite"],
      wasmPath: opts.wasmPath ?? DEFAULT_WASM,
      delegate: opts.delegate ?? "GPU",
      minDetectionConfidence: opts.minDetectionConfidence ?? 0.5,
      minPresenceConfidence: opts.minPresenceConfidence ?? 0.5,
      minTrackingConfidence: opts.minTrackingConfidence ?? 0.5,
      mirror: opts.mirror ?? true,
      camera: { width: 1280, height: 720, facingMode: "user", ...opts.camera },
      smoothing: opts.smoothing === false ? false : { minCutoff: 1.0, beta: 8, dCutoff: 1.0, ...opts.smoothing },
      lostTimeoutMs: opts.lostTimeoutMs ?? 800,
      maxMatchDistance: opts.maxMatchDistance ?? 0.2,
      autoLoop: opts.autoLoop ?? true,
    };
  }

  // ----- events -----------------------------------------------------------

  on<K extends keyof BodyInputEvents>(event: K, fn: BodyInputEvents[K]): () => void {
    (this.listeners[event] as Set<BodyInputEvents[K]>).add(fn);
    return () => (this.listeners[event] as Set<BodyInputEvents[K]>).delete(fn);
  }

  private emit<K extends keyof BodyInputEvents>(event: K, ...args: Parameters<BodyInputEvents[K]>) {
    for (const fn of this.listeners[event] as Set<(...a: unknown[]) => void>) {
      try { fn(...args); } catch (e) { console.error(`[body-input] ${event} listener`, e); }
    }
  }

  private setStatus(s: BodyInputStatus) {
    if (this.status !== s) { this.status = s; this.emit("status", s); }
  }

  // ----- runtime config ---------------------------------------------------

  /** เปลี่ยนจำนวนคนสูงสุด (1-5) ระหว่างเล่นได้เลย ไม่ต้องโหลดโมเดลใหม่ */
  async setMaxPeople(n: number): Promise<void> {
    const v = clampPeople(n);
    this.options.maxPeople = v;
    await this.landmarker?.setOptions({ numPoses: v });
    // คนที่ได้ slot เกินจำนวนใหม่จะถูกตัดออก
    for (const t of this.tracks) {
      if (t.person.slot >= v) {
        if (t.visible) this.emit("personleave", t.person);
        t.person.lastSeen = -Infinity;
        t.visible = false;
      }
    }
    this.tracks = this.tracks.filter((t) => t.person.slot < v);
    this.people = this.people.filter((p) => p.slot < v);
  }

  // ----- lifecycle --------------------------------------------------------

  load(): Promise<PoseLandmarker> {
    if (this.landmarker) return Promise.resolve(this.landmarker);
    if (!this.loading) {
      this.loading = this.createLandmarker().catch((e) => { this.loading = null; throw e; });
    }
    return this.loading;
  }

  private async createLandmarker(): Promise<PoseLandmarker> {
    const o = this.options;
    const vision = await FilesetResolver.forVisionTasks(o.wasmPath);
    const make = (delegate: "GPU" | "CPU") =>
      PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: o.modelPath, delegate },
        runningMode: "VIDEO",
        numPoses: o.maxPeople,
        minPoseDetectionConfidence: o.minDetectionConfidence,
        minPosePresenceConfidence: o.minPresenceConfidence,
        minTrackingConfidence: o.minTrackingConfidence,
        outputSegmentationMasks: false,
      });
    let lm: PoseLandmarker;
    try {
      lm = await make(o.delegate);
    } catch (e) {
      if (o.delegate !== "GPU") throw e;
      console.warn("[body-input] ใช้ GPU delegate ไม่ได้ เปลี่ยนไปใช้ CPU", e);
      lm = await make("CPU");
    }
    if (this.disposed) { lm.close(); throw new Error("BodyInput disposed"); }
    this.landmarker = lm;
    return lm;
  }

  async start(video: HTMLVideoElement): Promise<void> {
    if (this.disposed) throw new Error("BodyInput disposed");
    this.stop();
    const token = ++this.runToken;
    this.setStatus("loading");
    try {
      if (!video.srcObject) {
        const c = this.options.camera;
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            width: { ideal: c.width }, height: { ideal: c.height },
            ...(c.deviceId ? { deviceId: { exact: c.deviceId } } : { facingMode: c.facingMode }),
          },
        });
        if (token !== this.runToken) { stream.getTracks().forEach((t) => t.stop()); return; }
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

  stop() {
    this.runToken++;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.releaseCamera();
    this.video = null;
    for (const t of this.tracks) if (t.visible) this.emit("personleave", t.person);
    this.tracks = [];
    this.people = [];
    if (this.status === "running" || this.status === "loading") this.setStatus("stopped");
  }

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

  tick(now: number = performance.now()): readonly TrackedPerson[] {
    const v = this.video, lm = this.landmarker;
    if (!v || !lm || v.readyState < 2 || v.currentTime === this.lastVideoTime) return this.people;
    this.lastVideoTime = v.currentTime;
    const ts = Math.max(this.lastTs + 1, Math.round(now));
    let result: PoseLandmarkerResult;
    try {
      result = lm.detectForVideo(v, ts);
    } catch (e) {
      this.emit("error", e);
      return this.people;
    }
    if (this.lastTs > 0) {
      const inst = 1000 / Math.max(ts - this.lastTs, 1);
      this.fps = this.fps === 0 ? inst : this.fps * 0.9 + inst * 0.1;
    }
    this.lastTs = ts;
    this.ingest(result, ts);
    return this.people;
  }

  /** ส่งผลลัพธ์ที่ได้จากที่อื่นเข้ามาเอง เช่นจาก Web Worker */
  ingest(result: Pick<PoseLandmarkerResult, "landmarks" | "worldLandmarks">, now: number) {
    const o = this.options;
    const detections: Detection[] = result.landmarks.slice(0, o.maxPeople).map((raw, i) => {
      const image = raw.map((p) => ({
        x: o.mirror ? 1 - p.x : p.x, y: p.y, z: p.z, visibility: p.visibility ?? 1,
      }));
      const world = (result.worldLandmarks[i] ?? []).map((p) => ({
        x: p.x, y: p.y, z: p.z, visibility: p.visibility ?? 1,
      }));
      const seen = image.filter((p) => p.visibility > 0.5);
      const src = seen.length >= 4 ? seen : image;
      const xs = src.map((p) => p.x), ys = src.map((p) => p.y);
      const bx = Math.min(...xs), by = Math.min(...ys);
      const bbox = { x: bx, y: by, w: Math.max(...xs) - bx, h: Math.max(...ys) - by };
      const torso = TORSO.map((k) => image[k]);
      const center = torso.reduce((a, p) => ({ x: a.x + p.x / 4, y: a.y + p.y / 4 }), { x: 0, y: 0 });
      const confidence = torso.reduce((a, p) => a + p.visibility, 0) / 4;
      return { image, world, bbox, center, confidence };
    });

    // จับคู่กับ track เดิมแบบ greedy คิดจากระยะของ center และการซ้อนทับกันของ bbox
    const alive = this.tracks.filter((t) => now - t.person.lastSeen <= o.lostTimeoutMs);
    const pairs: { cost: number; di: number; ti: number }[] = [];
    detections.forEach((d, di) =>
      alive.forEach((t, ti) => {
        const dc = Math.hypot(d.center.x - t.rawCenter.x, d.center.y - t.rawCenter.y);
        const ov = iou(d.bbox, t.person.bbox);
        if (dc <= o.maxMatchDistance || ov > 0.3) pairs.push({ cost: dc + (1 - ov) * 0.5, di, ti });
      }),
    );
    pairs.sort((a, b) => a.cost - b.cost);
    const detToTrack = new Map<number, Track>();
    const used = new Set<number>();
    for (const { di, ti } of pairs) {
      if (detToTrack.has(di) || used.has(ti)) continue;
      detToTrack.set(di, alive[ti]);
      used.add(ti);
    }

    const seen: Track[] = [];
    detections.forEach((d, di) => {
      const track = detToTrack.get(di) ?? this.createTrack(d, now, alive);
      if (!track) return; // slot เต็ม
      this.updateTrack(track, d, now);
      seen.push(track);
    });

    for (const t of this.tracks) {
      if (!seen.includes(t) && t.visible) {
        t.visible = false;
        t.person.velocity = { x: 0, y: 0 };
        this.emit("personleave", t.person);
      }
    }
    this.tracks = [...seen, ...alive.filter((t) => !seen.includes(t))];
    this.people = seen.map((t) => t.person).sort((a, b) => a.slot - b.slot);
    this.emit("frame", this.people);
  }

  private createTrack(d: Detection, now: number, alive: Track[]): Track | null {
    const taken = new Set(alive.map((t) => t.person.slot));
    for (const t of this.tracks) if (t.visible) taken.add(t.person.slot);
    let slot = 0;
    while (taken.has(slot)) slot++;
    if (slot >= this.options.maxPeople) {
      // ไม่มี slot ว่าง ให้ไล่ track ที่หายไปนานที่สุดออกก่อน
      const stale = alive.filter((t) => !t.visible).sort((a, b) => a.person.lastSeen - b.person.lastSeen)[0];
      if (!stale) return null;
      slot = stale.person.slot;
      stale.person.lastSeen = -Infinity;
      this.tracks = this.tracks.filter((t) => t !== stale);
      alive.splice(alive.indexOf(stale), 1);
    }
    const s = this.options.smoothing;
    const track: Track = {
      person: {
        id: this.nextId++, slot, landmarks: d.image, world: d.world, bbox: d.bbox,
        center: d.center, velocity: { x: 0, y: 0 }, confidence: d.confidence, lastSeen: now,
      },
      filters: s ? Array.from({ length: d.image.length * 3 }, () => new OneEuroFilter(s.minCutoff, s.beta, s.dCutoff)) : null,
      rawCenter: d.center,
      visible: false,
    };
    this.tracks.push(track);
    return track;
  }

  private updateTrack(track: Track, d: Detection, now: number) {
    const p = track.person;
    const s = this.options.smoothing;
    // ถ้าคนหายไปแล้วกลับมาใน track เดิม ให้ตั้ง filter ใหม่ ไม่งั้นตำแหน่งจะลากมาจากจุดเก่า
    if (!track.visible && s && p.lastSeen !== now) {
      track.filters = Array.from({ length: d.image.length * 3 }, () => new OneEuroFilter(s.minCutoff, s.beta, s.dCutoff));
    }
    const f = track.filters;
    p.landmarks = f
      ? d.image.map((q, i) => ({
          x: f[i * 3].filter(q.x, now), y: f[i * 3 + 1].filter(q.y, now), z: f[i * 3 + 2].filter(q.z, now),
          visibility: q.visibility,
        }))
      : d.image;

    const prevCenter = p.center;
    const center = TORSO.map((k) => p.landmarks[k])
      .reduce((a, q) => ({ x: a.x + q.x / 4, y: a.y + q.y / 4 }), { x: 0, y: 0 });
    const dt = (now - p.lastSeen) / 1000;
    if (track.visible && dt > 0 && dt < 0.5) {
      const k = 0.5; // ทำให้ความเร็วนิ่งขึ้นอีกชั้น
      p.velocity = {
        x: p.velocity.x * (1 - k) + ((center.x - prevCenter.x) / dt) * k,
        y: p.velocity.y * (1 - k) + ((center.y - prevCenter.y) / dt) * k,
      };
    }
    p.center = center;
    p.world = d.world;
    p.bbox = d.bbox;
    p.confidence = d.confidence;
    p.lastSeen = now;
    track.rawCenter = d.center;
    if (!track.visible) {
      track.visible = true;
      this.emit("personenter", p);
    }
  }
}
