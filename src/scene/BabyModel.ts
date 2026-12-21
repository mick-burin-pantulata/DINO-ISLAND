/**
 * BabyModel — ลูกไดโนจากภาพ 9 พันธุ์ (ไข่สีละ 3) ไข่แบบไหนได้พันธุ์ไหนบ้างดูที่ Config.visual.babies.from
 * - drawBabies()      = เลือกพันธุ์ให้ไข่ทั้งรังก่อนเริ่มฟัก
 * - createHatchling() = นั่งในเปลือกครึ่งใบ ใช้ตอนไข่เพิ่งแตก (เปลือกกว้างเท่าไข่ที่ฟักพอดี)
 * - createShellCap()  = ฝาเปลือกครึ่งบนที่กระเด็นออก ขอบตรงกับรอยร้าวบนไข่ (crackLine)
 * - createBaby()      = ตัวที่ออกจากเปลือกแล้ว ยืนเข้าแถว (ภารกิจ 3, หน้าสรุปผล) · perform() = เล่นท่าประจำตัว (babyTricks.ts)
 *   ออร่ารอบตัว (สีไข่ + ชิ้นประจำพันธุ์) อยู่ใน babyAura.ts
 * ภาพเป็นแผ่นหันหาผู้เล่น ห้ามหมุนรอบแกนตั้ง · โหลดภาพไม่ได้ = ใช้ Dino แบบ 3D เดิม
 */
import * as THREE from "three";
import { Config, type BabyKind, type EggType } from "../config";
import type { AudioManager } from "../core/AudioManager";
import { rand } from "../core/utils";
import type { Hatchling } from "../game/GameSession";
import { babyStyleFor, crackLine, Dino, EGG_WIDTH, eggHalf, type Expression } from "./CharacterManager";
import { BabyAura } from "./babyAura";
import { TRICKS, type Cue } from "./babyTricks";
import { blobShadow } from "./materials";
import type { Particles } from "./Particles";
import { LAYER, pictureMaterial, pictures } from "./pictures";

const boards = new Map<THREE.Texture, THREE.Mesh>();
/** แผ่นภาพสูง 1 หน่วย ฐานอยู่ที่ y=0 กลางภาพอยู่ที่ x=0 (วาดทับรังเสมอ เพราะลูกไดโนอยู่หน้ารัง) */
function board(map: THREE.Texture, height: number) {
  let m = boards.get(map);
  if (!m) {
    m = new THREE.Mesh(new THREE.PlaneGeometry(aspect(map), 1).translate(0, 0.5, 0), pictureMaterial(map));
    (m.material as THREE.Material).side = THREE.DoubleSide; // กลับซ้ายขวาได้
    m.renderOrder = LAYER.over;
    boards.set(map, m);
  }
  const copy = m.clone(); // ใช้ geometry และ material ร่วมกัน
  copy.scale.set(height, height, 1);
  return copy;
}

/** กว้าง ÷ สูง ของภาพ */
const aspect = (map: THREE.Texture) => (map.image as HTMLImageElement).width / (map.image as HTMLImageElement).height;

/** ลูกไดโนแบบภาพ ใช้แทน Dino ได้ในส่วนที่ด่านเรียก (root, inner, hop, setExpression, update) */
export class BabyPicture {
  readonly root = new THREE.Group();
  readonly inner = new THREE.Group();
  /** กระโดดสูงจากพื้น (หน่วยโมเดล) */
  hop = 0;
  private t = rand(0, 6);
  private lively = 1;
  private shadow: THREE.Mesh;
  /** เรียกตอนถึงจังหวะเด่นของท่าประจำตัว พร้อมตำแหน่งในฉาก */
  onCue: ((cue: Cue, at: THREE.Vector3) => void) | null = null;
  /** เล่นท่าประจำตัวเองทุกกี่วินาที (null = ไม่เล่นเอง) */
  repeat: [number, number] | null = null;
  private trickT = -1;
  private nextIn = 0;
  private dir = 1;
  private height: number;
  private width: number;
  private aura: BabyAura;
  private behind: { camera: THREE.Camera; z: number } | null = null;

