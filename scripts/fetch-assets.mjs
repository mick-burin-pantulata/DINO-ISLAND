// คัดลอกไฟล์ WASM ของ MediaPipe และดาวน์โหลดโมเดลมาเก็บในเครื่อง
// เพื่อให้เกมเปิดได้แม้หน้างาน Event ไม่มีอินเทอร์เน็ต
// ใช้: npm run setup:assets
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const wasmSrc = join(root, "node_modules/@mediapipe/tasks-vision/wasm");
const wasmDst = join(root, "public/mediapipe/wasm");
mkdirSync(wasmDst, { recursive: true });
cpSync(wasmSrc, wasmDst, { recursive: true });
console.log("✓ copied MediaPipe wasm → public/mediapipe/wasm");

const MODELS = {
  "hand_landmarker.task":
    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
  "pose_landmarker_lite.task":
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
};
const modelDir = join(root, "public/models");
mkdirSync(modelDir, { recursive: true });
for (const [name, url] of Object.entries(MODELS)) {
  const out = join(modelDir, name);
  if (existsSync(out)) { console.log(`✓ ${name} (มีอยู่แล้ว)`); continue; }
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    writeFileSync(out, Buffer.from(await res.arrayBuffer()));
    console.log(`✓ downloaded ${name}`);
  } catch (e) {
    console.warn(`⚠ โหลด ${name} ไม่สำเร็จ (${e.message}) เกมจะลองโหลดจากอินเทอร์เน็ตแทนตอนเปิด`);
  }
}
