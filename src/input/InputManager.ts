/**
 * InputManager — รวม Source ทั้งหมด (กล้อง / เมาส์+คีย์บอร์ด) แล้วส่ง GestureState ให้ Gameplay
 * Gameplay ไม่ต้องรู้ว่า input มาจากไหน
 */
import { Config } from "../config";
import { urlParams } from "../core/utils";
import { CameraManager } from "./CameraManager";
import { GestureRecognizer } from "./GestureRecognizer";
import { HandTrackingManager } from "./HandTrackingManager";
import { MouseKeyboardSource } from "./MouseKeyboardSource";
import type { GestureState, InputSource } from "./types";

export type InputMode = "camera" | "mouse";

export class InputManager {
  readonly camera: CameraManager;
  readonly tracking: HandTrackingManager;
  readonly mouse: MouseKeyboardSource;
  readonly recognizer = new GestureRecognizer();
  mode: InputMode = "mouse";
  cameraError: string | null = null;
  state!: GestureState;

  constructor(root: HTMLElement) {
    this.camera = new CameraManager(document.body);
    this.tracking = new HandTrackingManager(this.camera);
    this.mouse = new MouseKeyboardSource(root);
  }

  async init() {
    const wanted = (urlParams.get("input") ?? Config.input.mode) as typeof Config.input.mode;
    if (wanted === "mouse") return this.setMode("mouse");
    try {
      await this.tracking.start();
      this.setMode("camera");
    } catch (e) {
      this.cameraError = e instanceof Error ? e.message : String(e);
      console.warn("[input] เปิดกล้องไม่ได้ ใช้เมาส์/คีย์บอร์ดแทน", e);
      this.setMode("mouse");
    }
  }

  get source(): InputSource {
    return this.mode === "camera" ? this.tracking : this.mouse;
  }

  setMode(m: InputMode) {
    this.mode = m;
    this.recognizer.reset();
    document.body.dataset.input = m;
  }

  async toggleMode() {
    if (this.mode === "camera") return this.setMode("mouse");
    if (this.tracking.status !== "running") {
      try { await this.tracking.start(); } catch (e) { this.cameraError = String(e); return; }
    }
    this.setMode("camera");
  }

  update(now: number): GestureState {
    this.state = this.recognizer.update(this.source.read(now));
    return this.state;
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
