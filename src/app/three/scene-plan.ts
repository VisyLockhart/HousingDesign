/**
 * 3D 檢視的「擺什麼、擺在哪」:把佈局檔、models.json、shells.json 整理成場景清單。
 * 這裡只做資料轉換,不碰 three.js,方便測試;實際載入與繪製在 house-scene.ts。
 * 資料格式見 docs/SCHEMA.md §2b,座標換算見 docs/research.md §6。
 */
import type { FixturePart, LayoutFile, Transform } from '../core/layout-file';

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];

/** public/data/3d/models.json */
export interface ModelsFile {
  items: Record<string, { mesh?: string; material?: string; dye?: string; dyeable?: boolean }>;
  dyes: Record<string, string>;
}

export interface ShellComponent {
  actor: string;
  level: string;
  mesh: string;
  position: Vec3;
  quaternion: Quat;
  scale: Vec3;
  slot?: 'floor' | 'wall' | 'light' | 'window' | 'door' | 'simpleFrame';
  materials?: (string | null)[];
  missingStyles?: string[];
  /** 沒有這個元件 `{style}` 材質的風格(DarkMinimalist 沒有 MI_Ceiling):改用模型自帶的材質 */
  materialMissingStyles?: string[];
  missing?: boolean;
}

export interface ShellLight {
  type: 'point' | 'rect';
  level: string;
  attachedTo?: string;
  position: Vec3;
  quaternion?: Quat;
  size?: [number, number];
  intensity: number;
  units: string | null;
  range: number;
  temperature: number | null;
  castShadows: boolean;
}

/** public/data/3d/shells.json */
export interface ShellsFile {
  styles: string[];
  styleAliases: Record<string, string>;
  sizes: Record<
    string,
    { defaultStyle: string; components: ShellComponent[]; lights: ShellLight[] }
  >;
}

export interface Placement {
  position: Vec3;
  quaternion: Quat;
  scale: Vec3;
}

export interface ShellPart extends Placement {
  actor: string;
  level: string;
  mesh: string;
  /** 第 i 個材質槽換成的材質檔;null 不換 */
  materials: (string | null)[];
  /** 天花板與吊燈:從上方俯看時預設隱藏 */
  ceiling: boolean;
}

export interface FurniturePart extends Placement {
  itemId: number;
  /** 檔案裡的名稱(備用) */
  name: string;
  level: string;
  /** 模型路徑;沒有模型時為空字串(畫成占位方塊) */
  mesh: string;
  /** 6 碼 RGB:佈局檔的染色,沒有時用 ItemData 的預設染色;都沒有為空字串 */
  dye: string;
  dyeSource: 'file' | 'default' | '';
  /** 換貼的牆紙材質檔(`mat/…glb`):佈局檔 `properties.material` 是牆紙時才有,換掉 WALLPAPER_SLOT 那個材質;否則為空字串 */
  wallpaper: string;
}

export interface LightPart {
  level: string;
  position: Vec3;
  /** three.js PointLight 的亮度(燭光) */
  candela: number;
  /** 0~1 的線性 RGB */
  color: Vec3;
  range: number;
  castShadows: boolean;
}

/** 窗戶的面光源(UE 的 RectLight,附在窗戶上、朝屋內) */
export interface WindowLightPart {
  level: string;
  position: Vec3;
  /** 發光方向(單位向量,水平朝屋內) */
  direction: Vec3;
  width: number;
  height: number;
  /** three.js RectAreaLight 的亮度(nit = 燭光 ÷ 面積) */
  luminance: number;
  color: Vec3;
}

export interface ScenePlan {
  size: string;
  style: string;
  /** 由下往上 */
  levels: string[];
  shell: ShellPart[];
  furniture: FurniturePart[];
  lights: LightPart[];
  windowLights: WindowLightPart[];
  /** 對照表沒有模型的家具(依 itemId 彙總) */
  missing: { itemId: number; name: string; count: number }[];
}

export const LEVELS = ['Basement', 'Ground Floor', 'Upper Floor'] as const;

/** UE 位置(公分、Z 朝上)→ three.js(公尺、Y 朝上) */
export function toThreePosition([x, y, z]: readonly number[]): Vec3 {
  return [x / 100, z / 100, y / 100];
}

