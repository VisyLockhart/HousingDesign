/**
 * 3D 檢視的 three.js 場景:載入房屋本體與家具、染色、樓層切換、點選家具。
 * 擺放內容由 scene-plan.ts 決定;這裡只負責載入與繪製。
 * 光照與後製依四級畫質(quality.ts,D-0008 第 4、5 節):環境光照(IBL)、窗戶方向的日光與陰影、
 * 房屋照明的點光源、窗戶面光源、GTAO、SMAA/TRAA、只對發光材質的光暈。
 */
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RectAreaLightTexturesLib } from 'three/addons/lights/RectAreaLightTexturesLib.js';
import { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import {
  color,
  colorToDirection,
  directionToColor,
  emissive,
  float,
  materialColor,
  mix,
  mrt,
  mx_fractal_noise_float,
  normalView,
  output,
  pass,
  renderOutput,
  sample,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  velocity,
} from 'three/tsl';
import {
  AgXToneMapping,
  Box3,
  BoxGeometry,
  ClippingGroup,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  Material,
  Mesh,
  MeshBasicNodeMaterial,
  MeshPhysicalNodeMaterial,
  MeshStandardMaterial,
  MeshStandardNodeMaterial,
  Node,
  Object3D,
  PCFShadowMap,
  Plane,
  PerspectiveCamera,
  PMREMGenerator,
  PointLight,
  Raycaster,
  RectAreaLight,
  RectAreaLightNode,
  RenderPipeline,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  Texture,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import {
  FrameMonitor,
  GpuInfo,
  PROFILES,
  Quality,
  QualityProfile,
  limitLights,
} from './quality';
import { CameraView, ease, focusView, isClick, lerpView } from './camera-focus';
import {
  Look,
  WalkKey,
  isLookSpike,
  lookOf,
  moveDelta,
  orbitCenter,
  stepSpeed,
  turn,
  walkKey,
  walkView,
} from './walk';
import {
  dyeModeOf,
  FLOOR_Y,
  levelTop,
  levelsSpanned,
  POOL_LOOK,
  RAIN_LOOK,
  sunDirection,
  usesAlphaCutout,
  WALLPAPER_SLOT,
  waterLookOf,
  type FurniturePart,
  type Placement,
  type ScenePlan,
  type Vec3,
} from './scene-plan';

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

/** 點到的家具與它在場景裡的範圍(外接球),用來聚焦 */
export interface PickHit {
  item: Picked;
  center: Vec3;
  radius: number;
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

/** 各樓層地板面的高度(公尺),鏡頭與剖面以它為準 */
const levelY = (level: string) => FLOOR_Y[level] ?? 0;
/** 不切時裁切面的高度(公尺),比任何房子都高 */
const NO_SECTION = 1e4;
/** 逐批顯示新物件時,一格繪製的目標時間(毫秒) */
const COMPILE_FRAME_MS = 100;
/** 一格最多顯示幾件(材質都編過的家具也要上傳幾何,不無限放) */
const MAX_BATCH_OBJECTS = 64;
/** 一格最多編幾種新著色器 */
const MAX_BATCH_PROGRAMS = 8;
/** 一格最多幾個新材質:著色器相同,每個材質第一次繪製仍要建一次節點(實測每個約 2–4 ms) */
const MAX_BATCH_MATERIALS = 24;

/** TRAA 停下來後再畫幾格讓畫面收斂(之後就不再繪製) */
const SETTLE_FRAMES = 24;

export type CameraMode = 'orbit' | 'walk';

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
  /** 房屋本體、家具與燈光;剖面高度用它的裁切面(只留下面) */
  private readonly root = new ClippingGroup();
  /** 剖面:法線朝下,constant 是保留範圍的最高點(公尺);不切時放到很高 */
  private readonly section = new Plane(new Vector3(0, -1, 0), NO_SECTION);
  /** 剖面高度(離目前樓層地板的公尺數);null 不切 */
  private sectionHeight: number | null = null;
  private readonly ray = new Raycaster();
  private readonly sun = new DirectionalLight(0xfff1dc, 1.6);
  private resizeObserver?: ResizeObserver;
  private pending = false;
  /** 還要連續畫幾格(TRAA 收斂、鏡頭動畫) */
  private framesLeft = 0;
  private disposed = false;
  private loading = false;
  private quality: Quality = 'low';
  private profile: QualityProfile = PROFILES.low;
  private pipeline: RenderPipeline | null = null;
  private qualityApplied = false;
  private readonly pipelineParts: { dispose(): void }[] = [];
  private readonly monitor = new FrameMonitor();
  /** 畫面持續太慢時通知(由頁面決定要不要降級) */
  onSlow: (() => void) | null = null;
  /** 減少動態效果:樓層切換、聚焦家具時鏡頭直接跳過去 */
  reducedMotion = false;
  private cameraAnim = 0;
  /** 鏡頭操作:環繞(OrbitControls)或漫遊(鎖定游標的第一人稱自由飛行) */
  private mode: CameraMode = 'orbit';
  /** 漫遊時按住的移動鍵 */
  private readonly held = new Set<WalkKey>();
  /** 漫遊的速度倍率(滾輪調整) */
  private walkSpeed = 1;
  private walkFrame = 0;
  private walkLast = 0;
  /** 鎖定游標的時間(performance.now);剛鎖定時的滑鼠移動不算 */
  private lockedAt = 0;
  /** 正在請求鎖定游標(防止連點重複請求;請求中的 pointerlockerror 由 requestLock 自己處理) */
  private lockPending = false;
  /** 視窗、文件上的監聽器;dispose 時一起移除 */
  private readonly listeners = new AbortController();
  /** 漫遊速度倍率改變時通知頁面 */
  onWalkSpeed: ((speed: number) => void) | null = null;
  /** 游標鎖定或放開時通知頁面 */
  onPointerLock: ((locked: boolean) => void) | null = null;
  /** 無法鎖定游標(瀏覽器不允許,或剛按 Esc 放開後馬上再鎖)時通知頁面 */
  onPointerLockError: (() => void) | null = null;
  private level = '';
  /** 鏡頭目前對應的樓層(漫遊換樓層時算高度差) */
  private cameraLevel = '';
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
    // 使用者真的拖曳或捲動時才停下進行中的鏡頭動畫,不和手指搶;
    // 只是點一下(點別的家具或空白處)不打斷
    const el = this.renderer.domElement;
    let down: { x: number; y: number } | null = null;
    el.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
    el.addEventListener('pointerup', () => (down = null));
    el.addEventListener('pointercancel', () => (down = null));
    el.addEventListener('pointermove', (e) => {
      if (down && e.buttons && !isClick(down, { x: e.clientX, y: e.clientY }))
        cancelAnimationFrame(this.cameraAnim);
    });
    el.addEventListener('wheel', () => cancelAnimationFrame(this.cameraAnim), { passive: true });
    this.listenWalk(el);
    this.scene.background = new Color(0x0c121a);
    this.root.clippingPlanes = [this.section];
    this.scene.add(this.root);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.sun.shadow.radius = 4;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);
  }

  /** 初始化顯示卡;WebGPU 不可用時 three.js 會自動改用 WebGL 2 */
  async init(): Promise<void> {
    await this.renderer.init();
    if (this.disposed) return;
    this.ktx2.detectSupport(this.renderer);
    RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init());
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

  /** 顯示卡資訊,用來挑預設畫質 */
  async gpuInfo(): Promise<GpuInfo> {
    const mobile =
      (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile ??
      (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
    let name = '';
    try {
      const b = this.renderer.backend as {
        isWebGPUBackend?: boolean;
        device?: { adapterInfo?: GPUAdapterInfo };
        gl?: WebGL2RenderingContext;
      };
      if (b.isWebGPUBackend) {
        const info =
          b.device?.adapterInfo ?? (await navigator.gpu?.requestAdapter())?.info ?? undefined;
        if (info) name = [info.vendor, info.architecture, info.description].join(' ');
      } else if (b.gl) {
        const ext = b.gl.getExtension('WEBGL_debug_renderer_info');
        name = String(
          b.gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : b.gl.RENDERER) ?? '',
        );
      }
    } catch {
      /* 取不到就用預設 */
    }
    return { backend: this.backend, name: name.trim(), mobile };
  }

  /** 套用畫質等級:燈光、陰影、後製 */
  setQuality(q: Quality): void {
    if (q === this.quality && this.qualityApplied) return;
    this.qualityApplied = true;
    this.quality = q;
    this.profile = PROFILES[q];
    this.sun.castShadow = this.profile.shadowMapSize > 0;
    // 陰影貼圖每次繪製時由 three 依 mapSize 調整大小,這裡只改尺寸
    if (this.sun.castShadow)
      this.sun.shadow.mapSize.set(this.profile.shadowMapSize, this.profile.shadowMapSize);
    this.buildPipeline();
    // 燈光數量與陰影改變後,材質要重新編譯
    this.root.traverse((o) => {
      if (o instanceof Mesh && !Array.isArray(o.material)) (o.material as Material).needsUpdate = true;
    });
    this.monitor.reset();
    // 只開關燈光,不動鏡頭(樓層動畫進行中時不打斷)。
    // 材質都標了重編,燈光沒變也要全部重新排隊,否則下一格會同步編完所有看得到的物件
    this.applyVisibility(null, true);
  }

  /**
   * 後製管線。GTAO 直接乘在畫面上(包含直接光),是近似;
   * 要只壓暗間接光得多畫一次法線與深度(builtinAOContext),之後看效能再決定。
   */
  private buildPipeline(): void {
    this.pipeline?.dispose();
    this.pipeline = null;
    for (const p of this.pipelineParts.splice(0)) p.dispose();
    const pr = this.profile;
    if (!pr.gtao && pr.antialias === 'none' && !pr.bloom) {
      // 「低」:不經後製,直接繪製到畫面(畫布本身的 MSAA)
      return;
    }
    // 反鋸齒交給 SMAA / TRAA;場景這一趟不開 MSAA(TRAA 複製深度時取樣數必須是 1)
    const scenePass = pass(this.scene, this.camera, { samples: 0 });
    this.pipelineParts.push(scenePass);
    const outputs: Record<string, Node> = { output };
    if (pr.gtao) outputs['normal'] = directionToColor(normalView);
    if (pr.antialias === 'traa') outputs['velocity'] = velocity;
    if (pr.bloom) outputs['emissive'] = emissive;
    scenePass.setMRT(mrt(outputs));

    const depth = scenePass.getTextureNode('depth');
    let col = scenePass.getTextureNode('output') as unknown as ReturnType<typeof vec4>;
    if (pr.gtao) {
      // 法線只需要 8 位元
      scenePass.getTexture('normal').type = UnsignedByteType;
      const normalTex = scenePass.getTextureNode('normal');
      const aoPass = ao(
        depth,
        sample((uv) => colorToDirection(normalTex.sample(uv))),
        this.camera,
      );
      aoPass.resolutionScale = 0.5;
      aoPass.useTemporalFiltering = pr.antialias === 'traa';
      this.pipelineParts.push(aoPass);
      col = vec4(col.rgb.mul(aoPass.getTextureNode().r), col.a);
    }
    if (pr.bloom) {
      const glow = bloom(scenePass.getTextureNode('emissive'), 0.8, 0.4, 0);
      this.pipelineParts.push(glow);
      col = vec4(col.rgb.add(glow.rgb), col.a);
    }
    const pipeline = new RenderPipeline(this.renderer);
    if (pr.antialias === 'traa') {
      const t = traa(col, depth, scenePass.getTextureNode('velocity'), this.camera);
      this.pipelineParts.push(t);
      pipeline.outputNode = t;
    } else if (pr.antialias === 'smaa') {
      // SMAA 要在色調映射之後做
      pipeline.outputColorTransform = false;
      const a = smaa(renderOutput(col));
      this.pipelineParts.push(a);
      pipeline.outputNode = a;
    } else {
      pipeline.outputNode = col;
    }
    this.pipeline = pipeline;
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
    this.loading = true;
    // 一開始就只開目前樓層的燈與物件:著色器的快取鍵包含開著的燈,
    // 先全部開著載入、最後才關掉,每個材質會被編譯兩次(大型屋實測卡住約 1 分鐘)
    this.level = firstLevel(plan);

    // 每層最多幾盞依畫質而定:先全部建好,applyVisibility 依等級開關
    const rank = new Map(
      [Infinity, 4, 2].map((n) => [n, new Set(limitLights(plan.lights, n))] as const),
    );
    for (const l of plan.lights) {
      const light = new PointLight(
        new Color().setRGB(...l.color, SRGBColorSpace),
        l.candela,
        l.range,
        2,
      );
      light.position.set(...l.position);
      light.userData = {
        level: l.level,
        light: 'point',
        // 這盞在哪些上限下保留
        keep: [...rank].filter(([, set]) => set.has(l)).map(([n]) => n),
      };
      light.visible = this.shown(light);
      this.root.add(light);
    }
    for (const w of plan.windowLights) {
      const light = new RectAreaLight(
        new Color().setRGB(...w.color, SRGBColorSpace),
        w.luminance,
        w.width,
        w.height,
      );
      light.position.set(...w.position);
      light.lookAt(
        w.position[0] + w.direction[0],
        w.position[1] + w.direction[1],
        w.position[2] + w.direction[2],
      );
      light.userData = { level: w.level, light: 'window' };
      light.visible = this.shown(light);
      this.root.add(light);
    }
    this.sunFrom = sunDirection(plan.windowLights);

    await Promise.all(
      plan.shell.map(async (part) => {
        const obj = await this.instance(part.mesh);
        if (stale()) return;
        if (!obj) return tick(false);
        place(obj, part);
        obj.userData = { level: part.level, ceiling: part.ceiling };
        await this.swapMaterials(obj, part.materials);
        if (stale()) return;
        shadows(obj);
        await this.reveal(obj);
        if (stale()) return;
        tick(true);
      }),
    );
    if (stale()) return;
    this.frame();
    this.applySection();
    this.fitSun();

    await Promise.all(
      plan.furniture.map(async (f) => {
        const loaded = f.mesh ? await this.instance(f.mesh) : null;
        if (stale()) return;
        const obj = loaded ?? this.placeholder();
        place(obj, f);
        const box = new Box3().setFromObject(obj);
        obj.userData = {
          level: f.level,
          // 沉到地板下、伸出天花板的家具,在它伸進去的樓層也顯示
          levels: box.isEmpty() ? [f.level] : levelsSpanned(box.min.y, box.max.y, f.level),
          picked: {
            itemId: f.itemId,
            name: f.name,
            dye: f.dye,
            dyeSource: f.dyeSource,
          } satisfies Picked,
        };
        if (f.wallpaper && loaded) await this.swapWallpaper(obj, f.wallpaper);
        if (stale()) return;
        this.applyMaterials(obj, f.dye);
        shadows(obj);
        await this.reveal(obj);
        if (stale()) return;
        // 本來就沒有模型的家具已列在「N 件家具沒有 3D 模型」,不再算成載入失敗
        tick(!f.mesh || !!loaded);
      }),
    );
    if (stale()) return;
    this.loading = false;
    this.monitor.reset();
    this.applyVisibility(false);
  }

  setLevel(level: string): void {
    this.level = level;
    this.applySection();
    this.applyVisibility(!this.reducedMotion);
  }

  /**
   * 剖面高度:切掉目前樓層地板以上 height 公尺的房屋與家具(「封層」蓋法用家具當天花板時,從上方看得到房間)。
   * null 不切,但仍切在上一層的地板面(levelTop):伸進上一層的家具不會浮在這一層上方。換樓層時跟著該層的地板高度。
   */
  setSection(height: number | null): void {
    this.sectionHeight = height;
    this.applySection();
  }

  private applySection(): void {
    const h = this.sectionHeight;
    const top = levelTop(this.level);
    const cut = h === null ? NO_SECTION : levelY(this.level) + h;
    this.section.constant = Math.min(cut, Number.isFinite(top) ? top : NO_SECTION);
    this.requestRender();
  }

  setCeiling(show: boolean): void {
    this.showCeiling = show;
    this.applyVisibility(false);
  }

  setDye(on: boolean): void {
    this.dyeOn.value = on ? 1 : 0;
    this.requestRender();
  }

  /** 畫面座標(相對於畫布左上角的像素)→ 點到的家具 */
  pick(x: number, y: number): PickHit | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(
      new Vector2((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1),
      this.camera,
    );
    const targets = this.root.children.filter((o) => o.visible && o.userData['picked']);
    // 被剖面切掉的部分看不到,也點不到
    const cut = this.section.constant;
    let o: Object3D | null =
      this.ray.intersectObjects(targets, true).find((h) => h.point.y <= cut)?.object ?? null;
    while (o && !o.userData['picked']) o = o.parent;
    if (!o) return null;
    const box = new Box3().setFromObject(o);
    const center = box.getCenter(new Vector3());
    const radius = box.isEmpty() ? 0.3 : box.getSize(new Vector3()).length() / 2;
    return { item: o.userData['picked'] as Picked, center: center.toArray(), radius };
  }

  /** 畫面中央(漫遊的準星)點到的家具 */
  pickCenter(): PickHit | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return this.pick(rect.width / 2, rect.height / 2);
  }

  /**
   * 切換鏡頭操作。漫遊時停用環繞控制器、不移動鏡頭位置;
   * 控制器的目標一直放在視線前方,切回環繞時就繞著前方那一點轉。
   */
  setCameraMode(mode: CameraMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.held.clear();
    cancelAnimationFrame(this.walkFrame);
    this.walkFrame = 0;
    cancelAnimationFrame(this.cameraAnim);
    this.controls.enabled = mode === 'orbit';
    if (mode === 'orbit' && this.pointerLocked) document.exitPointerLock();
    const position = this.camera.position.toArray();
    const look = lookOf(this.view());
    if (mode === 'walk') {
      this.setView(walkView(position, look));
      return;
    }
    // 環繞中心:準星對到的東西,或視線和目前樓層地板的交點
    this.setView({ position, target: orbitCenter(position, look, levelY(this.level), this.centerHit()) });
  }

  /** 畫面中央的視線碰到的第一個看得到的東西(房屋本體或家具)離鏡頭多遠;沒碰到回 null */
  private centerHit(): number | null {
    this.ray.setFromCamera(new Vector2(0, 0), this.camera);
    const cut = this.section.constant;
    const hit = this.ray
      .intersectObjects(this.root.children.filter((o) => o.visible), true)
      .find((h) => h.point.y <= cut && h.object.visible);
    return hit?.distance ?? null;
  }

  /** 漫遊模式下鎖定游標(要在使用者點擊的事件裡呼叫) */
  lockPointer(): void {
    if (this.mode !== 'walk' || this.pointerLocked || this.lockPending) return;
    this.lockPending = true;
    void this.requestLock().finally(() => (this.lockPending = false));
  }

  /**
   * 先要原始的滑鼠移動(unadjustedMovement:不套系統加速度,也避開 Chrome 的假值),
   * 不支援時改用一般鎖定。新的瀏覽器回傳 Promise,舊的回傳 undefined、失敗時發 pointerlockerror 事件。
   */
  private async requestLock(): Promise<void> {
    const el = this.renderer.domElement;
    try {
      await el.requestPointerLock({ unadjustedMovement: true });
      return;
    } catch (e) {
      // 使用者剛按 Esc 放開等不是「不支援」的失敗,直接通知
      if (!(e instanceof DOMException && e.name === 'NotSupportedError')) {
        this.onPointerLockError?.();
        return;
      }
    }
    try {
      await el.requestPointerLock();
    } catch {
      this.onPointerLockError?.();
    }
  }

  get pointerLocked(): boolean {
    return document.pointerLockElement === this.renderer.domElement;
  }

  private listenWalk(el: HTMLCanvasElement): void {
    const signal = this.listeners.signal;
    document.addEventListener(
      'pointerlockchange',
      () => {
        const locked = this.pointerLocked;
        if (locked) this.lockedAt = performance.now();
        else this.held.clear();
        this.onPointerLock?.(locked);
      },
      { signal },
    );
    // 回傳 undefined 的舊瀏覽器只會發事件;請求中的失敗(含 unadjustedMovement 不支援後退回)由 requestLock 通知
    document.addEventListener(
      'pointerlockerror',
      () => {
        if (!this.lockPending) this.onPointerLockError?.();
      },
      { signal },
    );
    el.addEventListener(
      'mousemove',
      (e) => {
        if (this.mode !== 'walk' || !this.pointerLocked) return;
        if (!e.movementX && !e.movementY) return;
        if (isLookSpike(e.movementX, e.movementY, performance.now() - this.lockedAt)) return;
        this.look(turn(lookOf(this.view()), e.movementX, e.movementY));
      },
      { signal },
    );
    // 漫遊時滾輪調整移動速度,不捲動頁面
    el.addEventListener(
      'wheel',
      (e) => {
        if (this.mode !== 'walk') return;
        e.preventDefault();
        const next = stepSpeed(this.walkSpeed, e.deltaY);
        if (next === this.walkSpeed) return;
        this.walkSpeed = next;
        this.onWalkSpeed?.(next);
      },
      { passive: false, signal },
    );
    // 只在鎖定游標時接管鍵盤,不影響頁面其他地方的方向鍵與空白鍵
    window.addEventListener(
      'keydown',
      (e) => {
        if (this.mode !== 'walk' || !this.pointerLocked) return;
        const k = walkKey(e.code);
        if (!k || e.ctrlKey || e.altKey || e.metaKey) return;
        e.preventDefault();
        if (this.held.has(k)) return;
        this.held.add(k);
        this.startWalk();
      },
      { signal },
    );
    window.addEventListener(
      'keyup',
      (e) => {
        const k = walkKey(e.code);
        if (k) this.held.delete(k);
      },
      { signal },
    );
    // 切到別的視窗時放開所有鍵,避免一直往前飛
    window.addEventListener('blur', () => this.held.clear(), { signal });
  }

  /** 按住移動鍵時每格移動;放開全部鍵就停,不常駐繪製(D-0007) */
  private startWalk(): void {
    if (this.walkFrame) return;
    cancelAnimationFrame(this.cameraAnim);
    this.walkLast = performance.now();
    const step = (now: number) => {
      this.walkFrame = 0;
      if (this.disposed || this.mode !== 'walk' || !this.held.size) return;
      // 畫面卡頓時照實際經過的時間移動;但一格最多算 0.25 秒,分頁切走後回來不會一次飛很遠
      const dt = Math.min(0.25, (now - this.walkLast) / 1000);
      this.walkLast = now;
      const look = lookOf(this.view());
      const d = moveDelta(this.held, look, this.walkSpeed, dt);
      const p = this.camera.position;
      this.setView(walkView([p.x + d[0], p.y + d[1], p.z + d[2]], look));
      this.walkFrame = requestAnimationFrame(step);
    };
    this.walkFrame = requestAnimationFrame(step);
  }

  private look(look: Look): void {
    cancelAnimationFrame(this.cameraAnim);
    this.setView(walkView(this.camera.position.toArray(), look));
  }

  /** 直接設定鏡頭(控制器的 change 事件會要求重畫) */
  private setView(v: CameraView): void {
    this.camera.position.set(...v.position);
    this.controls.target.set(...v.target);
    this.controls.update();
  }

  /** 鏡頭聚焦到點到的家具(保持觀看方向,拉近到放得下整件) */
  focus(hit: PickHit): void {
    const to = focusView(this.view(), hit.center, hit.radius, this.camera.fov, this.camera.aspect);
    this.moveCamera(to, !this.reducedMotion);
  }

  /** 回到看整層的視角(第一次載入時的方向與距離,高度是目前樓層) */
  overview(): void {
    if (!this.home) return;
    const dy = levelY(this.level) - this.home.target[1];
    const shift = (v: Vec3): Vec3 => [v[0], v[1] + dy, v[2]];
    this.moveCamera(
      { position: shift(this.home.position), target: shift(this.home.target) },
      !this.reducedMotion,
    );
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.cameraAnim);
    cancelAnimationFrame(this.walkFrame);
    if (this.pointerLocked) document.exitPointerLock();
    this.listeners.abort();
    for (const r of this.afterDraw.splice(0)) r();
    this.resizeObserver?.disconnect();
    this.controls.dispose();
    this.clear();
    this.pipeline?.dispose();
    for (const p of this.pipelineParts.splice(0)) p.dispose();
    this.sun.shadow.dispose();
    for (const p of this.placeholderParts ?? []) p.dispose();
    this.ktx2.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private clear(): void {
    this.generation++;
    // 舊一輪還在排隊編譯的,直接放行(它們的 build 已經過期)
    for (const b of this.toCompile.splice(0)) b.done();
    this.loading = false;
    this.root.clear();
    for (const m of this.dyedCache.values()) m.dispose();
    this.dyedCache.clear();
    for (const o of this.owned.splice(0)) o.dispose();
  }

  private async load(path: string): Promise<GLTF | null> {
    let p = this.cache.get(path);
    if (!p) {
      p = this.gltf.loadAsync(this.modelBase + path).then((g) => {
        prepareMaterials(g.scene);
        return g;
      });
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

  /** 隔離牆換貼的牆紙:換掉名稱是 WALLPAPER_SLOT 的材質(未裝修的牆面) */
  private async swapWallpaper(obj: Object3D, path: string): Promise<void> {
    const next = await this.material(path);
    if (!next) return;
    obj.traverse((o) => {
      if (o instanceof Mesh && !Array.isArray(o.material) && o.material.name === WALLPAPER_SLOT)
        o.material = next;
    });
  }

  private readonly materialCache = new Map<string, Promise<Material | null>>();
  private material(path: string): Promise<Material | null> {
    let p = this.materialCache.get(path);
    if (!p) {
      p = this.load(path).then(async (g) => {
        if (!g) return null;
        const m = (await g.parser.getDependency('material', 0)) as Material;
        prepareMaterial(m);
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
      })
        // 材質取不出來時當成載入失敗,不讓整批家具的載入中斷
        .catch(() => null);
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
      const mode = dyeModeOf(m.userData['master'], m.userData['dye']);
      if (m.userData['alpha'] === 'glass') o.material = this.glass();
      else if (dye && mode) o.material = this.dyed(m, dye, mode);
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
   * 染色(research.md §6):`all` 整個材質乘上染色;`mask` 只染底色貼圖 alpha 高的部分(見 dyeModeOf)。
   * 同一個材質、同一個顏色共用一份;dyeOn 是所有染色材質共用的開關。
   */
  private dyed(m: MeshStandardMaterial, hex: string, mode: 'all' | 'mask'): Material {
    const key = `${m.uuid}|${hex}`;
    const hit = this.dyedCache.get(key);
    if (hit) return hit;
    const mask = mode === 'mask' ? m.map : null;
    if (mode === 'mask' && !mask) return m;
    const nm =
      'isMeshPhysicalMaterial' in m
        ? new MeshPhysicalNodeMaterial()
        : new MeshStandardNodeMaterial();
    // 和 three.js 內部把一般材質轉成節點材質的做法相同(NodeLibrary.fromMaterial)
    for (const k in m) {
      if (k === 'id' || k === 'uuid') continue;
      (nm as unknown as Record<string, unknown>)[k] = (m as unknown as Record<string, unknown>)[k];
    }
    // alpha 不受色彩空間影響,直接讀底色貼圖
    const k = mask ? texture(mask).a : float(1);
    // 顏色用 uniform:不同顏色共用同一份著色器(常數會寫進著色器,每種顏色各編一次)
    const tint = uniform(new Color(`#${hex}`));
    nm.userData = { ...m.userData, dyed: mode };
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
  private frame(): void {
    const box = new Box3().setFromObject(this.root);
    if (box.isEmpty()) box.set(new Vector3(-8, -1, -8), new Vector3(8, 4, 8));
    const center = box.getCenter(new Vector3());
    const size = box.getSize(new Vector3()).length();
    // 樓層在 build 開始時已設好;載入中使用者換過樓層就沿用他的選擇
    center.y = levelY(this.level);
    this.cameraLevel = this.level;
    this.controls.target.copy(center);
    // 直向畫面(手機)水平視角較窄,拉遠一點才放得下
    const fit = (size * 0.75) / Math.min(1, this.camera.aspect);
    this.camera.position.copy(center).add(new Vector3(-0.45, 0.75, 0.55).multiplyScalar(fit));
    this.controls.update();
    this.home = this.view();
  }

  /** 第一次載入時的視角(「看整層」回到這裡) */
  private home: CameraView | null = null;

  private view(): CameraView {
    return { position: this.camera.position.toArray(), target: this.controls.target.toArray() };
  }

  private sunFrom: [number, number, number] = [-0.4, 0.8, 0.4];

  /** 日光的陰影範圍框住整間房子(房屋本體載完後呼叫一次) */
  private fitSun(): void {
    const box = new Box3().setFromObject(this.root);
    if (box.isEmpty()) box.set(new Vector3(-8, -8, -8), new Vector3(8, 10, 8));
    const center = box.getCenter(new Vector3());
    const r = box.getSize(new Vector3()).length() / 2;
    this.sun.target.position.copy(center);
    this.sun.position.copy(center).addScaledVector(new Vector3(...this.sunFrom), r * 1.5);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -r;
    cam.right = cam.top = r;
    cam.near = 0.1;
    cam.far = r * 3;
    cam.updateProjectionMatrix();
  }

  /** 依樓層、天花板與畫質開關物件與燈光;animate 時鏡頭平滑移到該層,null 不動鏡頭 */
  private applyVisibility(animate: boolean | null, force = false): void {
    const before = this.lightKey();
    for (const o of this.root.children) if (o.userData['light']) o.visible = this.shown(o);
    // 開著的燈變了(換樓層、換畫質),著色器都要重編:看得到的物件先藏起來,分批編好再顯示
    const relit = force || this.lightKey() !== before;
    // 回到之前的燈光組合時 three 有快取,這裡保守當成全部要重編
    if (relit) {
      this.lightGen++;
      this.compiled.clear();
      this.builtMaterials = new WeakSet();
    }
    for (const o of this.root.children) {
      if (o.userData['light']) continue;
      const want = this.shown(o);
      if (want && (relit || !o.visible)) {
        o.visible = false;
        this.enqueue(o, () => {});
      } else if (!want) o.visible = false;
    }
    void this.compileQueued();
    if (animate !== null) this.moveToLevel(animate);
    this.requestRender();
  }

  /** 目前開著的燈(著色器的快取鍵包含這個) */
  private lightKey(): string {
    return this.root.children
      .filter((o) => o.userData['light'] && o.visible)
      .map((o) => o.id)
      .join(',');
  }

  /** 依樓層、天花板與畫質,這個物件或燈光該不該顯示 */
  private shown(o: Object3D): boolean {
    const pr = this.profile;
    const level = o.userData['level'] as string | undefined;
    const levels = o.userData['levels'] as string[] | undefined;
    const onLevel =
      !this.level || !level || level === this.level || !!levels?.includes(this.level);
    let on = onLevel && (this.showCeiling || !o.userData['ceiling']);
    const kind = o.userData['light'] as string | undefined;
    if (kind === 'point') {
      const keep = o.userData['keep'] as number[];
      on &&= pr.maxPointLights > 0 && keep.includes(pr.maxPointLights);
    } else if (kind === 'window') on &&= pr.windowLights;
    return on;
  }

  /** 等著顯示的物件(第一次顯示時,繪製會同步編譯它的著色器) */
  private readonly toCompile: { obj: Object3D; done: () => void }[] = [];
  private compiling = false;
  /**
   * 每格最多編幾種新著色器;依上一格的繪製時間調整。
   * 編譯成本看「沒見過的著色器」與「沒畫過的材質」數,不看件數:同一個模型的多件家具共用材質,
   * 設定相同的不同材質也共用著色器(three 依設定快取),只要各建一次節點(MAX_BATCH_MATERIALS)。
   */
  private budget = 2;
  /** 在目前的燈光下編過的著色器特徵(programKey)與材質;開著的燈變了就清空 */
  private compiled = new Set<string>();
  private builtMaterials = new WeakSet<Material>();
  /** 燈光組合換過幾次;繪製期間換了燈,這格編的就不算數 */
  private lightGen = 0;
  /** 畫完一格時通知 */
  private readonly afterDraw: (() => void)[] = [];
  private lastDrawMs = 0;

  /**
   * 載入的物件加進場景。不一次全部顯示:新材質第一次繪製時才同步編譯著色器,
   * 一格裡編幾百個會整頁凍結(大型屋實測約 1 分鐘),所以每格只多顯示一小批。
   * 看不到的(其他樓層)切過去時才顯示、才編。
   */
  private reveal(obj: Object3D): Promise<void> {
    const show = this.shown(obj);
    obj.visible = false;
    this.root.add(obj);
    if (!show) return Promise.resolve();
    return new Promise((done) => {
      this.enqueue(obj, done);
      void this.compileQueued();
    });
  }

  /** 排隊等編譯;已在隊伍裡的物件不重複排,只把 done 接上去 */
  private enqueue(obj: Object3D, done: () => void): void {
    const queued = this.toCompile.find((b) => b.obj === obj);
    if (!queued) {
      this.toCompile.push({ obj, done });
      return;
    }
    const prev = queued.done;
    queued.done = () => {
      prev();
      done();
    };
  }

  private async compileQueued(): Promise<void> {
    if (this.compiling) return;
    this.compiling = true;
    // 每一輪從小批開始:上一輪結束時可能已經放大,換畫質後材質都要重編,一次太多又會卡住
    this.budget = 2;
    let batch: { obj: Object3D; done: () => void }[] = [];
    try {
      while (this.toCompile.length && !this.disposed) {
        // 取到新著色器或新材質用完預算為止;第一件一定取,單件很重時也只卡這一格
        const fresh = new Set<string>();
        const freshMats = new Set<Material>();
        while (this.toCompile.length && batch.length < MAX_BATCH_OBJECTS) {
          const next = this.toCompile[0];
          const live = next.obj.parent === this.root && this.shown(next.obj);
          const [keys, mats] = live ? this.newWork(next.obj, fresh, freshMats) : [[], []];
          if (
            batch.length &&
            (fresh.size + keys.length > this.budget ||
              freshMats.size + mats.length > MAX_BATCH_MATERIALS)
          )
            break;
          this.toCompile.shift();
          batch.push(next);
          for (const k of keys) fresh.add(k);
          for (const m of mats) freshMats.add(m);
        }
        // 排隊後又被藏起來(換樓層)的不必編,這格只顯示仍要顯示的
        let showing = 0;
        for (const b of batch)
          if (b.obj.parent === this.root && this.shown(b.obj)) {
            b.obj.visible = true;
            showing++;
          }
        if (showing) {
          const gen = this.lightGen;
          await new Promise<void>((r) => {
            this.afterDraw.push(r);
            this.requestRender();
          });
          if (gen === this.lightGen) {
            for (const k of fresh) this.compiled.add(k);
            for (const m of freshMats) this.builtMaterials.add(m);
          }
          // 一格目標約 COMPILE_FRAME_MS:太慢就減半;編了新著色器又很快才加一(只有舊的格不代表能多編)
          if (this.lastDrawMs > COMPILE_FRAME_MS * 1.5) this.budget = Math.max(1, this.budget / 2);
          else if (fresh.size && this.lastDrawMs < COMPILE_FRAME_MS / 2)
            this.budget = Math.min(MAX_BATCH_PROGRAMS, this.budget + 1);
        }
        for (const b of batch.splice(0)) b.done();
      }
    } finally {
      // 出錯或中途結束時也放行,不讓 build 永遠等下去
      for (const b of batch) b.done();
      this.compiling = false;
    }
  }

  /** obj 用到、在目前燈光下還沒編過的著色器特徵與材質(不含這一批已經算進去的) */
  private newWork(
    obj: Object3D,
    seenKeys: Set<string>,
    seenMats: Set<Material>,
  ): [string[], Material[]] {
    const keys = new Set<string>();
    const mats = new Set<Material>();
    obj.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      for (const m of (Array.isArray(o.material) ? o.material : [o.material]) as Material[]) {
        const k = programKey(o, m);
        if (!this.compiled.has(k) && !seenKeys.has(k)) keys.add(k);
        if (!this.builtMaterials.has(m) && !seenMats.has(m)) mats.add(m);
      }
    });
    return [[...keys], [...mats]];
  }

  /** 鏡頭與目標一起上下移到目前樓層的高度 */
  private moveToLevel(animate: boolean): void {
    const from = this.view();
    // 環繞:環繞中心對齊樓層地板。漫遊:只加上兩層地板的高度差,眼睛高度不變;
    // 開關天花板等不換樓層的呼叫不移動
    const dy =
      this.mode === 'walk'
        ? levelY(this.level) - levelY(this.cameraLevel)
        : levelY(this.level) - from.target[1];
    this.cameraLevel = this.level;
    if (Math.abs(dy) < 1e-3) {
      cancelAnimationFrame(this.cameraAnim);
      return;
    }
    const up = (v: Vec3): Vec3 => [v[0], v[1] + dy, v[2]];
    this.moveCamera({ position: up(from.position), target: up(from.target) }, animate);
  }

  /** 鏡頭移到指定視角;animate 時 450 ms 緩動,否則直接跳過去 */
  private moveCamera(to: CameraView, animate: boolean): void {
    cancelAnimationFrame(this.cameraAnim);
    const set = (v: CameraView) => this.setView(v);
    if (!animate) {
      set(to);
      return;
    }
    const from = this.view();
    const start = performance.now();
    const ms = 450;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      set(lerpView(from, to, ease(t)));
      if (t < 1 && !this.disposed) this.cameraAnim = requestAnimationFrame(step);
    };
    this.cameraAnim = requestAnimationFrame(step);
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

  /**
   * 只在畫面有變化時繪製,不常駐動畫(D-0007)。
   * TRAA 要累積好幾格才平滑,所以變化後多畫 SETTLE_FRAMES 格就停。
   */
  requestRender(): void {
    if (this.disposed) return;
    this.framesLeft = Math.max(this.framesLeft, this.profile.antialias === 'traa' ? SETTLE_FRAMES : 1);
    if (this.pending) return;
    this.pending = true;
    requestAnimationFrame((now) => this.draw(now));
  }

  private draw(now: number): void {
    this.pending = false;
    if (this.disposed || this.framesLeft <= 0) return;
    this.framesLeft--;
    const t0 = performance.now();
    try {
      if (this.pipeline) this.pipeline.render();
      else this.renderer.render(this.scene, this.camera);
    } finally {
      // 繪製出錯也要放行排隊,否則 compileQueued 永遠停在等這一格
      this.lastDrawMs = performance.now() - t0;
      for (const r of this.afterDraw.splice(0)) r();
    }
    // 載入中、逐批顯示新物件(上傳貼圖、編譯著色器)的卡頓不算
    if (!this.loading && !this.compiling && this.monitor.frame(now)) this.onSlow?.();
    if (this.framesLeft > 0) {
      this.pending = true;
      requestAnimationFrame((t) => this.draw(t));
    }
  }
}

/**
 * 近似 three 的著色器快取鍵:材質類型、用到哪些貼圖、混合方式、染色、幾何有哪些屬性。
 * 只拿來估計一格要編幾種著色器,估錯只影響逐批顯示的快慢。
 */
function programKey(mesh: Mesh, m: Material): string {
  const r = m as unknown as Record<string, unknown>;
  const maps = Object.keys(r)
    .filter((k) => /Map$/.test(k) && r[k])
    .sort()
    .join(',');
  const attrs = Object.keys(mesh.geometry.attributes).sort().join(',');
  return [
    m.type,
    maps,
    m.transparent,
    m.side,
    m.alphaTest > 0,
    m.userData['dyed'] ?? '',
    attrs,
    mesh.castShadow,
    mesh.receiveShadow,
  ].join('|');
}

/**
 * 在材質第一次編譯前修正,同一份 GLB 只做一次:
 * - `M_bgColorChange` 不照貼圖 alpha 裁切(alpha 是染色遮罩;見 usesAlphaCutout)
 * - 拿掉 `_s`:轉檔放在 specularColorMap,但它不是高光顏色(紅色通道高、綠藍低),
 *   留著會讓高光偏紅,深色染色看起來像酒紅色
 * - UE 特殊的水材質換成另外的畫法(waterMaterial)
 */
function prepareMaterials(root: Object3D | undefined): void {
  // 只有材質的 GLB(地板、牆紙)沒有場景,材質在 material() 取出時另外處理
  const water = new Map<Material, Material>();
  root?.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    if (Array.isArray(o.material)) {
      for (const m of o.material) prepareMaterial(m);
      return;
    }
    const m = o.material as Material;
    prepareMaterial(m);
    if (!waterLookOf(m.userData['master'])) return;
    // 同一份 GLB 裡同一個材質共用一份
    let w = water.get(m);
    if (!w) water.set(m, (w = waterMaterial(m)));
    o.material = w;
  });
}

/**
 * 水幕(`M_Rain`):深藍半透明,底色貼圖 `watr117ay1`(水花雜紋)直向拉長成碎亮點,
 * 用直向拉長的雜訊分成一束束;底部是往上竄的青色水花。UE 裡會往下捲動,這裡靜止(D-0008 實作補充 2026-12-10)。
 * 不受光照影響,和 UE 的發光材質一樣自己發亮。
 * 水池(`M_BrightWater`):帶光澤的半透明深青藍水面。顏色見 scene-plan.ts 的 RAIN_LOOK、POOL_LOOK。
 */
function waterMaterial(m: Material): Material {
  if (waterLookOf(m.userData['master']) === 'pool') {
    const pool = new MeshStandardNodeMaterial({
      color: POOL_LOOK.color,
      roughness: POOL_LOOK.roughness,
      metalness: 0,
      transparent: true,
      opacity: POOL_LOOK.opacity,
    });
    pool.name = m.name;
    pool.userData = { ...m.userData };
    return pool;
  }
  const map = (m as MeshStandardMaterial).map;
  const v = uv();
  // 碎亮點:雜紋只留最亮的部分
  const grain = map ? texture(map, v.mul(vec2(...RAIN_LOOK.tile))).r : float(0);
  const sparkle = grain.pow(4);
  // 一束束的水痕:直向拉長的雜訊(0~1)
  const bands = mx_fractal_noise_float(vec3(v.x.mul(9), v.y.mul(0.8), 0)).mul(0.5).add(0.5);
  // 底部水花:火焰狀往上竄,邊緣用另一組雜訊打散
  const flame = mx_fractal_noise_float(vec3(v.x.mul(16), v.y.mul(2), 3)).mul(0.5).add(0.5);
  const foam = smoothstep(RAIN_LOOK.foamFrom, 1, v.y.add(flame.sub(0.5).mul(0.3)));
  const base = mix(color(RAIN_LOOK.deep), color(RAIN_LOOK.foam), foam).add(
    color(RAIN_LOOK.glow).mul(smoothstep(0.9, 1, v.y).mul(0.35)),
  );
  const lit = sparkle.mul(smoothstep(0.35, 0.7, bands).add(foam)).mul(1.5).min(1);
  const tint = mix(color(RAIN_LOOK.sparkle), color(RAIN_LOOK.glow), foam);
  const rain = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  rain.colorNode = base.add(tint.mul(lit));
  rain.opacity = RAIN_LOOK.opacity;
  rain.name = m.name;
  rain.userData = { ...m.userData };
  return rain;
}

function prepareMaterial(m: Material): void {
  if (m.alphaTest > 0 && !usesAlphaCutout(m.userData['master'])) m.alphaTest = 0;
  if ('specularColorMap' in m) m.specularColorMap = null;
}

/** 投射與接收日光陰影;玻璃不擋光 */
function shadows(obj: Object3D): void {
  obj.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const m = o.material as Material;
    o.castShadow = !m.transparent;
    o.receiveShadow = true;
  });
}

/** 一開始顯示的樓層:有一樓就是一樓,否則第一個 */
function firstLevel(plan: ScenePlan): string {
  return plan.levels.includes('Ground Floor') ? 'Ground Floor' : (plan.levels[0] ?? '');
}

function place(obj: Object3D, p: Placement): void {
  obj.position.set(...p.position);
  obj.quaternion.set(...p.quaternion);
  obj.scale.set(...p.scale);
}
