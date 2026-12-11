# CLAUDE.md: อ่านไฟล์นี้ก่อนแก้โค้ด

DINO ISLAND: Egg Adventure เป็นเว็บเกม 3D สำหรับเด็ก (Three.js + TypeScript + Vite) ควบคุมด้วยมือ/ท่าทางผ่านเว็บแคม (MediaPipe)
เล่นต่อกัน 3 ภารกิจ ภารกิจละ 30 วินาที: เก็บไข่ → ปกป้องรัง → ฟักไข่ แล้วจบที่หน้าสรุปผล ไม่มี game over ทุกคนได้อย่างน้อย 1 ดาว

- แผนที่ไฟล์แบบละเอียด (โมเดล ฉาก เอฟเฟกต์ เสียง UI) และ roadmap: **[docs/ROADMAP.md](docs/ROADMAP.md)**
- วิธีติดตั้ง/รัน ปุ่มลัด และการแก้ปัญหากล้อง: [README.md](README.md)
- `@mediapipe/tasks-vision` ล็อกไว้ที่เวอร์ชัน **1.2.3** (โมดูลตรวจจับเดิมทดสอบกับเวอร์ชันนี้) อย่าอัปเกรดเอง

## คำสั่ง

```bash
npm install
npm run setup:assets   # MediaPipe wasm + โมเดลมือ/ร่างกาย → public/mediapipe, public/models (ต้องรันครั้งแรก)
npm run dev            # http://localhost:5173
npm run typecheck      # ต้องผ่านก่อน commit ทุกครั้ง (ยังไม่มี unit test)
npm run build
```

