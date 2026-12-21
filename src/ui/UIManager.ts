/**
 * UIManager — HUD และ UI Overlay (HTML/CSS) ปุ่มใหญ่ ทรงมน อ่านง่าย เหมาะกับเด็ก
 */
import { Config, Texts, type EggType } from "../config";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export const ICONS = {
  open: `<svg viewBox="0 0 64 64"><g fill="#fff" stroke="#6b4a2b" stroke-width="3" stroke-linejoin="round"><path d="M18 34V16a4 4 0 0 1 8 0v14V10a4 4 0 0 1 8 0v20V12a4 4 0 0 1 8 0v20-12a4 4 0 0 1 8 0v20c0 12-8 20-18 20h-2c-7 0-11-4-15-10l-7-11a4 4 0 0 1 6-5z"/></g></svg>`,
  fist: `<svg viewBox="0 0 64 64"><g fill="#fff" stroke="#6b4a2b" stroke-width="3" stroke-linejoin="round"><rect x="14" y="20" width="36" height="30" rx="12"/><path d="M20 20v-4a4 4 0 0 1 8 0v4M28 20v-5a4 4 0 0 1 8 0v5M36 20v-4a4 4 0 0 1 8 0v4" fill="#fff"/><path d="M14 34c6 0 12 2 14 6" fill="none"/></g></svg>`,
  point: `<svg viewBox="0 0 64 64"><g fill="#fff" stroke="#6b4a2b" stroke-width="3" stroke-linejoin="round"><path d="M26 30V10a4 4 0 0 1 8 0v22l4-1a4 4 0 0 1 4 3l4-1a4 4 0 0 1 4 4v6c0 10-8 17-17 17h-2c-7 0-11-4-14-9l-6-10a4 4 0 0 1 6-5l9 7z"/></g></svg>`,
  up: `<svg viewBox="0 0 64 64"><path d="M32 8 52 30H40v24H24V30H12z" fill="#f4a62a" stroke="#fff" stroke-width="3"/></svg>`,
  down: `<svg viewBox="0 0 64 64"><path d="M32 56 52 34H40V10H24v24H12z" fill="#f4a62a" stroke="#fff" stroke-width="3"/></svg>`,
  arrow: `<svg viewBox="0 0 64 64"><path d="M8 32h40M36 18l14 14-14 14" fill="none" stroke="#6b4a2b" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  swap: `<svg viewBox="0 0 64 64"><path d="M10 24h40l-10-10M54 40H14l10 10" fill="none" stroke="#6b4a2b" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};

const MISSION_ICON = ["🥚", "🛡️", "✨"];

/** ภาพเงาสาธิตท่าทางของแต่ละภารกิจ (เคลื่อนไหวด้วย CSS) */
function silhouette(mission: number) {
  const head = `<circle cx="100" cy="46" r="24"/>`;
  const body = `<rect x="74" y="74" width="52" height="66" rx="22"/><rect x="80" y="134" width="16" height="50" rx="8"/><rect x="104" y="134" width="16" height="50" rx="8"/>`;
  if (mission === 0) {
    return `<svg viewBox="0 0 200 200" class="sil demo-m1">${head}${body}
      <g class="arms"><rect x="44" y="88" width="40" height="14" rx="7"/><rect x="116" y="88" width="40" height="14" rx="7"/>
      <circle cx="44" cy="80" r="13"/><circle cx="156" cy="80" r="13"/>
      <rect x="38" y="60" width="6" height="14" rx="3"/><rect x="46" y="58" width="6" height="14" rx="3"/><rect x="150" y="58" width="6" height="14" rx="3"/><rect x="158" y="60" width="6" height="14" rx="3"/></g>
      <g class="basket"><path d="M62 150h76l-8 30H70z" fill="#d9a35a" stroke="#fff" stroke-width="3"/></g></svg>`;
  }
  if (mission === 1) {
    return `<svg viewBox="0 0 200 200" class="sil demo-m2">${head}${body}
      <rect x="40" y="96" width="36" height="14" rx="7" transform="rotate(30 72 100)"/>
      <g class="arm-r"><rect x="122" y="92" width="48" height="14" rx="7" transform="rotate(-30 128 98)"/><circle class="fist" cx="170" cy="70" r="13"/></g>
      <g transform="translate(150 150)"><ellipse cx="10" cy="10" rx="22" ry="14" fill="#9b8fc4"/><circle cx="26" cy="0" r="12" fill="#9b8fc4"/></g></svg>`;
  }
  return `<svg viewBox="0 0 200 200" class="sil demo-m3">${head}${body}
    <g class="arm-l"><rect x="30" y="92" width="46" height="14" rx="7"/><ellipse cx="30" cy="92" rx="14" ry="8"/></g>
    <g class="arm-r"><rect x="124" y="92" width="46" height="14" rx="7"/><ellipse cx="170" cy="92" rx="14" ry="8"/></g>
    <ellipse cx="100" cy="186" rx="20" ry="12" fill="#ffc928"/></svg>`;
}

