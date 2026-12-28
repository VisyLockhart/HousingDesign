import { Dye, GameData, ItemInfo, matchDye, patchOf } from './game-data';
import { LayoutFile, PlacedItem } from './layout-file';

export type Section = 'interior' | 'exterior' | 'fixtures' | 'materials' | 'dyes';

export const SECTION_LABEL: Record<Section, string> = {
  interior: '室內家具',
  exterior: '庭具',
  fixtures: '房屋部件',
  materials: '畫框內容',
  dyes: '染劑',
};

export interface DyeUse {
  /** 空字串 = 不染色 */
  hex: string;
  dye: Dye | null;
  approximate: boolean;
  qty: number;
}

export interface ListRow {
  /** 清單內唯一的鍵,用來記「已購買」 */
  key: string;
  section: Section;
  itemId: number;
  name: string;
  info: ItemInfo | null;
  /** 繁中服在哪個版本開放;查不到為 null */
  patch: number | null;
  qty: number;
  /** 家具的染色分布(多到少);其他分類為空 */
  dyes: DyeUse[];
  /** 房屋部件的位置說明,例如「一樓內牆」 */
  note: string;
}

export interface ShoppingList {
  rows: Record<Section, ListRow[]>;
  placedCount: number;
  dyedCount: number;
}

const LEVEL: Record<string, string> = { 'Ground Floor': '一樓', 'Upper Floor': '二樓', Basement: '地下室' };
const PART: Record<string, string> = {
  Wall: '內牆', Floor: '地板', Light: '照明', Roof: '屋頂', Walls: '外牆', Window: '窗戶', Door: '門',
  'Roof Decoration': '屋頂裝飾', 'Wall Decoration': '外牆裝飾', Placard: '門牌', Fence: '圍籬', 'Side Door': '側門',
};

/** 把佈局檔整理成採購清單:同一物品合併數量、統計染色、拆出畫框內容與需要的染劑 */
export function buildShoppingList(layout: LayoutFile, data: GameData): ShoppingList {
  const name = (id: number, fallback: string) => data.items.get(id)?.name ?? fallback ?? `#${id}`;
  const dyeTotals = new Map<string, number>();

  const furniture = (section: 'interior' | 'exterior', placed: PlacedItem[]): ListRow[] => {
    const byId = new Map<number, { row: ListRow; colors: Map<string, number> }>();
    for (const p of placed) {
      let entry = byId.get(p.itemId);
      if (!entry) {
        entry = {
          row: { key: `${section}:${p.itemId}`, section, itemId: p.itemId, name: name(p.itemId, p.name), info: data.items.get(p.itemId) ?? null, patch: patchOf(p.itemId, data), qty: 0, dyes: [], note: '' },
          colors: new Map(),
        };
        byId.set(p.itemId, entry);
      }
      entry.row.qty++;
      entry.colors.set(p.color, (entry.colors.get(p.color) ?? 0) + 1);
      if (p.color) dyeTotals.set(p.color, (dyeTotals.get(p.color) ?? 0) + 1);
    }
    return [...byId.values()].map(({ row, colors }) => ({
      ...row,
      dyes: [...colors.entries()]
        .map(([hex, qty]) => {
          const m = matchDye(hex, data.dyes);
          return { hex, qty, dye: m?.dye ?? null, approximate: m?.approximate ?? false };
        })
        .sort((a, b) => b.qty - a.qty),
    }));
  };

  const interior = furniture('interior', layout.interior);
  const exterior = furniture('exterior', layout.exterior);

  const materialCount = new Map<number, { qty: number; name: string }>();
  for (const p of [...layout.interior, ...layout.exterior]) {
    if (!p.material) continue;
    const m = materialCount.get(p.material.itemId) ?? { qty: 0, name: p.material.name };
    m.qty++;
    materialCount.set(p.material.itemId, m);
  }
  const materials: ListRow[] = [...materialCount.entries()].map(([id, m]) => ({
    key: `materials:${id}`, section: 'materials', itemId: id, name: name(id, m.name), info: data.items.get(id) ?? null, patch: patchOf(id, data), qty: m.qty, dyes: [], note: '放進畫框或水族箱的內容物',
  }));

  const fixtures: ListRow[] = layout.fixtures.map((f, i) => ({
    key: `fixtures:${f.itemId}:${f.level}:${f.type}:${i}`, section: 'fixtures', itemId: f.itemId, name: name(f.itemId, f.name), info: data.items.get(f.itemId) ?? null, patch: patchOf(f.itemId, data),
    qty: 1, dyes: [], note: `${LEVEL[f.level] ?? f.level}${PART[f.type] ?? f.type}`,
  }));

  // 需要的染劑:每染一件用一瓶;顏色對不上任何染劑時取最接近的
  const dyeByItem = new Map<number, ListRow>();
  for (const [hex, qty] of dyeTotals) {
    const m = matchDye(hex, data.dyes);
    if (!m) continue;
    const existing = dyeByItem.get(m.dye.itemId);
    if (existing) {
      existing.qty += qty;
      continue;
    }
    dyeByItem.set(m.dye.itemId, {
      key: `dyes:${m.dye.itemId}`, section: 'dyes', itemId: m.dye.itemId, name: name(m.dye.itemId, `${m.dye.name}染劑`), info: data.items.get(m.dye.itemId) ?? null, patch: patchOf(m.dye.itemId, data),
      qty, dyes: [{ hex: m.dye.hex, dye: m.dye, approximate: m.approximate, qty }], note: m.approximate ? '顏色和檔案不完全相同,取最接近的染劑' : '',
    });
  }

  return {
    rows: { interior, exterior, fixtures, materials, dyes: [...dyeByItem.values()] },
    placedCount: layout.interior.length + layout.exterior.length,
    dyedCount: [...dyeTotals.values()].reduce((a, b) => a + b, 0),
  };
}
