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
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { width: { ideal: c.width }, height: { ideal: c.height }, facingMode: "user" },
    });
    this.video.srcObject = this.stream;
    await this.video.play();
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
