import { Injectable, inject, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { filter, firstValueFrom } from 'rxjs';
import { Toast } from './toast';

/*
 * 新版本偵測與更新,沿用 eranaut 的 AppUpdate(core/app-update.ts),拿掉推播相關的部分:
 * - service worker 下載好新版 → 顯示橫幅,使用者按「立即更新」才啟用並重新載入,不會自動重載。
 * - 開著不關時每 30 分鐘、回到前景(距上次 5 分鐘以上)各檢查一次。
 * - 啟動 5 秒後另外直接向伺服器要 index.html 比對主程式檔名,service worker 卡住時也能發現新版。
 * - service worker 沒回應(逾時 8 秒)時顯示「更新機制異常 / 修復」,修復 = 解除註冊、清快取、略過 service worker 重載。
 */

export const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000;
export const UPDATE_CHECK_MIN_GAP_MS = 5 * 60 * 1000;
export const STARTUP_LIVE_CHECK_DELAY_MS = 5000;
export const SW_CALL_TIMEOUT_MS = 8000;
export const LIVE_FETCH_TIMEOUT_MS = 8000;

export const TIMED_OUT = Symbol('timed-out');
/** 等 promise 最多 ms 毫秒;逾時回傳 TIMED_OUT */
export async function within<T>(p: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<typeof TIMED_OUT>((resolve) => (timer = setTimeout(() => resolve(TIMED_OUT), ms)))]);
  } finally {
    clearTimeout(timer);
  }
}

const BYPASS_PARAM = 'ngsw-bypass';
const MAIN_SCRIPT = /\bmain-[\w-]+\.js\b/;

/** 從 index.html 內容(或 script 的 src)取出主程式檔名,例如 main-XG5FWGKL.js */
export function mainScriptOf(text: string): string | null {
  return MAIN_SCRIPT.exec(text)?.[0] ?? null;
}
function loadedMainScript(): string | null {
  const src = typeof document === 'undefined' ? null : document.querySelector('script[src*="main-"]')?.getAttribute('src');
  return src ? mainScriptOf(src) : null;
}

export type CheckResult = 'latest' | 'available' | 'failed';

@Injectable({ providedIn: 'root' })
export class AppUpdate {
  private readonly sw = inject(SwUpdate, { optional: true });
  private readonly toast = inject(Toast);
  protected loadedMain: string | null = loadedMainScript();

  readonly ready = signal(false);
  readonly applying = signal(false);
  readonly checking = signal(false);
  readonly broken = signal(false);
  readonly brokenDismissed = signal(false);
  private inflight: Promise<CheckResult> | null = null;
  private autoInflight = false;
  private swUnresponsive = false;
  private lastCheck = Date.now();

  get supported(): boolean {
    return this.sw?.isEnabled === true;
  }

