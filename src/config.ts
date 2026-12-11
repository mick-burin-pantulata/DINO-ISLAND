/**
 * Config.ts — ค่าปรับเกมทั้งหมดอยู่ที่ไฟล์นี้ไฟล์เดียว
 * เวลา (วินาที), คะแนน, ความเร็ว, ความยาก, Threshold ของการตรวจจับท่าทาง
 * ห้าม hardcode ค่าเหล่านี้กระจายในไฟล์อื่น
 */

export type EggType = "normal" | "spotted" | "gold";

export const Config = {
  // -------------------------------------------------------------------------
  // Game Flow
  // -------------------------------------------------------------------------
  flow: {
    /** ต้องยืนในโซนกี่วินาทีถึงเริ่มเกม */
    detectHoldSec: 2,
    /** ช่วงสอนท่า (ภาพเงาสาธิต + เสียงพากย์) */
    tutorialSec: 3,
    /** นับถอยหลัง 3-2-1 */
    countdownSec: 3,
    /** แสดงข้อความ "สำเร็จ!" หลังจบแต่ละภารกิจ */
    missionOutroSec: 1.6,
    /** หน้าสรุปผลแสดงกี่วินาทีก่อนกลับหน้า Attract */
    resultSec: 10,
    /** ผู้เล่นหายจากกล้องเกินกี่วินาทีให้หยุดเกมชั่วคราว */
    playerLostPauseSec: 3,
    /** ผู้เล่นหายจากกล้องเกินกี่วินาทีให้จบรอบ */
    playerLostResetSec: 10,
  },

  // -------------------------------------------------------------------------
  // คะแนนรวมและดาว
  // -------------------------------------------------------------------------
  stars: {
    /** ทุกคนได้อย่างน้อย 1 ดาวเมื่อเล่นจบ */
    twoStarScore: 50,
    threeStarScore: 90,
  },

  eggs: {
    points: { normal: 1, spotted: 3, gold: 10 } as Record<EggType, number>,
    /** โอกาสเกิด (รวมกัน = 1) */
    chance: { normal: 0.6, spotted: 0.25, gold: 0.15 } as Record<EggType, number>,
    /** ลำดับเกรด ต่ำ → สูง */
    gradeOrder: ["normal", "spotted", "gold"] as EggType[],
  },

  // -------------------------------------------------------------------------
  // Mission 01 — Catch & Collect
  // -------------------------------------------------------------------------
  mission1: {
    durationSec: 30,
    /** เวลาตกจากบนสุดถึงตะกร้า (ที่ความเร็ว 1x) */
    fallTimeSec: 3,
    spawnIntervalSec: 1,
    /** ทุก ๆ กี่คะแนนจะเพิ่มความเร็ว */
    speedUpEveryPoints: 10,
    speedUpStep: 0.05,
    maxSpeedMultiplier: 1.8,
    /** ช่วงท้ายเกมที่เป็น Egg Rain */
    eggRainLastSec: 8,
    eggRainIntervalSec: 0.4,
    comboCount: 5,
    comboBonus: 2,
    lavaIntervalMinSec: 4,
    lavaIntervalMaxSec: 5,
    lavaStunSec: 1.5,
    /** จำนวนไข่ที่เก็บลงรังได้ */
    nestMax: 6,
    nestMin: 3,
    /** ความเร็วที่ตะกร้าวิ่งตามมือ (ยิ่งมากยิ่งตามไว) */
    basketFollow: 14,
    /** ความกว้างของตะกร้าที่รับไข่ได้ เทียบกับความกว้างฉากเล่น */
    basketCatchWidth: 0.16,
  },

  // -------------------------------------------------------------------------
  // Mission 02 — Protect the Nest
  // -------------------------------------------------------------------------
  mission2: {
    durationSec: 30,
    /** เวลาเดินจากขอบฉากถึงรัง */
    walkTimeSec: 4,
    spawnIntervalStartSec: 2.5,
    spawnIntervalEndSec: 1.2,
    hitPoints: 2,
    /** ระยะโจมตีเผื่อจากขนาดตัวไดโน (0.3 = +30%) */
    hitRadiusPadding: 0.3,
    /** ไดโนขโมยที่กำลังวิ่งหนีมีไข่ ตีคืนได้ไหม */
    canRecoverStolenEgg: true,
    stolenRecoverPoints: 1,
    // --- ใช้มือข้างเดียว ---
    /** จะสลับไปใช้อีกมือ ต้องยกสูงกว่ามือปัจจุบันเกินเท่านี้ (สัดส่วนความสูงจอ) */
    switchMargin: 0.15,
    /** และต้องค้างไว้นานเท่านี้ */
    switchHoldSec: 0.5,
    // --- ท่าทุบ (กล้อง): กำมือ + ฟาดลง ---
    /** ระยะฟาดลงขั้นต่ำ (สัดส่วนความสูงจอ) ภายใน smashWindowSec */
    smashDrop: 0.12,
    smashWindowSec: 0.35,
    smashCooldownSec: 0.35,
    /** หลังทุบแล้ว ต้องยกมือขึ้นอย่างน้อยเท่านี้ (หรือแบมือ) ก่อนทุบครั้งต่อไป */
    rearmRise: 0.06,
    /** นับว่ายังกำมืออยู่ ถ้าเห็นกำมือภายในเวลานี้ (กล้องจับกำมือหลุดตอนมือเคลื่อนเร็ว) */
    fistGraceSec: 0.4,
  },

  // -------------------------------------------------------------------------
  // Mission 03 — Hatch a Friend
  // -------------------------------------------------------------------------
  mission3: {
    durationSec: 30,
    beatsToHatch: { normal: 8, spotted: 10, gold: 12 } as Record<EggType, number>,
    hatchPoints: 10,
    /** หน่วงหลังฟักก่อนไข่ใบต่อไปขึ้นมา */
    nextEggDelaySec: 1.2,
    trex: {
      wakeCountMin: 2,
      wakeCountMax: 3,
      /** ไม่ตื่นในช่วงแรกของด่าน */
      noWakeFirstSec: 5,
      /** ไม่ตื่นในช่วงท้ายของด่าน */
      noWakeLastSec: 3,
      warningSec: 1,
      awakeMinSec: 2,
      awakeMaxSec: 3,
      /** ช่วงผ่อนผันหลังลืมตา */
      graceSec: 0.5,
      penaltyBeats: 3,
      freezeBonus: 3,
    },
  },

  // -------------------------------------------------------------------------
  // Input / Gesture Recognition
  // -------------------------------------------------------------------------
  input: {
    /** "auto" = ลองเปิดกล้อง ถ้าไม่ได้ใช้เมาส์, "camera", "mouse" (เปลี่ยนได้ด้วย ?input=mouse) */
    mode: "auto" as "auto" | "camera" | "mouse",
    /** EMA smoothing ของตำแหน่งมือ (0..1 ยิ่งน้อยยิ่งนิ่ง) */
    emaAlpha: 0.4,
    /** มือเคลื่อนได้กว้างกี่เท่าของความกว้างไหล่ ถึงจะสุดขอบจอ (แกน x / y) */
    reachX: 3.2,
    reachY: 2.6,
    /** จุดกึ่งกลางแกน y ของมือ เทียบกับไหล่ (หน่วยความกว้างไหล่ บวก = ต่ำกว่าไหล่) */
    reachCenterY: 0.35,
    fist: {
      /** ต้องตรวจพบกำมือติดกันอย่างน้อยกี่เฟรม */
      minFrames: 2,
      cooldownMs: 300,
    },
    alternate: {
      /** ข้อมือซ้าย-ขวาต่างระดับกันเกินกี่เท่าของความกว้างไหล่ ถึงนับว่าสลับ */
      threshold: 0.25,
      cooldownMs: 150,
    },
    freeze: {
      windowMs: 300,
      /** ระยะเคลื่อนไหวสูงสุดใน window (หน่วยความกว้างไหล่) ที่ยังนับว่านิ่ง */
      threshold: 0.12,
    },
    /** จับคู่มือจาก Hand Landmarker เข้ากับข้อมือของ Pose ถ้าห่างไม่เกินนี้ (normalized) */
    handToWristMaxDist: 0.12,
    /** ท่าเริ่มเกม: ข้อมือทั้งสองข้างต้องสูงกว่าจมูกอย่างน้อยกี่เท่าของความกว้างไหล่ */
    startPose: { wristAboveNose: 0.15 },
    /** โซนยืนเล่น: ศูนย์กลางลำตัวต้องอยู่ในช่วง x นี้ และสูงอย่างน้อย minBodyHeight */
    zone: { minX: 0.25, maxX: 0.75, minBodyHeight: 0.25 },
    /** ให้คะแนนผู้เล่นตามขนาดตัวและการอยู่ใกล้กลางจอ */
    centerWeight: 1.5,
    camera: {
      width: 1280,
      height: 720,
      /** เลือกกล้องอัตโนมัติจากชื่อ (เช่น "Logitech") ใช้กับเครื่องหน้างานที่เสียบกล้องหลายตัว เว้นว่าง = ใช้ตัวที่เลือกไว้ล่าสุด/ค่าเริ่มต้น */
      preferLabel: "",
    },
    /** โหลดโมเดลจากเครื่องก่อน ถ้าไม่มีค่อยโหลดจากอินเทอร์เน็ต */
    wasmPath: "./mediapipe/wasm",
    wasmFallback: "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm",
    handModel: "./models/hand_landmarker.task",
    poseModel: "./models/pose_landmarker_lite.task",
    /** โหมดเมาส์: เมาส์ขยับเกินกี่ px ใน window ถึงนับว่าขยับตัว */
    mouseMotionPx: 25,
  },

  // -------------------------------------------------------------------------
  // ขนาดและฉาก
  // -------------------------------------------------------------------------
  visual: {
    /** วัตถุสำคัญต้องใหญ่อย่างน้อย 8% ของความกว้างจอ */
    minObjectScreenRatio: 0.08,
    eggScreenRatio: 0.085,
    dinoScreenRatio: 0.11,
    pixelRatioMax: 2,
    shadows: true,
    particlePoolSize: 320,
  },

  audio: {
    masterVolume: 0.7,
    /** เสียงพากย์: ใช้ไฟล์ถ้ามี ไม่งั้นใช้ Text-to-Speech ภาษาไทยของเบราว์เซอร์ */
    voiceLang: "th-TH",
    voiceRate: 1.0,
    voicePitch: 1.25,
  },

  debug: {
    /** เปิด Debug Overlay ตั้งแต่เริ่ม (หรือใช้ ?debug=1) */
    startVisible: false,
    toggleKey: "`",
  },
};

