/**
 * CharacterManager — สร้างตัวละครและวัตถุแบบ Cute Stylized / Vinyl Toy จาก primitive
 * ไดโนหัวโต ตัวป้อม แขนขาสั้น พร้อม animation หายใจ กะพริบตา เดิน กระโดด ดีใจ ตกใจ หลับ
 * (Step 4 ของแผน: เปลี่ยนเป็นโมเดลจริงได้โดยแก้ไฟล์นี้)
 */
import * as THREE from "three";
import { Config, type BabyKind, type EggType } from "../config";
import { rand } from "../core/utils";
import { blobShadow, canvasTexture, matte, shadowAll, toy, unlit } from "./materials";
import { LAYER, pictureHolder, pictures, pileLayout } from "./pictures";

export type Expression = "normal" | "happy" | "sleep" | "surprised" | "angry" | "dizzy";

export interface DinoStyle {
  body: number;
  belly: number;
  spikes: number;
  cheek?: number;
  hat?: boolean;
  scarf?: number;
  mask?: boolean;
  shellHat?: boolean;
  spots?: number;
  crown?: boolean;
}

export const DINO_STYLES = {
  hero: { body: 0x7fc94a, belly: 0xf6eccb, spikes: 0xf4b63c, hat: true, scarf: 0xd94a3d } as DinoStyle,
  thief: { body: 0x9b8fc4, belly: 0xe0d9f0, spikes: 0x6c5f9e, mask: true } as DinoStyle,
  trex: { body: 0xf6a23c, belly: 0xfde3a7, spikes: 0xe0702c, scarf: 0xd94a3d, cheek: 0xff8a7a } as DinoStyle,
  babyNormal: { body: 0x8fd65a, belly: 0xf6eccb, spikes: 0xf4b63c, shellHat: true } as DinoStyle,
  babySpotted: { body: 0x6cc7c0, belly: 0xf0f7e6, spikes: 0x3d9f98, shellHat: true, spots: 0x3d9f98 } as DinoStyle,
  babyGold: { body: 0xffcf3f, belly: 0xfff4c9, spikes: 0xff9a2e, shellHat: true, crown: true } as DinoStyle,
};

export const babyStyleFor = (t: EggType) =>
  t === "gold" ? DINO_STYLES.babyGold : t === "spotted" ? DINO_STYLES.babySpotted : DINO_STYLES.babyNormal;

const sphere = (r: number, w = 24, h = 16) => new THREE.SphereGeometry(r, w, h);

/** ไดโน 1 ตัว พร้อมระบบ animation ภายใน */
export class Dino {
  readonly root = new THREE.Group();
  /** ใช้ squash/stretch และ bob */
  readonly inner = new THREE.Group();
  readonly head = new THREE.Group();
  private eyesOpen = new THREE.Group();
  private eyesHappy = new THREE.Group();
  private eyesSleep = new THREE.Group();
  private eyesDizzy = new THREE.Group();
  private pupils: THREE.Mesh[] = [];
  private legs: THREE.Object3D[] = [];
  private arms: THREE.Object3D[] = [];
  private tail: THREE.Object3D;
  readonly carry = new THREE.Group();
  readonly shadow: THREE.Mesh;
  /** ขนาดตัวโดยประมาณ (หน่วยโลก ก่อน scale) */
  static readonly HEIGHT = 1.45;

  expression: Expression = "normal";
  walking = 0; // 0..1 ความเร็วเดิน
  breathe = 1;
  private t = rand(0, 10);
  private blinkIn = rand(1, 3);
  private blinkT = 0;
  hop = 0; // ความสูงกระโดดปัจจุบัน (จัดการจากภายนอก)

