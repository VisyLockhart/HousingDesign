#!/usr/bin/env node
// 產生 public/data/ 底下的物品與染劑資料(繁中服)。
// 來源:thewakingsands/ffxiv-datamining-tc 的 CSV(繁中服解包資料)。
// 道具加入的版本來自 Teamcraft,缺的小版本用 tools/patch-fixes.json 補(D-0010)。
// 用法:node tools/build-data.mjs [--refresh] [--patch-fixes]
//   下載的檔案暫存在 tools/.cache/,加 --refresh 重新下載。
//   --patch-fixes 用 npm run models 抽出的 ItemData 重做 tools/patch-fixes.json(要先在這台電腦跑過轉檔)。
// 也產生 NPC 商店位置(public/data/shops.json)與用到的地圖底圖、地圖標示圖示
// (public/game/maps/*.webp、public/game/map-icons/*.png;已存在就略過)。底圖轉 WebP 需要 PATH 上有 ffmpeg。
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from './csv.mjs';
import { npcShopPlaces } from './npc-shops.mjs';
import { patchFixes, tcPatches, teamcraftPatches, unnamedRanges } from './patches.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(ROOT, 'tools', '.cache');
const OUT = join(ROOT, 'public', 'data');
const SOURCE = 'https://raw.githubusercontent.com/thewakingsands/ffxiv-datamining-tc/master';
const TEAMCRAFT = 'https://raw.githubusercontent.com/ffxiv-teamcraft/ffxiv-teamcraft/staging/libs/data/src/lib/json';
const PATCH_FIXES = join(ROOT, 'tools', 'patch-fixes.json');
const refresh = process.argv.includes('--refresh');

/** 房屋相關的物品分類(ItemUICategory):家具、房屋部件、庭具、畫作 */
const HOUSING_CATEGORIES = new Set([56, 57, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 95]);

async function sheet(name) {
  const file = join(CACHE, `${name}.csv`);
  const cached = await stat(file).then(() => true, () => false);
  if (!cached || refresh) {
    process.stdout.write(`下載 ${name}.csv … `);
    const res = await fetch(`${SOURCE}/${name}.csv`);
    if (!res.ok) throw new Error(`${name}.csv 下載失敗:HTTP ${res.status}`);
    await mkdir(CACHE, { recursive: true });
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
    console.log('完成');
  }
  const rows = parseCsv((await readFile(file, 'utf8')).replace(/^﻿/, ''));
  // 第 1 列是欄位序號,第 2 列是欄位名稱,第 3 列是型別,資料從第 4 列開始
  const names = rows[1];
  const col = (n) => {
    const i = names.indexOf(n);
    if (i < 0) throw new Error(`${name}.csv 沒有欄位 ${n}`);
    return i;
  };
  return { rows: rows.slice(3).filter((r) => r.length > 1), col };
}

async function teamcraft(name) {
  const file = join(CACHE, `teamcraft-${name}.json`);
  const cached = await stat(file).then(() => true, () => false);
  if (!cached || refresh) {
    process.stdout.write(`下載 Teamcraft ${name}.json … `);
    const res = await fetch(`${TEAMCRAFT}/${name}.json`);
    if (!res.ok) throw new Error(`Teamcraft ${name}.json 下載失敗:HTTP ${res.status}`);
    await mkdir(CACHE, { recursive: true });
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
    console.log('完成');
  }
  return JSON.parse(await readFile(file, 'utf8'));
}

const int = (s) => Number.parseInt(s, 10) || 0;
const bool = (s) => s === 'True';

const item = await sheet('Item');
const I = {
  name: item.col('Name'),
  icon: item.col('Icon'),
  cat: item.col('ItemUICategory'),
  untradable: item.col('IsUntradable'),
  price: item.col('Price{Mid}'),
};

// 會用到的物品:家具與庭具表裡的物品、房屋分類的物品、染劑
const wanted = new Set();
for (const [sheetName, column] of [['HousingFurniture', 'Item'], ['HousingYardObject', 'Item']]) {
  const s = await sheet(sheetName);
  const c = s.col(column);
  for (const r of s.rows) if (int(r[c]) > 0) wanted.add(int(r[c]));
}

