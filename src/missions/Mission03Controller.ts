/**
 * Mission 03 — Hatch a Friend
 * ท่า 67: หงายมือสองข้างแล้วสลับสูง-ต่ำ เพื่อสร้างพลังฟักไข่ทีละใบ
 * T-Rex จะตื่นเป็นระยะ ต้องหยุดนิ่ง
 */
import * as THREE from "three";
import { Config, Texts, type EggType } from "../config";
import { clamp, easeOutBack, easeOutCubic, lerp, rand, randInt } from "../core/utils";
import { gradeOf } from "../game/GameSession";
import type { GestureState } from "../input/types";
import { babyStyleFor, createEgg, createNest, Dino, DINO_STYLES, HatchEgg, nestSpots, setEgg, textSprite } from "../scene/CharacterManager";
import { createTrexModel, TrexModel } from "../scene/TrexModel";
import { Mission, botState, type GameContext } from "./Mission";

type TrexPhase = "sleep" | "warn" | "awake";

export class Mission03Controller extends Mission {
  readonly index = 2;
  readonly duration = Config.mission3.durationSec;

  private nest = createNest(1.7);
  private egg = new HatchEgg().risesFromNest();
  private queue: EggType[] = [];
  private waiting: { type: EggType; obj: THREE.Group }[] = [];
  private current: EggType | null = null;
  private progress = 0;
  private need = 8;
  private eggT = 0;
  private busy = 0;
  private babies: Dino[] = [];
  private trex: Dino | TrexModel = createTrexModel() ?? new Dino(DINO_STYLES.trex);
  private trexTop = new THREE.Vector3();
  private zzz: THREE.Sprite[] = [];
  private alert = textSprite("!", "#ff5a3c", "#ffffff", 1.2);
  private phase: TrexPhase = "sleep";
  private phaseT = 0;
  private awakeDur = 2.5;
  private violated = false;
  private schedule: number[] = [];
  private lostFlash = 0;
  private L = { eggY: 3, eggScale: 2.4, waitScale: 1.4, width: 18, babyScale: 1.2, trexScale: 3.2 };
  private demoBeatT = 0;
  private demoSide: -1 | 1 = 1;

  constructor(ctx: GameContext) {
    super(ctx);
    this.group.add(this.nest, this.egg.root, this.trex.root, this.alert);
    for (let i = 0; i < 3; i++) {
      const z = textSprite("Z", "#ffffff", "#5a7ab8", 0.7);
      this.zzz.push(z);
      this.group.add(z);
    }
  }

  private layout() {
    const sc = this.ctx.scene;
    const width = sc.visibleWidth(0, 0.6);
    const eggScale = Math.max(2.2, ((Config.visual.eggScreenRatio * 1.6) * width) / 0.78);
    const center = sc.screenToWorld(0.5, 0.31 + Config.visual.viewShift);
    this.L = {
      width,
      eggScale,
      waitScale: eggScale * 0.36,
      eggY: center.y - eggScale * 0.5,
      babyScale: (Config.visual.dinoScreenRatio * width * 0.62) / 0.9,
      trexScale: (Config.visual.dinoScreenRatio * width * 1.55) / 0.9,
    };
    this.nest.scale.setScalar((width * 0.17) / 3.4);
  }

  protected onEnter() {
    this.ctx.scene.snapGameCamera();
    this.layout();
    this.nest.position.set(0, 0, Config.visual.nest.z);
    const types: EggType[] = this.demo ? ["normal", "spotted", "gold"] : [...this.session.nestEggs];
    // ฟักไข่ธรรมดาก่อน ไข่ทองเป็นใบสุดท้าย
    this.queue = types.sort((a, b) => gradeOf(a) - gradeOf(b));
    this.waiting.forEach((w) => w.obj.removeFromParent());
    const size = this.L.waitScale;
    const spots = nestSpots(this.nest, this.queue.length, size).reverse(); // ใบที่จะฟักก่อนอยู่บนกอง
    this.waiting = this.queue.map((type, i) => {
      const obj = createEgg(type, size);
      setEgg(obj, type, true);
      obj.children[0].rotation.z = i % 2 ? 0.1 : -0.1;
      obj.position.copy(spots[i]);
      this.group.add(obj);
      return { type, obj };
    });
    this.babies.forEach((b) => b.root.removeFromParent());
    this.babies = [];
    if (!this.demo) { this.session.hatched = []; this.session.unhatched = []; }
    this.current = null;
    this.egg.root.visible = false;
    this.busy = 0;
    this.nextEgg();

    // T-Rex นอนหลับทางขวา
    const spot = this.trex instanceof TrexModel ? Config.visual.trex : { screenX: 0.8, z: -3.5, yaw: -0.6 };
    this.trex.root.scale.setScalar(this.L.trexScale);
    const corner = this.ctx.scene.screenToWorld(spot.screenX, 0.8, spot.z);
    this.trex.root.position.set(corner.x, 0, spot.z);
    this.trex.root.rotation.set(0, spot.yaw, 0);
    this.setTrex("sleep");
    this.buildSchedule();
  }