  constructor(readonly style: DinoStyle) {
    const s = style;
    const bodyM = toy(s.body), bellyM = toy(s.belly), spikeM = toy(s.spikes), dark = matte(0x2b2320, 0.4);

    // ลำตัวป้อม ๆ
    const body = new THREE.Mesh(sphere(0.42), bodyM);
    body.scale.set(1, 0.95, 0.92);
    body.position.y = 0.46;
    const belly = new THREE.Mesh(sphere(0.32), bellyM);
    belly.scale.set(0.95, 1, 0.55);
    belly.position.set(0, 0.42, 0.22);
    this.inner.add(body, belly);

    if (s.spots) {
      for (let i = 0; i < 6; i++) {
        const sp = new THREE.Mesh(sphere(0.07, 10, 8), toy(s.spots));
        const a = rand(-2.2, 2.2), y = rand(0.35, 0.65);
        sp.position.set(Math.sin(a) * 0.4, y, Math.cos(a) * -0.36 - 0.02);
        sp.scale.z = 0.4;
        sp.lookAt(0, y, 0);
        this.inner.add(sp);
      }
    }

    // ขาสั้น
    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.12, 6, 12), bodyM);
      thigh.position.y = -0.08;
      const foot = new THREE.Mesh(sphere(0.15, 16, 10), bodyM);
      foot.scale.set(1, 0.6, 1.3);
      foot.position.set(0, -0.2, 0.05);
      leg.add(thigh, foot);
      leg.position.set(side * 0.2, 0.25, 0.02);
      this.inner.add(leg);
      this.legs.push(leg);

      const arm = new THREE.Group();
      const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.12, 6, 10), bodyM);
      a.position.y = -0.08;
      arm.add(a);
      arm.position.set(side * 0.34, 0.6, 0.16);
      arm.rotation.z = side * 0.5;
      arm.rotation.x = -0.5;
      this.inner.add(arm);
      this.arms.push(arm);
    }

    // หาง
    const tail = new THREE.Group();
    const tailM = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.62, 16), bodyM);
    tailM.rotation.x = -Math.PI / 2 - 0.35;
    tailM.position.z = -0.26;
    tail.add(tailM);
    tail.position.set(0, 0.32, -0.3);
    this.inner.add(tail);
    this.tail = tail;

    // หัวโต
    const headBall = new THREE.Mesh(sphere(0.4), bodyM);
    headBall.scale.set(1.06, 0.95, 1);
    const snout = new THREE.Mesh(sphere(0.27), bodyM);
    snout.scale.set(1.1, 0.78, 0.95);
    snout.position.set(0, -0.08, 0.27);
    const chin = new THREE.Mesh(sphere(0.2), bellyM);
    chin.scale.set(1.1, 0.5, 0.9);
    chin.position.set(0, -0.2, 0.3);
    this.head.add(headBall, snout, chin);

    // ปากยิ้ม
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.022, 6, 16, Math.PI), dark);
    mouth.rotation.z = Math.PI;
    mouth.position.set(0, -0.09, 0.53);
    this.head.add(mouth);
    // รูจมูก
    for (const side of [-1, 1]) {
      const n = new THREE.Mesh(sphere(0.018, 8, 6), dark);
      n.position.set(side * 0.07, 0.0, 0.54);
      this.head.add(n);
    }

    // ตา
    const eyeWhite = toy(0xffffff, { rough: 0.2, clearcoat: 1 });
    const pupilM = toy(0x1e1a18, { rough: 0.15, clearcoat: 1 });
    for (const side of [-1, 1]) {
      const eye = new THREE.Group();
      const w = new THREE.Mesh(sphere(0.105, 16, 12), eyeWhite);
      w.scale.z = 0.7;
      const p = new THREE.Mesh(sphere(0.07, 16, 12), pupilM);
      p.position.z = 0.05;
      p.scale.z = 0.6;
      const hl = new THREE.Mesh(sphere(0.022, 8, 6), unlit(0xffffff));
      hl.position.set(0.025, 0.03, 0.095);
      eye.add(w, p, hl);
      eye.position.set(side * 0.16, 0.08, 0.33);
      eye.rotation.y = side * 0.25;
      this.eyesOpen.add(eye);
      this.pupils.push(p);

      // ^ ^ ตาดีใจ
      const happy = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 6, 12, Math.PI), dark);
      happy.position.set(side * 0.16, 0.07, 0.39);
      this.eyesHappy.add(happy);
      // ─ ตาหลับ
      const sleep = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.016, 6, 12, Math.PI), dark);
      sleep.rotation.z = Math.PI;
      sleep.position.set(side * 0.16, 0.1, 0.39);
      this.eyesSleep.add(sleep);
      // @ @ ตามึน
      const dz = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.016, 6, 16), dark);
      dz.position.set(side * 0.16, 0.08, 0.39);
      this.eyesDizzy.add(dz);
    }
    this.head.add(this.eyesOpen, this.eyesHappy, this.eyesSleep, this.eyesDizzy);

    // แก้มชมพู
    for (const side of [-1, 1]) {
      const ch = new THREE.Mesh(sphere(0.06, 12, 8), unlit(s.cheek ?? 0xff9aa2, 0.75));
      ch.scale.set(1.3, 0.7, 0.4);
      ch.position.set(side * 0.27, -0.06, 0.36);
      ch.lookAt(side * 0.6, -0.06, 1);
      this.head.add(ch);
    }

    // หนามบนหัว/หลัง
    const spikeGeo = new THREE.ConeGeometry(0.07, 0.16, 10);
    const spikePos: [number, number, number, number][] = [
      [0, 0.38, 0.02, 0.2], [0, 0.34, -0.17, -0.4], [0, 0.22, -0.32, -0.9],
    ];
    for (const [x, y, z, rx] of spikePos) {
      const sp = new THREE.Mesh(spikeGeo, spikeM);
      sp.position.set(x, y, z);
      sp.rotation.x = rx;
      this.head.add(sp);
    }
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Mesh(spikeGeo, spikeM);
      sp.position.set(0, 0.8 - i * 0.18, -0.3 - i * 0.07);
      sp.rotation.x = -0.9 - i * 0.3;
      this.inner.add(sp);
    }

    this.head.position.set(0, 1.0, 0.06);
    this.inner.add(this.head);

    // อุปกรณ์เสริม
    if (s.hat) {
      const hat = new THREE.Group();
      const hatM = toy(0xe6c07a, { rough: 0.7, clearcoat: 0.1 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.52, 0.04, 28), hatM);
      const dome = new THREE.Mesh(sphere(0.3, 20, 12), hatM);
      dome.scale.y = 0.75;
      dome.position.y = 0.08;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.302, 0.302, 0.07, 24), toy(0x9a6a3e));
      band.position.y = 0.06;
      hat.add(brim, dome, band);
      hat.position.set(0, 0.32, -0.02);
      hat.rotation.x = -0.15;
      this.head.add(hat);
    }
    if (s.scarf) {
      const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.08, 10, 24), toy(s.scarf, { rough: 0.8, clearcoat: 0 }));
      scarf.rotation.x = Math.PI / 2;
      scarf.position.y = 0.78;
      scarf.scale.set(1.1, 1, 1);
      this.inner.add(scarf);
      const knot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.06), toy(s.scarf, { rough: 0.8, clearcoat: 0 }));
      knot.position.set(0.18, 0.66, 0.24);
      knot.rotation.z = 0.4;
      this.inner.add(knot);
    }
    if (s.mask) {
      const mask = new THREE.Mesh(new THREE.TorusGeometry(0.385, 0.07, 8, 30), toy(0x2c2a3a, { rough: 0.6 }));
      mask.position.set(0, 0.08, 0.0);
      mask.scale.set(1.08, 1, 1.02);
      mask.rotation.x = Math.PI / 2 - 0.08;
      this.head.add(mask);
      const tie = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 8), toy(0x2c2a3a));
      tie.position.set(0.05, 0.05, -0.42);
      tie.rotation.x = -2.0;
      this.head.add(tie);
    }
    if (s.shellHat) {
      const shell = new THREE.Mesh(new THREE.SphereGeometry(0.33, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.2), toy(0xfff6e2, { rough: 0.35 }));
      shell.position.set(0, 0.2, 0);
      shell.rotation.x = -0.15;
      this.head.add(shell);
      for (let i = 0; i < 8; i++) {
        const z = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.12, 4), toy(0xfff6e2, { rough: 0.35 }));
        const a = (i / 8) * Math.PI * 2;
        z.position.set(Math.cos(a) * 0.3, 0.26, Math.sin(a) * 0.3 - 0.02);
        z.rotation.x = Math.PI;
        this.head.add(z);
      }
    }
    if (s.crown) {
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.12, 5, 1, true), toy(0xffe066, { metal: 0.6, rough: 0.25 }));
      crown.position.set(0, 0.52, 0);
      this.head.add(crown);
    }

    this.carry.position.set(0, 0.55, 0.42);
    this.inner.add(this.carry);
    this.root.add(this.inner);
    shadowAll(this.root, true, false);
    this.shadow = blobShadow(0.55);
    this.root.add(this.shadow);
    this.setExpression("normal");
  }

  setExpression(e: Expression) {
    this.expression = e;
    this.eyesOpen.visible = e === "normal" || e === "surprised" || e === "angry";
    this.eyesHappy.visible = e === "happy";
    this.eyesSleep.visible = e === "sleep";
    this.eyesDizzy.visible = e === "dizzy";
    const big = e === "surprised" ? 1.35 : 1;
    this.eyesOpen.scale.setScalar(big);
    for (const p of this.pupils) p.scale.set(e === "angry" ? 0.8 : 1, e === "angry" ? 0.8 : 1, 0.6);
  }

  update(dt: number) {
    this.t += dt;
    const t = this.t;
    // หายใจ
    const br = this.expression === "sleep" ? 0.05 : 0.025;
    const bs = this.expression === "sleep" ? 1.6 : 3;
    this.inner.scale.set(1 - Math.sin(t * bs) * br * 0.5 * this.breathe, 1 + Math.sin(t * bs) * br * this.breathe, 1);
    // กะพริบตา
    if (this.expression === "normal" || this.expression === "angry") {
      this.blinkIn -= dt;
      if (this.blinkIn <= 0) { this.blinkT = 0.14; this.blinkIn = rand(2, 4.5); }
      if (this.blinkT > 0) {
        this.blinkT -= dt;
        this.eyesOpen.scale.y = 0.12;
      } else this.eyesOpen.scale.y = this.eyesOpen.scale.x;
    }
    // หางกระดิก
    this.tail.rotation.y = Math.sin(t * 2.4) * 0.25;
    // เดิน
    if (this.walking > 0.01) {
      const w = t * 11;
      this.legs[0].rotation.x = Math.sin(w) * 0.7 * this.walking;
      this.legs[1].rotation.x = -Math.sin(w) * 0.7 * this.walking;
      this.arms[0].rotation.x = -0.5 - Math.sin(w) * 0.5 * this.walking;
      this.arms[1].rotation.x = -0.5 + Math.sin(w) * 0.5 * this.walking;
      this.inner.position.y = Math.abs(Math.sin(w)) * 0.08 * this.walking + this.hop;
      this.inner.rotation.z = Math.sin(w) * 0.06 * this.walking;
    } else {
      this.legs[0].rotation.x = this.legs[1].rotation.x = 0;
      this.inner.position.y = this.hop;
      this.inner.rotation.z = 0;
    }
    if (this.expression === "happy") {
      this.arms[0].rotation.z = -0.5 - Math.abs(Math.sin(t * 8)) * 0.9;
      this.arms[1].rotation.z = 0.5 + Math.abs(Math.sin(t * 8)) * 0.9;
    } else {
      this.arms[0].rotation.z = -0.5;
      this.arms[1].rotation.z = 0.5;
    }
    this.shadow.scale.setScalar(1 - Math.min(0.5, this.hop * 0.4));
  }

  /** ไดโนที่ scale แล้วสูงเท่าไรในโลก */
  get worldHeight() {
    return Dino.HEIGHT * this.root.scale.y;
  }
}

