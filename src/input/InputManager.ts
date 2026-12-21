/**
 * InputManager — รวม Source ทั้งหมด (กล้อง / เมาส์+คีย์บอร์ด) แล้วส่ง GestureState ให้ Gameplay
 * Gameplay ไม่ต้องรู้ว่า input มาจากไหน
 */
import { Config } from "../config";
import { Emitter, urlParams } from "../core/utils";
import { CameraManager } from "./CameraManager";
import { cameraErrorText } from "./cameraErrors";
import { GestureRecognizer } from "./GestureRecognizer";
import { HandTrackingManager } from "./HandTrackingManager";
import { MouseKeyboardSource } from "./MouseKeyboardSource";
import type { GestureState, HandNeed, InputSource } from "./types";

export type InputMode = "camera" | "mouse";

const STORE_KEY = "dino.inputMode";

export class InputManager {
  readonly camera: CameraManager;
  readonly tracking: HandTrackingManager;
  readonly mouse: MouseKeyboardSource;
  readonly recognizer = new GestureRecognizer();
  readonly events = new Emitter<{ mode: (m: InputMode, error: string | null) => void; loading: (v: boolean) => void }>();
  mode: InputMode = "mouse";
  cameraError: string | null = null;
  switching = false;
  state!: GestureState;

  constructor(root: HTMLElement) {
    this.camera = new CameraManager(document.body);
    this.tracking = new HandTrackingManager(this.camera);
    this.mouse = new MouseKeyboardSource(root);
  }

  /** โหมดที่เลือกไว้: URL (?input=) > ที่เคยเลือก (localStorage) > Config */
  private preferred(): "auto" | InputMode {
    const url = urlParams.get("input");
    if (url === "camera" || url === "mouse") return url;
    try {
      const saved = localStorage.getItem(STORE_KEY);
      if (saved === "camera" || saved === "mouse") return saved;
    } catch { /* ignore */ }
    return Config.input.mode;
  }

  async init() {
    const wanted = this.preferred();
    if (wanted === "mouse") return this.setMode("mouse");
    await this.switchTo("camera", false, false);
  }

  get source(): InputSource {
    return this.mode === "camera" ? this.tracking : this.mouse;
  }

  private setMode(m: InputMode) {
    this.mode = m;
    this.recognizer.reset();
    document.body.dataset.input = m;
    this.events.emit("mode", m, this.cameraError);
  }

  /**
   * สลับโหมด input
   * @param gameActive เกมกำลังเล่นอยู่ (ไม่ใช่หน้า Attract) → ให้ผู้เล่นในโหมดใหม่ "อยู่" ทันที ไม่ให้เกมหยุด
   * @param remember จำโหมดนี้ไว้ครั้งหน้า
   */
  async switchTo(m: InputMode, gameActive = false, remember = true) {
    if (this.switching) return;
    if (remember) {
      try { localStorage.setItem(STORE_KEY, m); } catch { /* ignore */ }
    }
    if (m === "mouse") {
      // ปิดกล้องให้โปรแกรมอื่นใช้ได้ และไม่เปลืองเครื่อง
      if (this.tracking.status !== "idle") this.tracking.stop();
      if (gameActive) this.mouse.present = true;
      this.setMode("mouse");
      return;
    }
    this.switching = true;
    this.events.emit("loading", true);
    try {
      await this.tracking.start();
      this.cameraError = null;
      if (gameActive) this.tracking.lockPlayer();
      this.setMode("camera");
    } catch (e) {
      this.cameraError = cameraErrorText(e, this.tracking.step);
      console.warn("[input] เปิดกล้องไม่ได้ ใช้เมาส์/คีย์บอร์ดแทน", e);
      if (gameActive) this.mouse.present = true;
      this.setMode("mouse");
    } finally {
      this.switching = false;
      this.events.emit("loading", false);
    }
  }

  /** เลือกกล้องตัวที่ต้องการ (ถ้ายังอยู่โหมดเมาส์จะสลับไปใช้กล้องด้วย) */
  async selectCamera(deviceId: string, gameActive = false) {
    if (this.mode !== "camera") {
      await this.camera.selectDevice(deviceId);
      await this.switchTo("camera", gameActive);
      return;
    }
    try {
      await this.camera.selectDevice(deviceId);
      this.cameraError = null;
      this.recognizer.reset();
      if (gameActive) this.tracking.lockPlayer();
    } catch (e) {
      this.cameraError = cameraErrorText(e, "camera");
    }
    this.events.emit("mode", this.mode, this.cameraError);
  }

  update(now: number): GestureState {
    this.state = this.recognizer.update(this.source.read(now));
    return this.state;
  }

  /** เกมต้องรู้ท่า กำ/แบ ของมือข้างไหน (null = ไม่ใช้ ตัวจับมือของกล้องจะพัก) */
  needHandShape(hand: HandNeed) {
    this.tracking.needHand = hand;
  }

  lockPlayer() {
    this.source.lockPlayer?.();
  }

  resetLock() {
    this.tracking.resetLock();
    this.mouse.resetLock();
    this.recognizer.reset();
  }
}