ทดสอบโดยไม่ใช้กล้อง: `http://localhost:5173/?input=mouse` (`P` = ผู้เล่นเข้า, กดเมาส์ค้าง/`U` = ยกแขนเริ่มเกม, `N` = ข้ามขั้น, `` ` `` = Debug, `?speed=2` = เร่งเวลา)
ใน console มี `window.__dino = { game, input, scene, Config }` ไว้ตรวจสถานะ (เช่น `__dino.game.state`, `__dino.game.mission`)

## สถาปัตยกรรม (การไหลของข้อมูลในหนึ่งเฟรม)

```
main.ts (game loop)
  └─ InputManager.update()        Source → RawFrame → GestureRecognizer → GestureState
  └─ GameManager.update(dt, state) State machine: attract → detect → tutorial → countdown → play → outro → result
       └─ MissionXXController.update(dt, state, playing)
  └─ Particles / SceneManager.update + render
```

- Source มี 3 แบบ: กล้อง (`HandTrackingManager`), เมาส์/คีย์บอร์ด (`MouseKeyboardSource`), บอทสาธิตหน้าแรก (`demoInput()` ของแต่ละด่าน)
- **Gameplay ไม่รู้ว่า input มาจากไหน** ทุกด่านอ่านแค่ `GestureState` (`src/input/types.ts`)
  ส่วน `raw.source` (`"camera" | "mouse"`, ไม่ระบุ = บอทสาธิต) ใช้เฉพาะตอนที่ต้องแยกพฤติกรรมจริง ๆ เช่นการทุบในภารกิจ 2
- พิกัดมือเป็นสัดส่วนจอ 0..1 กลับซ้ายขวาแบบกระจกแล้ว (0 = ซ้ายจอ) `hands[0]` = มือซ้าย, `hands[1]` = มือขวา
- ข้อมูลที่ส่งต่อระหว่างด่าน (ไข่ที่รับได้ ไข่ในรัง คะแนน) อยู่ใน `GameSession`
- **ตัวเลขทุกอย่างอยู่ใน `src/config.ts`** ข้อความภาษาไทยและบทพากย์อยู่ใน `Texts` ไฟล์เดียวกัน ห้าม hard-code ตัวเลขปรับจูนหรือข้อความในไฟล์อื่น
- ทุกอย่างสร้างด้วยโค้ด ยังไม่มีไฟล์ asset (โมเดล = primitive, เสียง = WebAudio สังเคราะห์, พากย์ = TTS)

## อยากแก้อะไร → ไปดูตรงไหน

| อยากแก้ | เริ่มที่ | ดูต่อ / ระวัง |
| --- | --- | --- |
| ลำดับเกม, หยุดเมื่อผู้เล่นหาย, เริ่มเกมด้วยการยกแขน | `src/game/GameManager.ts` | `Config.flow`, `ui.setState()` |
| กติกาด่าน 1 เก็บไข่ (ตะกร้า ไข่ ลาวา) | `src/missions/Mission01Controller.ts` | `Config.mission1`, `Config.eggs` |
| กติกาด่าน 2 ปกป้องรัง (ค้อน มือเดียว ทุบ) | `src/missions/Mission02Controller.ts` (`pickActiveHand()`, `detectSmash()`, `tryHit()`) | `Config.mission2` (`smashDrop`, `switchMargin` …) |
| กติกาด่าน 3 ฟักไข่ (ท่า 67, T-Rex, หยุดนิ่ง) | `src/missions/Mission03Controller.ts` | `Config.mission3`, `Config.input.alternate/freeze` |
| ฐานของทุกด่าน / บอทสาธิต | `src/missions/Mission.ts` | ทุกด่านต้องมี `onEnter/onExit/onUpdate/demoInput`, `botState()` |
| ข้อมูลส่งต่อระหว่างด่าน, การให้คะแนน | `src/game/GameSession.ts` | `Mission.score()` |
| หน้าสรุปผล | `src/game/ResultController.ts` | `Config.stars` |
| โมเดลตัวละคร/ไข่/ตะกร้า/รัง/ค้อน | `src/scene/CharacterManager.ts` | `src/scene/materials.ts`, `Config.visual` |
| ฉากเกาะ ท้องฟ้า | `src/scene/Environment.ts` | |
| แสง กล้อง หมอก แปลงพิกัดจอ ↔ 3D | `src/scene/SceneManager.ts` | ⚠️ `gameCam`, `screenToWorld()` |
| เอฟเฟกต์ particle | `src/scene/Particles.ts` | จุดเรียก `particles.emit()` ในไฟล์ภารกิจ |
| tween / delay ตามเวลาเกม | `src/core/AnimationManager.ts` | ใช้แทน `setTimeout` เสมอ |
| object pool และฟังก์ชันช่วย | `src/core/utils.ts` (`Pool`, `damp`, `clamp`, easing) | |
| เสียง SFX / เพลง / พากย์ | `src/core/AudioManager.ts` | `Config.audio`, `Texts`, `VOICE_FILES` |
| HUD, Tutorial, ป๊อปอัป, toast | `src/ui/UIManager.ts` | `index.html`, `src/ui/style.css` |
| Debug Overlay | `src/ui/DebugOverlay.ts` | |
| ปุ่มลัด, ปุ่มสลับกล้อง/เมาส์, เมนูเลือกกล้อง | `src/main.ts` | `index.html` |
| โหมดกล้อง ↔ เมาส์, เริ่ม/หยุดกล้อง | `src/input/InputManager.ts` | |
| เปิดกล้อง, เลือกกล้องหลายตัว | `src/input/CameraManager.ts` | `Config.input.camera`, `src/input/cameraErrors.ts` |
| ล็อกผู้เล่น, map มือเข้าจอ, ท่ายกแขน | `src/input/HandTrackingManager.ts` | `Config.input` (`reachX`, `zone` …) |
| กำมือ, ท่า 67, หยุดนิ่ง, smoothing | `src/input/GestureRecognizer.ts` | `Config.input.fist/alternate/freeze/emaAlpha` |
| โหมดเมาส์/คีย์บอร์ด | `src/input/MouseKeyboardSource.ts` | |
| รูปแบบข้อมูล input | `src/input/types.ts` | เพิ่ม field แบบ optional เพื่อไม่ให้ source อื่นพัง |

**เพิ่มภารกิจใหม่:** สร้างคลาสที่ `extends Mission` → ใส่ในอาร์เรย์ `missions` ของ `GameManager` → เพิ่ม `Texts.missions` และ `Config.missionN` → เพิ่มไอคอนคำแนะนำใน `UIManager.ts` และภาพเงาสอนท่าใน `style.css`

## กฎสำคัญ / กับดักที่เคยเจอ

1. **ห้ามแก้ `src/input/hand-input.ts` และ `src/input/body-input.ts`** เป็นโมดูลตรวจจับเดิมของโปรเจกต์ ให้ปรับพฤติกรรมใน `HandTrackingManager.ts` / `GestureRecognizer.ts` แทน
2. **`public/models/` และ `public/mediapipe/` ถูก `.gitignore`** (ของ MediaPipe สร้างจาก `setup:assets`) asset ของเกมให้ใส่ที่ `public/assets/{models,textures,audio}/`
3. **ห้ามย้าย `gameCam` ใน `SceneManager.ts` โดยไม่ทดสอบ** เพราะตำแหน่งมือ → ตำแหน่งในฉาก (`screenToWorld`) และ layout ของทุกด่านอิงกล้องนี้
4. **ถ้าเปลี่ยนโมเดลไดโน ต้องคง interface ของ `Dino` ไว้** (`root`, `inner`, `head`, `carry`, `walking`, `hop`, `worldHeight`, `setExpression()`, `update()`) ทุกด่านเรียกใช้ตรง ๆ
5. **ถ้าเพิ่ม field ใน `RawFrame` / `GestureState`** ต้องอัปเดตทุกจุดที่สร้างค่าเหล่านี้: `HandTrackingManager.read()`, `MouseKeyboardSource.read()`, `botState()` ใน `Mission.ts`, `GestureRecognizer.update()`
6. **ทุกด่านต้องทำงานได้ 3 แบบ:** กล้อง, เมาส์ (`?input=mouse`), และบอทสาธิตบนหน้าแรก (`demo = true`, `demoInput()`)
   ตอน `demo` ห้ามให้คะแนนจริง ห้ามเล่นเสียงพากย์ และห้ามแก้ `session`
7. **`playing = false`** ระหว่างสอนท่า/นับถอยหลัง: วัตถุขยับตามมือได้ แต่ห้ามเกิดศัตรูหรือได้คะแนน
8. **ใช้เวลาเกม (`dt`, `AnimationManager`) ไม่ใช้ `setTimeout`** เพราะเกมหยุดชั่วคราวและเร่งเวลา (`?speed=`) ได้
9. วัตถุที่เกิดบ่อยใช้ `Pool` (`src/core/utils.ts`) และ `prewarm()` ไว้ ไม่สร้างใหม่ทุกครั้ง วัตถุสำคัญต้องใหญ่อย่างน้อย 8% ของความกว้างจอ (`Config.visual`)
10. กล้องเปิดได้เฉพาะ `localhost` หรือ `https` ไม่ได้บน `http://<IP>` และในหน้าต่างเบราว์เซอร์ของแอป Claude กล้องจะถูกบล็อก ถ้าจะทดสอบกล้องให้ใช้ Chrome จริง และปิดโปรแกรมอื่นที่ใช้กล้องอยู่
11. คอมเมนต์และข้อความในเกมเป็นภาษาไทย ให้เขียนตามสไตล์เดิม

## เคล็ดลับทดสอบโหมดเมาส์

- เกมนับว่ามีผู้เล่นก็ต่อเมื่อคลิก หรือกด `U` / `P` ถ้าไม่ทำ เกมจะหยุดเพราะคิดว่าผู้เล่นหาย (เกิน 3 วิหยุด เกิน 10 วิกลับหน้าแรก)
- กดเมาส์ค้างอย่างน้อย 300 ms = กำมือ (ต้องเห็นกำมือต่อกัน 2 เฟรม คลิกสั้น ๆ อาจไม่ติด)
- `Space` / `A` / `L` = ท่า 67, กด `F` ค้าง = หยุดนิ่ง
- ปุ่มอื่น: `I` สลับกล้อง/เมาส์, `C` เปลี่ยนกล้อง, `M` ปิดเสียง, `H` ซ่อนกล่องช่วยเหลือ, `Shift+F` เต็มจอ
- Chromium แบบ headless (เช่น Playwright บน swiftshader) ได้แค่ราว 6 fps: ใช้ `?speed=2` ถึง `3` และกดเมาส์ค้างนานขึ้น

## ก่อนส่งงาน

- `npm run typecheck` ผ่าน
- เล่นผ่านด่านที่แก้ในโหมดเมาส์ (`?input=mouse`, กด `N` ข้ามไปด่านที่ต้องการ) และดูว่า console ไม่มี error
- ถ้าเพิ่มค่าปรับจูนใหม่ ให้ใส่ใน `config.ts` พร้อมคอมเมนต์ภาษาไทย และอัปเดต `docs/ROADMAP.md` / README ถ้าเปลี่ยนวิธีใช้งาน
