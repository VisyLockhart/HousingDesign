// npm run models:從 Re:MakePlace 的資源檔產生 3D 檢視的模型與對照資料(D-0008 第 2、3 節)。
//
//   npm run models -- --remake <Re:MakePlace 資料夾>     (或設環境變數 REMAKEPLACE_DIR)
//   --refresh   重新匯出所有模型與貼圖(Re:MakePlace 改版時)
//
// 需要 Docker。產生:
//   public/data/3d/models.json、shells.json         對照資料(進 git)
//   tools/.cache/models/dist/                        壓縮後的模型(不進 git,另外上傳,見 D-0008 第 6 節)
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cat from './models/catalog.mjs';
import { KTX_SCRIPT, TextureBank, createIO, materialDocument, processDocument, writeGlb } from './models/compress.mjs';
import { buildImage, extract, run } from './models/docker.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const WORK = join(ROOT, 'tools/.cache/models');
const RAW = join(WORK, 'raw');
const GLTF = join(WORK, 'gltf');
const DIST = join(WORK, 'dist');
const DATA = join(ROOT, 'public/data/3d');

const args = process.argv.slice(2);
const refresh = args.includes('--refresh');
const remake = args.includes('--remake') ? args[args.indexOf('--remake') + 1] : process.env.REMAKEPLACE_DIR;
if (!remake || !existsSync(join(remake, 'MakePlace/Content/Paks'))) {
  console.error('找不到 Re:MakePlace。用 --remake <資料夾> 或環境變數 REMAKEPLACE_DIR 指定(資料夾裡要有 MakePlace/Content/Paks)');
  process.exit(1);
}
const mounts = { remake, work: WORK, usmapDir: join(ROOT, 'tools/models') };
if (refresh) for (const d of [GLTF, DIST, join(WORK, 'tex')]) rmSync(d, { recursive: true, force: true });
for (const d of [RAW, GLTF, DIST, DATA]) mkdirSync(d, { recursive: true });

const MAPS = { Small: 'XIVSmallHouse', Medium: 'XIVMediumHouse', Large: 'XIVLargeHouse', Apartment: 'XIVApartment' };
/** 佈局檔 District 名稱 → 內裝風格資料夾。只有 Mist 用真實佈局檔確認過,其他照遊戲英文名推測(有異議可改) */
const STYLE_ALIASES = {
  Mist: 'Mist',
  'The Goblet': 'Goblet',
  'The Lavender Beds': 'LavBed',
  Shirogane: 'Shirogane',
  Empyreum: 'Empyreum',
};

const step = (s) => console.log(`\n== ${s}`);
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const container = (p) => '/work/' + relative(WORK, p).replaceAll('\\', '/');
function extractTo(cmd, list, out) {
  const listFile = join(RAW, `${cmd}-list.txt`);
  writeFileSync(listFile, list.join('\n'));
  const log = extract(mounts, cmd, container(listFile), ...(out ? [container(out)] : []));
  const fails = log.split('\n').filter((l) => l.startsWith('FAIL'));
  for (const f of fails.slice(0, 20)) console.warn('  ' + f);
  if (fails.length > 20) console.warn(`  …另有 ${fails.length - 20} 個失敗`);
  return fails.length;
}

// ---------------------------------------------------------------------------
step('建置轉檔環境(Docker 映像檔)');
buildImage();

step('列出資源');
extract(mounts, 'list');
const files = readJson(join(RAW, 'files.json'));
const fileSet = new Set(files);
const styles = cat.listStyles(files);
console.log(`  ${files.length} 個資源;內裝風格 ${styles.join('、')}`);

step('讀取物品、染劑、房型地圖');
const core = join(RAW, 'core.json');
extractTo('json', ['MakePlace/Content/Data/ItemData.uasset', 'MakePlace/Content/Data/Dyes.uasset', ...Object.values(MAPS).map((m) => `MakePlace/Content/Maps/${m}.umap`)], core);
const coreDump = readJson(core);
const itemRows = coreDump['MakePlace/Content/Data/ItemData.uasset'][0].Rows;
const dyeRows = coreDump['MakePlace/Content/Data/Dyes.uasset'][0].Rows;

step('房屋本體');
const shells = {};
for (const [size, map] of Object.entries(MAPS)) shells[size] = cat.buildShell(coreDump[`MakePlace/Content/Maps/${map}.umap`], styles);
/** 房屋本體用到的模型與材質,{style} 展開成每一種風格(該風格沒有的就跳過) */
const expand = (key) => (key.includes('{style}') ? styles.map((s) => key.replace('{style}', s)) : [key]);
const keyToPkg = (key) => `MakePlace/Content/${key}.uasset`;
const shellMeshKeys = new Set();
const shellMatKeys = new Set();
for (const s of Object.values(shells))
  for (const c of s.components) {
    for (const k of expand(c.mesh)) if (fileSet.has(keyToPkg(k))) shellMeshKeys.add(k);
    for (const m of c.materials ?? []) if (m && !m.startsWith('{')) for (const k of expand(m)) if (fileSet.has(keyToPkg(k))) shellMatKeys.add(k);
  }

