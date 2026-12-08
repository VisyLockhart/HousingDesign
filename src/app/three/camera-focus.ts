/**
 * 3D 檢視的鏡頭計算(純數學,不碰 three.js,方便測試):點家具時聚焦、拖曳與點擊的分辨。
 * 實際移動鏡頭在 house-scene.ts。
 */
import type { Vec3 } from './scene-plan';

export interface CameraView {
  position: Vec3;
  target: Vec3;
}

/** 聚焦時鏡頭和家具中心的最近距離(公尺);太近會穿進家具或看不出位置 */
export const MIN_FOCUS_DISTANCE = 1.6;
/** 家具外接球之外再留的空間(倍數) */
const FOCUS_MARGIN = 1.6;

/**
 * 聚焦到一件家具:鏡頭保持目前的觀看方向,目標移到家具中心,
 * 距離剛好讓家具的外接球(半徑 radius)放進畫面,至少 MIN_FOCUS_DISTANCE。
 * fov 是垂直視角(度);aspect 是寬 / 高,直向畫面(手機)以較窄的水平視角為準。
 */
export function focusView(
  current: CameraView,
  center: Vec3,
  radius: number,
  fov: number,
  aspect: number,
): CameraView {
  let dir = sub(current.position, current.target);
  const len = Math.hypot(...dir);
  // 鏡頭和目標重疊時,方向退回斜上方
  dir = len > 1e-6 ? scale(dir, 1 / len) : normalize([-0.45, 0.75, 0.55]);
  const halfV = ((fov * Math.PI) / 180) / 2;
  const halfH = Math.atan(Math.tan(halfV) * aspect);
  const half = Math.min(halfV, halfH);
  const dist = Math.max(MIN_FOCUS_DISTANCE, (Math.max(radius, 0) * FOCUS_MARGIN) / Math.sin(half));
  return { position: add(center, scale(dir, dist)), target: [...center] };
}

/** 按下到放開移動超過這個距離(像素)就當成拖曳,不算點選 */
export const CLICK_SLOP = 6;

export function isClick(down: { x: number; y: number }, up: { x: number; y: number }): boolean {
  return Math.hypot(up.x - down.x, up.y - down.y) <= CLICK_SLOP;
}

/** easeInOutCubic */
export function ease(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c < 0.5 ? 4 * c * c * c : 1 - (-2 * c + 2) ** 3 / 2;
}

/** 兩個視角之間的內插(0 = from、1 = to) */
export function lerpView(from: CameraView, to: CameraView, t: number): CameraView {
  return { position: lerp(from.position, to.position, t), target: lerp(from.target, to.target, t) };
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const normalize = (a: Vec3): Vec3 => scale(a, 1 / Math.hypot(...a));
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
