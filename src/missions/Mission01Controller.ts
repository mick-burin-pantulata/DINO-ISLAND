/**
 * Mission 01 — Catch & Collect
 * แบมือสองข้างแล้วเลื่อนซ้าย-ขวาเพื่อคุมตะกร้ารับไข่ที่ตกจากฟ้า หลบก้อนหินลาวา
 */
import * as THREE from "three";
import { Config, type EggType } from "../config";
import { Pool, clamp, damp, lerp, rand } from "../core/utils";
import { GameSession, gradeOf } from "../game/GameSession";
import type { GestureState } from "../input/types";
import { createBasket, createEgg, createLavaRock, EGG_WIDTH, setEgg } from "../scene/CharacterManager";
import { createHero } from "../scene/HeroModel";
import { LAYER, pileLayout } from "../scene/pictures";
import { Mission, botState, type GameContext } from "./Mission";

interface Faller {
  obj: THREE.Group;
  kind: EggType | "lava";
  spin: THREE.Vector3;
  wobble: number;
  /** รับได้แล้ว กำลังหล่นลงไปในตะกร้า */
  landing: boolean;
}

/** ไข่ที่กองอยู่ในตะกร้า 1 ใบ */
interface PileEgg {
  type: EggType;
  obj: THREE.Group;
  spot: THREE.Vector3;
  tilt: number;
}

export class Mission01Controller extends Mission {
  readonly index = 0;
  readonly duration = Config.mission1.durationSec;

  private basket = createBasket();
  private hero = createHero();
  /** พระเอกยังดีใจที่รับไข่ได้อีกกี่วินาที */
  private cheer = 0;
  private eggPool: Pool<Faller>;
  private lavaPool: Pool<Faller>;
  private spawnT = 0;
  private lavaT = 0;
  private combo = 0;
  private stun = 0;
  private basketX = 0;
  private basketVX = 0;
  /** จำนวนมือที่เห็นเปลี่ยน → จุดกลางมือกระโดด เก็บส่วนต่างไว้แล้วค่อย ๆ ลดเป็น 0 */
  private handsSeen = "";
  private handX = 0.5;
  private handShift = 0;
  /** layout (คำนวณตอนเริ่มด่านตามขนาดจอ) */
  private L = { top: 10, catchY: 1, basketY: 0, minX: -8, maxX: 8, eggSize: 1.5, basketScale: 1, halfCatch: 1, bottom: -3, width: 18 };
  /** ที่ว่างในกองไข่ (สูงสุด nestMax ใบ) และจำนวนที่ใช้ไปแล้ว */
  private pile: PileEgg[] = [];
  private piled = 0;
  /** ไข่ในกองเอนตามแรงเหวี่ยงตะกร้า และยุบตัวตอนมีใบใหม่หล่นลงมา */
  private sway = 0;
  private jolt = 0;
  private demoTarget = 0.5;

  constructor(ctx: GameContext) {
    super(ctx);
    const mk = (kind: EggType | "lava") => (): Faller => {
      const obj = kind === "lava" ? createLavaRock() : createEgg("normal");
      if (kind === "lava") obj.traverse((o) => {
        // วาดคั่นระหว่างตัวตะกร้ากับขอบหน้า จะได้หล่นลงไปข้างในได้เหมือนไข่ (ตั้งที่ mesh เท่านั้น ตั้งที่ Group จะข้ามลำดับ)
        if (!(o instanceof THREE.Mesh)) return;
        o.renderOrder = LAYER.egg;
        (o.material as THREE.Material).transparent = true;
      });
      obj.visible = false;
      this.group.add(obj);
      return { obj, kind, spin: new THREE.Vector3(), wobble: 0, landing: false };
    };
    const show = (f: Faller) => { f.obj.visible = true; f.landing = false; };
    const hide = (f: Faller) => { f.obj.visible = false; this.group.add(f.obj); };
    this.eggPool = new Pool(mk("normal"), show, hide).prewarm(24);
    this.lavaPool = new Pool(mk("lava"), show, hide).prewarm(4);
    this.group.add(this.basket, this.hero.root);
    const c = Config.mission1, bed = this.basket.userData.bedY as number;
    this.pile = pileLayout(c.nestMax).map(({ x, row }, i) => {
      const obj = createEgg("normal", c.pileEggSize);
      const spot = new THREE.Vector3(x * c.pileEggSize * EGG_WIDTH * 0.8, bed + row * c.pileEggSize * 0.24, -row * 0.06);
      this.basket.add(obj);
      return { type: "normal", obj, spot, tilt: x * -0.22 + (i % 2 ? 0.1 : -0.08) };
    });
  }