/** UE 四元數 (x, y, z, w) → three.js;UE 是左手座標,所以虛部取負 */
export function toThreeQuaternion([x, y, z, w]: readonly number[]): Quat {
  return [-x, -z, -y, w];
}

export function toThreeScale([x, y, z]: readonly number[]): Vec3 {
  return [x, z, y];
}

/**
 * 家具在哪一層:依 UE 的 Z(公分)。地下室地板約 -700、一樓 0、二樓 700。
 * 門檻取 -100 與 690:一樓有些家具略低於地板(實測隔離牆 -58),一樓天花板的吊掛物約 650。
 * 二樓的門檻沒有實測檔驗證。
 */
export function levelOfZ(zCm: number): string {
  if (zCm < -100) return 'Basement';
  if (zCm >= 690) return 'Upper Floor';
  return 'Ground Floor';
}

/**
 * 各樓層地板面的高度(公尺,three.js 的 Y)。2026-12-08 在 Re:MakePlace 用吸附把椅子放到大型屋三層的地板上,
 * 存檔高度是 -700、0、700 公分,和房屋本體的地板一致。
 */
export const FLOOR_Y: Record<string, number> = { Basement: -7, 'Ground Floor': 0, 'Upper Floor': 7 };

/** 家具伸進別的樓層至少多少公尺,才在那一層也顯示(擋掉為了避免閃爍而略低於地板的家具) */
export const SPAN_MIN = 0.05;

/**
 * 兩層之間的樓板厚度(公尺):上一層地板面往下這麼深都算樓板。大型屋一樓天花板 6.5、二樓地板 7.0。
 * 大型屋二樓中間挑空,房屋本體在那裡沒有地板;「封層」蓋法把地板墊鋪在一樓天花板的高度(6.46–6.49)
 * 當二樓的地板,上面再擺二樓的家具。底部在樓板裡的家具屬於上一層的地面,也在上一層顯示。
 */
export const SLAB_DEPTH = 0.6;

/**
 * 看這一層時畫到多高(公尺):上一層的地板面;最上層不設限。
 * 跨樓層的家具(見 levelsSpanned)在別層的部分會被切掉,不會浮在這一層上方。
 */
export function levelTop(level: string): number {
  const i = LEVELS.indexOf(level as (typeof LEVELS)[number]);
  const next = i >= 0 ? LEVELS[i + 1] : undefined;
  return next ? FLOOR_Y[next] : Infinity;
}

/**
 * 家具在哪些樓層顯示:原點所在的樓層(`home`),加上外接框伸進去至少 SPAN_MIN 的樓層,
 * 以及底部在該層樓板裡(地板面往下 SLAB_DEPTH 以內)的樓層。
 * FFXIV 裝修常把家具沉到地板下、抬到天花板上,只露出一部分和其他家具組合;例如把書櫃沉到一樓地板下,
 * 只露出頂端當平台,原點在地下室,但要在一樓看得到。
 * 每層的範圍從該層地板面到上一層地板面(最下層往下、最上層往上不設限),含天花板與樓板。
 * 回傳的順序由下往上。
 */
export function levelsSpanned(minY: number, maxY: number, home: string): string[] {
  return LEVELS.filter((level, i) => {
    if (level === home) return true;
    const lo = i === 0 ? -Infinity : FLOOR_Y[level];
    const next = LEVELS[i + 1];
    const hi = next ? FLOOR_Y[next] : Infinity;
    if (i > 0 && minY >= lo - SLAB_DEPTH && minY < hi) return true;
    return Math.min(maxY, hi) - Math.max(minY, lo) >= SPAN_MIN;
  });
}

/**
 * 佈局檔的 District 名稱 → 內裝風格資料夾名;不認得時用該房型的預設風格。
 * Re:MakePlace 存 `The Goblet`,遊戲內插件存 `Goblet`、`Lavender Beds`、`Minimalist`、`Dark Minimalist`,
 * 名稱一律去掉 `The `、空白並轉小寫後,先查對照表,再比對資料夾名。
 */
