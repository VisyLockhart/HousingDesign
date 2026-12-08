import { Document } from '@gltf-transform/core';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { TextureBank, createIO, writeGlb } from './compress.mjs';

const dirs = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'hd-models-'));
  dirs.push(d);
  return d;
};

describe('writeGlb(貼圖放在模型外面)', () => {
  it('寫出的 GLB 讀得回來,貼圖用相對路徑指到共用的 t/', async () => {
    const root = tmp();
    const bank = new TextureBank(join(root, 'tex'));
    const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    const hash = bank.add(png, 'color');
    writeFileSync(join(root, 'tex', `${hash}.ktx2`), 'ktx');

    const doc = new Document();
    const buffer = doc.createBuffer();
    const pos = doc.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])).setBuffer(buffer);
    const tex = doc.createTexture('a').setImage(readFileSync(bank.file(hash).path)).setMimeType('image/ktx2').setURI(`t/${hash}.ktx2`);
    const mat = doc.createMaterial('MI_A').setBaseColorTexture(tex).setExtras({ dye: 'mask' });
    const mesh = doc.createMesh().addPrimitive(doc.createPrimitive().setAttribute('POSITION', pos).setMaterial(mat));
    doc.createScene().addChild(doc.createNode().setMesh(mesh));

    const dist = join(root, 'dist');
    const out = join(dist, 'm/GameAssets/Table/Desk/Desk.glb');
    const io = await createIO();
    await writeGlb(io, doc, out, dist, bank);

    const glb = readFileSync(out);
    expect(glb.readUInt32LE(0)).toBe(0x46546c67);
    expect(glb.readUInt32LE(8)).toBe(glb.length);
    // GLB 本身不含貼圖,貼圖複製到 dist/t/
    expect(readFileSync(join(dist, 't', `${hash}.ktx2`), 'utf8')).toBe('ktx');
    const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
    expect(json.images[0].uri).toBe(`../../../../t/${hash}.ktx2`);

    const back = await io.read(out);
    expect(back.getRoot().listMaterials()[0].getExtras()).toEqual({ dye: 'mask' });
    expect(back.getRoot().listAccessors()[0].getCount()).toBe(3);
  });
});

describe('processDocument(壓縮模型)', () => {
  it('預設材質沒有貼圖時仍保留 UV(地板、牆紙要換材質,回歸測試)', async () => {
    const { processDocument } = await import('./compress.mjs');
    const doc = new Document();
    const buffer = doc.createBuffer();
    const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', acc('VEC3', new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])))
      .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array([0, 0, 2, 0, 0, 2])))
      .setAttribute('TEXCOORD_3', acc('VEC2', new Float32Array([0, 0, 1, 0, 0, 1])))
      .setMaterial(doc.createMaterial('Material'));
    doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
    await createIO();
    await processDocument(doc, () => null, () => null, new TextureBank(join(tmp(), 'tex')), true);
    const p = doc.getRoot().listMeshes()[0].listPrimitives()[0];
    expect(p.listSemantics()).toContain('TEXCOORD_0');
    expect(p.listSemantics()).not.toContain('TEXCOORD_3');
  });
});

describe('writeGlb + Meshopt / packGlb', () => {
  /** 拆 GLB:回傳 JSON 與 BIN chunk,並檢查長度與 4 位元組對齊 */
  const unpack = (glb) => {
    expect(glb.readUInt32LE(8)).toBe(glb.length);
    const chunks = [];
    for (let o = 12; o < glb.length; ) {
      const len = glb.readUInt32LE(o);
      expect(len % 4).toBe(0);
      chunks.push({ type: glb.readUInt32LE(o + 4), data: glb.subarray(o + 8, o + 8 + len) });
      o += 8 + len;
    }
    return { json: JSON.parse(chunks[0].data.toString()), bin: chunks[1]?.data };
  };

  it('Meshopt 壓縮後的資料放在 BIN,和第一個 buffer 的長度一致;讀得回來', async () => {
    const { processDocument } = await import('./compress.mjs');
    const { MeshoptDecoder } = await import('meshoptimizer');
    const root = tmp();
    const bank = new TextureBank(join(root, 'tex'));
    const doc = new Document();
    const buffer = doc.createBuffer();
    const n = 30;
    const pos = new Float32Array(n * 3).map((_, i) => (i * 7) % 11);
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(pos).setBuffer(buffer))
      .setMaterial(doc.createMaterial('MI_A'));
    doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
    const io = await createIO();
    await processDocument(doc, () => null, () => null, bank, true);
    const out = join(root, 'dist/m/A.glb');
    await writeGlb(io, doc, out, join(root, 'dist'), bank);

    const { json, bin } = unpack(readFileSync(out));
    expect(json.extensionsUsed).toContain('EXT_meshopt_compression');
    expect(json.buffers[0].uri).toBeUndefined();
    expect(bin.length).toBeGreaterThanOrEqual(json.buffers[0].byteLength);
    expect(bin.length - json.buffers[0].byteLength).toBeLessThan(4);

    await MeshoptDecoder.ready;
    const back = await io.registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read(out);
    expect(back.getRoot().listMeshes()[0].listPrimitives()[0].getAttribute('POSITION').getCount()).toBe(n);
  });

  it('只有材質的檔沒有 buffer,也沒有 BIN chunk', async () => {
    const { materialDocument } = await import('./compress.mjs');
    const root = tmp();
    const out = join(root, 'dist/mat/X.glb');
    await writeGlb(await createIO(), materialDocument('GladeFlooring'), out, join(root, 'dist'), new TextureBank(join(root, 'tex')));
    const { json, bin } = unpack(readFileSync(out));
    expect(json.buffers).toBeUndefined();
    expect(bin).toBeUndefined();
    expect(json.materials[0].name).toBe('GladeFlooring');
  });

  it.each([1, 2, 3, 4, 5])('BIN 長度 %d 時補齊到 4 的倍數', async (len) => {
    const { packGlb } = await import('./compress.mjs');
    const { json, bin } = unpack(packGlb({ asset: { version: '2.0' }, x: 'a'.repeat(len) }, new Uint8Array(len).fill(9)));
    expect(json.x.length).toBe(len);
    expect([...bin.subarray(0, len)]).toEqual(new Array(len).fill(9));
    expect([...bin.subarray(len)].every((b) => b === 0)).toBe(true);
  });
});
