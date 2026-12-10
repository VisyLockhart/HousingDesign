import { describe, expect, it } from 'vitest';
import {
  MAX_PITCH,
  MAX_SPEED,
  MIN_SPEED,
  WALK_SPEED,
  WalkKey,
  direction,
  isLookSpike,
  LOCK_SETTLE_MS,
  MAX_LOOK_STEP,
  lookOf,
  moveDelta,
  orbitCenter,
  ORBIT_AHEAD,
  stepSpeed,
  turn,
  walkKey,
  walkView,
} from './walk';

const keys = (...k: WalkKey[]) => new Set<WalkKey>(k);
const len = (v: number[]) => Math.hypot(...v);

describe('walkKey', () => {
  it.each([
    ['KeyW', 'forward'],
    ['ArrowUp', 'forward'],
    ['KeyS', 'back'],
    ['ArrowDown', 'back'],
    ['KeyA', 'left'],
    ['ArrowLeft', 'left'],
    ['KeyD', 'right'],
    ['ArrowRight', 'right'],
    ['KeyE', 'up'],
    ['Space', 'up'],
    ['KeyQ', 'down'],
    ['ShiftLeft', 'down'],
  ])('%s → %s', (code, key) => {
    expect(walkKey(code)).toBe(key);
  });

  it('其他鍵不是移動鍵', () => {
    expect(walkKey('Escape')).toBeNull();
    expect(walkKey('KeyF')).toBeNull();
  });
});

describe('lookOf / direction', () => {
  it('看向 -z 是 yaw 0、pitch 0', () => {
    const l = lookOf({ position: [0, 0, 0], target: [0, 0, -5] });
    expect(l.yaw).toBeCloseTo(0);
    expect(l.pitch).toBeCloseTo(0);
  });

  it('方向轉回去和原本的視線一致', () => {
    const view = { position: [1, 2, 3] as [number, number, number], target: [4, 0, -1] as [number, number, number] };
    const d = direction(lookOf(view));
    const raw = [3, -2, -4];
    const n = len(raw);
    d.forEach((x, i) => expect(x).toBeCloseTo(raw[i] / n));
  });

  it('正上方的仰角限制在上限內', () => {
    expect(lookOf({ position: [0, 0, 0], target: [0, 5, 0] }).pitch).toBeCloseTo(MAX_PITCH);
  });

  it('位置和目標重疊時不會是 NaN', () => {
    expect(lookOf({ position: [1, 1, 1], target: [1, 1, 1] })).toEqual({ yaw: 0, pitch: 0 });
  });
});

describe('turn', () => {
  it('滑鼠往右,視線往右(看 -z 時往 +x)', () => {
    expect(direction(turn({ yaw: 0, pitch: 0 }, 100, 0))[0]).toBeGreaterThan(0);
  });

  it('滑鼠往上,視線往上', () => {
    expect(turn({ yaw: 0, pitch: 0 }, 0, -100).pitch).toBeGreaterThan(0);
  });

  it('仰角不超過上下限', () => {
    expect(turn({ yaw: 0, pitch: 0 }, 0, -1e6).pitch).toBeCloseTo(MAX_PITCH);
    expect(turn({ yaw: 0, pitch: 0 }, 0, 1e6).pitch).toBeCloseTo(-MAX_PITCH);
  });
});