  protected onExit() {
    if (!this.demo) {
      const rest = [...(this.current ? [this.current] : []), ...this.queue];
      this.session.unhatched = rest;
    }
    this.ctx.ui.gauge(null);
    this.ctx.ui.altHands(null);
    this.ctx.ui.freeze("off");
    this.ctx.anim.kill(this);
  }

  /** สุ่มเวลาที่ T-Rex จะเริ่มส่งสัญญาณเตือน 2–3 ครั้ง */
  private buildSchedule() {
    const t = Config.mission3.trex;
    const n = randInt(t.wakeCountMin, t.wakeCountMax);
    const start = t.noWakeFirstSec;
    const end = this.duration - t.noWakeLastSec - t.warningSec - t.awakeMaxSec;
    // ครั้งแรกตื่นเร็วหน่อย (หลัง 5 วินาทีแรก) เพื่อให้เด็กที่ฟักเร็วได้เจอ T-Rex ด้วย
    this.schedule = [start + rand(0.3, 2.5)];
    const first = this.schedule[0] + t.warningSec + t.awakeMaxSec + 2;
    const seg = (end - first) / Math.max(1, n - 1);
    for (let i = 1; i < n; i++) this.schedule.push(first + seg * (i - 1) + rand(0.1, 0.8) * seg);
  }

  private nextEgg() {
    const type = this.queue.shift();
    if (!type) {
      this.current = null;
      this.egg.root.visible = false;
      this.ctx.ui.gauge(null);
      this.ctx.anim.delay(1.2, () => (this.finished = true), this);
      return;
    }
    // ไข่ในรังลอยขึ้นมากลางจอ
    const w = this.waiting.shift();
    w?.obj.removeFromParent();
    this.current = type;
    this.progress = 0;
    this.need = Config.mission3.beatsToHatch[type];
    this.egg.setType(type);
    this.egg.root.visible = true;
    const s = this.L.eggScale, from = w?.obj.position.clone() ?? new THREE.Vector3(0, 0.6, 0.5), small = this.L.waitScale;
    this.ctx.anim.tween(0.6, (k) => {
      this.egg.root.position.set(from.x * (1 - k), lerp(from.y, this.L.eggY, easeOutBack(k)), lerp(from.z, 0.5, k));
      this.egg.root.scale.setScalar(lerp(small, s, easeOutCubic(k)));
    }, { tag: this });
    this.ctx.audio.play("pop", 0.8);
  }

  private setTrex(p: TrexPhase) {
    this.phase = p;
    this.phaseT = 0;
    const d = this.trex;
    d.setExpression(p === "awake" ? "angry" : p === "warn" ? "sleep" : "sleep");
    this.alert.visible = p !== "sleep";
    this.zzz.forEach((z) => (z.visible = p === "sleep"));
    if (p === "warn") this.ctx.audio.play("warn");
    if (p === "awake") {
      this.violated = false;
      this.awakeDur = rand(Config.mission3.trex.awakeMinSec, Config.mission3.trex.awakeMaxSec);
      d.setExpression("surprised");
      this.ctx.audio.play("roar");
      this.ctx.scene.addShake(0.25);
      if (!this.demo) this.ctx.audio.voice("freeze", Texts.freeze);
    }
  }

