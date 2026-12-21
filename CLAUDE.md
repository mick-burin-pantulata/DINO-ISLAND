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
- **กล้อง: MediaPipe รันใน Web Worker** (worker ร่างกาย 1 ตัว, worker มือ 1 ตัว) `HandTrackingManager.pump()` ส่งภาพใหม่จากกล้องไปเฉพาะตอน worker ว่าง
  ผลจึงมาไม่ตรงกับเฟรมภาพ (ร่างกายราว 15–30 ครั้ง/วิ แล้วแต่เครื่อง) `RawFrame.sample` บอกว่าเฟรมนี้มีผลใหม่ไหม และ `GestureRecognizer` เดาตำแหน่งมือระหว่างรอ
  ถ้าใช้ worker ไม่ได้ จะรันบน main thread แทน (ช้ากว่ามาก) บังคับด้วย `?worker=0`
- ตัวจับท่ามือ (กำ/แบ) ทำงานเฉพาะด่านที่ `Mission.needsHandShape` ไม่เป็น `null` (ตอนนี้มีแค่ภารกิจ 2) และดูเฉพาะกรอบรอบมือข้างนั้น
- **Gameplay ไม่รู้ว่า input มาจากไหน** ทุกด่านอ่านแค่ `GestureState` (`src/input/types.ts`)
  ส่วน `raw.source` (`"camera" | "mouse"`, ไม่ระบุ = บอทสาธิต) ใช้เฉพาะตอนที่ต้องแยกพฤติกรรมจริง ๆ เช่นการทุบในภารกิจ 2
- พิกัดมือเป็นสัดส่วนจอ 0..1 กลับซ้ายขวาแบบกระจกแล้ว (0 = ซ้ายจอ) `hands[0]` = มือซ้าย, `hands[1]` = มือขวา
- ข้อมูลที่ส่งต่อระหว่างด่าน (ไข่ที่รับได้ ไข่ในรัง คะแนน) อยู่ใน `GameSession`
- **ตัวเลขทุกอย่างอยู่ใน `src/config.ts`** ข้อความภาษาไทยและบทพากย์อยู่ใน `Texts` ไฟล์เดียวกัน ห้าม hard-code ตัวเลขปรับจูนหรือข้อความในไฟล์อื่น
- เกือบทุกอย่างสร้างด้วยโค้ด ไฟล์ asset มี ไดโนพระเอก, T-Rex, ไดโนขโมย (`public/assets/models/{hero,trex,thief}.glb`) และภาพฉากหลัง ตะกร้า รัง ไข่ 3 แบบ ลูกไดโน 9 พันธุ์ (`public/assets/textures/{bg_waterfall_valley.jpg,basket.png,nest.png,egg_*.png,baby_*.webp}`) ที่เหลือสร้างด้วยโค้ด (โมเดล = primitive, เสียง = WebAudio สังเคราะห์, พากย์ = TTS)

## อยากแก้อะไร → ไปดูตรงไหน

