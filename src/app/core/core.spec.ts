import { toCsv, toText } from './export';
import { Dye, GameData, ItemInfo, iconUrl, matchDye, patchOf, toItemInfo } from './game-data';
import { LayoutFileError, decodeLayoutBytes, normalizeColor, parseLayout } from './layout-file';
import { MarketPrice, median, summarize } from './market';
import { CURRENT_PATCH, isUnreleased, laterPatches, patchLabel, restorePatch } from './patch';
import { priceRow, totals, unitPrice } from './pricing';
import { buildShoppingList } from './shopping-list';
import { ShopsFile, coordToFrac, craftOf, exchangesOf, placesOf } from './shops';

const dyes: Dye[] = [
  { id: 6, itemId: 5734, name: '煤煙黑', hex: '2B2923' },
  { id: 1, itemId: 5729, name: '素雪白', hex: 'E4DFD0' },
];

const info = (id: number, o: Partial<ItemInfo> = {}): ItemInfo => ({
  id, name: `物品${id}`, icon: 52000 + id, npcShop: false, marketable: true, priceMid: 0, category: 57, patch: 7.1, ...o,
});

const data: GameData = {
  items: new Map([
    [100, info(100, { name: '純白隔離牆' })],
    [200, info(200, { name: '林間檯燈', npcShop: true, priceMid: 3000 })],
    [300, info(300, { name: '契約', marketable: false })],
    [400, info(400, { name: '畫作' })],
    [500, info(500, { name: '純白內牆' })],
    [5734, info(5734, { name: '煤煙黑染劑', marketable: false, npcShop: true, priceMid: 216 })],
    [5729, info(5729, { name: '素雪白染劑', marketable: false, npcShop: true, priceMid: 216 })],
  ]),
  dyes,
  unnamed: [[900, 950, 7.4], [951, 951, 7.5]],
  generatedAt: '',
};

const layoutJson = JSON.stringify({
  houseSize: 'Large',
  interiorFixture: [
    { level: 'Ground Floor', type: 'Wall', name: 'Wall', itemId: 500 },
    { level: 'Main', type: 'Wall', name: 'Wall', itemId: 500 },
    { level: '', type: 'District', name: 'Minimalist', itemId: 0 },
  ],
  interiorFurniture: [
    { itemId: 100, name: 'Wall A', properties: { color: '2B292300' } },
    { itemId: 100, name: 'Wall A', properties: { color: '2B292300' } },
    { itemId: 100, name: 'Wall A', properties: {} },
    { itemId: 100, name: 'Wall A', properties: { color: 'E5DFD000' } },
    { itemId: 200, name: 'Lamp', properties: {} },
    { itemId: 300, name: 'Permit' },
    { itemId: 999, name: 'Frame', properties: { material: { itemId: 400, name: 'Painting' } } },
  ],
  exteriorFurniture: [],
});

describe('parseLayout 的座標單位', () => {
  const file = (extra: object) =>
    JSON.stringify({
      interiorFurniture: [{ itemId: 1, transform: { location: [0.5, -6, 7] } }],
      exteriorFurniture: [{ itemId: 2, transform: { location: [1, 2, 3] } }],
      ...extra,
    });

  it.each([
    ['沒有 interiorScale(Re:MakePlace,公分)', {}, [0.5, -6, 7]],
    ['interiorScale 100(公分)', { interiorScale: 100 }, [0.5, -6, 7]],
    ['interiorScale 1(遊戲內插件,公尺)', { interiorScale: 1 }, [50, -600, 700]],
    ['interiorScale 不合法時當作公分', { interiorScale: 0 }, [0.5, -6, 7]],
    ['interiorScale 是字串時當作公分', { interiorScale: '1' }, [0.5, -6, 7]],
    ['interiorScale 是負數時當作公分', { interiorScale: -1 }, [0.5, -6, 7]],
  ])('%s', (_, extra, cm) => {
    const l = parseLayout(file(extra), 'a.json');
    expect(l.interior[0].transform?.location).toEqual(cm);
  });

  it('庭具用 exteriorScale', () => {
    const l = parseLayout(file({ interiorScale: 1, exteriorScale: 1 }), 'a.json');
    expect(l.exterior[0].transform?.location).toEqual([100, 200, 300]);
  });
});

