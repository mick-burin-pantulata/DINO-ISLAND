/**
 * HeroModel — ไดโนพระเอก (นักสำรวจใส่แว่นนักบิน) จากไฟล์ GLB ใช้ในภารกิจ 1, 2 และหน้าสรุปผล
 * สร้างผ่าน createHero() ถ้าโหลดไฟล์ไม่ได้จะได้ Dino แบบ primitive แทน
 *
 * การเคลื่อนไหวซ้อนกัน 4 ชั้น
 *   1. ท่าหลักจากคีย์เฟรม (heroMoves.ts): กระโดด ชูกำปั้น โบกมือ สะดุ้ง
 *   2. ชีวิตตอนยืน: หายใจ ถ่ายน้ำหนักซ้ายขวา หันมอง ตัวสั่นตอนกลัว
 *   3. ทุกข้อวิ่งตามเป้าด้วยสปริงคนละความหนืด + แรงเหวี่ยงจากลำตัว (หาง ขนหัว ข้อมือ จึงตามหลังและแกว่งเอง)
 *   4. เท้าติดพื้น: เข่างอเองตามสะโพก (IK สองท่อน)
 *
 * กระดูกในไฟล์: Hips > Chest > Head > Jaw, Crest · Hips > Tail1 > Tail2 > Tail3
 *               Chest > Arm > Fore > Hand · Hips > Leg > Shin > Foot (ลงท้าย L / R) · เปลือกตา LidL / LidR
 */
import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { Config } from "../config";
import { clamp, damp, rand } from "../core/utils";
import { Dino, DINO_STYLES, type Expression } from "./CharacterManager";
import { buildTracks, CHANNELS, MOVES, STANCE, type Channel, type Move, type MoveName, type Track } from "./heroMoves";
import { blobShadow, shadowAll } from "./materials";
import { loadGlb } from "./models";

/** สิ่งที่ภารกิจใช้กับพระเอก ไม่ว่าจะเป็นโมเดล GLB หรือแบบ primitive (กระโดด/โบกมือเองตามอารมณ์) */
export interface Hero {
  root: THREE.Group;
  /** หันไปมองตำแหน่ง x นี้ในฉาก (null = มองผู้เล่น) */
  lookX?: number | null;
  setExpression(e: Expression): void;
  /** กลับไปยืนนิ่ง (เรียกตอนเข้าด่าน) */
  reset(): void;
  update(dt: number): void;
}

type Mood = keyof typeof STANCE;
type Side = "L" | "R";
const SIDES: Side[] = ["L", "R"];
/** ข้อเท้าถึงปลายเล็บ (สัดส่วนของความสูงตัว) */
const FOOT_LENGTH = 0.19;
const KEYS = Object.keys(CHANNELS) as Channel[];
const TRACKS = Object.fromEntries(
  (Object.keys(MOVES) as MoveName[]).map((n) => [n, buildTracks(MOVES[n], STANCE[n === "startle" ? "surprised" : "happy"])]),
) as Record<MoveName, Map<Channel, Track>>;

let model: THREE.Object3D | null = null;

export async function preloadHero() {
  model = await loadGlb(Config.visual.hero.url);
  model?.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m) return;
    // สีสดเท่าภาพไข่/ตะกร้า (tone mapping ทำให้ขนสีเหลืองหม่น)
    m.toneMapped = false;
    m.color.setScalar(Config.visual.hero.brightness);
    // เปลือกตาแนบผิวลูกตาพอดี ดันมาข้างหน้านิดเดียวตอนวาด ไม่ให้ลูกตาทะลุ
    if (o.name.startsWith("Lid")) Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, depthWrite: false });
  });
}

export const createHero = (): Hero => (model ? new HeroModel(clone(model)) : new DinoHero(DINO_STYLES.hero));

