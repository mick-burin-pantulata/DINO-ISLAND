/**
 * heroMoves — ท่าเคลื่อนไหวของไดโนพระเอก (คีย์เฟรม) ใช้กับกระดูกใน HeroModel.ts
 * แก้ "จังหวะ/ท่า" ที่นี่ ส่วนขนาด ความสูงกระโดด และลำดับท่าดีใจอยู่ใน Config.visual.hero
 *
 * ค่า 0 ทุกช่อง = ท่ายืนตามไฟล์โมเดล · มุมเป็นเรเดียน · ระยะเป็นสัดส่วนของความสูงตัว
 * L = ข้างซ้ายของตัวละคร (ขวาจอ) · R = ข้างขวาของตัวละคร (ซ้ายจอ, ข้างที่สะพายกระเป๋า)
 */

/**
 * ช่องของท่า และสปริงที่ใช้ตามค่าเป้าหมาย [ความเร็ว (ครั้ง/วิ), ความหน่วง (1 = ไม่แกว่ง, น้อย = แกว่งเลยเป้า)]
 * ส่วนที่ไกลจากสะโพกช้ากว่าและแกว่งกว่า ปลายแขนจึงตามหลังลำตัวเอง
 */
export const CHANNELS = {
  // สะโพก: เลื่อนซ้ายขวา / ขึ้นลง (ติดลบ = ย่อเข่า) / หน้าหลัง · lean บวก = ก้มไปข้างหน้า · roll บวก = ข้างซ้ายสูง · twist บวก = หันไปทางซ้ายของตัว
  hipX: [3.2, 0.9], hipY: [8, 0.72], hipZ: [5, 0.85], lean: [6, 0.75], roll: [4.5, 0.75], twist: [4, 0.75],
  // อก (ทิศเดียวกับสะโพก)
  bend: [5, 0.68], side: [4, 0.68], turn: [3.4, 0.75],
  // หัว: nod บวก = ก้ม · tilt บวก = เอียงไปทางขวาของตัว · yaw บวก = หันซ้ายของตัว · jaw บวก = อ้าปาก
  nod: [4.4, 0.62], tilt: [3.4, 0.62], yaw: [2.8, 0.85], jaw: [7, 0.7],
  // แขน: lift = กางขึ้นข้างตัว · fwd = ยื่นไปข้างหน้า · swing บวก = แกว่งไปข้างหลัง · elbow/wrist = งอขึ้น · reach = พับศอกมาข้างหน้า
  liftL: [4.8, 0.62], fwdL: [4.8, 0.65], swingL: [4, 0.55], elbowL: [4.2, 0.52], reachL: [4.2, 0.6], wristL: [3.4, 0.42],
  liftR: [4.6, 0.62], fwdR: [4.6, 0.65], swingR: [3.8, 0.55], elbowR: [4, 0.52], reachR: [4, 0.6], wristR: [3.2, 0.42],
  // เท้า: step = ยกเท้า · toe บวก = จิกปลายเท้าลง
  stepL: [9, 0.9], stepR: [9, 0.9], toeL: [7, 0.8], toeR: [7, 0.8],
} satisfies Record<string, [number, number]>;

export type Channel = keyof typeof CHANNELS;
export type Pose = Partial<Record<Channel, number>>;

export interface Move {
  /** ความยาวท่า (วินาที) */
  sec: number;
  /** ช่วงที่ลอยจากพื้น [เริ่ม, ลงพื้น] และความสูงเทียบกับ Config.visual.hero.jumpHeight */
  air?: [number, number, number];
  /** ช่วงที่หลับตายิ้ม [เริ่ม, จบ] */
  smile?: [number, number];
  /** [วินาที, ท่า] ช่องที่ไม่ระบุในคีย์นั้นจะไหลผ่านไปหาคีย์ถัดไปที่ระบุ · ต้นและท้ายท่าต่อกับท่ายืนเอง */
  keys: [number, Pose][];
}