export function resolveStyle(district: string, shells: ShellsFile, size: string): string {
  const key = normalizeDistrict(district);
  if (key) {
    for (const [name, alias] of Object.entries(shells.styleAliases))
      if (normalizeDistrict(name) === key && shells.styles.includes(alias)) return alias;
    const direct = shells.styles.find((s) => normalizeDistrict(s) === key);
    if (direct) return direct;
  }
  return shells.sizes[size]?.defaultStyle ?? '';
}

const normalizeDistrict = (s: string) =>
  s.trim().replace(/^The\s+/i, '').replace(/\s+/g, '').toLowerCase();

export function planScene(layout: LayoutFile, models: ModelsFile, shells: ShellsFile): ScenePlan {
  const size = layout.houseSize;
  const def = shells.sizes[size];
  const style = resolveStyle(layout.district, shells, size);
  const shell = def
    ? planShell(def.components, def.defaultStyle, style, layout.fixtures, models)
    : [];
  const lights = def ? def.lights.filter((l) => l.type === 'point').map(toLightPart) : [];
  const windowLights = def
    ? def.lights.flatMap((l) => (l.type === 'rect' ? [toWindowLight(l)] : []))
    : [];

  const furniture: FurniturePart[] = [];
  const missing = new Map<number, { itemId: number; name: string; count: number }>();
  for (const item of layout.interior) {
    const entry = models.items[String(item.itemId)];
    const t: Transform = item.transform ?? {
      location: [0, 0, 0],
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
    };
    const mesh = entry?.mesh ?? '';
    if (!mesh) {
      const m = missing.get(item.itemId) ?? { itemId: item.itemId, name: item.name, count: 0 };
      m.count++;
      missing.set(item.itemId, m);
    }
    const dye = item.color || entry?.dye || '';
    const swap = item.material ? models.items[String(item.material.itemId)]?.material : '';
    furniture.push({
      itemId: item.itemId,
      name: item.name,
      level: levelOfZ(t.location[2]),
      mesh,
      dye,
      dyeSource: item.color ? 'file' : dye ? 'default' : '',
      wallpaper: swap && WALLPAPER_PATH.test(swap) ? swap : '',
      position: toThreePosition(t.location),
      quaternion: toThreeQuaternion(t.rotation),
      scale: toThreeScale(t.scale),
    });
  }

  const used = new Set([...shell.map((s) => s.level), ...furniture.map((f) => f.level)]);
  return {
    size,
    style,
    levels: LEVELS.filter((l) => used.has(l)),
    shell,
    furniture,
    lights,
    windowLights,
    missing: [...missing.values()],
  };
}

function planShell(
  components: ShellComponent[],
  defaultStyle: string,
  style: string,
  fixtures: FixturePart[],
  models: ModelsFile,
): ShellPart[] {
  const fixture = (level: string, type: string) =>
    fixtures.find((f) => f.level === level && f.type === type);
  const modelOf = (f: FixturePart | undefined, key: 'mesh' | 'material') =>
    f ? (models.items[String(f.itemId)]?.[key] ?? '') : '';
  const out: ShellPart[] = [];
  for (const c of components) {
    // simpleFrame:地圖裡用占位材質的簡易框架,MakePlace 預設不顯示(用途未查證)
    if (c.missing || c.slot === 'simpleFrame') continue;
    const s = c.missingStyles?.includes(style) ? defaultStyle : style;
    let mesh = c.mesh.replaceAll('{style}', s);
    // 照明換成佈局檔同一層的 Light 部件;窗與門換成室外部件(level 為空字串)
    if (c.slot === 'light') mesh = modelOf(fixture(c.level, 'Light'), 'mesh') || mesh;
    if (c.slot === 'window') mesh = modelOf(fixture('', 'Window'), 'mesh') || mesh;
    if (c.slot === 'door') mesh = modelOf(fixture('', 'Door'), 'mesh') || mesh;
    const materials = (c.materials ?? []).map((m) => {
      if (m === '{floor}') return modelOf(fixture(c.level, 'Floor'), 'material') || null;
      if (m === '{wall}') return modelOf(fixture(c.level, 'Wall'), 'material') || null;
      if (m?.includes('{style}') && c.materialMissingStyles?.includes(s)) return null;
      return m ? m.replaceAll('{style}', s) : null;
    });
    out.push({
      actor: c.actor,
      level: c.level,
      mesh,
      materials,
      ceiling: /Ceiling|Lightgard/i.test(c.actor + c.mesh) || c.slot === 'light',
      position: c.position,
      quaternion: c.quaternion,
      scale: c.scale,
    });
  }
  return out;
}