describe('parseLayout', () => {
  it('讀出家具、染色、畫框內容,並合併重複的房屋部件', () => {
    const l = parseLayout(layoutJson, 'a.json');
    expect(l.houseSize).toBe('Large');
    expect(l.interior.length).toBe(7);
    expect(l.interior[0].color).toBe('2B2923');
    expect(l.interior[2].color).toBe('');
    expect(l.interior[6].material?.itemId).toBe(400);
    // Main 視為一樓,和 Ground Floor 的同一個部件合併;District(itemId 0)略過
    expect(l.fixtures).toEqual([{ itemId: 500, name: 'Wall', level: 'Ground Floor', type: 'Wall' }]);
  });

  it('不是 JSON 或沒有家具清單時給出說明', () => {
    expect(() => parseLayout('not json', 'x')).toThrowError(LayoutFileError);
    expect(() => parseLayout('{"foo":1}', 'x')).toThrowError(/找不到家具清單/);
  });

  it('染色欄位只接受 6 或 8 碼十六進位', () => {
    expect(normalizeColor('2b292300')).toBe('2B2923');
    expect(normalizeColor('#A1B2C3')).toBe('A1B2C3');
    expect(normalizeColor('')).toBe('');
    expect(normalizeColor('red')).toBe('');
    expect(normalizeColor(42)).toBe('');
  });
});

/** 依指定編碼把文字轉成位元組(TextEncoder 只支援 UTF-8) */
function encode(text: string, encoding: 'utf-8' | 'utf-16le' | 'utf-16be', bom: boolean): Uint8Array {
  if (encoding === 'utf-8') {
    const body = new TextEncoder().encode(text);
    return bom ? new Uint8Array([0xef, 0xbb, 0xbf, ...body]) : body;
  }
  const out: number[] = bom ? (encoding === 'utf-16le' ? [0xff, 0xfe] : [0xfe, 0xff]) : [];
  for (let i = 0; i < text.length; i++) {
    const u = text.charCodeAt(i);
    if (encoding === 'utf-16le') out.push(u & 0xff, u >> 8);
    else out.push(u >> 8, u & 0xff);
  }
  return new Uint8Array(out);
}

describe('decodeLayoutBytes', () => {
  // 回歸:Re:MakePlace 存的佈局檔是 UTF-16 LE 加 BOM,以前用 file.text() 當 UTF-8 讀會打不開
  it.each([
    ['UTF-16 LE 加 BOM(Re:MakePlace)', 'utf-16le', true],
    ['UTF-16 LE 無 BOM', 'utf-16le', false],
    ['UTF-16 BE 加 BOM', 'utf-16be', true],
    ['UTF-16 BE 無 BOM', 'utf-16be', false],
    ['UTF-8 加 BOM', 'utf-8', true],
    ['UTF-8 無 BOM(MakePlace、插件)', 'utf-8', false],
  ] as const)('%s 可以解析', (_label, encoding, bom) => {
    const withChinese = layoutJson.replace('"Frame"', '"畫框"');
    const text = decodeLayoutBytes(encode(withChinese, encoding, bom));
    expect(text).toBe(withChinese);
    const l = parseLayout(text, 'a.json');
    expect(l.interior.length).toBe(7);
    expect(l.interior[6].name).toBe('畫框');
  });

  it('空檔案回傳空字串,交給 parseLayout 報錯', () => {
    expect(decodeLayoutBytes(new Uint8Array())).toBe('');
    expect(() => parseLayout('', 'x')).toThrowError(LayoutFileError);
  });
});

describe('matchDye', () => {
  it('完全相同的顏色直接對應', () => {
    expect(matchDye('2B2923', dyes)).toEqual({ dye: dyes[0], approximate: false });
  });
  it('對不上時取最接近的並標示近似', () => {
    expect(matchDye('E5DFD0', dyes)).toEqual({ dye: dyes[1], approximate: true });
  });
  it('沒有顏色回傳 null', () => {
    expect(matchDye('', dyes)).toBeNull();
  });
});

