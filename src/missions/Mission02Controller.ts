/**
 * Mission 02 — Protect the Nest
 * ไข่จากภารกิจแรกอยู่ในรังกลางฉาก ไดโนขโมยเดินเข้ามาจากซ้าย-ขวา
 * ใช้มือข้างเดียวเล็ง (ค้อน) แล้วกำมือฟาดลงเพื่อทุบ
 *  - เลือกมือที่ยกสูงกว่า / มือที่เห็นอยู่ข้างเดียว ไม่ให้สองมือตีกัน
 *  - จะสลับมือต้องยกอีกมือสูงกว่าชัดเจนค้างไว้ครู่หนึ่ง (Config.mission2.switchMargin / switchHoldSec)
 *  - กล้อง: ทุบ = กำมือ + ฟาดลงเร็ว (smashDrop ภายใน smashWindowSec) แล้วต้องยกขึ้น/แบมือก่อนทุบครั้งต่อไป
 *  - เมาส์/บอท: คลิก (กำมือ) = ทุบ
 *  - ตัวบอกเป้า (Config.mission2.aim): ค้อนตามมือตลอด พออยู่เหนือหัวหรือทับตัวขโมย ขึ้นกรอบเหลืองที่ตัวนั้น และทุบแล้วโดนตัวนั้น
 */
import * as THREE from "three";
import { Config, type EggType } from "../config";
import { Pool, clamp, damp, easeOutBack, lerp, rand } from "../core/utils";
import { gradeOf } from "../game/GameSession";
import type { GestureState } from "../input/types";
import { AimMarker, createEgg, createHammer, createNest, Dino, DINO_STYLES, nestSpots, setEgg } from "../scene/CharacterManager";
import { createHero } from "../scene/HeroModel";
import { fxSprite } from "../scene/Particles";
import { createThiefModel, ThiefModel } from "../scene/ThiefModel";
import { Mission, botState, type GameContext } from "./Mission";

/** มุมเอียงค้อนตอนถือเฉย ๆ (เรเดียน) */
const HAMMER_REST = 0.5;

type ThiefState = "walk" | "steal" | "flee" | "hit" | "confused";

interface Thief {
  dino: Dino | ThiefModel;
  state: ThiefState;
  side: -1 | 1;
  t: number;
  carrying: { type: EggType; obj: THREE.Group } | null;
  vel: THREE.Vector3;
  stars: THREE.Group;
}

export class Mission02Controller extends Mission {
  readonly index = 1;
  readonly duration = Config.mission2.durationSec;
  get needsHandShape() { return this.active; }

  private nest = createNest(1.7);
  private hero = createHero();
  /** พระเอกดีใจอีกกี่วินาที (หลังทุบโดน) */
  private cheer = 0;
  private hammer = createHammer();
  private swing = 0;
  /** ท่าง้างค้อน (0..1) ตอนกำมือค้างไว้ */
  private ready = 0;
  /** มือที่ใช้อยู่ 0 = ซ้าย, 1 = ขวา */
  private active: 0 | 1 | null = null;
  private switchT = 0;
  private lostT = 0;
  // --- ตรวจท่าทุบ (กล้อง) ---
  private clock = 0;
  private hist: { t: number; x: number; y: number }[] = [];
  private lastFistAt = -Infinity;
  private openFrames = 0;
  private armed = true;
  private bottomY = 0;
  private lastSmashAt = -Infinity;
  // --- ตัวบอกเป้า ---
  /** ขโมยที่ค้อนอยู่เหนือหัวหรือทับตัวอยู่ (null = ไม่ได้เล็งตัวไหน) */
  private target: Thief | null = null;
  /** ตัวล่าสุดที่เล็ง และเวลาที่ยังเล็งอยู่ครั้งสุดท้าย (ดู aim.keepSec) */
  private lastTarget: Thief | null = null;
  private lastTargetAt = -Infinity;
  private marker = new AimMarker();
  /** ตัวที่เพิ่งทุบโดน ค้อนฟาดลงหัวตัวนี้แล้วกลับมาที่มือ */
  private struck: Thief | null = null;
  /** ตำแหน่งมือจับค้อน และมุมค้อน */
  private grip = new THREE.Vector3();
  private angle = 0;
  private eggs: { type: EggType; obj: THREE.Group }[] = [];
  private thieves: Pool<Thief>;
  private spawnT = 1.2;
  private lastSide: -1 | 1 = 1;
  private L = { edge: 12, nestEdge: 2.4, scale: 2.4, thief: 2.4, width: 18, eggSize: 1 };
  private tmpQ = new THREE.Quaternion();
  private demoCool = 0;
  private demoPos = { x: 0.5, y: 0.6 };

