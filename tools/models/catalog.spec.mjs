import { describe, expect, it } from 'vitest';
import {
  buildShell,
  dyeTable,
  levelOf,
  isFolderNamesake,
  mapItems,
  normalizeName,
  resolveMaterial,
  rotatorToQuat,
  stylesMissing,
  toThree,
  ueToPkg,
} from './catalog.mjs';

const MESH = ['BodySetup', 'NavCollision', 'StaticMesh'];
const MI = ['MaterialInstanceConstant'];
const row = (name, extra = {}) => ({
  ItemName: name,
  Mesh: { AssetPathName: '' },
  CollisionMesh: { AssetPathName: '' },
  Tags: [],
  Properties: [],
  ...extra,
});

describe('ueToPkg / normalizeName', () => {
  it.each([
    ['/Game/GameAssets/A/B.B', 'MakePlace/Content/GameAssets/A/B.uasset'],
    ['/Game/Materials/M_MasterMat.0', 'MakePlace/Content/Materials/M_MasterMat.uasset'],
    ['/Engine/EngineMaterials/WorldGridMaterial.WorldGridMaterial', 'Engine/Content/EngineMaterials/WorldGridMaterial.uasset'],
    ['', ''],
  ])('%s → %s', (input, out) => expect(ueToPkg(input)).toBe(out));

  it.each([
    ['RivieraCottageRoof0x28Wood0x29', 'Riviera Cottage Roof (Wood)'],
    ['Florist_sCounter', "Florist's Counter"],
  ])('資料夾名 %s 對得到英文名 %s', (folder, name) => expect(normalizeName(folder)).toBe(normalizeName(name)));
});

describe('mapItems(物品 → 模型,D-0008 第 2 節第 3 點的順序)', () => {
  const types = {
    'MakePlace/Content/GameAssets/Table/RivieraDesk/RivieraDesk.uasset': MESH,
    'MakePlace/Content/GameAssets/Bed/GladeBed/GladeBed.uasset': MESH,
    'MakePlace/Content/GameAssets/Bed/GladeBed/OtherMesh.uasset': MESH,
    'MakePlace/Content/HouseAssets/Flooring/GladeFlooring/GladeFlooring.uasset': MI,
  };

  it('ItemData.Mesh 有值就用', () => {
    const r = mapItems({ 1: row('X', { Mesh: { AssetPathName: '/Game/GameAssets/Bed/GladeBed/OtherMesh.OtherMesh' } }) }, types);
    expect(r[1]).toMatchObject({ mesh: 'MakePlace/Content/GameAssets/Bed/GladeBed/OtherMesh.uasset', how: 'mesh' });
  });

  it('Mesh 指到碰撞模型時改用資料夾同名模型', () => {
    const r = mapItems(
      { 1: row('X', { Mesh: { AssetPathName: '/Game/GameAssets/Bed/GladeBed/GladeBed_Collision.GladeBed_Collision' } }) },
      types,
    );
    expect(r[1].mesh).toBe('MakePlace/Content/GameAssets/Bed/GladeBed/GladeBed.uasset');
  });

  // 回歸:Lattice-windowed Cabinet 沒有模型(2026-12-21 小型屋)
  it('資料夾同名模型的大小寫和資料夾不同也找得到', () => {
    const t = { 'MakePlace/Content/GameAssets/Cabinet/Lattice-windowedCabinet/Lattice-WindowedCabinet.uasset': MESH };
    const r = mapItems(
      { 1: row('Lattice-windowed Cabinet', { CollisionMesh: { AssetPathName: '/Game/GameAssets/Cabinet/Lattice-windowedCabinet/col_x.col_x' } }) },
      t,
    );
    expect(r[1]).toMatchObject({ mesh: Object.keys(t)[0], how: 'collision' });
  });

  it.each([
    ['A/GladeBed/GladeBed.uasset', true],
    ['A/Lattice-windowedCabinet/Lattice-WindowedCabinet.uasset', true],
    ['A/GladeBed/OtherMesh.uasset', false],
  ])('isFolderNamesake(%s) = %s', (p, ok) => expect(isFolderNamesake(p)).toBe(ok));

  it('Mesh 空白時用 CollisionMesh 所在資料夾的同名模型', () => {
    const r = mapItems(
      { 1: row('Something Else', { CollisionMesh: { AssetPathName: '/Game/GameAssets/Bed/GladeBed/col_x.col_x' } }) },
      types,
    );
    expect(r[1]).toMatchObject({ mesh: 'MakePlace/Content/GameAssets/Bed/GladeBed/GladeBed.uasset', how: 'collision' });
  });

  it('都沒有時用英文名對資料夾名;資料夾同名資源是材質時放 material', () => {
    const r = mapItems({ 1: row('Riviera Desk'), 2: row('Glade Flooring'), 3: row('Nothing') }, types);
    expect(r[1]).toMatchObject({ mesh: 'MakePlace/Content/GameAssets/Table/RivieraDesk/RivieraDesk.uasset', how: 'name' });
    expect(r[2]).toMatchObject({ material: 'MakePlace/Content/HouseAssets/Flooring/GladeFlooring/GladeFlooring.uasset' });
    expect(r[3]).toEqual({ name: 'Nothing', how: 'none' });
  });
});

