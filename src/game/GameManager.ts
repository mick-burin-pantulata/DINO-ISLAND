/**
 * GameManager / GameStateMachine
 * Attract → Player Detection → (สอนท่า → นับถอยหลัง → เล่น → สำเร็จ) × 3 → Result → Attract
 * ไม่มี Game Over ระหว่างเกม  ผู้เล่นหายจากกล้อง: >3s หยุดชั่วคราว, >10s จบรอบ
 */
import { Config, Texts } from "../config";
import { AnimationManager } from "../core/AnimationManager";
import type { AudioManager } from "../core/AudioManager";
import type { InputManager } from "../input/InputManager";
import type { GestureState } from "../input/types";
import { Mission01Controller } from "../missions/Mission01Controller";
import { Mission02Controller } from "../missions/Mission02Controller";
import { Mission03Controller } from "../missions/Mission03Controller";
import type { GameContext, Mission } from "../missions/Mission";
import type { Particles } from "../scene/Particles";
import type { SceneManager } from "../scene/SceneManager";
import type { UIManager } from "../ui/UIManager";
import { GameSession, gradeOf } from "./GameSession";
import { ResultController } from "./ResultController";

export type GameState = "attract" | "detect" | "tutorial" | "countdown" | "play" | "outro" | "result";

export class GameManager {
  state: GameState = "attract";
  stateT = 0;
  paused = false;
  lostT = 0;
  missionIndex = 0;
  session = new GameSession();
  readonly anim = new AnimationManager();
  readonly missions: Mission[];
  readonly result: ResultController;
  private ctx: GameContext;
  private demoIdx = 0;
  private demoT = 0;
  private demoMission: Mission | null = null;
  private lastCount = -1;
  private promptedArms = false;

  constructor(
    private scene: SceneManager,
    private input: InputManager,
    private ui: UIManager,
    private audio: AudioManager,
    private particles: Particles,
  ) {
    this.ctx = { scene, anim: this.anim, particles, audio, ui };
    this.missions = [new Mission01Controller(this.ctx), new Mission02Controller(this.ctx), new Mission03Controller(this.ctx)];
    this.result = new ResultController(this.ctx);
    this.enterAttract();
  }

  get mission() {
    return this.missions[this.missionIndex];
  }

  private set(s: GameState) {
    this.state = s;
    this.stateT = 0;
    this.ui.setState(s === "detect" ? "attract" : s);
  }

  // ------------------------------------------------------------------ Attract

  enterAttract() {
    this.missions.forEach((m) => m.group.parent && m.exit());
    if (this.result.group.parent) this.result.exit();
    this.anim.clear();
    this.particles.clear();
    this.input.resetLock();
    this.input.needHandShape(null);
    this.paused = false;
    this.ui.pause(false);
    this.ui.showHud(false);
    this.ui.showTutorial(null);
    this.ui.centerText(null);
    this.ui.setEggTray(null);
    this.ui.gauge(null);
    this.ui.altHands(null);
    this.ui.freeze("off");
    this.scene.cameraMode = "attract";
    this.set("attract");
    this.demoIdx = Math.floor(Math.random() * 3);
    this.promptedArms = false;
    this.startDemo();
  }

  /** ตัวอย่างเกมวนซ้ำบนหน้า Attract (บอทเล่นแต่ละภารกิจ) */
  private startDemo() {
    this.demoMission?.exit();
    const m = this.missions[this.demoIdx % 3];
    m.enter(new GameSession(), true);
    this.scene.cameraMode = "attract";
    this.demoMission = m;
    this.demoT = 0;
  }

  private stopDemo() {
    this.demoMission?.exit();
    this.demoMission = null;
    this.anim.clear();
    this.particles.clear();
  }

  // ------------------------------------------------------------------ Flow

  private startGame() {
    this.stopDemo();
    this.input.lockPlayer();
    this.session = new GameSession();
    this.ui.setScore(0, false);
    this.ui.attract(false);
    this.missionIndex = 0;
    this.audio.play("detect");
    this.beginMission(0);
  }

  private beginMission(i: number) {
    this.missionIndex = i;
    this.scene.cameraMode = "game";
    this.mission.enter(this.session);
    this.ui.showHud(true);
    this.ui.setMission(i);
    this.ui.setTimer(this.mission.duration, this.mission.duration);
    this.ui.centerText(null);
    this.set("tutorial");
    this.audio.voice(`m${i + 1}`, Texts.missions[i].voice);
  }

  private endMission() {
    this.set("outro");
    this.audio.play("clear");
    this.ui.centerText(Texts.missionClear, true);
    this.particles.emit("confetti", this.scene.screenToWorld(0.5, 0.3, 2), { count: 40, color: [0xff6b6b, 0xffd23f, 0x6ad0ff, 0x8be08a], speed: 8, up: 5, gravity: 5, life: 1.8, size: 0.3, spread: 3 });
  }

  private nextAfterOutro() {
    this.mission.exit();
    this.ui.centerText(null);
    this.ui.setEggTray(null);
    if (this.missionIndex < 2) this.beginMission(this.missionIndex + 1);
    else {
      this.ui.showHud(false);
      this.ui.showTutorial(null);
      this.ui.gauge(null);
      this.ui.altHands(null);
      this.ui.freeze("off");
      this.set("result");
      this.result.enter(this.session);
    }
  }