export class UIManager {
  private scoreEl = $("score");
  private shownScore = 0;

  constructor() {
    document.body.classList.toggle("no-footer", !Config.ui.footer);
    // มาตรวัดพลัง/ไอคอนมือของภารกิจ 3 เลื่อนลงตามฉาก
    document.documentElement.style.setProperty("--view-shift", `${Config.visual.viewShift * 100}%`);
  }

  setState(state: string) {
    document.body.className = document.body.className.replace(/\bstate-\S+/g, "").trim();
    document.body.classList.add(`state-${state}`);
  }

  showHud(v: boolean) {
    $("hud").classList.toggle("hidden", !v);
  }

  setMission(i: number) {
    const m = Texts.missions[i];
    $("mc-label").textContent = m.label;
    $("mc-name").textContent = m.name;
    $("mc-icon").textContent = MISSION_ICON[i];
    $("step-num").textContent = String(i + 1);
    document.querySelectorAll<HTMLElement>(".dots i").forEach((d, k) => {
      d.classList.toggle("done", k < i);
      d.classList.toggle("active", k === i);
      d.textContent = k < i ? "✓" : String(k + 1);
    });
    $("hint-text").innerHTML = m.hint.replace("ท่า 67", `<b style="background:#ffd23f;border-radius:999px;padding:0 .4em">ท่า 67</b>`);
    $("hint-icons").innerHTML =
      i === 0 ? ICONS.open + ICONS.open :
      i === 1 ? ICONS.point + ICONS.arrow + ICONS.fist + ICONS.down :
      ICONS.open + ICONS.swap + ICONS.open;
  }

  setTimer(left: number, total: number) {
    $("timer-text").textContent = `${Math.ceil(Math.max(0, left))}s`;
    const bar = $("timer-bar");
    bar.style.width = `${Math.max(0, (left / total) * 100)}%`;
    bar.classList.toggle("low", left <= 8);
  }

  setScore(n: number, bump = true) {
    if (n === this.shownScore) return;
    this.shownScore = n;
    this.scoreEl.textContent = String(n);
    if (bump) {
      this.scoreEl.classList.remove("bump");
      void this.scoreEl.offsetWidth;
      this.scoreEl.classList.add("bump");
    }
  }

  setEggTray(label: string | null, eggs: EggType[] = [], slots = 0) {
    const tray = $("egg-tray");
    if (label === null) { tray.classList.add("hidden"); return; }
    tray.classList.remove("hidden");
    $("egg-tray-label").textContent = label;
    const box = $("egg-tray-eggs");
    const key = eggs.join(",") + "|" + slots;
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    let html = eggs.map((e) => `<i class="egg-ico ${e}"></i>`).join("");
    for (let k = eggs.length; k < slots; k++) html += `<i class="egg-ico empty"></i>`;
    box.innerHTML = html;
  }

  showTutorial(i: number | null, progress = 0) {
    const t = $("tutorial");
    if (i === null) { t.classList.add("hidden"); return; }
    if (t.classList.contains("hidden") || t.dataset.m !== String(i)) {
      t.dataset.m = String(i);
      const m = Texts.missions[i];
      $("tut-title").textContent = `${m.label} · ${m.name}`;
      $("tut-stage").innerHTML = silhouette(i);
      $("tut-text").textContent = m.hint;
      t.classList.remove("hidden");
    }
    $("tut-bar").style.width = `${Math.min(100, progress * 100)}%`;
  }

