/**
 * Particle Effects แบบ Object Pool: ประกาย ดาว ฝุ่น ใบไม้ เปลือกไข่ ควัน
 */
import * as THREE from "three";
import { Config } from "../config";
import { Pool, rand } from "../core/utils";
import { canvasTexture } from "./materials";

type Kind = "sparkle" | "star" | "puff" | "shell" | "confetti" | "heart";

const textures: Partial<Record<Kind, THREE.Texture>> = {};
function tex(kind: Kind) {
  if (textures[kind]) return textures[kind]!;
  const t = canvasTexture(128, 128, (g) => {
    g.translate(64, 64);
    if (kind === "sparkle") {
      const grd = g.createRadialGradient(0, 0, 0, 0, 0, 60);
      grd.addColorStop(0, "rgba(255,255,255,1)");
      grd.addColorStop(0.25, "rgba(255,255,255,0.8)");
      grd.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grd;
      g.fillRect(-64, -64, 128, 128);
      g.fillStyle = "#fff";
      g.beginPath();
      for (let i = 0; i < 4; i++) {
        g.rotate(Math.PI / 2);
        g.moveTo(0, -60); g.quadraticCurveTo(6, -6, 0, 0); g.quadraticCurveTo(-6, -6, 0, -60);
      }
      g.fill();
    } else if (kind === "star" || kind === "heart") {
      g.fillStyle = "#fff";
      g.strokeStyle = "rgba(120,80,20,0.6)";
      g.lineWidth = 6;
      g.beginPath();
      if (kind === "star") {
        for (let i = 0; i < 10; i++) {
          const r = i % 2 ? 24 : 56;
          const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
          g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
      } else {
        g.moveTo(0, 40);
        g.bezierCurveTo(-70, -10, -30, -60, 0, -25);
        g.bezierCurveTo(30, -60, 70, -10, 0, 40);
      }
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
  private pool: Pool<P>;

  constructor() {
    this.pool = new Pool<P>(
      () => {
        // ใส่ map ตั้งแต่แรก จะได้สลับภาพทีหลังได้โดยไม่ต้องเตรียม shader ใหม่ทุกครั้งที่ปล่อย
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex("sparkle"), transparent: true, depthWrite: false }));
        sprite.visible = false;
        this.group.add(sprite);
        return { sprite, vel: new THREE.Vector3(), life: 0, max: 1, gravity: 0, size: 1, spin: 0, grow: 0 };
      },
      (p) => (p.sprite.visible = true),
      (p) => (p.sprite.visible = false),
    ).prewarm(Config.visual.particlePoolSize);
    this.group.renderOrder = 10;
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
      m.blending = kind === "sparkle" ? THREE.AdditiveBlending : THREE.NormalBlending;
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
  }
}