/** ท่ายืนของแต่ละอารมณ์ (มีการหายใจ ถ่ายน้ำหนัก และหันมองซ้อนทับอีกชั้น) */
export const STANCE: Record<"normal" | "happy" | "surprised", Pose> = {
  normal: { jaw: -0.1, liftL: -0.06, liftR: -0.06, elbowL: 0.06, elbowR: 0.06 },
  happy: { jaw: 0, nod: -0.05, bend: -0.04, liftL: 0.32, liftR: 0.3, elbowL: 0.3, elbowR: 0.3, wristL: 0.25, wristR: 0.25 },
  // เอนตัวหนี มือยกมากุมแก้ม
  surprised: {
    hipY: -0.022, hipZ: -0.02, lean: -0.1, bend: 0.06, nod: 0.02, jaw: 0.13,
    liftL: 0.85, fwdL: 0.12, elbowL: 0.7, wristL: 0.7,
    liftR: 0.85, fwdR: 0.12, elbowR: 0.7, wristR: 0.7,
  },
};

export const MOVES = {
  /** กระโดดชูสองแขน: ย่อเหวี่ยงแขนไปหลัง → ดีดตัว → ลอยหดขา → ลงพื้นย่อรับ */
  jump: {
    sec: 0.92,
    air: [0.25, 0.63, 1],
    smile: [0.3, 0.72],
    keys: [
      [0.13, { hipY: -0.05, hipZ: -0.012, lean: 0.2, bend: 0.1, nod: -0.06, jaw: -0.12, liftL: -0.3, liftR: -0.3, swingL: 0.55, swingR: 0.55, elbowL: 0, elbowR: 0, wristL: -0.15, wristR: -0.15 }],
      [0.24, { hipY: 0.012, hipZ: 0.004, lean: -0.05, bend: -0.1, nod: -0.16, toeL: 0.5, toeR: 0.5, stepL: 0, stepR: 0 }],
      [0.3, { liftL: 1, liftR: 1, swingL: 0, swingR: 0, elbowL: 0.25, elbowR: 0.25, jaw: 0.08 }],
      [0.42, { hipY: 0, stepL: 0.035, stepR: 0.05, toeL: 0.35, toeR: 0.3, nod: -0.12, bend: -0.12, liftL: 1.08, liftR: 1.08, elbowL: 0.35, elbowR: 0.35, wristL: 0.7, wristR: 0.7 }],
      [0.56, { hipY: 0.01, stepL: 0, stepR: 0, toeL: 0, toeR: 0, lean: 0.02, liftL: 1, liftR: 1 }],
      [0.68, { hipY: -0.052, hipZ: -0.008, lean: 0.14, bend: 0.1, nod: 0.12, jaw: 0, liftL: 0.35, liftR: 0.35, elbowL: 0.5, elbowR: 0.5, wristL: 0.1, wristR: 0.1 }],
      [0.82, { hipY: 0.004, lean: -0.02, bend: -0.03, nod: -0.04 }],
    ],
  },
  /** กระโดดชูกำปั้นข้างเดียว บิดตัวเล็กน้อย */
  punch: {
    sec: 0.96,
    air: [0.28, 0.65, 0.85],
    smile: [0.34, 0.7],
    keys: [
      [0.15, { hipX: -0.012, hipY: -0.052, lean: 0.17, roll: -0.05, twist: -0.12, bend: 0.12, turn: -0.18, nod: 0, tilt: 0.06, jaw: -0.12, liftL: -0.35, swingL: 0.35, elbowL: 0.55, wristL: 0, liftR: 0.1, elbowR: 0.5 }],
      [0.27, { hipX: 0, hipY: 0.012, lean: -0.05, roll: 0.05, twist: 0.08, bend: -0.1, turn: 0.14, nod: -0.18, stepL: 0, stepR: 0, toeL: 0.5, toeR: 0.45 }],
      [0.35, { liftL: 1.45, swingL: 0, elbowL: 0.2, jaw: 0.09 }],
      [0.45, { hipY: 0, stepL: 0.02, stepR: 0.06, toeL: 0.4, toeR: 0.45, tilt: -0.1, liftL: 1.35, elbowL: 0.25, wristL: 0.6, liftR: 0.1, elbowR: 0.7, wristR: 0.3 }],
      [0.58, { hipY: 0.01, stepL: 0, stepR: 0, toeL: 0, toeR: 0 }],
      [0.7, { hipY: -0.05, lean: 0.12, twist: 0, bend: 0.1, turn: 0, nod: 0.1, tilt: 0, jaw: 0.02, liftL: 0.7, elbowL: 0.5, liftR: 0.3 }],
      [0.84, { hipY: 0.004, lean: -0.02, bend: -0.03, nod: -0.04 }],
    ],
  },
  /** ยืนโบกมือให้ผู้เล่น ทิ้งน้ำหนักลงขาข้างหนึ่ง */
  wave: {
    sec: 2.1,
    smile: [0.5, 1.1],
    keys: [
      [0.14, { hipY: -0.018, liftL: 0.1, elbowL: 0.1 }],
      [0.34, { hipX: -0.026, hipY: -0.004, roll: -0.07, side: 0.1, tilt: 0.14, nod: -0.06, jaw: 0.04, liftL: 1.05, fwdL: 0.15, elbowL: 0.2, wristL: 0, liftR: 0, elbowR: 0.25, wristR: 0.1 }],
      [0.52, { elbowL: 0.95, wristL: 0.35 }],
      [0.74, { elbowL: 0.1, wristL: -0.15 }],
      [0.96, { elbowL: 0.95, wristL: 0.35, tilt: 0.1 }],
      [1.18, { elbowL: 0.1, wristL: -0.15 }],
      [1.4, { elbowL: 0.9, wristL: 0.35 }],
      [1.62, { hipX: -0.026, roll: -0.07, side: 0.1, tilt: 0.14, jaw: 0.04, liftL: 1, fwdL: 0.15, elbowL: 0.2, wristL: 0, liftR: 0, elbowR: 0.25 }],
    ],
  },
  /** สะดุ้ง: หดตัว → ผงะถอยหลังลอยนิดหนึ่ง → ค้างท่าตกใจ */
  startle: {
    sec: 0.55,
    air: [0.09, 0.29, 0.28],
    keys: [
      [0.06, { hipY: -0.035, bend: 0.1, nod: 0.08, jaw: -0.1 }],
      [0.17, { hipY: 0.01, hipZ: -0.035, lean: -0.2, bend: -0.12, nod: -0.14, jaw: 0.24, liftL: 1.15, liftR: 1.15, fwdL: 0.1, fwdR: 0.1, elbowL: 0.5, elbowR: 0.5, wristL: 0.6, wristR: 0.6, toeL: 0.3, toeR: 0.3 }],
      [0.33, { hipY: -0.045, hipZ: -0.03, lean: -0.08, jaw: 0.2, toeL: 0, toeR: 0 }],
    ],
  },
} satisfies Record<string, Move>;

