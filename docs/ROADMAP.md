# DINO ISLAND: Roadmap และแผนที่ไฟล์

เอกสารนี้บอกว่าอยากแก้อะไร (โมเดล ฉากหลัง เอฟเฟกต์ เสียง UI ความยาก) ต้องไปที่ไฟล์ไหน และควรทำอะไรก่อนหลัง

> **สถานะปัจจุบัน:** เกือบทุกอย่างในเกม **สร้างด้วยโค้ด** ไฟล์ asset จริงมี T-Rex ภารกิจ 3, ไดโนขโมย ภารกิจ 2 และภาพฉากหลัง
> - โมเดล 3D = ประกอบจาก primitive ของ Three.js (ทรงกลม กล่อง ฯลฯ)
> - เสียง SFX และเพลง = สังเคราะห์สดด้วย WebAudio
> - เสียงพากย์ = Text-to-Speech ภาษาไทยของเบราว์เซอร์ (ชั่วคราว)
> - ไอคอน UI = SVG ที่เขียนไว้ในโค้ด
>
> เราจึงเปลี่ยนเป็นไฟล์จริงได้ทีละชิ้น โดยไม่ต้องแก้ Gameplay

---

## 0. กติกากลาง (อ่านก่อนเริ่ม)

| เรื่อง | ทำอย่างไร |
| --- | --- |
| เก็บไฟล์ asset ไว้ที่ไหน | `public/assets/models/`, `public/assets/textures/`, `public/assets/audio/` ในโค้ดอ้างเป็น `./assets/...` |
| ⚠️ ห้ามใช้ `public/models/` | โฟลเดอร์นี้เป็นของโมเดล MediaPipe (มือ/ร่างกาย) และถูก `.gitignore` ไว้ ไฟล์ที่ใส่ไว้ตรงนั้นจะไม่ขึ้น Git |
| ขนาด/ตัวเลขทั้งหมด | `src/config.ts` (เวลา คะแนน ความเร็ว ขนาดวัตถุบนจอ ความไวท่าทาง เสียง) |
| ข้อความภาษาไทย + บทพากย์ | `Texts` ท้ายไฟล์ `src/config.ts` |
| ทดสอบเร็ว | `npm run dev` แล้วเปิด `http://localhost:5173/?input=mouse`: กด `N` ข้ามขั้น, `` ` `` เปิด Debug, `?speed=2` เร่งเวลา |
| ก่อน commit | `npm run typecheck` ต้องผ่าน |

---

## 1. โมเดล 3D (ตัวละคร และวัตถุในด่าน)

**ไฟล์หลัก: `src/scene/CharacterManager.ts`** (ไฟล์เดียวจบ)
วัสดุแบบ Vinyl Toy ที่ใช้ร่วมกันอยู่ใน `src/scene/materials.ts` (`toy()`, `matte()`, `unlit()`, `blobShadow()`)

| วัตถุ | ฟังก์ชัน / คลาสใน `CharacterManager.ts` | ใช้ที่ไหน |
| --- | --- | --- |
| ไดโนพระเอก (นักสำรวจใส่แว่นนักบิน) | ไฟล์ `public/assets/models/hero.glb` ผ่าน `src/scene/HeroModel.ts` (ขนาด/การหันมอง/ความสูงกระโดด: `Config.visual.hero` · คีย์เฟรมของท่า: `src/scene/heroMoves.ts`) ถ้าโหลดไม่ได้ใช้ `new Dino(DINO_STYLES.hero)` | ภารกิจ 1, 2, หน้าสรุปผล |
| ไดโนขโมย (ส้ม ใส่หน้ากาก) | ไฟล์ `public/assets/models/thief.glb` ผ่าน `src/scene/ThiefModel.ts` (ขนาด/จุดถือไข่/จังหวะก้าว: `Config.visual.thief`) ถ้าโหลดไม่ได้ใช้ `new Dino(DINO_STYLES.thief)` | ภารกิจ 2 |
| T-Rex | ไฟล์ `public/assets/models/trex.glb` ผ่าน `src/scene/TrexModel.ts` (ท่า/ขนาด: `Config.visual.trex`) ถ้าโหลดไม่ได้ใช้ `new Dino(DINO_STYLES.trex)` | ภารกิจ 3 |
| ลูกไดโนแบบ 3D (สำรอง ใช้เมื่อโหลดภาพไม่ได้) | `DINO_STYLES.babyNormal / babySpotted / babyGold`, เลือกด้วย `babyStyleFor()` | ภารกิจ 3, หน้าสรุปผล |
| ไข่ 3 เกรด | ภาพ `public/assets/textures/egg_{normal,spotted,gold}.png` หุ้มบนทรงไข่ 3D ผ่าน `eggGeometry()`, `eggMaterial()`, `createEgg()` (ที่อยู่ภาพ: `Config.visual.eggs`) ขาดภาพใดภาพหนึ่งใช้ไข่ที่วาดด้วยโค้ดทั้งหมด | ภารกิจ 1, 2, 3 |
| ไข่ฟัก (มีรอยร้าว) | `class HatchEgg` (`draw(progress)` วาดรอยร้าวหยัก \/\/\/ จากกลางไข่ออกสองข้าง แนวเดียวกับขอบเปลือกในภาพลูกไดโน: `crackLine()`, `Config.visual.babies.rim`, `Config.visual.crack`) | ภารกิจ 3, หน้าสรุปผล |
| ลูกไดโนในเปลือก / ฝาเปลือก / ลูกไดโนยืน | ภาพ `public/assets/textures/baby_*.webp` ผ่าน `src/scene/BabyModel.ts` (`drawBabies()`, `createHatchling()`, `createShellCap()`, `createBaby()`) ไข่สีไหนได้พันธุ์ไหน/ขนาด: `Config.visual.babies` | ภารกิจ 3, หน้าสรุปผล |
| ท่าประจำตัวลูกไดโน | `src/scene/babyTricks.ts` (`TRICKS`), `showOff()` ใน `src/scene/BabyModel.ts` | ภารกิจ 3, หน้าสรุปผล |
| ออร่าลูกไดโน | `src/scene/babyAura.ts` (แสงตามสีไข่ + โน้ต/ดอกไม้/เพชร/สายฟ้า/หยดน้ำ/หัวใจ/เปลวไฟ/เกล็ดหิมะ/ใบไม้ ตามพันธุ์), `Config.visual.babies.aura` | ภารกิจ 3, หน้าสรุปผล |
| ตะกร้า | ภาพ `public/assets/textures/basket.png` ผ่าน `createBasket()` → `pictureBasket()` (ขนาด/แนวปากตะกร้า: `Config.visual.basket`) ถ้าโหลดไม่ได้หรือ `url: ""` ใช้ตะกร้า 3D `toyBasket()` | ภารกิจ 1 |
| รัง | ภาพ `public/assets/textures/nest.png` ผ่าน `createNest()` (ขนาด/แนวขอบหน้า: `Config.visual.nest`) ถ้าโหลดไม่ได้หรือ `url: ""` ใช้รัง 3D เดิม · วางไข่ในรังด้วย `nestSpots()` | ภารกิจ 2, 3, หน้าสรุปผล |
| ค้อน | `createHammer()` (ต้องมี `userData.pivot` ไว้หมุนตอนทุบ) | ภารกิจ 2 |
| ตัวบอกเป้า (กรอบสี่เหลี่ยม 4 มุม) | `class AimMarker` (ความกว้างกรอบ: `Config.mission2.aim.frameWidth`) | ภารกิจ 2 |
| ก้อนลาวา | `createLavaRock()` | ภารกิจ 1 |
| ป้ายลอย (Zzz, !, ★) | `textSprite()` | ภารกิจ 2, 3 |

**สี / หน้าตาไดโนแบบเร็ว ๆ:** แก้ค่าใน `DINO_STYLES` (สีตัว ท้อง หนาม หมวก ผ้าพันคอ จุด มงกุฎ)
**สีหน้า (Expression):** `setExpression()` มีแบบ `normal | happy | sleep | surprised | angry | dizzy`
**ท่าทาง (Animation):** อยู่ใน `Dino.update()`: หายใจ กะพริบตา เดิน (`walking`) กระโดด (`hop`)
**ขนาดบนจอ:** `Config.visual.dinoScreenRatio`, `eggScreenRatio` ใน `config.ts`

### เปลี่ยนเป็นโมเดลจริง (GLTF/GLB)
1. วางไฟล์ `.glb` ที่ `public/assets/models/` (เช่น `dino_hero.glb`) ให้ย่อก่อน: ไม่เกิน ~30,000 faces, texture ไม่เกิน 2K, ไฟล์ไม่เกิน ~3 MB
2. ใช้ `GLTFLoader` จาก `three/examples/jsm/loaders/GLTFLoader.js` (มากับแพ็กเกจ `three` อยู่แล้ว ไม่ต้องติดตั้งเพิ่ม)
3. โหลดทุกไฟล์ล่วงหน้าก่อนเริ่มเกม ใส่ขั้น preload ใน `src/main.ts` ก่อนสร้าง `GameManager`
4. **คง interface เดิมของ `Dino` ไว้:** `root`, `inner`, `head`, `carry` (จุดถือไข่), `walking`, `hop`, `worldHeight`, `setExpression()`, `update(dt)`
   ภารกิจต่าง ๆ จะได้ไม่ต้องแก้เลย ส่วน animation clip ให้เล่นผ่าน `THREE.AnimationMixer` ใน `update()`
5. `createEgg` / `createBasket` / `createNest` / `createHammer` / `createLavaRock` ต้องคืนค่าเป็น `THREE.Group` ที่จุดศูนย์กลางอยู่ตำแหน่งเดิม (ฐานอยู่ที่ y=0) และตะกร้า/รังต้องมี `userData` ที่ด่านใช้วางไข่ (`catchY`, `bedY`, `topY`)

---

## 2. ฉากหลัง (เกาะ ท้องฟ้า แสง กล้อง)

**ไฟล์หลัก: `src/scene/Environment.ts`**

**ตอนนี้ใช้ภาพวาด** `public/assets/textures/bg_waterfall_valley.jpg` ฉายลงบนพื้น 3D (ตัวละครยืนบนหญ้าในภาพและมีเงาจริง)
เปลี่ยนภาพ: วางไฟล์ในโฟลเดอร์เดียวกัน (16:9, กว้าง 1920 px ขึ้นไป) แล้วแก้ `url` และ `horizon` (ขอบไกลของพื้นหญ้าอยู่ที่เท่าไรของความสูงภาพ) ใน `Config.visual.background`
ตั้ง `url: ""` = กลับไปใช้ฉาก 3D เดิมตามตารางนี้ (ใช้เป็นตัวสำรองเวลาโหลดภาพไม่ได้ด้วย)

| ส่วนของฉาก | เมธอดใน `Environment.ts` |
| --- | --- |
| ท้องฟ้าไล่สี (สีบน/กลาง/ล่าง) | `sky()` (แก้สีที่ uniforms `top`, `mid`, `bottom`) |
| พื้นหญ้า แม่น้ำ บ่อน้ำ | `ground()` |
| หน้าผา ภูเขา ภูเขาไฟ (+ควัน) | `backdrop()` |
| น้ำตก | `waterfall()` |
| ต้นไม้ / พุ่มไม้ / ก้อนหิน | `tree()`, `bush()`, `rock()`; ตำแหน่งต้นไม้ทั้งหมดอยู่ใน `trees()` |
| ของตกแต่ง | `props()` |
| เมฆ | `makeClouds()` |
| ใบไม้ลอย | `floatingLeaves()` |
| การเคลื่อนไหวของฉาก (ต้นไม้ไหว น้ำไหล ควัน เมฆ) | `update()` |

**ไฟล์ที่เกี่ยวข้อง: `src/scene/SceneManager.ts`**
- แสง: `HemisphereLight`, แสงอาทิตย์ `sun` (เงา), แสงเติม `fill` อยู่ใน `constructor`
- หมอก: `scene.fog`
- โทนภาพ: `toneMapping`, `toneMappingExposure`
- มุมกล้องตอนเล่น: `gameCam`; มุมกล้องหน้าแรก (Attract) และกล้องสั่น: `update()`, `addShake()`
- เปิด/ปิดเงา และความละเอียด: `Config.visual.shadows`, `pixelRatioMax` ใน `config.ts`

### เปลี่ยนเป็นฉากจริง
- **ทางง่าย:** ทำเกาะทั้งเกาะเป็นไฟล์ `.glb` เดียว แล้วโหลดใน `Environment` แทนการเรียก `ground()`, `backdrop()`, `trees()`, `props()`
  เก็บ `sky()` และ `update()` ไว้ใช้ทำแอนิเมชันน้ำ/เมฆต่อ
- **ภาพพื้นหลัง 2D:** ใช้ `scene.background = texture` ใน `SceneManager` แทนทรงกลมท้องฟ้าใน `sky()`
- ⚠️ อย่าย้าย `gameCam` โดยไม่ทดสอบ เพราะการแปลงตำแหน่งมือ → ตำแหน่งในฉาก (`screenToWorld`) อิงกล้องนี้

---

## 3. เอฟเฟกต์

**ไฟล์หลัก: `src/scene/Particles.ts`** (Particle แบบ Object Pool)
- **ดาว ประกายวิบวับ วงแหวน:** `particles.burst(สูตร, pos, scale)` สูตรของทุกเหตุการณ์อยู่ใน `Config.visual.fx` (จำนวน ขนาด ระยะ อายุ สี) รูปทรงวาดใน `fxTex()` ถ้าจะใช้ภาพ PNG ให้โหลด texture ที่นี่แทน
- **ควัน เปลือกไข่ คอนเฟตติ:** `particles.emit(kind, pos, opts)` ชนิด `"puff" | "shell" | "confetti" | "heart"` หน้าตาอยู่ใน `tex(kind)` การเคลื่อนที่ส่งผ่าน `EmitOpts`
- จำนวนสูงสุดบนจอ: `Config.visual.fx.poolSize` (ดาว/ประกาย) และ `Config.visual.particlePoolSize` (ที่เหลือ)

**จุดที่เรียกเอฟเฟกต์ (แก้ที่จุดเรียกถ้าอยากเปลี่ยนเฉพาะเหตุการณ์):**

| ไฟล์ | เอฟเฟกต์ที่ใช้ |
| --- | --- |
| `src/missions/Mission01Controller.ts` | `fx.catch` (รับไข่ แยกตามแบบไข่), `puff` + `fx.lava` (โดนลาวา), `puff` (ควันตะกร้าไหม้) |
| `src/missions/Mission02Controller.ts` | `fx.smash` + `puff` (ทุบโดน), ดาวเหนือหัวขโมยที่มึน (`fxSprite()`, `fx.dizzyStarSize`), `puff` (ทุบพลาด) + กล้องสั่น `addShake()` |
| `src/missions/Mission03Controller.ts` | `fx.beat` (ท่า 67 หนึ่งจังหวะ), `fx.hatch` + `shell` (ฟักสำเร็จ) |
| `src/game/GameManager.ts` | `confetti` (ผ่านภารกิจ) |
| `src/game/ResultController.ts` | `fx.land` (ลูกไดโนลงพื้น), `fx.resultStar` + `confetti` (ดาวคะแนนเด้งขึ้น) |
| (ยังไม่ถูกใช้) | `heart`: มี texture แล้ว พร้อมใช้ |

**เอฟเฟกต์บนจอ (HTML/CSS):** `src/ui/style.css` เช่น `@keyframes bump` (คะแนนเด้ง), `pop-in`, `floatUp` (ข้อความ +คะแนนลอย), `zoom` (ตัวเลขนับถอยหลัง), `float`, `cheer`
**ความเคลื่อนไหวของวัตถุ (tween):** `src/core/AnimationManager.ts`

---

## 4. เสียง

**ไฟล์หลัก: `src/core/AudioManager.ts`**

| ประเภท | ตอนนี้ | แก้ที่ |
| --- | --- | --- |
| SFX (23 เสียง) | สังเคราะห์สดใน `play(s)` | รายชื่ออยู่ใน `type Sfx`, เสียงแต่ละตัวอยู่ใน `switch` ของ `play()` |
| เสียงพากย์ | Text-to-Speech ไทย | ใส่ไฟล์ใน `VOICE_FILES` (มีแล้ว ใช้ไฟล์อัตโนมัติ) |
| เพลงประกอบ | มาริมบ้า procedural | `updateMusic()` (bpm 112, ช่วงท้ายด่านเร่งเป็น 132) |
| เปิด/ปิดเสียงทั้งเกม, ความดัง / ภาษาพากย์ | | `Config.audio` ใน `config.ts` (`enabled: false` = เริ่มแบบปิดเสียง) |
| ปิดเสียง | | `toggleMute()` (ปุ่ม `M`) |

**key ของเสียงพากย์** (ข้อความอยู่ใน `Texts` ของ `config.ts`):
`m1`, `m2`, `m3` (เปิดแต่ละภารกิจ), `raise` (ชวนยกแขนเริ่มเกม), `paused` (ผู้เล่นหายจากกล้อง), `freeze` (T-Rex ตื่น), `result` (หน้าสรุปผล)
ตัวอย่าง: `export const VOICE_FILES = { m1: "./assets/audio/vo_m1.mp3", ... }`

**SFX แยกตามจุดที่เล่น:**

| ไฟล์ | SFX |
| --- | --- |
| `Mission01Controller.ts` | `catch`, `catchSpotted`, `catchGold`, `combo`, `lava`, `burn` (`miss` มีเสียงแล้วแต่ยังไม่ถูกเรียกใช้) |
| `Mission02Controller.ts` | `hit`, `whiff`, `steal`, `catchSpotted` (ชิงไข่คืน) |
| `Mission03Controller.ts` | `beat`, `hatch`, `pop`, `warn`, `roar`, `freezeOk` |
| `GameManager.ts` | `detect`, `count`, `go`, `clear` |
| `ResultController.ts` | `tick`, `star`, `pop`, `cheer` |

⚠️ **ต้องเขียนโค้ดเพิ่มเล็กน้อย:** คอมเมนต์ในไฟล์พูดถึง `SFX_FILES` แต่ยังไม่มีจริง
ต้องเพิ่ม `SFX_FILES: Partial<Record<Sfx, string>>` แล้วให้ `play()` โหลด/เล่นไฟล์ (แนะนำ decode เป็น `AudioBuffer` ล่วงหน้า จะได้ไม่หน่วง) ถ้าไม่มีไฟล์ก็กลับไปใช้เสียงสังเคราะห์เหมือนเดิม
เพลงจริงก็ทำแบบเดียวกัน: ใส่ไฟล์ loop แทน `updateMusic()`

---

## 5. UI / HUD / ตัวหนังสือ

| อยากแก้ | ไฟล์ |
| --- | --- |
| โครง HTML ของ HUD (การ์ดภารกิจ, คะแนน, ถาดไข่, หน้า Tutorial, หน้าสรุป, ปุ่มมุมขวาบน) | `index.html` |
| หน้าโหลดก่อนเข้าเกม (ไข่โยก แถบโหลด ข้อความตอนเปิดไม่ขึ้น) | `index.html` (`#loading` และ `<style>` ใน `<head>`) ขยับแถบ/ปิดหน้าใน `src/ui/LoadingScreen.ts` สัดส่วนแถบ `Config.ui.loading` |
| สี ฟอนต์ ขนาด ตำแหน่ง แอนิเมชัน | `src/ui/style.css` (สีหลักอยู่ใน `:root`: `--green`, `--gold`, `--orange`, `--brown` ฯลฯ, ฟอนต์ Mitr) |
| พฤติกรรม HUD (ตัวจับเวลา คะแนน ป๊อปอัป เกจ หน้าหยุด) | `src/ui/UIManager.ts` |
| ไอคอนมือ/ลูกศร (SVG) | `ICONS` ใน `UIManager.ts` |
| ไอคอนการ์ดภารกิจ (🥚 🛡️ ✨) | `MISSION_ICON` ใน `UIManager.ts` |
| ภาพเงาสอนท่าทางในหน้า Tutorial | `silhouette()` ใน `UIManager.ts` + `@keyframes punch / slide / altL / altR` ใน `style.css` |
| ข้อความทั้งหมด (ชื่อด่าน คำแนะนำ บทพากย์) | `Texts` ใน `src/config.ts` |
| ฟอนต์ | import `@fontsource/mitr` ใน `src/main.ts` |
| Debug Overlay | `src/ui/DebugOverlay.ts` |

