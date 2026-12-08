import { Injectable, signal } from '@angular/core';

export type View = 'list' | '3d';

/**
 * 採購清單與 3D 檢視之間的切換。
 * 3D 檢視點家具「在清單中查看」時,切回清單並指定要捲到哪一列(清單建立後取走)。
 */
@Injectable({ providedIn: 'root' })
export class ViewNav {
  /** 不記住,每次開啟從清單開始 */
  readonly view = signal<View>('list');
  private pendingRow: string | null = null;

  /** 切到採購清單,並捲到 key 那一列 */
  showRow(key: string): void {
    this.pendingRow = key;
    this.view.set('list');
  }

  /** 取走待捲動的列(只取一次) */
  takeRow(): string | null {
    const key = this.pendingRow;
    this.pendingRow = null;
    return key;
  }
}