| อยากแก้ | เริ่มที่ | ดูต่อ / ระวัง |
| --- | --- | --- |
| ลำดับเกม, หยุดเมื่อผู้เล่นหาย, เริ่มเกมด้วยการยกแขน | `src/game/GameManager.ts` | `Config.flow`, `ui.setState()` |
| กติกาด่าน 1 เก็บไข่ (ตะกร้า ไข่ ลาวา) | `src/missions/Mission01Controller.ts` | `Config.mission1`, `Config.eggs` |
| กติกาด่าน 2 ปกป้องรัง (ค้อน มือเดียว ทุบ ตัวบอกเป้า) | `src/missions/Mission02Controller.ts` (`pickActiveHand()`, `pickTarget()`, `detectSmash()`, `hit()`) | `Config.mission2` (`smashDrop`, `switchMargin`, `aim` …) · ตัวบอกเป้า `AimMarker` ใน `CharacterManager.ts` |
| กติกาด่าน 3 ฟักไข่ (ท่า 67, T-Rex, หยุดนิ่ง) | `src/missions/Mission03Controller.ts` | `Config.mission3`, `Config.input.alternate/freeze` · ไข่แตกแล้วใบต่อไปขึ้นมารับจังหวะทันที (`hatch()` → `nextEgg()`) ห้ามใส่ช่วงรอ · ตำแหน่ง/การโยกของไข่ตั้งใน `placeEgg()` ที่เดียว |
| ออร่ารอบลูกไดโนที่ฟักแล้ว (แสงด้านหลัง = สีไข่, ชิ้นเล็กที่ลอยรอบตัว = พันธุ์) | `src/scene/babyAura.ts` (`BabyAura`, `emblemTex()`, `SHAPES`) · `showAura()` / `showAuraIn()` ใน `BabyModel.ts` | `Config.visual.babies.aura` (`size`, `colors`, `motes`, `pop`, `motif`, `groupReach`) · เป็นภาพอย่างเดียว ไม่มีผลกับคะแนนหรือกติกา · วาดหลังรังและลูกไดโนทุกตัวเสมอ และจางเองใกล้พื้น · เพิ่มพันธุ์ใหม่ต้องเพิ่ม `motif` ด้วย |
| ท่าประจำตัวและเสียงร้องของลูกไดโนแต่ละพันธุ์ | `src/scene/babyTricks.ts` (`TRICKS`), `showOff()` / `BabyPicture.perform()` ใน `BabyModel.ts` | `Config.mission3.trickEvery`, `Config.visual.babies.voice`, `Config.visual.fx.trick` · ชื่อพันธุ์ `Texts.babies`, `Config.mission3.nameAt` · ใช้ในภารกิจ 3 และหน้าสรุปผล · เพิ่มพันธุ์ใหม่ต้องเพิ่มท่าด้วย |
| ฐานของทุกด่าน / บอทสาธิต | `src/missions/Mission.ts` | ทุกด่านต้องมี `onEnter/onExit/onUpdate/demoInput`, `botState()` |
| ข้อมูลส่งต่อระหว่างด่าน, การให้คะแนน | `src/game/GameSession.ts` | `Mission.score()` |
| หน้าสรุปผล | `src/game/ResultController.ts` | `Config.stars` |
| โมเดลตัวละคร/ไข่/ตะกร้า/รัง/ค้อน | `src/scene/CharacterManager.ts` | `src/scene/materials.ts`, `Config.visual` |
| ภาพตะกร้า / รัง / ไข่ (PNG) | `src/scene/pictures.ts` (`pictureHolder()`, `LAYER`) + `createBasket()`, `createNest()`, `eggMaterial()` ใน `CharacterManager.ts` | `Config.visual.{basket,nest,eggs,holder}` · เปลี่ยนภาพตะกร้า/รังแล้วต้องวัด `mouth` / `lip` ใหม่ · ภาพไข่ฉายจากด้านหน้า ห้ามหมุนเกินราว 30 องศา · ตั้ง `renderOrder` ที่ mesh เท่านั้น ห้ามตั้งที่ Group (ลำดับชั้นจะพัง) · `url: ""` หรือโหลดไม่ได้ = แบบ 3D เดิม |
| ไข่ตกเข้าตะกร้า / กองไข่ในตะกร้า | `src/missions/Mission01Controller.ts` (`dropIn()`, `updatePile()`) | `Config.mission1.dropSec`, `pileEggSize` · ตำแหน่งไข่ในกอง `pileLayout()` ใน `pictures.ts` · ไข่ในรังใช้ `nestSpots()` |
| ลูกไดโนฟักออกจากไข่ (ภาพ), ฝาเปลือกกระเด็น, กลุ่มลูกไดโนทางซ้าย | `src/scene/BabyModel.ts` (`drawBabies()` เลือกพันธุ์) + `hatch()`, `showInShell()`, `joinGroup()` ใน `Mission03Controller.ts` | `Config.visual.babies`, `Config.mission3.{showBabySec,riseSec,side,group}` · ไข่แบบไหนได้พันธุ์ไหนบ้าง: `babies.from` ไข่สีละ 3 พันธุ์ ในหนึ่งรอบไม่ซ้ำจนกว่าจะครบ (ขาว = พาราซอโรโลฟัสม่วง/สเตโกซอรัสชมพู/แองคิโลซอรัสเหลือง, จุดเขียว = แพคีเซฟาโลซอรัสส้ม/สไปโนซอรัสเขียวน้ำทะเล/คาร์โนทอรัสแดง, ทอง = ทีเร็กซ์/ไทรเซอราทอปส์ฟ้า/บรอนโตเขียว) `babies.lead` = พันธุ์ที่ใบแรกของรอบได้เสมอ (ทอง = ทีเร็กซ์) · เพิ่มพันธุ์: ภาพ 2 ใบ (ยืน + ในเปลือก) + `BabyKind`, `from`, `height`, `rim` · ภาพ `baby_<พันธุ์>_<ไข่>.webp` ทุกใบสูง 740 เปลือกกว้าง 400 อยู่กลางล่าง ความกว้างภาพต่างกันได้ (`pictureHeight`) · รอยร้าว \/\/\/ บนไข่ (`HatchEgg.draw()`), ขอบฝา และขอบเปลือกใช้แนวเดียวกันคือ `babies.rim` ของแต่ละพันธุ์ (`crackLine()`) เปลี่ยนภาพแล้วต้องวัดใหม่ · ความหนา/สีรอยร้าว `Config.visual.crack` · เป็นแผ่นภาพ ห้ามหมุนรอบแกนตั้ง ใช้ `faceLeft()` แทน · พันธุ์ที่ภาพไม่ครบจะไม่ถูกเลือก ถ้าขาดหมดทั้งสี = ลูกไดโน 3D เดิม |
| ท่าเคลื่อนไหวของไดโนพระเอก (กระโดด ชูกำปั้น โบกมือ สะดุ้ง ท่ายืนแต่ละอารมณ์) | `src/scene/heroMoves.ts` (คีย์เฟรม `MOVES`, ท่ายืน `STANCE`, สปริงของแต่ละข้อ `CHANNELS`) | `Config.visual.hero` (`cheerMoves` = ลำดับท่าดีใจ, `cheerSec`, `jumpHeight`, `idleAmount`, `inertia`, `tail`) · ค่า 0 = ท่ายืนในไฟล์ · อย่าใช้ `fwd`/`reach` เกินราว 0.3 ด้านในมือในภาพเป็นสีดำ |
| โมเดลไดโนพระเอก (GLB), หันมอง, หายใจ, กะพริบตา, เท้าติดพื้น | `src/scene/HeroModel.ts` (`createHero()`) | กระดูก `Hips/Chest/Head/Jaw/Crest`, `Tail1–3`, `Arm/Fore/Hand` และ `Leg/Shin/Foot` (ลงท้าย `L`/`R`) เปลือกตา `LidL/LidR` เปลี่ยนไฟล์ต้องมีครบทุกชื่อ และกระดูกต้องไม่มีมุมหมุนตั้งต้น · ใช้ในภารกิจ 1, 2 และหน้าสรุปผล · สั่งแค่ `setExpression()`, `lookX`, `reset()` ตอนเข้าด่าน (กระโดดเอง ไม่ต้องตั้ง `hop`) · โหลดไม่ได้จะใช้ `Dino` แทน |
| โมเดล T-Rex (GLB), ท่าหลับ/คำราม/จ้อง | `src/scene/TrexModel.ts` | `Config.visual.trex` · กระดูก `Body/Head/Jaw/Tail` เปลือกตา `LidL/LidR` · โหลดไม่ได้จะใช้ `Dino` แทน |
| โมเดลไดโนขโมยไข่ (GLB), ท่าเดิน/มึน/ถือไข่ | `src/scene/ThiefModel.ts` | `Config.visual.thief` · กระดูก `Body/Head/Tail/LegL/LegR/FootL/FootR` · หันด้วย `enter()`/`turnTo()` ไม่ใช่ `root.rotation` · โหลดไม่ได้จะใช้ `Dino` แทน |
| ฉากหลัง (ภาพวาดฉายลงพื้น 3D / ฉาก 3D สำรอง) | `src/scene/Environment.ts` (`paintedScene()`, `fitBackground()`) | `Config.visual.background` · `url: ""` = กลับไปใช้ฉาก 3D เดิม |
| เลื่อนฉากเล่นขึ้น/ลงทุกด่าน | `Config.visual.viewShift` (`shiftView()` ใน `SceneManager.ts`) | เลื่อนเฉพาะภาพ มุมกล้องไม่เปลี่ยน · เกิน 0.14 ขอบรังจะตกขอบล่าง |
| แสง กล้อง หมอก แปลงพิกัดจอ ↔ 3D | `src/scene/SceneManager.ts` | ⚠️ `gameCam`, `screenToWorld()` |
| ดาว / ประกายวิบวับ / วงแหวน (รับไข่ ทุบโดน ท่า 67 ฟักไข่ หน้าสรุปผล ดาวเหนือหัวขโมย) | `Config.visual.fx` | จำนวน ขนาด ระยะ สี แยกตามเหตุการณ์ · เรียกด้วย `particles.burst(Config.visual.fx.<ชื่อ>, pos, scale)` · รูปทรงวาดใน `fxTex()` ของ `src/scene/Particles.ts` · `behind: true` = ออกมาจากหลังตัวละคร ไม่บังหน้า · `gap` = เว้นช่องให้ตัวเลขคะแนน · ดาวหน้าสรุปผลเป็น SVG ใน `.star` ของ `style.css` ต้องแก้คู่กัน |
| ควัน / เศษเปลือกไข่ / คอนเฟตติ | `src/scene/Particles.ts` | จุดเรียก `particles.emit()` ในไฟล์ภารกิจ |
| tween / delay ตามเวลาเกม | `src/core/AnimationManager.ts` | ใช้แทน `setTimeout` เสมอ |
| object pool และฟังก์ชันช่วย | `src/core/utils.ts` (`Pool`, `damp`, `clamp`, easing) | |
| เสียง SFX / เพลง / พากย์ | `src/core/AudioManager.ts` | `Config.audio`, `Texts`, `VOICE_FILES` |
| แถบล่างจอ (คำแนะนำ ไข่ที่เก็บได้ ภาพกล้อง) | `Config.ui.footer` | ปิดอยู่ · ซ่อนด้วย class `no-footer` ใน `style.css` |
| HUD, Tutorial, ป๊อปอัป, toast | `src/ui/UIManager.ts` | `index.html`, `src/ui/style.css` |
| หน้าโหลดก่อนเข้าเกม | `index.html` (`#loading` + `<style>` ใน `<head>` + ข้อความ) | `src/ui/LoadingScreen.ts`, `Config.ui.loading` · CSS และข้อความต้องอยู่ใน `index.html` เท่านั้น ไม่งั้นขึ้นช้ากว่าหน้าเว็บดิบ · asset ที่โหลดผ่าน loader ของ Three.js นับเข้าแถบเอง |
| Debug Overlay | `src/ui/DebugOverlay.ts` | |
| ปุ่มลัด, ปุ่มสลับกล้อง/เมาส์, เมนูเลือกกล้อง | `src/main.ts` | `index.html` |
| โหมดกล้อง ↔ เมาส์, เริ่ม/หยุดกล้อง | `src/input/InputManager.ts` | |
| เปิดกล้อง, เลือกกล้องหลายตัว | `src/input/CameraManager.ts` | `Config.input.camera`, `src/input/cameraErrors.ts` |
| ล็อกผู้เล่น, map มือเข้าจอ, ท่ายกแขน, ส่งภาพให้ตัวตรวจจับ | `src/input/HandTrackingManager.ts` | `Config.input` (`reachX`, `zone` …), `pump()` |
| ตัวตรวจจับใน Web Worker, ความเร็วการจับท่าทาง | `src/input/DetectorWorker.ts` (ฝั่งเกม), `src/input/detector.worker.ts` (ใน worker) | `Config.input.detect` · `?worker=0` · `?delegate=gpu` / `cpu` |
| กำมือ, ท่า 67, หยุดนิ่ง, ความนิ่ง/ความไวของมือ | `src/input/GestureRecognizer.ts` | `Config.input.fist/alternate/freeze`, `handFollow`, `predictMs`, `holdMs` |
| โหมดเมาส์/คีย์บอร์ด | `src/input/MouseKeyboardSource.ts` | |
| รูปแบบข้อมูล input | `src/input/types.ts` | เพิ่ม field แบบ optional เพื่อไม่ให้ source อื่นพัง |

