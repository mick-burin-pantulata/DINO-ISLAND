# DINO ISLAND: Egg Adventure

เว็บเกม 3D Interactive สำหรับเด็ก (Three.js + TypeScript) ควบคุมด้วยมือและท่าทางผ่าน Webcam
เล่นต่อเนื่อง 3 ภารกิจ (เก็บไข่ → ปกป้องรัง → ฟักไข่) แล้วได้ลูกไดโนเป็นรางวัล

> สถานะ: ขั้นที่ 1–3 ของแผนพัฒนา — Game Flow และ Gameplay ครบ 3 ด่านด้วยโมเดล 3D แบบ Primitive (สไตล์ Vinyl Toy),
> ทดสอบได้ด้วยเมาส์/คีย์บอร์ด และเชื่อมกล้องผ่านโมดูลตรวจจับเดิม (`hand-input.ts`, `body-input.ts`) แล้ว

## ติดตั้งและเปิดใช้งาน

ต้องมี Node.js 20 ขึ้นไป

```bash
npm install
npm run setup:assets   # คัดลอก WASM ของ MediaPipe + ดาวน์โหลดโมเดลมือ/ร่างกายไว้ในเครื่อง (ใช้งานหน้างานแบบไม่มีเน็ตได้)
npm run dev            # เปิด http://localhost:5173
```

สร้างไฟล์สำหรับติดตั้งจริง:

```bash
npm run build          # ได้โฟลเดอร์ dist/ นำไปวางบนเว็บเซิร์ฟเวอร์ใดก็ได้
npm run preview        # ทดสอบ dist/ ที่ http://localhost:4173
```

กล้องต้องเปิดผ่าน `https://` หรือ `localhost` เท่านั้น

### ตัวเลือกผ่าน URL

| URL | ผล |
| --- | --- |
| `?input=mouse` | ใช้เมาส์/คีย์บอร์ด (Development Mode) ไม่เปิดกล้อง |
| `?input=camera` | บังคับใช้กล้อง |
| `?debug=1` | เปิด Debug Overlay ตั้งแต่เริ่ม |
| `?speed=2` | เร่งเวลาเกม (ใช้ทดสอบ) |

ค่าเริ่มต้นคือ `auto`: ลองเปิดกล้อง ถ้าไม่ได้จะใช้เมาส์อัตโนมัติ

### เปิดแบบ Kiosk สำหรับงาน Event

```bash
google-chrome --kiosk --autoplay-policy=no-user-gesture-required --use-fake-ui-for-media-stream http://localhost:4173
```

`--autoplay-policy` ทำให้เสียงเล่นได้โดยไม่ต้องคลิกก่อน, `--use-fake-ui-for-media-stream` อนุญาตกล้องอัตโนมัติ

## ปุ่มลัด