  protected onUpdate(dt: number, input: GestureState, playing: boolean) {
    const tc = Config.mission3.trex;
    this.updateTrexVisual(dt);
    for (const b of this.babies) b.update(dt);
    this.egg.root.rotation.y = Math.sin((this.eggT += dt) * 1.1) * 0.3; // ส่ายช้า ๆ ไม่หมุนรอบ (ภาพไข่มีเฉพาะด้านหน้า)
    this.lostFlash = Math.max(0, this.lostFlash - dt);

    // ----- T-Rex -----
    if (playing) {
      this.phaseT += dt;
      if (this.phase === "sleep" && this.schedule.length && this.elapsed >= this.schedule[0]) {
        this.schedule.shift();
        this.setTrex("warn");
      } else if (this.phase === "warn" && this.phaseT >= tc.warningSec) {
        this.setTrex("awake");
      } else if (this.phase === "awake") {
        if (this.phaseT >= tc.graceSec && !input.frozen && !this.violated) this.punish();
        if (this.phaseT >= this.awakeDur) {
          if (!this.violated) {
            this.score(tc.freezeBonus, { x: 0.5, y: 0.25 }, "big");
            this.ctx.ui.popup("นิ่งเก่งมาก!", { x: 0.5, y: 0.18 }, "gold");
            this.ctx.audio.play("freezeOk");
            if (!this.demo) this.session.freezeSuccess++;
          }
          this.setTrex("sleep");
        }
      }
    }

    // ----- ท่า 67 -----
    const canBeat = playing && this.current && this.busy <= 0 && this.phase !== "awake";
    if (canBeat && input.beats > 0) this.beat();
    if (this.busy > 0) this.busy -= dt;

    // ----- UI -----
    if (!this.demo) {
      this.ctx.ui.gauge(this.current ? this.progress : null, this.need, this.current ?? "normal", this.lostFlash > 0);
      this.ctx.ui.altHands(this.current ? input.altSide : null);
      const still = clamp(1 - input.motion / (Config.input.freeze.threshold * 2), 0, 1);
      this.ctx.ui.freeze(this.phase === "awake" ? "on" : this.phase === "warn" ? "warn" : "off", still);
    }
  }

  private beat() {
    this.progress++;
    const k = this.progress / this.need;
    this.egg.draw(k);
    const base = this.egg.root.rotation.z;
    this.ctx.anim.tween(0.22, (t) => {
      this.egg.root.rotation.z = base + Math.sin(t * Math.PI * 4) * 0.18 * (1 - t);
      this.egg.root.scale.setScalar(this.L.eggScale * (1 + Math.sin(t * Math.PI) * 0.08));
    }, { tag: this });
    const top = new THREE.Vector3(0, this.L.eggY + this.L.eggScale * 0.7, 0.8);
    this.ctx.particles.emit("sparkle", top, { count: 5, color: this.current === "gold" ? 0xffd23f : 0xc6f06a, speed: 4, up: 2, life: 0.6, size: 0.5, spread: this.L.eggScale * 0.3 });
    this.ctx.audio.play("beat", 1 + k * 0.8);
    if (this.progress >= this.need) this.hatch();
  }

  private punish() {
    this.violated = true;
    const before = this.progress;
    this.progress = Math.max(0, this.progress - Config.mission3.trex.penaltyBeats);
    this.lostFlash = 0.8;
    this.egg.draw(this.progress / this.need);
    this.ctx.audio.play("roar");
    this.ctx.scene.addShake(0.4);
    this.ctx.ui.popup(before > 0 ? `-${before - this.progress} พลัง` : "ขยับ!", { x: 0.5, y: 0.5 }, "bad");
    this.trex.setExpression("angry");
  }