// ---------------------------------------------------------------------------
// ไข่
// ---------------------------------------------------------------------------

/** รูปทรงไข่: ด้านบนเรียวกว่าด้านล่าง ขนาดสูง 1 หน่วย กว้าง EGG_WIDTH */
export const EGG_WIDTH = 0.81;
/** ครึ่งความกว้างของไข่ที่ความสูง y (0 = ก้น, 1 = ยอด) */
export const eggHalf = (y: number) => {
  const s = 2 * y - 1;
  return Math.sqrt(Math.max(0, 1 - s * s)) * (1 - 0.14 * s) * (EGG_WIDTH / 2);
};

/** แนวที่เปลือกแตก ในพิกัดของไข่สูง 1 หน่วย (x = 0 กลางไข่, y = 0 ก้นไข่) ตรงกับขอบหยักของเปลือกในภาพลูกไดโนที่จะฟักจากไข่นี้ */
export function crackLine(kind: BabyKind): THREE.Vector2[] {
  const line = Config.visual.babies.rim[kind].map(([x, y]) => new THREE.Vector2(x - 0.5, y).multiplyScalar(EGG_WIDTH)); // เปลือกในภาพกว้างเท่าไข่
  // ปลายสองข้างจรดขอบไข่พอดี
  line[0].x = -eggHalf(line[0].y);
  line[line.length - 1].x = eggHalf(line[line.length - 1].y);
  return line;
}

