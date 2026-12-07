import { Injectable, signal } from '@angular/core';

export interface ToastMessage {
  text: string;
  tone: 'info' | 'warn';
  id: number;
}

/** 畫面下方的短暫提示 */
@Injectable({ providedIn: 'root' })
export class Toast {
  readonly current = signal<ToastMessage | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private seq = 0;

  show(text: string, opts: { tone?: 'info' | 'warn' } = {}): void {
    clearTimeout(this.timer);
    this.current.set({ text, tone: opts.tone ?? 'info', id: ++this.seq });
    this.timer = setTimeout(() => this.current.set(null), 2600);
  }
}
