/**
 * Particle Effects แบบ Object Pool
 *  - burst(): ดาว + ประกายวิบวับ + วงแหวน ตามสูตรใน Config.visual.fx
 *  - emit(): ควัน เศษเปลือกไข่ คอนเฟตติ
 */
import * as THREE from "three";
import { Config, type FxBits, type FxRecipe, type FxTone } from "../config";
import { clamp, easeOutBack, easeOutCubic, Pool, rand } from "../core/utils";
import { canvasTexture } from "./materials";

type Kind = "puff" | "shell" | "confetti" | "heart";
type FxKind = "ring" | "twinkle" | "star";
/** ลำดับการวาด: วงแหวนอยู่ใต้ประกาย ดาวอยู่บนสุด */
const FX_KINDS: FxKind[] = ["ring", "twinkle", "star"];

const textures: Partial<Record<Kind, THREE.Texture>> = {};
function tex(kind: Kind) {
  if (textures[kind]) return textures[kind]!;
  const t = canvasTexture(128, 128, (g) => {
    g.translate(64, 64);
    if (kind === "heart") {
      g.fillStyle = "#fff";
      g.strokeStyle = "rgba(120,80,20,0.6)";
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(0, 40);
      g.bezierCurveTo(-70, -10, -30, -60, 0, -25);
      g.bezierCurveTo(30, -60, 70, -10, 0, 40);
      g.closePath();
      g.fill();
      g.stroke();
    } else if (kind === "puff") {
      const grd = g.createRadialGradient(0, 0, 0, 0, 0, 62);
      grd.addColorStop(0, "rgba(255,255,255,0.95)");
      grd.addColorStop(0.6, "rgba(255,255,255,0.6)");
      grd.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grd;
      g.fillRect(-64, -64, 128, 128);
    } else if (kind === "shell") {
      g.fillStyle = "#fff";
      g.beginPath();
      g.moveTo(-40, -30); g.lineTo(30, -44); g.lineTo(44, 20); g.lineTo(-10, 40); g.lineTo(-44, 10);
      g.closePath();
      g.fill();
    } else {
      g.fillStyle = "#fff";
      g.fillRect(-34, -18, 68, 36);
    }
  });
  textures[kind] = t;
  return t;
}

const fxTextures = new Map<string, THREE.Texture>();
/** ภาพดาว / ประกาย / วงแหวน วาดเป็นสีจริงทีละเฉด (จุดกลาง 0,0 กว้าง 256) */
function fxTex(kind: FxKind, tone: FxTone) {
  const key = `${kind}:${tone}`;
  let t = fxTextures.get(key);
  if (t) return t;
  const [light, base, dark, line] = Config.visual.fx.tones[tone];
  t = canvasTexture(256, 256, (g) => {
    g.translate(128, 128);
    g.lineJoin = "round";
    if (kind === "star") {
      // ดาวอ้วนมุมมน เงาแบบของเล่น ให้เข้ากับไข่และลูกไดโน
      const path = (R: number, r: number) => {
        g.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 - Math.PI / 2, d = i % 2 ? r : R;
          g.lineTo(Math.cos(a) * d, Math.sin(a) * d);
        }
        g.closePath();
      };
      path(82, 47);
      g.strokeStyle = line;
      g.lineWidth = 60;
      g.stroke();
      const body = g.createLinearGradient(0, -100, 0, 95);
      body.addColorStop(0, light);
      body.addColorStop(0.42, base);
      body.addColorStop(1, dark);
      g.fillStyle = g.strokeStyle = body;
      g.lineWidth = 38;
      g.stroke();
      g.fill();
      // แสงสะท้อนบนแฉกบนซ้าย
      g.fillStyle = "rgba(255,255,255,0.85)";
      g.beginPath();
      g.ellipse(-30, -30, 25, 12, -Math.PI / 4, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.arc(-55, -3, 7, 0, Math.PI * 2);
      g.fill();
    } else if (kind === "twinkle") {
      // ประกายสี่แฉก: แกนขาว ขอบสี มีแสงฟุ้งรอบ ๆ ให้เห็นชัดทั้งบนหญ้าและบนท้องฟ้า
      const halo = g.createRadialGradient(0, 0, 0, 0, 0, 96);
      halo.addColorStop(0, base);
      halo.addColorStop(1, `${base}00`);
      g.globalAlpha = 0.6;
      g.fillStyle = halo;
      g.fillRect(-128, -128, 256, 256);
      g.globalAlpha = 1;
      const path = (R: number, waist: number) => {
        g.beginPath();
        g.moveTo(0, -R);
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2, b = a + Math.PI / 4, c = a + Math.PI / 2;
          g.quadraticCurveTo(Math.sin(b) * waist, -Math.cos(b) * waist, Math.sin(c) * R, -Math.cos(c) * R);
        }
        g.closePath();
      };
      path(108, 19);
      g.strokeStyle = dark;
      g.lineWidth = 14;
      g.stroke();
      const core = g.createRadialGradient(0, 0, 0, 0, 0, 108);
      core.addColorStop(0, "#fff");
      core.addColorStop(0.22, "#fff");
      core.addColorStop(0.5, light);
      core.addColorStop(1, base);
      g.fillStyle = core;
      g.fill();
    } else {
      // วงแหวน: เส้นบางสองสี ข้างในโปร่ง (ถ้ามีสีข้างในจะดูเหมือนฟองสบู่)
      const grd = g.createRadialGradient(0, 0, 100, 0, 0, 127);
      grd.addColorStop(0, `${base}00`);
      grd.addColorStop(0.35, `${base}ff`);
      grd.addColorStop(0.55, "#ffffff");
      grd.addColorStop(0.75, `${base}ff`);
      grd.addColorStop(1, `${base}00`);
      g.fillStyle = grd;
      g.fillRect(-128, -128, 256, 256);
    }
  });
  fxTextures.set(key, t);
  return t;
}

