export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
export const randInt = (lo: number, hi: number) => Math.floor(rand(lo, hi + 1));
export const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
/** ค่อย ๆ เข้าหาเป้าหมายแบบไม่ขึ้นกับ frame rate */
export const damp = (cur: number, target: number, lambda: number, dt: number) =>
  lerp(cur, target, 1 - Math.exp(-lambda * dt));

export const easeOutBack = (t: number) => {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;
export const easeOutElastic = (t: number) => {
  if (t === 0 || t === 1) return t;
  return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
};

/** Object Pool ทั่วไป ใช้กับไข่ ศัตรู Particle ฯลฯ */
export class Pool<T> {
  private free: T[] = [];
  readonly active = new Set<T>();
  constructor(private factory: () => T, private onAcquire?: (o: T) => void, private onRelease?: (o: T) => void) {}
  prewarm(n: number) {
    for (let i = 0; i < n; i++) this.free.push(this.factory());
    return this;
  }
  acquire(): T {
    const o = this.free.pop() ?? this.factory();
    this.active.add(o);
    this.onAcquire?.(o);
    return o;
  }
  release(o: T) {
    if (!this.active.delete(o)) return;
    this.onRelease?.(o);
    this.free.push(o);
  }
  releaseAll() {
    for (const o of [...this.active]) this.release(o);
  }
  get size() { return this.active.size + this.free.length; }
}

/** ตัวส่ง event แบบง่าย */
export class Emitter<E extends Record<string, (...a: any[]) => void>> {
  private map = new Map<keyof E, Set<E[keyof E]>>();
  on<K extends keyof E>(k: K, fn: E[K]) {
    if (!this.map.has(k)) this.map.set(k, new Set());
    this.map.get(k)!.add(fn);
    return () => this.map.get(k)!.delete(fn);
  }
  emit<K extends keyof E>(k: K, ...args: Parameters<E[K]>) {
    this.map.get(k)?.forEach((fn) => (fn as (...a: unknown[]) => void)(...args));
  }
}

export const urlParams = new URLSearchParams(location.search);