let eggGeo: THREE.BufferGeometry | null = null;
export function eggGeometry() {
  if (eggGeo) return eggGeo;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 32; i++) {
    const a = -Math.PI / 2 + (i / 32) * Math.PI;
    const y = Math.sin(a);
    pts.push(new THREE.Vector2(Math.max(0.0001, eggHalf((y + 1) / 2)), y * 0.5));
  }
  eggGeo = new THREE.LatheGeometry(pts, 40);
  eggGeo.computeVertexNormals();
  if (pictures.eggs) {
    // ฉายภาพจากด้านหน้าตรง ๆ ลงบนทรงไข่
    const p = eggGeo.attributes.position, uv = eggGeo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + 0.5, p.getY(i) + 0.5);
  }
  return eggGeo;
}

const eggMatCache = new Map<string, THREE.Material>();
/** inside = ไข่ที่อยู่ในตะกร้า/รัง: วาดคั่นระหว่างชั้นหลังกับขอบหน้าของภาพ */
function eggMaterial(type: EggType, inside = false): THREE.Material {
  const key = type + (inside ? "-inside" : "");
  let m = eggMatCache.get(key);
  if (m) return m;
  if (inside) {
    m = eggMaterial(type).clone();
    m.transparent = true;
    m.depthWrite = false;
  } else if (pictures.eggs) {
    m = new THREE.MeshBasicMaterial({ map: pictures.eggs[type], fog: false, toneMapped: false });
  } else if (type === "normal") {
    m = new THREE.MeshPhysicalMaterial({ color: 0xfff3dc, roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.3, sheen: 0.4 });
  } else if (type === "spotted") {
    const tex = canvasTexture(256, 128, (g) => {
      g.fillStyle = "#e9f6dc";
      g.fillRect(0, 0, 256, 128);
      g.fillStyle = "#58b56a";
      for (let i = 0; i < 26; i++) {
        g.beginPath();
        g.ellipse(rand(0, 256), rand(8, 120), rand(7, 14), rand(6, 11), rand(0, 3), 0, Math.PI * 2);
        g.fill();
      }
    });
    m = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.3 });
  } else {
    m = new THREE.MeshPhysicalMaterial({ color: 0xffc928, metalness: 0.75, roughness: 0.22, clearcoat: 1, emissive: 0xffa000, emissiveIntensity: 0.28 });
  }
  eggMatCache.set(key, m);
  return m;
}

