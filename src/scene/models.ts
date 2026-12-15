/** โหลดไฟล์โมเดล GLB ล่วงหน้า คืน null ถ้าโหลดไม่ได้ (เกมจะใช้ตัว primitive แทน) */
import type * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export async function loadGlb(url: string): Promise<THREE.Object3D | null> {
  try {
    return (await new GLTFLoader().loadAsync(url)).scene;
  } catch (e) {
    console.warn(`โหลดโมเดล ${url} ไม่ได้ ใช้ตัว primitive แทน`, e);
    return null;
  }
}