  /** ข้ามไปขั้นต่อไป (ปุ่ม N ในโหมด debug) */
  skip() {
    switch (this.state) {
      case "attract": case "detect": this.startGame(); break;
      case "tutorial": case "countdown": this.set("play"); this.ui.showTutorial(null); this.ui.centerText(null); break;
      case "play": this.endMission(); break;
      case "outro": this.nextAfterOutro(); break;
      case "result": this.enterAttract(); break;
    }
  }

  // ------------------------------------------------------------------ Update

  update(dt: number, inp: GestureState) {
    const f = Config.flow;
    this.audio.updateMusic(dt, this.state === "play" && this.mission.timeLeft < 8);

    if (this.state === "attract" || this.state === "detect") {
      this.updateAttract(dt, inp);
      this.anim.update(dt);
      return;
    }

    // ----- ผู้เล่นหายจากกล้อง -----
    if (this.state !== "result") {
      this.lostT = inp.present ? 0 : this.lostT + dt;
      if (this.lostT > f.playerLostResetSec) { this.enterAttract(); return; }
      const shouldPause = this.lostT > f.playerLostPauseSec;
      if (shouldPause !== this.paused) {
        this.paused = shouldPause;
        this.ui.pause(shouldPause, Texts.paused, "");
        if (shouldPause) this.audio.voice("paused", Texts.paused);
      }
      if (this.paused) {
        this.ui.pause(true, Texts.paused, `จะกลับหน้าแรกใน ${Math.ceil(f.playerLostResetSec - this.lostT)} วินาที`);
        return;
      }
    }

    this.stateT += dt;
    this.anim.update(dt);

    switch (this.state) {
      case "tutorial": {
        this.ui.showTutorial(this.missionIndex, this.stateT / f.tutorialSec);
        this.mission.update(dt, inp, false);
        if (this.stateT >= f.tutorialSec) { this.ui.showTutorial(null); this.set("countdown"); this.lastCount = -1; }
        break;
      }
      case "countdown": {
        const n = Math.ceil(f.countdownSec - this.stateT);
        if (n !== this.lastCount && n > 0) { this.lastCount = n; this.ui.centerText(String(n)); this.audio.play("count"); }
        this.mission.update(dt, inp, false);
        if (this.stateT >= f.countdownSec) {
          this.ui.centerText(Texts.go);
          this.audio.play("go");
          this.anim.delay(0.6, () => this.state === "play" && this.ui.centerText(null));
          this.set("play");
        }
        break;
      }
      case "play": {
        const m = this.mission;
        m.update(dt, inp, true);
        this.ui.setTimer(m.timeLeft, m.duration);
        if (this.missionIndex === 0) this.ui.setEggTray("ไข่ที่จะลงรัง", [...this.session.caught].sort((a, b) => gradeOf(b) - gradeOf(a)).slice(0, Config.mission1.nestMax), Config.mission1.nestMax);
        if (this.missionIndex === 1) this.ui.setEggTray("ไข่ในรัง", this.session.nestEggs);
        if (m.timeLeft <= 0 || m.finished) this.endMission();
        break;
      }
      case "outro": {
        this.mission.update(dt, inp, false);
        if (this.missionIndex === 1) this.ui.setEggTray("ไข่ในรัง", this.session.nestEggs);
        if (this.stateT >= f.missionOutroSec) this.nextAfterOutro();
        break;
      }
      case "result": {
        this.result.update(dt);
        if (this.stateT >= f.resultSec) this.enterAttract();
        break;
      }
    }
    this.input.needHandShape(this.state === "result" ? null : this.mission.needsHandShape);
    this.ui.setScore(this.session.score);
  }

  private updateAttract(dt: number, inp: GestureState) {
    // ตัวอย่างเกม
    this.demoT += dt;
    if (this.demoMission) {
      this.demoMission.update(dt, this.demoMission.demoInput(performance.now()), this.demoT > 0.8);
      if (this.demoT > 9) { this.demoIdx++; this.anim.clear(); this.particles.clear(); this.startDemo(); }
    }
    const demoLabels = ["ตัวอย่าง: ภารกิจ 1 เก็บไข่", "ตัวอย่าง: ภารกิจ 2 ปกป้องรัง", "ตัวอย่าง: ภารกิจ 3 ฟักไข่"];

    // Player Detection: ยืนในโซน แล้วยกแขนสองข้างเหนือหัวค้างไว้ 2 วินาที
    const label = demoLabels[this.demoIdx % 3];
    const mouseHint = this.input.mode === "mouse" ? `\n(${Texts.mouseStartHint})` : "";
    if (inp.present && inp.inZone && inp.armsUp) {
      if (this.state === "attract") { this.set("detect"); this.audio.play("detect"); }
      this.stateT += dt;
      this.ui.attract(true, Texts.detecting, this.stateT / Config.flow.detectHoldSec, label);
      if (this.stateT >= Config.flow.detectHoldSec) this.startGame();
    } else {
      if (this.state === "detect") this.set("attract");
      // เห็นคนแล้วแต่ยังไม่ยกแขน → บอกให้ยกแขน
      const prompt = inp.present && inp.inZone ? Texts.raiseArms : Texts.attractPrompt;
      if (inp.present && inp.inZone && !this.promptedArms) {
        this.promptedArms = true;
        this.audio.voice("raise", Texts.raiseArms);
      }
      if (!inp.present) this.promptedArms = false;
      this.ui.attract(true, prompt + mouseHint, 0, label);
    }
  }
}
