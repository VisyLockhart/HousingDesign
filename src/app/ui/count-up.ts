import { Directive, ElementRef, effect, inject, input } from '@angular/core';

const fmt = new Intl.NumberFormat('zh-TW');

/**
 * 數字從目前顯示的值滾動到新值(約 0.9 秒,先快後慢)。
 * 特效關閉(html[data-motion=reduced])時直接顯示結果。
 */
@Directive({ selector: '[appCountUp]' })
export class CountUp {
  readonly appCountUp = input.required<number>();
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private shown = 0;
  private frame = 0;

  constructor() {
    effect(() => this.animateTo(this.appCountUp()));
  }

  private animateTo(to: number): void {
    cancelAnimationFrame(this.frame);
    const node = this.el.nativeElement;
    if (document.documentElement.dataset['motion'] === 'reduced' || this.shown === to) {
      this.shown = to;
      node.textContent = fmt.format(to);
      return;
    }
    const from = this.shown;
    const start = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / 900);
      const eased = 1 - (1 - k) ** 4;
      this.shown = Math.round(from + (to - from) * eased);
      node.textContent = fmt.format(this.shown);
      if (k < 1) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
}
