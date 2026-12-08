/**
 * 3D 檢視的 three.js 場景:載入房屋本體與家具、染色、樓層切換、點選家具。
 * 擺放內容由 scene-plan.ts 決定;這裡只負責載入與繪製。
 * 第一期骨架:環境光照(IBL)+ 房屋照明的點光源,沒有陰影與後製(D-0008 第 4、5 節的畫質分級之後再加)。
 */
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { color, float, materialColor, mix, texture, uniform, vec3 } from 'three/tsl';
import {
  AgXToneMapping,
  Box3,
  BoxGeometry,
  Color,
  DoubleSide,
  Group,
  Material,
  Mesh,
  MeshPhysicalNodeMaterial,
  MeshStandardMaterial,
  MeshStandardNodeMaterial,
  NoColorSpace,
  Object3D,
  PerspectiveCamera,
  PMREMGenerator,
  PointLight,
  Raycaster,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import type { FurniturePart, Placement, ScenePlan } from './scene-plan';

export interface LoadProgress {
  done: number;
  total: number;
  failed: number;
}

/** 點選到的家具 */
export interface Picked {
  itemId: number;
  name: string;
  dye: string;
  dyeSource: FurniturePart['dyeSource'];
}

const TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'specularColorMap',
  'alphaMap',
] as const;

export class HouseScene {
  private readonly renderer: WebGPURenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(45, 1, 0.05, 300);
  private readonly controls: OrbitControls;
  private readonly gltf: GLTFLoader;
  private readonly ktx2 = new KTX2Loader();
  private readonly cache = new Map<string, Promise<GLTF>>();
  private readonly dyedCache = new Map<string, Material>();
  private readonly dyeOn = uniform(1);
  private readonly root = new Group();
  private readonly ray = new Raycaster();
  private resizeObserver?: ResizeObserver;
  private pending = false;
  private disposed = false;
  private level = '';
  private showCeiling = false;
  /** build 的世代;換佈局檔時遞增,舊一輪 build 的非同步結果就不再加進場景 */
  private generation = 0;
  /** 這一輪 build 額外建立、clear 時要釋放的材質與貼圖 */
  private readonly owned: { dispose(): void }[] = [];

  constructor(
    private readonly host: HTMLElement,
    private readonly modelBase: string,
    basisPath: string,
  ) {
    this.renderer = new WebGPURenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = AgXToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.ktx2.setTranscoderPath(basisPath);
    this.gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(this.ktx2);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.addEventListener('change', () => this.requestRender());
    this.scene.background = new Color(0x0c121a);
    this.scene.add(this.root);
  }

