import { ChangeDetectionStrategy, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { ListStore } from '../core/list-store';

/** 選擇或拖曳佈局檔 */
@Component({
  selector: 'app-drop-zone',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="drop"
      [class.over]="over()"
      tabindex="0"
      role="button"
      aria-label="選擇 MakePlace 佈局檔"
      (click)="input().nativeElement.click()"
      (keydown.enter)="input().nativeElement.click()"
      (keydown.space)="$event.preventDefault(); input().nativeElement.click()"
      (dragenter)="onDrag($event, true)"
      (dragover)="onDrag($event, true)"
      (dragleave)="onDrag($event, false)"
      (drop)="onDrop($event)"
    >
      <div>
        <div class="gem"></div>
        <h2>把 MakePlace 佈局檔拖到這裡</h2>
        <p>或點一下選擇 .json 檔案</p>
        <p class="hint">支援 MakePlace、ReMakePlace 與遊戲內插件存出的佈局檔。檔案只在這台裝置上讀取，不會上傳。</p>
      </div>
    </div>
    <input #file type="file" accept=".json,application/json" class="sr-only" tabindex="-1" (change)="onPick($event)" />
    @if (store.error()) {
      <div class="error" role="alert">{{ store.error() }}</div>
    }
  `,
})
export class DropZone {
  protected readonly store = inject(ListStore);
  protected readonly over = signal(false);
  protected readonly input = viewChild.required<ElementRef<HTMLInputElement>>('file');

  protected onDrag(e: DragEvent, on: boolean): void {
    e.preventDefault();
    this.over.set(on);
  }

  protected onDrop(e: DragEvent): void {
    e.preventDefault();
    this.over.set(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) void this.store.openFile(file);
  }

  protected onPick(e: Event): void {
    const el = e.target as HTMLInputElement;
    const file = el.files?.[0];
    if (file) void this.store.openFile(file);
    el.value = '';
  }
}
