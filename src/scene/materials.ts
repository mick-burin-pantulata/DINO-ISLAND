/**
 * วัสดุแบบ Soft Plastic / Vinyl Toy ใช้ร่วมกัน (cache ตามสี)
 */
import * as THREE from "three";

const cache = new Map<string, THREE.Material>();

export function toy(color: number, opts: { rough?: number; clearcoat?: number; emissive?: number; metal?: number } = {}) {
  const key = `toy:${color}:${opts.rough ?? ""}:${opts.clearcoat ?? ""}:${opts.emissive ?? ""}:${opts.metal ?? ""}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({
      color,
      roughness: opts.rough ?? 0.42,
      metalness: opts.metal ?? 0,
      clearcoat: opts.clearcoat ?? 0.55,
      clearcoatRoughness: 0.35,
      sheen: 0.3,
      sheenColor: new THREE.Color(0xffffff),
      emissive: opts.emissive ?? 0x000000,
    });
    cache.set(key, m);
  }
  return m;
}

export function matte(color: number, rough = 0.85) {
  const key = `matte:${color}:${rough}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 });
    cache.set(key, m);
  }
  return m;
}

export function unlit(color: number, opacity = 1) {
  const key = `unlit:${color}:${opacity}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
    cache.set(key, m);
  }
  return m;
}

/** ทำให้ mesh ทั้งหมดใน object รับ/ทอดเงา */
export function shadowAll(o: THREE.Object3D, cast = true, receive = true) {
  o.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = cast;
      c.receiveShadow = receive;
    }
  });
  return o;
}

/** canvas texture helper */
export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** เงานุ่ม ๆ ใต้ตัวละคร (blob shadow) */
let blobTex: THREE.Texture | null = null;
export function blobShadow(radius: number) {
  blobTex ??= canvasTexture(128, 128, (g) => {
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    grd.addColorStop(0, "rgba(40,60,20,0.55)");
    grd.addColorStop(1, "rgba(40,60,20,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  });
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.02;
  m.renderOrder = 1;
  return m;
}
