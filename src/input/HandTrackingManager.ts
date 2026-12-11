/**
 * HandTrackingManager — Input จากกล้อง
 * ใช้โมดูลเดิมของโปรเจกต์: body-input.ts (MediaPipe Pose) และ hand-input.ts (MediaPipe Hands)
 *  - Pose: เลือก/ล็อกผู้เล่น, ตำแหน่งข้อมือ, ท่า 67, การหยุดนิ่ง
 *  - Hands: แยกท่าแบมือ / กำมือ แล้วจับคู่เข้ากับข้อมือของผู้เล่นที่ล็อกไว้
 * ทั้งสองตัวใช้ <video> เดียวกันจาก CameraManager และถูก tick จาก game loop (autoLoop:false)
 */
import { Config } from "../config";
import { BodyInput, POSE, type TrackedPerson } from "./body-input";
import { HandInput, type TrackedHand } from "./hand-input";
import type { CameraManager } from "./CameraManager";
import { emptyHand, type InputSource, type RawFrame, type RawHand, type Vec2 } from "./types";

async function exists(url: string) {
  try {
    const r = await fetch(url, { method: "HEAD" });
    return r.ok && !(r.headers.get("content-type") ?? "").includes("text/html");
  } catch {
    return false;
  }
}

export class HandTrackingManager implements InputSource {
  readonly kind = "camera" as const;
  body!: BodyInput;
  hands!: HandInput;
  status: "idle" | "loading" | "running" | "error" = "idle";
  error: unknown = null;
  /** Tracking ID ของผู้เล่นที่ล็อกไว้ตลอดรอบ */
  lockedId: number | null = null;
  private locking = false;
  private lastFrame: RawFrame | null = null;

  constructor(private camera: CameraManager) {}

  /** ขั้นที่กำลังทำ (ใช้แสดงใน Debug / ข้อความ error) */
  step = "";

  async start() {
    if (this.status === "running") return;
    this.status = "loading";
    this.error = null;
    const cfg = Config.input;
    try {
      this.step = "camera";
      const video = await this.camera.start();
      if (!this.body || !this.hands) {
        this.step = "model-files";
        const wasmLocal = await exists(`${cfg.wasmPath}/vision_wasm_internal.js`);
        const wasmPath = wasmLocal ? cfg.wasmPath : cfg.wasmFallback;
        const handModel = (await exists(cfg.handModel)) ? cfg.handModel : undefined;
        const poseModel = (await exists(cfg.poseModel)) ? cfg.poseModel : undefined;
        this.body = new BodyInput({ maxPeople: 3, model: "lite", modelPath: poseModel, wasmPath, autoLoop: false, lostTimeoutMs: 1500 });
        this.hands = new HandInput({ numHands: 4, wasmPath, modelPath: handModel, autoLoop: false, minDetectionConfidence: 0.4 });
        // โหลดโมเดลทีละตัว: ตัวโหลด WASM ของ MediaPipe ไม่ปลอดภัยถ้าเริ่มพร้อมกันสองงาน
        this.step = "pose-model";
        await this.body.load();
        this.step = "hand-model";
        await this.hands.load();
      }
      this.step = "start";
      await this.body.start(video);
      await this.hands.start(video);
      this.status = "running";
      this.step = "";
    } catch (e) {
      this.status = "error";
      this.error = e;
      this.camera.stop();
      throw e;
    }
  }

  stop() {
    this.body?.stop();
    this.hands?.stop();
    this.camera.stop();
    this.status = "idle";
    this.lastFrame = null;
    this.resetLock();
  }

  resetLock() {
    this.lockedId = null;
    this.locking = false;
  }

  /** ล็อกผู้เล่นคนที่ถูกเลือกในเฟรมล่าสุด */
  lockPlayer() {
    this.locking = true;
  }

  private pickCandidate(people: readonly TrackedPerson[]): TrackedPerson | null {
    let best: TrackedPerson | null = null;
    let bestScore = -Infinity;
    for (const p of people) {
      if (p.confidence < 0.4) continue;
      const size = p.bbox.w * p.bbox.h;
      const off = Math.abs(p.center.x - 0.5);
      const score = size * (1 - off * Config.input.centerWeight);
      if (score > bestScore) { bestScore = score; best = p; }
    }
    return best;
  }

