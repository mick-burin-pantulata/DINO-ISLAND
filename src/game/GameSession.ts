/**
 * ข้อมูลของผู้เล่นหนึ่งรอบ ส่งต่อจากภารกิจหนึ่งไปอีกภารกิจจริง
 */
import { Config, type BabyKind, type EggType } from "../config";

export const gradeOf = (t: EggType) => Config.eggs.gradeOrder.indexOf(t);

/** ไข่ที่จะฟัก และลูกไดโนที่อยู่ข้างใน */
export interface Hatchling {
  egg: EggType;
  kind: BabyKind;
}

export class GameSession {
  score = 0;
  missionScores = [0, 0, 0];
  /** ไข่ทั้งหมดที่รับได้ใน Mission 1 */
  caught: EggType[] = [];
  /** ไข่ในรัง (ผลของ Mission 1 → ใช้ใน Mission 2 → ส่งต่อ Mission 3) */
  nestEggs: EggType[] = [];
  hatched: Hatchling[] = [];
  unhatched: Hatchling[] = [];
  thievesHit = 0;
  freezeSuccess = 0;

  add(points: number, mission: number) {
    this.score = Math.max(0, this.score + points);
    this.missionScores[mission] += points;
  }

  /** เลือกไข่ลงรัง: สูงสุด nestMax ใบ (เกรดสูงก่อน) และอย่างน้อย nestMin ใบ (เติมไข่ธรรมดา) */
  static pickNest(caught: EggType[]): EggType[] {
    const c = Config.mission1;
    const sorted = [...caught].sort((a, b) => gradeOf(b) - gradeOf(a)).slice(0, c.nestMax);
    while (sorted.length < c.nestMin) sorted.push("normal");
    return sorted;
  }

  get stars() {
    const s = Config.stars;
    return this.score >= s.threeStarScore ? 3 : this.score >= s.twoStarScore ? 2 : 1;
  }
}