export function createEgg(type: EggType, size = 1) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(eggGeometry());
  m.position.y = 0.5;
  g.add(m);
  g.scale.setScalar(size);
  setEgg(g, type);
  return g;
}

/** เปลี่ยนเกรดไข่ และบอกว่าอยู่ในตะกร้า/รังหรือไม่ (อยู่ข้างใน = ขอบหน้าบังได้ และไม่ทอดเงาลงพื้น) */
export function setEgg(egg: THREE.Object3D, type: EggType, inside = false) {
  const m = egg.children[0] as THREE.Mesh;
  m.material = eggMaterial(type, inside);
  m.renderOrder = inside ? LAYER.egg : 0;
  m.castShadow = !inside;
  egg.userData.type = type;
}

/** ไข่สำหรับฟัก (Mission 3) มีรอยร้าวหยัก \/\/\/ ที่ลามจากกลางไข่ออกไปสองข้าง */
export class HatchEgg {
  readonly root = new THREE.Group();
  readonly mesh: THREE.Mesh;
  private canvas = document.createElement("canvas");
  private tex: THREE.CanvasTexture;
  /** แนวรอยร้าวบน canvas (x วัดจากกลางไข่) */
  private crack: { x: number; y: number }[] = [];
  type: EggType = "normal";

  constructor() {
    this.canvas.width = 512;
    this.canvas.height = pictures.eggs ? 512 : 256;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(eggGeometry(), pictures.eggs
      ? new THREE.MeshBasicMaterial({ map: this.tex, fog: false, toneMapped: false })
      : new THREE.MeshPhysicalMaterial({ map: this.tex, roughness: 0.32, clearcoat: 0.8 }));
    this.mesh.position.y = 0.5;
    this.mesh.castShadow = true;
    this.root.add(this.mesh);
  }

  /** ไข่ลอยขึ้นมาจากในรัง: ให้ขอบหน้าของรังบังได้ */
  risesFromNest() {
    const m = this.mesh.material as THREE.Material;
    m.transparent = true;
    m.depthWrite = false;
    this.mesh.renderOrder = LAYER.egg;
    return this;
  }

  /** kind = ลูกไดโนที่จะฟักออกมา (รอยร้าวตรงกับขอบเปลือกของพันธุ์นั้น) */
  setType(type: EggType, kind: BabyKind) {
    this.type = type;
    const { width: w, height: h } = this.canvas;
    const wrap = (v: number) => Math.asin(Math.min(1, Math.max(-1, v)));
    this.crack = crackLine(kind).map((p) => pictures.eggs
      ? { x: p.x * w, y: (1 - p.y) * h }
      : { x: (wrap(p.x / eggHalf(p.y)) / (Math.PI * 2)) * w, y: (0.5 - wrap(2 * p.y - 1) / Math.PI) * h }); // ไข่ 3D เดิม: ลายพันรอบใบ
    const m = this.mesh.material;
    if (m instanceof THREE.MeshPhysicalMaterial) {
      m.metalness = type === "gold" ? 0.55 : 0;
      m.roughness = type === "gold" ? 0.25 : 0.32;
      m.emissive.set(type === "gold" ? 0x7a4a00 : 0x000000);
    }
    this.draw(0);
  }