  read(now: number): RawFrame {
    if (this.status !== "running") {
      return this.lastFrame ?? {
        time: now, present: false, inZone: false, armsUp: false, hands: [emptyHand(), emptyHand()],
        wristDiff: null, motionPoints: null, debug: { note: `camera ${this.status}` },
      };
    }
    const people = this.body.tick(now);
    const handList = this.hands.tick(now);
    const cfg = Config.input;

    // ----- Player Tracking: ล็อก ID เดิมไว้ตลอดรอบ -----
    let player: TrackedPerson | null = null;
    if (this.lockedId !== null) {
      player = people.find((p) => p.id === this.lockedId) ?? null;
      // ถ้าคนเดิมหลุด track ไป (id ใหม่) ให้รับกลับเฉพาะคนที่มายืนในโซนกลางจอ
      if (!player) {
        const c = this.pickCandidate(people);
        if (c && this.inZone(c)) { player = c; this.lockedId = c.id; }
      }
    } else {
      player = this.pickCandidate(people);
      if (player && this.locking) this.lockedId = player.id;
    }

    const aspect = this.camera.aspect;
    let frame: RawFrame;
    if (!player) {
      frame = {
        time: now, present: false, inZone: false, armsUp: false, hands: [emptyHand(), emptyHand()],
        wristDiff: null, motionPoints: null,
        debug: { trackingId: this.lockedId, people: people.length, detectFps: this.body.fps, hands: handList.map((h) => h.landmarks) },
      };
    } else {
      const L = player.landmarks;
      const ls = L[POSE.LEFT_SHOULDER], rs = L[POSE.RIGHT_SHOULDER];
      const sc = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
      // ความกว้างไหล่ (หน่วยความสูงภาพ) ใช้ normalize ทุกระยะ
      const sw = Math.max(0.02, Math.hypot((ls.x - rs.x) * aspect, ls.y - rs.y));

      const toScreen = (p: Vec2): Vec2 => ({
        x: 0.5 + ((p.x - sc.x) * aspect) / (sw * cfg.reachX),
        y: 0.5 + (p.y - sc.y - cfg.reachCenterY * sw) / (sw * cfg.reachY),
      });

      const makeHand = (wristIdx: number, indexIdx: number): RawHand => {
        const w = L[wristIdx], ix = L[indexIdx];
        const visible = w.visibility > 0.45;
        const palm = { x: (w.x + ix.x) / 2, y: (w.y + ix.y) / 2 };
        const s = toScreen(palm);
        return { visible, x: s.x, y: s.y, gesture: this.matchGesture(handList, w) };
      };
      const left = makeHand(POSE.LEFT_WRIST, POSE.LEFT_INDEX);
      const right = makeHand(POSE.RIGHT_WRIST, POSE.RIGHT_INDEX);
      const lw = L[POSE.LEFT_WRIST], rw = L[POSE.RIGHT_WRIST];
      const wristDiff = lw.visibility > 0.4 && rw.visibility > 0.4 ? (lw.y - rw.y) / sw : null;
      const motionIdx = [POSE.LEFT_WRIST, POSE.RIGHT_WRIST, POSE.LEFT_ELBOW, POSE.RIGHT_ELBOW, POSE.LEFT_SHOULDER, POSE.RIGHT_SHOULDER];
      const motionPoints = motionIdx.map((i) => ({ x: (L[i].x * aspect) / sw, y: L[i].y / sw }));
      // ท่าเริ่มเกม: ข้อมือทั้งสองข้างสูงกว่าจมูก (เหนือหัว)
      const nose = L[POSE.NOSE];
      const above = cfg.startPose.wristAboveNose * sw;
      const up = (w: typeof lw) => w.visibility > 0.4 && w.y < nose.y - above;
      const armsUp = nose.visibility > 0.4 && up(lw) && up(rw);

      frame = {
        time: now,
        source: "camera",
        present: true,
        inZone: this.inZone(player),
        armsUp,
        hands: [left, right],
        wristDiff,
        motionPoints,
        debug: {
          trackingId: this.lockedId ?? player.id,
          people: people.length,
          detectFps: this.body.fps,
          pose: L.map((p) => ({ x: p.x, y: p.y, v: p.visibility })),
          hands: handList.map((h) => h.landmarks),
        },
      };
    }
    this.lastFrame = frame;
    return frame;
  }

  private inZone(p: TrackedPerson) {
    const z = Config.input.zone;
    return p.center.x >= z.minX && p.center.x <= z.maxX && p.bbox.h >= z.minBodyHeight;
  }

  /** หา gesture จาก Hand Landmarker ของมือที่อยู่ใกล้ข้อมือ Pose ที่สุด */
  private matchGesture(list: readonly TrackedHand[], wrist: Vec2): RawHand["gesture"] {
    let best: TrackedHand | null = null;
    let bestD = Config.input.handToWristMaxDist;
    for (const h of list) {
      const d = Math.hypot(h.landmarks[0].x - wrist.x, h.landmarks[0].y - wrist.y);
      if (d < bestD) { bestD = d; best = h; }
    }
    if (!best) return null;
    // ใช้ rawGesture สำหรับกำมือ เพราะ GestureRecognizer มีตัวกรอง 2 เฟรม + cooldown อยู่แล้ว
    const g = best.rawGesture ?? best.gesture;
    if (g === "fist") return "fist";
    if (g === "open_palm") return "open";
    return null;
  }
}
