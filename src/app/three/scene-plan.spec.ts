import { describe, expect, it } from 'vitest';
import { parseLayout } from '../core/layout-file';
import {
  LUMENS_PER_CANDELA,
  ModelsFile,
  ShellsFile,
  dyeModeOf,
  kelvinToRgb,
  levelOfZ,
  levelTop,
  levelsSpanned,
  planScene,
  pointLightCandela,
  resolveStyle,
  sunDirection,
  toThreePosition,
  toThreeQuaternion,
  toThreeScale,
  usesAlphaCutout,
  waterLookOf,
} from './scene-plan';

const models: ModelsFile = {
  items: {
    '100': { mesh: 'm/Desk.glb', dye: 'A2875C' },
    '200': { mesh: 'm/Lamp.glb' },
    '6459': { material: 'mat/Glade.glb' },
    '33248': { material: 'mat/StormBlue.glb' },
    '16013': { mesh: 'm/Chandelier.glb' },
    '6401': { mesh: 'm/ArchedWindow.glb' },
    '21106': { mesh: 'm/GameAssets/Fixture/BlankOasisPartition/BlankOasisPartition.glb' },
    '37408': { material: 'mat/HouseAssets/Wallpaper/AmaurotineInteriorWall/AmaurotineInteriorWall.glb' },
    '300': { mesh: 'm/Frame.glb' },
    '400': { material: 'mat/HouseAssets/Flooring/Glade/Glade.glb' },
  },
  dyes: {},
};

const comp = (over: object) => ({
  position: [0, 0, 0],
  quaternion: [0, 0, 0, 1],
  scale: [1, 1, 1],
  ...over,
});
const shells = {
  styles: ['Mist', 'Goblet', 'Shirogane'],
  styleAliases: { Mist: 'Mist', 'The Goblet': 'Goblet' },
  sizes: {
    Small: {
      defaultStyle: 'Mist',
      components: [
        comp({
          actor: 'Floor',
          level: 'Ground Floor',
          mesh: 'm/{style}/GroundFloor.glb',
          slot: 'floor',
          materials: ['{floor}'],
        }),
        comp({
          actor: 'BasementWall',
          level: 'Basement',
          mesh: 'm/Common/BasementWall.glb',
          slot: 'wall',
          materials: ['{wall}'],
        }),
        comp({
          actor: 'GroundFloorWall',
          level: 'Ground Floor',
          mesh: 'm/Common/Wall.glb',
          slot: 'wall',
          materials: ['{wall}'],
        }),
        comp({
          actor: 'Pillars',
          level: 'Ground Floor',
          mesh: 'm/{style}/Pillars.glb',
          missingStyles: ['Goblet'],
        }),
        comp({
          actor: 'GroundFloorCeiling',
          level: 'Ground Floor',
          mesh: 'm/Common/Ceiling.glb',
          materials: ['mat/{style}/MI_Ceiling.glb'],
        }),
        comp({
          actor: 'Chandelier',
          level: 'Ground Floor',
          mesh: 'm/DefaultLight.glb',
          slot: 'light',
        }),
        comp({
          actor: 'Window_1',
          level: 'Ground Floor',
          mesh: 'm/DefaultWindow.glb',
          slot: 'window',
        }),
        comp({
          actor: 'SimpleFrame',
          level: 'Ground Floor',
          mesh: 'm/Simple.glb',
          slot: 'simpleFrame',
        }),
        comp({ actor: 'Broken', level: 'Ground Floor', mesh: 'm/Broken.glb', missing: true }),
      ],
      lights: [
        {
          type: 'point',
          level: 'Ground Floor',
          position: [0, 5, 0],
          intensity: 30000,
          units: 'Lumens',
          range: 13,
          temperature: 5000,
          castShadows: true,
        },
        {
          type: 'rect',
          level: 'Ground Floor',
          position: [0, 1, 6],
          quaternion: [0, 0.707107, 0, 0.707107],
          size: [0.5, 0.8],
          intensity: 50,
          units: 'Candelas',
          range: 3.5,
          temperature: 4800,
          castShadows: false,
        },
      ],
    },
  },
} as unknown as ShellsFile;