**เพิ่มภารกิจใหม่:** สร้างคลาสที่ `extends Mission` → ใส่ในอาร์เรย์ `missions` ของ `GameManager` → เพิ่ม `Texts.missions` และ `Config.missionN` → เพิ่มไอคอนคำแนะนำใน `UIManager.ts` และภาพเงาสอนท่าใน `style.css`

## กฎสำคัญ / กับดักที่เคยเจอ

1. **ห้ามแก้ `src/input/hand-input.ts` และ `src/input/body-input.ts`** เป็นโมดูลตรวจจับเดิมของโปรเจกต์ ให้ปรับพฤติกรรมใน `HandTrackingManager.ts` / `GestureRecognizer.ts` แทน
2. **`public/models/` และ `public/mediapipe/` ถูก `.gitignore`** (ของ MediaPipe สร้างจาก `setup:assets`) asset ของเกมให้ใส่ที่ `public/assets/{models,textures,audio}/`
3. **ห้ามย้าย `gameCam` ใน `SceneManager.ts` โดยไม่ทดสอบ** เพราะตำแหน่งมือ → ตำแหน่งในฉาก (`screenToWorld`) และ layout ของทุกด่านอิงกล้องนี้
4. **ถ้าเปลี่ยนโมเดลไดโน ต้องคง interface ของ `Dino` ไว้** (ยกเว้นพระเอก ใช้ interface `Hero` ใน `HeroModel.ts`) (`root`, `inner`, `head`, `carry`, `walking`, `hop`, `worldHeight`, `setExpression()`, `update()`) ทุกด่านเรียกใช้ตรง ๆ
5. **ถ้าเพิ่ม field ใน `RawFrame` / `GestureState`** ต้องอัปเดตทุกจุดที่สร้างค่าเหล่านี้: `HandTrackingManager.read()`, `MouseKeyboardSource.read()`, `botState()` ใน `Mission.ts`, `GestureRecognizer.update()`
6. **ทุกด่านต้องทำงานได้ 3 แบบ:** กล้อง, เมาส์ (`?input=mouse`), และบอทสาธิตบนหน้าแรก (`demo = true`, `demoInput()`)
   ตอน `demo` ห้ามให้คะแนนจริง ห้ามเล่นเสียงพากย์ และห้ามแก้ `session`