step('判斷資源種類(模型或材質)與模型的材質槽');
const isTexture = (p) => /_[a-z]{1,2}\.uasset$/.test(p) || /_T\.uasset$/.test(p);
const candidates = files.filter((p) => {
  if (!/^MakePlace\/Content\/(GameAssets|HouseAssets|YardAssets)\//.test(p)) return false;
  return cat.isFolderNamesake(p);
});
for (const k of shellMeshKeys) candidates.push(keyToPkg(k));
const typesFile = join(RAW, 'types.json');
extractTo('types', [...new Set(candidates)].filter((p) => !isTexture(p)), typesFile);
const typeInfo = readJson(typesFile);
const types = Object.fromEntries(Object.entries(typeInfo).map(([k, v]) => [k, v.types]));

step('物品 → 模型');
const items = cat.mapItems(itemRows, types);
const dyes = cat.dyeTable(dyeRows);
const counts = {};
for (const v of Object.values(items)) counts[v.how] = (counts[v.how] ?? 0) + 1;
console.log(`  ${Object.keys(items).length} 件:` + Object.entries(counts).map(([k, n]) => `${k} ${n}`).join('、'));

const meshPkgs = new Set(Object.values(items).flatMap((v) => (v.mesh ? [v.mesh] : [])));
for (const k of shellMeshKeys) if (types[keyToPkg(k)]?.includes('StaticMesh')) meshPkgs.add(keyToPkg(k));
const matPkgs = new Set(Object.values(items).flatMap((v) => (v.material ? [v.material] : [])));
for (const k of shellMatKeys) matPkgs.add(keyToPkg(k));

step('材質');
/** 每個模型的材質槽:材質名稱 → 封裝檔路徑 */
const slotsOf = (meshPkg) => (typeInfo[meshPkg]?.materials ?? []).map(cat.ueToPkg).filter(Boolean);
const matDumpFile = join(RAW, 'materials.json');
const matDump = {};
let want = new Set([...matPkgs, ...[...meshPkgs].flatMap(slotsOf)]);
for (let round = 0; want.size && round < 8; round++) {
  extractTo('json', [...want], matDumpFile);
  Object.assign(matDump, readJson(matDumpFile));
  // 母材質若也是材質實例,下一輪補讀
  want = new Set();
  for (const ex of Object.values(matDump)) {
    const parent = cat.ueToPkg(ex.find((e) => e.Type === 'MaterialInstanceConstant')?.Properties?.Parent?.ObjectPath);
    if (parent && !(parent in matDump) && fileSet.has(parent)) want.add(parent);
  }
}
writeFileSync(matDumpFile, JSON.stringify(matDump));
const matInfo = new Map();
const infoOfPkg = (pkg) => {
  if (!matInfo.has(pkg)) matInfo.set(pkg, matDump[pkg] ? cat.resolveMaterial(pkg, matDump) : null);
  return matInfo.get(pkg);
};
console.log(`  ${Object.keys(matDump).length} 個材質`);

step('匯出模型(GLB)');
const glbOf = (pkg) => join(GLTF, pkg.replace(/\.uasset$/, '.glb'));
const pngOf = (pkg) => {
  const p = join(GLTF, pkg.replace(/\.uasset$/, '.png'));
  return existsSync(p) ? readFileSync(p) : null;
};
const todo = [...meshPkgs].filter((p) => !existsSync(glbOf(p)));
console.log(`  ${meshPkgs.size} 個模型,要匯出 ${todo.length} 個`);
let exportFails = 0;
for (let i = 0; i < todo.length; i += 200) {
  exportFails += extractTo('gltf', todo.slice(i, i + 200));
  console.log(`  ${Math.min(i + 200, todo.length)} / ${todo.length}`);
}
// 材質用到、但匯出模型時沒跟著輸出的貼圖(只有材質的檔案、共用貼圖)
const texNeeded = new Set();
for (const pkg of [...matPkgs, ...[...meshPkgs].flatMap(slotsOf)]) {
  const info = infoOfPkg(pkg);
  for (const t of Object.values(info?.textures ?? {})) if (!pngOf(t) && fileSet.has(t)) texNeeded.add(t);
}
if (texNeeded.size) {
  console.log(`  補匯出 ${texNeeded.size} 張貼圖`);
  exportFails += extractTo('gltf', [...texNeeded]);
}

step('壓縮:登記貼圖');
const io = await createIO();
const bank = new TextureBank(join(WORK, 'tex'));
const meshJobs = [...meshPkgs].filter((p) => existsSync(glbOf(p)));
/** GLB 的材質名稱是材質實例的名稱;順便記下材質槽編號,房屋本體換材質時用 */
const infoForMesh = (pkg) => {
  const byName = new Map(slotsOf(pkg).map((m, i) => [m.split('/').at(-1).replace(/\.uasset$/, ''), [m, i]]));
  return (name) => {
    const hit = byName.get(name);
    const info = hit && infoOfPkg(hit[0]);
    return info ? { ...info, slot: hit[1] } : null;
  };
};
const materialDoc = (pkg) => materialDocument(pkg.split('/').at(-1).replace(/\.uasset$/, ''));
for (const pkg of meshJobs) await processDocument(await io.read(glbOf(pkg)), infoForMesh(pkg), pngOf, bank, false);
for (const pkg of matPkgs) await processDocument(materialDoc(pkg), () => infoOfPkg(pkg), pngOf, bank, false, true);

step('壓縮:貼圖轉 KTX2(容器)');
const pending = bank.pending();
console.log(`  ${bank.jobs.size} 張不重複的貼圖,要轉 ${pending.length} 張`);
if (pending.length) {
  const listFile = join(WORK, 'tex', 'pending.txt');
  writeFileSync(listFile, pending.join('\n') + '\n');
  run(mounts, ['sh', '-c', KTX_SCRIPT, 'sh', '/work/tex', '/work/tex/pending.txt']);
}

step('壓縮:輸出模型');
rmSync(DIST, { recursive: true, force: true });
const distKey = (prefix, pkg) => `${prefix}/${cat.pkgToKey(pkg)}.glb`;
const written = new Set();
for (const [i, pkg] of meshJobs.entries()) {
  const doc = await io.read(glbOf(pkg));
  await processDocument(doc, infoForMesh(pkg), pngOf, bank, true);
  await writeGlb(io, doc, join(DIST, distKey('m', pkg)), DIST, bank);
  written.add(pkg);
  if ((i + 1) % 250 === 0) console.log(`  ${i + 1} / ${meshJobs.length}`);
}
for (const pkg of matPkgs) {
  if (!infoOfPkg(pkg)) continue;
  const doc = materialDoc(pkg);
  await processDocument(doc, () => infoOfPkg(pkg), pngOf, bank, true, true);
  await writeGlb(io, doc, join(DIST, distKey('mat', pkg)), DIST, bank);
  written.add(pkg);
}

step('對照資料');
const now = new Date().toISOString();
const source = 'Re:MakePlace 資源檔(npm run models)';
const outItems = {};
for (const [id, v] of Object.entries(items)) {
  const e = {};
  if (v.mesh && written.has(v.mesh)) e.mesh = distKey('m', v.mesh);
  if (v.material && written.has(v.material)) e.material = distKey('mat', v.material);
  if (!e.mesh && !e.material) continue;
  const props = cat.itemProps(itemRows[id]);
  const dye = props.Dye ? dyes[cat.normalizeName(props.Dye)] : undefined;
  if (dye) e.dye = dye;
  if (itemRows[id].Dyeable) e.dyeable = true;
  outItems[id] = e;
}
writeFileSync(
  join(DATA, 'models.json'),
  JSON.stringify({ generatedAt: now, source, items: outItems, dyes }),
);

const existsKey = (prefix, key) => written.has(keyToPkg(key)) && distKey(prefix, keyToPkg(key));
const outShells = {};
for (const [size, s] of Object.entries(shells)) {
  outShells[size] = {
    defaultStyle: s.defaultStyle,
    components: s.components.map((c) => {
      const missing = cat.stylesMissing([c.mesh], styles, (k) => existsKey('m', k));
      const out = { ...c, mesh: `m/${c.mesh}.glb` };
      if (c.materials) out.materials = c.materials.map((m) => (m && !m.startsWith('{') ? `mat/${m}.glb` : m));
      // 內裝風格沒有的材質(DarkMinimalist 沒有 MI_Ceiling):頁面改用模型自帶的材質,不去讀不存在的檔
      const matMissing = cat.stylesMissing(c.materials ?? [], styles, (k) => existsKey('mat', k));
      if (matMissing.length) out.materialMissingStyles = matMissing;
      if (missing.length) out.missingStyles = missing;
      else if (!c.mesh.includes('{style}') && !existsKey('m', c.mesh)) out.missing = true;
      return out;
    }),
    lights: s.lights,
  };
}
writeFileSync(
  join(DATA, 'shells.json'),
  JSON.stringify({ generatedAt: now, source, styles, styleAliases: STYLE_ALIASES, sizes: outShells }),
);

step('大小');
const sizes = { m: [0, 0], mat: [0, 0], t: [0, 0] };
const walk = (d) => {
  for (const f of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, f.name);
    if (f.isDirectory()) walk(p);
    else {
      const k = relative(DIST, p).split(/[\\/]/)[0];
      sizes[k][0]++;
      sizes[k][1] += statSync(p).size;
    }
  }
};
walk(DIST);
const mb = (b) => (b / 1024 / 1024).toFixed(1) + ' MB';
const total = sizes.m[1] + sizes.mat[1] + sizes.t[1];
console.log(`  模型 ${sizes.m[0]} 個 ${mb(sizes.m[1])};材質 ${sizes.mat[0]} 個 ${mb(sizes.mat[1])};貼圖 ${sizes.t[0]} 張 ${mb(sizes.t[1])};合計 ${mb(total)}`);
console.log(`  物品有模型或材質:${Object.keys(outItems).length} / ${Object.keys(items).length}`);
if (exportFails) console.warn(`  匯出失敗 ${exportFails} 個(見上方 FAIL)`);
writeFileSync(join(WORK, 'size.json'), JSON.stringify({ generatedAt: now, ...sizes, total }, null, 1));
