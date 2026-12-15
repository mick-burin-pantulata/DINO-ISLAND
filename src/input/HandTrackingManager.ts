/**
 * HandTrackingManager — Input จากกล้อง
 * ใช้โมดูลเดิมของโปรเจกต์: body-input.ts (MediaPipe Pose) และ hand-input.ts (MediaPipe Hands)
 *  - Pose: เลือก/ล็อกผู้เล่น, ตำแหน่งข้อมือ, ท่า 67, การหยุดนิ่ง
 *  - Hands: แยกท่าแบมือ / กำมือ แล้วจับคู่เข้ากับข้อมือของผู้เล่นที่ล็อกไว้ (รันเฉพาะด่านที่ใช้ ดู needHand)
 * โมเดลรันใน Web Worker (DetectorWorker) แล้วส่งผลเข้า ingest() ของโมดูลเดิม ซึ่งทำ tracking + smoothing ให้
 * ถ้าใช้ worker ไม่ได้ จะ tick() บน main thread แทน โดยสลับกันทีละตัวต่อเฟรม
 */
import { Config } from "../config";
import { damp, urlParams } from "../core/utils";
import { BodyInput, POSE, POSE_MODELS, type TrackedPerson } from "./body-input";
import { DEFAULT_MODEL, HandInput, type TrackedHand } from "./hand-input";
import type { CameraManager } from "./CameraManager";
import { DetectorWorker, FULL, pickDelegate, type Crop, type DetectorKind } from "./DetectorWorker";
import { emptyHand, type HandNeed, type InputSource, type RawFrame, type RawHand, type Vec2 } from "./types";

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
  /** มือข้างที่ต้องรู้ท่า (กำ/แบ) — null = พักตัวจับมือไว้ ไม่ให้แย่งเครื่อง */
  needHand: HandNeed = null;
  private locking = false;
  private lastFrame: RawFrame | null = null;
  /** worker ของแต่ละตัวตรวจจับ (null = รันบน main thread) */
  private workers: Record<DetectorKind, DetectorWorker | null> = { pose: null, hands: null };
  private models: Promise<void> | null = null;
  private stats: Record<DetectorKind, { t: number; fps: number; fresh: boolean }> = {
    pose: { t: 0, fps: 0, fresh: false },
    hands: { t: 0, fps: 0, fresh: false },
  };
  /** รันบน main thread: ตัวที่เพิ่งรัน และภาพล่าสุดที่แต่ละตัวตรวจไปแล้ว */
  private mainLast: DetectorKind = "hands";
  private mainSeen: Record<DetectorKind, number> = { pose: -1, hands: -1 };
  /** ความกว้างไหล่ที่เฉลี่ยแล้ว ของผู้เล่น scaleId */
  private scale = 0;
  private scaleId = -1;
  private scaleAt = 0;
  private wristOn: [boolean, boolean] = [false, false];
  /** ตามผู้เล่นคนเดียวอยู่ (เร็วกว่า) / เห็นคนเดียวมาตั้งแต่เมื่อไร / กลับมาค้นหาหลายคนเมื่อไร */
  private solo = false;
  private aloneSince = Infinity;
  private multiSince = -Infinity;
  private playerAt = 0;
  /** สี่เหลี่ยมรอบมือ [ซ้าย, ขวา] ที่ส่งให้ตัวจับมือ (null = ไม่เห็นผู้เล่น) */
  private handCrops: [Crop, Crop] | null = null;

  constructor(private camera: CameraManager) {}

  /** ขั้นที่กำลังทำ (ใช้แสดงใน Debug / ข้อความ error) */
  step = "";

  async start() {
    if (this.status === "running") return;
    this.status = "loading";
    this.step = "loading";
    this.error = null;
    // เปิดกล้องและโหลดโมเดลไปพร้อมกัน (รอให้จบทั้งคู่ก่อน ถ้าโมเดลล้มจะได้ปิดกล้องได้แน่นอน)
    this.models ??= this.loadModels();
    const [cam, models] = await Promise.allSettled([this.camera.start(), this.models]);
    try {
      if (models.status === "rejected") this.models = null;
      if (cam.status === "rejected") { this.step = "camera"; throw cam.reason; }
      if (models.status === "rejected") { this.step = "model"; throw models.reason; }
      this.step = "start";
      if (!this.workers.pose) await this.body.start(cam.value);
      if (!this.workers.hands) await this.hands.start(cam.value);
      this.stats.pose.t = performance.now();
      this.status = "running";
      this.step = "";
    } catch (e) {
      this.status = "error";
      this.error = e;
      this.camera.stop();
      throw e;
    }
  }

  private async loadModels() {
    const cfg = Config.input, d = cfg.detect;
    const [wasmLocal, handLocal, poseLocal] = await Promise.all([
      exists(`${cfg.wasmPath}/vision_wasm_module_internal.js`), exists(cfg.handModel), exists(cfg.poseModel),
    ]);
    // ใช้ URL เต็ม เพราะ path ใน worker ไม่ได้อิงจากหน้าเว็บ
    const full = (u: string) => new URL(u, document.baseURI).href;
    const wasmPath = full(wasmLocal ? cfg.wasmPath : cfg.wasmFallback);
    const poseModel = full(poseLocal ? cfg.poseModel : POSE_MODELS.lite);
    const handModel = full(handLocal ? cfg.handModel : DEFAULT_MODEL);
    const asked = urlParams.get("delegate")?.toUpperCase();
    const wanted = asked === "GPU" || asked === "CPU" ? asked : d.delegate;
    const delegate = wanted === "auto" ? pickDelegate() : wanted;
    const poseConfidence = 0.5, handConfidence = 0.4;

    this.body = new BodyInput({
      maxPeople: d.maxPeople, modelPath: poseModel, wasmPath, delegate, autoLoop: false, lostTimeoutMs: 1500,
      minDetectionConfidence: poseConfidence, smoothing: cfg.smoothing,
    });
    this.hands = new HandInput({ numHands: d.mainThreadHands, modelPath: handModel, wasmPath, delegate, autoLoop: false, minDetectionConfidence: handConfidence });
    this.body.on("frame", () => this.arrived("pose"));
    this.hands.on("frame", () => this.arrived("hands"));

    const spawn = async (kind: DetectorKind, modelPath: string, max: number, minDetectionConfidence: number, onResult: (r: any, t: number) => void) => {
      if (!d.useWorker || urlParams.get("worker") === "0" || !DetectorWorker.supported) return null;
      let w: DetectorWorker | null = null;
      try {
        w = new DetectorWorker({ kind, modelPath, wasmPath, delegate, max, minDetectionConfidence }, onResult);
        await w.ready;
        return w;
      } catch (e) {
        console.warn(`[input] ใช้ worker (${kind}) ไม่ได้ รันบน main thread แทน`, e);
        w?.dispose();
        return null;
      }
    };
    const [pose, hands] = await Promise.all([
      spawn("pose", poseModel, d.maxPeople, poseConfidence, (r, t) => { this.resultAt = t; this.body.ingest(r, t); }),
      spawn("hands", handModel, d.handsPerCrop[delegate], handConfidence, (r, t) => {
        if (this.needHand === null) return; // ผลที่ค้างมาหลังปิดตัวจับมือ
        this.resultAt = t;
        this.hands.ingest(r, t, this.camera.aspect);
      }),
    ]);
    try {
      // ตัวที่ไม่มี worker โหลดทีละตัว: ตัวโหลด WASM ของ MediaPipe ไม่ปลอดภัยถ้าเริ่มพร้อมกันสองงานใน thread เดียว
      if (!pose) await this.body.load();
      if (!hands) await this.hands.load();
    } catch (e) {
      pose?.dispose();
      hands?.dispose();
      throw e;
    }
    this.workers = { pose, hands };
  }

  /** เวลาของภาพที่กำลังส่งเข้า ingest() */
  private resultAt = 0;

  /** มีผลตรวจจับชุดใหม่ */
  private arrived(kind: DetectorKind) {
    const s = this.stats[kind];
    const gap = this.resultAt - s.t;
    if (gap > 1 && gap < 1000) s.fps = s.fps === 0 ? 1000 / gap : s.fps * 0.9 + (1000 / gap) * 0.1;
    s.t = this.resultAt;
    s.fresh = true;
  }

  /** ส่งภาพล่าสุดไปตรวจจับ */
  private pump(now: number) {
    const video = this.camera.video;
    const d = Config.input.detect;
    if (this.needHand === null && this.hands.hands.length) this.hands.ingest({ landmarks: [], worldLandmarks: [], handedness: [], handednesses: [] }, now);
    const shot = this.camera.latest;
    let ranOnMain = false;
    for (const kind of this.mainLast === "hands" ? (["pose", "hands"] as const) : (["hands", "pose"] as const)) {
      if (kind === "hands" && this.needHand === null) continue;
      const w = this.workers[kind];
      if (w && kind === "pose") {
        w.submit(video, shot, { max: this.solo ? 1 : d.maxPeople, crop: FULL, w: d.poseWidth, h: Math.round(d.poseWidth / this.camera.aspect) });
      } else if (w) {
        if (this.handCrops) w.submit(video, shot, { max: d.handsPerCrop[w.delegate], crop: this.handCrops[this.needHand!], w: d.handSize, h: d.handSize });
      } else if (!ranOnMain && this.mainSeen[kind] !== shot.id) {
        // main thread: ทำทีละตัวต่อเฟรมภาพ ไม่ให้สองตัวบล็อกเฟรมเดียวกัน
        ranOnMain = true;
        this.mainLast = kind;
        this.mainSeen[kind] = shot.id;
        this.resultAt = shot.t;
        if (kind === "pose") this.body.tick(shot.t);
        else this.hands.tick(shot.t);
      }
    }
  }

  stop() {
    this.workers.pose?.reset();
    this.workers.hands?.reset();
    this.body?.stop();
    this.hands?.stop();
    this.camera.stop();
    this.status = "idle";
    this.lastFrame = null;
    this.resetLock();
  }

  private describe() {
    const one = (kind: DetectorKind, label: string) => {
      const w = this.workers[kind];
      return `${label} ${this.stats[kind].fps.toFixed(0)}fps ${w ? `${w.ms.toFixed(0)}ms worker/${w.delegate}` : "main thread"}`;
    };
    return `${one("pose", "ร่างกาย")} · ${this.needHand !== null ? one("hands", "มือ") : "มือ ปิด (ด่านนี้ไม่ใช้)"}`;
  }

  resetLock() {
    this.lockedId = null;
    this.locking = false;
    this.solo = false;
    this.aloneSince = Infinity;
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
    this.pump(now);
    const { pose, hands: handStat } = this.stats;
    const cfg = Config.input;
    const stale = now - pose.t > cfg.detect.staleMs;
    // ยังไม่มีผลใหม่ → ใช้ผลเดิม
    if (!pose.fresh && !handStat.fresh && !stale && this.lastFrame) {
      return { ...this.lastFrame, time: now, sample: { t: pose.t, pose: false, hands: false } };
    }
    const sample = { t: pose.t, pose: pose.fresh, hands: handStat.fresh };
    pose.fresh = handStat.fresh = false;
    const people = stale ? [] : this.body.people;
    const handList = this.hands.hands;

    // ----- Player Tracking: ล็อก ID เดิมไว้ตลอดรอบ -----
    let player: TrackedPerson | null = null;
    if (this.lockedId !== null) {
      player = people.find((p) => p.id === this.lockedId) ?? null;
      // ถ้าคนเดิมหลุด track ไป (id ใหม่) ให้รับกลับเฉพาะคนที่มายืนในโซนกลางจอ
      // (โหมดตามคนเดียวอาจไปเจอคนอื่นแทน ต้องกลับไปมองหลายคนก่อน เผื่อคนเดิมยังอยู่)
      if (sample.pose) this.updateSolo(player, people.length, pose.t);
      if (!player && !this.solo && pose.t - this.multiSince > 300) {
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
      this.handCrops = null;
      frame = {
        time: now, sample, present: false, inZone: false, armsUp: false, hands: [emptyHand(), emptyHand()],
        wristDiff: null, motionPoints: null,
        debug: { trackingId: this.lockedId, people: people.length, detectFps: pose.fps, detectors: this.describe(), hands: handList.map((h) => h.landmarks) },
      };
    } else {
      const L = player.landmarks;
      const ls = L[POSE.LEFT_SHOULDER], rs = L[POSE.RIGHT_SHOULDER];
      const sc = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
      // ความกว้างไหล่ (หน่วยความสูงภาพ) ใช้ normalize ทุกระยะ
      const sw = this.bodyScale(player.id, Math.max(0.02, Math.hypot((ls.x - rs.x) * aspect, ls.y - rs.y)), pose.t);

      const toScreen = (p: Vec2): Vec2 => ({
        x: 0.5 + ((p.x - sc.x) * aspect) / (sw * cfg.reachX),
        y: 0.5 + (p.y - sc.y - cfg.reachCenterY * sw) / (sw * cfg.reachY),
      });

      const makeHand = (i: 0 | 1, wristIdx: number, indexIdx: number): RawHand => {
        const w = L[wristIdx], ix = L[indexIdx];
        const visible = this.wristOn[i] = w.visibility > (this.wristOn[i] ? cfg.wristVisibility.off : cfg.wristVisibility.on);
        const palm = { x: (w.x + ix.x) / 2, y: (w.y + ix.y) / 2 };
        const s = toScreen(palm);
        return { visible, x: s.x, y: s.y, gesture: this.matchGesture(handList, w) };
      };
      const left = makeHand(0, POSE.LEFT_WRIST, POSE.LEFT_INDEX);
      const right = makeHand(1, POSE.RIGHT_WRIST, POSE.RIGHT_INDEX);
      const lw = L[POSE.LEFT_WRIST], rw = L[POSE.RIGHT_WRIST];
      this.handCrops = [this.cropAround(L[POSE.LEFT_INDEX], sw, aspect), this.cropAround(L[POSE.RIGHT_INDEX], sw, aspect)];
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
        sample,
        present: true,
        inZone: this.inZone(player),
        armsUp,
        hands: [left, right],
        wristDiff,
        motionPoints,
        debug: {
          trackingId: this.lockedId ?? player.id,
          people: people.length,
          detectFps: pose.fps,
          detectors: this.describe(),
          pose: L.map((p) => ({ x: p.x, y: p.y, v: p.visibility })),
          hands: handList.map((h) => h.landmarks),
        },
      };
    }
    this.lastFrame = frame;
    return frame;
  }

  /**
   * เห็นผู้เล่นคนเดียวต่อเนื่อง → ตามคนเดียว, ผู้เล่นหลุดหรือไปเจอคนอื่นแทน → กลับไปค้นหาหลายคน
   * ใช้เฉพาะโหมด CPU: บน GPU การเปลี่ยนจำนวนคนต้องสร้างโมเดลใหม่ (ค้างเป็นวินาที) และ 3 คนก็เร็วพออยู่แล้ว
   */
  private updateSolo(player: TrackedPerson | null, count: number, t: number) {
    if (this.workers.pose?.delegate !== "CPU") return;
    const d = Config.input.detect;
    if (player) this.playerAt = t;
    if (this.solo) {
      if (player || (count === 0 && t - this.playerAt < d.soloLostMs)) return;
      this.solo = false;
      this.multiSince = t;
      this.aloneSince = Infinity;
    } else if (!player || count > 1) this.aloneSince = Infinity;
    else if (this.aloneSince === Infinity) this.aloneSince = t;
    else if (t - this.aloneSince >= d.soloAfterMs) this.solo = true;
  }

  /** สี่เหลี่ยมจัตุรัสรอบมือ (พิกัดภาพกล้องจริง ซึ่งกลับซ้ายขวากับ landmark) */
  private cropAround(hand: Vec2, sw: number, aspect: number): Crop {
    const r = sw * Config.input.detect.handCrop;
    return { x: 1 - hand.x - r / aspect, y: hand.y - r, w: (2 * r) / aspect, h: 2 * r };
  }

  /** ความกว้างไหล่เฉลี่ยตามเวลา เริ่มใหม่เมื่อเปลี่ยนคนหรือหายไปนาน */
  private bodyScale(id: number, sw: number, t: number) {
    const dt = (t - this.scaleAt) / 1000;
    this.scale = id !== this.scaleId || dt > 1 ? sw : damp(this.scale, sw, 1 / Config.input.bodyScaleSmoothSec, dt);
    this.scaleId = id;
    this.scaleAt = t;
    return this.scale;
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
