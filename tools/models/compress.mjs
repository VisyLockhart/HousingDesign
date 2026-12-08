// GLB 壓縮(D-0008 第 3 節):貼圖轉 KTX2(顏色 ETC1S、法線與遮罩 UASTC),模型用 Meshopt。
// 兩段式:prepare 先把每個 GLB 要用的貼圖抽成 PNG(以內容雜湊去重),容器裡批次轉 KTX2,finish 再組回 GLB。
// 貼圖不內嵌:GLB 用相對路徑參照共用的 t/<雜湊>.ktx2。很多家具共用同一張貼圖,內嵌會讓總大小翻倍。
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { Document, Format, Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsSpecular, KHRTextureBasisu } from '@gltf-transform/extensions';
import { dedup, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

/** 留下的頂點屬性。CUE4Parse 會輸出 8 組 UV 和 UE 的頂點色,用不到的刪掉 */
const KEEP = new Set(['POSITION', 'NORMAL', 'TANGENT', 'TEXCOORD_0']);

export async function createIO() {
  await MeshoptEncoder.ready;
  return new NodeIO()
    // 全部註冊:meshopt 量化會加上 KHR_mesh_quantization,沒註冊就不會寫出,模型會讀錯
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
}

/**
 * 貼圖登記處:PNG 內容 + 用途 → 雜湊。color 用 ETC1S(sRGB),linear 用 UASTC(法線、_s 遮罩)。
 */
export class TextureBank {
  constructor(dir) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
    /** @type {Map<string, 'color' | 'linear'>} */
    this.jobs = new Map();
  }
  add(png, mode) {
    const hash = createHash('sha256').update(mode).update(png).digest('hex').slice(0, 24);
    if (!this.jobs.has(hash)) {
      this.jobs.set(hash, mode);
      const p = join(this.dir, `${hash}.png`);
      if (!existsSync(p)) writeFileSync(p, png);
    }
    return hash;
  }
  /** 轉好的檔案:KTX2,轉檔失敗時退回 PNG */
  file(hash) {
    const ktx = join(this.dir, `${hash}.ktx2`);
    return existsSync(ktx) ? { path: ktx, ext: 'ktx2', mime: 'image/ktx2' } : { path: join(this.dir, `${hash}.png`), ext: 'png', mime: 'image/png' };
  }
  /** 容器裡執行的轉檔清單:「雜湊 用途」一行一個,已經轉好的略過 */
  pending() {
    return [...this.jobs].filter(([h]) => !existsSync(join(this.dir, `${h}.ktx2`))).map(([h, m]) => `${h} ${m}`);
  }
}

/** 容器裡平行執行 ktx create 的腳本(sh) */
export const KTX_SCRIPT = `
set -e
cd "$1"
xargs -P "$(nproc)" -L 1 sh -c '
  h=$0; m=$1
  if [ "$m" = color ]; then
    ktx create --format R8G8B8A8_SRGB --assign-tf srgb --encode basis-lz --clevel 2 --qlevel 192 --generate-mipmap --threads 1 "$h.png" "$h.tmp"
  else
    ktx create --format R8G8B8A8_UNORM --assign-tf linear --encode uastc --uastc-quality 2 --zstd 18 --generate-mipmap --threads 1 "$h.png" "$h.tmp"
  fi
  mv "$h.tmp" "$h.ktx2"
' < "$2"
`;

/**
 * 把材質資訊寫進 GLB(extras),補上 _s 遮罩貼圖,登記或換上 KTX2。
 * @param {Document} doc
 * @param {(name: string) => any} infoOf 材質名稱 → resolveMaterial 的結果(找不到回 null)
 * @param {(texturePkg: string) => Uint8Array | null} pngOf 貼圖封裝檔路徑 → PNG
 * @param {TextureBank} bank
 * @param {boolean} finish true 時換成 KTX2 並壓縮模型;false 只登記貼圖
 * @param {boolean} [materialOnly] 只有材質的檔案:不做 prune(沒有模型參照,材質會被刪掉)
 */