  constructor(egg: EggType, readonly kind: BabyKind, map: THREE.Texture) {
    const height = (this.height = Config.visual.babies.height[kind]);
    this.width = height * aspect(map);
    this.inner.add(board(map, height));
    this.shadow = blobShadow(height * Math.max(0.34, aspect(map) * 0.36)); // ตัวยาว (สี่ขา) เงากว้างตาม
    this.aura = new BabyAura(egg, kind, this.width, height);
    this.root.add(this.shadow, this.aura.root, this.inner);
  }

  /** หันซ้าย (ภาพต้นฉบับหันขวา) */
  faceLeft() {
    this.inner.children[0].scale.x *= -1;
    this.dir *= -1;
    return this;
  }

  /** ออร่าเบ่งบาน reach = กว้างแค่ไหน · behind = ถอยแสงไปที่ระนาบ z นี้ตามแนวสายตากล้อง (เห็นอยู่ที่เดิม แต่ไม่ทับตัวละครที่ยืนข้างหลัง) */
  showAura(reach = 1, behind: { camera: THREE.Camera; z: number } | null = null) {
    this.aura.reach = reach;
    this.behind = behind;
    this.root.add(this.aura.root);
    this.placeAura();
    this.aura.bloom();
  }

  /** แสงตามตัวตอนวิ่ง/กระโดด */
  private placeAura() {
    const { position: at, scale } = this.aura.root, { x, y } = this.inner.position;
    at.set(x, y, -0.25);
    scale.setScalar(1);
    if (!this.behind) return;
    const { camera: { position: eye }, z } = this.behind, { position: p, scale: { y: s } } = this.root;
    const t = (eye.z - z) / (eye.z - (p.z + at.z * s)); // ขยายออกจากตากล้อง t เท่า ภาพที่เห็นจึงเท่าเดิม
    at.multiplyScalar(s).add(p).sub(eye).multiplyScalar(t).add(eye).sub(p).divideScalar(s);
    scale.setScalar(t);
  }

  /** ออร่าเบ่งบานตอนยังนั่งอยู่ในเปลือก (scale, y = ขนาดและตำแหน่งตัวในเปลือก) */
  showAuraIn(shell: THREE.Object3D, scale: number, y: number) {
    this.aura.reach = 1;
    this.aura.root.scale.setScalar(scale);
    this.aura.root.position.set(0, y, -0.25);
    shell.add(this.aura.root);
    this.aura.bloom();
  }

  /** เล่นท่าประจำตัวหนึ่งครั้ง */
  perform() {
    if (this.trickT < 0) this.trickT = 0;
  }

  setExpression(e: Expression) {
    this.lively = e === "happy" ? 2 : 1;
  }

  update(dt: number) {
    this.t += dt;
    const s = Math.sin(this.t * 3.2 * this.lively) * 0.02 * this.lively;
    this.inner.scale.set(1 - s * 0.6, 1 + s, 1);
    this.inner.rotation.z = Math.sin(this.t * 1.6 * this.lively) * 0.035;
    this.inner.position.set(0, this.hop, 0);
    this.playTrick(dt);
    this.aura.update(dt);
    if (this.aura.root.parent === this.root) this.placeAura();
    this.shadow.position.x = this.inner.position.x;
    this.shadow.scale.setScalar(1 - Math.min(0.5, this.inner.position.y * 0.4));
  }