  start(): void {
    try {
      const u = new URL(location.href);
      if (u.searchParams.has(BYPASS_PARAM)) {
        u.searchParams.delete(BYPASS_PARAM);
        history.replaceState(history.state, '', u.pathname + u.search + u.hash);
      }
    } catch {
      /* 拿不掉也無妨 */
    }
    if (!this.sw?.isEnabled) return;
    this.sw.versionUpdates.subscribe(() => {
      this.swUnresponsive = false;
      this.broken.set(false);
    });
    this.sw.versionUpdates.pipe(filter((e) => e.type === 'VERSION_READY')).subscribe(() => this.ready.set(true));
    this.sw.unrecoverable.subscribe(() => this.ready.set(true));
    setInterval(() => this.check(), UPDATE_CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.checkIfStale();
    });
    window.addEventListener('focus', () => this.checkIfStale());
    setTimeout(() => void this.checkLive(), STARTUP_LIVE_CHECK_DELAY_MS);
  }

  checkNow(): Promise<CheckResult> {
    this.brokenDismissed.set(false);
    this.inflight ??= this.runCheck().finally(() => {
      this.inflight = null;
      this.checking.set(false);
    });
    return this.inflight;
  }

  async checkAndNotify(): Promise<CheckResult> {
    const r = await this.checkNow();
    if (r === 'available') this.toast.show('有新版本，請按上方的「立即更新」');
    else if (r === 'latest') this.toast.show('已是最新版本');
    else this.toast.show('無法確認是否有新版本，請稍後再試', { tone: 'warn' });
    return r;
  }

  private async runCheck(): Promise<CheckResult> {
    this.checking.set(true);
    this.lastCheck = Date.now();
    if (this.ready()) return 'available';
    const [swFound, liveText] = await Promise.all([this.swCheck(), this.fetchLiveIndex()]);
    if (swFound || this.ready()) {
      this.ready.set(true);
      return 'available';
    }
    const live = mainScriptOf(liveText);
    if (!live) return 'failed';
    if (this.loadedMain && live !== this.loadedMain) {
      this.ready.set(true);
      return 'available';
    }
    return 'latest';
  }

  private async swCheck(): Promise<boolean> {
    if (!this.sw || this.swUnresponsive) return false;
    try {
      const r = await within(this.sw.checkForUpdate(), SW_CALL_TIMEOUT_MS);
      if (r === TIMED_OUT) {
        this.swUnresponsive = true;
        this.broken.set(true);
        return false;
      }
      return r === true;
    } catch {
      return false;
    }
  }

  /** 按「立即更新」:啟用已下載好的新版本,再重新載入 */
  async apply(): Promise<void> {
    if (this.applying()) return;
    this.applying.set(true);
    let activated = false;
    try {
      const r = await within(this.sw?.activateUpdate() ?? Promise.resolve(false), SW_CALL_TIMEOUT_MS);
      if (r === TIMED_OUT) this.swUnresponsive = true;
      activated = r === true;
    } catch {
      activated = false;
    }
    if (!activated && !this.swUnresponsive) activated = await this.downloadAndActivate();
    if (!activated) await this.resetServiceWorker();
    this.reloadPage(!activated);
  }

  protected async downloadAndActivate(): Promise<boolean> {
    if (!this.sw) return false;
    try {
      const ready = firstValueFrom(this.sw.versionUpdates.pipe(filter((e) => e.type === 'VERSION_READY'))).then(() => true);
      const found = await within(this.sw.checkForUpdate(), SW_CALL_TIMEOUT_MS);
      if (found !== true) return false;
      if ((await within(ready, SW_CALL_TIMEOUT_MS)) !== true) return false;
      return (await within(this.sw.activateUpdate(), SW_CALL_TIMEOUT_MS)) === true;
    } catch {
      return false;
    }
  }

  /** 「修復」:解除 service worker、清快取,再略過 service worker 重新載入 */
  async repair(): Promise<void> {
    if (this.applying()) return;
    this.applying.set(true);
    await this.resetServiceWorker();
    this.reloadPage(true);
  }

  dismissBroken(): void {
    this.brokenDismissed.set(true);
  }

  protected async resetServiceWorker(): Promise<void> {
    try {
      const regs = (await navigator.serviceWorker?.getRegistrations?.()) ?? [];
      await Promise.all(regs.map((r) => r.unregister()));
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('ngsw:')).map((k) => caches.delete(k)));
    } catch {
      /* 失敗就照樣重載 */
    }
  }

  protected reloadPage(bypassServiceWorker = false): void {
    if (!bypassServiceWorker) {
      location.reload();
      return;
    }
    const u = new URL(location.href);
    u.searchParams.set(BYPASS_PARAM, '1');
    location.replace(u.href);
  }

  private checkIfStale(): void {
    if (Date.now() - this.lastCheck >= UPDATE_CHECK_MIN_GAP_MS) this.check();
  }

  private check(): void {
    if (this.autoInflight) return;
    this.autoInflight = true;
    this.lastCheck = Date.now();
    void Promise.all([this.swCheck(), this.checkLive()]).finally(() => (this.autoInflight = false));
  }

  protected async checkLive(): Promise<void> {
    if (!this.loadedMain || this.ready()) return;
    const live = mainScriptOf(await this.fetchLiveIndex());
    if (live && live !== this.loadedMain) this.ready.set(true);
  }

  protected async fetchLiveIndex(): Promise<string> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), LIVE_FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(new URL(`index.html?ngsw-bypass=1&t=${Date.now()}`, document.baseURI), { cache: 'no-store', signal: ctrl.signal });
      return res.ok ? await res.text() : '';
    } catch {
      return '';
    } finally {
      clearTimeout(timer);
    }
  }
}
