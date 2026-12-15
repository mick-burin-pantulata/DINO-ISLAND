/**
 * ฐานของ MissionController ทุกด่าน
 */
import * as THREE from "three";
import type { AnimationManager } from "../core/AnimationManager";
import type { AudioManager } from "../core/AudioManager";
import type { GameSession } from "../game/GameSession";
import type { GestureState, HandNeed, HandState } from "../input/types";
import type { Particles } from "../scene/Particles";
import type { SceneManager } from "../scene/SceneManager";
import type { UIManager } from "../ui/UIManager";

export interface GameContext {
  scene: SceneManager;
  anim: AnimationManager;
  particles: Particles;
  audio: AudioManager;
  ui: UIManager;
}

export abstract class Mission {
  readonly group = new THREE.Group();
  session!: GameSession;
  /** โหมดสาธิตตอน Attract (ไม่มีเสียงพากย์/คะแนนจริง) */
  demo = false;
  /** จบก่อนเวลา (เช่นฟักไข่ครบทุกใบ) */
  finished = false;
  elapsed = 0;
  abstract readonly index: number;
  abstract readonly duration: number;
  /** มือข้างที่ต้องรู้ท่า กำ/แบ จากกล้องตอนนี้ — ด่านที่ใช้แค่ตำแหน่งแขนเป็น null จะได้ไม่เปลืองเครื่อง */
  get needsHandShape(): HandNeed { return null; }

  constructor(protected ctx: GameContext) {}

  enter(session: GameSession, demo = false) {
    this.session = session;
    this.demo = demo;
    this.finished = false;
    this.elapsed = 0;
    this.ctx.scene.world.add(this.group);
    this.onEnter();
  }

  exit() {
    this.onExit();
    this.ctx.scene.world.remove(this.group);
  }

  /** playing=false ระหว่างสอนท่า/นับถอยหลัง: วัตถุขยับตามมือได้แต่ยังไม่เกิดศัตรู/คะแนน */
  update(dt: number, input: GestureState, playing: boolean) {
    if (playing) this.elapsed += dt;
    this.onUpdate(dt, input, playing);
  }

  get timeLeft() {
    return Math.max(0, this.duration - this.elapsed);
  }

  protected score(points: number, at: THREE.Vector3 | { x: number; y: number }, cls = "") {
    if (!this.demo) this.session.add(points, this.index);
    const pos = at instanceof THREE.Vector3 ? this.ctx.scene.worldToScreen(at) : at;
    if (points !== 0) this.ctx.ui.popup(`${points > 0 ? "+" : ""}${points}`, pos, cls);
  }

  protected abstract onEnter(): void;
  protected abstract onExit(): void;
  protected abstract onUpdate(dt: number, input: GestureState, playing: boolean): void;
  /** input ของบอทสำหรับโหมดสาธิต */
  abstract demoInput(now: number): GestureState;
}

const hand = (visible: boolean, x = 0.5, y = 0.5, fist = false): HandState => ({ visible, x, y, open: !fist, fist });

/** สร้าง GestureState สำหรับบอท */
export function botState(o: {
  right?: { x: number; y: number; fist?: boolean } | null;
  left?: { x: number; y: number } | null;
  fist?: { x: number; y: number } | null;
  beat?: boolean;
  altSide?: -1 | 0 | 1;
  frozen?: boolean;
}): GestureState {
  return {
    present: true,
    inZone: true,
    armsUp: false,
    hands: [o.left ? hand(true, o.left.x, o.left.y) : hand(false), o.right ? hand(true, o.right.x, o.right.y, o.right.fist) : hand(false)],
    fistEvents: o.fist ? [{ hand: 1, x: o.fist.x, y: o.fist.y }] : [],
    beats: o.beat ? 1 : 0,
    altSide: o.altSide ?? 0,
    wristDiff: null,
    motion: o.frozen ? 0 : 1,
    frozen: !!o.frozen,
    raw: { time: 0, present: true, inZone: true, armsUp: false, hands: [{ visible: false, x: 0, y: 0, gesture: null }, { visible: false, x: 0, y: 0, gesture: null }], wristDiff: null, motionPoints: null },
  };
}