export type MoveName = keyof typeof MOVES;

/** เส้นโค้งของช่องเดียว: ลื่นผ่านทุกคีย์ และไม่เลยค่าคีย์ (monotone cubic) */
export class Track {
  private readonly m: number[];
  constructor(private readonly t: number[], private readonly v: number[]) {
    const n = t.length, d = t.slice(1).map((x, i) => (v[i + 1] - v[i]) / Math.max(1e-6, x - t[i]));
    this.m = v.map((_, i) => (i === 0 || i === n - 1 || d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  }
  at(x: number) {
    const { t, v, m } = this;
    if (x <= t[0]) return v[0];
    let i = 1;
    while (i < t.length && x > t[i]) i++;
    if (i === t.length) return v[i - 1];
    const h = t[i] - t[i - 1], u = (x - t[i - 1]) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * v[i - 1] + (u3 - 2 * u2 + u) * h * m[i - 1] + (3 * u2 - 2 * u3) * v[i] + (u3 - u2) * h * m[i];
  }
}

/** แปลงคีย์ของท่าเป็นเส้นโค้งรายช่อง โดยเริ่มและจบที่ท่ายืน `base` */
export function buildTracks(move: Move, base: Pose) {
  const out = new Map<Channel, Track>();
  for (const ch of Object.keys(CHANNELS) as Channel[]) {
    const keys = move.keys.filter(([, p]) => p[ch] !== undefined);
    if (!keys.length) continue;
    const rest = base[ch] ?? 0;
    out.set(ch, new Track([0, ...keys.map(([t]) => t), move.sec], [rest, ...keys.map(([, p]) => p[ch]!), rest]));
  }
  return out;
}