  /** progress 0..1 ยิ่งมากยิ่งร้าวมาก */
  draw(progress: number) {
    const g = this.canvas.getContext("2d")!;
    const t = this.type;
    if (pictures.eggs) g.drawImage(pictures.eggs[t].image as CanvasImageSource, 0, 0, 512, 512);
    else this.paintShell(g, t);
    const c = Config.visual.crack;
    const open = Math.min(1, progress * 1.15); // รอยร้าวครบทั้งแนวตั้งแต่จังหวะก่อนสุดท้าย
    const reach = open * -this.crack[0].x, width = c.widthMin + (c.widthMax - c.widthMin) * open;
    g.lineCap = g.lineJoin = "round";
    // กลางไข่: ภาพไข่อยู่กลาง canvas · ไข่ 3D เดิมอยู่ที่รอยต่อซ้าย-ขวา จึงต้องวาดสองฝั่ง
    for (const mid of open ? (pictures.eggs ? [256] : [0, 512]) : []) {
      g.save();
      g.beginPath();
      g.rect(mid - reach, 0, reach * 2, this.canvas.height);
      g.clip();
      g.translate(mid, 0);
      // เส้นสว่างเยื้องลงล่าง = ความหนาของเปลือก, เส้นเข้ม = ร่องที่แตก
      for (const [color, w, off] of [["rgba(255,255,255,0.75)", width, width * 0.7], [c.color[t], width, 0]] as const) {
        g.strokeStyle = color;
        g.lineWidth = w;
        g.beginPath();
        for (const p of this.crack) g.lineTo(p.x, p.y + off);
        g.stroke();
      }
      g.restore();
    }
    this.tex.needsUpdate = true;
  }

  /** เปลือกไข่แบบ 3D (ใช้เมื่อไม่มีภาพไข่) */
  private paintShell(g: CanvasRenderingContext2D, t: EggType) {
    g.fillStyle = t === "gold" ? "#ffcc33" : t === "spotted" ? "#e9f6dc" : "#fff3dc";
    g.fillRect(0, 0, 512, 256);
    if (t === "spotted") {
      g.fillStyle = "#58b56a";
      const r = mulberry(7);
      for (let i = 0; i < 30; i++) {
        g.beginPath();
        g.ellipse(r() * 512, 10 + r() * 236, 12 + r() * 14, 10 + r() * 10, r() * 3, 0, Math.PI * 2);
        g.fill();
      }
    }
    if (t === "gold") {
      const grd = g.createLinearGradient(0, 0, 0, 256);
      grd.addColorStop(0, "rgba(255,255,220,0.6)");
      grd.addColorStop(0.5, "rgba(255,255,255,0)");
      g.fillStyle = grd;
      g.fillRect(0, 0, 512, 256);
    }
  }
}

function mulberry(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// วัตถุอื่น ๆ
// ---------------------------------------------------------------------------

let wickerTex: THREE.Texture | null = null;
function wicker() {
  wickerTex ??= canvasTexture(256, 128, (g) => {
    g.fillStyle = "#d9a35a";
    g.fillRect(0, 0, 256, 128);
    for (let y = 0; y < 128; y += 16) {
      for (let x = 0; x < 256; x += 32) {
        const off = (y / 16) % 2 ? 16 : 0;
        const grd = g.createLinearGradient(x + off, y, x + off, y + 16);
        grd.addColorStop(0, "#f0c27a");
        grd.addColorStop(1, "#b97f3a");
        g.fillStyle = grd;
        g.beginPath();
        g.roundRect(x + off + 2, y + 2, 28, 12, 6);
        g.fill();
      }
    }
  });
  wickerTex.wrapS = wickerTex.wrapT = THREE.RepeatWrapping;
  wickerTex.repeat.set(3, 1);
  return wickerTex;
}

/**
 * ตะกร้า (ฐานอยู่ที่ y=0) ไม่มีเงา
 * userData: mats = วัสดุที่เปลี่ยนสีตอนไหม้, catchY = ความสูงที่ไข่ตกถึงแล้วนับว่ารับได้, bedY = ก้นไข่แถวหน้าที่กองข้างใน
 */
export function createBasket() {
  const g = new THREE.Group();
  if (pictures.basket) pictureBasket(g, pictures.basket);
  else toyBasket(g);
  return g;
}

function pictureBasket(g: THREE.Group, map: THREE.Texture) {
  const { width, mouth } = Config.visual.basket;
  const lip = Array.from({ length: 33 }, (_, i): [number, number] => {
    const a = (i / 32) * Math.PI;
    return [mouth.x - mouth.rx * Math.cos(a), mouth.y + mouth.ry * Math.sin(a)];
  });
  const { mats, lipY } = pictureHolder(g, map, width, lip, true);
  g.userData = { mats, catchY: lipY - 0.08, bedY: lipY - 0.2 };
}

/** ตะกร้า 3D ที่สร้างด้วยโค้ด */
function toyBasket(g: THREE.Group) {
  const pts = [
    new THREE.Vector2(0.0, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0.62, 0.12),
    new THREE.Vector2(0.72, 0.45), new THREE.Vector2(0.8, 0.75),
  ];
  const mat = new THREE.MeshStandardMaterial({ map: wicker(), roughness: 0.85, side: THREE.DoubleSide });
  const bowl = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), mat);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.08, 10, 36), toy(0xc98d45, { rough: 0.8, clearcoat: 0.1 }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.75;
  g.add(bowl, rim);
  // ถุงมือการ์ตูนจับขอบตะกร้า
  for (const side of [-1, 1]) {
    const glove = new THREE.Group();
    const palm = new THREE.Mesh(sphere(0.2), toy(0xffffff, { rough: 0.5 }));
    palm.scale.set(1, 0.85, 0.8);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.14, 16), toy(0xf4a62a));
    cuff.rotation.z = Math.PI / 2;
    cuff.position.x = side * 0.2;
    glove.add(palm, cuff);
    glove.position.set(side * 0.88, 0.72, 0.1);
    g.add(glove);
  }
  g.userData = { mats: [mat], catchY: 0.7, bedY: 0.45 };
}