---

## 6. Gameplay และความยาก

| อยากแก้ | ไฟล์ |
| --- | --- |
| เวลา คะแนน ความถี่ศัตรู ความเร็ว ฯลฯ | `src/config.ts` → `flow`, `stars`, `eggs`, `mission1`, `mission2`, `mission3` |
| ลำดับเกม: หน้าแรก → ตรวจจับผู้เล่น → 3 ภารกิจ → สรุปผล | `src/game/GameManager.ts` |
| กติกาแต่ละด่าน | `src/missions/Mission01Controller.ts` (เก็บไข่), `Mission02Controller.ts` (ปกป้องรัง), `Mission03Controller.ts` (ฟักไข่ + T-Rex) |
| บอทเล่นสาธิตหน้าแรก | `demoInput()` ในไฟล์ภารกิจแต่ละไฟล์ |
| ข้อมูลที่ส่งต่อระหว่างด่าน (ไข่ คะแนน) | `src/game/GameSession.ts` |
| หน้าสรุปผล | `src/game/ResultController.ts` |

## 7. การควบคุม (กล้อง / ท่าทาง)

| อยากแก้ | ไฟล์ |
| --- | --- |
| ความไวท่าทาง (กำมือ ท่า 67 หยุดนิ่ง ระยะเอื้อมมือ) | `Config.input` ใน `config.ts` |
| ความไวการทุบภารกิจ 2 / การเลือกมือ / ระยะที่ขึ้นตัวบอกเป้า | `Config.mission2` (`smashDrop`, `smashWindowSec`, `switchMargin`, `aim` ฯลฯ) |
| เลือกกล้อง / ความละเอียดกล้อง | `src/input/CameraManager.ts`, `Config.input.camera` |
| ล็อกผู้เล่น / ท่ายกแขนเริ่มเกม / map มือเข้าจอ | `src/input/HandTrackingManager.ts` |
| แปลงข้อมูลดิบเป็นท่าทาง | `src/input/GestureRecognizer.ts` |
| ความนิ่ง / ความไวของมือบนจอ | `Config.input` (`handFollow`, `predictMs`, `holdMs`, `smoothing`) |
| ความเร็วการจับท่าทาง (Web Worker, GPU/CPU, จำนวนคน, กรอบรอบมือ) | `Config.input.detect`, `src/input/DetectorWorker.ts`, `src/input/detector.worker.ts` |
| สลับกล้อง ↔ เมาส์ | `src/input/InputManager.ts`, ปุ่มใน `src/main.ts` |
| โหมดเมาส์/คีย์บอร์ด | `src/input/MouseKeyboardSource.ts` |
| ข้อความ error กล้อง | `src/input/cameraErrors.ts` |
| ตัวตรวจจับ MediaPipe | `src/input/hand-input.ts`, `body-input.ts` (โมดูลเดิม ไม่ควรแก้) |

