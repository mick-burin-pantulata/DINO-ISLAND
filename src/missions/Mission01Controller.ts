/**
 * Mission 01 — Catch & Collect
 * แบมือสองข้างแล้วเลื่อนซ้าย-ขวาเพื่อคุมตะกร้ารับไข่ที่ตกจากฟ้า หลบก้อนหินลาวา
 */
import * as THREE from "three";
import { Config, type EggType } from "../config";
import { Pool, clamp, damp, easeOutBack, rand } from "../core/utils";
import { GameSession, gradeOf } from "../game/GameSession";
import type { GestureState } from "../input/types";
import { createBasket, createEgg, createLavaRock, Dino, DINO_STYLES, eggMaterial } from "../scene/CharacterManager";
import { Mission, botState, type GameContext } from "./Mission";

interface Faller {
  obj: THREE.Group;
  kind: EggType | "lava";
  spin: THREE.Vector3;
  wobble: number;
}

export class Mission01Controller extends Mission {
  readonly index = 0;
  readonly duration = Config.mission1.durationSec;

  private basket = createBasket();
  private hero = new Dino(DINO_STYLES.hero);
  private eggPool: Pool<Faller>;
  private lavaPool: Pool<Faller>;
  private spawnT = 0;
  private lavaT = 0;
  private combo = 0;
  private stun = 0;
  private basketX = 0;
  private basketVX = 0;
  /** layout (คำนวณตอนเริ่มด่านตามขนาดจอ) */
  private L = { top: 10, catchY: 1, basketY: 0, minX: -8, maxX: 8, eggSize: 1.5, basketScale: 1, halfCatch: 1, bottom: -3, width: 18 };
  private insideEggs: THREE.Group[] = [];
  private demoTarget = 0.5;

  constructor(ctx: GameContext) {
    super(ctx);
    const mk = (kind: EggType | "lava") => (): Faller => {
      const obj = kind === "lava" ? createLavaRock() : createEgg("normal");
      obj.visible = false;
      this.group.add(obj);
      return { obj, kind, spin: new THREE.Vector3(), wobble: 0 };
    };
    this.eggPool = new Pool(mk("normal"), (f) => (f.obj.visible = true), (f) => (f.obj.visible = false)).prewarm(24);
    this.lavaPool = new Pool(mk("lava"), (f) => (f.obj.visible = true), (f) => (f.obj.visible = false)).prewarm(4);
    this.group.add(this.basket, this.hero.root);
  }

  private layout() {
    const sc = this.ctx.scene;
    const width = sc.visibleWidth(0, 0.8);
    const eggSize = (Config.visual.eggScreenRatio * width) / 0.78;
    const basketScale = (Config.mission1.basketCatchWidth * width) / 1.6;
    const basketY = sc.screenToWorld(0.5, 0.86).y;
    const catchY = basketY + 0.7 * basketScale;
    const top = sc.screenToWorld(0.5, -0.1).y + eggSize;
    const minX = sc.screenToWorld(0.1, 0.8).x;
    const maxX = sc.screenToWorld(0.9, 0.8).x;
    this.L = { top, catchY, basketY, minX, maxX, eggSize, basketScale, halfCatch: 0.8 * basketScale + eggSize * 0.25, bottom: basketY - eggSize * 3, width };
  }

  protected onEnter() {
    this.ctx.scene.snapGameCamera();
    this.layout();
    this.spawnT = 0.6;
    this.lavaT = rand(Config.mission1.lavaIntervalMinSec, Config.mission1.lavaIntervalMaxSec);
    this.combo = 0;
    this.stun = 0;
    this.basketX = 0;
    this.basket.scale.setScalar(this.L.basketScale);
    this.basket.position.set(0, this.L.basketY, 0);
    this.setBurnt(false);
    this.insideEggs.forEach((e) => e.removeFromParent());
    this.insideEggs = [];
    if (!this.demo) this.session.caught = [];
    const heroScale = (Config.visual.dinoScreenRatio * this.L.width) / 0.9;
    this.hero.root.scale.setScalar(heroScale * 0.9);
    this.hero.root.position.set(this.L.minX - heroScale * 0.3, 0, -2.5);
    this.hero.root.rotation.y = 0.5;
    this.hero.setExpression("happy");
  }

  protected onExit() {
    this.eggPool.releaseAll();
    this.lavaPool.releaseAll();
    if (!this.demo) this.session.nestEggs = GameSession.pickNest(this.session.caught);
  }

