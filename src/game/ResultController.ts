/**
 * Result Screen — ลูกไดโนกระโดดออกมาเรียงกันทีละตัว ไข่ที่ยังไม่ฟักเป็นไข่ร้าว
 * คะแนนนับขึ้นจาก 0 แล้วดาวเด้งขึ้นทีละดวง พร้อมเสียงเชียร์และ Particle
 */
import * as THREE from "three";
import { Config, Texts } from "../config";
import { easeOutBack, easeOutCubic } from "../core/utils";
import type { GameContext } from "../missions/Mission";
import { babyStyleFor, createNest, Dino, DINO_STYLES, HatchEgg } from "../scene/CharacterManager";
import type { GameSession } from "./GameSession";

export class ResultController {
  readonly group = new THREE.Group();
  private hero = new Dino(DINO_STYLES.hero);
  private nest = createNest(1.4);
  private babies: Dino[] = [];
  private eggs: HatchEgg[] = [];
  private t = 0;

  constructor(private ctx: GameContext) {
    this.group.add(this.hero.root, this.nest);
  }

  enter(session: GameSession) {
    const { anim, audio, ui, particles, scene } = this.ctx;
    scene.world.add(this.group);
    scene.cameraMode = "result";
    this.t = 0;
    this.babies.forEach((b) => b.root.removeFromParent());
    this.eggs.forEach((e) => e.root.removeFromParent());
    this.babies = [];
    this.eggs = [];
    this.hero.root.scale.setScalar(2.4);
    this.hero.root.position.set(0, 0, -4);
    this.hero.setExpression("happy");
    this.nest.position.set(0, 0, -0.2);
    this.nest.scale.setScalar(0.9);
    ui.result(true);
    audio.voice("result", Texts.resultVoice);

    const items = session.hatched.length + session.unhatched.length;
    const spacing = Math.min(2.4, 15 / Math.max(1, items));
    const x0 = -((items - 1) * spacing) / 2;
    let i = 0;
    const step = 0.5;

    // 1) ลูกไดโนกระโดดออกมาทีละตัว
    session.hatched.forEach((type) => {
      const k = i++;
      anim.delay(0.4 + k * step, () => {
        const d = new Dino(babyStyleFor(type));
        d.setExpression("happy");
        d.root.position.set(0, 0.5, -0.2);
        d.root.scale.setScalar(0.01);
        this.group.add(d.root);
        this.babies.push(d);
        const target = new THREE.Vector3(x0 + k * spacing, 0, 0.8);
        audio.play("pop", 1 + k * 0.1);
        anim.tween(0.75, (e) => {
          d.root.position.lerpVectors(new THREE.Vector3(0, 0.5, -0.2), target, easeOutCubic(e));
          d.root.position.y += Math.sin(e * Math.PI) * 2.6;
          d.root.scale.setScalar(1.55 * easeOutBack(Math.min(1, e * 1.6)));
        }, { onDone: () => particles.emit("star", target.clone().setY(1.2), { count: 8, color: [0xffd23f, 0xffffff], speed: 3, up: 3, life: 0.7, size: 0.4 }) });
      });
    });
    // 2) ไข่ที่ยังไม่ฟัก = ไข่ร้าว
    session.unhatched.forEach((type) => {
      const k = i++;
      anim.delay(0.4 + k * step, () => {
        const e = new HatchEgg();
        e.setType(type);
        e.draw(0.45);
        e.root.position.set(x0 + k * spacing, 0, 0.8);
        this.group.add(e.root);
        this.eggs.push(e);
        anim.tween(0.4, (t) => e.root.scale.setScalar(1.3 * easeOutBack(t)));
        audio.play("pop", 0.7);
      });
    });

    // 3) คะแนนนับขึ้น
    const tScore = 0.6 + items * step;
    anim.delay(tScore, () => {
      anim.tween(1.4, (k) => {
        ui.resultScore(Math.round(session.score * k));
        if (Math.random() < 0.3) audio.play("tick");
      }, { ease: easeOutCubic });
      ui.resultSub(`ได้เพื่อนไดโน ${session.hatched.length} ตัว`);
    });
    // 4) ดาวเด้งทีละดวง
    const stars = session.stars;
    for (let s = 0; s < stars; s++) {
      anim.delay(tScore + 1.6 + s * 0.55, () => {
        ui.resultStar(s);
        audio.play("star", 1 + s * 0.15);
        particles.emit("star", new THREE.Vector3((s - 1) * 2.4, 7.5, 2), { count: 16, color: [0xffd23f, 0xfff1a8], speed: 6, up: 3, life: 1, size: 0.6 });
        if (s === stars - 1) {
          audio.play("cheer");
          particles.emit("confetti", new THREE.Vector3(0, 8, 2), { count: 60, color: [0xff6b6b, 0xffd23f, 0x6ad0ff, 0x8be08a, 0xd59cff], speed: 9, up: 6, gravity: 5, life: 2.2, size: 0.35, spread: 4 });
        }
      });
    }
  }

  update(dt: number) {
    this.t += dt;
    this.hero.update(dt);
    this.hero.hop = Math.abs(Math.sin(this.t * 4)) * 0.2;
    this.babies.forEach((b, i) => {
      b.update(dt);
      b.hop = Math.max(0, Math.sin(this.t * 5 + i * 0.7)) * 0.3;
    });
    this.ctx.ui.resultBar(1 - this.t / Config.flow.resultSec);
  }

  exit() {
    this.ctx.ui.result(false);
    this.ctx.scene.world.remove(this.group);
  }
}
