/**
 * pictures — วัตถุที่มาจากภาพ PNG: ตะกร้า รังนก ไข่ 3 แบบ
 * - ตะกร้า/รัง วาดเป็นชั้น ๆ: ทั้งใบ → ไข่ → เงาใต้ขอบ → ขอบหน้า ไข่จึงดูอยู่ข้างในจริง (ลำดับอยู่ใน LAYER)
 * - ไข่ หุ้มภาพบนทรงไข่ 3D จากด้านหน้า จึงเอียงได้และมีเงา แต่ห้ามหมุนเกินราว 30 องศา (ด้านข้าง/หลังไม่มีภาพ)
 * โหลดภาพไหนไม่ได้ หรือตั้ง url เป็น "" จะใช้แบบ 3D ที่สร้างด้วยโค้ดใน CharacterManager.ts แทน
 */
import * as THREE from "three";
import { Config, type EggType } from "../config";

/** ลำดับการวาดของตะกร้า/รัง และไข่ที่อยู่ข้างใน */
export const LAYER = { back: 1, egg: 2, shade: 3, front: 4 } as const;

export const pictures: {
  basket: THREE.Texture | null;
  nest: THREE.Texture | null;
  eggs: Record<EggType, THREE.Texture> | null;
} = { basket: null, nest: null, eggs: null };

async function load(url: string) {
  if (!url) return null;
  try {
    const t = await new THREE.TextureLoader().loadAsync(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  } catch (e) {
    console.warn(`โหลดภาพ ${url} ไม่ได้ ใช้แบบ 3D แทน`, e);
    return null;
  }
}

/** โหลดภาพทั้งหมดก่อนสร้างด่าน */
export async function preloadPictures() {
  const { basket, nest, eggs } = Config.visual;
  const [b, n, normal, spotted, gold] = await Promise.all([basket.url, nest.url, eggs.normal, eggs.spotted, eggs.gold].map(load));
  pictures.basket = b;
  pictures.nest = n;
  if (normal && spotted && gold) pictures.eggs = { normal, spotted, gold };
}

const pictureMaterial = (map: THREE.Texture) =>
  new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false, toneMapped: false });

/**
 * ภาชนะจากภาพ (ฐานอยู่ที่ y=0 กลางภาพอยู่ที่ x=0)
 * lip = แนวขอบหน้าด้านใน จากซ้ายไปขวา เป็นสัดส่วนของภาพวัดจากมุมซ้ายบน ส่วนใต้เส้นนี้จะบังไข่
 * frontOnTop = ขอบหน้าบังทุกอย่างที่วาดก่อนหน้าเสมอ ไม่ว่าอยู่ใกล้กล้องกว่าหรือไม่ (ตะกร้า: ก้อนลาวาหล่นลงไปข้างใน)
 */
export function pictureHolder(g: THREE.Group, map: THREE.Texture, width: number, lip: [number, number][], frontOnTop: boolean) {
  const img = map.image as { width: number; height: number };
  const height = (width * img.height) / img.width;
  const add = (geo: THREE.BufferGeometry, mat: THREE.MeshBasicMaterial, order: number) => {
    const m = new THREE.Mesh(geo.translate(-0.5, 0, 0).scale(width, height, 1), mat);
    m.renderOrder = order;
    g.add(m);
    return mat;
  };
  // สร้างรูปทรงในพิกัดภาพ 0..1 (ได้ UV ตรงกับภาพ) แล้วค่อยขยายเป็นขนาดจริง
  const v = (x: number, y: number) => new THREE.Vector2(x, y);
  const edge = lip.map(([x, y]) => v(x, 1 - y));
  const whole = new THREE.Shape([v(0, 0), v(1, 0), v(1, 1), v(0, 1)]);
  const front = new THREE.Shape([v(0, 0), v(1, 0), v(1, edge[edge.length - 1].y), ...[...edge].reverse(), v(0, edge[0].y)]);
  const mats = [add(new THREE.ShapeGeometry(whole), pictureMaterial(map), LAYER.back), add(new THREE.ShapeGeometry(front), pictureMaterial(map), LAYER.front)];
  mats[1].depthTest = !frontOnTop;

  // เงาใต้ขอบ: เข้มตรงขอบหน้าแล้วจางขึ้นไป ไข่จึงดูจมอยู่ข้างใน ไม่ใช่แปะทับ
  // เตี้ยและจางลงตามความโค้งของปาก เงาจึงไม่ล้นไปทับขอบตะกร้าหรือฉากหลังด้านข้าง
  const { shadeHeight, shadeOpacity, shadeColor } = Config.visual.holder;
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const c = new THREE.Color(shadeColor);
  const left = edge[0].x, right = edge[edge.length - 1].x;
  edge.forEach((p, i) => {
    const u = (2 * (p.x - left)) / (right - left) - 1;
    const curve = Math.sqrt(Math.max(0, 1 - u * u));
    const a = shadeOpacity * curve;
    pos.push(p.x, p.y, 0, p.x, p.y + shadeHeight * curve, 0);
    col.push(c.r, c.g, c.b, a, c.r, c.g, c.b, 0);
    if (i) idx.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i, 2 * i + 1, 2 * i - 1);
  });
  const strip = new THREE.BufferGeometry();
  strip.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  strip.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  strip.setIndex(idx);
  const shade = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, depthTest: !frontOnTop, fog: false, toneMapped: false });
  add(strip, shade, LAYER.shade);
  return { mats, height, lipY: Math.min(...edge.map((p) => p.y)) * height };
}

/** ตำแหน่งไข่ n ใบที่กองกันในตะกร้า/รัง: x = ช่อง (คูณระยะห่าง), row = แถว (0 = หน้าสุด, มาก = อยู่หลังและสูงกว่า) */
export function pileLayout(n: number): { x: number; row: number }[] {
  const at = (x: number, row: number) => ({ x, row });
  if (n <= 1) return [at(0, 0)];
  if (n === 2) return [at(-0.5, 0), at(0.5, 0)];
  if (n === 3) return [at(-0.5, 0), at(0.5, 0), at(0, 1)];
  if (n === 4) return [at(0, 0), at(-1, 0), at(1, 0), at(0.5, 1)];
  return [at(0, 0), at(-1, 0), at(1, 0), at(-0.5, 1), at(0.5, 1), at(0, 1.8)].slice(0, n);
}
