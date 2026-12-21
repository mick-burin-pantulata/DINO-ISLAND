/**
 * TrexModel — T-Rex ตัวจริงจากไฟล์ GLB (ภารกิจ 3)
 * ในไฟล์มีกระดูก Body / Head / Jaw / Tail และเปลือกตา LidL / LidR ให้ขยับท่าได้ด้วยโค้ด
 * ถ้าเปลี่ยนเป็น GLB ที่ไม่มีชื่อเหล่านี้ก็ยังใช้ได้ แค่ขยับหัว/ปาก/หลับตาไม่ได้
 */
import * as THREE from "three";
import { Config } from "../config";
import { rand } from "../core/utils";
import type { Expression } from "./CharacterManager";
import { blobShadow, shadowAll } from "./materials";
import { loadGlb } from "./models";

type Pose = { jaw: number; head: number; drop: number; tail: number };

let model: THREE.Object3D | null = null;

/** โหลดไฟล์ไว้ล่วงหน้าก่อนสร้าง GameManager ถ้าโหลดไม่ได้ เกมจะใช้ T-Rex แบบ primitive แทน */
export async function preloadTrex() {
  model = await loadGlb(Config.visual.trex.url);
}

/** คืน null ถ้าไม่มีไฟล์โมเดล (โมเดลมีชุดเดียว ใช้ได้ทีละตัว) */
export const createTrexModel = () => (model ? new TrexModel(model) : null);

export class TrexModel {
  readonly root = new THREE.Group();
  readonly inner = new THREE.Group();
  /** กำลังจะตื่น: ตัวสั่น */
  stirring = false;
  private bones: Partial<Record<"Body" | "Head" | "Jaw" | "Tail", THREE.Object3D>> = {};
  private lids: THREE.Object3D[] = [];
  private bodyY = 0;
  private pose: Pose = { ...Config.visual.trex.poses.sleep };
  private expression: Expression = "normal";
  private t = 0;
  private exprT = 0;
  private blinkIn = rand(1, 3);

  constructor(scene: THREE.Object3D) {
    for (const n of ["Body", "Head", "Jaw", "Tail"] as const) this.bones[n] = scene.getObjectByName(n);
    this.bodyY = this.bones.Body?.position.y ?? 0;
    for (const n of ["LidL", "LidR"]) {
      const lid = scene.getObjectByName(n);
      if (lid) this.lids.push(lid);
    }
    const size = new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3());
    scene.scale.setScalar(Config.visual.trex.height / size.y);
    shadowAll(scene, true, false);
    // ท่าจากกระดูกทำให้ขอบเขตเปลี่ยน ไม่ให้ถูกตัดทิ้งตอนอยู่ริมจอ
    scene.traverse((o) => (o.frustumCulled = false));
    for (const lid of this.lids) lid.castShadow = false;
    this.inner.add(scene);
    this.root.add(this.inner, blobShadow(Config.visual.trex.height * 0.75));
    this.setExpression("sleep");
  }

  get worldHeight() {
    return Config.visual.trex.height * this.root.scale.y;
  }

  /** จุดเหนือหัวในโลก ใช้วางป้าย Zzz / ! */
  headTop(out: THREE.Vector3) {
    const head = this.bones.Head;
    if (!head) return out.copy(this.root.position).setY(this.worldHeight);
    head.updateWorldMatrix(true, false);
    return head.localToWorld(out.fromArray(Config.visual.trex.headTop));
  }

  setExpression(e: Expression) {
    if (e !== this.expression) this.exprT = 0;
    this.expression = e;
  }

  update(dt: number) {
    const c = Config.visual.trex;
    this.t += dt;
    this.exprT += dt;
    const t = this.t;
    const asleep = this.expression === "sleep";
    const roaring = !asleep && this.exprT < c.roarSec;
    const target = asleep ? c.poses.sleep : roaring ? c.poses.roar : c.poses.watch;
    const k = 1 - Math.exp(-dt * (asleep ? c.sleepEase : c.wakeEase));
    for (const key of Object.keys(this.pose) as (keyof Pose)[]) this.pose[key] += (target[key] - this.pose[key]) * k;

    const { Body, Head, Jaw, Tail } = this.bones;
    const shiver = this.stirring ? Math.sin(t * 50) * 0.03 : roaring ? Math.sin(t * 60) * 0.02 : 0;
    if (Body) Body.position.y = this.bodyY - this.pose.drop;
    if (Head) {
      Head.rotation.x = this.pose.head + (asleep ? Math.sin(t * 1.6) * 0.03 : 0);
      Head.rotation.z = shiver;
      // ตื่นแล้วหันหน้ามาทางผู้เล่น คำรามเสร็จก็กวาดตามองหาคนขยับ
      const look = asleep ? 0 : c.facePlayer + (roaring ? 0 : Math.sin((this.exprT - c.roarSec) * 3) * c.lookSwing);
      Head.rotation.y += (look - Head.rotation.y) * Math.min(1, dt * 8);
    }
    if (Jaw) Jaw.rotation.x = this.pose.jaw + (roaring ? Math.sin(t * 40) * 0.03 : 0);
    if (Tail) {
      Tail.rotation.x = this.pose.tail;
      Tail.rotation.y = Math.sin(t * (asleep ? 1 : 3)) * (asleep ? 0.06 : 0.2);
    }

    // หายใจ
    const br = asleep ? 0.03 : 0.015;
    const b = Math.sin(t * (asleep ? 1.6 : 3)) * br;
    this.inner.scale.set(1 - b * 0.5, 1 + b, 1);

    // หลับตา / กะพริบตา
    this.blinkIn -= dt;
    if (this.blinkIn < -0.12) this.blinkIn = rand(1.2, 3);
    const closed = asleep || (!roaring && this.blinkIn < 0);
    for (const lid of this.lids) lid.visible = closed;
  }
}
