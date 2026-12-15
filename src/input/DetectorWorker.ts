/**
 * DetectorWorker — ฝั่ง main thread ของ detector.worker.ts
 * ส่งภาพจาก <video> ไปให้ worker ครั้งละ 1 ภาพ ถ้า worker ยังไม่ว่างจะข้ามภาพนั้นไป
 * (ไม่ต่อคิว ผลที่ได้จึงเป็นของภาพล่าสุดเสมอ ไม่หน่วงสะสม)
 */
import type { CameraFrame } from "./CameraManager";

export type DetectorKind = "pose" | "hands";
/** บริเวณในภาพกล้อง (สัดส่วน 0..1 ยังไม่กลับกระจก ล้ำขอบภาพได้) */
export interface Crop { x: number; y: number; w: number; h: number }
export const FULL: Crop = { x: 0, y: 0, w: 1, h: 1 };

export interface DetectorInit {
  type: "init";
  kind: DetectorKind;
  wasmPath: string;
  modelPath: string;
  delegate: "GPU" | "CPU";
  /** จำนวนคน / จำนวนมือสูงสุด */
  max: number;
  minDetectionConfidence: number;
}
export interface DetectorFrame {
  type: "frame";
  frame: VideoFrame;
  t: number;
  epoch: number;
  max: number;
  crop: Crop;
  /** ขนาดภาพที่ส่งเข้าโมเดล (px) */
  w: number;
  h: number;
}
export type DetectorRequest = DetectorInit | DetectorFrame;
export type DetectorReply =
  | { type: "ready"; delegate: "GPU" | "CPU" }
  | { type: "failed"; message: string }
  | { type: "result"; t: number; epoch: number; ms: number; crop: Crop; result: any };

export class DetectorWorker {
  static get supported() {
    return typeof Worker !== "undefined" && typeof VideoFrame !== "undefined" && typeof OffscreenCanvas !== "undefined";
  }

  /** เวลาที่ใช้ต่อภาพใน worker (ms) เฉลี่ยเคลื่อนที่ */
  ms = 0;
  delegate: "GPU" | "CPU";
  /** พร้อมใช้เมื่อโหลดโมเดลเสร็จ, reject ถ้าโหลดไม่ได้ */
  readonly ready: Promise<void>;
  private worker: Worker;
  private busy = false;
  private lastFrame = -1;
  /** เพิ่มทุกครั้งที่ reset ผลของภาพที่ส่งไปก่อนหน้าจะถูกทิ้ง */
  private epoch = 0;

  constructor(init: Omit<DetectorInit, "type">, private onResult: (result: any, t: number) => void) {
    this.delegate = init.delegate;
    this.worker = new Worker(new URL("./detector.worker.ts", import.meta.url), { type: "module", name: `detector-${init.kind}` });
    this.ready = new Promise((ok, fail) => {
      this.worker.onerror = (e) => {
        this.busy = false;
        fail(new Error(e.message || `เปิด worker ${init.kind} ไม่ได้`));
      };
      this.worker.onmessage = ({ data }: MessageEvent<DetectorReply>) => {
        if (data.type === "ready") { this.delegate = data.delegate; ok(); return; }
        if (data.type === "failed") { fail(new Error(data.message)); return; }
        this.busy = false;
        if (data.epoch !== this.epoch || !data.result) return;
        this.ms = this.ms === 0 ? data.ms : this.ms * 0.9 + data.ms * 0.1;
        // แปลงพิกัดในภาพที่ตัดมา กลับเป็นพิกัดของภาพกล้องเต็ม
        const { crop } = data;
        for (const points of data.result.landmarks) {
          for (const p of points) { p.x = crop.x + p.x * crop.w; p.y = crop.y + p.y * crop.h; }
        }
        this.onResult(data.result, data.t);
      };
    });
    this.worker.postMessage({ type: "init", ...init } satisfies DetectorInit);
  }

  /** ส่งภาพล่าสุดไปตรวจจับ (ไม่ทำอะไรถ้า worker ยังไม่ว่าง หรือกล้องยังไม่มีภาพใหม่) */
  submit(video: HTMLVideoElement, shot: CameraFrame, opts: Pick<DetectorFrame, "max" | "crop" | "w" | "h">) {
    if (this.busy || video.readyState < 2 || shot.id === this.lastFrame) return;
    this.lastFrame = shot.id;
    const frame = new VideoFrame(video);
    this.busy = true;
    this.worker.postMessage({ type: "frame", frame, t: shot.t, epoch: this.epoch, ...opts } satisfies DetectorFrame, [frame]);
  }

  /** หยุดใช้ชั่วคราว: ทิ้งผลที่ยังค้างอยู่ (โมเดลยังโหลดไว้) */
  reset() {
    this.epoch++;
    this.lastFrame = -1;
  }

  dispose() {
    this.worker.terminate();
  }
}

/** เลือกว่าจะรันโมเดลบนอะไร: การ์ดจอแยก/Apple เร็วกว่า CPU มาก แต่การ์ดจอออนบอร์ดต้องแย่งกันกับการวาดเกม */
export function pickDelegate(): "GPU" | "CPU" {
  try {
    const gl = new OffscreenCanvas(1, 1).getContext("webgl2", { powerPreference: "high-performance" })!;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /NVIDIA|GeForce|Radeon (RX|Pro)|Intel.*Arc|Apple/i.test(name) ? "GPU" : "CPU";
  } catch {
    return "CPU";
  }
}