---

## 8. Roadmap (ลำดับแนะนำ)

### เฟส 1: เตรียมระบบ asset
- [ ] สร้างโฟลเดอร์ `public/assets/{models,textures,audio}`
- [x] ตัวโหลดโมเดลและภาพ (`models.ts`, `pictures.ts`) และหน้าโหลดก่อนเข้าเกม (`LoadingScreen.ts`)
- [ ] ตัวโหลดไฟล์เสียง
- [ ] เพิ่ม `SFX_FILES` ใน `AudioManager.ts` (ดูหัวข้อ 4)

### เฟส 2: ตัวละครและวัตถุ (`CharacterManager.ts`)
- [x] ไดโนพระเอก → GLB กระดูก 20 ชิ้น (ศอก ข้อมือ เข่า ข้อเท้า หาง 3 ท่อน) ท่าคีย์เฟรม + สปริง + เท้าติดพื้น: ยืนหายใจ กระโดด ชูกำปั้น โบกมือ สะดุ้ง หันมอง กะพริบตา (`HeroModel.ts`, `heroMoves.ts`)
- [x] T-Rex (หลับ / คำราม / จ้องหาคนขยับ)
- [x] ไดโนขโมย (เดิน / ขโมยไข่ / มึน)
- [x] ลูกไดโน 9 พันธุ์ ไข่สีละ 3 พันธุ์ ไม่ซ้ำในรอบเดียวกันจนกว่าจะครบ (ใช้ภาพ `baby_*.webp`)
- [x] ไข่ 3 เกรด, ตะกร้า, รัง (ใช้ภาพ PNG)
- [x] ไข่ฟัก (รอยร้าวหยักลามตามจังหวะ ตรงกับขอบเปลือกที่แตก)
- [ ] ค้อน, ก้อนลาวา
- ทดสอบ: เล่นครบ 3 ด่านในโหมดเมาส์ แล้วเช็กว่าขนาดบนจอยังพอดี (ไข่/ไดโนต้องเห็นชัด ≥ 8% ของจอ)