  centerText(text: string | null, small = false) {
    const el = $("center-text");
    if (text === null) { el.classList.add("hidden"); el.dataset.t = ""; return; }
    el.classList.toggle("small", small);
    if (el.dataset.t === text && !el.classList.contains("hidden")) return;
    el.dataset.t = text;
    el.textContent = text;
    el.classList.remove("hidden", "anim");
    void el.offsetWidth;
    el.classList.add("anim");
  }

  /** ข้อความลอยขึ้นตรงตำแหน่งบนจอ (normalized) */
  popup(text: string, pos: { x: number; y: number }, cls = "") {
    const el = document.createElement("div");
    el.className = `pop ${cls}`;
    el.textContent = text;
    el.style.left = `${pos.x * 100}%`;
    el.style.top = `${pos.y * 100}%`;
    $("popups").appendChild(el);
    el.addEventListener("animationend", () => el.remove());
  }

  gauge(progress: number | null, need = 0, type: EggType = "normal", lost = false) {
    const g = $("gauge");
    if (progress === null) { g.classList.add("hidden"); return; }
    g.classList.remove("hidden");
    if (g.childElementCount !== need) g.innerHTML = "<i></i>".repeat(need);
    g.classList.toggle("gold", type === "gold");
    g.classList.toggle("lost", lost);
    [...g.children].forEach((c, k) => c.classList.toggle("on", k < progress));
  }

  altHands(side: -1 | 0 | 1 | null) {
    const box = $("alt-hands");
    if (side === null) { box.classList.add("hidden"); return; }
    box.classList.remove("hidden");
    const L = $("alt-left"), R = $("alt-right");
    if (!L.innerHTML) { L.innerHTML = ICONS.open; R.innerHTML = ICONS.open; }
    L.classList.toggle("up", side === -1); L.classList.toggle("down", side === 1);
    R.classList.toggle("up", side === 1); R.classList.toggle("down", side === -1);
  }

  freeze(mode: "off" | "warn" | "on", stillness = 0) {
    const v = $("freeze-vignette");
    v.classList.toggle("warn", mode === "warn");
    v.classList.toggle("on", mode === "on");
    $("freeze-banner").classList.toggle("hidden", mode !== "on");
    $("fz-fill").style.width = `${Math.round(stillness * 100)}%`;
  }

  attract(show: boolean, prompt = "", detect = 0, demoLabel = "") {
    $("attract").classList.toggle("hidden", !show);
    if (!show) return;
    $("attract-prompt").textContent = prompt;
    $("zone-fill").style.strokeDashoffset = String(327 * (1 - detect));
    document.body.classList.toggle("detecting", detect > 0);
    $("demo-tag").textContent = demoLabel;
  }

  pause(show: boolean, text = "", sub = "") {
    $("pause").classList.toggle("hidden", !show);
    if (show) { $("pause-text").textContent = text; $("pause-sub").textContent = sub; }
  }

  result(show: boolean) {
    $("result").classList.toggle("hidden", !show);
    if (show) {
      $("res-title").textContent = Texts.resultTitle;
      document.querySelectorAll(".star").forEach((s) => s.classList.remove("on"));
      $("res-score").textContent = "0";
      $("res-sub").textContent = "";
    }
  }
  resultScore(n: number) { $("res-score").textContent = String(n); }
  resultStar(i: number) { document.querySelector(`.star[data-i="${i}"]`)?.classList.add("on"); }
  /** กลางดาวดวงที่ i บนจอ (0..1) ให้เอฟเฟกต์ 3D แตกออกมาจากหลังดาวพอดี */
  resultStarPos(i: number) {
    const r = document.querySelector(`.star[data-i="${i}"]`)!.getBoundingClientRect();
    return { x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + r.height / 2) / window.innerHeight };
  }
  resultSub(t: string) { $("res-sub").textContent = t; }
  resultBar(k: number) { $("res-bar").style.width = `${Math.max(0, k * 100)}%`; }

  private toastTimer = 0;
  toast(msg: string, sec = 3) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.remove("hidden");
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => t.classList.add("hidden"), sec * 1000);
  }

  devHelp(text: string | null) {
    const el = $("dev-help");
    el.classList.toggle("hidden", text === null);
    if (text !== null) el.textContent = text;
  }
}