7. **`playing = false`** ระหว่างสอนท่า/นับถอยหลัง: วัตถุขยับตามมือได้ แต่ห้ามเกิดศัตรูหรือได้คะแนน
8. **ใช้เวลาเกม (`dt`, `AnimationManager`) ไม่ใช้ `setTimeout`** เพราะเกมหยุดชั่วคราวและเร่งเวลา (`?speed=`) ได้
9. วัตถุที่เกิดบ่อยใช้ `Pool` (`src/core/utils.ts`) และ `prewarm()` ไว้ ไม่สร้างใหม่ทุกครั้ง วัตถุสำคัญต้องใหญ่อย่างน้อย 8% ของความกว้างจอ (`Config.visual`)
10. กล้องเปิดได้เฉพาะ `localhost` หรือ `https` ไม่ได้บน `http://<IP>` และในหน้าต่างเบราว์เซอร์ของแอป Claude กล้องจะถูกบล็อก ถ้าจะทดสอบกล้องให้ใช้ Chrome จริง และปิดโปรแกรมอื่นที่ใช้กล้องอยู่
11. คอมเมนต์และข้อความในเกมเป็นภาษาไทย ให้เขียนตามสไตล์เดิม
12. **`video.currentTime` ของกล้องสดเปลี่ยนทุกเฟรมภาพ ใช้บอกว่ามีภาพใหม่ไม่ได้** ให้ใช้ `camera.latest` (`requestVideoFrameCallback`) แทน
13. **ตัวนับแบบ "เห็นติดกัน N ครั้ง" ให้นับเฉพาะผลใหม่จากกล้อง** (`raw.sample?.hands !== false`) ไม่งั้นผลเดียวที่อ่านซ้ำหลายเฟรมภาพจะถูกนับหลายครั้ง
14. **บน GPU อย่าเปลี่ยน `numPoses` / `numHands` ระหว่างเล่น** `setOptions()` จะสร้างโมเดลใหม่และค้างเป็นวินาที โหมดตามคนเดียว (`solo`) จึงเปิดเฉพาะตอนใช้ CPU