/** พระเอกแบบ primitive: กระโดดเองตอนดีใจ */
class DinoHero extends Dino implements Hero {
  private beat = 0;
  reset() {
    this.hop = this.beat = 0;
  }
  update(dt: number) {
    this.beat += dt;
    this.hop = damp(this.hop, this.expression === "happy" ? Math.abs(Math.sin(this.beat * 6)) * 0.2 : 0, 25, dt);
    super.update(dt);
  }
}

/** สปริงหนึ่งช่อง คำนวณแบบสูตรปิด จึงไม่ระเบิดแม้เฟรมเรตต่ำ */
class Spring {
  v = 0;
  constructor(public x = 0) {}
  to(goal: number, hz: number, damping: number, dt: number) {
    const w = 2 * Math.PI * hz, z = Math.min(damping, 0.999), wd = w * Math.sqrt(1 - z * z);
    const e = Math.exp(-z * w * dt), c = Math.cos(wd * dt), s = Math.sin(wd * dt);
    const x0 = this.x - goal, b = (this.v + z * w * x0) / wd;
    this.x = goal + e * (x0 * c + b * s);
    this.v = e * ((b * wd - z * w * x0) * c - (x0 * wd + z * w * b) * s);
    return this.x;
  }
  set(x: number) {
    this.x = x;
    this.v = 0;
  }
}

interface Leg {
  leg: THREE.Object3D;
  shin: THREE.Object3D;
  foot: THREE.Object3D;
  /** ตำแหน่งข้อเท้าตอนยืน (พิกัดโมเดล) */
  ankle: THREE.Vector3;
  thighDir: THREE.Vector3;
  shinDir: THREE.Vector3;
  thighLen: number;
  shinLen: number;
  /** ทิศที่เข่าชี้ */
  pole: THREE.Vector3;
}

const V = () => new THREE.Vector3();
const tmp = { hip: V(), dir: V(), bend: V(), thigh: V(), knee: V(), shin: V(), ankle: V() };
const q = { hips: new THREE.Quaternion(), inv: new THREE.Quaternion(), thigh: new THREE.Quaternion(), shin: new THREE.Quaternion(), foot: new THREE.Quaternion() };
const euler = new THREE.Euler();

export class HeroModel implements Hero {
  readonly root = new THREE.Group();
  readonly inner = new THREE.Group();
  lookX: number | null = null;
  private bones: Record<string, THREE.Object3D> = {};
  private hipsRest = V();
  private legs = {} as Record<Side, Leg>;
  private lids: THREE.Object3D[] = [];
  private shadow = blobShadow(Config.visual.hero.height * 0.38);

  private expression: Expression = "normal";
  private mood: Mood = "normal";
  private move: MoveName | null = null;
  private moveT = 0;
  /** ลำดับท่าดีใจที่เล่นอยู่ */
  private step = 0;
  private air: { t: number; sec: number; h: number } | null = null;
  private scaredAgo = Infinity;

  private pose = Object.fromEntries(KEYS.map((k) => [k, new Spring()])) as Record<Channel, Spring>;
  private base = Object.fromEntries(KEYS.map((k) => [k, STANCE.normal[k] ?? 0])) as Record<Channel, number>;
  private tailSide = [new Spring(), new Spring(), new Spring()];
  private tailUp = [new Spring(), new Spring(), new Spring()];
  private crest = new Spring();
  private shift = new Spring();
  private look = new Spring();

  private t = rand(0, 10);
  private tailPhase = 0;
  private tailSpeed = 0;
  private shiftTo = 1;
  private shiftIn = 0;
  private glance = 0;
  private glanceIn = 3;
  private lastLook = 0;
  private lastJump = 0;
  private lastVy = 0;
  private lastVx = 0;
  private blinkIn = rand(1, 3);
  private blinkT = 0;

