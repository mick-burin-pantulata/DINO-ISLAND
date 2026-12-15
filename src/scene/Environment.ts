/**
 * Environment — ฉากเกาะไดโนเสาร์ มี 2 แบบ
 * 1) ภาพวาด (Config.visual.background): ฉายภาพจากกล้องเล่นลงบนพื้น 3D และฉากตั้งด้านหลัง
 *    ตัวละครจึงยืนบนหญ้าในภาพและมีเงาตกจริง
 * 2) ฉาก 3D จาก primitive (ใช้เมื่อไม่ได้ตั้งภาพ หรือโหลดภาพไม่ได้):
 *    ป่า ต้นไม้ใหญ่ น้ำตก แม่น้ำ ภูเขาไฟ หน้าผา ก้อนหิน เมฆ
 */
import * as THREE from "three";
import { Config } from "../config";
import { rand } from "../core/utils";
import { canvasTexture, matte, shadowAll, toy } from "./materials";

const C = {
  grass: 0x8cc63f,
  grassDark: 0x5e9e2f,
  grassLight: 0xb5dc5a,
  cliff: 0xe8c48e,
  cliffDark: 0xc99b63,
  trunk: 0x9a6a3e,
  leaf: 0x6ab43c,
  leafDark: 0x4f9a33,
  rock: 0xd9d6cc,
  water: 0x63c9e6,
  mountain: 0x9fb8b0,
  volcano: 0xb79579,
};

/** โหลดภาพฉากหลังก่อนสร้าง SceneManager คืน null = ใช้ฉาก 3D เดิม */
export async function loadBackground(): Promise<THREE.Texture | null> {
  const { url } = Config.visual.background;
  if (!url) return null;
  try {
    const tex = await new THREE.TextureLoader().loadAsync(url);
    // เกินขอบภาพให้สะท้อนกลับ จะได้ไม่เห็นเป็นขอบตัด
    tex.wrapS = tex.wrapT = THREE.MirroredRepeatWrapping;
    return tex;
  } catch (e) {
    console.warn("โหลดภาพฉากหลังไม่ได้ ใช้ฉาก 3D เดิมแทน", e);
    return null;
  }
}

export class Environment {
  readonly group = new THREE.Group();
  private clouds: THREE.Group[] = [];
  private waterfallTex?: THREE.Texture;
  private smoke: THREE.Mesh[] = [];
  private leaves: THREE.Mesh[] = [];
  private swayers: { o: THREE.Object3D; phase: number; amp: number }[] = [];
  private pond!: THREE.Mesh;

  private backMat?: THREE.ShaderMaterial;
  private backWall?: THREE.Mesh;

  constructor(scene: THREE.Scene, private background: THREE.Texture | null = null) {
    scene.add(this.group);
    if (background) {
      this.paintedScene(background);
      this.floatingLeaves();
      return;
    }
    this.sky(scene);
    this.ground();
    this.backdrop();
    this.waterfall();
    this.trees();
    this.props();
    this.makeClouds();
    this.floatingLeaves();
  }

  get hasBackground() {
    return !!this.background;
  }