  constructor(ctx: GameContext) {
    super(ctx);
    this.thieves = new Pool<Thief>(
      () => {
        const dino = createThiefModel() ?? new Dino(DINO_STYLES.thief);
        const stars = new THREE.Group();
        for (let i = 0; i < 3; i++) {
          const s = fxSprite("star", "gold", Config.visual.fx.dizzyStarSize);
          s.position.set(Math.cos((i / 3) * Math.PI * 2) * 0.4, 0, Math.sin((i / 3) * Math.PI * 2) * 0.4);
          stars.add(s);
        }
        stars.position.y = 1.55;
        stars.visible = false;
        dino.root.add(stars);
        dino.root.visible = false;
        this.group.add(dino.root);
        return { dino, state: "walk", side: 1, t: 0, carrying: null, vel: new THREE.Vector3(), stars };
      },
      (t) => (t.dino.root.visible = true),
      (t) => {
        t.dino.root.visible = false;
        if (t.carrying) { t.carrying.obj.removeFromParent(); t.carrying = null; }
      },
    ).prewarm(8);
    this.hammer.visible = false;
    this.group.add(this.hammer, this.marker.root);
    this.group.add(this.nest, this.hero.root);
  }

  private layout() {
    const sc = this.ctx.scene;
    const width = sc.visibleWidth(0, 0.75);
    const scale = (Config.visual.dinoScreenRatio * width) / 0.9;
    const thief = scale * Config.visual.thief.scale;
    const nestScale = (width * 0.16) / 3.4;
    this.L = {
      width,
      scale,
      thief,
      edge: width / 2 + thief * 0.8,
      nestEdge: 1.7 * nestScale * 1.25 + thief * 0.35,
      eggSize: Math.max(1.05, (Config.visual.eggScreenRatio * width) / 0.78 * 0.62),
    };
    this.nest.scale.setScalar(nestScale);
  }

  protected onEnter() {
    this.ctx.scene.snapGameCamera();
    this.layout();
    this.nest.position.set(0, 0, Config.visual.nest.z);
    this.hero.root.scale.setScalar(this.L.scale * 0.95);
    // ยืนหลังรัง ยกสูงให้หน้าพ้นกองไข่ (ขารังบังอยู่)
    this.hero.root.position.set(0, Math.max(0, (this.nest.userData.topY as number) * this.nest.scale.y - 0.8), -2.6);
    this.hero.root.rotation.y = 0;
    this.hero.reset();
    this.cheer = 0;
    this.spawnT = 1.0;
    this.eggs.forEach((e) => e.obj.removeFromParent());
    const types = this.demo ? (["gold", "spotted", "spotted", "normal", "normal"] as EggType[]) : this.session.nestEggs;
    this.eggs = types.map((type) => ({ type, obj: createEgg(type, this.L.eggSize) }));
    this.eggs.forEach((e) => this.group.add(e.obj));
    this.arrangeEggs(true);
    this.active = null;
    this.switchT = 0;
    this.lostT = 0;
    this.swing = 0;
    this.ready = 0;
    this.clock = 0;
    this.target = this.lastTarget = this.struck = null;
    this.marker.update(0, null);
    this.resetSmash();
  }

  protected onExit() {
    this.thieves.releaseAll();
    this.hammer.visible = false;
    this.marker.update(0, null);
    this.target = null;
    if (!this.demo) this.session.nestEggs = this.eggs.map((e) => e.type);
  }

  /** จัดไข่ในรังเป็นวง (และอัปเดตข้อมูลไข่ในรังของรอบนี้ทันที) */
  private arrangeEggs(instant = false) {
    if (!this.demo) this.session.nestEggs = this.eggs.map((e) => e.type);
    const spots = nestSpots(this.nest, this.eggs.length, this.L.eggSize);
    this.eggs.forEach((e, i) => {
      setEgg(e.obj, e.type, true);
      e.obj.rotation.set(0, 0, 0);
      const target = spots[i];
      if (instant) { e.obj.position.copy(target); return; }
      const from = e.obj.position.clone();
      const arc = from.distanceTo(target) * 0.35; // ไข่ที่ได้คืนมาจากไกล ๆ โยนโค้งลงรัง
      this.ctx.anim.tween(0.4, (t) => {
        e.obj.position.lerpVectors(from, target, t);
        e.obj.position.y += Math.sin(t * Math.PI) * arc;
      });
    });
  }