export type GameConfig = typeof Config;

/** ข้อความภาษาไทยสำหรับเสียงพากย์และ UI */
export const Texts = {
  title: "DINO ISLAND",
  subtitle: "Egg Adventure",
  attractPrompt: "มายืนตรงกลาง แล้วยกแขนสองข้างขึ้นเหนือหัว!",
  raiseArms: "ยกแขนสองข้างขึ้นเหนือหัวเลย!",
  detecting: "เก่งมาก! ค้างไว้นะ",
  mouseStartHint: "โหมดเมาส์: กดเมาส์ค้าง 2 วินาที = ยกแขน",
  paused: "กลับมายืนกลางจอนะ",
  missions: [
    {
      id: 1,
      label: "MISSION 01",
      name: "เก็บไข่ให้ทัน",
      hint: "แบมือสองข้าง แล้วเลื่อนตะกร้าไปรับไข่",
      voice: "แบมือสองข้าง แล้วเลื่อนตะกร้าไปรับไข่ ระวังก้อนลาวานะ",
    },
    {
      id: 2,
      label: "MISSION 02",
      name: "ปกป้องรังไข่",
      hint: "ใช้มือข้างเดียวเล็ง · กำมือแล้วฟาดลงเพื่อทุบขโมย",
      voice: "ใช้มือข้างเดียวเล็งไดโนขโมย แล้วกำมือฟาดลงแรง ๆ เลย",
    },
    {
      id: 3,
      label: "MISSION 03",
      name: "ฟักเพื่อนตัวน้อย",
      hint: "สลับมือสูง-ต่ำ ท่า 67 · หยุดนิ่งเมื่อ T-Rex ตื่น",
      voice: "หงายมือ สลับขึ้นลงเร็ว ๆ ถ้าทีเร็กซ์ตื่น ให้หยุดนิ่งนะ",
    },
  ],
  go: "เริ่ม!",
  missionClear: "เยี่ยมมาก!",
  freeze: "หยุดนิ่ง!",
  resultTitle: "เก่งมาก นักสำรวจตัวน้อย!",
  resultVoice: "เก่งมาก! ได้เพื่อนไดโนตัวใหม่แล้ว",
} as const;