  constructor(scene: THREE.Object3D) {
    const c = Config.visual.hero;
    scene.traverse((o) => {
      if (/^Lid[LR]$/.test(o.name)) this.lids.push(o);
      else this.bones[o.name] = o;
      // ท่าจากกระดูกทำให้ขอบเขตเปลี่ยน ไม่ให้ถูกตัดทิ้งตอนอยู่ริมจอ
      o.frustumCulled = false;
    });
    const B = this.bones;
    this.hipsRest.copy(B.Hips.position);
    for (const s of SIDES) {
      const leg = B[`Leg${s}`], shin = B[`Shin${s}`], foot = B[`Foot${s}`];
      const hip = B.Hips.position.clone().add(leg.position), ankle = hip.clone().add(shin.position).add(foot.position);
      const down = ankle.clone().sub(hip).normalize();
      this.legs[s] = {
        leg, shin, foot, ankle,
        thighDir: shin.position.clone().normalize(), thighLen: shin.position.length(),
        shinDir: foot.position.clone().normalize(), shinLen: foot.position.length(),
        pole: shin.position.clone().addScaledVector(down, -shin.position.dot(down)).normalize(),
      };
    }
    shadowAll(scene, true, false);
    for (const lid of this.lids) lid.castShadow = false;
    // โมเดลในไฟล์สูง 1 หน่วย และเท้าไม่ได้อยู่กลางพอดี
    scene.scale.setScalar(c.height);
    scene.position.set(-c.feet[0], 0, -c.feet[1]).multiplyScalar(c.height);
    this.inner.add(scene);
    this.root.add(this.inner, this.shadow);
    this.reset();
  }

  get worldHeight() {
    return Config.visual.hero.height * this.root.scale.y;
  }

  setExpression(e: Expression) {
    this.expression = e;
  }

  reset() {
    this.expression = "normal";
    this.mood = "normal";
    this.move = null;
    this.air = null;
    this.scaredAgo = Infinity;
    this.lastJump = this.lastVy = this.lastVx = 0;
    for (const k of KEYS) this.pose[k].set((this.base[k] = STANCE.normal[k] ?? 0));
    for (const s of [...this.tailSide, ...this.tailUp, this.crest, this.shift, this.look]) s.set(0);
    this.update(0);
  }

  update(dt: number) {
    const c = Config.visual.hero;
    this.t += dt;
    this.updateMood(dt);
    const jump = this.updateMove(dt);
    this.updatePose(dt);
    this.updateSway(dt, jump);
    this.apply(jump);
    this.updateEyes(dt);

    // ยืดตัวตามความเร็วตอนลอย (เล็กน้อย)
    const k = clamp(Math.abs(this.air ? this.lastVy : 0) * c.stretch, 0, 0.08);
    this.inner.scale.set(1 - k * 0.5, 1 + k, 1 - k * 0.5);
    this.inner.position.y = jump * c.height;
    this.shadow.scale.setScalar(1 - Math.min(0.5, jump * 1.6));
  }

  // ---------- ชั้นที่ 1: เลือกท่า ----------

  private play(name: MoveName | null) {
    this.move = name;
    this.moveT = 0;
  }

  private updateMood(dt: number) {
    const c = Config.visual.hero, e = this.expression;
    const mood: Mood = e === "happy" || e === "surprised" ? e : "normal";
    this.scaredAgo = this.mood === "surprised" ? 0 : this.scaredAgo + dt;
    if (mood === this.mood) return;
    this.mood = mood;
    if (mood === "surprised") this.play(this.scaredAgo > c.startleGapSec ? "startle" : null);
    else if (mood === "happy") {
      this.step = 0;
      this.play(c.cheerMoves[0]);
    } else if (this.move && !(MOVES[this.move] as Move).air) this.play(null); // ท่ากระโดดเล่นให้จบก่อน ค่อยกลับไปยืน
  }

