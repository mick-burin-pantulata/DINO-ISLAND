/**
 * DINO ISLAND: Egg Adventure — entry point
 */
import "@fontsource/mitr/400.css";
import "@fontsource/mitr/500.css";
import "@fontsource/mitr/600.css";
import "@fontsource/mitr/700.css";
import "./ui/style.css";

import { Config } from "./config";
import { AudioManager } from "./core/AudioManager";
import { urlParams } from "./core/utils";
import { GameManager } from "./game/GameManager";
import { InputManager } from "./input/InputManager";
import { Particles } from "./scene/Particles";
import { SceneManager } from "./scene/SceneManager";
import { DebugOverlay } from "./ui/DebugOverlay";
import { UIManager } from "./ui/UIManager";

const app = document.getElementById("app")!;
const scene = new SceneManager(app);
const particles = new Particles();
scene.scene.add(particles.group);
const ui = new UIManager();
const audio = new AudioManager();
const input = new InputManager(document.body);
const game = new GameManager(scene, input, ui, audio, particles);
if (urlParams.get("debug") === "1") Config.debug.startVisible = true;
const debug = new DebugOverlay(input, game);

/** ?speed=2 เร่งเวลาสำหรับทดสอบ */
const timeScale = Number(urlParams.get("speed") ?? 1) || 1;

const DEV_HELP = `โหมดเมาส์/คีย์บอร์ด
เมาส์ = ตำแหน่งมือ   คลิก = กำมือ
Space / A / L = ท่า 67 (สลับมือ)
กด F ค้าง = หยุดนิ่ง   P = ผู้เล่นเข้า/ออก
N = ข้ามขั้น   \` = Debug   I = ใช้กล้อง   H = ซ่อน`;
let helpHidden = false;
const refreshHelp = () => ui.devHelp(input.mode === "mouse" && !helpHidden ? DEV_HELP : null);

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen().catch(() => {});
}

window.addEventListener("keydown", (e) => {
  const k = e.key;
  if (k === Config.debug.toggleKey || k === "F2") { debug.toggle(); e.preventDefault(); }
  else if (k.toLowerCase() === "n") game.skip();
  else if (k.toLowerCase() === "i") input.toggleMode().then(() => { refreshHelp(); ui.toast(input.mode === "camera" ? "ใช้กล้อง" : `ใช้เมาส์${input.cameraError ? ` (กล้อง: ${input.cameraError})` : ""}`); });
  else if (k.toLowerCase() === "m") muteBtn.textContent = audio.toggleMute() ? "🔇" : "🔊";
  else if (k.toLowerCase() === "h") { helpHidden = !helpHidden; refreshHelp(); }
  else if (k === "F" && e.shiftKey) toggleFullscreen();
});
const muteBtn = document.getElementById("btn-mute")!;
muteBtn.addEventListener("click", () => (muteBtn.textContent = audio.toggleMute() ? "🔇" : "🔊"));
document.getElementById("btn-full")!.addEventListener("click", toggleFullscreen);

input.init().then(() => {
  refreshHelp();
  if (input.cameraError) ui.toast(`เปิดกล้องไม่ได้ ใช้เมาส์แทน: ${input.cameraError}`, 6);
});
refreshHelp();

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000) * timeScale;
  last = now;
  const state = input.update(now);
  game.update(dt, state);
  particles.update(dt);
  scene.update(dt);
  scene.render();
  debug.update(dt / timeScale);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// สำหรับทดสอบอัตโนมัติ / console
Object.assign(window, { __dino: { game, input, scene, Config } });
