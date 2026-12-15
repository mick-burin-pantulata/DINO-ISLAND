/**
 * CameraManager — เปิด Webcam ครั้งเดียว แล้วแชร์ <video> ให้ทั้ง Hand และ Pose detector
 * แสดงภาพกล้องแบบ Mirror ขนาดเล็กที่มุมจอ และเลือก/สลับกล้องได้เมื่อเสียบหลายตัว
 */
import { Config } from "../config";
import { Emitter } from "../core/utils";

export interface CameraInfo { deviceId: string; label: string }
/** id เปลี่ยนเมื่อมีภาพใหม่, t = เวลาที่ถ่าย (ms ฐานเดียวกับ performance.now) */
export interface CameraFrame { id: number; t: number }

const STORE_KEY = "dino.cameraId";
const STORE_LABEL = "dino.cameraLabel";

export class CameraManager {
  readonly video: HTMLVideoElement;
  readonly events = new Emitter<{ devices: (list: CameraInfo[], current: string | null) => void }>();
  private stream: MediaStream | null = null;
  /** กล้องที่ผู้ใช้เลือก (null = ค่าเริ่มต้นของเบราว์เซอร์) */
  private wanted: string | null = null;
  /** ชื่อกล้องที่เลือก (deviceId อาจเปลี่ยนเมื่อถอด-เสียบใหม่ จึงจำชื่อไว้ด้วย) */
  private wantedLabel: string | null = null;
  cameras: CameraInfo[] = [];
  private shot: CameraFrame = { id: 0, t: 0 };

  constructor(container: HTMLElement) {
    this.video = document.createElement("video");
    this.video.id = "camera-preview";
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.autoplay = true;
    container.appendChild(this.video);
    this.watchFrames();
    try {
      this.wanted = localStorage.getItem(STORE_KEY);
      this.wantedLabel = localStorage.getItem(STORE_LABEL);
    } catch { /* ignore */ }
    // เสียบ/ถอดกล้อง → อัปเดตรายการ
    navigator.mediaDevices?.addEventListener?.("devicechange", () => this.refreshDevices());
  }

  /** นับภาพใหม่จากกล้อง (video.currentTime ของกล้องสดเดินตลอด ใช้บอกไม่ได้ว่าเป็นภาพใหม่) */
  private watchFrames() {
    if (!("requestVideoFrameCallback" in this.video)) return;
    const onFrame: VideoFrameRequestCallback = (now, meta) => {
      // บางกล้องให้ captureTime คนละฐานเวลา ถ้าค่าไม่สมเหตุผลให้ใช้เวลาที่ภาพมาถึงแทน
      const captured = meta.captureTime ?? now;
      const t = captured <= now && now - captured < Config.input.detect.staleMs / 2 ? captured : now;
      // เวลาถ่ายเดิม = ภาพเดิมที่ถูกแสดงซ้ำ ไม่ต้องตรวจอีก
      if (Math.abs(t - this.shot.t) > 1) this.shot = { id: this.shot.id + 1, t };
      this.video.requestVideoFrameCallback(onFrame);
    };
    this.video.requestVideoFrameCallback(onFrame);
  }

  /** ภาพล่าสุดจากกล้อง */
  get latest(): CameraFrame {
    if ("requestVideoFrameCallback" in this.video) return this.shot;
    return { id: (this.video as HTMLVideoElement).currentTime, t: performance.now() };
  }

  get running() {
    return !!this.stream;
  }

  /** deviceId ของกล้องที่กำลังใช้อยู่ */
  get currentId(): string | null {
    return this.stream?.getVideoTracks()[0]?.getSettings().deviceId ?? null;
  }