  private get speedMult() {
    const c = Config.mission1;
    const pts = this.demo ? 0 : this.session.missionScores[0];
    return Math.min(c.maxSpeedMultiplier, 1 + Math.floor(pts / c.speedUpEveryPoints) * c.speedUpStep);
  }

  private get eggRain() {
    return this.timeLeft <= Config.mission1.eggRainLastSec;
  }

  private rollType(): EggType {
    const ch = Config.eggs.chance;
    const r = Math.random();
    return r < ch.gold ? "gold" : r < ch.gold + ch.spotted ? "spotted" : "normal";
  }

  private spawn(kind: EggType | "lava") {
    const f = kind === "lava" ? this.lavaPool.acquire() : this.eggPool.acquire();
    f.kind = kind;
    const L = this.L;
    if (kind !== "lava") {
      (f.obj.children[0] as THREE.Mesh).material = eggMaterial(kind);
      f.obj.scale.setScalar(L.eggSize);
    } else {
      f.obj.scale.setScalar(L.eggSize * 0.95);
    }
    f.obj.position.set(rand(L.minX, L.maxX), L.top, rand(-0.2, 0.2));
    f.obj.rotation.set(rand(-0.3, 0.3), rand(0, 6), rand(-0.3, 0.3));
    f.spin.set(rand(-1.5, 1.5), rand(-1, 1), rand(-1.5, 1.5));
    f.wobble = rand(0, 6);
  }

  protected onUpdate(dt: number, input: GestureState, playing: boolean) {
    const c = Config.mission1, L = this.L;
    this.hero.update(dt);
    this.hero.hop = Math.abs(Math.sin(this.elapsed * 5)) * 0.15;

    // ----- ตะกร้าตามมือ (เฉลี่ยมือที่มองเห็น) -----
    const vis = input.hands.filter((h) => h.visible);
    if (vis.length && this.stun <= 0) {
      const nx = vis.reduce((a, h) => a + h.x, 0) / vis.length;
      const tx = clamp(this.ctx.scene.screenToWorld(clamp(nx, 0, 1), 0.86).x, L.minX - 0.5, L.maxX + 0.5);
      const prev = this.basketX;
      this.basketX = damp(this.basketX, tx, c.basketFollow, dt);
      this.basketVX = (this.basketX - prev) / Math.max(dt, 1e-3);
    } else this.basketVX *= 0.8;
    this.basket.position.x = this.basketX;
    this.basket.rotation.z = clamp(-this.basketVX * 0.012, -0.25, 0.25);
    if (this.stun > 0) {
      this.stun -= dt;
      this.basket.position.x += Math.sin(this.elapsed * 60) * 0.05;
      if (Math.random() < dt * 14) this.ctx.particles.emit("puff", new THREE.Vector3(this.basketX + rand(-0.6, 0.6), L.catchY + 0.3, 0.3), { count: 1, color: 0x6b6b6b, speed: 0.4, up: 2, gravity: -1, life: 1, size: 1.1, grow: 1 });
      if (this.stun <= 0) this.setBurnt(false);
    }
    this.insideEggs.forEach((e, i) => (e.position.y = 0.05 + Math.sin(this.elapsed * 6 + i) * 0.02));

    if (!playing) return;

    // ----- Spawn -----
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawn(this.rollType());
      this.spawnT += this.eggRain ? c.eggRainIntervalSec : c.spawnIntervalSec;
    }
    if (!this.eggRain) {
      this.lavaT -= dt;
      if (this.lavaT <= 0) {
        this.spawn("lava");
        this.lavaT = rand(c.lavaIntervalMinSec, c.lavaIntervalMaxSec);
      }
    }