| ปุ่ม | หน้าที่ |
| --- | --- |
| เมาส์ | ตำแหน่งมือ (คุมตะกร้า / เล็งค้อน) |
| คลิก (กดค้าง) | กำมือ (ทุบขโมย) |
| `Space` / `A` / `L` | ท่า 67 — สลับมือสูง-ต่ำ (A = มือซ้ายขึ้น, L = มือขวาขึ้น) |
| กด `F` ค้าง | บังคับหยุดนิ่ง (ปกติถ้าไม่ขยับเมาส์ก็นับว่านิ่ง) |
| `P` | จำลองผู้เล่นเข้า/ออกจากกล้อง (ทดสอบหยุดเกม 3 วิ / จบรอบ 10 วิ) |
| `` ` `` หรือ `F2` | เปิด/ปิด Debug Overlay (keypoints, ตำแหน่งมือ, gesture, ค่าที่ตรวจได้) |
| `N` | ข้ามไปขั้นถัดไป |
| `I` | สลับ กล้อง ↔ เมาส์ |
| `M` | เปิด/ปิดเสียง |
| `Shift+F` | เต็มจอ |
| `H` | ซ่อนกล่องช่วยเหลือโหมดเมาส์ |

## ปรับความยาก

ค่าทั้งหมด (เวลา คะแนน ความเร็ว ความถี่ศัตรู Threshold ของท่าทาง ขนาดวัตถุ ฯลฯ) อยู่ในไฟล์เดียว: [`src/config.ts`](src/config.ts)
ข้อความภาษาไทยและบทพากย์อยู่ใน `Texts` ในไฟล์เดียวกัน

## โครงสร้าง

```
src/
  config.ts                     Config ไฟล์เดียว
  main.ts                       เริ่มเกม + game loop + ปุ่มลัด
  game/
    GameManager.ts              GameStateMachine: Attract → Detect → M1 → M2 → M3 → Result
    GameSession.ts              ข้อมูลที่ส่งต่อระหว่างภารกิจ (ไข่, คะแนน, ลูกไดโน)
    ResultController.ts         หน้าสรุปผล
  missions/
    Mission01Controller.ts      Catch & Collect
    Mission02Controller.ts      Protect the Nest
    Mission03Controller.ts      Hatch a Friend (+ T-Rex)
  input/
    hand-input.ts, body-input.ts   โมดูลตรวจจับเดิมของโปรเจกต์ (MediaPipe) — ไม่ได้แก้
    CameraManager.ts            เปิด Webcam ครั้งเดียว แชร์ให้ทั้ง Hand/Pose + ภาพกระจกมุมจอ
    HandTrackingManager.ts      ล็อกผู้เล่น, map มือเข้าจอ, จับคู่ท่ามือกับข้อมือ
    GestureRecognizer.ts        EMA, Fist (2 เฟรม + cooldown), ท่า 67, Freeze
    MouseKeyboardSource.ts      Development Mode
    InputManager.ts             รวม input ทุกแหล่ง (Gameplay ไม่รู้ว่ามาจากไหน)
  scene/
    SceneManager.ts             Renderer, กล้อง, แสง, แปลงพิกัดจอ ↔ 3D
    Environment.ts              เกาะ: ป่า ต้นไม้ น้ำตก แม่น้ำ ภูเขาไฟ หน้าผา เมฆ
    CharacterManager.ts         ไดโน (หายใจ กะพริบตา เดิน กระโดด ดีใจ ตกใจ หลับ), ไข่, ตะกร้า, รัง, ค้อน
    Particles.ts                Particle แบบ Object Pool
  core/
    AnimationManager.ts         tween ตามเวลาเกม (หยุด/เร่งได้)
    AudioManager.ts             SFX สังเคราะห์ + เพลง + เสียงพากย์ไทย (TTS ชั่วคราว)
  ui/
    UIManager.ts, style.css     HUD/Overlay ตามภาพคอนเซปต์
    DebugOverlay.ts
```

## การตรวจจับท่าทาง

- **Player Tracking** (Pose): เลือกคนที่ตัวใหญ่สุดและใกล้กลางจอ แล้วล็อก Tracking ID ตลอดรอบ ไม่สลับไปจับคนอื่นขณะที่คนเดิมยังอยู่
- **Hand Position**: ใช้ข้อมือ/นิ้วชี้จาก Pose เทียบกับไหล่ normalize ด้วยความกว้างไหล่ แบบ Mirror + EMA 0.4
- **Open Palm / Fist**: จาก Hand Landmarker ที่จับคู่กับข้อมือของผู้เล่น — กำมือต้องเห็น ≥ 2 เฟรม, cooldown 300ms
- **ท่า 67**: ผลต่างระดับข้อมือซ้าย-ขวา > 0.25 × ความกว้างไหล่, cooldown 150ms
- **Freeze**: การเคลื่อนไหวของข้อมือ ข้อศอก ไหล่ ในหน้าต่าง 300ms + ช่วงผ่อนผัน 0.5 วินาที

## ขั้นต่อไป (ตามแผน)

4. เปลี่ยน Placeholder เป็นโมเดล 3D จริง (GLTF) — แก้ที่ `CharacterManager.ts` / `Environment.ts`
5. ใส่ไฟล์เสียงพากย์และ SFX จริง — ใส่ path ใน `VOICE_FILES` (`AudioManager.ts`)
6. ทดสอบกับเด็กจริง แล้วปรับค่าใน `config.ts` (เช่น `input.reachX`, `freeze.threshold`)
- ย้าย MediaPipe ไปทำงานใน Web Worker ถ้าเครื่องหน้างานช้า (`HandInput.ingest` / `BodyInput.ingest` รองรับผลจาก Worker อยู่แล้ว)