  private hatch() {
    const type = this.current!;
    this.busy = Config.mission3.nextEggDelaySec;
    const pos = new THREE.Vector3(0, this.L.eggY + this.L.eggScale * 0.5, 0.5);
    this.egg.root.visible = false;
    this.ctx.audio.play("hatch");
    this.ctx.particles.emit("shell", pos, { count: 16, color: type === "gold" ? [0xffd23f, 0xffe98a] : [0xfff3dc, 0xffffff], speed: 7, up: 4, life: 1.1, size: 0.5, spread: 0.6 });
    this.ctx.particles.emit("star", pos, { count: 14, color: [0xffd23f, 0xffffff, 0xff9fb8], speed: 6, up: 3, life: 1, size: 0.6 });
    this.score(Config.mission3.hatchPoints, pos, "big");
    if (!this.demo) this.session.hatched.push(type);

    // ลูกไดโนกระโดดออกมาแล้วไปเข้าแถวด้านซ้าย
    const baby = new Dino(babyStyleFor(type));
    baby.root.scale.setScalar(0.01);
    baby.root.position.copy(pos).setY(this.L.eggY);
    baby.setExpression("happy");
    this.group.add(baby.root);
    this.babies.push(baby);
    const i = this.babies.length - 1;
    const target = new THREE.Vector3(-this.L.width * 0.36 + (i % 6) * this.L.babyScale * 0.95, 0, 0.6 - Math.floor(i / 6) * 1.6);
    const start = baby.root.position.clone();
    const s = this.L.babyScale;
    this.ctx.anim.tween(0.35, (k) => baby.root.scale.setScalar(s * easeOutBack(k)), { tag: this });
    this.ctx.anim.tween(1.0, (k) => {
      baby.root.position.lerpVectors(start, target, k);
      baby.root.position.y += Math.sin(k * Math.PI) * 2.2;
      baby.root.rotation.y = -0.4 + k * 0.6;
    }, { delay: 0.35, tag: this, onDone: () => baby.setExpression("normal") });
    this.ctx.anim.delay(Config.mission3.nextEggDelaySec * 0.6, () => this.nextEgg(), this);
  }

  private updateTrexVisual(dt: number) {
    const d = this.trex;
    d.update(dt);
    const h = d.worldHeight;
    if (d instanceof TrexModel) {
      d.stirring = this.phase === "warn";
      d.headTop(this.trexTop);
      this.alert.position.copy(this.trexTop);
    } else this.poseToyTrex(d, dt, h);
    this.alert.scale.setScalar(1.6 + Math.sin(this.phaseT * 12) * 0.2);
    (this.alert.material as THREE.SpriteMaterial).color.set(this.phase === "awake" ? 0xff3a2a : 0xffb020);
    const t = performance.now() / 1000;
    const zLow = d instanceof TrexModel ? 0 : h * 0.3;
    this.zzz.forEach((z, i) => {
      const p = (t * 0.45 + i / 3) % 1;
      z.position.copy(this.trexTop).add(new THREE.Vector3(-0.2 + p * 0.8 + Math.sin(p * 6) * 0.2, p * 1.8 - zLow, 0.1));
      z.scale.setScalar(0.5 + p * 0.6);
      (z.material as THREE.SpriteMaterial).opacity = Math.sin(p * Math.PI);
    });
  }

  /** ท่าของ T-Rex แบบ primitive (ใช้เมื่อโหลดไฟล์ GLB ไม่ได้) */
  private poseToyTrex(d: Dino, dt: number, h: number) {
    const head = this.phase === "sleep" ? 0.55 : this.phase === "warn" ? 0.35 + Math.sin(this.phaseT * 30) * 0.06 : -0.1;
    d.head.rotation.x += (head - d.head.rotation.x) * Math.min(1, dt * 8);
    d.inner.rotation.x = this.phase === "sleep" ? 0.25 : 0;
    d.inner.position.y = this.phase === "sleep" ? -0.12 : 0;
    if (this.phase === "warn") d.root.position.x += Math.sin(this.phaseT * 50) * 0.01;
    this.trexTop.copy(d.root.position).add(new THREE.Vector3(-0.4, h * 1.05, 0.5));
    this.alert.position.copy(this.trexTop);
  }

  /** บอทสาธิต: สลับมือเป็นจังหวะ แล้วหยุดนิ่งเมื่อ T-Rex ตื่น */
  demoInput(now: number) {
    this.demoBeatT -= 1 / 60;
    const danger = this.phase === "awake" || this.phase === "warn";
    let beat = false;
    if (!danger && this.demoBeatT <= 0) {
      this.demoBeatT = 0.32;
      this.demoSide = this.demoSide === 1 ? -1 : 1;
      beat = true;
    }
    void now;
    return botState({ beat, altSide: this.demoSide, frozen: danger });
  }
}