describe('道具版本', () => {
  it.each([
    ['已開放的', 7.15, 7.3, false],
    ['同一版', 7.3, 7.3, false],
    ['7.15 比 7.2 舊', 7.2, 7.15, true],
    ['較新的', 7.35, 7.3, true],
    ['查不到版本當作已開放', null, 7.3, false],
  ])('%s', (_, patch, server, expected) => expect(isUnreleased(patch, server)).toBe(expected));

  it('繁中資料還沒有的物品從區段查版本', () => {
    expect([100, 900, 950, 951, 952].map((id) => patchOf(id, data))).toEqual([7.1, 7.4, 7.4, 7.5, null]);
  });

  it('物品資料的版本 0 或缺少時為 null', () => {
    expect(toItemInfo(1, ['a', 0, 0, 0, 57, 0]).patch).toBeNull();
    expect(toItemInfo(1, ['a', 0, 0, 0, 57]).patch).toBeNull();
    expect(toItemInfo(1, ['a', 0, 0, 0, 57, 7.15]).patch).toBe(7.15);
  });

  it('選單只列目前版本之後的,由舊到新、不重複', () => {
    const [a, b] = [CURRENT_PATCH + 0.1, CURRENT_PATCH + 0.2];
    expect(laterPatches([b, 2, a, CURRENT_PATCH, b])).toEqual([a, b]);
  });

  it('App 的目前版本追上自選版本後,回到跟隨目前版本', () => {
    expect(restorePatch(CURRENT_PATCH + 0.1)).toBe(CURRENT_PATCH + 0.1);
    for (const v of [CURRENT_PATCH, 7, undefined, null, '7.9']) expect(restorePatch(v)).toBeNull();
  });

  it('整數版本補上 .0', () => expect([7, 7.15].map(patchLabel)).toEqual(['7.0', '7.15']));
});

describe('iconUrl', () => {
  it('依圖示編號組出資料夾與檔名', () => {
    expect(iconUrl(53286)).toBe('https://v2.xivapi.com/api/asset?path=ui/icon/053000/053286_hr1.tex&format=png');
    expect(iconUrl(0)).toBe('');
  });
});

describe('buildShoppingList', () => {
  const list = buildShoppingList(parseLayout(layoutJson, 'a.json'), data);

  it('同一物品合併數量並統計染色(多到少)', () => {
    const wall = list.rows.interior.find((r) => r.itemId === 100)!;
    expect(wall.name).toBe('純白隔離牆');
    expect(wall.qty).toBe(4);
    expect(wall.dyes.map((d) => [d.hex, d.qty])).toEqual([['2B2923', 2], ['', 1], ['E5DFD0', 1]]);
  });

  it('查不到繁中資料時用檔案裡的名稱', () => {
    expect(list.rows.interior.find((r) => r.itemId === 999)?.name).toBe('Frame');
  });

  it('算出需要的染劑瓶數,近似色歸到最接近的染劑', () => {
    expect(list.rows.dyes.map((r) => [r.itemId, r.qty])).toEqual([[5734, 2], [5729, 1]]);
    expect(list.rows.dyes[1].note).toContain('最接近');
    expect(list.dyedCount).toBe(3);
  });

  it('拆出畫框內容與房屋部件', () => {
    expect(list.rows.materials.map((r) => [r.itemId, r.qty])).toEqual([[400, 1]]);
    expect(list.rows.fixtures.map((r) => r.note)).toEqual(['一樓內牆']);
  });
});