  /** เดินเวลาของท่า คืนความสูงจากพื้น (สัดส่วนของความสูงตัว) ตามแรงโน้มถ่วง */
  private updateMove(dt: number) {
    const c = Config.visual.hero;
    if (this.air && (this.air.t += dt) >= this.air.sec) this.air = null;
    if (this.move) {
      const m: Move = MOVES[this.move], before = this.moveT;
      this.moveT += dt;
      if (m.air && before < m.air[0] && this.moveT >= m.air[0] && !this.air) this.air = { t: this.moveT - m.air[0], sec: m.air[1] - m.air[0], h: m.air[2] * c.jumpHeight };
      if (this.moveT >= m.sec) this.play(this.mood === "happy" ? c.cheerMoves[++this.step % c.cheerMoves.length] : null);
    }
    if (!this.air) return 0;
    const u = clamp(this.air.t / this.air.sec, 0, 1);
    return this.air.h * 4 * u * (1 - u);
  }

  // ---------- ชั้นที่ 2 + 3: เป้าหมายของแต่ละข้อ แล้วให้สปริงวิ่งตาม ----------

  private updatePose(dt: number) {
    const c = Config.visual.hero, t = this.t, stance = STANCE[this.mood], tracks = this.move && TRACKS[this.move];
    const goal = {} as Record<Channel, number>;
    for (const k of KEYS) {
      this.base[k] = damp(this.base[k], stance[k] ?? 0, this.mood === "normal" ? c.relaxEase : c.moodEase, dt);
      goal[k] = tracks?.get(k)?.at(this.moveT) ?? this.base[k];
    }

    // ถ่ายน้ำหนัก: ค้างข้างหนึ่งสักพักแล้วค่อยย้าย สะโพกข้างที่รับน้ำหนักสูงกว่า อกเอียงสวนกลับ
    if ((this.shiftIn -= dt) <= 0) {
      this.shiftTo = -Math.sign(this.shiftTo) * rand(0.6, 1);
      this.shiftIn = rand(c.shiftEvery[0], c.shiftEvery[1]);
    }
    const calm = this.move ? 0.15 : this.mood === "surprised" ? 0.6 : 1;
    const w = this.shift.to(this.shiftTo * calm, 0.55, 0.95, dt) * c.idleAmount;
    goal.hipX += w * 0.026;
    goal.hipY -= Math.abs(w) * 0.004;
    goal.roll += w * 0.055;
    goal.twist += w * 0.05;
    goal.side -= w * 0.05;
    goal.turn -= w * 0.04;
    goal.tilt += w * 0.035;

    // หายใจ: สูดเข้าเร็วกว่าผ่อนออก ไหล่ยกตามหลังอก
    const rate = (Math.PI * 2 * (this.mood === "surprised" ? 2.2 : 1)) / c.breathSec, ph = t * rate;
    const breath = Math.sin(ph + 0.45 * Math.sin(ph)), late = Math.sin(ph - 0.5 + 0.45 * Math.sin(ph - 0.5));
    this.bones.Chest.scale.setScalar(1 + breath * 0.014);
    goal.hipY += breath * 0.0015;
    goal.nod -= late * 0.022;
    goal.liftL += late * 0.05;
    goal.liftR += late * 0.05;

    // ตัวสั่นตอนกลัว
    if (this.mood === "surprised") {
      const a = Math.sin(t * 43) * c.tremble, b = Math.sin(t * 57 + 1) * c.tremble;
      goal.liftL += a;
      goal.liftR += b;
      goal.turn += a * 0.35;
      goal.yaw += b * 0.4;
      goal.hipY += a * 0.04;
    }

    // หันมอง: หัวไปก่อน อกตาม สะโพกตามทีหลัง · ไม่มีเป้าหมาย = เหลือบมองรอบ ๆ เป็นครั้งคราว
    if ((this.glanceIn -= dt) <= 0) {
      const back = this.glance !== 0;
      this.glance = back ? 0 : (Math.random() < 0.5 ? -1 : 1) * rand(0.2, 0.4);
      this.glanceIn = back ? rand(c.glanceEvery[0], c.glanceEvery[1]) : rand(0.8, 1.5);
    }
    const look = clamp(
      this.lookX === null ? (this.mood === "normal" ? this.glance : 0) : Math.atan2(this.lookX - this.root.position.x, c.lookDepth) - this.root.rotation.y,
      -c.lookMax, c.lookMax,
    );
    if (Math.abs(look - this.lastLook) > 0.3) {
      this.lastLook = look;
      if (this.blinkT <= -0.5 && this.mood !== "surprised") this.blinkIn = 0; // กะพริบตาตอนหันไปมองที่ใหม่
    }
    this.look.to(look, c.lookSpeed, 0.95, dt);
    goal.yaw += this.look.x * 0.66;
    goal.turn += this.look.x * 0.26;
    goal.twist += this.look.x * 0.12;
    goal.nod += Math.min(0.09, Math.abs(this.look.v) * 0.05); // หัวก้มเป็นแนวโค้งระหว่างหัน
    goal.tilt -= clamp(this.look.v * 0.04, -0.1, 0.1);

    for (const k of KEYS) this.pose[k].to(goal[k], CHANNELS[k][0], CHANNELS[k][1], dt);
  }

