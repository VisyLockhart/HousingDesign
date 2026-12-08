import { describe, expect, it } from 'vitest';
import { CameraView, MIN_FOCUS_DISTANCE, ease, focusView, isClick, lerpView } from './camera-focus';

const dist = (v: CameraView) =>
  Math.hypot(
    v.position[0] - v.target[0],
    v.position[1] - v.target[1],
    v.position[2] - v.target[2],
  );

describe('focusView', () => {
  const current: CameraView = { position: [0, 10, 10], target: [0, 0, 0] };

  it('目標移到家具中心,保持原本的觀看方向', () => {
    const v = focusView(current, [3, 1, -2], 0.5, 45, 1.5);
    expect(v.target).toEqual([3, 1, -2]);
    const d = dist(v);
    // 原本方向是 (0, 1, 1) / √2
    expect((v.position[0] - 3) / d).toBeCloseTo(0);
    expect((v.position[1] - 1) / d).toBeCloseTo(Math.SQRT1_2);
    expect((v.position[2] + 2) / d).toBeCloseTo(Math.SQRT1_2);
  });

  it('小家具也至少保持最近距離', () => {
    expect(dist(focusView(current, [0, 0, 0], 0.01, 45, 1.5))).toBeCloseTo(MIN_FOCUS_DISTANCE);
  });

  it('大家具拉得比較遠', () => {
    expect(dist(focusView(current, [0, 0, 0], 3, 45, 1.5))).toBeGreaterThan(
      dist(focusView(current, [0, 0, 0], 1, 45, 1.5)),
    );
  });

  it('直向畫面以較窄的水平視角為準,拉得比較遠', () => {
    expect(dist(focusView(current, [0, 0, 0], 2, 45, 0.5))).toBeGreaterThan(
      dist(focusView(current, [0, 0, 0], 2, 45, 1.5)),
    );
  });

  it('鏡頭和目標重疊時仍算得出位置', () => {
    const v = focusView({ position: [1, 1, 1], target: [1, 1, 1] }, [0, 0, 0], 1, 45, 1);
    expect(v.position.every(Number.isFinite)).toBe(true);
    expect(dist(v)).toBeGreaterThan(0);
  });
});

describe('isClick', () => {
  it.each([
    [{ x: 0, y: 0 }, { x: 0, y: 0 }, true],
    [{ x: 10, y: 10 }, { x: 13, y: 14 }, true],
    [{ x: 0, y: 0 }, { x: 20, y: 0 }, false],
  ])('%o → %o 是點選:%s', (down, up, expected) => {
    expect(isClick(down, up)).toBe(expected);
  });
});

describe('ease / lerpView', () => {
  it('頭尾固定、超出範圍會夾住', () => {
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(0.5)).toBeCloseTo(0.5);
    expect(ease(-1)).toBe(0);
    expect(ease(2)).toBe(1);
  });

  it('內插視角', () => {
    const a: CameraView = { position: [0, 0, 0], target: [0, 0, 0] };
    const b: CameraView = { position: [2, 4, 6], target: [1, 1, 1] };
    expect(lerpView(a, b, 0.5)).toEqual({ position: [1, 2, 3], target: [0.5, 0.5, 0.5] });
  });
});
