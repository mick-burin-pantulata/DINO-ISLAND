/**
 * Mission 02 — Protect the Nest
 * ไข่จากภารกิจแรกอยู่ในรังกลางฉาก ไดโนขโมยเดินเข้ามาจากซ้าย-ขวา
 * ใช้มือเล็ง (ค้อน) แล้วกำมือเพื่อทุบ
 */
import * as THREE from "three";
import { Config, type EggType } from "../config";
import { Pool, clamp, damp, easeOutBack, lerp, rand } from "../core/utils";
import { gradeOf } from "../game/GameSession";
import type { GestureState } from "../input/types";
import { createEgg, createHammer, createNest, Dino, DINO_STYLES, textSprite } from "../scene/CharacterManager";
import { Mission, botState, type GameContext } from "./Mission";

type ThiefState = "walk" | "steal" | "flee" | "hit" | "confused";

interface Thief {
  dino: Dino;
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

  private nest = createNest(1.7);
  private hero = new Dino(DINO_STYLES.hero);
  private hammers = [createHammer(), createHammer()];
  private swing = [0, 0];
  private eggs: { type: EggType; obj: THREE.Group }[] = [];
  private thieves: Pool<Thief>;
  private spawnT = 1.2;
  private lastSide: -1 | 1 = 1;
  private L = { edge: 12, nestEdge: 2.4, scale: 2.4, width: 18, eggSize: 1 };
  private demoCool = 0;
  private demoPos = { x: 0.5, y: 0.6 };