/** วัสดุของดาว/ประกาย: สีตรงตามที่วาด (ไม่ผ่าน tone mapping) */
const fxMaterial = (map: THREE.Texture) => new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });

/** ดาวหรือประกายดวงเดียว ไว้ติดกับตัวละคร */
export function fxSprite(kind: FxKind, tone: FxTone, size: number) {
  const s = new THREE.Sprite(fxMaterial(fxTex(kind, tone)));
  s.scale.setScalar(size);
  return s;
}

/** ดาว / ประกาย / วงแหวน หนึ่งชิ้นที่กำลังเล่นอยู่ */
interface Fx {
  sprite: THREE.Sprite;
  kind: FxKind;
  vel: THREE.Vector3;
  /** อายุ (ติดลบ = ยังไม่ถึงคิวโผล่) */
  t: number;
  sec: number;
  size: number;
  spin: number;
}

interface P {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  max: number;
  gravity: number;
  size: number;
  spin: number;
  grow: number;
}

export interface EmitOpts {
  count?: number;
  color?: number | number[];
  speed?: number;
  up?: number;
  gravity?: number;
  life?: number;
  size?: number;
  spread?: number;
  grow?: number;
}

export class Particles {
  readonly group = new THREE.Group();
  /** ดาวที่ออกมาจากข้างหลังตัวละคร: วาดก่อนแผ่นภาพไข่/ลูกไดโนทุกแผ่น */
  private back = new THREE.Group();
  private pool: Pool<P>;
  private fx: Pool<Fx>;