  /** หาง ขนหัว ข้อมือ คาง: แกว่งจากแรงเหวี่ยงของลำตัว */
  private updateSway(dt: number, jump: number) {
    const c = Config.visual.hero, p = this.pose;
    if (dt > 0) {
      const vy = (jump - this.lastJump) / dt + p.hipY.v, vx = p.hipX.v + p.twist.v * 0.12;
      const dy = clamp(vy - this.lastVy, -2.5, 2.5) * c.inertia, dx = clamp(vx - this.lastVx, -1, 1) * c.inertia;
      this.lastJump = jump;
      this.lastVy = vy;
      this.lastVx = vx;
      this.tailUp.forEach((s, i) => (s.v -= dy * (1 + i * 0.7)));
      this.tailSide.forEach((s, i) => (s.v += dx * (2 + i)));
      this.crest.v -= dy * 3.4;
      p.wristL.v -= dy * 1.6;
      p.wristR.v -= dy * 1.6;
      p.jaw.v += dy * 0.7;
      p.nod.v += dy * 0.35;
    }
    // หาง: โคนแกว่งก่อน ปลายตามเป็นคลื่น
    const tail = c.tail[this.mood];
    this.tailSpeed = damp(this.tailSpeed, tail.speed, 4, dt);
    this.tailPhase += this.tailSpeed * dt;
    let side = Math.sin(this.tailPhase) * tail.swing - p.twist.x * 0.5, up = tail.up + Math.sin(this.tailPhase * 0.5 + 1) * 0.04;
    this.tailSide.forEach((s, i) => (side = s.to(side, 2.6 - i * 0.3, 0.55, dt)));
    this.tailUp.forEach((s, i) => (up = s.to(up, 2.8 - i * 0.3, 0.38, dt)));
    this.crest.to(p.nod.x * -0.3, 3.1, 0.24, dt);
  }

  // ---------- ชั้นที่ 4: ใส่ค่าลงกระดูก ----------

  private apply(jump: number) {
    const B = this.bones, p = this.pose, k = 1 / B.Chest.scale.x;
    B.Hips.position.set(p.hipX.x, p.hipY.x, p.hipZ.x).add(this.hipsRest);
    B.Hips.quaternion.setFromEuler(euler.set(p.lean.x, p.twist.x, p.roll.x, "YXZ"));
    B.Chest.quaternion.setFromEuler(euler.set(p.bend.x, p.turn.x, p.side.x, "YXZ"));
    B.Head.quaternion.setFromEuler(euler.set(p.nod.x, Config.visual.hero.headFix + p.yaw.x, p.tilt.x, "YXZ"));
    B.Head.scale.setScalar(k);
    B.Jaw.rotation.x = p.jaw.x;
    B.Crest.rotation.x = this.crest.x;
    [B.Tail1, B.Tail2, B.Tail3].forEach((b, i) => b.rotation.set(this.tailUp[i].x * (0.7 + i * 0.25), this.tailSide[i].x * (0.55 + i * 0.3), 0, "YXZ"));
    for (const s of SIDES) {
      const m = s === "L" ? 1 : -1; // แขนขวาเป็นภาพสะท้อนของแขนซ้าย
      B[`Arm${s}`].scale.setScalar(k);
      B[`Arm${s}`].rotation.set(p[`swing${s}`].x, -m * p[`fwd${s}`].x, m * p[`lift${s}`].x);
      B[`Fore${s}`].rotation.set(0, -m * p[`reach${s}`].x, m * p[`elbow${s}`].x);
      B[`Hand${s}`].rotation.set(0, 0, m * p[`wrist${s}`].x);
      this.bendLeg(s, jump);
    }
  }