  private spawnThief() {
    const t = this.thieves.acquire();
    const side: -1 | 1 = Math.random() < 0.65 ? (this.lastSide === 1 ? -1 : 1) : this.lastSide;
    this.lastSide = side;
    t.side = side;
    t.state = "walk";
    t.t = 0;
    t.stars.visible = false;
    t.dino.setExpression("normal");
    t.dino.walking = 1;
    t.dino.root.scale.setScalar(this.L.thief);
    t.dino.root.position.set(side * this.L.edge, 0, rand(0.2, 1.4));
    t.dino.root.rotation.set(0, 0, 0);
    if (t.dino instanceof ThiefModel) t.dino.enter(-side as -1 | 1);
    else t.dino.root.rotation.y = -side * 1.1;
  }

  /** หันหลังกลับออกไปทางเดิม */
  private turnBack(t: Thief) {
    if (t.dino instanceof ThiefModel) t.dino.turnTo(t.side);
    else t.dino.root.rotation.y = t.side * 1.1;
  }

  private get walkSpeed() {
    return (this.L.edge - this.L.nestEdge) / Config.mission2.walkTimeSec;
  }

  protected onUpdate(dt: number, input: GestureState, playing: boolean) {
    const c = Config.mission2;
    this.hero.update(dt);
    this.eggs.forEach((e, i) => (e.obj.children[0].rotation.z = (i % 2 ? 0.1 : -0.1) + Math.sin(this.elapsed * 3 + i) * 0.03));

    // ----- มือเดียว + ค้อน -----
    this.clock += dt;
    this.pickActiveHand(dt, input);
    const hand = this.active === null ? null : input.hands[this.active];
    if (this.swing <= 0.3) this.struck = null;
    this.target = hand?.visible && !this.struck ? this.pickTarget(hand) : null;
    if (this.target) { this.lastTarget = this.target; this.lastTargetAt = this.clock; }
    const camera = input.raw.source === "camera";
    if (this.active !== null) {
      if (camera) this.detectSmash(input, playing);
      else for (const ev of input.fistEvents) if (ev.hand === this.active) this.smash(ev.x, ev.y, ev.x, ev.y, playing);
    }
    this.updateHammer(dt, input, camera);
    this.updateMarker(dt);

    // ----- ศัตรู -----
    if (playing) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnThief();
        this.spawnT = lerp(c.spawnIntervalStartSec, c.spawnIntervalEndSec, clamp(this.elapsed / this.duration, 0, 1));
      }
    }
    let worried = false;
    let nearest: number | null = null;
    for (const t of [...this.thieves.active]) {
      t.dino.update(dt);
      // ไข่ที่ถืออยู่หันหน้าเข้ากล้องเสมอ (ภาพไข่มีเฉพาะด้านหน้า)
      if (t.carrying) t.carrying.obj.quaternion.copy(t.dino.carry.getWorldQuaternion(this.tmpQ).invert());
      t.t += dt;
      const p = t.dino.root.position;
      if (t.state === "walk") {
        if (!playing) continue;
        p.x -= t.side * this.walkSpeed * dt;
        if (Math.abs(p.x) < this.L.edge * 0.6) worried = true;
        if (nearest === null || Math.abs(p.x) < Math.abs(nearest)) nearest = p.x;
        if (t.side * p.x <= this.L.nestEdge) this.reachNest(t);
      } else if (t.state === "steal") {
        if (t.t > 0.45) {
          t.state = "flee";
          this.turnBack(t);
          t.dino.walking = 1.3;
        }
      } else if (t.state === "flee" || t.state === "confused") {
        p.x += t.side * this.walkSpeed * 1.5 * dt;
        if (Math.abs(p.x) > this.L.edge + 1) {
          if (t.carrying && !this.demo) this.ctx.ui.popup("ไข่ถูกขโมย!", this.ctx.scene.worldToScreen(new THREE.Vector3(p.x * 0.7, 3, 0)), "bad");
          this.thieves.release(t);
        }
      } else if (t.state === "hit") {
        if (t.t < c.hitPauseSec) continue;
        t.vel.y -= 22 * dt;
        p.addScaledVector(t.vel, dt);
        t.dino.root.rotation.z += t.side * 8 * dt;
        t.stars.rotation.y += dt * 8;
        if (p.y < -6 || t.t > 1.6) this.thieves.release(t);
      }
    }
    // กลัวตอนขโมยเข้าใกล้ กระโดดดีใจตอนทุบโดน นอกนั้นยืนระวังรัง
    this.cheer = Math.max(0, this.cheer - dt);
    this.hero.setExpression(this.cheer > 0 ? "happy" : worried ? "surprised" : "normal");
    this.hero.lookX = nearest; // หันมองขโมยตัวที่ใกล้รังที่สุด
  }

  private resetSmash() {
    this.hist = [];
    this.lastFistAt = -Infinity;
    this.openFrames = 0;
    this.armed = true;
    this.bottomY = 0;
  }

  /**
   * เลือกมือเดียว: ถ้ายังไม่มี/มือเดิมหายไปเกิน 0.3 วิ → ใช้มือที่เห็น (ถ้าเห็นสองมือ เลือกมือที่สูงกว่า)
   * สลับมือเมื่ออีกมือสูงกว่าเกิน switchMargin ค้างไว้ switchHoldSec
   */
  private pickActiveHand(dt: number, input: GestureState) {
    const c = Config.mission2;
    const hs = input.hands;
    const higher = (): 0 | 1 | null =>
      hs[0].visible && hs[1].visible ? (hs[0].y <= hs[1].y ? 0 : 1) : hs[0].visible ? 0 : hs[1].visible ? 1 : null;
    const setActive = (i: 0 | 1 | null) => {
      if (i === this.active) return;
      this.active = i;
      this.switchT = 0;
      this.resetSmash();
    };
    if (this.active === null) { setActive(higher()); return; }
    const cur = hs[this.active];
    const other = hs[this.active === 0 ? 1 : 0];
    if (!cur.visible) {
      this.lostT += dt;
      if (this.lostT > 0.3 && other.visible) setActive(this.active === 0 ? 1 : 0);
      return;
    }
    this.lostT = 0;
    if (other.visible && other.y < cur.y - c.switchMargin) {
      this.switchT += dt;
      if (this.switchT >= c.switchHoldSec) setActive(this.active === 0 ? 1 : 0);
    } else this.switchT = 0;
  }

  /** กล้อง: กำมือ + ฟาดลงเร็ว = ทุบ 1 ครั้ง แล้วต้องยกมือขึ้น/แบมือก่อนทุบใหม่ */
  private detectSmash(input: GestureState, playing: boolean) {
    const c = Config.mission2;
    const i = this.active!;
    const raw = input.raw.hands[i];
    if (!raw.visible) return;
    const { x, y } = raw;
    if (raw.gesture === "fist") { this.lastFistAt = this.clock; this.openFrames = 0; }
    else if (raw.gesture === "open") {
      // นับเฉพาะผลใหม่จากกล้อง ผลเดิมที่อ่านซ้ำหลายเฟรมภาพไม่นับ
      if (input.raw.sample?.hands !== false) this.openFrames++;
      // แบมือชัด ๆ 2 เฟรม = ไม่ได้กำแล้ว (และพร้อมทุบครั้งใหม่)
      if (this.openFrames >= 2) { this.lastFistAt = -Infinity; this.armed = true; }
    }
    const fistRecent = this.clock - this.lastFistAt <= c.fistGraceSec;

    this.hist.push({ t: this.clock, x, y });
    while (this.hist.length && this.clock - this.hist[0].t > c.smashWindowSec) this.hist.shift();

    if (!this.armed) {
      this.bottomY = Math.max(this.bottomY, y);
      if (this.bottomY - y >= c.rearmRise) this.armed = true;
      return;
    }
    if (!fistRecent || this.clock - this.lastSmashAt < c.smashCooldownSec) return;
    let top = this.hist[0];
    for (const p of this.hist) if (p.y < top.y) top = p;
    if (y - top.y >= c.smashDrop) this.smash(top.x, top.y, x, y, playing);
  }

  /** ทุบ: เหวี่ยงค้อน + ตรวจโดนตามแนวที่ฟาดลง (x0,y0 → x1,y1) */
  private smash(x0: number, y0: number, x1: number, y1: number, playing: boolean) {
    this.swing = 1;
    this.armed = false;
    this.bottomY = y1;
    this.lastSmashAt = this.clock;
    this.hist = [];
    if (!playing) return;
    // ตัวที่ขึ้นกรอบอยู่ (หรือเพิ่งหาย) ถ้าไม่มี ดูจุดที่มือฟาดลงจริง (กล้อง: ค้อนบนจอตามหลังมืออยู่เล็กน้อย)
    const marked = this.clock - this.lastTargetAt <= Config.mission2.aim.keepSec ? this.lastTarget : null;
    const t = marked && this.hittable(marked) ? marked : this.pickTarget({ x: x1, y: y1 });
    if (t) this.hit(t);
    else this.tryHit(x1, y1, x0, y0);
  }

  /** ตีได้ไหม: ตัวที่โดนตีแล้ว / งง ๆ เดินกลับ / หนีไปมือเปล่า ตีไม่ได้ */
  private hittable(t: Thief) {
    if (t.state === "hit" || t.state === "confused") return false;
    return t.state !== "flee" || (!!t.carrying && Config.mission2.canRecoverStolenEgg);
  }

  /** มือ (พิกัดจอ) → ตำแหน่งค้อนในฉาก */
  private handPoint(h: { x: number; y: number }) {
    return this.ctx.scene.screenToWorld(clamp(h.x, 0, 1), clamp(h.y, 0.05, 0.98), 2.5);
  }

  /** ขโมยที่หัวค้อนอยู่เหนือหัวหรือทับตัวอยู่ ตามที่เห็นบนจอ (ถ้าซ้อนกันหลายตัว เอาตัวที่ตรงที่สุด ตัวที่เล็งอยู่แล้วได้เปรียบ) */
  private pickTarget(hand: { x: number; y: number }): Thief | null {
    const a = Config.mission2.aim;
    if (!a.enabled) return null;
    const sc = this.ctx.scene;
    const W = window.innerWidth, H = window.innerHeight;
    const head = this.handPoint(hand);
    const s = this.L.thief * 0.55, side = this.active === 0 ? -1 : 1;
    head.x -= side * 0.3 * s * Math.sin(HAMMER_REST);
    head.y += 0.3 * s * Math.cos(HAMMER_REST);
    const hm = sc.worldToScreen(head);
    let best: Thief | null = null, bestD = Infinity;
    for (const t of this.thieves.active) {
      if (!this.hittable(t)) continue;
      const feet = sc.worldToScreen(t.dino.root.position);
      const top = sc.worldToScreen(t.dino.root.position.clone().setY(t.dino.root.position.y + t.dino.worldHeight));
      const tall = (feet.y - top.y) * H;
      const stick = t === this.target ? a.stick : 1;
      const off = (Math.abs(hm.x - (feet.x + top.x) / 2) * W) / tall / stick;
      const up = ((feet.y - hm.y) * H) / tall; // 0 = เท้า, 1 = ยอดหัว
      if (off > a.side || up < 0 || up > 1 + a.above * stick) continue;
      if (off < bestD) { best = t; bestD = off; }
    }
    return best;
  }

  /** ค้อนตามมือตลอด ยกเว้นจังหวะทุบโดน หัวค้อนฟาดลงกลางหัวตัวที่โดนแล้วกลับมาที่มือ */
  private updateHammer(dt: number, input: GestureState, camera: boolean) {
    const hm = this.hammer;
    const h = this.active === null ? null : input.hands[this.active];
    const appear = !hm.visible; // เพิ่งเห็นมือ → ค้อนขึ้นที่มือเลย ไม่ลอยมาจากที่เดิม
    hm.visible = !!h?.visible;
    if (!h || !h.visible) return;
    const s = this.L.thief * 0.55;
    hm.scale.setScalar(s);
    // กำมือค้าง (และพร้อมทุบ) → ง้างค้อนขึ้น
    const holding = camera ? this.clock - this.lastFistAt <= Config.mission2.fistGraceSec && this.armed : h.fist;
    this.ready = damp(this.ready, holding ? 1 : 0, 14, dt);
    this.swing = Math.max(0, this.swing - dt * 4);
    const k = Math.sin(this.swing * Math.PI);
    // ค้อนหมุนรอบมือจับเหมือนคนถือจริง มือจับอยู่ฝั่งเดียวกับมือที่ใช้
    // (ระยะในโมเดล createHammer: มือจับ → หัวค้อน 1.2, มือจับ → จุดหมุน 0.9, หัวค้อนครึ่งหนึ่ง 0.45)
    const side = this.active === 0 ? -1 : 1;
    const to = this.handPoint(h);
    to.x += side * 0.9 * s * Math.sin(HAMMER_REST);
    to.y -= 0.9 * s * Math.cos(HAMMER_REST);
    const t = this.struck;
    if (t && t.t < Config.mission2.hitPauseSec) {
      const ahead = t.dino instanceof ThiefModel ? Config.visual.thief.headForward : 0;
      to.copy(t.dino.root.position);
      to.x += this.facing(t) * ahead * t.dino.worldHeight + side * 1.2 * s;
      to.y += t.dino.worldHeight + 0.45 * s;
    }
    if (appear) this.grip.copy(to);
    this.grip.x = damp(this.grip.x, to.x, 30, dt);
    this.grip.y = damp(this.grip.y, to.y, 30, dt);
    this.grip.z = damp(this.grip.z, to.z, 30, dt);
    this.angle = damp(this.angle, side * lerp(HAMMER_REST - this.ready * 0.4, Math.PI / 2, k), 25, dt);
    const pivot = hm.userData.pivot as THREE.Group;
    pivot.rotation.x = -0.2;
    pivot.rotation.z = this.angle;
    hm.position.set(this.grip.x - 0.9 * s * Math.sin(this.angle), this.grip.y + 0.9 * s * Math.cos(this.angle), this.grip.z);
  }

  /** ทิศที่ขโมยหันหน้า: 1 = ขวา, -1 = ซ้าย */
  private facing(t: Thief): 1 | -1 {
    return t.dino instanceof ThiefModel ? t.dino.facing : t.dino.root.rotation.y >= 0 ? 1 : -1;
  }

  /** ตัวบอกเป้า: กรอบสี่เหลี่ยมรอบขโมยที่ค้อนเล็งอยู่ */
  private updateMarker(dt: number) {
    const t = this.target;
    const show = t !== null && this.hammer.visible && this.hittable(t);
    const h = show ? t.dino.worldHeight : 0;
    this.marker.update(dt, show ? { id: t, at: t.dino.root.position, w: h * Config.mission2.aim.frameWidth, h } : null);
  }

  /** ตรวจว่าทุบโดนขโมยตัวไหน (ระยะเผื่อ +30% ของขนาดตัว) ตลอดแนวที่ฟาดลง */
  private tryHit(nx: number, ny: number, nx0 = nx, ny0 = ny) {
    const sc = this.ctx.scene;
    const W = window.innerWidth, H = window.innerHeight;
    let best: Thief | null = null, bestD = Infinity;
    for (const t of this.thieves.active) {
      if (!this.hittable(t)) continue;
      const h = t.dino.worldHeight;
      const center = t.dino.root.position.clone().add(new THREE.Vector3(0, h * 0.5, 0));
      const s = sc.worldToScreen(center);
      const top = sc.worldToScreen(center.clone().add(new THREE.Vector3(0, h * 0.5, 0)));
      const rPx = Math.abs(top.y - s.y) * H * (1 + Config.mission2.hitRadiusPadding);
      const d = distToSegment(s.x * W, s.y * H, nx0 * W, ny0 * H, nx * W, ny * H);
      if (d <= rPx && d < bestD) { best = t; bestD = d; }
    }
    const at = sc.screenToWorld(nx, ny, 2.5);
    if (!best) {
      this.ctx.audio.play("whiff");
      this.ctx.particles.emit("puff", at, { count: 4, color: 0xffffff, speed: 2, up: 0.5, gravity: 0, life: 0.4, size: 0.6 });
      return;
    }
    this.hit(best);
  }

  /** ทุบโดนขโมย t: กระเด็น + คะแนน (ถ้าถือไข่อยู่ ไข่กลับรัง) */
  private hit(t: Thief) {
    this.struck = t;
    this.cheer = Config.visual.hero.cheerSec;
    const wasCarrying = t.carrying;
    t.state = "hit";
    t.t = 0;
    t.vel.set(t.side * rand(6, 9), rand(9, 12), -rand(1, 3));
    t.dino.walking = 0;
    t.dino.setExpression("dizzy");
    t.stars.visible = true;
    const hitPos = t.dino.root.position.clone().add(new THREE.Vector3(0, t.dino.worldHeight * 0.6, 0.5));
    this.score(Config.mission2.hitPoints, hitPos, "big");
    if (!this.demo) this.session.thievesHit++;
    this.ctx.audio.play("hit");
    this.ctx.scene.addShake(0.15);
    this.ctx.particles.emit("puff", hitPos, { count: 6, color: 0xffffff, speed: 3, up: 1, gravity: 0, life: 0.5, size: 1, grow: 1 });
    this.ctx.particles.burst(Config.visual.fx.smash, hitPos);
    // ตีขโมยที่กำลังหนีพร้อมไข่ → ไข่กลับรัง
    if (wasCarrying) {
      t.carrying = null;
      const egg = wasCarrying;
      const world = new THREE.Vector3();
      egg.obj.getWorldPosition(world);
      this.group.attach(egg.obj);
      egg.obj.scale.setScalar(this.L.eggSize);
      this.eggs.push(egg);
      this.arrangeEggs();
      this.score(Config.mission2.stolenRecoverPoints, world, "gold");
      this.ctx.audio.play("catchSpotted");
    }
  }

  private reachNest(t: Thief) {
    if (this.eggs.length <= 1) {
      // ห้ามขโมยไข่ใบสุดท้าย: ขโมยงง ๆ แล้วเดินกลับ
      t.state = "confused";
      t.dino.setExpression("surprised");
      this.turnBack(t);
      this.ctx.ui.popup("?", this.ctx.scene.worldToScreen(t.dino.root.position.clone().add(new THREE.Vector3(0, t.dino.worldHeight + 0.4, 0))), "");
      return;
    }
    // ขโมยไข่เกรดต่ำสุด
    let idx = 0;
    this.eggs.forEach((e, i) => { if (gradeOf(e.type) < gradeOf(this.eggs[idx].type)) idx = i; });
    const egg = this.eggs.splice(idx, 1)[0];
    t.carrying = egg;
    t.state = "steal";
    t.t = 0;
    t.dino.walking = 0;
    t.dino.setExpression("happy");
    setEgg(egg.obj, egg.type);
    t.dino.carry.attach(egg.obj);
    const from = egg.obj.position.clone();
    this.ctx.anim.tween(0.35, (k) => {
      egg.obj.position.lerpVectors(from, new THREE.Vector3(0, -0.2, 0.1), k);
      egg.obj.scale.setScalar((this.L.eggSize / this.L.thief) * (0.8 + easeOutBack(k) * 0.2));
    });
    this.arrangeEggs();
    this.ctx.audio.play("steal");
    this.ctx.ui.popup("แย่แล้ว!", this.ctx.scene.worldToScreen(new THREE.Vector3(0, 3.2, 0)), "bad");
  }

  /** บอทสาธิต: เล็งขโมยตัวที่ใกล้รังที่สุดแล้วทุบ */
  demoInput(now: number) {
    this.demoCool -= 1 / 60;
    let target: Thief | null = null;
    for (const t of this.thieves.active) {
      if (t.state !== "walk") continue;
      if (!target || Math.abs(t.dino.root.position.x) < Math.abs(target.dino.root.position.x)) target = t;
    }
    let fist: { x: number; y: number } | null = null;
    if (target) {
      const s = this.ctx.scene.worldToScreen(target.dino.root.position.clone().add(new THREE.Vector3(0, target.dino.worldHeight * 0.5, 0)));
      this.demoPos.x += (s.x - this.demoPos.x) * 0.15;
      this.demoPos.y += (s.y - this.demoPos.y) * 0.15;
      const close = Math.hypot(s.x - this.demoPos.x, s.y - this.demoPos.y) < 0.03;
      if (close && Math.abs(target.dino.root.position.x) < this.L.edge * 0.55 && this.demoCool <= 0) {
        fist = { ...this.demoPos };
        this.demoCool = 0.6;
      }
    }
    void now;
    return botState({ right: { ...this.demoPos, fist: !!fist }, fist });
  }
}

/** ระยะจากจุด (px,py) ถึงเส้นตรง (ax,ay)-(bx,by) */
function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1) : 0;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}