const stain = await sheet('Stain');
const stainTransient = await sheet('StainTransient');
const stainItem = new Map(stainTransient.rows.map((r) => [int(r[0]), int(r[stainTransient.col('Item{1}')])]));
const S = { color: stain.col('Color'), shade: stain.col('Shade'), order: stain.col('SubOrder'), name: stain.col('Name2') };
const dyes = [];
for (const r of stain.rows) {
  const id = int(r[0]);
  const color = int(r[S.color]);
  const name = r[S.name];
  if (!id || !name) continue;
  const itemId = stainItem.get(id) ?? 0;
  if (itemId) wanted.add(itemId);
  dyes.push({ id, itemId, name, hex: color.toString(16).toUpperCase().padStart(6, '0'), shade: int(r[S.shade]), order: int(r[S.order]) });
}

// NPC 商店有賣的物品(用 gil 買)
const shop = await sheet('GilShopItem');
const shopItem = shop.col('Item');
const soldByNpc = new Set(shop.rows.map((r) => int(r[shopItem])).filter(Boolean));
/** 物品 → 賣它的 GilShop(GilShopItem 的鍵是「商店.序號」) */
const itemShops = new Map();
for (const r of shop.rows) {
  const it = int(r[shopItem]);
  if (!it) continue;
  const set = itemShops.get(it) ?? new Set();
  set.add(int(r[0].split('.')[0]));
  itemShops.set(it, set);
}

// 能在市場板交易的物品:以 Universalis 的清單為準(解包的 IsUntradable 和實際市場不一定一致,例如染劑)
const marketableFile = join(CACHE, 'marketable.json');
if (refresh || !(await stat(marketableFile).then(() => true, () => false))) {
  process.stdout.write('下載 Universalis 可交易清單 … ');
  const res = await fetch('https://universalis.app/api/v2/marketable');
  if (!res.ok) throw new Error(`可交易清單下載失敗:HTTP ${res.status}`);
  await writeFile(marketableFile, await res.text());
  console.log('完成');
}
const marketable = new Set(JSON.parse(await readFile(marketableFile, 'utf8')));

// 道具加入的版本
const patchNames = await teamcraft('patch-names');
const teamcraftPatch = teamcraftPatches(await teamcraft('item-patch'), patchNames);
if (process.argv.includes('--patch-fixes')) {
  const dump = JSON.parse(await readFile(join(CACHE, 'models', 'raw', 'core.json'), 'utf8'));
  const fixes = patchFixes(teamcraftPatch, patchNames, dump['MakePlace/Content/Data/ItemData.uasset'][0].Rows);
  await writeFile(PATCH_FIXES, JSON.stringify(fixes, null, 1) + '\n');
  console.log(`版本修正 ${Object.keys(fixes).length} 筆 → tools/patch-fixes.json`);
}
const patches = tcPatches(teamcraftPatch, JSON.parse(await readFile(PATCH_FIXES, 'utf8')));

/**
 * items[id] = [名稱, 圖示編號, 旗標, 商店價, 分類, 版本]
 * 版本:繁中服在哪個版本開放,例如 7.15;查不到為 0
 * 旗標:bit0 = 無法交易(解包資料),bit1 = NPC 商店有賣,bit2 = 市場板可交易(Universalis)
 */
const items = {};
for (const r of item.rows) {
  const id = int(r[0]);
  const cat = int(r[I.cat]);
  if (!id || !r[I.name]) continue;
  if (!wanted.has(id) && !HOUSING_CATEGORIES.has(cat)) continue;
  const flags = (bool(r[I.untradable]) ? 1 : 0) | (soldByNpc.has(id) ? 2 : 0) | (marketable.has(id) ? 4 : 0);
  items[id] = [r[I.name], int(r[I.icon]), flags, int(r[I.price]), cat, patches.get(id) ?? 0];
}

const meta = { generatedAt: new Date().toISOString(), source: 'thewakingsands/ffxiv-datamining-tc' };
await mkdir(OUT, { recursive: true });
// 繁中資料裡還沒有的物品:佈局檔用到時,才知道是還沒開放的版本
const unnamed = unnamedRanges(patches, new Set(item.rows.filter((r) => r[I.name]).map((r) => int(r[0]))));
await writeFile(join(OUT, 'items.json'), JSON.stringify({ ...meta, items, unnamed }));
await writeFile(join(OUT, 'dyes.json'), JSON.stringify({ ...meta, dyes: dyes.sort((a, b) => a.shade - b.shade || a.order - b.order) }));
console.log(`物品 ${Object.keys(items).length} 筆、染劑 ${dyes.length} 種 → public/data/`);