describe('dyeTable', () => {
  it('以正規化名稱查 6 碼 RGB,和 ItemData 的預設染色名稱對得上', () => {
    const t = dyeTable({ RussetBrown: { Color: { Hex: '3d290dFF' } } });
    expect(t[normalizeName('Russet Brown')]).toBe('3D290D');
  });
});

describe('resolveMaterial(染色規則,research.md §6)', () => {
  const mi = (parent, extra = {}) => [
    { Type: 'MaterialInstanceConstant', Properties: { Parent: { ObjectPath: parent }, ...extra } },
  ];
  const tex = (name, path) => ({ ParameterInfo: { Name: name }, ParameterValue: { ObjectPath: path } });

  it.each([
    ['/Game/Materials/M_MasterMat.0', null, 'opaque'],
    ['/Game/Materials/M_MasterTint.0', 'all', 'opaque'],
    ['/Game/Materials/M_MasterTintMask.0', 'mask', 'opaque'],
    ['/Game/Materials/M_MasterEmissiveSpecTintMask.0', 'mask', 'opaque'],
    ['/Game/Materials/M_bgColorChange.0', 'mask', 'opaque'],
    ['/Game/Materials/M_bg.0', null, 'opaque'],
    ['/Game/Materials/M_MasterOpacityMask.0', null, 'mask'],
    ['/Game/Materials/M_MasterGlass.0', null, 'glass'],
  ])('母材質 %s → 染色 %s、透明 %s', (parent, dye, alpha) => {
    const r = resolveMaterial('A/MI_X.uasset', { 'A/MI_X.uasset': mi(parent) });
    expect(r.dye).toBe(dye);
    expect(r.alpha).toBe(alpha);
  });

  it('母材質是另一個材質實例時往上找,子材質的貼圖優先', () => {
    const dump = {
      'MakePlace/Content/A/MI_Child.uasset': mi('/Game/A/MI_Parent.0', {
        TextureParameterValues: [tex('Base', '/Game/A/child_d.0')],
      }),
      'MakePlace/Content/A/MI_Parent.uasset': mi('/Game/Materials/M_MasterTintMask.0', {
        TextureParameterValues: [tex('Base', '/Game/A/parent_d.0'), tex('Specular', '/Game/A/parent_s.0')],
      }),
    };
    const r = resolveMaterial('MakePlace/Content/A/MI_Child.uasset', dump);
    expect(r.master).toBe('M_MasterTintMask');
    expect(r.dye).toBe('mask');
    expect(r.textures).toEqual({
      base: 'MakePlace/Content/A/child_d.uasset',
      spec: 'MakePlace/Content/A/parent_s.uasset',
    });
  });

  it('參數名不是 Base/Normal/Specular 時依檔名尾碼判斷', () => {
    const r = resolveMaterial('A/MI_X.uasset', {
      'A/MI_X.uasset': mi('/Game/Materials/M_MasterMat.0', {
        TextureParameterValues: [tex('Tex1', '/Game/A/x_n.0'), tex('Tex2', '/Game/A/x_s.0')],
      }),
    });
    expect(r.textures).toEqual({ normal: 'MakePlace/Content/A/x_n.uasset', spec: 'MakePlace/Content/A/x_s.uasset' });
  });
});

describe('座標換算(research.md §6)', () => {
  it('位置 (x, y, z) 公分 → (x, z, y) 公尺', () => {
    expect(toThree({ loc: [100, 600, -700], quat: [0, 0, 0, 1], scale: [1, 1, 1] }).position).toEqual([1, -7, 6]);
  });

  it('四元數 (x, y, z, w) → (-x, -z, -y, w)', () => {
    expect(toThree({ loc: [0, 0, 0], quat: [0.1, 0.2, 0.3, 0.9], scale: [1, 1, 1] }).quaternion).toEqual([-0.1, -0.3, -0.2, 0.9]);
  });

  it('Yaw 90° 是繞 UE 的 Z 軸轉', () => {
    const q = rotatorToQuat({ Pitch: 0, Yaw: 90, Roll: 0 });
    expect(q.map((v) => Math.round(v * 1e6) / 1e6 + 0)).toEqual([0, 0, 0.707107, 0.707107]);
  });

  it.each([
    [-700, 'Basement'],
    [-700.01, 'Basement'],
    [-50, 'Basement'],
    [0, 'Ground Floor'],
    [650, 'Ground Floor'],
    [699.99, 'Upper Floor'],
    [1350, 'Upper Floor'],
  ])('Z = %d 在 %s', (z, level) => expect(levelOf(z)).toBe(level));
});

