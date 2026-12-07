// NPC 商店位置:GilShop / SpecialShop(兌換)→ 哪些 NPC(含 TopicSelect、PreHandler、CustomTalk 的轉接)→ Level 的地圖與座標。
// 由 build-data.mjs 匯入使用。
const GILSHOP = [262144, 327679];
const SPECIALSHOP = [1769472, 1835007];
const CUSTOMTALK = [720896, 786431];
const TOPIC = [3276800, 3342335];
const PREHANDLER = [3538944, 3604479];
const inRange = (v, [a, b]) => v >= a && v <= b;

/**
 * @param sheet  async (name) => { rows, col }
 * @returns Map<商店 Id(GilShop 或 SpecialShop), Array<{ npc, title, map, x, y }>>(座標是遊戲地圖座標,取到小數一位)
 */
export async function npcShopPlaces(sheet) {
  const int = (s) => Number.parseInt(s, 10) || 0;

  const topic = await sheet('TopicSelect');
  const topicShops = new Map();
  for (const r of topic.rows) {
    const shops = [];
    for (let i = 0; i < 10; i++) shops.push(int(r[topic.col(`Shop[${i}]`)]));
    topicShops.set(int(r[0]), shops.filter(Boolean));
  }
  const pre = await sheet('PreHandler');
  const preTarget = new Map(pre.rows.map((r) => [int(r[0]), int(r[pre.col('Target')])]));
  const talk = await sheet('CustomTalk');
  const talkArgs = new Map();
  {
    const cols = [];
    for (let i = 0; i < 30; i++) {
      try { cols.push(talk.col(`Script{Arg}[${i}]`)); } catch { break; }
    }
    for (const r of talk.rows) talkArgs.set(int(r[0]), cols.map((c) => int(r[c])).filter(Boolean));
  }

  /** 一個 ENpcData 值展開成它最後指向的 GilShop / SpecialShop */
  const expand = (v, out, depth = 0) => {
    if (depth > 4 || !v) return;
    if (inRange(v, GILSHOP) || inRange(v, SPECIALSHOP)) out.add(v);
    else if (inRange(v, TOPIC)) for (const s of topicShops.get(v) ?? []) expand(s, out, depth + 1);
    else if (inRange(v, PREHANDLER)) expand(preTarget.get(v), out, depth + 1);
    else if (inRange(v, CUSTOMTALK)) for (const s of talkArgs.get(v) ?? []) expand(s, out, depth + 1);
  };

  const npc = await sheet('ENpcBase');
  const dataCols = [];
  for (let i = 0; i < 32; i++) dataCols.push(npc.col(`ENpcData[${i}]`));
  const npcShops = new Map();
  for (const r of npc.rows) {
    const out = new Set();
    for (const c of dataCols) expand(int(r[c]), out);
    if (out.size) npcShops.set(int(r[0]), out);
  }

  const res = await sheet('ENpcResident');
  const R = { name: res.col('Singular'), title: res.col('Title') };
  const npcName = new Map(res.rows.map((r) => [int(r[0]), [r[R.name], r[R.title]]]));

  const map = await sheet('Map');
  const M = { id: map.col('Id'), sf: map.col('SizeFactor'), ox: map.col('Offset{X}'), oy: map.col('Offset{Y}') };
  const mapInfo = new Map(map.rows.map((r) => [int(r[0]), { id: r[M.id], sf: int(r[M.sf]), ox: int(r[M.ox]), oy: int(r[M.oy]) }]));

  const level = await sheet('Level');
  const L = { x: level.col('X'), z: level.col('Z'), type: level.col('Type'), obj: level.col('Object'), map: level.col('Map') };
  const toCoord = (v, offset, sf) => {
    const c = sf / 100;
    // 遊戲顯示的座標是無條件捨去到小數一位
    return Math.floor(((41 / c) * (((v + offset) * c + 1024) / 2048) + 1) * 10) / 10;
  };
  const places = new Map();
  for (const r of level.rows) {
    if (int(r[L.type]) !== 8) continue;
    const id = int(r[L.obj]);
    const shops = npcShops.get(id);
    const m = mapInfo.get(int(r[L.map]));
    if (!shops || !m || !m.id) continue;
    const [name, title] = npcName.get(id) ?? ['', ''];
    if (!name) continue;
    const p = { npc: name, title, map: m.id, x: toCoord(Number(r[L.x]), m.ox, m.sf), y: toCoord(Number(r[L.z]), m.oy, m.sf) };
    for (const s of shops) {
      const list = places.get(s) ?? [];
      if (!list.some((q) => q.npc === p.npc && q.map === p.map)) list.push(p);
      places.set(s, list);
    }
  }
  return places;
}