// ── NPC 商店位置 ──
// shops.json:
//   places[i] = [NPC 名稱, 稱號, 地圖 Id, x, y](遊戲內地圖座標)
//   items[物品] = [places 索引…](用 gil 買)
//   ex[物品] = [[[兌換用的物品, 數量]…], [places 索引…]]…(SpecialShop 兌換)
//   cur[物品] = [名稱, 圖示](兌換用的貨幣、票據等)
//   craft[物品] = [[職業, 等級]…](製作配方)
const shopPlaces = await npcShopPlaces(sheet);
const places = [];
const placeIndex = new Map();
const shopItems = {};
const usedMaps = new Set();
const placeIdx = (shopId) =>
  (shopPlaces.get(shopId) ?? []).map((p) => {
    const key = `${p.npc}|${p.title}|${p.map}|${p.x}|${p.y}`;
    if (!placeIndex.has(key)) {
      placeIndex.set(key, places.length);
      places.push([p.npc, p.title, p.map, p.x, p.y]);
      usedMaps.add(p.map);
    }
    return placeIndex.get(key);
  });
for (const id of Object.keys(items)) {
  const idx = new Set();
  for (const s of itemShops.get(Number(id)) ?? []) for (const i of placeIdx(s)) idx.add(i);
  if (idx.size) shopItems[id] = [...idx];
}

// 兌換(SpecialShop)。UseCurrencyType 16 的商店用小編號代表工票,其餘的兌換物品欄就是物品 Id
const SCRIP = { 2: 33913, 4: 33914, 6: 41784, 7: 41785 };
const special = await sheet('SpecialShop');
const SC = { type: special.col('UseCurrencyType') };
const exchanges = new Map();
for (const r of special.rows) {
  const shopId = int(r[0]);
  const type = int(r[SC.type]);
  for (let i = 0; i < 60; i++) {
    const it = int(r[special.col(`Item{Receive}[${i}][0]`)]);
    if (!items[it]) continue;
    const cost = [];
    for (let j = 0; j < 3; j++) {
      let c = int(r[special.col(`Item{Cost}[${i}][${j}]`)]);
      const n = int(r[special.col(`Count{Cost}[${i}][${j}]`)]);
      if (!c || !n) continue;
      if (type === 16 && SCRIP[c]) c = SCRIP[c];
      cost.push([c, n]);
    }
    if (!cost.length) continue;
    const list = exchanges.get(it) ?? [];
    const key = JSON.stringify(cost);
    let e = list.find((x) => JSON.stringify(x[0]) === key);
    if (!e) list.push((e = [cost, []]));
    for (const p of placeIdx(shopId)) if (!e[1].includes(p)) e[1].push(p);
    exchanges.set(it, list);
  }
}
// 找不到 NPC 的兌換(大多是已結束的活動)不列出
const ex = {};
const usedCur = new Set();
for (const [it, list] of exchanges) {
  const found = list.filter((e) => e[1].length);
  if (!found.length) continue;
  ex[it] = found;
  for (const [cost] of found) for (const [c] of cost) usedCur.add(c);
}
const cur = {};
for (const r of item.rows) {
  const id = int(r[0]);
  if (usedCur.has(id)) cur[id] = [r[I.name], int(r[I.icon])];
}

// 製作配方:職業(CraftType)與等級
const recipe = await sheet('Recipe');
const craftType = await sheet('CraftType');
const levelTable = await sheet('RecipeLevelTable');
const jobName = new Map(craftType.rows.map((r) => [int(r[0]), r[craftType.col('Name')]]));
const jobLevel = new Map(levelTable.rows.map((r) => [int(r[0]), int(r[levelTable.col('ClassJobLevel')])]));
const RC = { result: recipe.col('Item{Result}'), type: recipe.col('CraftType'), level: recipe.col('RecipeLevelTable') };
const craft = {};
for (const r of recipe.rows) {
  const it = int(r[RC.result]);
  if (!items[it]) continue;
  const entry = [jobName.get(int(r[RC.type])) ?? '', jobLevel.get(int(r[RC.level])) ?? 0];
  const list = (craft[it] ??= []);
  if (!list.some((x) => x[0] === entry[0])) list.push(entry);
}

