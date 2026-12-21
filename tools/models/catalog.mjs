// npm run models 的對照邏輯(純函式,有測試)。讀進 Extract 輸出的原始資料,產生 3D 檢視要用的對照表。
// 格式說明見 docs/SCHEMA.md §2「3D 檢視」。

/** UE 的資源路徑(/Game/A/B.B 或 /Game/A/B.0)→ 封裝檔路徑 MakePlace/Content/A/B.uasset */
export function ueToPkg(objectPath) {
  if (!objectPath) return '';
  const p = objectPath.replace(/\.[^/.]*$/, '');
  if (p.startsWith('/Game/')) return `MakePlace/Content/${p.slice(6)}.uasset`;
  if (p.startsWith('/Engine/')) return `Engine/Content/${p.slice(8)}.uasset`;
  return '';
}

/** 封裝檔路徑 → 模型檔的相對路徑(不含副檔名):MakePlace/Content/A/B.uasset → A/B */
export function pkgToKey(pkg) {
  return pkg.replace(/^MakePlace\/Content\//, '').replace(/\.u(asset|map)$/, '');
}

/** 名稱比對用:解開 UE 的 0xHH 跳脫,只留英數字、轉小寫 */
export function normalizeName(s) {
  return s
    .replace(/0x([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * 資料夾同名的資源(`…/X/X.uasset`)。大小寫不同也算:Re:MakePlace 有 `Lattice-windowedCabinet/Lattice-WindowedCabinet`。
 */
export function isFolderNamesake(pkg) {
  const s = pkg.split('/');
  return s.at(-1).replace(/\.uasset$/, '').toLowerCase() === s.at(-2)?.toLowerCase();
}

const folderOf = (pkg) => pkg.split('/').slice(0, -1).join('/');
const baseName = (pkg) => pkg.split('/').at(-1).replace(/\.u(asset|map)$/, '');

/**
 * 物品 ID → 模型或材質(D-0008 第 2 節第 3 點)。
 * 對照順序:ItemData.Mesh(碰撞模型改用資料夾同名模型)→ CollisionMesh 所在資料夾的同名模型 → 英文名對資料夾名。
 * 地板、牆紙這類房屋部件的資料夾同名資源是材質,不是模型,放在 material。
 *
 * @param {Record<string, any>} rows ItemData 的 Rows
 * @param {Record<string, string[]>} types 資料夾同名資源 → export 種類(Extract types 的輸出)
 * @returns {Record<string, { name: string, mesh?: string, material?: string, how: string }>}
 */
export function mapItems(rows, types) {
  const meshes = new Set();
  const materials = new Set();
  /** 正規化的資料夾名 → 資料夾同名資源(只收 GameAssets / HouseAssets / YardAssets) */
  const byName = new Map();
  for (const [pkg, t] of Object.entries(types)) {
    const kind = t.includes('StaticMesh') ? 'mesh' : t.includes('MaterialInstanceConstant') ? 'material' : '';
    if (!kind) continue;
    (kind === 'mesh' ? meshes : materials).add(pkg);
    const key = normalizeName(baseName(pkg));
    if (!byName.has(key)) byName.set(key, pkg);
  }
  // 資料夾與檔名的大小寫可能不同(Lattice-windowedCabinet/Lattice-WindowedCabinet)
  const meshByLower = new Map([...meshes].map((m) => [m.toLowerCase(), m]));
  const sameNameIn = (folder) =>
    meshByLower.get(`${folder}/${folder.split('/').at(-1)}.uasset`.toLowerCase()) ?? '';

  const out = {};
  for (const [id, row] of Object.entries(rows)) {
    const name = row.ItemName ?? '';
    const mesh = ueToPkg(row.Mesh?.AssetPathName);
    const col = ueToPkg(row.CollisionMesh?.AssetPathName);
    let hit = null;
    if (mesh) {
      // 有些 Mesh 指到碰撞用模型(檔名含 Collision),改用資料夾同名模型
      const m = /collision/i.test(baseName(mesh)) ? sameNameIn(folderOf(mesh)) : mesh;
      if (m) hit = { mesh: m, how: 'mesh' };
    }
    if (!hit && col) {
      const m = sameNameIn(folderOf(col));
      if (m) hit = { mesh: m, how: 'collision' };
    }
    if (!hit) {
      const pkg = byName.get(normalizeName(name));
      if (pkg) hit = meshes.has(pkg) ? { mesh: pkg, how: 'name' } : { material: pkg, how: 'name' };
    }
    out[id] = { name, ...(hit ?? { how: 'none' }) };
  }
  return out;
}

/** ItemData 的 Properties 陣列 → 物件 */
export function itemProps(row) {
  return Object.fromEntries((row.Properties ?? []).map((p) => [p.Key, p.Value]));
}

/** Dyes 資料表 → { 正規化名稱: 6 碼 RGB } */
export function dyeTable(rows) {
  const out = {};
  for (const [key, row] of Object.entries(rows)) {
    const hex = row.Color?.Hex;
    if (hex) out[normalizeName(key)] = hex.slice(0, 6).toUpperCase();
  }
  return out;
}

// ---- 材質

/**
 * 材質實例 → 渲染需要的資訊。母材質可能是另一個材質實例,一路往上找到母材質(M_*)。
 * 染色規則(research.md §6):母材質名稱含 Tint 才染色;含 Mask 時只染 _s 貼圖藍色通道標記的範圍。
 *
 * @param {string} pkg 材質實例的封裝檔路徑
 * @param {Record<string, any[]>} dump Extract json 的輸出(封裝檔路徑 → exports)
 */
export function resolveMaterial(pkg, dump) {
  const textures = {};
  const scalars = {};
  const vectors = {};
  let twoSided;
  let blend;
  let cur = pkg;
  let master = '';
  for (let depth = 0; cur && depth < 8; depth++) {
    const e = dump[cur]?.find((x) => x.Type === 'MaterialInstanceConstant' || x.Type === 'Material');
    if (!e) {
      master = baseName(cur);
      break;
    }
    const P = e.Properties ?? {};
    // 子材質的設定優先,所以只填還沒有的
    for (const t of P.TextureParameterValues ?? []) {
      const n = t.ParameterInfo?.Name;
      const v = ueToPkg(t.ParameterValue?.ObjectPath);
      if (n && v && !(n in textures)) textures[n] = v;
    }
    for (const s of P.ScalarParameterValues ?? []) {
      const n = s.ParameterInfo?.Name;
      if (n && !(n in scalars)) scalars[n] = s.ParameterValue;
    }
    for (const s of P.VectorParameterValues ?? []) {
      const n = s.ParameterInfo?.Name;
      const c = s.ParameterValue;
      if (n && c && !(n in vectors)) vectors[n] = [c.R, c.G, c.B, c.A];
    }
    const o = P.BasePropertyOverrides ?? {};
    if (twoSided === undefined && o.bOverride_TwoSided) twoSided = !!o.TwoSided;
    if (blend === undefined && o.bOverride_BlendMode) blend = o.BlendMode;
    if (e.Type === 'Material') {
      master = baseName(cur);
      if (twoSided === undefined && P.TwoSided !== undefined) twoSided = !!P.TwoSided;
      if (blend === undefined && P.BlendMode) blend = P.BlendMode;
      break;
    }
    const parent = ueToPkg(P.Parent?.ObjectPath);
    if (!parent) break;
    master = baseName(parent);
    cur = parent;
  }
  return {
    master,
    dye: dyeMode(master),
    emissive: /Emissive/.test(master),
    alpha: alphaMode(master, blend),
    twoSided: twoSided ?? /Foliage|TwoSided/.test(master),
    textures: pickTextures(textures),
    ...(Object.keys(scalars).length ? { scalars } : {}),
    ...(Object.keys(vectors).length ? { vectors } : {}),
  };
}

/**
 * 母材質 → 染色方式。`all` 整個材質乘上染色;`mask` 只染底色貼圖 alpha 高的部分(灰階的部分,
 * 2026-12-09 由貼圖實測:alpha 高的像素 97–100% 是灰階)。`M_bgColorChange` 也用同一種遮罩。
 */
export function dyeMode(master) {
  if (/^M_bgColorChange$/.test(master)) return 'mask';
  if (/Tint/.test(master)) return /Mask/.test(master) ? 'mask' : 'all';
  return null;
}

function alphaMode(master, blend) {
  if (/Glass/.test(master)) return 'glass';
  if (blend && /Translucent/.test(blend)) return 'blend';
  if (/Opacity|Foliage/.test(master) || (blend && /Masked/.test(blend))) return 'mask';
  return 'opaque';
}

/** 參數名不統一(Base、PM_Diffuse、Diffuse…),依名稱與檔名尾碼(_d/_n/_s)整理成 base / normal / spec */
function pickTextures(t) {
  const out = {};
  const pick = (slot, names, suffix) => {
    for (const n of names) if (t[n]) return (out[slot] = t[n]);
    const hit = Object.values(t).find((v) => new RegExp(`_${suffix}\\.uasset$`, 'i').test(v));
    if (hit) out[slot] = hit;
  };
  pick('base', ['Base', 'PM_Diffuse', 'Diffuse', 'BaseColor'], 'd');
  pick('normal', ['Normal', 'PM_Normals', 'Normals'], 'n');
  pick('spec', ['Specular', 'PM_SpecularMasks', 'Spec'], 's');
  return out;
}

// ---- 座標

const rad = Math.PI / 180;

/** UE 的 FRotator(度)→ 四元數 [x, y, z, w],同 FRotator::Quaternion() */
export function rotatorToQuat(r) {
  const [sp, cp] = [Math.sin((r?.Pitch ?? 0) * rad * 0.5), Math.cos((r?.Pitch ?? 0) * rad * 0.5)];
  const [sy, cy] = [Math.sin((r?.Yaw ?? 0) * rad * 0.5), Math.cos((r?.Yaw ?? 0) * rad * 0.5)];
  const [sr, cr] = [Math.sin((r?.Roll ?? 0) * rad * 0.5), Math.cos((r?.Roll ?? 0) * rad * 0.5)];
  return [
    cr * sp * sy - sr * cp * cy,
    -cr * sp * cy - sr * cp * sy,
    cr * cp * sy - sr * sp * cy,
    cr * cp * cy + sr * sp * sy,
  ];
}

function quatMul([ax, ay, az, aw], [bx, by, bz, bw]) {
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

function quatRotate(q, [x, y, z]) {
  const [rx, ry, rz] = quatMul(quatMul(q, [x, y, z, 0]), [-q[0], -q[1], -q[2], q[3]]);
  return [rx, ry, rz];
}

/** @typedef {{ loc: number[], quat: number[], scale: number[] }} UeTransform */

/** 元件的相對位置(UE 單位)→ UeTransform */
export function componentTransform(P) {
  const l = P.RelativeLocation ?? {};
  const s = P.RelativeScale3D ?? {};
  return {
    loc: [l.X ?? 0, l.Y ?? 0, l.Z ?? 0],
    quat: rotatorToQuat(P.RelativeRotation),
    scale: [s.X ?? 1, s.Y ?? 1, s.Z ?? 1],
  };
}

/** 父 ∘ 子 */
export function compose(parent, child) {
  const scaled = child.loc.map((v, i) => v * parent.scale[i]);
  const r = quatRotate(parent.quat, scaled);
  return {
    loc: r.map((v, i) => v + parent.loc[i]),
    quat: quatMul(parent.quat, child.quat),
    scale: child.scale.map((v, i) => v * parent.scale[i]),
  };
}

const round = (v, d = 5) => Math.round(v * 10 ** d) / 10 ** d || 0;

/**
 * UE(公分、Z 朝上、左手)→ three.js / glTF(公尺、Y 朝上、右手)。實測確認見 research.md §6:
 * 位置 (x, y, z) → (x, z, y) / 100;四元數 (x, y, z, w) → (-x, -z, -y, w);縮放 (x, y, z) → (x, z, y)。
 */
export function toThree(t) {
  const [x, y, z] = t.loc;
  const [qx, qy, qz, qw] = t.quat;
  return {
    position: [x, z, y].map((v) => round(v / 100)),
    quaternion: [-qx, -qz, -qy, qw].map((v) => round(v, 6)),
    scale: [t.scale[0], t.scale[2], t.scale[1]].map((v) => round(v)),
  };
}

// ---- 房屋本體

export const LEVELS = ['Basement', 'Ground Floor', 'Upper Floor'];

/** UE 的 Z(公分)→ 樓層。每層 700;天花板燈(650、-50)算下面那層 */
export function levelOf(z) {
  return LEVELS[Math.max(0, Math.min(2, Math.floor((z + 1) / 700) + 1))];
}

/** 不是房屋本體的東西:編輯器用的球、背景方塊、空模型 */
const JUNK = /\/Meshes\/VoidIndicationSphere\/|\/ShameCube\/|\/Others\/Empty\//;

/**
 * 從地圖的 exports 取出房屋本體的元件與燈光。
 * 內裝風格(InteriorStyles/<風格>/)的路徑換成 {style},頁面依佈局檔的 District 代入;
 * 地板、牆紙、照明、門窗標成 slot,頁面依佈局檔的 interiorFixture 換掉。
 *
 * @param {any[]} exports 地圖的 exports
 * @param {string[]} styles 內裝風格的資料夾名
 */
export function buildShell(exports, styles) {
  const styleRe = new RegExp(`/InteriorStyles/(${styles.join('|')})/`);
  // AttachParent 的 ObjectName 形如 StaticMeshComponent'Map:PersistentLevel.Actor.Comp',對到元件
  const nameOf = (e) => `${e.Type}'${(e.Outer?.ObjectName ?? '').replace(/^[^']*'|'$/g, '')}.${e.Name}'`;
  const byObjectName = new Map(exports.map((e) => [nameOf(e), e]));
  const actorOf = (e) => (e.Outer?.ObjectName ?? '').replace(/'$/, '').split('.').at(-1);
  const worldOf = (e, depth = 0) => {
    const t = componentTransform(e.Properties ?? {});
    const parent = e.Properties?.AttachParent && byObjectName.get(e.Properties.AttachParent.ObjectName);
    return parent && depth < 8 ? compose(worldOf(parent, depth + 1), t) : t;
  };
  const template = (pkg) => {
    const m = pkg.match(styleRe);
    return m ? { path: pkgToKey(pkg.replace(styleRe, '/InteriorStyles/{style}/')), style: m[1] } : { path: pkgToKey(pkg) };
  };

  let defaultStyle = '';
  const components = [];
  for (const e of exports) {
    if (e.Type !== 'StaticMeshComponent') continue;
    const P = e.Properties ?? {};
    const meshPkg = ueToPkg(P.StaticMesh?.ObjectPath);
    if (!meshPkg || JUNK.test(meshPkg)) continue;
    const world = worldOf(e);
    const mesh = template(meshPkg);
    if (mesh.style) defaultStyle ||= mesh.style;
    const overrides = (P.OverrideMaterials ?? []).map((m) => ueToPkg(m?.ObjectPath));
    const c = {
      actor: actorOf(e),
      level: levelOf(world.loc[2]),
      mesh: mesh.path,
      ...toThree(world),
    };
    const slot = slotOf(meshPkg, overrides);
    if (slot) c.slot = slot;
    // 依材質槽:地板、牆紙由佈局檔決定,記成 {floor} / {wall};WorldGridMaterial 是執行時才換的占位材質
    const mats = overrides.map((m) =>
      !m || /WorldGridMaterial/.test(m)
        ? null
        : m.includes('/HouseAssets/Flooring/')
          ? '{floor}'
          : m.includes('/HouseAssets/Wallpaper/')
            ? '{wall}'
            : template(m).path,
    );
    if (mats.some(Boolean)) c.materials = mats;
    components.push(c);
  }

  const lights = [];
  for (const e of exports) {
    if (e.Type !== 'PointLightComponent' && e.Type !== 'RectLightComponent') continue;
    const P = e.Properties ?? {};
    const world = worldOf(e);
    const t = toThree(world);
    const parent = P.AttachParent && byObjectName.get(P.AttachParent.ObjectName);
    lights.push({
      type: e.Type === 'PointLightComponent' ? 'point' : 'rect',
      level: levelOf(world.loc[2]),
      ...(parent ? { attachedTo: actorOf(parent) } : {}),
      position: t.position,
      ...(e.Type === 'RectLightComponent' ? { quaternion: t.quaternion, size: [(P.SourceWidth ?? 64) / 100, (P.SourceHeight ?? 64) / 100] } : {}),
      intensity: P.Intensity ?? null,
      units: (P.IntensityUnits ?? '').replace('ELightUnits::', '') || null,
      range: round((P.AttenuationRadius ?? 1000) / 100),
      temperature: P.bUseTemperature ? (P.Temperature ?? 6500) : null,
      castShadows: P.CastShadows ?? true,
    });
  }
  return { defaultStyle, components, lights };
}

/** 元件會被佈局檔的哪一種部件換掉 */
function slotOf(meshPkg, overrides) {
  if (overrides.some((m) => m.includes('/HouseAssets/Flooring/'))) return 'floor';
  if (overrides.some((m) => m.includes('/HouseAssets/Wallpaper/'))) return 'wall';
  if (overrides.some((m) => /WorldGridMaterial/.test(m))) return 'simpleFrame';
  if (meshPkg.includes('/HouseAssets/CeilingLight/')) return 'light';
  if (meshPkg.includes('/HouseAssets/Window/')) return 'window';
  if (meshPkg.includes('/HouseAssets/MainDoor/')) return 'door';
  return '';
}

/** 內裝風格資料夾(InteriorStyles 底下,SizeCommon 是各風格共用的) */
export function listStyles(files) {
  const s = new Set();
  for (const p of files) {
    const m = p.match(/\/HouseAssets\/InteriorStyles\/([^/]+)\//);
    if (m && m[1] !== 'SizeCommon') s.add(m[1]);
  }
  return [...s].sort();
}

/**
 * 哪些內裝風格缺少路徑裡帶 `{style}` 的檔案(任一個缺就算缺)。沒有帶 `{style}` 的路徑不算。
 *
 * @param {(string | null)[]} paths 資源路徑,例如 `HouseAssets/InteriorStyles/{style}/Material/MI_Ceiling`
 * @param {string[]} styles 內裝風格的資料夾名
 * @param {(path: string) => boolean} exists 檔案是否有轉出來
 */
export function stylesMissing(paths, styles, exists) {
  const styled = paths.filter((p) => p && p.includes('{style}'));
  return styles.filter((st) => styled.some((p) => !exists(p.replace('{style}', st))));
}
