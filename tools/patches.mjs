// 道具在哪個版本加入(D-0010)。純邏輯,測試在 patches.spec.mjs。
// 主要來源是 Teamcraft 的 item-patch.json;它的版本清單缺少的小版本用 Re:MakePlace 的 Patch 補。

/** Teamcraft 把 6.15~6.25 的道具也記成 6.28,這一版一律改看 Re:MakePlace */
const MERGED = 6.28;

/**
 * 國際服版本 → 繁中服實際開放的版本。只列已經確認不同的。
 * 7.31:繁中服 7.3 就有(2026-12-27 確認市場板有掛單與成交)。
 */
const TC_PATCH = new Map([[7.31, 7.3]]);

/** Teamcraft 的兩份檔案 → Map<物品 ID, 版本> */
export function teamcraftPatches(itemPatch, patchNames) {
  const out = new Map();
  for (const [id, key] of Object.entries(itemPatch)) {
    const n = Number.parseFloat(patchNames[key]?.version);
    if (n > 0) out.set(Number(id), n);
  }
  return out;
}

/**
 * 用 Re:MakePlace 的 ItemData 找出要修正的道具:{ <物品 ID>: 版本 }。
 * 只在 Teamcraft 標 6.28,或 Re:MakePlace 的版本不在 Teamcraft 的版本清單時修正;其他不一致以 Teamcraft 為準。
 */
export function patchFixes(teamcraft, patchNames, rows) {
  const known = new Set(Object.values(patchNames).map((p) => Number.parseFloat(p.version)));
  const fixes = {};
  for (const [id, row] of Object.entries(rows)) {
    const n = Number.parseFloat(row.Properties?.find((p) => p.Key === 'Patch')?.Value);
    const tc = teamcraft.get(Number(id));
    if (!(n > 0) || n === tc) continue;
    if (tc === undefined || tc === MERGED || !known.has(n)) fixes[id] = n;
  }
  return fixes;
}

/** 合併修正並換成繁中服的版本 */
export function tcPatches(teamcraft, fixes) {
  const out = new Map(teamcraft);
  for (const [id, n] of Object.entries(fixes)) out.set(Number(id), n);
  for (const [id, n] of out) if (TC_PATCH.has(n)) out.set(id, TC_PATCH.get(n));
  return out;
}

/** 繁中資料裡還沒有名稱的物品,壓成 [起始 ID, 結束 ID, 版本] 的區段(依 ID 排序) */
export function unnamedRanges(patches, named) {
  const out = [];
  for (const id of [...patches.keys()].filter((i) => !named.has(i)).sort((a, b) => a - b)) {
    const last = out.at(-1);
    const n = patches.get(id);
    if (last && last[1] === id - 1 && last[2] === n) last[1] = id;
    else out.push([id, id, n]);
  }
  return out;
}
