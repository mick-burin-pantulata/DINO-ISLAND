/**
 * DebugOverlay — แสดง Keypoints, Hand Position, Gesture State และค่าที่ตรวจจับได้
 * เปิด/ปิดด้วยปุ่ม ` (backtick) หรือ F2
 */
import { Config } from "../config";
import type { GameManager } from "../game/GameManager";
import type { InputManager } from "../input/InputManager";
import { POSE_BONES } from "../input/body-input";

const HAND_BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];

export class DebugOverlay {
  visible = Config.debug.startVisible;
  private canvas = document.getElementById("debug-canvas") as HTMLCanvasElement;
  private text = document.getElementById("debug-text") as HTMLPreElement;
  private g = this.canvas.getContext("2d")!;
  private fps = 60;

  constructor(private input: InputManager, private game: GameManager) {
    this.apply();
  }

  toggle() {
    this.visible = !this.visible;
    this.apply();
  }

  private apply() {
    this.canvas.classList.toggle("hidden", !this.visible);
    this.text.classList.toggle("hidden", !this.visible);
  }

  update(dt: number) {
    this.fps = this.fps * 0.95 + (1 / Math.max(dt, 1e-3)) * 0.05;
    if (!this.visible) return;
    const W = (this.canvas.width = window.innerWidth);
    const H = (this.canvas.height = window.innerHeight);
    const g = this.g;
    g.clearRect(0, 0, W, H);
    const s = this.input.state;
    if (!s) return;
    const dbg = s.raw.debug;

    // keypoints จากกล้อง (พิกัดภาพกล้องแบบกระจก) วาดในกรอบมุมซ้ายบน
    const bw = W * 0.28, bh = bw * (9 / 16), bx = W - bw - 16, by = H * 0.3;
    if (dbg?.pose || dbg?.hands) {
      g.fillStyle = "rgba(0,0,0,0.45)";
      g.fillRect(bx, by, bw, bh);
      g.strokeStyle = "rgba(255,255,255,0.4)";
      g.strokeRect(bx, by, bw, bh);
      const z = Config.input.zone;
      g.strokeStyle = "rgba(255,210,63,0.7)";
      g.setLineDash([6, 6]);
      g.strokeRect(bx + z.minX * bw, by, (z.maxX - z.minX) * bw, bh);
      g.setLineDash([]);
      if (dbg.pose) {
        g.strokeStyle = "#6ad0ff";
        g.lineWidth = 2;
        for (const [a, b] of POSE_BONES) {
          const p = dbg.pose[a], q = dbg.pose[b];
          if ((p.v ?? 1) < 0.3 || (q.v ?? 1) < 0.3) continue;
          g.beginPath();
          g.moveTo(bx + p.x * bw, by + p.y * bh);
          g.lineTo(bx + q.x * bw, by + q.y * bh);
          g.stroke();
        }
        g.fillStyle = "#fff";
        for (const p of dbg.pose) if ((p.v ?? 1) > 0.3) g.fillRect(bx + p.x * bw - 2, by + p.y * bh - 2, 4, 4);
      }
      if (dbg.hands) {
        g.strokeStyle = "#9cff9c";
        g.lineWidth = 1.5;
        for (const h of dbg.hands) {
          for (const [a, b] of HAND_BONES) {
            g.beginPath();
            g.moveTo(bx + h[a].x * bw, by + h[a].y * bh);
            g.lineTo(bx + h[b].x * bw, by + h[b].y * bh);
            g.stroke();
          }
        }
      }
    }

    // ตำแหน่งมือบนจอเกม
    s.hands.forEach((h, i) => {
      if (!h.visible) return;
      g.beginPath();
      g.arc(h.x * W, h.y * H, h.fist ? 18 : 28, 0, Math.PI * 2);
      g.lineWidth = 4;
      g.strokeStyle = i === 0 ? "#ff9fb8" : "#6ad0ff";
      g.stroke();
      g.fillStyle = g.strokeStyle;
      g.font = "bold 14px monospace";
      g.fillText(`${i === 0 ? "L" : "R"} ${h.fist ? "FIST" : h.open ? "OPEN" : "-"}`, h.x * W + 32, h.y * H);
    });

    const f = (n: number | null | undefined, d = 2) => (n === null || n === undefined ? "—" : n.toFixed(d));
    const gm = this.game;
    const rec = this.input.recognizer;
    this.text.textContent = [
      `FPS ${this.fps.toFixed(0)}   detect ${f(dbg?.detectFps, 0)}   input: ${this.input.mode}${this.input.cameraError ? " (camera error)" : ""}`,
      dbg?.detectors ?? "",
      `state: ${gm.state}${gm.paused ? " [PAUSED]" : ""}  t=${gm.stateT.toFixed(1)}  mission=${gm.missionIndex + 1}  lost=${gm.lostT.toFixed(1)}s`,
      `present=${s.present} inZone=${s.inZone} armsUp=${s.armsUp}  camera=${this.input.tracking.status}${this.input.tracking.step ? `(${this.input.tracking.step})` : ""}  trackingId=${dbg?.trackingId ?? "—"} people=${dbg?.people ?? "—"}`,
      `L: ${s.hands[0].visible ? `${f(s.hands[0].x)},${f(s.hands[0].y)} ${s.raw.hands[0].gesture ?? "-"}` : "hidden"}`,
      `R: ${s.hands[1].visible ? `${f(s.hands[1].x)},${f(s.hands[1].y)} ${s.raw.hands[1].gesture ?? "-"}` : "hidden"}`,
      `wristDiff=${f(s.wristDiff)} (th ±${Config.input.alternate.threshold})  altSide=${s.altSide}  beats=${rec.totalBeats}`,
      `fists=${rec.totalFists}  motion=${f(s.motion, 3)} (th ${Config.input.freeze.threshold})  frozen=${s.frozen}`,
      `score=${gm.session.score}  caught=${gm.session.caught.length}  nest=[${gm.session.nestEggs.join(",")}]  hatched=${gm.session.hatched.length}`,
      dbg?.note ? `note: ${dbg.note}` : "",
      `[\`/F2] debug  [N] ข้ามขั้น  [I] สลับกล้อง/เมาส์  [M] เสียง  [Shift+F] เต็มจอ`,
    ].filter(Boolean).join("\n");
  }
}
