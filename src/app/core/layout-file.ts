/**
 * 讀取 MakePlace / ReMakePlace / 遊戲內插件存出的佈局檔(.json)。
 * 各版本欄位大致相同,差別在座標單位與名稱語言;這裡只取採購需要的欄位:物品 ID、染色、畫框內容、房屋部件。
 */

export type HouseSize = 'Small' | 'Medium' | 'Large' | 'Apartment' | string;

export interface PlacedItem {
  itemId: number;
  /** 檔案裡的名稱(可能是英文、簡中或繁中),只在查不到繁中資料時當備用 */
  name: string;
  /** 染色,6 碼大寫 RGB(例如 2B2923);沒有染色為空字串 */
  color: string;
  /** 畫框、水族箱等放進去的內容物 */
  material?: { itemId: number; name: string };
  /** 擺放位置(UE 單位:公分、Z 朝上);3D 檢視用,轉換見 three/scene-plan.ts */
  transform?: Transform;
}

export interface Transform {
  location: [number, number, number];
  /** 四元數 (x, y, z, w) */
  rotation: [number, number, number, number];
  scale: [number, number, number];
}

export interface FixturePart {
  itemId: number;
  name: string;
  /** Ground Floor / Upper Floor / Basement;室外部件為空字串 */
  level: string;
  /** Wall / Floor / Light / Roof / Door … */
  type: string;
}

export interface LayoutFile {
  fileName: string;
  houseSize: HouseSize;
  /** 室內部件 District 的名稱(Mist、The Goblet…),3D 檢視用來挑內裝風格;沒有時為空字串 */
  district: string;
  interior: PlacedItem[];
  exterior: PlacedItem[];
  fixtures: FixturePart[];
}

export class LayoutFileError extends Error {}

/**
 * 把檔案的位元組轉成文字。Re:MakePlace 存的是 UTF-16 LE 加 BOM,MakePlace 與插件是 UTF-8。
 * 有 BOM 時依 BOM;沒有 BOM 時看前兩個位元組:佈局檔以 ASCII 的 `{` 開頭,
 * 其中一個是 0 就是 UTF-16(0 在後是 LE、在前是 BE),否則當 UTF-8。
 * 回傳的文字不含 BOM。
 */
export function decodeLayoutBytes(bytes: Uint8Array): string {
  const [a, b, c] = bytes;
  let encoding = 'utf-8';
  if (a === 0xff && b === 0xfe) encoding = 'utf-16le';
  else if (a === 0xfe && b === 0xff) encoding = 'utf-16be';
  else if (a === 0xef && b === 0xbb && c === 0xbf) encoding = 'utf-8';
  else if (bytes.length >= 2 && a !== 0 && b === 0) encoding = 'utf-16le';
  else if (bytes.length >= 2 && a === 0 && b !== 0) encoding = 'utf-16be';
  return new TextDecoder(encoding).decode(bytes);
}

/** 解析檔案內容;不是佈局檔時丟出 LayoutFileError(訊息直接給使用者看) */
export function parseLayout(text: string, fileName: string): LayoutFile {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    throw new LayoutFileError('這個檔案不是 JSON 格式。請選擇 MakePlace 存出的 .json 佈局檔。');
  }
  if (!isRecord(data) || (!Array.isArray(data['interiorFurniture']) && !Array.isArray(data['exteriorFurniture']))) {
    throw new LayoutFileError('檔案裡找不到家具清單。請確認這是 MakePlace 存出的佈局檔。');
  }
  const fixtures = [...asArray(data['interiorFixture']), ...asArray(data['exteriorFixture'])]
    .map(toFixture)
    .filter((f): f is FixturePart => f !== null);
  return {
    fileName,
    houseSize: typeof data['houseSize'] === 'string' ? data['houseSize'] : '',
    district: findDistrict(data['interiorFixture']),
    interior: placedList(data['interiorFurniture'], data['interiorScale']),
    exterior: placedList(data['exteriorFurniture'], data['exteriorScale']),
    fixtures: dedupeFixtures(fixtures),
  };
}