  constructor() {
    this.pool = new Pool<P>(
      () => {
        // ใส่ map ตั้งแต่แรก จะได้สลับภาพทีหลังได้โดยไม่ต้องเตรียม shader ใหม่ทุกครั้งที่ปล่อย
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex("puff"), transparent: true, depthWrite: false }));
        sprite.visible = false;
        this.group.add(sprite);
        return { sprite, vel: new THREE.Vector3(), life: 0, max: 1, gravity: 0, size: 1, spin: 0, grow: 0 };
      },
      (p) => (p.sprite.visible = true),
      (p) => (p.sprite.visible = false),
    ).prewarm(Config.visual.particlePoolSize);
    // แจกภาพทุกแบบทุกเฉดให้ครบตั้งแต่แรก prewarm() ของฉากจะส่งขึ้นการ์ดจอให้ ไม่สะดุดตอนดาวแตกครั้งแรก
    const maps = FX_KINDS.flatMap((k) => (Object.keys(Config.visual.fx.tones) as FxTone[]).map((tone) => fxTex(k, tone)));
    let n = 0;
    this.fx = new Pool<Fx>(
      () => {
        const sprite = new THREE.Sprite(fxMaterial(maps[n++ % maps.length]));
        sprite.visible = false;
        this.group.add(sprite);
        return { sprite, kind: "star", vel: new THREE.Vector3(), t: 0, sec: 1, size: 1, spin: 0 };
      },
      undefined,
      (p) => (p.sprite.visible = false),
    ).prewarm(Config.visual.fx.poolSize);
    this.group.renderOrder = 10;
    this.back.renderOrder = -1;
    this.group.add(this.back);
  }

  /** ปล่อยดาว/ประกายตามสูตรใน Config.visual.fx · scale คูณทั้งขนาดและระยะ */
  burst(r: FxRecipe, pos: THREE.Vector3, scale = 1) {
    const at = r.behind ? pos.clone().setZ(pos.z - Config.visual.fx.behindZ) : pos;
    if (r.ring) this.spawn("ring", r, r.ring.tone, r.ring.size * scale, r.ring.sec)?.sprite.position.copy(at);
    if (r.twinkles) this.scatter("twinkle", r.twinkles, r, at, scale);
    if (r.stars) this.scatter("star", r.stars, r, at, scale);
  }

  private spawn(kind: FxKind, r: FxRecipe, tone: FxTone, size: number, sec: number) {
    if (this.fx.active.size >= Config.visual.fx.poolSize) return null;
    const p = this.fx.acquire();
    (r.behind ? this.back : this.group).add(p.sprite);
    // ดาวแบบปกติอยู่หน้าวัตถุเสมอ ไม่โดนแผ่นภาพหรือโมเดลตัดครึ่ง
    p.sprite.material.depthTest = !!r.behind;
    p.kind = kind;
    p.t = 0;
    p.sec = sec;
    p.size = size;
    p.spin = 0;
    p.vel.set(0, 0, 0);
    p.sprite.material.map = fxTex(kind, tone);
    p.sprite.material.opacity = 1;
    p.sprite.material.rotation = 0;
    p.sprite.renderOrder = FX_KINDS.indexOf(kind);
    return p;
  }

  /** กระจายเป็นพัดรอบทิศขึ้น แบ่งช่องเท่า ๆ กันแล้วขยับนิดหน่อย จะได้ไม่กระจุกและไม่ทับตัวเลขคะแนนตรงกลาง */
  private scatter(kind: "star" | "twinkle", b: FxBits, r: FxRecipe, pos: THREE.Vector3, scale: number) {
    const half = THREE.MathUtils.degToRad(r.fan) / 2, gap = kind === "star" ? THREE.MathUtils.degToRad(r.gap ?? 0) / 2 : 0;
    const turn = r.fan >= 360 && !gap ? rand(0, Math.PI * 2) : 0;
    for (let i = 0; i < b.count; i++) {
      const p = this.spawn(kind, r, b.tones[i % b.tones.length], rand(b.size[0], b.size[1]) * scale, rand(b.sec[0], b.sec[1]));
      if (!p) return;
      const side = ((i + rand(0.15, 0.85)) / b.count) * 2 - 1; // -1 = ซ้ายสุดของพัด, 1 = ขวาสุด
      const a = turn + Math.sign(side) * (gap + Math.abs(side) * (half - gap));
      const dx = Math.sin(a), dy = Math.cos(a), reach = rand(b.reach[0], b.reach[1]) * scale;
      p.sprite.position.copy(pos);
      if (kind === "star") {
        // พุ่งออกจากกลาง แล้วแผ่วลงตรงระยะ reach พอดี
        p.vel.set(dx, dy, 0).multiplyScalar(reach * Config.visual.fx.drag);
        p.sprite.material.rotation = rand(-0.5, 0.5);
        p.spin = rand(1, 3) * (dx < 0 ? 1 : -1);
      } else {
        // วิบขึ้นทีละดวงคนละจังหวะ แล้วลอยออกช้า ๆ
        p.sprite.position.x += dx * reach;
        p.sprite.position.y += dy * reach;
        p.vel.set(dx, dy + 0.6, 0).multiplyScalar(0.35 * scale);
        p.t = -rand(0, 0.5) * p.sec;
        p.spin = rand(-0.6, 0.6);
      }
    }
  }

  private updateFx(dt: number) {
    const { drag, fall } = Config.visual.fx;
    for (const p of [...this.fx.active]) {
      p.t += dt;
      const s = p.sprite, m = s.material;
      s.visible = p.t >= 0;
      if (p.t < 0) continue;
      const k = p.t / p.sec;
      if (k >= 1) { this.fx.release(p); continue; }
      if (p.kind === "ring") {
        s.scale.setScalar(p.size * (0.25 + 0.75 * easeOutCubic(k)));
        m.opacity = (1 - k) ** 1.4;
        continue;
      }
      if (p.kind === "star") {
        p.vel.multiplyScalar(Math.exp(-dt * drag));
        s.position.y -= fall * k * dt;
        s.scale.setScalar(p.size * easeOutBack(clamp(k / 0.18, 0, 1)) * clamp((1 - k) / 0.3, 0, 1)); // เด้งโผล่ แล้วหดหายไป
      } else {
        // วูบสว่าง หรี่ แล้วสว่างอีกครั้งก่อนดับ
        s.scale.setScalar(p.size * Math.sin(Math.PI * k) * (0.78 + 0.22 * Math.cos(k * Math.PI * 4)));
      }
      s.position.addScaledVector(p.vel, dt);
      m.rotation += p.spin * dt;
    }
  }

  emit(kind: Kind, pos: THREE.Vector3, o: EmitOpts = {}) {
    const n = o.count ?? 10;
    const colors = Array.isArray(o.color) ? o.color : [o.color ?? 0xffffff];
    for (let i = 0; i < n; i++) {
      if (this.pool.active.size >= Config.visual.particlePoolSize) return;
      const p = this.pool.acquire();
      const m = p.sprite.material;
      m.map = tex(kind);
      m.color.set(colors[i % colors.length]);
      m.opacity = 1;
      m.rotation = rand(0, Math.PI * 2);
      const sp = o.speed ?? 3;
      const spread = o.spread ?? 0.2;
      p.sprite.position.set(pos.x + rand(-spread, spread), pos.y + rand(-spread, spread), pos.z + rand(-spread, spread));
      const a = rand(0, Math.PI * 2), e = rand(-0.3, 1);
      p.vel.set(Math.cos(a) * sp * rand(0.4, 1), (o.up ?? 2) + e * sp * 0.7, Math.sin(a) * sp * rand(0.2, 0.6));
      p.max = p.life = (o.life ?? 0.9) * rand(0.7, 1.2);
      p.gravity = o.gravity ?? 6;
      p.size = (o.size ?? 0.35) * rand(0.7, 1.3);
      p.spin = rand(-6, 6);
      p.grow = o.grow ?? 0;
      p.sprite.scale.setScalar(p.size);
    }
  }

  update(dt: number) {
    this.updateFx(dt);
    for (const p of [...this.pool.active]) {
      p.life -= dt;
      if (p.life <= 0) { this.pool.release(p); continue; }
      p.vel.y -= p.gravity * dt;
      p.vel.multiplyScalar(Math.exp(-dt * 1.2));
      p.sprite.position.addScaledVector(p.vel, dt);
      const k = p.life / p.max;
      p.sprite.material.opacity = Math.min(1, k * 2.5);
      p.sprite.material.rotation += p.spin * dt;
      p.sprite.scale.setScalar(p.size * (1 + (1 - k) * p.grow) * (k < 0.2 ? k / 0.2 : 1));
    }
  }

  clear() {
    this.pool.releaseAll();
    this.fx.releaseAll();
  }
}