export async function processDocument(doc, infoOf, pngOf, bank, finish, materialOnly = false) {
  doc.setLogger(new Logger(Logger.Verbosity.WARN)); // prune、quantize 的一般訊息太多
  const root = doc.getRoot();
  const spec = doc.createExtension(KHRMaterialsSpecular);

  for (const mat of root.listMaterials()) {
    const info = infoOf(mat.getName());
    if (!info) continue;
    const { textures, ...rest } = info;
    mat.setExtras({ ...mat.getExtras(), ...rest });
    if (info.alpha === 'mask') mat.setAlphaMode('MASK').setAlphaCutoff(0.3333);
    if (info.alpha === 'blend' || info.alpha === 'glass') mat.setAlphaMode('BLEND');
    if (info.twoSided) mat.setDoubleSided(true);
    // 地板、牆紙、天花板這種只有材質的檔案,貼圖要自己放上去
    if (textures.base && !mat.getBaseColorTexture()) attach(doc, mat, 'base', textures.base, pngOf);
    if (textures.normal && !mat.getNormalTexture()) attach(doc, mat, 'normal', textures.normal, pngOf);
    // _s 放在 KHR_materials_specular 的 specularColorTexture(線性資料)。染色遮罩不在這裡,是底色貼圖的 alpha(catalog.mjs 的 dyeMode)
    if (textures.spec) {
      const png = pngOf(textures.spec);
      if (png) {
        const tex = doc.createTexture(baseName(textures.spec)).setImage(png).setMimeType('image/png');
        mat.setExtension('KHR_materials_specular', spec.createSpecular().setSpecularColorTexture(tex));
      }
    }
  }

  // 用途:被拿去當 baseColor 的是顏色貼圖,其他(法線、遮罩)是線性資料
  const colorTex = new Set(root.listMaterials().map((m) => m.getBaseColorTexture()).filter(Boolean));
  for (const tex of root.listTextures()) {
    const img = tex.getImage();
    if (!img || tex.getMimeType() === 'image/ktx2') continue;
    const hash = bank.add(img, colorTex.has(tex) ? 'color' : 'linear');
    if (finish) {
      const f = bank.file(hash);
      tex.setImage(readFileSync(f.path)).setMimeType(f.mime).setURI(`t/${hash}.${f.ext}`);
    }
  }
  if (!finish) return;
  if (root.listTextures().some((t) => t.getMimeType() === 'image/ktx2')) doc.createExtension(KHRTextureBasisu).setRequired(true);
  if (materialOnly) return;

  for (const mesh of root.listMeshes())
    for (const prim of mesh.listPrimitives())
      for (const sem of prim.listSemantics()) if (!KEEP.has(sem)) prim.setAttribute(sem, null);

  // keepAttributes:預設材質沒有貼圖時 prune 會刪掉 UV,換上地板、牆紙材質後就沒有 UV 可用
  await doc.transform(dedup(), prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
}

function attach(doc, mat, slot, pkg, pngOf) {
  const png = pngOf(pkg);
  if (!png) return;
  const tex = doc.createTexture(baseName(pkg)).setImage(png).setMimeType('image/png');
  if (slot === 'base') mat.setBaseColorTexture(tex);
  else mat.setNormalTexture(tex);
}

const baseName = (pkg) => pkg.split('/').at(-1).replace(/\.uasset$/, '');

/** 只有一個材質的 GLB(地板、牆紙、內裝風格的天花板)。頁面用 GLTFLoader 的 getDependency('material', 0) 取出 */
export function materialDocument(name) {
  const doc = new Document();
  doc.createBuffer();
  doc.createMaterial(name);
  return doc;
}

/**
 * 寫出 GLB,貼圖留在外面:t/… 的貼圖複製到 distRoot/t/,GLB 裡的 uri 改成相對於 GLB 的路徑。
 * gltf-transform 寫 GLB 時一律內嵌圖片,所以先寫成 .gltf 的 JSON,再自己包成 GLB。
 */
export async function writeGlb(io, doc, out, distRoot, bank) {
  mkdirSync(dirname(out), { recursive: true });
  const { json, resources } = await io.writeJSON(doc, { format: Format.GLTF, basename: 'model' });
  for (const img of json.images ?? []) {
    if (!img.uri?.startsWith('t/')) continue;
    const dest = join(distRoot, img.uri);
    if (!existsSync(dest)) {
      mkdirSync(dirname(dest), { recursive: true });
      copyFileSync(bank.file(img.uri.slice(2).replace(/\.\w+$/, '')).path, dest);
    }
    img.uri = relative(dirname(out), dest).replaceAll('\\', '/');
  }
  let bin = new Uint8Array(0);
  if (!json.accessors?.length && !json.bufferViews?.length) {
    // 只有材質的檔沒有任何二進位資料;留著空的 buffer 不符合 glTF 2.0(byteLength 必填)
    delete json.buffers;
  } else if (json.buffers?.length) {
    const b = json.buffers[0];
    bin = resources[b.uri] ?? bin;
    delete b.uri;
    // Meshopt 另外有一個沒有資料的 fallback buffer(只給不支援擴充的讀取器看),不用處理;有資料的只能是第一個
    if (json.buffers.slice(1).some((x) => x.uri)) throw new Error(`${out}:有資料的 buffer 不只一個`);
  }
  writeFileSync(out, packGlb(json, bin));
}

/** glTF 2.0 二進位容器:檔頭 + JSON 區塊 + BIN 區塊,各區塊補齊到 4 位元組 */
export function packGlb(json, bin) {
  const pad = (n) => (4 - (n % 4)) % 4;
  const text = Buffer.from(JSON.stringify(json));
  const jsonChunk = Buffer.concat([text, Buffer.alloc(pad(text.length), 0x20)]);
  const binChunk = Buffer.concat([Buffer.from(bin), Buffer.alloc(pad(bin.length), 0)]);
  const parts = [jsonChunk, 0x4e4f534a];
  if (bin.length) parts.push(binChunk, 0x004e4942);
  let length = 12;
  for (let i = 0; i < parts.length; i += 2) length += 8 + parts[i].length;
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(length, 8);
  const out = [head];
  for (let i = 0; i < parts.length; i += 2) {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(parts[i].length, 0);
    h.writeUInt32LE(parts[i + 1], 4);
    out.push(h, parts[i]);
  }
  return Buffer.concat(out);
}