describe('market', () => {
  it('中位數:奇數取中間,偶數取中間兩個的平均', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 10])).toBe(3);
    expect(median([])).toBeNull();
  });

  it('只計 7 日內、目前開放伺服器的成交與掛單', () => {
    const now = Date.UTC(2026, 11, 7);
    const day = 86400;
    const p = summarize(1, {
      recentHistory: [
        { pricePerUnit: 100, timestamp: now / 1000 - day, worldName: '泰坦' },
        { pricePerUnit: 300, timestamp: now / 1000 - 2 * day, worldName: '鳳凰' },
        { pricePerUnit: 9999, timestamp: now / 1000 - day, worldName: '拉姆' },
        { pricePerUnit: 1, timestamp: now / 1000 - 8 * day, worldName: '泰坦' },
      ],
      listings: [
        { pricePerUnit: 50, worldName: '拉姆' },
        { pricePerUnit: 120, worldName: '奧汀' },
        { pricePerUnit: 150, worldName: '泰坦' },
      ],
    }, now);
    expect(p.median7d).toBe(200);
    expect(p.sales).toBe(2);
    expect(p.minListing).toBe(120);
    expect(p.minListingWorld).toBe('奧汀');
  });
});

describe('unitPrice', () => {
  const m = (o: Partial<MarketPrice>): MarketPrice => ({ itemId: 1, median7d: null, sales: 0, salesCapped: false, minListing: null, minListingWorld: '', lastUpload: 0, ...o });

  it('依選擇的依據取價,沒有資料就改用另一種', () => {
    const i = info(1);
    expect(unitPrice(i, m({ median7d: 500, minListing: 400 }), 'median', true)).toMatchObject({ value: 500, source: 'median' });
    expect(unitPrice(i, m({ median7d: 500, minListing: 400, minListingWorld: '泰坦' }), 'ask', true)).toMatchObject({ value: 400, source: 'ask', world: '泰坦' });
    expect(unitPrice(i, m({ minListing: 400 }), 'median', true)).toMatchObject({ value: 400, source: 'ask-fallback' });
    expect(unitPrice(i, m({ median7d: 500 }), 'ask', true)).toMatchObject({ value: 500, source: 'median-fallback' });
    expect(unitPrice(i, m({}), 'median', true)).toMatchObject({ value: null, source: 'none' });
  });

  it('NPC 比較便宜時用商店價,比較貴時附上供參考', () => {
    const npc = info(1, { npcShop: true, priceMid: 3000 });
    expect(unitPrice(npc, m({ median7d: 6500 }), 'median', true)).toMatchObject({ value: 3000, source: 'npc' });
    expect(unitPrice(npc, m({ median7d: 2000 }), 'median', true)).toMatchObject({ value: 2000, source: 'median', npcPrice: 3000 });
  });

  it('市場不能交易:NPC 有賣用商店價,否則不計入', () => {
    expect(unitPrice(info(1, { marketable: false, npcShop: true, priceMid: 216 }), undefined, 'median', true)).toMatchObject({ value: 216, source: 'npc' });
    expect(unitPrice(info(1, { marketable: false }), undefined, 'median', true)).toMatchObject({ value: null, source: 'untradable' });
    expect(unitPrice(null, undefined, 'median', true)).toMatchObject({ value: null, source: 'none' });
  });

  it('市場價格還沒查完時標示查詢中', () => {
    expect(unitPrice(info(1), undefined, 'median', false)).toMatchObject({ value: null, source: 'loading' });
  });
});