/**
 * 房屋照明(點光源)的亮度 → three.js 的燭光。
 * 大型屋、公寓的地圖不標單位,值 35~50,直接當燭光,畫面和 Re:MakePlace 一致。
 * 小型、中型屋標 Lumens、值 30000~35000:照 UE 除以 4π 是約 2,400 燭光,比大型屋亮 50 倍。
 * Re:MakePlace 有自動曝光看不出來,這裡曝光固定,整間過曝、深色染色變成淺灰
 * (2026-12-21 對照小型屋截圖)。所以 Lumens 除以 `LUMENS_PER_CANDELA`,換成和大型屋相當的亮度。
 */
export const LUMENS_PER_CANDELA = 500;

export function pointLightCandela(l: Pick<ShellLight, 'intensity' | 'units'>): number {
  return l.units === 'Lumens' ? l.intensity / LUMENS_PER_CANDELA : l.intensity;
}

function toLightPart(l: ShellLight): LightPart {
  const candela = pointLightCandela(l);
  return {
    level: l.level,
    position: l.position,
    candela,
    color: l.temperature ? kelvinToRgb(l.temperature) : [1, 1, 1],
    range: l.range,
    castShadows: l.castShadows,
  };
}

/**
 * UE 的 RectLight 朝本身的 +X 發光。換算後的四元數套在 +X 上得到方向;
 * 只取水平分量,若朝外(遠離房屋中心,原點)就反過來。換算的手性沒有對照遊戲驗證,所以用中心校正。
 */
function toWindowLight(l: ShellLight): WindowLightPart {
  const [qx, qy, qz, qw] = l.quaternion ?? [0, 0, 0, 1];
  // 四元數旋轉 (1, 0, 0)
  let dx = 1 - 2 * (qy * qy + qz * qz);
  let dz = 2 * (qx * qz - qw * qy);
  const len = Math.hypot(dx, dz) || 1;
  dx /= len;
  dz /= len;
  if (dx * l.position[0] + dz * l.position[2] > 0) {
    dx = -dx;
    dz = -dz;
  }
  const [width, height] = l.size ?? [1, 1];
  const candela = l.units === 'Lumens' ? l.intensity / (4 * Math.PI) : l.intensity;
  return {
    level: l.level,
    position: l.position,
    direction: [dx, 0, dz],
    width,
    height,
    luminance: candela / (width * height),
    color: l.temperature ? kelvinToRgb(l.temperature) : [1, 1, 1],
  };
}

/**
 * 可以換貼牆紙的家具(空白隔離牆等),模型裡那一面的材質名稱。2026-12-09 掃描轉出的 2,447 個模型:
 * 家具裡用牆紙材質的只有這一種(9 個隔離牆、隔離門),是未裝修的牆面。佈局檔 `properties.material` 記換貼的牆紙物品。
 */
export const WALLPAPER_SLOT = 'UnfinishedInteriorWall';
const WALLPAPER_PATH = /\/HouseAssets\/Wallpaper\//;

/**
 * 材質怎麼染色:`all` 整個材質乘上染色;`mask` 只染底色貼圖 alpha 高的部分;null 不染。
 * 依 GLB 材質 extras 的 `dye`;`M_bgColorChange` 轉檔時標成不染(2026-12-09 前轉出的模型),一律當 `mask`。
 * 遮罩是底色貼圖的 alpha,不是 `_s` 的藍色通道:實測貼圖 alpha 高的像素 97–100% 是灰階(等著染色的部分)。
 */
export function dyeModeOf(master: unknown, dye: unknown): 'all' | 'mask' | null {
  if (master === 'M_bgColorChange') return 'mask';
  return dye === 'all' || dye === 'mask' ? dye : null;
}