describe('moveDelta', () => {
  const ahead = { yaw: 0, pitch: 0 };

  it('沒按鍵不動', () => {
    expect(moveDelta(keys(), ahead, 1, 0.1)).toEqual([0, 0, 0]);
  });

  it('前進沿視線方向,距離是速度乘時間', () => {
    const d = moveDelta(keys('forward'), ahead, 2, 0.5);
    expect(d[0]).toBeCloseTo(0);
    expect(d[1]).toBeCloseTo(0);
    expect(d[2]).toBeCloseTo(-WALK_SPEED * 2 * 0.5);
  });

  it('往上看時前進會往上飛', () => {
    expect(moveDelta(keys('forward'), { yaw: 0, pitch: 0.5 }, 1, 1)[1]).toBeGreaterThan(0);
  });

  it('左右沿水平方向,不受仰角影響', () => {
    const d = moveDelta(keys('right'), { yaw: 0, pitch: 0.8 }, 1, 1);
    expect(d[0]).toBeCloseTo(WALK_SPEED);
    expect(d[1]).toBeCloseTo(0);
  });

  it('上下沿垂直軸', () => {
    expect(moveDelta(keys('up'), { yaw: 1, pitch: 0.3 }, 1, 1)).toEqual([0, WALK_SPEED, 0]);
    expect(moveDelta(keys('down'), ahead, 1, 1)[1]).toBeCloseTo(-WALK_SPEED);
  });

  it('斜向同時按兩個鍵不會變快', () => {
    expect(len(moveDelta(keys('forward', 'right'), ahead, 1, 1))).toBeCloseTo(WALK_SPEED);
  });

  it('相反的鍵互相抵消', () => {
    expect(moveDelta(keys('forward', 'back'), ahead, 1, 1)).toEqual([0, 0, 0]);
  });
});

describe('stepSpeed', () => {
  it('往前滾加快、往後滾變慢', () => {
    expect(stepSpeed(1, -100)).toBeGreaterThan(1);
    expect(stepSpeed(1, 100)).toBeLessThan(1);
    expect(stepSpeed(1, 0)).toBe(1);
  });

  it('不超出上下限', () => {
    expect(stepSpeed(MAX_SPEED, -100)).toBe(MAX_SPEED);
    expect(stepSpeed(MIN_SPEED, 100)).toBe(MIN_SPEED);
  });
});

describe('walkView', () => {
  it('目標在視線前方指定距離', () => {
    const v = walkView([1, 2, 3], { yaw: 0, pitch: 0 }, 4);
    expect(v.position).toEqual([1, 2, 3]);
    expect(v.target[0]).toBeCloseTo(1);
    expect(v.target[2]).toBeCloseTo(-1);
  });
});

describe('orbitCenter', () => {
  const down = { yaw: 0, pitch: -Math.PI / 4 };

  it('準星對到東西時用那一點', () => {
    const c = orbitCenter([0, 10, 0], { yaw: 0, pitch: 0 }, 0, 5);
    expect(c[0]).toBeCloseTo(0);
    expect(c[1]).toBeCloseTo(10);
    expect(c[2]).toBeCloseTo(-5);
  });

  it('沒對到時用視線和樓層地板的交點', () => {
    const c = orbitCenter([0, 10, 0], down, 2, null);
    expect(c[1]).toBeCloseTo(2);
    expect(c[2]).toBeCloseTo(-8);
  });

  it('視線朝上時放在前方固定距離', () => {
    const c = orbitCenter([0, 10, 0], { yaw: 0, pitch: 0.3 }, 0, null);
    expect(Math.hypot(c[0], c[1] - 10, c[2])).toBeCloseTo(ORBIT_AHEAD);
  });

  it('地板交點太遠時放在前方固定距離', () => {
    const c = orbitCenter([0, 10, 0], { yaw: 0, pitch: -0.01 }, 0, null);
    expect(Math.hypot(c[0], c[1] - 10, c[2])).toBeCloseTo(ORBIT_AHEAD);
  });
});

describe('isLookSpike', () => {
  it('一般的滑鼠移動照算', () => {
    expect(isLookSpike(12, -5, 1000)).toBe(false);
    expect(isLookSpike(-MAX_LOOK_STEP, MAX_LOOK_STEP, 1000)).toBe(false);
  });

  it('剛鎖定時的移動丟掉', () => {
    expect(isLookSpike(3, 3, LOCK_SETTLE_MS - 1)).toBe(true);
  });

  it('單一事件跳太遠(Chrome 鎖定時的假值)丟掉', () => {
    expect(isLookSpike(-1200, 0, 5000)).toBe(true);
    expect(isLookSpike(0, 900, 5000)).toBe(true);
  });

  it('不是數字的移動丟掉', () => {
    expect(isLookSpike(NaN, 0, 5000)).toBe(true);
    expect(isLookSpike(0, Infinity, 5000)).toBe(true);
  });
});