  private layout() {
    const sc = this.ctx.scene;
    const width = sc.visibleWidth(0, 0.8);
    const eggSize = (Config.visual.eggScreenRatio * width) / 0.78;
    const basketScale = (Config.mission1.basketCatchWidth * width) / 1.6;
    const basketY = 0.02; // วางบนพื้นพอดี (ต่ำกว่านี้พื้นจะบังก้นตะกร้า)
    const catchY = basketY + (this.basket.userData.catchY as number) * basketScale;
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
    this.handsSeen = "";
    this.handShift = 0;
    this.basket.scale.setScalar(this.L.basketScale);
    this.basket.position.set(0, this.L.basketY, 0);
    this.setBurnt(false);
    this.ctx.anim.kill(this);
    this.pile.forEach((e) => (e.obj.visible = false));
    this.piled = 0;
    this.sway = this.jolt = 0;
    if (!this.demo) this.session.caught = [];
    const heroScale = (Config.visual.dinoScreenRatio * this.L.width) / 0.9;
    this.hero.root.scale.setScalar(heroScale * 0.9);
    this.hero.root.position.set(this.L.minX - heroScale * 0.3, 0, -2.5);
    this.hero.root.rotation.y = 0.5;
    this.hero.reset();
    this.cheer = 0;
  }