  /** พื้น + ฉากตั้งที่ใช้ภาพเดียวกัน (ฉายจากกล้องเล่น) และแผ่นใสรับเงา */
  private paintedScene(map: THREE.Texture) {
    this.backMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, proj: { value: new THREE.Matrix4() }, fit: { value: new THREE.Vector2(1, 1) } },
      vertexShader: `uniform mat4 proj; varying vec4 vP;
        void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = proj * w; gl_Position = projectionMatrix * viewMatrix * w; }`,
      // แสดงสีตามภาพตรง ๆ ไม่ผ่าน tone mapping / แสงในฉาก
      fragmentShader: `uniform sampler2D map; uniform vec2 fit; varying vec4 vP;
        void main(){ gl_FragColor = vec4(texture2D(map, vP.xy / vP.w * 0.5 * fit + 0.5).rgb, 1.0); }`,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), this.backMat);
    ground.rotation.x = -Math.PI / 2;
    this.backWall = new THREE.Mesh(new THREE.PlaneGeometry(400, 200), this.backMat);
    const b = Config.visual.background;
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(80, 40), new THREE.ShadowMaterial({ color: b.shadowColor, opacity: b.shadowOpacity, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.01;
    shadow.receiveShadow = true;
    this.group.add(ground, this.backWall, shadow);
  }

  /** จัดภาพให้เต็มจอจากมุมกล้องเล่น และวางฉากตั้งไว้ตรงขอบไกลของพื้นหญ้าในภาพ (เรียกเมื่อขนาดจอเปลี่ยน) */
  fitBackground(cam: THREE.PerspectiveCamera) {
    if (!this.background || !this.backMat || !this.backWall) return;
    const { horizon, overscan } = Config.visual.background;
    const img = this.background.image as { width: number; height: number };
    const k = cam.aspect / (img.width / img.height);
    const fit = (this.backMat.uniforms.fit.value as THREE.Vector2).set(Math.min(1, k), Math.min(1, 1 / k)).divideScalar(overscan);
    (this.backMat.uniforms.proj.value as THREE.Matrix4).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const ray = new THREE.Vector3(0, (1 - horizon * 2) / fit.y, 0.5).unproject(cam).sub(cam.position);
    const far = ray.y < 0 ? cam.position.z - (ray.z / ray.y) * cam.position.y : -60;
    this.backWall.position.set(0, 100, Math.max(-60, far));
  }

  private sky(scene: THREE.Scene) {
    const geo = new THREE.SphereGeometry(300, 32, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x6ec3f0) },
        mid: { value: new THREE.Color(0xbfe6f7) },
        bottom: { value: new THREE.Color(0xf7f1d8) },
      },
      vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP;
        void main(){ float h = vP.y; vec3 c = h > 0.08 ? mix(mid, top, smoothstep(0.08, 0.6, h)) : mix(bottom, mid, smoothstep(-0.05, 0.08, h));
        gl_FragColor = vec4(c, 1.0); }`,
    });
    scene.add(new THREE.Mesh(geo, mat));
  }

  private ground() {
    // เกาะหลัก: พื้นหญ้าที่มีเนินเล็ก ๆ (ยกเว้นพื้นที่เล่นตรงกลาง)
    const geo = new THREE.CircleGeometry(70, 120, 0, Math.PI * 2);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors: number[] = [];
    const cA = new THREE.Color(C.grass), cB = new THREE.Color(C.grassLight), cD = new THREE.Color(C.grassDark);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const r = Math.hypot(x, z * 1.3);
      const hill = r > 14 ? Math.sin(x * 0.18) * Math.cos(z * 0.21) * Math.min(1, (r - 14) / 10) * 1.4 : 0;
      pos.setY(i, hill);
      const n = (Math.sin(x * 0.35 + z * 0.2) + Math.cos(z * 0.45 - x * 0.15)) * 0.25 + 0.5;
      const c = cA.clone().lerp(n > 0.5 ? cB : cD, Math.abs(n - 0.5) * 0.9);
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    ground.receiveShadow = true;
    this.group.add(ground);

    // ทางดินนุ่ม ๆ ตรงพื้นที่เล่น
    const pathMat = new THREE.MeshStandardMaterial({ color: 0xd8c48a, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const path = new THREE.Mesh(new THREE.CircleGeometry(5.5, 48), pathMat);
    path.rotation.x = -Math.PI / 2;
    path.scale.set(1.5, 1, 0.7);
    path.position.set(0, 0.04, 0.6);
    path.receiveShadow = true;
    this.group.add(path);

    // ทะเลรอบเกาะ
    const sea = new THREE.Mesh(new THREE.CircleGeometry(300, 64), toy(0x5ec4e0, { rough: 0.2, clearcoat: 1 }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -0.6;
    this.group.add(sea);
  }

  /** หน้าผาทรงโต๊ะ ภูเขา และภูเขาไฟด้านหลัง */
  private backdrop() {
    const mesa = (x: number, z: number, r: number, h: number) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r, h, 9, 3), toy(C.cliff, { rough: 0.8, clearcoat: 0.1 }));
      body.position.y = h / 2;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.96, r * 0.97, h * 0.18, 9), toy(C.cliffDark, { rough: 0.85, clearcoat: 0 }));
      band.position.y = h * 0.35;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.04, r * 0.95, 0.55, 12), toy(C.grass, { rough: 0.7, clearcoat: 0.1 }));
      top.position.y = h + 0.1;
      const lump = new THREE.Mesh(new THREE.SphereGeometry(r * 0.75, 16, 10), toy(C.leaf, { rough: 0.7, clearcoat: 0.1 }));
      lump.scale.y = 0.35;
      lump.position.y = h + 0.35;
      g.add(body, band, top, lump);
      g.position.set(x, 0, z);
      shadowAll(g);
      this.group.add(g);
      if (Math.random() < 0.7) this.tree(x + rand(-r * 0.4, r * 0.4), z + rand(-r * 0.3, r * 0.2), rand(0.8, 1.2), h + 0.3);
      return g;
    };
    mesa(-17, -9, 4.2, 6.5);
    mesa(-10, -16, 3.2, 4.2);
    mesa(13, -13, 4, 5.4);
    mesa(20, -6, 3.4, 7.2);
    mesa(-24, -2, 3, 3.6);
    mesa(6, -24, 3.6, 5);
    mesa(-4, -26, 2.6, 3.2);

    // ภูเขาไกล
    const mtn = (x: number, z: number, r: number, h: number, col = C.mountain) => {
      const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7, 2), toy(col, { rough: 0.9, clearcoat: 0 }));
      m.position.set(x, h / 2 - 0.5, z);
      this.group.add(m);
      return m;
    };
    mtn(-30, -55, 14, 22);
    mtn(-12, -62, 12, 18);
    mtn(26, -58, 15, 24);
    mtn(44, -48, 11, 16);
    mtn(-46, -44, 10, 14);

    // ภูเขาไฟน่ารัก ๆ
    const volcano = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 11, 15, 12, 3), toy(C.volcano, { rough: 0.85, clearcoat: 0.05 }));
    cone.position.y = 7;
    const lava = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.1, 0.4, 12), new THREE.MeshBasicMaterial({ color: 0xff7a2a }));
    lava.position.y = 14.4;
    const glow = new THREE.Mesh(new THREE.SphereGeometry(3.4, 16, 8), new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0.25, depthWrite: false }));
    glow.position.y = 14.6;
    glow.scale.y = 0.4;
    // หน้ายิ้มบนภูเขาไฟเหมือนภาพคอนเซปต์
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), matte(0x5a3b2b));
    const eyeR = eyeL.clone();
    eyeL.position.set(-1.3, 10.2, 4.2);
    eyeR.position.set(1.3, 10.2, 4.2);
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.13, 8, 20, Math.PI), matte(0x5a3b2b));
    smile.position.set(0, 9.5, 4.45);
    smile.rotation.z = Math.PI;
    volcano.add(cone, lava, glow, eyeL, eyeR, smile);
    volcano.position.set(2, -0.5, -46);
    this.group.add(volcano);
    for (let i = 0; i < 6; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 8), new THREE.MeshStandardMaterial({ color: 0xf5f0ea, roughness: 1, transparent: true, opacity: 0.9 }));
      puff.userData.phase = i / 6;
      puff.position.set(2, 15, -46);
      this.smoke.push(puff);
      this.group.add(puff);
    }
  }

  private waterfall() {
    // น้ำตกจากหน้าผาซ้าย ไหลลงสระ
    const tex = this.waterfallTex = canvasTexture(64, 256, (g) => {
      g.fillStyle = "#7fd6f0";
      g.fillRect(0, 0, 64, 256);
      for (let i = 0; i < 60; i++) {
        g.fillStyle = `rgba(255,255,255,${rand(0.25, 0.7)})`;
        g.fillRect(rand(0, 64), rand(0, 256), rand(2, 5), rand(18, 50));
      }
    });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const fall = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 2.0, 6.4, 16, 1, true, -Math.PI / 3, (Math.PI * 2) / 3),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.2, transparent: true, opacity: 0.92, emissive: 0x3aa6c8, emissiveIntensity: 0.25 }),
    );
    fall.position.set(-13.6, 3.2, -6.6);
    fall.rotation.y = Math.PI / 6;
    this.group.add(fall);

    this.pond = new THREE.Mesh(new THREE.CircleGeometry(3.8, 40), toy(C.water, { rough: 0.12, clearcoat: 1 }));
    this.pond.rotation.x = -Math.PI / 2;
    this.pond.scale.set(1.4, 1, 0.8);
    this.pond.position.set(-11.5, 0.05, -3.5);
    this.group.add(this.pond);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.25, 8, 40), toy(0xe9dfc6, { rough: 0.8, clearcoat: 0 }));
    rim.rotation.x = -Math.PI / 2;
    rim.scale.set(1.4, 0.8, 1);
    rim.position.copy(this.pond.position);
    this.group.add(rim);
    // ฟองน้ำ
    for (let i = 0; i < 7; i++) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(rand(0.35, 0.6), 10, 8), matte(0xffffff, 0.6));
      f.position.set(-13.2 + rand(-1.4, 1.4), 0.2, -5.5 + rand(-0.4, 0.8));
      f.userData.foam = rand(0, 6);
      this.leaves.push(f); // ใช้ร่วมกับระบบเคลื่อนไหว
      this.group.add(f);
    }
    // แม่น้ำ
    const river = new THREE.Mesh(new THREE.PlaneGeometry(4, 40), toy(C.water, { rough: 0.15, clearcoat: 1 }));
    river.rotation.x = -Math.PI / 2;
    river.rotation.z = 0.5;
    river.position.set(-17, 0.04, 6);
    this.group.add(river);
  }

  /** ต้นไม้ทรงร่มแบบในภาพคอนเซปต์ */
  tree(x: number, z: number, s = 1, baseY = 0) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.38 * s, 4.2 * s, 8), toy(C.trunk, { rough: 0.8, clearcoat: 0.05 }));
    trunk.position.y = 2.1 * s;
    trunk.rotation.z = rand(-0.08, 0.08);
    g.add(trunk);
    const crown = new THREE.Group();
    const n = 3 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(1.3 * s, 16, 10), toy(i % 2 ? C.leaf : C.leafDark, { rough: 0.6, clearcoat: 0.25 }));
      leaf.scale.set(1.6, 0.42, 1.3);
      const a = (i / n) * Math.PI * 2;
      leaf.position.set(Math.cos(a) * 0.9 * s, 4.2 * s + rand(-0.15, 0.25) * s, Math.sin(a) * 0.6 * s);
      crown.add(leaf);
    }
    const capTop = new THREE.Mesh(new THREE.SphereGeometry(1.4 * s, 16, 10), toy(C.grassLight, { rough: 0.6, clearcoat: 0.25 }));
    capTop.scale.set(1.5, 0.38, 1.2);
    capTop.position.y = 4.55 * s;
    crown.add(capTop);
    g.add(crown);
    g.position.set(x, baseY, z);
    g.rotation.y = rand(0, Math.PI * 2);
    shadowAll(g);
    this.group.add(g);
    this.swayers.push({ o: crown, phase: rand(0, 6), amp: 0.025 });
    return g;
  }

  private bush(x: number, z: number, s = 1) {
    const g = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(rand(0.6, 0.9) * s, 14, 10), toy(i % 2 ? C.leaf : C.grassDark, { rough: 0.55, clearcoat: 0.3 }));
      b.position.set(rand(-0.8, 0.8) * s, rand(0.3, 0.6) * s, rand(-0.4, 0.4) * s);
      g.add(b);
    }
    g.position.set(x, 0, z);
    shadowAll(g);
    this.group.add(g);
    this.swayers.push({ o: g, phase: rand(0, 6), amp: 0.02 });
    return g;
  }

  private rock(x: number, z: number, s = 1) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6 * s, 1), toy(C.rock, { rough: 0.75, clearcoat: 0.1 }));
    r.scale.set(1.3, 0.75, 1);
    r.position.set(x, 0.25 * s, z);
    r.rotation.set(rand(0, 1), rand(0, 6), 0);
    shadowAll(r);
    this.group.add(r);
  }

  private trees() {
    const spots: [number, number, number][] = [
      [-11, -5, 1.15], [-8.5, -10, 1.0], [10.5, -6, 1.2], [8, -11, 0.95], [14.5, -2, 1.1],
      [-15, 3, 1.05], [16, 4, 1.15], [-4, -14, 0.9], [3.5, -15, 1.0], [-20, -12, 1.2], [22, -14, 1.1],
      [-7, -20, 1.0], [11, -21, 1.0], [0, -20, 0.85],
    ];
    for (const [x, z, s] of spots) this.tree(x, z, s);
  }

  private props() {
    // พุ่มไม้ด้านหน้าซ้าย-ขวา (frame ภาพแบบในคอนเซปต์)
    this.bush(-10.5, 7.5, 1.5); this.bush(10.5, 7.8, 1.6); this.bush(-12.5, 3, 1.2); this.bush(12.8, 2.5, 1.2);
    this.bush(-6.5, -6, 1); this.bush(6.8, -5.5, 1); this.bush(-3, -9, 0.9); this.bush(4, -9.5, 1.1);
    const rocks: [number, number, number][] = [[-7.5, 2.5, 1.2], [7.2, 3, 1.0], [-5, -3.5, 0.8], [9, -1.5, 1.3], [-9, -0.5, 1.4], [4.6, -4.2, 0.7], [-2.5, 6.5, 0.6], [3.2, 6.8, 0.7]];
    for (const [x, z, s] of rocks) this.rock(x, z, s);

    // หญ้าเป็นกระจุก + ดอกไม้
    const tuftMat = toy(C.grassDark, { rough: 0.6, clearcoat: 0.1 });
    const tuftGeo = new THREE.ConeGeometry(0.12, 0.6, 5);
    const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, 260);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    let k = 0;
    while (k < 260) {
      const x = rand(-22, 22), z = rand(-12, 9);
      if (Math.abs(x) < 6.5 && z > -3) continue; // เว้นพื้นที่เล่น
      e.set(rand(-0.3, 0.3), 0, rand(-0.3, 0.3));
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(x, 0.25, z), q, new THREE.Vector3(1, rand(0.6, 1.3), 1));
      tufts.setMatrixAt(k++, m);
    }
    tufts.castShadow = true;
    this.group.add(tufts);

    const flowerCols = [0xffffff, 0xffd84a, 0xff9fb8, 0xc9a2ff];
    for (let i = 0; i < 40; i++) {
      const x = rand(-16, 16), z = rand(-8, 8);
      if (Math.abs(x) < 6 && z > -3) continue;
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), toy(flowerCols[i % 4], { rough: 0.5 }));
      f.position.set(x, 0.18, z);
      this.group.add(f);
    }
    // เห็ดหลากสี
    for (const [x, z, c] of [[-8.2, 4.5, 0xd59cff], [8.6, 5, 0xff8a7a], [-12, -1.5, 0xd59cff]] as const) {
      const g = new THREE.Group();
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.5, 8), toy(0xfff3e0));
      stem.position.y = 0.25;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), toy(c, { clearcoat: 0.8 }));
      cap.position.y = 0.45;
      g.add(stem, cap);
      g.position.set(x, 0, z);
      shadowAll(g);
      this.group.add(g);
    }
  }

  private makeClouds() {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.25 });
    for (let i = 0; i < 9; i++) {
      const c = new THREE.Group();
      const n = 4 + Math.floor(Math.random() * 3);
      for (let j = 0; j < n; j++) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(rand(1.2, 2.2), 14, 10), mat);
        s.position.set(j * 1.6 - n * 0.8, rand(-0.3, 0.6), rand(-0.5, 0.5));
        s.scale.y = 0.75;
        c.add(s);
      }
      c.position.set(rand(-60, 60), rand(16, 26), rand(-70, -35));
      c.userData.speed = rand(0.4, 1.0);
      this.clouds.push(c);
      this.group.add(c);
    }
  }

  private floatingLeaves() {
    const mat = toy(0x9fd45a, { rough: 0.6 });
    for (let i = 0; i < 18; i++) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), mat);
      l.scale.set(1.6, 0.3, 1);
      l.position.set(rand(-14, 14), rand(2, 9), rand(-6, 6));
      l.userData.drift = { phase: rand(0, 6), speed: rand(0.3, 0.8) };
      this.leaves.push(l);
      this.group.add(l);
    }
  }

  update(dt: number, t: number) {
    if (this.waterfallTex) this.waterfallTex.offset.y += dt * 0.9;
    for (const c of this.clouds) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 75) c.position.x = -75;
    }
    for (const s of this.smoke) {
      const p = (t * 0.08 + s.userData.phase) % 1;
      s.position.set(2 + Math.sin(p * 6 + s.userData.phase * 10) * 1.2 + p * 4, 15 + p * 12, -46);
      s.scale.setScalar(0.6 + p * 1.8);
      (s.material as THREE.MeshStandardMaterial).opacity = 0.85 * (1 - p);
    }
    for (const sw of this.swayers) {
      sw.o.rotation.z = Math.sin(t * 1.2 + sw.phase) * sw.amp;
      sw.o.rotation.x = Math.cos(t * 0.9 + sw.phase) * sw.amp * 0.6;
    }
    for (const l of this.leaves) {
      if (l.userData.foam !== undefined) {
        const s = 1 + Math.sin(t * 4 + l.userData.foam) * 0.15;
        l.scale.setScalar(s);
        continue;
      }
      const d = l.userData.drift;
      l.position.x += Math.sin(t * d.speed + d.phase) * dt * 0.6 + dt * 0.4;
      l.position.y -= dt * d.speed * 0.5;
      l.rotation.set(t * d.speed * 2, t * d.speed, Math.sin(t + d.phase));
      if (l.position.y < 0.2) { l.position.y = rand(7, 10); l.position.x = rand(-16, 10); }
      if (l.position.x > 16) l.position.x = -16;
    }
  }
}
