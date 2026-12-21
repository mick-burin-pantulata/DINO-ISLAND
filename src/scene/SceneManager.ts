/**
 * SceneManager — Renderer, กล้อง, แสง, ฉากเกาะ และการแปลงพิกัดจอ ↔ โลก 3D
 */
import * as THREE from "three";
import { Config } from "../config";
import { damp } from "../core/utils";
import { Environment } from "./Environment";
import { auraTextures } from "./babyAura";
import { sampleBaby } from "./BabyModel";
import { pictures } from "./pictures";

export class SceneManager {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly env: Environment;
  /** กลุ่มของวัตถุ gameplay (ล้างได้ทีละด่าน) */
  readonly world = new THREE.Group();
  readonly sun: THREE.DirectionalLight;

  /** ตำแหน่งกล้องตอนเล่น */
  private gameCam = { pos: new THREE.Vector3(0, 4.6, 16), look: new THREE.Vector3(0, 3.1, 0) };
  private camLook = new THREE.Vector3(0, 3.1, 0);
  cameraMode: "game" | "attract" | "result" = "attract";
  private shake = 0;
  private raycaster = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private tmp = new THREE.Vector3();
  private time = 0;

  constructor(container: HTMLElement, background: THREE.Texture | null = null) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, Config.visual.pixelRatioMax));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = Config.visual.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 400);
    this.camera.position.copy(this.gameCam.pos);
    this.camera.lookAt(this.camLook);

    this.scene.fog = new THREE.Fog(0xcfe8f0, 45, 140);

    // Soft cinematic lighting
    const hemi = new THREE.HemisphereLight(0xdff3ff, 0x7aa255, 1.35);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
    this.sun.position.set(-10, 22, 14);
    this.sun.castShadow = Config.visual.shadows;
    this.sun.shadow.mapSize.setScalar(Config.visual.shadowMapSize);
    const s = this.sun.shadow.camera;
    s.left = -22; s.right = 22; s.top = 18; s.bottom = -14; s.near = 1; s.far = 70;
    this.sun.shadow.radius = 6;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun);
    const fill = new THREE.DirectionalLight(0xbfe0ff, 0.55);
    fill.position.set(12, 8, 10);
    this.scene.add(fill);

    this.env = new Environment(this.scene, background);
    this.scene.add(this.world);
    if (background) {
      // ฉากภาพวาดมีเงาแค่พื้นที่เล่น บีบกรอบให้เงายังคมที่ความละเอียดต่ำ
      s.left = -15; s.right = 15; s.top = 13; s.bottom = -9;
    }

    window.addEventListener("resize", () => this.resize());
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // จอแคบ (แนวตั้ง) ให้ถอยกล้องออก เพื่อให้ฉากเล่นยังพอดี
    const narrow = Math.max(0, 1.6 - this.camera.aspect);
    this.gameCam.pos.set(0, 4.6 + narrow * 2, 16 + narrow * 9);
    this.shiftView(this.camera);
    this.env.fitBackground(this.playCamera());
  }

  /** เลื่อนภาพลงทั้งจอโดยไม่เปลี่ยนมุมมอง (Config.visual.viewShift) */
  private shiftView(cam: THREE.PerspectiveCamera) {
    const w = window.innerWidth, h = window.innerHeight;
    cam.setViewOffset(w, h, 0, -Config.visual.viewShift * h, w, h);
  }

  private slowT = 0;
  private slowFrames = 0;

  /** เครื่องช้า: ลดความละเอียดภาพก่อน ถ้ายังช้าอยู่ค่อยปิดเงา (เหลือเงากลมใต้ตัว) */
  autoQuality(frameMs: number) {
    const c = Config.visual;
    if (frameMs > 500) { this.slowT = this.slowFrames = 0; return; } // เพิ่งสลับแท็บ / กำลังโหลด ไม่นับ
    this.slowT += frameMs / 1000;
    this.slowFrames++;
    if (this.slowT < c.autoQualitySec) return;
    const fps = this.slowFrames / this.slowT;
    this.slowT = this.slowFrames = 0;
    if (fps >= c.autoQualityFps) return;
    const ratio = this.renderer.getPixelRatio();
    if (ratio > 1) this.renderer.setPixelRatio(ratio > 1.5 ? 1.5 : 1);
    else if (this.sun.castShadow) this.sun.castShadow = false;
  }

  addShake(amount: number) {
    this.shake = Math.max(this.shake, amount);
  }

  update(dt: number) {
    this.time += dt;
    this.env.update(dt, this.time);

    // กล้อง: Attract = ลอยวนช้า ๆ, Game = นิ่งพร้อมโยกเล็กน้อย
    let target: THREE.Vector3, look: THREE.Vector3;
    if (this.cameraMode === "attract" && this.env.hasBackground) {
      // ฉากเป็นภาพ: แกว่งแคบ ๆ รอบกล้องเล่น ไม่ให้เห็นขอบภาพ
      const a = Math.sin(this.time * 0.25) * Config.visual.background.attractOrbit;
      const g = this.gameCam.pos;
      target = this.tmp.set(Math.sin(a) * g.z, g.y + Math.sin(this.time * 0.3) * 0.1, Math.cos(a) * g.z);
      look = this.gameCam.look;
    } else if (this.cameraMode === "attract") {
      const a = Math.sin(this.time * 0.12) * 0.35;
      target = this.tmp.set(Math.sin(a) * 17, 5.4 + Math.sin(this.time * 0.3) * 0.4, Math.cos(a) * 17.5);
      look = new THREE.Vector3(0, 3.2, 0);
    } else if (this.cameraMode === "result") {
      target = this.tmp.set(0, 5.2, 17);
      look = new THREE.Vector3(0, 3.6, 0);
    } else {
      target = this.tmp.copy(this.gameCam.pos);
      target.x += Math.sin(this.time * 0.4) * 0.12;
      target.y += Math.sin(this.time * 0.55) * 0.06;
      look = this.gameCam.look;
    }
    const k = 2.2;
    this.camera.position.x = damp(this.camera.position.x, target.x, k, dt);
    this.camera.position.y = damp(this.camera.position.y, target.y, k, dt);
    this.camera.position.z = damp(this.camera.position.z, target.z, k, dt);
    this.camLook.x = damp(this.camLook.x, look.x, k, dt);
    this.camLook.y = damp(this.camLook.y, look.y, k, dt);
    this.camLook.z = damp(this.camLook.z, look.z, k, dt);
    this.camera.lookAt(this.camLook);
    if (this.shake > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
      this.shake *= Math.exp(-dt * 8);
    }
  }

  /** snap กล้องไปตำแหน่งเล่นทันที (ใช้ตอนเริ่มด่าน เพื่อให้ mapping ถูกตั้งแต่เฟรมแรก) */
  snapGameCamera() {
    this.camera.position.copy(this.gameCam.pos);
    this.camLook.copy(this.gameCam.look);
    this.camera.lookAt(this.camLook);
    this.camera.updateMatrixWorld();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  /** เตรียม shader และ texture ของวัตถุทุกด่านไว้ก่อน ไม่ให้สะดุดตอนวัตถุโผล่ครั้งแรกกลางเกม */
  prewarm(groups: THREE.Object3D[]) {
    // ลูกไดโนยังไม่เกิดจนกว่าไข่จะฟัก เตรียมตัวอย่าง (ตัว เปลือก ฝา ออร่า) และภาพไว้เลย ไม่สะดุดตอนไข่ใบแรกแตก
    const added = [...groups.filter((g) => !g.parent), sampleBaby()];
    this.world.add(...added);
    this.renderer.compile(this.scene, this.camera);
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.map) this.renderer.initTexture(m.map);
    });
    for (const t of [...Object.values(pictures.babies), ...auraTextures()]) this.renderer.initTexture(t);
    this.world.remove(...added);
  }

  /** แปลงพิกัดจอ normalized (0..1, y ลง) เป็นจุดบนระนาบ z = planeZ ของ "กล้องตอนเล่น" (หรือกล้องที่ระบุ เช่นหน้าสรุปผล) */
  screenToWorld(nx: number, ny: number, planeZ = 0, out = new THREE.Vector3(), cam: THREE.PerspectiveCamera = this.playCamera()) {
    this.raycaster.setFromCamera(new THREE.Vector2(nx * 2 - 1, -(ny * 2 - 1)), cam);
    this.plane.constant = -planeZ;
    this.raycaster.ray.intersectPlane(this.plane, out);
    return out;
  }

  /** แปลงจุดในโลกเป็นพิกัดจอ normalized ตามกล้องปัจจุบัน */
  worldToScreen(v: THREE.Vector3) {
    const p = v.clone().project(this.camera);
    return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 };
  }

  /** ความกว้างของฉากที่มองเห็นที่ระนาบ z */
  visibleWidth(planeZ = 0, ny = 0.6) {
    return this.screenToWorld(1, ny, planeZ).x - this.screenToWorld(0, ny, planeZ).x;
  }

  private playCam?: THREE.PerspectiveCamera;
  /** กล้องจำลองที่อยู่ตำแหน่งเล่นเสมอ ใช้คำนวณ layout ให้คงที่แม้กล้องจริงกำลังเคลื่อน */
  playCamera() {
    if (!this.playCam) this.playCam = new THREE.PerspectiveCamera();
    const c = this.playCam;
    c.fov = this.camera.fov; c.aspect = this.camera.aspect; c.near = 0.1; c.far = 400;
    c.position.copy(this.gameCam.pos);
    c.lookAt(this.gameCam.look);
    this.shiftView(c);
    c.updateMatrixWorld();
    return c;
  }
}