  /** 初始化顯示卡;WebGPU 不可用時 three.js 會自動改用 WebGL 2 */
  async init(): Promise<void> {
    await this.renderer.init();
    if (this.disposed) return;
    this.ktx2.detectSupport(this.renderer);
    const pmrem = new PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.6;
    pmrem.dispose();
    this.host.appendChild(this.renderer.domElement);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.host);
    this.resize();
  }

  /** 目前用的是 WebGPU 還是 WebGL 2(顯示在頁面上,方便回報問題) */
  get backend(): 'WebGPU' | 'WebGL 2' {
    const b = this.renderer.backend as { isWebGPUBackend?: boolean };
    return b.isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
  }

  /** 依場景清單載入;先載房屋本體,再載家具 */
  async build(plan: ScenePlan, onProgress: (p: LoadProgress) => void): Promise<void> {
    this.clear();
    const gen = this.generation;
    const stale = () => gen !== this.generation || this.disposed;
    const progress: LoadProgress = {
      done: 0,
      total: plan.shell.length + plan.furniture.length,
      failed: 0,
    };
    const tick = (ok: boolean) => {
      progress.done++;
      if (!ok) progress.failed++;
      onProgress({ ...progress });
      this.requestRender();
    };
    onProgress({ ...progress });

    for (const l of plan.lights) {
      const light = new PointLight(
        new Color().setRGB(...l.color, SRGBColorSpace),
        l.candela,
        l.range,
        2,
      );
      light.position.set(...l.position);
      light.userData = { level: l.level };
      this.root.add(light);
    }

    await Promise.all(
      plan.shell.map(async (part) => {
        const obj = await this.instance(part.mesh);
        if (stale()) return;
        if (!obj) return tick(false);
        place(obj, part);
        obj.userData = { level: part.level, ceiling: part.ceiling };
        await this.swapMaterials(obj, part.materials);
        if (stale()) return;
        this.root.add(obj);
        tick(true);
      }),
    );
    if (stale()) return;
    this.frame(plan);

    await Promise.all(
      plan.furniture.map(async (f) => {
        const loaded = f.mesh ? await this.instance(f.mesh) : null;
        if (stale()) return;
        const obj = loaded ?? this.placeholder();
        place(obj, f);
        obj.userData = {
          level: f.level,
          picked: {
            itemId: f.itemId,
            name: f.name,
            dye: f.dye,
            dyeSource: f.dyeSource,
          } satisfies Picked,
        };
        this.applyMaterials(obj, f.dye);
        this.root.add(obj);
        tick(!!loaded);
      }),
    );
    if (stale()) return;
    this.applyVisibility();
  }

  setLevel(level: string): void {
    this.level = level;
    this.applyVisibility();
  }

  setCeiling(show: boolean): void {
    this.showCeiling = show;
    this.applyVisibility();
  }

  setDye(on: boolean): void {
    this.dyeOn.value = on ? 1 : 0;
    this.requestRender();
  }

  /** 畫面座標(相對於畫布左上角的像素)→ 點到的家具 */
  pick(x: number, y: number): Picked | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(
      new Vector2((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1),
      this.camera,
    );
    const targets = this.root.children.filter((o) => o.visible && o.userData['picked']);
    let o: Object3D | null = this.ray.intersectObjects(targets, true)[0]?.object ?? null;
    while (o && !o.userData['picked']) o = o.parent;
    return (o?.userData['picked'] as Picked | undefined) ?? null;
  }

  dispose(): void {
    this.disposed = true;
    this.resizeObserver?.disconnect();
    this.controls.dispose();
    this.clear();
    for (const p of this.placeholderParts ?? []) p.dispose();
    this.ktx2.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private clear(): void {
    this.generation++;
    this.root.clear();
    for (const m of this.dyedCache.values()) m.dispose();
    this.dyedCache.clear();
    for (const o of this.owned.splice(0)) o.dispose();
  }

  private async load(path: string): Promise<GLTF | null> {
    let p = this.cache.get(path);
    if (!p) {
      p = this.gltf.loadAsync(this.modelBase + path);
      this.cache.set(path, p);
    }
    try {
      return await p;
    } catch {
      // 失敗的不快取,下次重建時重試
      if (this.cache.get(path) === p) this.cache.delete(path);
      return null;
    }
  }

  private async instance(path: string): Promise<Object3D | null> {
    const g = await this.load(path);
    return g ? g.scene.clone(true) : null;
  }

  /** 房屋本體的材質槽換成地板、牆紙或內裝風格的材質(依 GLB 材質的 extras.slot) */
  private async swapMaterials(obj: Object3D, materials: (string | null)[]): Promise<void> {
    if (!materials.some(Boolean)) return;
    const loaded = await Promise.all(materials.map((m) => (m ? this.material(m) : null)));
    obj.traverse((o) => {
      if (!(o instanceof Mesh) || Array.isArray(o.material)) return;
      const slot = (o.material as Material).userData['slot'];
      const next = typeof slot === 'number' ? loaded[slot] : loaded[0];
      if (next) o.material = next;
    });
  }

  private readonly materialCache = new Map<string, Promise<Material | null>>();
  private material(path: string): Promise<Material | null> {
    let p = this.materialCache.get(path);
    if (!p) {
      p = this.load(path).then(async (g) => {
        if (!g) return null;
        const m = (await g.parser.getDependency('material', 0)) as Material;
        // 地板的平鋪次數(M_MasterTile 的 Tiling);乘法方式未對照 MakePlace 驗證
        const tiling = (m.userData['scalars'] as Record<string, number> | undefined)?.['Tiling'];
        if (tiling && m instanceof MeshStandardMaterial) {
          const tiled = m.clone();
          for (const key of TEXTURE_KEYS) {
            const t = (tiled as unknown as Record<string, Texture | null>)[key];
            if (!t) continue;
            const c = t.clone();
            this.owned.push(c);
            c.wrapS = c.wrapT = RepeatWrapping;
            c.repeat.set(tiling, tiling);
            (tiled as unknown as Record<string, Texture>)[key] = c;
          }
          this.owned.push(tiled);
          return tiled;
        }
        return m;
      });
      this.materialCache.set(path, p);
      // 載入失敗的不快取,下次重建時重試
      void p.then((m) => {
        if (!m && this.materialCache.get(path) === p) this.materialCache.delete(path);
      });
    }
    return p;
  }

  /** 家具材質:染色、玻璃 */
  private applyMaterials(obj: Object3D, dye: string): void {
    obj.traverse((o) => {
      if (!(o instanceof Mesh) || Array.isArray(o.material)) return;
      const m = o.material as MeshStandardMaterial;
      if (m.userData['alpha'] === 'glass') o.material = this.glass();
      else if (dye && (m.userData['dye'] === 'all' || m.userData['dye'] === 'mask'))
        o.material = this.dyed(m, dye);
    });
  }

  private glass(): Material {
    let g = this.dyedCache.get('glass');
    if (!g) {
      const m = new MeshPhysicalNodeMaterial({
        color: 0xffffff,
        roughness: 0.05,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
      });
      m.side = DoubleSide;
      g = m;
      this.dyedCache.set('glass', g);
    }
    return g;
  }

  /**
   * 染色(research.md §6):`all` 整個材質乘上染色;`mask` 只染 `_s` 貼圖藍色通道標記的範圍。
   * `_s` 放在 specularColorMap,但它不是高光顏色,所以改成線性、從高光拿掉,只拿來當遮罩。
   * 同一個材質、同一個顏色共用一份;dyeOn 是所有染色材質共用的開關。
   */
  private dyed(m: MeshStandardMaterial, hex: string): Material {
    const key = `${m.uuid}|${hex}`;
    const hit = this.dyedCache.get(key);
    if (hit) return hit;
    const mask =
      m.userData['dye'] === 'mask'
        ? ((m as MeshStandardMaterial & { specularColorMap?: Texture | null }).specularColorMap ??
          null)
        : null;
    if (m.userData['dye'] === 'mask' && !mask) return m;
    const nm =
      'isMeshPhysicalMaterial' in m
        ? new MeshPhysicalNodeMaterial()
        : new MeshStandardNodeMaterial();
    // 和 three.js 內部把一般材質轉成節點材質的做法相同(NodeLibrary.fromMaterial)
    for (const k in m) {
      if (k === 'id' || k === 'uuid') continue;
      (nm as unknown as Record<string, unknown>)[k] = (m as unknown as Record<string, unknown>)[k];
    }
    let linearMask: Texture | null = null;
    if (mask) {
      // 複製一份再改線性,不動其他沒染色的實例共用的那張
      linearMask = mask.clone();
      linearMask.colorSpace = NoColorSpace;
      this.owned.push(linearMask);
      (nm as unknown as { specularColorMap: Texture | null }).specularColorMap = null;
    }
    const k = linearMask ? texture(linearMask).b : float(1);
    const tint = color(new Color(`#${hex}`));
    // materialColor 是 vec3(貼圖 × 顏色),alpha 由材質另外處理
    nm.colorNode = materialColor.mul(mix(vec3(1, 1, 1), tint, k.mul(this.dyeOn)));
    this.dyedCache.set(key, nm);
    return nm;
  }

  private placeholderParts?: [BoxGeometry, Material];
  /** 沒有模型的家具:半透明灰色方塊,仍然可以點選;幾何與材質共用一份 */
  private placeholder(): Object3D {
    this.placeholderParts ??= [
      new BoxGeometry(0.4, 0.4, 0.4),
      new MeshStandardNodeMaterial({ color: 0x777777, transparent: true, opacity: 0.6 }),
    ];
    const box = new Mesh(...this.placeholderParts);
    box.position.y = 0.2;
    const g = new Group();
    g.add(box);
    return g;
  }

  /** 第一次載入時,讓鏡頭從斜上方看整間房子 */
  private frame(plan: ScenePlan): void {
    const box = new Box3().setFromObject(this.root);
    if (box.isEmpty()) box.set(new Vector3(-8, -1, -8), new Vector3(8, 4, 8));
    const center = box.getCenter(new Vector3());
    const size = box.getSize(new Vector3()).length();
    this.level = plan.levels.includes('Ground Floor') ? 'Ground Floor' : (plan.levels[0] ?? '');
    center.y = this.level === 'Basement' ? -7 : this.level === 'Upper Floor' ? 7 : 0;
    this.controls.target.copy(center);
    // 直向畫面(手機)水平視角較窄,拉遠一點才放得下
    const fit = (size * 0.75) / Math.min(1, this.camera.aspect);
    this.camera.position.copy(center).add(new Vector3(-0.45, 0.75, 0.55).multiplyScalar(fit));
    this.controls.update();
  }

  private applyVisibility(): void {
    for (const o of this.root.children) {
      const level = o.userData['level'] as string | undefined;
      const onLevel = !this.level || !level || level === this.level;
      o.visible = onLevel && (this.showCeiling || !o.userData['ceiling']);
    }
    const y = this.level === 'Basement' ? -7 : this.level === 'Upper Floor' ? 7 : 0;
    const dy = y - this.controls.target.y;
    this.controls.target.y += dy;
    this.camera.position.y += dy;
    this.controls.update();
    this.requestRender();
  }

  private resize(): void {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.requestRender();
  }

  /** 只在畫面有變化時繪製一次,不常駐動畫(D-0007) */
  requestRender(): void {
    if (this.pending || this.disposed) return;
    this.pending = true;
    requestAnimationFrame(() => {
      this.pending = false;
      if (!this.disposed) this.renderer.render(this.scene, this.camera);
    });
  }
}

function place(obj: Object3D, p: Placement): void {
  obj.position.set(...p.position);
  obj.quaternion.set(...p.quaternion);
  obj.scale.set(...p.scale);
}
