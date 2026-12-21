/**
 * babyAura — ออร่ารอบลูกไดโนที่ฟักแล้ว ให้เห็นความต่างตั้งแต่แรกเห็น
 * - แสงด้านหลัง = สีไข่ (ขาว: วงแสงนุ่มขยายออก, เขียว: วงจุดแบบลายไข่, ทอง: รัศมีหมุน)
 * - ของชิ้นเล็กที่ลอยขึ้นรอบตัว = พันธุ์ (Config.visual.babies.aura.motif)
 * ทุกชิ้นวาดหลังแผ่นภาพลูกไดโน จึงไม่บังหน้า และใช้สูตรเดียวกันในด่าน 3 กับหน้าสรุปผล
 */
import * as THREE from "three";
import { Config, type AuraMotif, type BabyKind, type EggType } from "../config";
import { clamp, easeOutBack, easeOutCubic, rand } from "../core/utils";
import { canvasTexture } from "./materials";
import { LAYER } from "./pictures";

const cache = new Map<string, THREE.Texture>();
const cached = (key: string, size: number, draw: (g: CanvasRenderingContext2D) => void) => {
  let t = cache.get(key);
  if (!t) {
    t = canvasTexture(size, size, (g) => { g.translate(size / 2, size / 2); g.lineJoin = g.lineCap = "round"; draw(g); });
    cache.set(key, t);
  }
  return t;
};

/** แสงฟุ้งกลม ๆ ด้านหลังตัว */
const glowTex = (egg: EggType) => cached(`glow:${egg}`, 256, (g) => {
  const [core, mid] = Config.visual.babies.aura.colors[egg];
  const grd = g.createRadialGradient(0, 0, 0, 0, 0, 126);
  grd.addColorStop(0, `${core}ff`);
  grd.addColorStop(0.45, `${core}e0`);
  grd.addColorStop(0.72, `${mid}90`);
  grd.addColorStop(1, `${mid}00`);
  g.fillStyle = grd;
  g.fillRect(-128, -128, 256, 256);
});

/** ลวดลายของไข่แต่ละสี (รัศมี 1 = 250 พิกเซล) */
const emblemTex = (egg: EggType) => cached(`emblem:${egg}`, 512, (g) => {
  const [core, mid, deep] = Config.visual.babies.aura.colors[egg];
  if (egg === "gold") {
    // รัศมีแสงสั้นสลับยาว ปลายจาง
    for (let i = 0; i < 16; i++) {
      const long = i % 2 === 0, R = long ? 250 : 200, w = long ? 0.115 : 0.075;
      const grd = g.createRadialGradient(0, 0, 60, 0, 0, R);
      grd.addColorStop(0, `${core}ff`);
      grd.addColorStop(0.6, `${mid}f0`);
      grd.addColorStop(1, `${deep}00`);
      g.fillStyle = grd;
      const a = (i / 16) * Math.PI * 2;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a - w) * R, Math.sin(a - w) * R);
      g.lineTo(Math.cos(a + w) * R, Math.sin(a + w) * R);
      g.fill();
    }
  } else if (egg === "spotted") {
    // จุดเล็กใหญ่เรียงเป็นวง เหมือนลายบนเปลือกไข่
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, r = [30, 15, 22, 12][i % 4], d = i % 2 ? 222 : 200;
      g.beginPath();
      g.ellipse(Math.cos(a) * d, Math.sin(a) * d, r, r * 0.86, a, 0, Math.PI * 2);
      g.lineWidth = 10;
      g.strokeStyle = core;
      g.stroke();
      g.fillStyle = i % 4 === 0 ? deep : mid;
      g.fill();
    }
  } else {
    // วงแสงบางสองชั้น
    for (const [r, w, c] of [[222, 20, mid], [222, 9, core]] as const) {
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.lineWidth = w;
      g.strokeStyle = c;
      g.stroke();
    }
  }
});

