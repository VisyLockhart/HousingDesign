import { describe, expect, it } from 'vitest';
import { ViewNav } from './view-nav';

describe('ViewNav', () => {
  it('showRow 切回清單,待捲動的列只取一次', () => {
    const nav = new ViewNav();
    nav.view.set('3d');
    nav.showRow('interior:29682');
    expect(nav.view()).toBe('list');
    expect(nav.takeRow()).toBe('interior:29682');
    expect(nav.takeRow()).toBeNull();
  });
});