  /** ท่าประจำตัวซ้อนทับบนการหายใจ/โยกตัวปกติ */
  private playTrick(dt: number) {
    if (this.trickT < 0) {
      if (this.repeat && (this.nextIn -= dt) <= 0) this.perform();
      return;
    }
    const trick = TRICKS[this.kind], before = this.trickT / trick.sec;
    this.trickT += dt;
    const k = this.trickT / trick.sec;
    for (const [at, cue] of trick.cues) {
      if (before > at || k <= at) continue;
      const head = cue !== "dust";
      this.onCue?.(cue, this.inner.localToWorld(new THREE.Vector3(this.dir * this.width * (head ? 0.28 : 0), this.height * (head ? 0.78 : 0.04), 0.1)));
    }
    if (k >= 1) {
      this.trickT = -1;
      this.nextIn = this.repeat ? rand(...this.repeat) : 0;
      return;
    }
    const { x = 0, y = 0, turn = 0, sx = 1, sy = 1 } = trick.pose(k);
    this.inner.position.x += x * this.dir;
    this.inner.position.y += y;
    this.inner.rotation.z += turn * this.dir;
    this.inner.scale.x *= sx;
    this.inner.scale.y *= sy;
  }
}

export type Baby = Dino | BabyPicture;

/** ให้ท่าประจำตัวมีฝุ่น/ดาว/คลื่นเสียง และเสียงร้อง แล้วเล่นท่าครั้งแรกเลย (ลูกไดโน 3D เดิมไม่มีท่า) */
export function showOff(baby: Baby, { particles, audio }: { particles: Particles; audio: AudioManager }, repeat: [number, number] | null = null) {
  if (!(baby instanceof BabyPicture)) return;
  baby.repeat = repeat;
  baby.onCue = (cue, at) => {
    const size = baby.root.scale.y;
    if (cue === "dust") particles.emit("puff", at, { count: 4, color: 0xfff3d6, speed: 1.6 * size, up: 0.5, gravity: 0, life: 0.45, size: 0.45 * size, grow: 1 });
    else particles.burst(Config.visual.fx.trick[cue], at, size);
  };
  baby.perform();
  audio.play("chirp", Config.visual.babies.voice[baby.kind]);
}

export function createBaby({ egg, kind }: Hatchling): Baby {
  const map = pictures.babies[kind];
  return map ? new BabyPicture(egg, kind, map) : new Dino(babyStyleFor(egg));
}

/** ลูกไดโนตัวอย่างครบทุกชิ้น ให้ SceneManager.prewarm() เตรียม shader ไว้ก่อน */
export function sampleBaby() {
  const one: Hatchling = { egg: "gold", kind: Config.visual.babies.from.gold[0] }, group = new THREE.Group().add(createBaby(one).root);
  for (const part of [createHatchling(one)?.root, createShellCap(one)]) if (part) group.add(part);
  return group;
}

/** เจอพันธุ์นี้ครั้งล่าสุดเมื่อไร (ลำดับการจับ) เก็บข้ามรอบ ผู้เล่นจึงได้เห็นครบทุกพันธุ์ก่อนซ้ำ */
const lastDrawn = new Map<BabyKind, number>();
let drawn = 0;

/** เลือกพันธุ์ให้ไข่แต่ละใบ: ไข่สีเดียวกันไม่ซ้ำพันธุ์จนกว่าจะครบทุกพันธุ์ของสีนั้น */
export function drawBabies(eggs: EggType[]): Hatchling[] {
  const { from, lead } = Config.visual.babies;
  const decks: Partial<Record<EggType, BabyKind[]>> = {};
  const deal = (egg: EggType) => {
    const ready = from[egg].filter((k) => pictures.babies[k] && pictures.babies[`${k}_${egg}`]);
    const age = (k: BabyKind) => (lastDrawn.get(k) ?? 0) + Math.random() * 0.5;
    return (ready.length ? ready : from[egg].slice(0, 1)).map((k) => ({ k, age: age(k) })).sort((a, b) => a.age - b.age).map(({ k }) => k);
  };
  return eggs.map((egg) => {
    let deck = decks[egg];
    if (!deck) {
      deck = decks[egg] = deal(egg);
      const first = lead[egg], at = first ? deck.indexOf(first) : -1;
      if (at > 0) deck.unshift(...deck.splice(at, 1));
    }
    if (!deck.length) deck.push(...deal(egg));
    const kind = deck.shift()!;
    lastDrawn.set(kind, ++drawn);
    return { egg, kind };
  });
}

