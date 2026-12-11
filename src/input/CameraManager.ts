/**
 * CameraManager — เปิด Webcam ครั้งเดียว แล้วแชร์ <video> ให้ทั้ง Hand และ Pose detector
 * และแสดงภาพกล้องแบบ Mirror ขนาดเล็กที่มุมจอ
 */
import { Config } from "../config";

export class CameraManager {
  readonly video: HTMLVideoElement;
  private stream: MediaStream | null = null;

  constructor(container: HTMLElement) {
    this.video = document.createElement("video");
    this.video.id = "camera-preview";
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.autoplay = true;
    container.appendChild(this.video);
  }

  get running() {
    return !!this.stream;
  }

  async start(): Promise<HTMLVideoElement> {
    if (this.stream) return this.video;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("เบราว์เซอร์นี้ไม่รองรับกล้อง (ต้องเปิดผ่าน https หรือ localhost)");
    const c = Config.input.camera;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { width: { ideal: c.width }, height: { ideal: c.height }, facingMode: "user" },
      });
    } catch (e) {
      // ไม่ได้รับอนุญาต / ไม่มีกล้อง → ลองใหม่ไม่ช่วย
      const name = (e as DOMException)?.name;
      if (name === "NotAllowedError" || name === "NotFoundError" || name === "SecurityError") throw e;
      // กล้องบางตัวบน Windows ไม่รับค่าความละเอียด/facingMode → ลองแบบไม่ระบุอะไรเลย
      console.warn("[camera] เปิดกล้องตามค่าที่ตั้งไม่ได้ ลองแบบค่าเริ่มต้น", e);
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
    }
    this.video.srcObject = this.stream;
    await this.video.play().catch(() => {});
    document.body.classList.add("has-camera");
    return this.video;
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
