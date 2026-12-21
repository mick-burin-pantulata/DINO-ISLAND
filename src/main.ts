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
import { loadBackground } from "./scene/Environment";
import { preloadHero } from "./scene/HeroModel";
import { Particles } from "./scene/Particles";
import { preloadPictures } from "./scene/pictures";
import { SceneManager } from "./scene/SceneManager";
import { preloadThief } from "./scene/ThiefModel";
import { preloadTrex } from "./scene/TrexModel";
import { DebugOverlay } from "./ui/DebugOverlay";
import { loading } from "./ui/LoadingScreen";
import { UIManager } from "./ui/UIManager";

const app = document.getElementById("app")!;
loading.trackAssets();
const [background] = await Promise.all([loadBackground(), preloadHero(), preloadTrex(), preloadThief(), preloadPictures()]);
const scene = new SceneManager(app, background);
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
กดเมาส์ค้าง 2 วิ = ยกแขน (เริ่มเกม)
เมาส์ = ตำแหน่งมือ   คลิก = กำมือ
Space / A / L = ท่า 67 (สลับมือ)
กด F ค้าง = หยุดนิ่ง   P = ผู้เล่นเข้า/ออก
N = ข้ามขั้น   \` = Debug   I = ใช้กล้อง   C = เปลี่ยนกล้อง   H = ซ่อน`;
let helpHidden = !Config.ui.mouseHelp;
const refreshHelp = () => ui.devHelp(input.mode === "mouse" && !helpHidden ? DEV_HELP : null);

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen().catch(() => {});
}

window.addEventListener("keydown", (e) => {
  const k = e.key;
  if (k === Config.debug.toggleKey || k === "F2") { debug.toggle(); e.preventDefault(); }
  else if (k.toLowerCase() === "n") game.skip();
  else if (k.toLowerCase() === "i") switchInput(input.mode === "camera" ? "mouse" : "camera");
  else if (k.toLowerCase() === "c" && input.camera.cameras.length > 1) {
    const list = input.camera.cameras;
    const i = list.findIndex((c) => c.deviceId === input.camera.currentId);
    selectCamera(list[(i + 1) % list.length].deviceId);
  }
  else if (k.toLowerCase() === "m") muteBtn.textContent = audio.toggleMute() ? "🔇" : "🔊";
  else if (k.toLowerCase() === "h") { helpHidden = !helpHidden; refreshHelp(); }
  else if (k === "F" && e.shiftKey) toggleFullscreen();
});
const muteBtn = document.getElementById("btn-mute")!;
muteBtn.textContent = audio.muted ? "🔇" : "🔊";
muteBtn.addEventListener("click", () => (muteBtn.textContent = audio.toggleMute() ? "🔇" : "🔊"));
document.getElementById("btn-full")!.addEventListener("click", toggleFullscreen);

// ----- สวิตช์เลือก กล้อง / เมาส์+คีย์บอร์ด -----
const switchEl = document.getElementById("input-switch")!;
const switchBtns = [...switchEl.querySelectorAll<HTMLButtonElement>("button")];
function renderSwitch() {
  switchBtns.forEach((b) => b.classList.toggle("active", b.dataset.mode === input.mode));
}
async function switchInput(mode: "camera" | "mouse") {
  if (input.switching) return;
  const wanted = mode;
  if (wanted === "camera") ui.toast("กำลังเปิดกล้องและโหลดโมเดล…", 20);
  await input.switchTo(wanted, gameActive());
  if (wanted === "camera" && input.mode !== "camera") ui.toast(`${input.cameraError ?? "เปิดกล้องไม่ได้"} (ตอนนี้ใช้เมาส์แทน)`, 12);
  else ui.toast(input.mode === "camera" ? "📷 ใช้กล้อง: ยืนกลางจอ แล้วยกแขนสองข้างเหนือหัว" : "🖱️ ใช้เมาส์/คีย์บอร์ด", 3);
}
switchBtns.forEach((b) => b.addEventListener("click", () => switchInput(b.dataset.mode as "camera" | "mouse")));
input.events.on("mode", () => { renderSwitch(); renderCameras(); refreshHelp(); });

// ----- เลือกกล้อง (เมื่อเสียบหลายตัว) -----
const camSelect = document.getElementById("camera-select") as HTMLSelectElement;
const gameActive = () => game.state !== "attract" && game.state !== "detect";
function renderCameras() {
  const list = input.camera.cameras;
  const current = input.camera.currentId;
  camSelect.classList.toggle("hidden", list.length < 2 && !(input.mode === "camera" && list.length === 1));
  camSelect.replaceChildren(...list.map((c) => {
    const o = document.createElement("option");
    o.value = c.deviceId;
    o.textContent = `📷 ${c.label}`;
    o.selected = c.deviceId === current;
    return o;
  }));
}
async function selectCamera(id: string) {
  const name = input.camera.cameras.find((c) => c.deviceId === id)?.label ?? "";
  ui.toast(`กำลังเปลี่ยนเป็น ${name}…`, 10);
  await input.selectCamera(id, gameActive());
  renderCameras();
  ui.toast(input.cameraError ? `${input.cameraError}` : `📷 ใช้ ${name}`, input.cameraError ? 10 : 3);
}
camSelect.addEventListener("change", () => selectCamera(camSelect.value));
input.camera.events.on("devices", (list, current) => {
  const before = camSelect.options.length;
  renderCameras();
  if (list.length > before && before > 0) ui.toast(`พบกล้องใหม่ — เลือกได้ที่เมนูกล้องมุมขวาบน (หรือกด C)`, 5);
  void current;
});
input.camera.refreshDevices();
input.events.on("loading", (v) => switchEl.classList.toggle("loading", v));

input.init().then(() => {
  if (input.cameraError) ui.toast(`${input.cameraError} (ตอนนี้ใช้เมาส์แทน กดปุ่ม 📷 กล้อง เพื่อลองใหม่)`, 12);
});
renderSwitch();
refreshHelp();

let last = performance.now();
let frames = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  if (now - last < 1000 / Config.visual.maxFps - 1) return;
  scene.autoQuality(now - last);
  const dt = Math.min(0.05, (now - last) / 1000) * timeScale;
  last = now;
  const state = input.update(now);
  game.update(dt, state);
  particles.update(dt);
  scene.update(dt);
  scene.render();
  // ภาพแรก: เตรียมของทุกด่านให้เสร็จใต้หน้าโหลด · ภาพถัดมา: เปิดให้เห็นเกม
  if (frames < 2) {
    if (frames++ === 0) scene.prewarm([...game.missions, game.result].map((m) => m.group));
    else loading.done();
  }
  debug.update(dt / timeScale);
}
requestAnimationFrame(frame);

// สำหรับทดสอบอัตโนมัติ / console
Object.assign(window, { __dino: { game, input, scene, Config } });
