/**
 * LoadingScreen — หน้าโหลดก่อนเข้าเกม
 * หน้าตา (HTML + CSS + ข้อความ) อยู่ใน index.html เพราะต้องขึ้นก่อนไฟล์ JS/CSS ของเกมจะโหลดเสร็จ
 * ไฟล์นี้แค่ขยับแถบ และปิดหน้าเมื่อฉากพร้อมเล่น
 */
import * as THREE from "three";
import { Config } from "../config";

const root = document.getElementById("loading")!;
const fill = document.getElementById("ld-fill")!;
let value = 0;

/** ขยับแถบไปที่ v (0..1) แถบเดินหน้าอย่างเดียว */
function progress(v: number) {
  if (v <= value) return;
  value = v;
  fill.style.transition = ""; // เลิกคลานเอง ใช้จังหวะใน CSS
  fill.style.transform = `scaleX(${v})`;
}

export const loading = {
  /** โค้ดเกมมาแล้ว: แถบเดินตามจำนวนภาพ/โมเดลที่โหลดเสร็จ (นับทุกไฟล์ที่โหลดผ่าน loader ของ Three.js) */
  trackAssets() {
    const { codeShare, assetShare } = Config.ui.loading;
    progress(codeShare);
    THREE.DefaultLoadingManager.onProgress = (_url, n, total) => progress(codeShare + (assetShare * n) / total);
  },

  /** ฉากพร้อมแล้ว: แถบเต็ม จางหน้าโหลดออก แล้วลบทิ้ง */
  done() {
    progress(1);
    root.classList.add("done");
    root.addEventListener("transitionend", (e) => { if (e.target === root) root.remove(); });
  },
};