    // ----- Fall + catch -----
    const v = ((L.top - L.catchY) / c.fallTimeSec) * this.speedMult;
    for (const pool of [this.eggPool, this.lavaPool]) {
      for (const f of [...pool.active]) {
        const o = f.obj;
        const before = o.position.y;
        o.position.y -= v * dt;
        o.rotation.x += f.spin.x * dt;
        o.rotation.z += f.spin.z * dt;
        o.position.x += Math.sin(this.elapsed * 3 + f.wobble) * dt * 0.15;
        if (before > L.catchY && o.position.y <= L.catchY && Math.abs(o.position.x - this.basketX) < L.halfCatch) {
          this.onCatch(f);
          pool.release(f);
          continue;
        }
        if (o.position.y < L.bottom) {
          if (f.kind !== "lava") this.combo = 0;
          pool.release(f);
        }
      }
    }
  }

  private onCatch(f: Faller) {
    const c = Config.mission1;
    const at = new THREE.Vector3(this.basketX, this.L.catchY + 0.6, 0.5);
    this.squash();
    if (f.kind === "lava") {
      this.stun = c.lavaStunSec;
      this.combo = 0;
      this.setBurnt(true);
      this.ctx.audio.play("lava");
      this.ctx.audio.play("burn");
      this.ctx.scene.addShake(0.35);
      this.ctx.particles.emit("puff", at, { count: 14, color: [0x5a4a44, 0x8a7a70], speed: 3, up: 3, gravity: -1, life: 1.1, size: 1, grow: 1.4 });
      this.ctx.particles.emit("sparkle", at, { count: 14, color: [0xff7a2a, 0xffc040], speed: 5, up: 3, life: 0.6, size: 0.5 });
      this.ctx.ui.popup("ร้อน!", this.ctx.scene.worldToScreen(at), "bad");
      return;
    }
    const type = f.kind;
    const pts = Config.eggs.points[type];
    this.score(pts, at, type === "gold" ? "gold" : "");
    if (!this.demo) this.session.caught.push(type);
    this.ctx.audio.play(type === "gold" ? "catchGold" : type === "spotted" ? "catchSpotted" : "catch");
    const col = type === "gold" ? [0xffd23f, 0xfff1a8] : type === "spotted" ? [0x8be08a, 0xffffff] : [0xffffff, 0xfff3dc];
    this.ctx.particles.emit(type === "gold" ? "star" : "sparkle", at, { count: type === "gold" ? 16 : 10, color: col, speed: 4, up: 3, life: 0.8, size: type === "gold" ? 0.55 : 0.45 });
    this.combo++;
    if (this.combo % c.comboCount === 0) {
      this.score(c.comboBonus, { x: this.ctx.scene.worldToScreen(at).x, y: 0.45 }, "big");
      this.ctx.ui.popup(`COMBO x${this.combo}`, { x: 0.5, y: 0.3 }, "big");
      this.ctx.audio.play("combo");
    }
    this.refreshInside();
  }

  /** โชว์ไข่ที่ดีที่สุดในตะกร้า (สูงสุด 6 ใบ = ใบที่จะลงรัง) */
  private refreshInside() {
    if (this.demo) return;
    const best = [...this.session.caught].sort((a, b) => gradeOf(b) - gradeOf(a)).slice(0, Config.mission1.nestMax);
    const inside = this.basket.getObjectByName("inside")!;
    while (this.insideEggs.length < best.length) {
      const e = createEgg("normal", 0.42);
      const k = this.insideEggs.length;
      e.position.set(((k % 3) - 1) * 0.36, 0.05, (Math.floor(k / 3) - 0.5) * 0.3);
      e.rotation.z = (k % 2 ? 1 : -1) * 0.3;
      inside.add(e);
      this.insideEggs.push(e);
      this.ctx.anim.tween(0.35, (t) => e.scale.setScalar(0.42 * easeOutBack(t)));
    }
    best.forEach((t, i) => ((this.insideEggs[i].children[0] as THREE.Mesh).material = eggMaterial(t)));
  }

  private squash() {
    const s = this.L.basketScale;
    this.ctx.anim.tween(0.3, (t) => {
      const k = Math.sin(t * Math.PI);
      this.basket.scale.set(s * (1 + k * 0.15), s * (1 - k * 0.18), s * (1 + k * 0.15));
    });
  }

  private setBurnt(b: boolean) {
    const m = this.basket.userData.mat as THREE.MeshStandardMaterial;
    m.color.set(b ? 0x3a2a22 : 0xffffff);
  }

  /** บอทสาธิต: ไล่รับไข่ที่ใกล้ตะกร้าที่สุด หลบลาวา */
  demoInput(now: number) {
    let best: Faller | null = null;
    for (const f of this.eggPool.active) {
      if (f.obj.position.y < this.L.catchY) continue;
      if (!best || f.obj.position.y < best.obj.position.y) best = f;
    }
    let tx = best ? best.obj.position.x : this.basketX;
    for (const f of this.lavaPool.active) {
      if (f.obj.position.y > this.L.catchY && f.obj.position.y < this.L.catchY + 4 && Math.abs(f.obj.position.x - tx) < this.L.halfCatch * 1.3) {
        tx += f.obj.position.x > tx ? -this.L.halfCatch * 2 : this.L.halfCatch * 2;
      }
    }
    const nx = 0.5 + tx / this.L.width;
    this.demoTarget += (nx - this.demoTarget) * 0.25;
    void now;
    return botState({ right: { x: this.demoTarget, y: 0.7 } });
  }
}