/** รัง (ฐานอยู่ที่ y=0) · userData: bedY = ก้นไข่แถวหน้า, topY = ขอบบนสุดของรัง (ก่อน scale) */
export function createNest(radius = 1.6) {
  const g = new THREE.Group();
  if (pictures.nest) {
    const { width, lip, bed } = Config.visual.nest;
    const { height } = pictureHolder(g, pictures.nest, width * radius, lip, false);
    const shadow = blobShadow(radius * 1.35);
    shadow.scale.y = 0.4;
    shadow.renderOrder = LAYER.back - 0.5;
    g.add(shadow);
    g.userData = { bedY: (1 - bed) * height, topY: height * 0.85 };
    return g;
  }
  g.userData = { bedY: 0.45, topY: 0.45 };
  const strawA = toy(0xc8924e, { rough: 0.9, clearcoat: 0 }), strawB = toy(0xe0b46e, { rough: 0.9, clearcoat: 0 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, radius * 0.32, 14, 40), strawA);
  ring.rotation.x = Math.PI / 2;
  ring.scale.z = 0.8;
  ring.position.y = radius * 0.28;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.05, radius * 0.8, radius * 0.3, 32), strawB);
  base.position.y = radius * 0.12;
  g.add(ring, base);
  // กิ่งไม้รอบรัง
  const twig = new THREE.CylinderGeometry(0.03, 0.03, radius * 0.9, 5);
  for (let i = 0; i < 46; i++) {
    const m = new THREE.Mesh(twig, i % 2 ? strawA : strawB);
    const a = (i / 46) * Math.PI * 2 + rand(-0.1, 0.1);
    m.position.set(Math.cos(a) * radius * 1.05, radius * rand(0.2, 0.5), Math.sin(a) * radius * 1.05);
    m.rotation.set(rand(-0.6, 0.6), a, Math.PI / 2 + rand(-0.5, 0.5));
    g.add(m);
  }
  shadowAll(g);
  return g;
}

/** ตำแหน่งในฉากของไข่ n ใบที่กองอยู่ในรัง (size = ขนาดไข่) ใบท้าย ๆ อยู่บนกอง */
export function nestSpots(nest: THREE.Object3D, n: number, size: number): THREE.Vector3[] {
  const y = nest.position.y + (nest.userData.bedY as number) * nest.scale.y;
  return pileLayout(n).map(({ x, row }) => new THREE.Vector3(nest.position.x + x * size * EGG_WIDTH * 0.85, y + row * size * 0.24, nest.position.z - row * 0.15));
}

export function createHammer() {
  const g = new THREE.Group();
  const pivot = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 1.3, 14), toy(0xffc93c));
  handle.position.y = -0.4;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.35, 14), toy(0xe0473a));
  grip.position.y = -0.9;
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.85, 24), toy(0xe8483b, { clearcoat: 0.9 }));
  head.rotation.z = Math.PI / 2;
  head.position.y = 0.3;
  const capA = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 24), toy(0xffd23f));
  capA.rotation.z = Math.PI / 2;
  capA.position.set(0.45, 0.3, 0);
  const capB = capA.clone();
  capB.position.x = -0.45;
  pivot.add(handle, grip, head, capA, capB);
  g.add(pivot);
  g.userData.pivot = pivot;
  shadowAll(g, true, false);
  return g;
}