const layoutJson = (over: object = {}) =>
  JSON.stringify({
    houseSize: 'Small',
    interiorFixture: [
      { level: '', type: 'District', name: 'The Goblet', itemId: 0 },
      { level: 'Ground Floor', type: 'Floor', name: 'Glade Flooring', itemId: 6459 },
      { level: 'Ground Floor', type: 'Light', name: 'Crystal Chandelier', itemId: 16013 },
      { level: 'Basement', type: 'Wall', name: 'Storm Blue Interior Wall', itemId: 33248 },
    ],
    exteriorFixture: [{ level: '', type: 'Window', name: 'Riviera Arched Window', itemId: 6401 }],
    interiorFurniture: [
      {
        itemId: 100,
        name: 'Desk',
        transform: {
          location: [100, -200, 0],
          rotation: [0, 0, -0.3826834, 0.9238795],
          scale: [1, 2, 3],
        },
        properties: {},
      },
      {
        itemId: 100,
        name: 'Desk',
        transform: { location: [0, 0, -700], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        properties: { color: '2B292300' },
      },
      { itemId: 200, name: 'Lamp', transform: { location: [0, 0, 84] }, properties: {} },
      {
        itemId: 999,
        name: 'Unknown',
        transform: { location: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
      },
      { itemId: 999, name: 'Unknown' },
    ],
    ...over,
  });

describe('座標換算(UE → three.js)', () => {
  it('位置:公分換公尺,Y、Z 對調', () => {
    expect(toThreePosition([100, -200, 50])).toEqual([1, 0.5, -2]);
  });
  it('四元數:虛部對調 Y、Z 並取負', () => {
    expect(toThreeQuaternion([0.1, 0.2, 0.3, 0.9])).toEqual([-0.1, -0.3, -0.2, 0.9]);
  });
  it('縮放:Y、Z 對調', () => {
    expect(toThreeScale([1, 2, 3])).toEqual([1, 3, 2]);
  });
});

describe('levelOfZ', () => {
  it.each([
    [-700, 'Basement'],
    [-101, 'Basement'],
    [-58, 'Ground Floor'], // 實測:隔離牆略低於一樓地板
    [0, 'Ground Floor'],
    [650, 'Ground Floor'], // 一樓天花板的吊掛物
    [700, 'Upper Floor'],
  ])('Z = %d 公分在 %s', (z, level) => {
    expect(levelOfZ(z)).toBe(level);
  });
});

describe('resolveStyle', () => {
  it('依 District 對照內裝風格', () => {
    expect(resolveStyle('The Goblet', shells, 'Small')).toBe('Goblet');
  });
  it.each([
    ['Goblet', 'Goblet'],
    ['Shirogane', 'Shirogane'],
    ['  mist ', 'Mist'],
    ['Dark Minimalist', 'DarkMinimalist'],
    ['Minimalist', 'Minimalist'],
    ['Lavender Beds', 'LavBed'],
    ['The Lavender Beds', 'LavBed'],
    ['lavender beds', 'LavBed'],
  ])('遊戲內插件的 District 名稱「%s」→ %s', (district, style) => {
    const s = {
      ...shells,
      styles: [...shells.styles, 'Minimalist', 'DarkMinimalist', 'LavBed'],
      styleAliases: { ...shells.styleAliases, 'The Lavender Beds': 'LavBed' },
    };
    expect(resolveStyle(district, s as typeof shells, 'Small')).toBe(style);
  });
  it('不認得的 District 用房型的預設風格', () => {
    expect(resolveStyle('Nowhere', shells, 'Small')).toBe('Mist');
    expect(resolveStyle('', shells, 'Small')).toBe('Mist');
  });
});

describe('planScene', () => {
  const plan = planScene(parseLayout(layoutJson(), 'a.json'), models, shells);
  const part = (actor: string) => plan.shell.find((s) => s.actor === actor);

  it('房屋本體換上內裝風格;該風格缺模型時用預設風格', () => {
    expect(plan.style).toBe('Goblet');
    expect(part('Floor')?.mesh).toBe('m/Goblet/GroundFloor.glb');
    expect(part('Pillars')?.mesh).toBe('m/Mist/Pillars.glb');
    expect(part('GroundFloorCeiling')?.materials).toEqual(['mat/Goblet/MI_Ceiling.glb']);
  });

  // 回歸:DarkMinimalist 沒有 MI_Ceiling,原本照樣去讀,回 404(2026-12-21 小型屋)
  it('該風格沒有的材質不換,用模型自帶的材質', () => {
    const s: ShellsFile = structuredClone(shells);
    for (const c of Object.values(s.sizes).flatMap((d) => d.components))
      if (c.actor === 'GroundFloorCeiling') c.materialMissingStyles = ['Goblet'];
    const p = planScene(parseLayout(layoutJson(), 'a.json'), models, s);
    expect(p.shell.find((x) => x.actor === 'GroundFloorCeiling')?.materials).toEqual([null]);
  });

  it('地板、牆紙換成佈局檔同一層的部件材質;那層沒有部件時不換', () => {
    expect(part('Floor')?.materials).toEqual(['mat/Glade.glb']);
    expect(part('BasementWall')?.materials).toEqual(['mat/StormBlue.glb']);
    expect(part('GroundFloorWall')?.materials).toEqual([null]);
  });

  it('照明換成 Light 部件、窗戶換成室外部件;天花板與吊燈標記為 ceiling', () => {
    expect(part('Chandelier')?.mesh).toBe('m/Chandelier.glb');
    expect(part('Chandelier')?.ceiling).toBe(true);
    expect(part('GroundFloorCeiling')?.ceiling).toBe(true);
    expect(part('Window_1')?.mesh).toBe('m/ArchedWindow.glb');
    expect(part('Floor')?.ceiling).toBe(false);
  });

  it('略過 simpleFrame 與沒轉出來的元件', () => {
    expect(part('SimpleFrame')).toBeUndefined();
    expect(part('Broken')).toBeUndefined();
  });

  it('家具:座標換算、樓層、染色(佈局檔優先,其次預設染色)', () => {
    const [desk, desk2, lamp] = plan.furniture;
    expect(desk.position).toEqual([1, 0, -2]);
    expect(desk.quaternion).toEqual([-0, 0.3826834, -0, 0.9238795]);
    expect(desk.scale).toEqual([1, 3, 2]);
    expect(desk.level).toBe('Ground Floor');
    expect([desk.dye, desk.dyeSource]).toEqual(['A2875C', 'default']);
    expect([desk2.level, desk2.dye, desk2.dyeSource]).toEqual(['Basement', '2B2923', 'file']);
    // 只有 location 時,旋轉與縮放用預設值
    expect([lamp.position, lamp.quaternion, lamp.scale, lamp.dyeSource]).toEqual([
      [0, 0.84, 0],
      [-0, -0, -0, 1],
      [1, 1, 1],
      '',
    ]);
  });

  it('沒有模型的家具保留(畫成方塊)並依 itemId 彙總;沒有座標的放在原點', () => {
    expect(plan.furniture.length).toBe(5);
    expect(plan.furniture[4].position).toEqual([0, 0, 0]);
    expect(plan.missing).toEqual([{ itemId: 999, name: 'Unknown', count: 2 }]);
  });

  it('只用點光源;Lumens 換成和大型屋相當的燭光', () => {
    expect(plan.lights.length).toBe(1);
    expect(plan.lights[0].candela).toBeCloseTo(30000 / LUMENS_PER_CANDELA);
  });

  // 回歸:小型、中型屋的 Lumens 照 UE 換算比大型屋亮 50 倍,深色染色被照成淺灰(2026-12-21)
  it.each([
    [{ intensity: 30000, units: 'Lumens' }, 60], // 小型屋
    [{ intensity: 35000, units: 'Lumens' }, 70], // 中型屋
    [{ intensity: 45, units: null }, 45], // 大型屋:不標單位,直接當燭光
    [{ intensity: 40, units: 'Candelas' }, 40],
  ])('點光源 %o → %d 燭光', (light, candela) => {
    expect(pointLightCandela(light)).toBeCloseTo(candela);
  });

  it('窗戶面光源:朝屋內,亮度是燭光除以面積', () => {
    expect(plan.windowLights.length).toBe(1);
    const w = plan.windowLights[0];
    // 窗戶在 +Z 牆上,光朝 -Z
    expect(w.direction[0]).toBeCloseTo(0);
    expect(w.direction[2]).toBeCloseTo(-1);
    expect(w.luminance).toBeCloseTo(50 / (0.5 * 0.8));
  });

  it('樓層由下往上列出用到的', () => {
    expect(plan.levels).toEqual(['Basement', 'Ground Floor']);
  });

  it('不認得的房型:沒有房屋本體,家具照樣列出', () => {
    const p = planScene(
      parseLayout(layoutJson({ houseSize: 'Mansion' }), 'a.json'),
      models,
      shells,
    );
    expect(p.shell).toEqual([]);
    expect(p.lights).toEqual([]);
    expect(p.windowLights).toEqual([]);
    expect(p.furniture.length).toBe(5);
  });
});

describe('隔離牆換貼的牆紙', () => {
  const furniture = (properties: object, itemId = 21106) =>
    planScene(
      parseLayout(
        layoutJson({
          interiorFurniture: [
            { itemId, name: 'Partition', transform: { location: [0, 0, 0] }, properties },
          ],
        }),
        'a.json',
      ),
      models,
      shells,
    ).furniture[0];

  it('properties.material 是牆紙時,帶出牆紙的材質檔', () => {
    expect(furniture({ material: { name: 'Amaurotine Interior Wall', itemId: 37408 } }).wallpaper).toBe(
      'mat/HouseAssets/Wallpaper/AmaurotineInteriorWall/AmaurotineInteriorWall.glb',
    );
  });

  it.each([
    ['沒有 material', {}],
    ['material 不是牆紙(地板)', { material: { name: 'Glade', itemId: 400 } }],
    ['material 是有模型的物品(畫框內容)', { material: { name: 'Frame', itemId: 300 } }],
    ['material 查不到', { material: { name: '?', itemId: 98765 } }],
  ])('%s:不換', (_, properties) => {
    expect(furniture(properties).wallpaper).toBe('');
  });
});

describe('parseLayout 的 3D 欄位', () => {
  it('讀出 District 與家具座標;座標格式不對時略過座標', () => {
    const l = parseLayout(
      layoutJson({
        interiorFurniture: [
          { itemId: 1, transform: { location: [1, 2, 'x'] } },
          { itemId: 2, transform: { location: [1, 2] } },
        ],
      }),
      'a.json',
    );
    expect(l.district).toBe('The Goblet');
    expect(l.interior.map((i) => i.transform)).toEqual([undefined, undefined]);
  });
});

describe('kelvinToRgb', () => {
  it('6600 K 附近接近白色,低色溫偏紅、高色溫偏藍', () => {
    const [r, g, b] = kelvinToRgb(6600);
    expect(Math.min(r, g, b)).toBeGreaterThan(0.95);
    const warm = kelvinToRgb(2700);
    expect(warm[0]).toBeGreaterThan(warm[2]);
    const cool = kelvinToRgb(12000);
    expect(cool[2]).toBeGreaterThan(cool[0]);
  });
});

describe('sunDirection', () => {
  it('朝向窗戶那一側,單位向量且在上方', () => {
    const d = sunDirection([{ position: [0, 1, 6] }, { position: [2, 1, 6] }]);
    expect(Math.hypot(...d)).toBeCloseTo(1);
    expect(d[1]).toBeGreaterThan(0.5);
    expect(d[2]).toBeGreaterThan(0);
  });
  it('沒有窗戶時用預設方向', () => {
    const d = sunDirection([]);
    expect(Math.hypot(...d)).toBeCloseTo(1);
    expect(d[0]).toBeLessThan(0);
  });
});

describe('usesAlphaCutout', () => {
  // 回歸:M_bgColorChange 照貼圖 alpha(染色遮罩)裁切,吧台的木邊、吧椅的木框整塊消失(2026-12-08)
  it('M_bgColorChange 不裁切', () => {
    expect(usesAlphaCutout('M_bgColorChange')).toBe(false);
  });

  // 回歸:M_bg 一併取消裁切,極北造物院座椅的枝葉變成不透明的面(2026-12-10)
  it.each([
    'M_bg',
    'M_MasterOpacityMask',
    'M_MasterFoliage',
    'M_MasterFoliageSpec',
    'M_bgFoo',
    'fun_b0_m0010_0b',
  ])(
    '%s 照舊裁切',
    (master) => {
      expect(usesAlphaCutout(master)).toBe(true);
    },
  );

  it('沒有 master 時照舊裁切', () => {
    expect(usesAlphaCutout(undefined)).toBe(true);
  });
});

describe('dyeModeOf', () => {
  it.each([
    ['M_MasterTint', 'all', 'all'],
    ['M_MasterTintMask', 'mask', 'mask'],
    // 回歸:2026-12-09 前轉出的模型把 M_bgColorChange 標成不染,牆面收藏櫃染黑仍是白色
    ['M_bgColorChange', null, 'mask'],
    ['M_bg', null, null],
    ['M_MasterMat', null, null],
    [undefined, undefined, null],
  ])('母材質 %s、extras.dye %s → %s', (master, dye, mode) => {
    expect(dyeModeOf(master, dye)).toBe(mode);
  });
});

describe('levelsSpanned', () => {
  // 外接框(公尺)與原點所在樓層 → 顯示的樓層;高度取自 2026-12-08 的大型屋佈局檔
  it.each([
    ['一樓地板上的家具', 0, 1.2, 'Ground Floor', ['Ground Floor']],
    ['略低於地板的地毯不算伸進地下室', -0.03, 0.02, 'Ground Floor', ['Ground Floor']],
    // 回歸:書櫃沉到一樓地板下只露出頂端,原點在地下室,看一樓時整件不見
    ['沉到一樓地板下的書櫃', -2.3, 1.05, 'Basement', ['Basement', 'Ground Floor']],
    ['只露出 5 公分也算', -2.3, 0.05, 'Basement', ['Basement', 'Ground Floor']],
    ['露出不到 5 公分不算', -2.3, 0.04, 'Basement', ['Basement']],
    ['伸出一樓天花板進到二樓', 6.46, 13.01, 'Ground Floor', ['Ground Floor', 'Upper Floor']],
    ['二樓的壁燈往下伸進一樓', 6.16, 7.4, 'Upper Floor', ['Ground Floor', 'Upper Floor']],
    ['從地下室穿到二樓', -3, 8, 'Basement', ['Basement', 'Ground Floor', 'Upper Floor']],
    ['原點樓層一定在內', -0.55, -0.2, 'Ground Floor', ['Basement', 'Ground Floor']],
    // 回歸:二樓挑空處的地板墊鋪在一樓天花板的高度,看二樓時整片不見,百葉簾與沙發懸空(2026-12-10)
    ['鋪在一樓天花板高度的地板墊', 6.46, 6.49, 'Ground Floor', ['Ground Floor', 'Upper Floor']],
    ['立在那層地板墊上的檯燈', 6.45, 6.8, 'Ground Floor', ['Ground Floor', 'Upper Floor']],
    ['樓板以下的天花板吊燈不算', 5.2, 6.45, 'Ground Floor', ['Ground Floor']],
    ['頂到一樓天花板的隔離牆不算', 0, 6.5, 'Ground Floor', ['Ground Floor']],
    ['地下室的家具底部在一樓地板下 0.6 公尺內也算', -0.5, -0.3, 'Basement', ['Basement', 'Ground Floor']],
    ['底部正好在樓板下緣也算', 6.4, 6.45, 'Ground Floor', ['Ground Floor', 'Upper Floor']],
    ['底部低於樓板下緣不算', 6.39, 6.43, 'Ground Floor', ['Ground Floor']],
    ['一樓的家具不會因為樓板規則進地下室', 0.1, 1, 'Ground Floor', ['Ground Floor']],
  ] as const)('%s', (_label, min, max, home, expected) => {
    expect(levelsSpanned(min, max, home)).toEqual(expected);
  });
});

describe('levelTop', () => {
  it.each([
    ['Basement', 0],
    ['Ground Floor', 7],
    ['Upper Floor', Infinity],
    ['', Infinity],
  ])('%s 畫到 %s 公尺', (level, top) => {
    expect(levelTop(level)).toBe(top);
  });
});

describe('waterLookOf', () => {
  // 回歸:水幕隔離牆的 M_Rain 照一般材質畫,變成藍白斑點的靜態貼圖;底部水池 M_BrightWater 沒有顏色(2026-12-10)
  it.each([
    ['M_Rain', 'rain'],
    ['M_BrightWater', 'pool'],
    ['M_MasterMat', null],
    ['M_Waterfall1', null],
    [undefined, null],
  ])('%s → %s', (master, look) => {
    expect(waterLookOf(master)).toBe(look);
  });
});
