import { beforeEach, describe, expect, it } from 'vitest';
import {
  FrameMonitor,
  GpuInfo,
  KEY_3D_QUALITY,
  effectiveQuality,
  limitLights,
  lowerQuality,
  pickQuality,
  readQuality,
  writeQuality,
} from './quality';

describe('pickQuality', () => {
  const gpu = (over: Partial<GpuInfo>): GpuInfo => ({
    backend: 'WebGPU',
    name: '',
    mobile: false,
    ...over,
  });

  it.each([
    [gpu({ name: 'nvidia ampere' }), 'ultra'],
    [gpu({ name: 'amd rdna-3' }), 'high'],
    [gpu({ name: 'apple metal-3' }), 'high'],
    [gpu({ name: 'intel gen-12lp' }), 'medium'],
    [gpu({ name: '' }), 'high'],
    [gpu({ backend: 'WebGL 2', name: 'ANGLE (NVIDIA GeForce RTX 4070)' }), 'medium'],
    [gpu({ mobile: true, name: 'qualcomm adreno' }), 'medium'],
    [gpu({ name: 'Google SwiftShader' }), 'low'],
    [gpu({ backend: 'WebGL 2', name: 'Microsoft Basic Render Driver' }), 'low'],
  ] as const)('%o → %s', (info, want) => {
    expect(pickQuality(info)).toBe(want);
  });
});

describe('effectiveQuality', () => {
  it('手動選的等級優先,不受降級上限影響', () => {
    expect(effectiveQuality({ choice: 'ultra', cap: 'low' }, 'medium')).toBe('ultra');
  });
  it('自動:取顯示卡預設與降級上限較低者', () => {
    expect(effectiveQuality({ choice: 'auto' }, 'high')).toBe('high');
    expect(effectiveQuality({ choice: 'auto', cap: 'medium' }, 'high')).toBe('medium');
    expect(effectiveQuality({ choice: 'auto', cap: 'ultra' }, 'high')).toBe('high');
  });
});

describe('lowerQuality', () => {
  it('降一級;最低時沒有更低', () => {
    expect(lowerQuality('ultra')).toBe('high');
    expect(lowerQuality('medium')).toBe('low');
    expect(lowerQuality('low')).toBeNull();
  });
});

describe('readQuality / writeQuality', () => {
  beforeEach(() => localStorage.clear());

  it('沒有存過時是自動', () => {
    expect(readQuality()).toEqual({ choice: 'auto' });
  });
  it('存了再讀回來', () => {
    writeQuality({ choice: 'auto', cap: 'medium' });
    expect(readQuality()).toEqual({ choice: 'auto', cap: 'medium' });
  });
  it('不認得的值當成自動、忽略上限', () => {
    localStorage.setItem(KEY_3D_QUALITY, JSON.stringify({ choice: 'epic', cap: 'x' }));
    expect(readQuality()).toEqual({ choice: 'auto' });
  });
});

describe('FrameMonitor', () => {
  const run = (m: FrameMonitor, interval: number, frames: number, start = 0) => {
    let slow = false;
    for (let i = 0; i < frames; i++) slow = m.frame(start + i * interval) || slow;
    return slow;
  };

  it('持續低於約 20 fps 時回報過慢', () => {
    expect(run(new FrameMonitor(10), 70, 11)).toBe(true);
  });
  it('60 fps 不回報', () => {
    expect(run(new FrameMonitor(10), 16, 50)).toBe(false);
  });
  it('停頓(閒置或編譯著色器)不算進去', () => {
    const m = new FrameMonitor(10);
    // 每兩格之間都停了 1 秒:沒有連續繪製,不湊滿樣本
    expect(run(m, 1000, 30)).toBe(false);
  });
  it('看中位數:偶爾一兩格卡頓不降級', () => {
    const m = new FrameMonitor(10);
    let t = 0;
    let slow = false;
    for (let i = 0; i < 11; i++) {
      t += i % 5 === 0 ? 200 : 16;
      slow = m.frame(t) || slow;
    }
    expect(slow).toBe(false);
  });
});

describe('limitLights', () => {
  const l = (level: string, candela: number) => ({ level, candela });
  it('每層只留最亮的 n 盞,保持原本順序', () => {
    const lights = [l('A', 1), l('A', 3), l('A', 2), l('B', 5)];
    expect(limitLights(lights, 2)).toEqual([l('A', 3), l('A', 2), l('B', 5)]);
  });
  it('Infinity 全留;0 全拿掉', () => {
    const lights = [l('A', 1), l('B', 2)];
    expect(limitLights(lights, Infinity)).toEqual(lights);
    expect(limitLights(lights, 0)).toEqual([]);
  });
});