  constructor(ctx: GameContext) {
    super(ctx);
    this.thieves = new Pool<Thief>(
      () => {
        const dino = new Dino(DINO_STYLES.thief);
        const stars = new THREE.Group();
        for (let i = 0; i < 3; i++) {
          const s = textSprite("★", "#ffd23f", "#8a5a00", 0.32);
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
    this.hammers.forEach((h) => { h.visible = false; this.group.add(h); });
    this.group.add(this.nest, this.hero.root);
  }

  private layout() {
    const sc = this.ctx.scene;
    const width = sc.visibleWidth(0, 0.75);
    const scale = (Config.visual.dinoScreenRatio * width) / 0.9;
    const nestScale = (width * 0.16) / 3.4;
    this.L = {
      width,
      scale,
      edge: width / 2 + scale * 0.8,
      nestEdge: 1.7 * nestScale * 1.25 + scale * 0.35,
      eggSize: Math.max(1.05, (Config.visual.eggScreenRatio * width) / 0.78 * 0.62),
    };
    this.nest.scale.setScalar(nestScale);
  }

  protected onEnter() {
    this.ctx.scene.snapGameCamera();
    this.layout();
    this.nest.position.set(0, 0, 0.5);
    this.hero.root.scale.setScalar(this.L.scale * 0.95);
    this.hero.root.position.set(0, 0, -2.6);
    this.hero.root.rotation.y = 0;
    this.hero.setExpression("normal");
    this.spawnT = 1.0;
    this.eggs.forEach((e) => e.obj.removeFromParent());
    const types = this.demo ? (["gold", "spotted", "spotted", "normal", "normal"] as EggType[]) : this.session.nestEggs;
    this.eggs = types.map((type) => ({ type, obj: createEgg(type, this.L.eggSize) }));
    this.eggs.forEach((e) => this.group.add(e.obj));
    this.arrangeEggs(true);
  }

  protected onExit() {
    this.thieves.releaseAll();
    this.hammers.forEach((h) => (h.visible = false));
    if (!this.demo) this.session.nestEggs = this.eggs.map((e) => e.type);
  }

  /** จัดไข่ในรังเป็นวง (และอัปเดตข้อมูลไข่ในรังของรอบนี้ทันที) */
  private arrangeEggs(instant = false) {
    if (!this.demo) this.session.nestEggs = this.eggs.map((e) => e.type);
    const n = this.eggs.length;
    const r = n <= 1 ? 0 : 0.55 * this.nest.scale.x * (n > 4 ? 1.1 : 0.9);
    this.eggs.forEach((e, i) => {
      const a = (i / Math.max(1, n)) * Math.PI * 2 + 0.3;
      const target = new THREE.Vector3(Math.cos(a) * r, 0.45 * this.nest.scale.x, 0.5 + Math.sin(a) * r * 0.6);
      e.obj.rotation.set(0, 0, Math.sin(a) * 0.2);
      if (instant) e.obj.position.copy(target);
      else {
        const from = e.obj.position.clone();
        this.ctx.anim.tween(0.4, (t) => e.obj.position.lerpVectors(from, target, t));
      }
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
    t.dino.root.scale.setScalar(this.L.scale);
    t.dino.root.position.set(side * this.L.edge, 0, rand(0.2, 1.4));
    t.dino.root.rotation.set(0, -side * 1.1, 0);
  }

  private get walkSpeed() {
    return (this.L.edge - this.L.nestEdge) / Config.mission2.walkTimeSec;
  }

  protected onUpdate(dt: number, input: GestureState, playing: boolean) {
    const c = Config.mission2;
    this.hero.update(dt);
    this.eggs.forEach((e, i) => (e.obj.rotation.z = Math.sin(this.elapsed * 3 + i) * 0.08));

    // ----- ค้อนตามมือ -----
    input.hands.forEach((h, i) => {
      const hm = this.hammers[i];
      hm.visible = h.visible;
      if (!h.visible) return;
      const p = this.ctx.scene.screenToWorld(clamp(h.x, 0, 1), clamp(h.y, 0.05, 0.98), 2.5);
      hm.position.x = damp(hm.position.x, p.x, 30, dt);
      hm.position.y = damp(hm.position.y, p.y, 30, dt);
      hm.position.z = p.z;
      hm.scale.setScalar(this.L.scale * 0.55);
      this.swing[i] = Math.max(0, this.swing[i] - dt * 4);
      const k = this.swing[i];
      const pivot = hm.userData.pivot as THREE.Group;
      pivot.rotation.z = (i === 0 ? -1 : 1) * (0.5 - Math.sin(k * Math.PI) * 1.3);
      pivot.rotation.x = -0.2;
    });

    for (const ev of input.fistEvents) {
      this.swing[ev.hand] = 1;
      if (playing) this.tryHit(ev.x, ev.y);
    }

    // ----- ศัตรู -----
    if (playing) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnThief();
        this.spawnT = lerp(c.spawnIntervalStartSec, c.spawnIntervalEndSec, clamp(this.elapsed / this.duration, 0, 1));
      }
    }
    let worried = false;
    for (const t of [...this.thieves.active]) {
      t.dino.update(dt);
      t.t += dt;
      const p = t.dino.root.position;
      if (t.state === "walk") {
        if (!playing) continue;
        p.x -= t.side * this.walkSpeed * dt;
        if (Math.abs(p.x) < this.L.edge * 0.6) worried = true;
        if (t.side * p.x <= this.L.nestEdge) this.reachNest(t);
      } else if (t.state === "steal") {
        if (t.t > 0.45) {
          t.state = "flee";
          t.dino.root.rotation.y = t.side * 1.1;
          t.dino.walking = 1.3;
        }
      } else if (t.state === "flee" || t.state === "confused") {
        p.x += t.side * this.walkSpeed * 1.5 * dt;
        if (Math.abs(p.x) > this.L.edge + 1) {
          if (t.carrying && !this.demo) this.ctx.ui.popup("ไข่ถูกขโมย!", this.ctx.scene.worldToScreen(new THREE.Vector3(p.x * 0.7, 3, 0)), "bad");
          this.thieves.release(t);
        }
      } else if (t.state === "hit") {
        t.vel.y -= 22 * dt;
        p.addScaledVector(t.vel, dt);
        t.dino.root.rotation.z += t.side * 8 * dt;
        t.stars.rotation.y += dt * 8;
        if (p.y < -6 || t.t > 1.6) this.thieves.release(t);
      }
    }
    this.hero.setExpression(worried ? "surprised" : "happy");
    this.hero.hop = worried ? 0 : Math.abs(Math.sin(this.elapsed * 4)) * 0.12;
  }

  /** ตรวจว่ากำมือโดนขโมยตัวไหน (ระยะเผื่อ +30% ของขนาดตัว) */
  private tryHit(nx: number, ny: number) {
    const sc = this.ctx.scene;
    const W = window.innerWidth, H = window.innerHeight;
    let best: Thief | null = null, bestD = Infinity;
    for (const t of this.thieves.active) {
      if (t.state === "hit") continue;
      if (t.state === "confused" || (t.state === "flee" && !(t.carrying && Config.mission2.canRecoverStolenEgg))) continue;
      const h = t.dino.worldHeight;
      const center = t.dino.root.position.clone().add(new THREE.Vector3(0, h * 0.5, 0));
      const s = sc.worldToScreen(center);
      const top = sc.worldToScreen(center.clone().add(new THREE.Vector3(0, h * 0.5, 0)));
      const rPx = Math.abs(top.y - s.y) * H * (1 + Config.mission2.hitRadiusPadding);
      const d = Math.hypot((s.x - nx) * W, (s.y - ny) * H);
      if (d <= rPx && d < bestD) { best = t; bestD = d; }
    }
    const at = sc.screenToWorld(nx, ny, 2.5);
    if (!best) {
      this.ctx.audio.play("whiff");
      this.ctx.particles.emit("puff", at, { count: 4, color: 0xffffff, speed: 2, up: 0.5, gravity: 0, life: 0.4, size: 0.6 });
      return;
    }
    const t = best;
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
    this.ctx.particles.emit("star", hitPos, { count: 12, color: [0xffd23f, 0xffffff], speed: 6, up: 3, life: 0.8, size: 0.6 });
    this.ctx.particles.emit("puff", hitPos, { count: 6, color: 0xffffff, speed: 3, up: 1, gravity: 0, life: 0.5, size: 1, grow: 1 });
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
      t.dino.root.rotation.y = t.side * 1.1;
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
    t.dino.carry.attach(egg.obj);
    const from = egg.obj.position.clone();
    this.ctx.anim.tween(0.35, (k) => {
      egg.obj.position.lerpVectors(from, new THREE.Vector3(0, -0.2, 0.1), k);
      egg.obj.scale.setScalar((this.L.eggSize / this.L.scale) * (0.8 + easeOutBack(k) * 0.2));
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