describe('totals 與匯出', () => {
  const list = buildShoppingList(parseLayout(layoutJson, 'a.json'), data);
  const market = new Map<number, MarketPrice>([
    [100, { itemId: 100, median7d: 1000, sales: 5, salesCapped: false, minListing: 900, minListingWorld: '泰坦', lastUpload: 0 }],
    [400, { itemId: 400, median7d: 50, sales: 1, salesCapped: false, minListing: null, minListingWorld: '', lastUpload: 0 }],
  ]);
  const rows = [...list.rows.interior, ...list.rows.fixtures, ...list.rows.materials, ...list.rows.dyes].map((r) => priceRow(r, market, 'median', true));

  it('加總有價格的品項,另計沒有價格的品項與已購買小計', () => {
    const t = totals(rows, new Set(['interior:100']));
    // 牆 4×1000 + 檯燈 NPC 3000 + 畫 50 + 染劑 3×216;契約、畫框(999)、內牆(500 沒查到)不計入
    expect(t.all).toBe(4000 + 3000 + 50 + 648);
    expect(t.bySection.dyes).toBe(648);
    expect(t.missingKinds).toBe(3);
    expect(t.bought).toBe(4000);
  });

  it('CSV 有 BOM、標題列,並跳脫逗號', () => {
    const csv = toCsv(rows, new Set(), 7.3);
    expect(csv.startsWith('﻿分類,物品 ID,名稱')).toBe(true);
    expect(csv).toContain('室內家具,100,純白隔離牆,4,煤煙黑×2、不染色×1、素雪白(近似)×1,1000,7 日成交中位數,4000,');
    const tricky = toCsv([{ ...rows[0], name: 'A, "B"' }], new Set(), 7.3);
    expect(tricky).toContain(',"A, ""B""",');
  });

  it('匯出標示版本與尚未開放;繁中資料沒有的物品沿用檔案裡的名稱', () => {
    const layout = parseLayout(JSON.stringify({ interiorFurniture: [{ itemId: 100 }, { itemId: 900, name: 'New Shelf' }] }), 'x.json');
    const list = buildShoppingList(layout, data).rows.interior.map((r) => priceRow(r, new Map(), 'median', true));
    const lines = toCsv(list, new Set(), 7.3).split('\r\n');
    expect(lines[1]).toMatch(/,7\.1,$/);
    expect(lines[2]).toMatch(/^室內家具,900,New Shelf,.*,7\.4,尚未開放$/);
    expect(toText(list, 7.3)).toContain('New Shelf ×1(不染色×1)[7.4 尚未開放]');
    expect(toText(list, 7.4)).not.toContain('尚未開放');
  });

  it('文字清單依分類分段', () => {
    const text = toText(rows, 7.3);
    expect(text.split('\n')[0]).toBe('【室內家具】');
    expect(text).toContain('【染劑】\n煤煙黑染劑 ×2');
  });
});

describe('NPC 販售地點', () => {
  const shops: ShopsFile = {
    maps: { 's1h1/01': { file: 's1h1-01', sf: 400, region: '拉諾西亞', name: '海霧村', labels: [], marks: [] } },
    places: [['傢俱商人', '', 's1h1/01', 10.9, 11.5], ['雜用商人', '貿易人員', 'x0x0/00', 6.1, 6]],
    items: { '6637': [0, 1] },
    ex: { '5770': [[[[29, 2000], [33913, 5]], [0]]] },
    cur: { '29': ['金碟幣', 65025] },
    craft: { '5749': [['木工', 30], ['鍛造', 30], ['甲冑', 30], ['金工', 30], ['皮革', 30], ['裁縫', 30], ['鍊金', 30], ['烹調', 30]], '5770': [['鍊金', 50]] },
  };

  it('物品對到地點與地圖;沒有地圖時用地圖 Id 當地名', () => {
    const ps = placesOf(shops, 6637);
    expect(ps.map((p) => [p.npc, p.area, p.x])).toEqual([['傢俱商人', '海霧村', 10.9], ['雜用商人', 'x0x0/00', 6.1]]);
    expect(ps[1].map).toBeNull();
    expect(placesOf(shops, 1)).toEqual([]);
  });

  it('兌換地點附上兌換用的物品;查不到名稱時用編號', () => {
    const ex = exchangesOf(shops, 5770);
    expect(ex.length).toBe(1);
    expect(ex[0].npc).toBe('傢俱商人');
    expect(ex[0].cost).toEqual([{ name: '金碟幣', icon: 65025, count: 2000 }, { name: '#33913', icon: 0, count: 5 }]);
    expect(placesOf(shops, 6637)[0].cost).toEqual([]);
  });

  it('製作配方:八個生產職業都能做時合併', () => {
    expect(craftOf(shops, 5749)).toBe('任一生產職業 Lv 30');
    expect(craftOf(shops, 5770)).toBe('鍊金 Lv 50');
    expect(craftOf(shops, 1)).toBe('');
  });

  it('遊戲座標換成底圖比例,超出範圍時夾在 0~1', () => {
    expect(coordToFrac(1, 100)).toBe(0);
    expect(coordToFrac(21.5, 100)).toBeCloseTo(0.5);
    expect(coordToFrac(6.125, 400)).toBeCloseTo(0.5);
    expect(coordToFrac(99, 400)).toBe(1);
  });
});