  /** เท้าอยู่กับที่ สะโพกไปไหนเข่างอตามเอง */
  private bendLeg(s: Side, jump: number) {
    const L = this.legs[s], hips = this.bones.Hips, p = this.pose, { hip, dir, bend, thigh, knee, shin, ankle } = tmp;
    // ยกเท้าและจิกปลายเท้าเฉพาะตอนลอย · จิกได้เท่าที่พ้นพื้นแล้ว ปลายเท้าจึงไม่จมพื้น
    const step = jump > 0 ? Math.max(-jump, p[`step${s}`].x) : 0;
    const toe = Math.min(p[`toe${s}`].x, Math.asin(clamp((jump + step) / FOOT_LENGTH, 0, 1)));
    ankle.copy(L.ankle).add(dir.set(0, step, -step * 0.7));
    q.hips.copy(hips.quaternion);
    hip.copy(L.leg.position).applyQuaternion(q.hips).add(hips.position);
    dir.subVectors(ankle, hip);
    const dist = clamp(dir.length(), Math.abs(L.thighLen - L.shinLen) + 1e-3, (L.thighLen + L.shinLen) * 0.998);
    dir.normalize();
    // เข่ากางออกเล็กน้อยตอนย่อลึก
    bend.copy(L.pole);
    bend.x += (s === "L" ? 1 : -1) * Math.max(0, -p.hipY.x) * 5;
    bend.addScaledVector(dir, -bend.dot(dir)).normalize();
    const cos = clamp((L.thighLen ** 2 + dist ** 2 - L.shinLen ** 2) / (2 * L.thighLen * dist), -1, 1);
    thigh.copy(dir).multiplyScalar(cos).addScaledVector(bend, Math.sqrt(1 - cos * cos));
    knee.copy(hip).addScaledVector(thigh, L.thighLen);
    shin.copy(hip).addScaledVector(dir, dist).sub(knee).normalize();
    q.thigh.setFromUnitVectors(L.thighDir, thigh);
    q.shin.setFromUnitVectors(L.shinDir, shin);
    q.foot.setFromEuler(euler.set(toe, 0, 0, "XYZ"));
    L.leg.quaternion.copy(q.inv.copy(q.hips).invert()).multiply(q.thigh);
    L.shin.quaternion.copy(q.inv.copy(q.thigh).invert()).multiply(q.shin);
    L.foot.quaternion.copy(q.inv.copy(q.shin).invert()).multiply(q.foot);
  }

  /** กะพริบตา · หลับตายิ้มตอนลอยตัวดีใจ · ตอนตกใจไม่กะพริบ */
  private updateEyes(dt: number) {
    const c = Config.visual.hero;
    this.blinkIn -= dt;
    this.blinkT -= dt;
    if (this.blinkIn <= 0) {
      if (this.mood !== "surprised") this.blinkT = c.blinkSec;
      this.blinkIn = rand(c.blinkEvery[0], c.blinkEvery[1]);
    }
    const smile = this.mood === "happy" && this.move ? (MOVES[this.move] as Move).smile : undefined;
    const shut = this.blinkT > 0 || (!!smile && this.moveT > smile[0] && this.moveT < smile[1]);
    for (const lid of this.lids) lid.visible = shut;
  }
}