// 地圖:繁中地名、官方標示(座標換成 0~1 的比例,和 eranaut 的 maps.json 相同)
const placeName = await sheet('PlaceName');
const pn = new Map(placeName.rows.map((r) => [int(r[0]), r[placeName.col('Name')]]));
const mapSheet = await sheet('Map');
const MC = {
  id: mapSheet.col('Id'), sf: mapSheet.col('SizeFactor'), range: mapSheet.col('MapMarkerRange'),
  region: mapSheet.col('PlaceName{Region}'), name: mapSheet.col('PlaceName'), sub: mapSheet.col('PlaceName{Sub}'),
};
const marker = await sheet('MapMarker');
const KC = { x: marker.col('X'), y: marker.col('Y'), icon: marker.col('Icon'), text: marker.col('PlaceName{Subtext}') };
const maps = {};
const mapIcons = new Set();
for (const r of mapSheet.rows) {
  const id = r[MC.id];
  if (!usedMaps.has(id) || maps[id]) continue;
  const range = r[MC.range];
  const labels = [];
  const marks = [];
  for (const m of marker.rows) {
    if (m[0].split('.')[0] !== range) continue;
    const x = +(Number(m[KC.x]) / 2048).toFixed(4);
    const y = +(Number(m[KC.y]) / 2048).toFixed(4);
    const n = pn.get(int(m[KC.text])) || '';
    const icon = int(m[KC.icon]);
    if (icon) {
      mapIcons.add(icon);
      marks.push(n ? { i: icon, x, y, n } : { i: icon, x, y });
    } else if (n) labels.push({ n, x, y });
  }
  // 子地名:擴建區是「[擴建區]海霧村」,標成「海霧村(擴建區)」;和主地名重複的不加
  const main = pn.get(int(r[MC.name])) || '';
  const subName = pn.get(int(r[MC.sub])) || '';
  const tag = subName.match(/^\[(.+?)\]/)?.[1] ?? (subName && !main.includes(subName) ? subName : '');
  maps[id] = {
    file: id.replace('/', '-'),
    sf: int(r[MC.sf]),
    region: pn.get(int(r[MC.region])) || '',
    name: main + (tag ? `(${tag})` : ''),
    labels,
    marks,
  };
}
await writeFile(join(OUT, 'shops.json'), JSON.stringify({
  ...meta,
  _license: '地名、NPC 名稱來自 thewakingsands/ffxiv-datamining-tc;地圖底圖與圖示為 FINAL FANTASY XIV © SQUARE ENIX CO., LTD.',
  maps, places, items: shopItems, ex, cur, craft,
}));
console.log(`NPC 商店:${Object.keys(shopItems).length} 種物品;兌換 ${Object.keys(ex).length} 種;製作 ${Object.keys(craft).length} 種;${places.length} 個地點、${Object.keys(maps).length} 張地圖 → public/data/shops.json`);

// 地圖底圖與標示圖示:只在這裡向 XIVAPI 下載一次,執行時不連外
const GAME = join(ROOT, 'public', 'game');
await mkdir(join(GAME, 'maps'), { recursive: true });
await mkdir(join(GAME, 'map-icons'), { recursive: true });
const exists = (f) => stat(f).then(() => true, () => false);
async function download(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return Buffer.from(await res.arrayBuffer());
}
const tmp = await mkdtemp(join(tmpdir(), 'fl-maps-'));
try {
  for (const [id, m] of Object.entries(maps)) {
    const out = join(GAME, 'maps', `${m.file}.webp`);
    if (await exists(out)) continue;
    const [terr, idx] = id.split('/');
    const jpg = join(tmp, `${m.file}.jpg`);
    await writeFile(jpg, await download(`https://v2.xivapi.com/api/asset/map/${terr}/${idx}`));
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', jpg, '-vf', 'scale=1536:-1', '-c:v', 'libwebp', '-quality', '72', out]);
    console.log('地圖', id);
  }
  for (const icon of mapIcons) {
    const out = join(GAME, 'map-icons', `${icon}.png`);
    if (await exists(out)) continue;
    const p = String(icon).padStart(6, '0');
    await writeFile(out, await download(`https://v2.xivapi.com/api/asset?path=ui/icon/${p.slice(0, 3)}000/${p}.tex&format=png`));
  }
} finally {
  await rm(tmp, { recursive: true, force: true });
}
