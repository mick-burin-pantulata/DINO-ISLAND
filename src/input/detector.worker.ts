/**
 * detector.worker — รัน MediaPipe (ร่างกาย หรือ มือ อย่างละ 1 worker) นอก main thread
 * detectForVideo บล็อก thread ที่เรียกหลายสิบ ms ถ้าอยู่ใน game loop ภาพจะกระตุกทุกครั้งที่กล้องมีภาพใหม่
 * ฝั่งเกมคุยกับไฟล์นี้ผ่าน DetectorWorker.ts เท่านั้น
 */
import { FilesetResolver, HandLandmarker, PoseLandmarker } from "@mediapipe/tasks-vision";
import type { DetectorFrame, DetectorInit, DetectorReply, DetectorRequest } from "./DetectorWorker";

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<DetectorRequest>) => void) | null;
  postMessage(m: DetectorReply): void;
};

interface Detector {
  run(image: OffscreenCanvas, ts: number): unknown;
  /** เปลี่ยนจำนวนคน/มือสูงสุด */
  setMax(n: number): Promise<void>;
}

let detector: Detector;
let delegate: "GPU" | "CPU";
let max = 0;
let lastTs = 0;
/** ภาพที่ตัด/ย่อแล้ว (MediaPipe อัปโหลดภาพขึ้นการ์ดจอเสมอ ไม่ต้องใช้ willReadFrequently) */
const canvas = new OffscreenCanvas(320, 180);
const g = canvas.getContext("2d")!;

async function create(o: DetectorInit): Promise<Detector> {
  // true = ตัวโหลดแบบ ES module (ใน module worker ใช้ importScripts ไม่ได้)
  const vision = await FilesetResolver.forVisionTasks(o.wasmPath, true);
  const baseOptions = { modelAssetPath: o.modelPath, delegate };
  if (o.kind === "pose") {
    const lm = await PoseLandmarker.createFromOptions(vision, {
      baseOptions, runningMode: "VIDEO", numPoses: o.max, outputSegmentationMasks: false,
      minPoseDetectionConfidence: o.minDetectionConfidence,
    });
    return {
      run: (image, ts) => {
        const r = lm.detectForVideo(image, ts);
        return { landmarks: r.landmarks, worldLandmarks: r.worldLandmarks };
      },
      setMax: (n) => lm.setOptions({ numPoses: n }),
    };
  }
  const lm = await HandLandmarker.createFromOptions(vision, {
    baseOptions, runningMode: "VIDEO", numHands: o.max,
    minHandDetectionConfidence: o.minDetectionConfidence,
  });
  return {
    run: (image, ts) => {
      const r = lm.detectForVideo(image, ts);
      return { landmarks: r.landmarks, worldLandmarks: r.worldLandmarks, handedness: r.handedness };
    },
    setMax: (n) => lm.setOptions({ numHands: n }),
  };
}

/** ตัดเฉพาะบริเวณที่ต้องการแล้วย่อเป็นขนาด w × h (ส่วนที่เลยขอบภาพกล้องเป็นสีดำ) */
function prepare({ frame, crop, w, h }: DetectorFrame) {
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  else g.fillRect(0, 0, w, h);
  const W = frame.displayWidth, H = frame.displayHeight;
  g.drawImage(frame, crop.x * W, crop.y * H, crop.w * W, crop.h * H, 0, 0, w, h);
  return canvas;
}

async function init(o: DetectorInit) {
  delegate = o.delegate;
  max = o.max;
  try {
    detector = await create(o);
  } catch (e) {
    if (delegate !== "GPU") throw e;
    console.warn(`[${o.kind}] ใช้ GPU ไม่ได้ เปลี่ยนไปใช้ CPU`, e);
    delegate = "CPU";
    detector = await create(o);
  }
  // อุ่นเครื่องด้วยภาพเปล่า เฟรมแรกจากกล้องจะได้ไม่ช้า
  g.fillRect(0, 0, canvas.width, canvas.height);
  detector.run(canvas, ++lastTs);
  ctx.postMessage({ type: "ready", delegate });
}

async function detect(f: DetectorFrame) {
  const start = performance.now();
  let result: unknown = null;
  try {
    if (f.max !== max) { max = f.max; await detector.setMax(max); }
    lastTs = Math.max(lastTs + 1, Math.round(f.t));
    result = detector.run(prepare(f), lastTs);
  } catch (e) {
    console.error("[detector] ตรวจจับไม่สำเร็จ", e);
  } finally {
    f.frame.close();
  }
  ctx.postMessage({ type: "result", t: f.t, epoch: f.epoch, crop: f.crop, ms: performance.now() - start, result });
}

ctx.onmessage = ({ data }) => {
  if (data.type === "frame") detect(data);
  else init(data).catch((e) => ctx.postMessage({ type: "failed", message: String((e as Error)?.message ?? e) }));
};