### เฟส 3: ฉากหลัง (`Environment.ts`, `SceneManager.ts`)
- [ ] เกาะ (GLB เดียว หรือแยกชิ้น) / ภาพท้องฟ้า
- [ ] ปรับแสง เงา หมอก ให้เข้ากับโมเดลใหม่
- ทดสอบ: FPS บนเครื่องหน้างาน (กด `` ` `` ดู) ถ้าช้า เกมจะลดความละเอียดแล้วปิดเงาเอง (`autoQualityFps`) และเช็กว่าเบราว์เซอร์ใช้การ์ดจอแยกอยู่ (Windows: Settings → Display → Graphics → Chrome → High performance)

### เฟส 4: เอฟเฟกต์ (`Particles.ts`, `style.css`)
- [x] ดาวและประกายแบบของเล่นเงา ทุบโดน / รับไข่ / ฟักไข่ ใหญ่และชัดขึ้น (`Config.visual.fx`)
- [x] ภารกิจ 3 ฟักต่อเนื่อง: ไข่แตกแล้วท่า 67 นับกับใบต่อไปทันที
- [x] ลูกไดโนมีออร่าตามสีไข่ ชิ้นลอยรอบตัวตามพันธุ์ (`Config.visual.babies.aura`) และท่าประจำตัวแยกทุกพันธุ์ (`src/scene/babyTricks.ts`)
- [ ] texture จริงของควัน เปลือกไข่ คอนเฟตติ หัวใจ
- [ ] เอฟเฟกต์ผ่านด่านให้ใหญ่ขึ้น

### เฟส 5: เสียง (`AudioManager.ts`)
- [ ] อัดเสียงพากย์ไทย 7 ไฟล์ (`m1 m2 m3 raise paused freeze result`) → `VOICE_FILES`
- [ ] SFX จริง 24 ไฟล์ตามรายชื่อ `Sfx` → `SFX_FILES`
- [ ] เพลงประกอบ loop (ปกติ / เร่งช่วงท้ายด่าน)

### เฟส 6: UI (`index.html`, `style.css`, `UIManager.ts`)
- [ ] ไอคอน/ภาพเงาสอนท่าทางแบบวาดจริง (PNG/SVG)
- [ ] โลโก้ DINO ISLAND, การ์ดภารกิจ, หน้าสรุปผลตามงานดีไซน์

### เฟส 7: ทดสอบหน้างาน
- [ ] ทดสอบกับเด็กจริง แล้วปรับ `config.ts` (`input.reachX`, `freeze.threshold`, `mission2.smashDrop` ฯลฯ)
- [ ] `npm run build` แล้วเปิดแบบ Kiosk (ดู README)
- [x] ย้าย MediaPipe ไป Web Worker (`detector.worker.ts`) ภาพเกมไม่ต้องรอตัวตรวจจับแล้ว
- [ ] ลองเล่นหน้ากล้องจริงบนเครื่องหน้างาน กด `` ` `` ดูว่าตัวตรวจจับขึ้น `worker` และได้ราว 15 ครั้ง/วิขึ้นไป