/** รูปทรงของชิ้นที่ลอยรอบตัว (พื้นที่วาด ±50) */
const SHAPES: Record<AuraMotif, { path: string; stroke?: number; extra?: (g: CanvasRenderingContext2D, line: string) => void }> = {
  note: { path: "M-14 28 L-14 -32 M28 18 L28 -40 M-14 -32 L28 -40 L28 -32 L-14 -24 Z M-13 28 a12 9 -20 1 1 -1 -4 Z M29 18 a12 9 -20 1 1 -1 -4 Z", stroke: 8 },
  flower: {
    path: [0, 1, 2, 3, 4].map((i) => { const a = (i / 5) * Math.PI * 2 - Math.PI / 2, x = Math.cos(a) * 24, y = Math.sin(a) * 24; return `M${x + 17} ${y} a17 17 0 1 1 -34 0 a17 17 0 1 1 34 0 Z`; }).join(" "), stroke: 4,
    extra: (g) => { g.beginPath(); g.arc(0, 0, 13, 0, Math.PI * 2); g.fillStyle = "#ffe36b"; g.fill(); },
  },
  gem: {
    path: "M-24 -30 L24 -30 L42 -8 L0 40 L-42 -8 Z",
    extra: (g, line) => { g.beginPath(); g.moveTo(-40, -8); g.lineTo(40, -8); g.moveTo(-14, -28); g.lineTo(-16, -8); g.lineTo(0, 36); g.lineTo(16, -8); g.lineTo(14, -28); g.globalAlpha = 0.35; g.lineWidth = 5; g.strokeStyle = line; g.stroke(); g.globalAlpha = 1; },
  },
  bolt: { path: "M10 -44 L-28 6 L-4 6 L-12 44 L30 -10 L5 -10 Z" },
  drop: { path: "M0 -44 C12 -20 32 -4 32 14 A32 30 0 0 1 -32 14 C-32 -4 -12 -20 0 -44 Z" },
  heart: { path: "M0 38 C-58 0 -40 -44 -14 -36 C-5 -33 0 -24 0 -20 C0 -24 5 -33 14 -36 C40 -44 58 0 0 38 Z" },
  flame: {
    path: "M2 -46 C12 -24 36 -10 32 16 C30 34 16 42 0 42 C-18 42 -32 32 -32 12 C-32 0 -24 -8 -20 -18 C-14 -12 -12 -8 -10 -4 C-6 -18 -8 -32 2 -46 Z",
    extra: (g) => { g.beginPath(); g.ellipse(0, 24, 13, 15, 0, 0, Math.PI * 2); g.fillStyle = "#fff0a0"; g.fill(); },
  },
  snow: { path: [0, 1, 2].map((i) => { const a = (i / 3) * Math.PI, p = (r: number, da: number) => `${Math.cos(a + da) * r} ${Math.sin(a + da) * r}`; return [`M${p(42, 0)} L${p(42, Math.PI)}`, ...[0, Math.PI].map((o) => `M${p(42, o + 0.42)} L${p(24, o)} L${p(42, o - 0.42)}`)].join(" "); }).join(" "), stroke: 11 },
  leaf: {
    path: "M-34 34 C-44 -10 -10 -44 38 -40 C44 6 12 42 -34 34 Z",
    extra: (g, line) => { g.beginPath(); g.moveTo(-28, 28); g.quadraticCurveTo(0, 0, 24, -26); g.globalAlpha = 0.45; g.lineWidth = 5; g.strokeStyle = line; g.stroke(); g.globalAlpha = 1; },
  },
};

/** ชิ้นเงาแบบของเล่น ขอบเข้ม เข้าชุดกับดาวในเกม */
const motifTex = (kind: BabyKind) => cached(`motif:${kind}`, 128, (g) => {
  const [shape, [light, base, dark, line]] = Config.visual.babies.aura.motif[kind];
  const { path, stroke = 8, extra } = SHAPES[shape], p = new Path2D(path);
  g.lineWidth = stroke + 15;
  g.strokeStyle = g.fillStyle = line;
  g.stroke(p);
  const body = g.createLinearGradient(0, -48, 0, 46);
  body.addColorStop(0, light);
  body.addColorStop(0.45, base);
  body.addColorStop(1, dark);
  g.lineWidth = stroke;
  g.strokeStyle = g.fillStyle = body;
  g.fill(p);
  g.stroke(p);
  extra?.(g, line);
});

/** ภาพทุกแบบ ไว้ส่งขึ้นการ์ดจอตั้งแต่โหลดเกม ไม่สะดุดตอนไข่ใบแรกแตก */
export const auraTextures = () => {
  const { colors, motif } = Config.visual.babies.aura;
  return [...(Object.keys(colors) as EggType[]).flatMap((e) => [glowTex(e), emblemTex(e)]), ...(Object.keys(motif) as BabyKind[]).map(motifTex)];
};

/** จางหายใกล้พื้น แสงและชิ้นที่ลอยจึงไม่โดนพื้นตัดเป็นเส้นตรง */
const fadeAtGround = (shader: THREE.WebGLProgramParametersWithUniforms) => {
  shader.vertexShader = shader.vertexShader.replace("void main() {", "varying float vAuraY;\nvoid main() {").replace("gl_Position = projectionMatrix * mvPosition;", "gl_Position = projectionMatrix * mvPosition;\nvAuraY = (inverse(viewMatrix) * mvPosition).y;");
  shader.fragmentShader = shader.fragmentShader.replace("void main() {", "varying float vAuraY;\nvoid main() {").replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.a *= smoothstep(0.03, 0.75, vAuraY);");
};

/** วาดก่อนรังและลูกไดโนทุกตัวเสมอ (layer มาก = อยู่บน) */
const sprite = (map: THREE.Texture, layer: number) => {
  const material = new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false, toneMapped: false });
  material.onBeforeCompile = fadeAtGround;
  material.customProgramCacheKey = () => "aura";
  const s = new THREE.Sprite(material);
  s.renderOrder = LAYER.back - 1 + layer * 0.1;
  return s;
};