/** 染色欄位轉成 6 碼 RGB:檔案存的是 RRGGBBAA(例如 2B292300);空值或格式不對視為沒有染色 */
export function normalizeColor(value: unknown): string {
  if (typeof value !== 'string') return '';
  const hex = value.trim().replace(/^#/, '').toUpperCase();
  return /^[0-9A-F]{6}([0-9A-F]{2})?$/.test(hex) ? hex.slice(0, 6) : '';
}

/**
 * 座標單位:`location` 除以 `interiorScale`(庭具用 `exteriorScale`)是遊戲座標(公尺)。
 * Re:MakePlace 的遊戲內插件存 1(公尺),讀檔時也是這樣還原;Re:MakePlace 本身存的是公分。
 * 這裡一律換成公分;欄位缺少或不合法時當作公分(100)。
 */
export function locationToCm(scale: unknown): number {
  return typeof scale === 'number' && Number.isFinite(scale) && scale > 0 ? 100 / scale : 1;
}

function placedList(list: unknown, scale: unknown): PlacedItem[] {
  const k = locationToCm(scale);
  return asArray(list)
    .map((raw) => toPlaced(raw, k))
    .filter((p): p is PlacedItem => p !== null);
}

function toPlaced(raw: unknown, toCm: number): PlacedItem | null {
  if (!isRecord(raw)) return null;
  const itemId = toId(raw['itemId']);
  if (!itemId) return null;
  const props = isRecord(raw['properties']) ? raw['properties'] : {};
  const mat = isRecord(props['material']) ? props['material'] : null;
  const materialId = mat ? toId(mat['itemId']) : 0;
  return {
    itemId,
    name: String(raw['name'] ?? ''),
    color: normalizeColor(props['color']),
    ...(materialId ? { material: { itemId: materialId, name: String(mat?.['name'] ?? '') } } : {}),
    ...toTransform(raw['transform'], toCm),
  };
}

/** 缺欄位時用預設值(原點、不旋轉、原尺寸);數字不合法時整個略過 */
function toTransform(raw: unknown, toCm: number): { transform?: Transform } {
  if (!isRecord(raw)) return {};
  const location = toNumbers(raw['location'], [0, 0, 0]);
  const rotation = toNumbers(raw['rotation'], [0, 0, 0, 1]);
  const scale = toNumbers(raw['scale'], [1, 1, 1]);
  if (!location || !rotation || !scale) return {};
  return {
    transform: {
      location: location.map((v) => v * toCm) as Transform['location'],
      rotation: rotation as Transform['rotation'],
      scale: scale as Transform['scale'],
    },
  };
}

function toNumbers(v: unknown, fallback: number[]): number[] | null {
  if (v === undefined || v === null) return fallback;
  if (!Array.isArray(v) || v.length !== fallback.length) return null;
  return v.every((n) => typeof n === 'number' && Number.isFinite(n)) ? (v as number[]) : null;
}

function findDistrict(list: unknown): string {
  const d = asArray(list).find((f) => isRecord(f) && f['type'] === 'District');
  return isRecord(d) && typeof d['name'] === 'string' ? d['name'] : '';
}

function toFixture(raw: unknown): FixturePart | null {
  if (!isRecord(raw)) return null;
  const itemId = toId(raw['itemId']);
  if (!itemId) return null; // District 等不是物品的設定 itemId 為 0
  return { itemId, name: String(raw['name'] ?? ''), level: String(raw['level'] ?? ''), type: String(raw['type'] ?? '') };
}

/**
 * 插件存檔偶爾會把同一個部件記兩次(例如一樓照明同時出現在 Ground Floor 和 Main)。
 * 同一層、同一類型只會有一個部件,所以以「樓層 + 類型」去重;「Main」視為一樓。
 */
function dedupeFixtures(list: FixturePart[]): FixturePart[] {
  const seen = new Set<string>();
  const out: FixturePart[] = [];
  for (const f of list) {
    const level = f.level === 'Main' ? 'Ground Floor' : f.level;
    const key = `${level}|${f.type}|${f.itemId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...f, level });
  }
  return out;
}

function toId(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isInteger(n) && n > 0 ? n : 0;
}
function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