/** เส้นสีเหลืองเรืองแสงนุ่ม ๆ บนพื้นใส (วาดสองรอบให้แสงชัดพอบนฉากสว่าง) */
function glowTexture(width: number, path: (g: CanvasRenderingContext2D) => void) {
  return canvasTexture(256, 256, (g) => {
    g.strokeStyle = "#ffd84d";
    g.lineWidth = width;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.shadowColor = "rgba(255, 150, 0, 0.9)";
    g.shadowBlur = 14;
    for (let i = 0; i < 2; i++) { g.beginPath(); path(g); g.stroke(); }
  });
}

/** ตัวบอกว่าค้อนกำลังเล็งตัวไหน (ภารกิจ 2): กรอบสี่เหลี่ยม 4 มุมรอบตัวขโมย */
export class AimMarker {
  readonly root = new THREE.Group();
  private corners: THREE.Sprite[] = [];
  private of: object | null = null;
  private pop = 0;
  private t = 0;

  constructor() {
    // ภาพเดียวเป็นมุมซ้ายบน แล้วหมุนเป็นมุมขวาบน ขวาล่าง ซ้ายล่าง
    const map = glowTexture(34, (g) => { g.moveTo(48, 176); g.lineTo(48, 100); g.quadraticCurveTo(48, 48, 100, 48); g.lineTo(176, 48); });
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, rotation: (-i * Math.PI) / 2, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
      s.center.set(48 / 256, 1 - 48 / 256);
      s.renderOrder = 10;
      this.corners.push(s);
      this.root.add(s);
    }
    this.root.visible = false;
  }

  /** target: id = ตัวที่เล็ง (เปลี่ยนตัว = เด้งเข้าใหม่), at = ตำแหน่งเท้า, w/h = ขนาดกรอบในโลก 3D · null = ซ่อน */
  update(dt: number, target: { id: object; at: THREE.Vector3; w: number; h: number } | null) {
    this.root.visible = !!target;
    if (!target) { this.of = null; return; }
    if (target.id !== this.of) { this.of = target.id; this.pop = 1; }
    this.pop = Math.max(0, this.pop - dt * 5);
    this.t += dt;
    const { w, h } = target;
    this.root.position.copy(target.at);
    // กางออกแล้วหดเข้าตอนเปลี่ยนตัว จากนั้นหายใจเบา ๆ
    const m = h * (0.03 + 0.015 * Math.sin(this.t * 5) + this.pop * this.pop * 0.35);
    const x = w / 2 + m;
    this.corners.forEach((s, i) => {
      const right = i === 1 || i === 2, top = i < 2;
      s.position.set(right ? x : -x, top ? h + m : -m * 0.5, 0);
      s.scale.setScalar(h * 0.4);
    });
  }
}

export function createLavaRock() {
  const tex = canvasTexture(128, 64, (g) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, 128, 64);
    g.strokeStyle = "#ffd36b";
    g.lineWidth = 3;
    for (let i = 0; i < 9; i++) {
      g.beginPath();
      let x = rand(0, 128), y = rand(0, 64);
      g.moveTo(x, y);
      for (let k = 0; k < 4; k++) { x += rand(-18, 18); y += rand(-12, 12); g.lineTo(x, y); }
      g.stroke();
    }
  });
  const m = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.5, 1),
    new THREE.MeshStandardMaterial({ color: 0x4a2a22, roughness: 0.9, emissive: 0xff5a1a, emissiveMap: tex, emissiveIntensity: 2.2 }),
  );
  m.castShadow = true;
  const glow = new THREE.Mesh(sphere(0.75, 16, 10), new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.28, depthWrite: false }));
  const g = new THREE.Group();
  g.add(m, glow);
  return g;
}

/** ป้ายลอย (Zzz, !, ดาวหมุน) จาก canvas */
export function textSprite(text: string, color = "#ffffff", stroke = "#5a3d2b", size = 1) {
  const tex = canvasTexture(256, 256, (g) => {
    g.font = "bold 170px Mitr, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineWidth = 22;
    g.strokeStyle = stroke;
    g.strokeText(text, 128, 138);
    g.fillStyle = color;
    g.fillText(text, 128, 138);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.setScalar(size);
  return s;
}