interface Mote { s: THREE.Sprite; t: number; sec: number; x: number; sway: number }

export class BabyAura {
  readonly root = new THREE.Group();
  private glow: THREE.Sprite;
  private emblems: THREE.Sprite[];
  private motes: Mote[] = [];
  private pops: THREE.Sprite[] = [];
  private t = rand(0, 5);
  /** กว้างแค่ไหน (1 = เต็มที่) */
  reach = 1;
  /** เวลาตั้งแต่ออร่าเบ่งบาน */
  private age = 0;

  /** width/height = ขนาดตัวลูกไดโน (หน่วยโมเดล) */
  constructor(private egg: EggType, kind: BabyKind, private width: number, private height: number) {
    const a = Config.visual.babies.aura;
    this.glow = sprite(glowTex(egg), 1);
    // วงแสงของไข่ขาวมีสองวงขยายสลับกัน
    this.emblems = (egg === "normal" ? [0, 1] : [0]).map(() => sprite(emblemTex(egg), 2));
    for (let i = 0; i < a.motes.count[egg]; i++) {
      const m: Mote = { s: sprite(motifTex(kind), 4), t: 0, sec: 1, x: 0, sway: 0 };
      this.launch(m, i);
      m.t = (i / a.motes.count[egg]) * m.sec;
      this.motes.push(m);
    }
    for (let i = 0; i < a.pop.count; i++) this.pops.push(sprite(motifTex(kind), 3));
    this.root.add(this.glow, ...this.emblems, ...this.motes.map((m) => m.s), ...this.pops);
    this.update(0);
  }

  /** เบ่งบานใหม่: แสงเด้งขยายและชิ้นประจำพันธุ์กระจายออกรอบตัว */
  bloom() {
    this.age = 0;
    this.pops.forEach((p) => (p.visible = true));
    this.update(0);
  }

  private launch(m: Mote, i: number) {
    const { sec, spread } = Config.visual.babies.aura.motes;
    m.t = 0;
    m.sec = rand(sec[0], sec[1]);
    m.x = (i % 2 ? 1 : -1) * (this.width * 0.5 + rand(0, spread) * this.reach); // ข้างซ้ายสลับขวา พ้นตัว
    m.sway = rand(0, 6);
  }

  update(dt: number) {
    const a = Config.visual.babies.aura, { egg, width, height } = this;
    this.t += dt;
    this.age += dt;
    const open = easeOutBack(clamp(this.age / a.bloomSec, 0, 1)), D = a.size[egg] * open * this.reach, cy = height * 0.5;
    this.glow.position.y = cy;
    this.glow.scale.setScalar(Math.max(0.001, D * (1 + Math.sin(this.t * 2.4) * a.pulse)));
    this.glow.material.opacity = a.opacity;
    this.emblems.forEach((e, i) => {
      e.position.y = cy;
      if (egg === "normal") {
        const k = (this.t * a.spin * 0.9 + i / 2) % 1;
        e.scale.setScalar(Math.max(0.001, D * (0.5 + 0.55 * k)));
        e.material.opacity = Math.sin(Math.PI * k) * 0.95;
      } else {
        e.scale.setScalar(Math.max(0.001, D * (egg === "gold" ? 1.08 : 1) * (1 + Math.sin(this.t * 2.4 + 1) * a.pulse)));
        e.material.rotation = this.t * a.spin * (egg === "gold" ? 1 : -1.4);
      }
    });
    this.motes.forEach((m, i) => {
      if ((m.t += dt) >= m.sec) this.launch(m, i);
      const k = m.t / m.sec;
      m.s.position.set(m.x + Math.sin(this.t * 2 + m.sway) * 0.07, height * (0.05 + 1.1 * k), 0.1);
      m.s.scale.setScalar(Math.max(0.001, a.motes.size * Math.min(1, Math.sin(Math.PI * k) * 1.8) * clamp(open, 0, 1)));
      m.s.material.rotation = Math.sin(this.t * 1.7 + m.sway) * 0.3;
    });
    const k = this.age / a.pop.sec;
    this.pops.forEach((p, i) => {
      if (k >= 1) { p.visible = false; return; }
      const ang = ((i + 0.5) / this.pops.length) * Math.PI * 2, r = easeOutCubic(k) * a.pop.reach;
      p.position.set(Math.sin(ang) * (width * 0.3 + r), cy + Math.cos(ang) * (height * 0.3 + r), 0.1);
      p.scale.setScalar(Math.max(0.001, a.pop.size * easeOutBack(clamp(k / 0.25, 0, 1)) * clamp((1 - k) / 0.35, 0, 1)));
      p.material.rotation = Math.sin(ang) * -0.4 * k;
    });
  }
}