const fronts = new Map<BabyKind, THREE.BufferGeometry>();
/**
 * ลูกไดโนนั่งในเปลือกครึ่งใบ ขนาดเทียบกับไข่สูง 1 หน่วย (คืน null ถ้าไม่มีภาพ)
 * วาดสองชั้น: ทั้งภาพ (baby) → เปลือกใต้ขอบหยัก (อยู่กับที่) จึงยืด/หด baby ให้ดูโผล่ขึ้นมาจากในเปลือกได้
 */
export function createHatchling({ egg, kind }: Hatchling): { root: THREE.Group; baby: THREE.Group } | null {
  const { rim, pictureHeight } = Config.visual.babies;
  const map = pictures.babies[`${kind}_${egg}`];
  if (!map) return null;
  const h = EGG_WIDTH * pictureHeight, w = h * aspect(map); // เปลือกในภาพกว้างเท่าไข่
  const root = new THREE.Group(), baby = new THREE.Group();
  const whole = board(map, h);
  // จุดยืดอยู่ที่ขอบหยัก ขอบของทั้งสองชั้นจึงไม่เลื่อนออกจากกัน
  baby.position.y = (rim[kind].reduce((s, p) => s + p[1], 0) / rim[kind].length) * EGG_WIDTH;
  whole.position.y = -baby.position.y;
  baby.add(whole);
  let geo = fronts.get(kind);
  if (!geo) {
    // พิกัดภาพ 0..1 (= UV) · เฉพาะช่วงที่เป็นเปลือก หางที่ห้อยออกนอกเปลือกอยู่ชั้นล่าง
    const at = (x: number, y: number) => new THREE.Vector2(0.5 + ((x - 0.5) * EGG_WIDTH) / w, (y * EGG_WIDTH) / h);
    const edge = rim[kind], left = edge[0][1], right = edge[edge.length - 1][1];
    geo = new THREE.ShapeGeometry(new THREE.Shape([at(-0.01, 0), at(1.01, 0), at(1.01, right), ...edge.map(([x, y]) => at(x, y)).reverse(), at(-0.01, left)])).translate(-0.5, 0, 0);
    fronts.set(kind, geo);
  }
  const front = new THREE.Mesh(geo, whole.material);
  front.scale.set(w, h, 1);
  front.renderOrder = LAYER.over + 1;
  root.add(baby, front);
  return { root, baby };
}

type ShellCap = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
const caps = new Map<string, ShellCap>();
/** ฝาเปลือกครึ่งบน ตัดจากภาพไข่ใบเดียวกันตามแนวรอยร้าว จุดหมุนอยู่กลางฝา (คืน null ถ้าไม่มีภาพไข่) ใช้ซ้ำใบเดิมทุกครั้ง */
export function createShellCap({ egg, kind }: Hatchling): ShellCap | null {
  if (!pictures.eggs) return null;
  const key = `${kind}_${egg}`, made = caps.get(key);
  if (made) return made;
  const line = crackLine(kind);
  const pts: THREE.Vector2[] = [];
  const N = 24;
  // เส้นรอบไข่เหนือรอยร้าว: ซ้าย → ยอด → ขวา (จุดถี่ใกล้ยอด)
  for (let i = 0; i <= N * 2; i++) {
    const side = i < N ? -1 : 1, from = side < 0 ? line[0].y : line[line.length - 1].y;
    const y = 1 - (1 - from) * ((i - N) / N) ** 2;
    pts.push(new THREE.Vector2(side * eggHalf(y), y));
  }
  pts.push(...line.slice(1, -1).reverse());
  const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x + 0.5, p.y))); // พิกัดภาพ 0..1 = UV ตรงกับภาพไข่
  const mid = 0.65;
  const m = new THREE.Mesh(new THREE.ShapeGeometry(shape).translate(-0.5, -mid, 0), pictureMaterial(pictures.eggs[egg]));
  m.material.side = THREE.DoubleSide;
  m.renderOrder = LAYER.over + 2;
  m.userData.y = mid;
  caps.set(key, m);
  return m;
}