describe('buildShell(房屋本體)', () => {
  const comp = (actor, mesh, props = {}, type = 'StaticMeshComponent', name = 'StaticMeshComponent0') => ({
    Type: type,
    Name: name,
    Outer: { ObjectName: `HouseFixture'XIVSmallHouse:PersistentLevel.${actor}'` },
    Properties: { ...(mesh ? { StaticMesh: { ObjectPath: mesh } } : {}), ...props },
  });
  const exports = [
    comp('BasementCeiling', '/Game/HouseAssets/InteriorStyles/SizeCommon/Small/BasementCeiling.2', {
      RelativeLocation: { X: 0, Y: 0, Z: -699 },
      OverrideMaterials: [{ ObjectPath: '/Game/HouseAssets/InteriorStyles/Mist/Material/MI_Ceiling.0' }],
    }),
    comp('BasementFrame', '/Game/HouseAssets/InteriorStyles/Mist/Small/BasementFrame.0', { RelativeLocation: { X: 0, Y: 0, Z: -700 } }),
    comp('Floor', '/Game/HouseAssets/InteriorStyles/SizeCommon/Small/GroundFloor.0', {
      OverrideMaterials: [{ ObjectPath: '/Game/HouseAssets/Flooring/GladeFlooring/GladeFlooring.0' }],
    }),
    comp('Win', '/Game/HouseAssets/Window/RivieraArchedWindow/RivieraArchedWindow.0', {
      RelativeLocation: { X: -600, Y: 0, Z: 100 },
      RelativeRotation: { Pitch: 0, Yaw: -90, Roll: 0 },
    }),
    comp('Sphere', '/Game/Meshes/VoidIndicationSphere/VoidIndicationSphereV2.0'),
    comp(
      'WinLight',
      null,
      {
        AttachParent: { ObjectName: "StaticMeshComponent'XIVSmallHouse:PersistentLevel.Win.StaticMeshComponent0'" },
        RelativeLocation: { X: 0, Y: 10, Z: 0 },
        SourceWidth: 65,
        SourceHeight: 83,
        Intensity: 50,
      },
      'RectLightComponent',
      'LightComponent0',
    ),
  ];
  const shell = buildShell(exports, ['Mist', 'Goblet']);

  it('內裝風格的路徑換成 {style},記下預設風格', () => {
    expect(shell.defaultStyle).toBe('Mist');
    expect(shell.components.find((c) => c.actor === 'BasementFrame')?.mesh).toBe('HouseAssets/InteriorStyles/{style}/Small/BasementFrame');
    expect(shell.components.find((c) => c.actor === 'BasementCeiling')).toMatchObject({
      level: 'Basement',
      materials: ['HouseAssets/InteriorStyles/{style}/Material/MI_Ceiling'],
    });
  });

  it('地板標成 floor 槽,材質留給佈局檔', () => {
    expect(shell.components.find((c) => c.actor === 'Floor')).toMatchObject({ slot: 'floor', materials: ['{floor}'] });
  });

  it('去掉編輯器用的模型', () => {
    expect(shell.components.map((c) => c.actor)).not.toContain('Sphere');
  });

  it('附在窗戶上的燈換算成世界座標', () => {
    const l = shell.lights[0];
    expect(l).toMatchObject({ type: 'rect', attachedTo: 'Win', size: [0.65, 0.83], level: 'Ground Floor' });
    // 窗戶在 (-600, 0, 100) 轉 -90°:相對的 (0, 10, 0) 變成 (10, 0, 0)
    expect(l.position).toEqual([-5.9, 1, 0]);
  });
});

describe('stylesMissing', () => {
  const have = new Set(['S/Mist/MI_Ceiling', 'S/Goblet/MI_Ceiling', 'S/Mist/Frame', 'S/DarkMinimalist/Frame']);
  const exists = (p) => have.has(p);
  const styles = ['DarkMinimalist', 'Goblet', 'Mist'];

  // 回歸:DarkMinimalist 沒有 MI_Ceiling,頁面原本照樣去讀(2026-12-21)
  it('列出缺少 {style} 檔案的風格', () => {
    expect(stylesMissing(['S/{style}/MI_Ceiling'], styles, exists)).toEqual(['DarkMinimalist']);
    expect(stylesMissing(['S/{style}/Frame'], styles, exists)).toEqual(['Goblet']);
  });

  it('不帶 {style} 的路徑與空的材質槽不算', () => {
    expect(stylesMissing(['S/Common/Wall', null, '{floor}'], styles, exists)).toEqual([]);
  });
});
