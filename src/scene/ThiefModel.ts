/**
 * ThiefModel — ไดโนขโมยไข่จากไฟล์ GLB (ภารกิจ 2)
 * ในไฟล์มีกระดูก Body / Head / Tail / LegL / LegR / FootL / FootR ให้วิ่งและขยับท่าด้วยโค้ด
 * ใช้ interface เดียวกับ Dino (root, carry, walking, worldHeight, setExpression, update)
 * แต่ทิศที่หันให้สั่งผ่าน enter() / turnTo() แทนการหมุน root
 */
import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { Config } from "../config";
import { clamp, damp, rand } from "../core/utils";
import type { Expression } from "./CharacterManager";
import { blobShadow, shadowAll } from "./materials";
import { loadGlb } from "./models";

let model: THREE.Object3D | null = null;

export async function preloadThief() {
  model = await loadGlb(Config.visual.thief.url);
}

/** คืน null ถ้าไม่มีไฟล์โมเดล (แต่ละตัวใช้ geometry/texture ร่วมกัน แต่กระดูกแยกกัน) */
export const createThiefModel = () => (model ? new ThiefModel(clone(model)) : null);

const BONES = ["Body", "Head", "Tail", "LegL", "LegR", "FootL", "FootR"] as const;

export class ThiefModel {
  readonly root = new THREE.Group();
  readonly inner = new THREE.Group();
  /** จุดถือไข่ที่ขโมยมา */
  readonly carry = new THREE.Group();
  walking = 0; // 0 = หยุด, 1 = เดิน, มากกว่า 1 = วิ่งหนี
  private expression: Expression = "normal";
  private bones: Partial<Record<(typeof BONES)[number], THREE.Object3D>> = {};
  /** กลับซ้ายขวาทั้งตัว ให้ตัวที่มาจากซ้ายและขวาดูเหมือนกัน */
  private flip = new THREE.Group();
  private t = rand(0, 10);
  private heading: -1 | 1 = 1;
  private entryHeading: -1 | 1 = 1;
  private yaw = 0;
  private phase = 0;
  private gait = 0;
  private lastX = 0;
  private legY = 0;

  constructor(scene: THREE.Object3D) {
    const c = Config.visual.thief;
    for (const n of BONES) this.bones[n] = scene.getObjectByName(n);
    this.legY = this.bones.LegL?.position.y ?? 0;
    const size = new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3());
    scene.scale.setScalar(c.height / size.y);
    shadowAll(scene, true, false);
    // ท่าจากกระดูกทำให้ขอบเขตเปลี่ยน ไม่ให้ถูกตัดทิ้งตอนอยู่ริมจอ
    scene.traverse((o) => (o.frustumCulled = false));
    this.carry.position.fromArray(c.carry);
    this.flip.add(scene);
    this.inner.add(this.flip, this.carry);
    this.root.add(this.inner, blobShadow(c.height * 0.4));
  }

  get worldHeight() {
    return Config.visual.thief.height * this.root.scale.y;
  }

  /** ทิศที่หันหน้า: 1 = ขวา, -1 = ซ้าย */
  get facing() {
    return this.heading;
  }

  setExpression(e: Expression) {
    this.expression = e;
  }

  /** เริ่มเข้าฉาก: วิ่งไปทางขวา (1) หรือซ้าย (-1) เรียกหลังวางตำแหน่ง root แล้ว */
  enter(dir: -1 | 1) {
    this.heading = this.entryHeading = dir;
    this.yaw = dir * Config.visual.thief.yaw;
    this.flip.scale.x = dir;
    this.lastX = this.root.position.x;
    this.gait = 0;
  }

  /** หันกลับไปอีกทาง (หมุนผ่านด้านหน้า) */
  turnTo(dir: -1 | 1) {
    this.heading = dir;
  }

  update(dt: number) {
    const c = Config.visual.thief;
    this.t += dt;
    const t = this.t;
    const { Body, Head, Tail, LegL, LegR, FootL, FootR } = this.bones;

    // ก้าวตามระยะที่เคลื่อนจริง เท้าจะได้ไม่ไถลพื้น และหยุดก้าวเองเมื่อหยุดเดิน
    const moved = Math.abs(this.root.position.x - this.lastX);
    this.lastX = this.root.position.x;
    this.gait = damp(this.gait, this.walking > 0 && moved > 0 ? 1 : 0, 10, dt);
    const run = clamp((this.walking - 1) / 0.3, 0, 1);
    const stride = c.stride * (1 + run * 0.2);
    const hip = this.legY * this.worldHeight;
    if (this.walking > 0) this.phase += (Math.PI * moved) / (2 * hip * Math.sin(stride));
    const s = Math.sin(this.phase), k = Math.cos(this.phase), g = this.gait;

    const leg = (bone: THREE.Object3D | undefined, foot: THREE.Object3D | undefined, sign: 1 | -1) => {
      const angle = s * sign * stride * g;
      const lift = Math.max(0, -k * sign) * g; // ยกขาเฉพาะจังหวะเหวี่ยงไปข้างหน้า
      if (bone) {
        bone.rotation.x = angle;
        bone.position.y = this.legY + lift * c.lift;
      }
      if (foot) foot.rotation.x = -angle + lift * 0.35; // ฝ่าเท้าราบกับพื้น ปลายเท้าตกตอนยก
    };
    leg(LegL, FootL, 1);
    leg(LegR, FootR, -1);
    // ขากางสุด สะโพกต้องต่ำลง เท้าถึงจะแตะพื้น
    this.inner.position.y = -(1 - Math.cos(s * stride * g)) * this.legY * c.height;

    const lean = (c.lean + run * c.lean) * g;
    if (Body) Body.rotation.set(lean, s * 0.1 * g, 0);
    if (Tail) Tail.rotation.set(-lean * 0.5, g > 0.5 ? -s * 0.22 : Math.sin(t * 2.4) * 0.2, 0);
    if (Head) {
      const dizzy = this.expression === "dizzy", confused = this.expression === "surprised";
      // มึน = หัวหมุนวน, งง = ส่ายหน้า, ได้ไข่ = พยักหน้าดีใจ
      const nod = dizzy ? Math.sin(t * 12) * 0.25 : this.expression === "happy" ? Math.sin(t * 10) * 0.07 : Math.abs(k) * 0.05 * g;
      // ชดเชยหัวที่เอียงมาในไฟล์ แล้วเหลือบมาทางกล้องนิดหน่อย
      const toCamera = this.heading === this.entryHeading ? -c.lookAtCamera : c.lookAtCamera;
      const look = c.headFix + toCamera + (confused ? Math.sin(t * 9) * 0.35 : 0);
      Head.rotation.set(nod - lean * 0.8, damp(Head.rotation.y, look, 10, dt), dizzy ? Math.cos(t * 12) * 0.25 : 0);
    }

    this.yaw = damp(this.yaw, this.heading * c.yaw, 12, dt);
    this.inner.rotation.y = this.yaw;
    // หายใจ
    const b = Math.sin(t * 3) * 0.015 * (1 - g);
    this.inner.scale.set(1 - b * 0.5, 1 + b, 1);
  }
}