  async refreshDevices(): Promise<CameraInfo[]> {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      this.cameras = all
        .filter((d) => d.kind === "videoinput")
        .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `กล้อง ${i + 1}` }));
    } catch {
      this.cameras = [];
    }
    this.events.emit("devices", this.cameras, this.currentId);
    return this.cameras;
  }

  /** เลือกกล้องที่จะเปิด: ที่ผู้ใช้เลือกไว้ > ตามชื่อใน Config > ค่าเริ่มต้น */
  private async pickDeviceId(): Promise<string | null> {
    const list = await this.refreshDevices();
    if (this.wanted && list.some((c) => c.deviceId === this.wanted)) return this.wanted;
    const byLabel = this.wantedLabel ? list.find((c) => c.label === this.wantedLabel) : undefined;
    if (byLabel) return byLabel.deviceId;
    const pref = Config.input.camera.preferLabel.trim().toLowerCase();
    if (pref) {
      const hit = list.find((c) => c.label.toLowerCase().includes(pref));
      if (hit) return hit.deviceId;
    }
    return null;
  }

  private async open(deviceId: string | null): Promise<MediaStream> {
    const c = Config.input.camera;
    const base = { width: { ideal: c.width }, height: { ideal: c.height }, frameRate: { ideal: c.fps } };
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: deviceId ? { ...base, deviceId: { exact: deviceId } } : { ...base, facingMode: "user" },
      });
    } catch (e) {
      const name = (e as DOMException)?.name;
      // ไม่ได้รับอนุญาต → ลองใหม่ไม่ช่วย
      if (name === "NotAllowedError" || name === "SecurityError") throw e;
      // กล้องที่เลือกถูกถอดไป หรือกล้องไม่รับค่าความละเอียด → ลองแบบไม่ระบุ
      console.warn("[camera] เปิดกล้องตามค่าที่ตั้งไม่ได้ ลองแบบค่าเริ่มต้น", e);
      return await navigator.mediaDevices.getUserMedia({ audio: false, video: deviceId ? { deviceId } : true });
    }
  }

  private async attach(stream: MediaStream) {
    this.stream = stream;
    this.video.srcObject = stream;
    await this.video.play().catch(() => {});
    document.body.classList.add("has-camera");
    // หลังได้สิทธิ์แล้วถึงจะเห็นชื่อกล้อง
    await this.refreshDevices();
  }

  async start(): Promise<HTMLVideoElement> {
    if (this.stream) return this.video;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("เบราว์เซอร์นี้ไม่รองรับกล้อง (ต้องเปิดผ่าน https หรือ localhost)");
    await this.attach(await this.open(await this.pickDeviceId()));
    return this.video;
  }

  /**
   * สลับไปใช้กล้องตัวอื่นโดยไม่ต้องหยุดตัวตรวจจับ (ใช้ <video> เดิม)
   * ถ้ากล้องยังไม่เปิด จะจำไว้ใช้ตอนเปิดครั้งถัดไป
   */
  async selectDevice(deviceId: string) {
    this.wanted = deviceId;
    this.wantedLabel = this.cameras.find((c) => c.deviceId === deviceId)?.label ?? null;
    try {
      localStorage.setItem(STORE_KEY, deviceId);
      if (this.wantedLabel) localStorage.setItem(STORE_LABEL, this.wantedLabel);
    } catch { /* ignore */ }
    if (!this.stream) return;
    if (this.currentId === deviceId) return;
    const old = this.stream;
    old.getTracks().forEach((t) => t.stop()); // ปล่อยกล้องเดิมก่อน (บางเครื่องเปิดพร้อมกันสองตัวไม่ได้)
    this.stream = null;
    try {
      await this.attach(await this.open(deviceId));
    } catch (e) {
      // เปิดตัวใหม่ไม่ได้ → กลับไปใช้ค่าเริ่มต้น
      await this.attach(await this.open(null)).catch(() => {});
      throw e;
    }
  }

  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
    document.body.classList.remove("has-camera");
  }

  get aspect() {
    return this.video.videoWidth / Math.max(1, this.video.videoHeight) || 16 / 9;
  }
}