/**
 * 材質要不要照 GLB 的 MASK 用貼圖 alpha 裁切。`M_bgColorChange` 的底色貼圖 alpha 是染色遮罩,
 * 不是透明度:照 alpha 裁會把吧台的木邊、吧椅的木框整塊切掉(2026-12-08 對照 Re:MakePlace 截圖),
 * 所以不裁切。`M_bg` 的 alpha 是透明度,要裁切:不裁時極北造物院座椅、東方室內噴泉的枝葉
 * 變成一片片不透明的面(2026-12-10)。其他(OpacityMask、Foliage)照舊裁切。
 */
export function usesAlphaCutout(master: unknown): boolean {
  return master !== 'M_bgColorChange';
}

/**
 * UE 特殊的水材質,GLB 的一般材質畫不出來,載入時換成另外的畫法(house-scene.ts 的 waterMaterial):
 * - `rain`:`M_Rain`(水幕隔離牆的水幕)。UE 是 TranslucentGreyTransmittance,後面變暗再疊上深藍與雨絲。
 * - `pool`:`M_BrightWater`(水幕隔離牆底部的水池、華麗噴泉)。UE 是 SingleLayerWater,轉成一般材質沒有顏色。
 */
export function waterLookOf(master: unknown): 'rain' | 'pool' | null {
  if (master === 'M_Rain') return 'rain';
  if (master === 'M_BrightWater') return 'pool';
  return null;
}

/**
 * 水幕的樣子。靜止,不捲動(2026-12-10 Visy:先做靜止,D-0008 實作補充)。對照 Re:MakePlace 正面截圖
 * (2026-12-10 Visy 提供):深海軍藍底,一束束直向拉長的碎亮點,底部是往上竄的青色水花,最底下最亮。
 * 顏色取自截圖各高度的平均色;亮點來自 GLB 的底色貼圖 `watr117ay1`(水花雜紋,`M_Rain` 引用的貼圖之一)。
 * 數值是對著截圖調的,有異議可改。
 */
export const RAIN_LOOK = {
  deep: '#0b1d47',
  foam: '#14648a',
  glow: '#8ff5ff',
  sparkle: '#d8d4ff',
  /** 水花從 UV v 多少開始(v 在頂端是 0、底部是 1) */
  foamFrom: 0.68,
  /** 亮點貼圖的重複次數:橫向多、直向少,把雜紋拉成直向的水痕 */
  tile: [3, 0.45],
  opacity: 0.95,
} as const;

/** 水池:`M_BrightWater` 的 WaterColor 是散射色(淺青),看起來的顏色要加上吸收,這裡取截圖裡水面的深青藍(有異議可改) */
export const POOL_LOOK = { color: '#1b5a72', roughness: 0.08, opacity: 0.8 } as const;

/**
 * 日光從哪個方向來(指向太陽的單位向量):窗戶平均位置的水平方向,仰角約 55 度。
 * 沒有窗戶時從左前方。
 */
export function sunDirection(windows: readonly { position: Vec3 }[]): Vec3 {
  let x = 0;
  let z = 0;
  for (const w of windows) {
    x += w.position[0];
    z += w.position[2];
  }
  let len = Math.hypot(x, z);
  if (len < 1e-3) {
    x = -1;
    z = 1;
    len = Math.SQRT2;
  }
  const up = Math.sin((55 * Math.PI) / 180);
  const flat = Math.cos((55 * Math.PI) / 180);
  return [(x / len) * flat, up, (z / len) * flat];
}

/**
 * 色溫(K)→ 0~1 的 RGB,用 Tanner Helland 的近似公式(1000~40000 K)。
 * 只用來給燈光上色,不需要精確。
 */
export function kelvinToRgb(kelvin: number): Vec3 {
  const t = Math.min(40000, Math.max(1000, kelvin)) / 100;
  const r = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
  const g =
    t <= 66
      ? 99.4708025861 * Math.log(t) - 161.1195681661
      : 288.1221695283 * (t - 60) ** -0.0755148492;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  const c = (v: number) => Math.min(1, Math.max(0, v / 255));
  return [c(r), c(g), c(b)];
}