## เคล็ดลับทดสอบโหมดเมาส์

- เกมนับว่ามีผู้เล่นก็ต่อเมื่อคลิก หรือกด `U` / `P` ถ้าไม่ทำ เกมจะหยุดเพราะคิดว่าผู้เล่นหาย (เกิน 3 วิหยุด เกิน 10 วิกลับหน้าแรก)
- กดเมาส์ค้างอย่างน้อย 300 ms = กำมือ (ต้องเห็นกำมือต่อกัน 2 เฟรม คลิกสั้น ๆ อาจไม่ติด)
- `Space` / `A` / `L` = ท่า 67, กด `F` ค้าง = หยุดนิ่ง
- ปุ่มอื่น: `I` สลับกล้อง/เมาส์, `C` เปลี่ยนกล้อง, `M` ปิดเสียง, `H` เปิด/ปิดกล่องช่วยเหลือ (ปกติปิดไว้), `Shift+F` เต็มจอ
- Chromium แบบ headless (เช่น Playwright บน swiftshader) ได้แค่ราว 6 fps: ใช้ `?speed=2` ถึง `3` และกดเมาส์ค้างนานขึ้น

## ทดสอบความลื่นโหมดกล้อง

- กด `` ` `` ดูบรรทัดตัวตรวจจับ เช่น `ร่างกาย 30fps 17ms worker/GPU · มือ ปิด (ด่านนี้ไม่ใช้)` ถ้าขึ้น `main thread` แปลว่าใช้ worker ไม่ได้
- โน้ตบุ๊กที่มีการ์ดจอสองตัว Chrome มักใช้การ์ดจอออนบอร์ดเป็นค่าเริ่มต้น (`delegate: "auto"` จึงเลือก CPU) ตั้งให้ใช้การ์ดจอแยกได้ที่ Windows Settings → Display → Graphics → Chrome → High performance
- ทดสอบโดยไม่มีคนหน้ากล้อง: เปิด Chrome ด้วย `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream --use-file-for-fake-video-capture=<คลิป.mjpeg>`

## ก่อนส่งงาน

- `npm run typecheck` ผ่าน
- เล่นผ่านด่านที่แก้ในโหมดเมาส์ (`?input=mouse`, กด `N` ข้ามไปด่านที่ต้องการ) และดูว่า console ไม่มี error
- ถ้าเพิ่มค่าปรับจูนใหม่ ให้ใส่ใน `config.ts` พร้อมคอมเมนต์ภาษาไทย และอัปเดต `docs/ROADMAP.md` / README ถ้าเปลี่ยนวิธีใช้งาน
