#!/usr/bin/env node
// 產生 public/data/ 底下的物品與染劑資料(繁中服)。
// 來源:thewakingsands/ffxiv-datamining-tc 的 CSV(繁中服解包資料)。
// 用法:node tools/build-data.mjs [--refresh]
//   下載的 CSV 暫存在 tools/.cache/,加 --refresh 重新下載。
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from './csv.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(ROOT, 'tools', '.cache');
const OUT = join(ROOT, 'public', 'data');
const SOURCE = 'https://raw.githubusercontent.com/thewakingsands/ffxiv-datamining-tc/master';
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

/**
 * items[id] = [名稱, 圖示編號, 旗標, 商店價, 分類]
 * 旗標:bit0 = 無法交易(解包資料),bit1 = NPC 商店有賣,bit2 = 市場板可交易(Universalis)
 */
const items = {};
for (const r of item.rows) {
  const id = int(r[0]);
  const cat = int(r[I.cat]);
  if (!id || !r[I.name]) continue;
  if (!wanted.has(id) && !HOUSING_CATEGORIES.has(cat)) continue;
  const flags = (bool(r[I.untradable]) ? 1 : 0) | (soldByNpc.has(id) ? 2 : 0) | (marketable.has(id) ? 4 : 0);
  items[id] = [r[I.name], int(r[I.icon]), flags, int(r[I.price]), cat];
}

const meta = { generatedAt: new Date().toISOString(), source: 'thewakingsands/ffxiv-datamining-tc' };
await mkdir(OUT, { recursive: true });
await writeFile(join(OUT, 'items.json'), JSON.stringify({ ...meta, items }));
await writeFile(join(OUT, 'dyes.json'), JSON.stringify({ ...meta, dyes: dyes.sort((a, b) => a.shade - b.shade || a.order - b.order) }));
console.log(`物品 ${Object.keys(items).length} 筆、染劑 ${dyes.length} 種 → public/data/`);
