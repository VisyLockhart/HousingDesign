/**
 * 3D 檢視的漫遊(第一人稱自由飛行)計算:純數學,不碰 three.js,方便測試。
 * 鏡頭以位置加朝向表示;朝向用 yaw(繞垂直軸)與 pitch(仰角)。
 * 座標是 three 的:y 朝上,yaw = 0 時看向 -z。實際移動鏡頭在 house-scene.ts。
 */
import type { CameraView } from './camera-focus';
import type { Vec3 } from './scene-plan';

/** 基本移動速度(公尺 / 秒),乘上倍率 */
export const WALK_SPEED = 3;
/** 滑鼠每移動 1 像素轉的角度(弧度) */
export const LOOK_SENSITIVITY = 0.0022;
/** 仰角上下限:接近正上、正下時方向不穩 */
export const MAX_PITCH = (85 * Math.PI) / 180;
/** 速度倍率的範圍與滾輪每一格的倍數 */
export const MIN_SPEED = 0.25;
export const MAX_SPEED = 8;
const SPEED_STEP = 1.25;
/** 切回環繞時,環繞中心放在鏡頭前方幾公尺 */
export const ORBIT_AHEAD = 3;

export type WalkKey = 'forward' | 'back' | 'left' | 'right' | 'up' | 'down';

/** 鍵盤的實體按鍵(KeyboardEvent.code)→ 移動方向;不是移動鍵回 null */
export function walkKey(code: string): WalkKey | null {
  switch (code) {
    case 'KeyW':
    case 'ArrowUp':
      return 'forward';
    case 'KeyS':
    case 'ArrowDown':
      return 'back';
    case 'KeyA':
    case 'ArrowLeft':
      return 'left';
    case 'KeyD':
    case 'ArrowRight':
      return 'right';
    case 'KeyE':
    case 'Space':
      return 'up';
    case 'KeyQ':
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'down';
    default:
      return null;
  }
}

export interface Look {
  yaw: number;
  pitch: number;
}

/** 視角(位置與目標)→ 朝向 */
export function lookOf(view: CameraView): Look {
  const d = sub(view.target, view.position);
  const len = Math.hypot(...d);
  if (len < 1e-6) return { yaw: 0, pitch: 0 };
  return {
    yaw: Math.atan2(-d[0], -d[2]),
    pitch: clampPitch(Math.asin(Math.max(-1, Math.min(1, d[1] / len)))),
  };
}

/** 朝向 → 單位方向向量 */
export function direction(look: Look): Vec3 {
  const c = Math.cos(look.pitch);
  return [-Math.sin(look.yaw) * c, Math.sin(look.pitch), -Math.cos(look.yaw) * c];
}

/** 滑鼠移動 dx、dy 像素後的朝向:往右轉 yaw 變小(順時針),往上推 pitch 變大 */
export function turn(look: Look, dx: number, dy: number): Look {
  return {
    yaw: look.yaw - dx * LOOK_SENSITIVITY,
    pitch: clampPitch(look.pitch - dy * LOOK_SENSITIVITY),
  };
}

/**
 * 按住的鍵在 dt 秒內的位移。前後沿著視線方向(含仰角,往上看往前就往上飛),
 * 左右沿水平方向,上下沿垂直軸;斜向同時按兩個鍵不會變快。
 */
export function moveDelta(keys: ReadonlySet<WalkKey>, look: Look, speed: number, dt: number): Vec3 {
  const fwd = direction(look);
  const right: Vec3 = [Math.cos(look.yaw), 0, -Math.sin(look.yaw)];
  let v: Vec3 = [0, 0, 0];
  const axis = (pos: WalkKey, neg: WalkKey) => (keys.has(pos) ? 1 : 0) - (keys.has(neg) ? 1 : 0);
  v = add(v, scale(fwd, axis('forward', 'back')));
  v = add(v, scale(right, axis('right', 'left')));
  v = add(v, [0, axis('up', 'down'), 0]);
  const len = Math.hypot(...v);
  if (len < 1e-6) return [0, 0, 0];
  return scale(v, (WALK_SPEED * speed * dt) / len);
}

/** 鎖定游標後這段時間(毫秒)內的滑鼠移動不算 */
export const LOCK_SETTLE_MS = 120;
/** 單一事件移動超過這個距離(像素)當成假值 */
export const MAX_LOOK_STEP = 300;

/**
 * 這次滑鼠移動是否該丟掉。Chrome(Windows)剛鎖定游標時,前一兩個事件的 movementX/Y
 * 常是幾百到上千像素的假值(游標跳到中央的距離),照算會一下轉到朝天、看不到房子。
 * msSinceLock 是距離鎖定的毫秒數。
 */
export function isLookSpike(dx: number, dy: number, msSinceLock: number): boolean {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return true;
  return msSinceLock < LOCK_SETTLE_MS || Math.abs(dx) > MAX_LOOK_STEP || Math.abs(dy) > MAX_LOOK_STEP;
}

/** 滾輪調整速度倍率:往前滾(deltaY < 0)加快,一格 1.25 倍 */
export function stepSpeed(speed: number, deltaY: number): number {
  if (!deltaY) return speed;
  const next = deltaY < 0 ? speed * SPEED_STEP : speed / SPEED_STEP;
  return Math.min(MAX_SPEED, Math.max(MIN_SPEED, next));
}

/** 漫遊時的視角:目標放在視線前方 ahead 公尺(環繞控制器靠它決定朝向與環繞中心) */
export function walkView(position: Vec3, look: Look, ahead = ORBIT_AHEAD): CameraView {
  return { position: [...position], target: add(position, scale(direction(look), ahead)) };
}

/**
 * 切回環繞時的環繞中心:準星對到的東西(hit,離鏡頭的公尺數);沒對到時用視線和樓層地板(floorY)的交點;
 * 視線朝上或交點太遠(超過 MAX_ORBIT_DISTANCE)時放在前方 ORBIT_AHEAD 公尺。
 */
export function orbitCenter(position: Vec3, look: Look, floorY: number, hit: number | null): Vec3 {
  const dir = direction(look);
  if (hit !== null && hit > 1e-3) return add(position, scale(dir, hit));
  if (dir[1] < -1e-3) {
    const t = (floorY - position[1]) / dir[1];
    if (t > 1e-3 && t <= MAX_ORBIT_DISTANCE) return add(position, scale(dir, t));
  }
  return add(position, scale(dir, ORBIT_AHEAD));
}
/** 環繞中心離鏡頭的最遠距離(公尺) */
export const MAX_ORBIT_DISTANCE = 80;

const clampPitch = (p: number) => Math.max(-MAX_PITCH, Math.min(MAX_PITCH, p));
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
