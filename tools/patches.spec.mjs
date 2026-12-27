import { describe, expect, it } from 'vitest';
import { patchFixes, tcPatches, teamcraftPatches, unnamedRanges } from './patches.mjs';

const names = { 82: { version: '6.15' }, 85: { version: '6.28' }, 98: { version: '7.1' }, 100: { version: '7.15' }, 103: { version: '7.3' }, 104: { version: '7.31' } };
const row = (patch) => ({ Properties: patch ? [{ Key: 'Dye', Value: 'X' }, { Key: 'Patch', Value: patch }] : [] });

describe('teamcraftPatches', () => {
  it('把版本編號換成版本;查不到的編號略過', () => {
    expect([...teamcraftPatches({ 1: 98, 2: 999 }, names)]).toEqual([[1, 7.1]]);
  });
});

describe('patchFixes', () => {
  it.each([
    ['Teamcraft 併進 6.28 的', 6.28, '6.15', { 1: 6.15 }],
    ['Teamcraft 沒有的小版本', 7.3, '7.25', { 1: 7.25 }],
    ['兩邊都有的版本不一致時以 Teamcraft 為準', 7.15, '7.1', {}],
    ['一致的不列', 7.1, '7.1', {}],
    ['Re:MakePlace 沒寫版本', 6.28, '', {}],
    ['Teamcraft 沒有這個物品', undefined, '7.1', { 1: 7.1 }],
  ])('%s', (_, tc, rp, expected) => {
    expect(patchFixes(new Map(tc ? [[1, tc]] : []), names, { 1: row(rp) })).toEqual(expected);
  });
});

describe('tcPatches', () => {
  it('套用修正,並把 7.31 換成繁中服開放的 7.3', () => {
    expect([...tcPatches(new Map([[1, 6.28], [2, 7.31], [3, 7.1]]), { 1: 6.2 })]).toEqual([[1, 6.2], [2, 7.3], [3, 7.1]]);
  });
});

describe('unnamedRanges', () => {
  it('連號而且同版本的合併,跳過已有名稱的', () => {
    const p = new Map([[10, 7.4], [12, 7.4], [11, 7.4], [13, 7.5], [15, 7.5], [16, 7.5]]);
    expect(unnamedRanges(p, new Set([16]))).toEqual([[10, 12, 7.4], [13, 13, 7.5], [15, 15, 7.5]]);
  });
});
