/**
 * 3D 檢視的四級畫質(D-0008 第 5 節):每級開哪些效果、依顯示卡挑預設、畫面太慢時降級。
 * 這個檔不匯入 three.js:設定對話框在主程式裡也會用到(CONVENTIONS §3)。
 */
import { readJson, writeJson } from '../core/storage';

export type Quality = 'ultra' | 'high' | 'medium' | 'low';
export type QualityChoice = 'auto' | Quality;

/** 由低到高 */
export const QUALITIES: readonly Quality[] = ['low', 'medium', 'high', 'ultra'];

export const QUALITY_NAME: Record<Quality, string> = {
  ultra: '最高',
  high: '高',
  medium: '中',
  low: '低',
};

export interface QualityProfile {
  /** 日光陰影貼圖的邊長;0 不開陰影 */
  shadowMapSize: number;
  gtao: boolean;
  antialias: 'traa' | 'smaa' | 'none';
  /** 只有發光材質產生光暈 */
  bloom: boolean;
  /** 每一層最多幾盞房屋照明的點光源 */
  maxPointLights: number;
  /** 窗戶的面光源 */
  windowLights: boolean;
}

/** D-0008 第 5 節第 1 點;燈光數量與窗戶面光源是實作時補的(有異議可改) */
export const PROFILES: Record<Quality, QualityProfile> = {
  ultra: {
    shadowMapSize: 2048,
    gtao: true,
    antialias: 'traa',
    bloom: true,
    maxPointLights: Infinity,
    windowLights: true,
  },
  high: {
    shadowMapSize: 2048,
    gtao: true,
    antialias: 'smaa',
    bloom: true,
    maxPointLights: 4,
    windowLights: true,
  },
  medium: {
    shadowMapSize: 1024,
    gtao: false,
    antialias: 'smaa',
    bloom: false,
    maxPointLights: 2,
    windowLights: false,
  },
  low: {
    shadowMapSize: 0,
    gtao: false,
    antialias: 'none',
    bloom: false,
    maxPointLights: 0,
    windowLights: false,
  },
};

export interface GpuInfo {
  backend: 'WebGPU' | 'WebGL 2';
  /** 顯示卡廠商與型號,取不到時為空字串 */
  name: string;
  mobile: boolean;
}

/**
 * 依顯示卡挑預設等級。只看廠商與是否為軟體繪製,不維護型號清單;
 * 挑錯時靠 FrameMonitor 自動降級,或在設定手動選。
 */
export function pickQuality(gpu: GpuInfo): Quality {
  const n = gpu.name.toLowerCase();
  if (/swiftshader|llvmpipe|softpipe|software|basic render/.test(n)) return 'low';
  // 手機預設從「中」開始(D-0008 第 5 節第 3 點)
  if (gpu.mobile) return 'medium';
  if (gpu.backend !== 'WebGPU') return 'medium';
  if (/nvidia|geforce|quadro|rtx/.test(n)) return 'ultra';
  if (/intel/.test(n)) return 'medium';
  return 'high';
}

export function lowerQuality(q: Quality): Quality | null {
  const i = QUALITIES.indexOf(q);
  return i > 0 ? QUALITIES[i - 1] : null;
}

/** localStorage `fl:3d-quality` */
export interface SavedQuality {
  /** 使用者在設定選的;auto 依顯示卡 */
  choice: QualityChoice;
  /** 自動模式下因為太慢降到的等級(上限) */
  cap?: Quality;
}

export const KEY_3D_QUALITY = 'fl:3d-quality';

export function readQuality(): SavedQuality {
  const s = readJson<Partial<SavedQuality>>(KEY_3D_QUALITY, {});
  const valid = (q: unknown): q is Quality => QUALITIES.includes(q as Quality);
  return {
    choice: valid(s.choice) ? s.choice : 'auto',
    ...(valid(s.cap) ? { cap: s.cap } : {}),
  };
}

export function writeQuality(s: SavedQuality): void {
  writeJson(KEY_3D_QUALITY, s);
}

/** 實際套用的等級:手動選的優先;自動時取顯示卡預設與降級上限較低的那個 */
export function effectiveQuality(saved: SavedQuality, detected: Quality): Quality {
  if (saved.choice !== 'auto') return saved.choice;
  if (saved.cap && QUALITIES.indexOf(saved.cap) < QUALITIES.indexOf(detected)) return saved.cap;
  return detected;
}

/**
 * 偵測「持續過慢」:只計連續繪製(拖曳鏡頭、畫面收斂)時相鄰兩格的間隔,
 * 超過 gapMs 的當成停頓(閒置、編譯著色器)不計。湊滿 window 格後看中位數。
 */
export class FrameMonitor {
  private last = -1;
  private samples: number[] = [];

  constructor(
    private readonly window = 45,
    private readonly slowMs = 50,
    private readonly gapMs = 250,
  ) {}

  /** 每繪製一格呼叫一次;回傳 true 表示最近一輪的中位數低於約 20 fps */
  frame(now: number): boolean {
    if (this.last >= 0) {
      const d = now - this.last;
      if (d > 0 && d < this.gapMs) this.samples.push(d);
    }
    this.last = now;
    if (this.samples.length < this.window) return false;
    const sorted = this.samples.sort((a, b) => a - b);
    const median = sorted[sorted.length >> 1];
    this.samples = [];
    return median > this.slowMs;
  }

  reset(): void {
    this.last = -1;
    this.samples = [];
  }
}

/** 每層只留最亮的 n 盞(n 可為 Infinity) */
export function limitLights<T extends { level: string; candela: number }>(
  lights: readonly T[],
  n: number,
): T[] {
  if (n === Infinity) return [...lights];
  const byLevel = new Map<string, T[]>();
  for (const l of lights) byLevel.set(l.level, [...(byLevel.get(l.level) ?? []), l]);
  const keep = new Set<T>();
  for (const list of byLevel.values())
    for (const l of [...list].sort((a, b) => b.candela - a.candela).slice(0, n)) keep.add(l);
  return lights.filter((l) => keep.has(l));
}