  protected onExit() {
    this.ctx.anim.kill(this);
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
      setEgg(f.obj, kind, true);
      f.obj.children[0].castShadow = true;
      f.obj.scale.setScalar(L.eggSize);
    } else {
      f.obj.scale.setScalar(L.eggSize * 0.95);
    }
    f.obj.position.set(rand(L.minX, L.maxX), L.top, rand(-0.2, 0.2));
    f.obj.rotation.set(0, 0, 0);
    f.obj.children[0].rotation.set(0, 0, 0);
    f.spin.set(rand(-1.5, 1.5), rand(-1, 1), rand(-1.5, 1.5));
    f.wobble = rand(0, 6);
  }

  protected onUpdate(dt: number, input: GestureState, playing: boolean) {
    const c = Config.mission1, L = this.L;
    // พระเอกมองตามตะกร้า ดีใจตอนรับไข่ได้ ตกใจตอนตะกร้าไหม้
    this.cheer = Math.max(0, this.cheer - dt);
    const cheering = this.cheer > 0 && this.stun <= 0;
    this.hero.setExpression(this.stun > 0 ? "surprised" : cheering ? "happy" : "normal");
    this.hero.lookX = this.basketX;
    this.hero.update(dt);

    // ----- ตะกร้าตามมือ (เฉลี่ยมือที่มองเห็น) -----
    const vis = input.hands.filter((h) => h.visible);
    if (vis.length) {
      const mid = vis.reduce((a, h) => a + h.x, 0) / vis.length;
      const seen = input.hands.map((h) => (h.visible ? 1 : 0)).join("");
      if (this.handsSeen && seen !== this.handsSeen) this.handShift = this.handX - mid;
      this.handsSeen = seen;
      this.handShift = damp(this.handShift, 0, c.handShiftEase, dt);
      this.handX = mid + this.handShift;
    }
    if (vis.length && this.stun <= 0) {
      const nx = this.handX;
      const tx = clamp(this.ctx.scene.screenToWorld(clamp(nx, 0, 1), 0.86).x, L.minX - 0.5, L.maxX + 0.5);
      const prev = this.basketX;
      this.basketX = damp(this.basketX, tx, c.basketFollow, dt);
      this.basketVX = (this.basketX - prev) / Math.max(dt, 1e-3);
    } else this.basketVX *= 0.8;
    this.basket.rotation.z = clamp(-this.basketVX * 0.012, -0.25, 0.25);
    // เอียงรอบปากตะกร้า ปากจึงตรงกับจุดรับไข่เสมอ
    this.basket.position.x = this.basketX + Math.sin(this.basket.rotation.z) * (L.catchY - L.basketY);
    if (this.stun > 0) {
      this.stun -= dt;
      this.basket.position.x += Math.sin(this.elapsed * 60) * 0.05;
      if (Math.random() < dt * 14) this.ctx.particles.emit("puff", new THREE.Vector3(this.basketX + rand(-0.6, 0.6), L.catchY + 0.3, 0.3), { count: 1, color: 0x6b6b6b, speed: 0.4, up: 2, gravity: -1, life: 1, size: 1.1, grow: 1 });
      if (this.stun <= 0) this.setBurnt(false);
    }
    this.updatePile(dt);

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
        if (f.landing) continue;
        const o = f.obj, body = o.children[0];
        const before = o.position.y;
        o.position.y -= v * dt;
        if (f.kind === "lava") {
          body.rotation.x += f.spin.x * dt;
          body.rotation.z += f.spin.z * dt;
        } else {
          // ไข่โคลงเคลงรอบกลางตัว ไม่หมุนรอบ (ภาพไข่มีเฉพาะด้านหน้า)
          const t = this.elapsed * 2.6 + f.wobble;
          body.rotation.set(Math.sin(t * 0.8) * 0.18, Math.cos(t * 0.7) * 0.3, Math.sin(t) * 0.26);
        }
        o.position.x += Math.sin(this.elapsed * 3 + f.wobble) * dt * 0.15;
        if (before > L.catchY && o.position.y <= L.catchY && Math.abs(o.position.x - this.basketX) < L.halfCatch) {
          this.onCatch(f);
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
    if (f.kind === "lava") {
      this.combo = 0;
      this.dropIn(f, -1, () => this.burn());
      return;
    }
    const type = f.kind;
    const pts = Config.eggs.points[type];
    this.score(pts, at, type === "gold" ? "gold" : "");
    if (!this.demo) this.session.caught.push(type);
    this.ctx.audio.play(type === "gold" ? "catchGold" : type === "spotted" ? "catchSpotted" : "catch");
    this.combo++;
    if (this.combo % c.comboCount === 0) {
      this.score(c.comboBonus, { x: this.ctx.scene.worldToScreen(at).x, y: 0.45 }, "big");
      this.ctx.ui.popup(`COMBO x${this.combo}`, { x: 0.5, y: 0.3 }, "big");
      this.ctx.audio.play("combo");
    }
    const slot = this.pickSlot(type);
    this.dropIn(f, slot, () => {
      this.cheer = Config.visual.hero.cheerSec;
      if (slot >= 0) {
        setEgg(this.pile[slot].obj, type, true);
        this.pile[slot].obj.visible = true;
      }
      this.ctx.particles.burst(Config.visual.fx.catch[type], new THREE.Vector3(this.basketX, this.L.catchY + 0.6, 0.5));
    });
  }

  /** ที่วางไข่ใบใหม่ในกอง: ที่ว่าง หรือแทนใบเกรดต่ำสุดที่ด้อยกว่า (กองนี้ = ไข่ที่จะลงรัง) · -1 = จมหายลงไปใต้กอง */
  private pickSlot(type: EggType) {
    if (this.demo) return -1;
    let slot = -1;
    if (this.piled < this.pile.length) slot = this.piled++;
    else this.pile.forEach((e, i) => { if (gradeOf(e.type) < gradeOf(slot < 0 ? type : this.pile[slot].type)) slot = i; });
    if (slot >= 0) this.pile[slot].type = type;
    return slot;
  }

  /** หล่นผ่านปากตะกร้าลงไปถึงกองไข่ (ขอบหน้าบังไว้) ถึงแล้วตะกร้ายุบรับน้ำหนัก */
  private dropIn(f: Faller, slot: number, onLand: () => void) {
    f.landing = true;
    const o = f.obj, body = o.children[0] as THREE.Mesh;
    body.castShadow = false;
    this.basket.attach(o); // ย้ายไปอยู่ในตะกร้า จะได้เคลื่อนไปพร้อมกัน
    const c = Config.mission1;
    // ไม่มีที่ในกอง = จมลงไปใต้กองจนมองไม่เห็น (จุดหมุนของลาวาอยู่กลางก้อน ของไข่อยู่ที่ก้น จึงลงลึกไม่เท่ากัน)
    const sink = (this.basket.userData.bedY as number) - c.pileEggSize * (f.kind === "lava" ? 0.6 : 1.2);
    const to = slot >= 0 ? this.pile[slot].spot : new THREE.Vector3(0, sink, -0.1);
    const tilt = slot >= 0 ? this.pile[slot].tilt : 0;
    const p = o.position.clone(), s = o.scale.x, r = body.rotation.clone(), turn = o.rotation.z;
    this.ctx.anim.tween(c.dropSec, (k) => {
      const side = 1 - (1 - k) ** 2; // ไถลเข้ากลางปากก่อน แล้วค่อยลงก้น
      o.position.set(lerp(p.x, to.x, side), lerp(p.y, to.y, k), lerp(p.z, to.z, k));
      o.scale.setScalar(lerp(s, c.pileEggSize, k));
      o.rotation.z = turn * (1 - k);
      if (f.kind !== "lava") body.rotation.set(r.x * (1 - k), r.y * (1 - k), lerp(r.z, tilt, k));
    }, {
      tag: this,
      onDone: () => {
        (f.kind === "lava" ? this.lavaPool : this.eggPool).release(f);
        this.jolt = 1;
        this.squash();
        onLand();
      },
    });
  }

  /** ก้อนลาวาลงถึงก้นตะกร้า: ไหม้และขยับไม่ได้ครู่หนึ่ง */
  private burn() {
    const at = new THREE.Vector3(this.basketX, this.L.catchY + 0.6, 0.5);
    this.stun = Config.mission1.lavaStunSec;
    this.setBurnt(true);
    this.ctx.audio.play("lava");
    this.ctx.audio.play("burn");
    this.ctx.scene.addShake(0.35);
    this.ctx.particles.emit("puff", at, { count: 14, color: [0x5a4a44, 0x8a7a70], speed: 3, up: 3, gravity: -1, life: 1.1, size: 1, grow: 1.4 });
    this.ctx.particles.burst(Config.visual.fx.lava, at);
    this.ctx.ui.popup("ร้อน!", this.ctx.scene.worldToScreen(at), "bad");
  }

  /** กองไข่ในตะกร้าเอนตามแรงเหวี่ยง และยุบลงแล้วเด้งกลับตอนมีใบใหม่หล่นลงมา */
  private updatePile(dt: number) {
    this.sway = damp(this.sway, clamp(this.basketVX * 0.012, -0.22, 0.22), 9, dt);
    this.jolt = Math.max(0, this.jolt - dt * 3.5);
    const dip = Math.sin((1 - this.jolt) * Math.PI * 2) * this.jolt * 0.06;
    for (const e of this.pile) {
      if (!e.obj.visible) continue;
      e.obj.position.set(e.spot.x - this.sway * 0.25, e.spot.y - dip, e.spot.z);
      e.obj.children[0].rotation.z = e.tilt + this.sway;
    }
  }

  private squash() {
    const s = this.L.basketScale;
    this.ctx.anim.tween(0.3, (t) => {
      const k = Math.sin(t * Math.PI);
      this.basket.scale.set(s * (1 + k * 0.07), s * (1 - k * 0.1), s);
    }, { tag: this });
  }

  private setBurnt(b: boolean) {
    for (const m of this.basket.userData.mats as (THREE.MeshBasicMaterial | THREE.MeshStandardMaterial)[]) m.color.set(b ? 0x3a2a22 : 0xffffff);
  }

  /** บอทสาธิต: ไล่รับไข่ที่ใกล้ตะกร้าที่สุด หลบลาวา */
  demoInput(now: number) {
    let best: Faller | null = null;
    for (const f of this.eggPool.active) {
      if (f.landing || f.obj.position.y < this.L.catchY) continue;
      if (!best || f.obj.position.y < best.obj.position.y) best = f;
    }
    let tx = best ? best.obj.position.x : this.basketX;
    for (const f of this.lavaPool.active) {
      if (!f.landing && f.obj.position.y > this.L.catchY && f.obj.position.y < this.L.catchY + 4 && Math.abs(f.obj.position.x - tx) < this.L.halfCatch * 1.3) {
        tx += f.obj.position.x > tx ? -this.L.halfCatch * 2 : this.L.halfCatch * 2;
      }
    }
    const nx = 0.5 + tx / this.L.width;
    this.demoTarget += (nx - this.demoTarget) * 0.25;
    void now;
    return botState({ right: { x: this.demoTarget, y: 0.7 } });
  }
}
