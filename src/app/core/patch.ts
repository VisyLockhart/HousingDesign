/**
 * 繁中服目前的版本。官方更新後改這裡並重跑 `npm run data`(D-0010)。
 * 7.3:2026-11-17 公開(https://www.ffxiv.com.tw/web/special/dawntrail/patch_7_3/)。
 */
export const CURRENT_PATCH = 7.3;

/** 7 → 「7.0」、7.15 → 「7.15」 */
export function patchLabel(patch: number): string {
  return Number.isInteger(patch) ? patch.toFixed(1) : String(patch);
}

/** 伺服器版本選單裡,目前版本之後的選項(由舊到新)。伺服器不會退版,所以不列更早的版本 */
export function laterPatches(patches: Iterable<number>): number[] {
  return [...new Set(patches)].filter((p) => p > CURRENT_PATCH).sort((a, b) => a - b);
}

/** 還原存下的選擇;App 的目前版本已經追上時回到「跟隨目前版本」(null) */
export function restorePatch(saved: unknown): number | null {
  return typeof saved === 'number' && saved > CURRENT_PATCH ? saved : null;
}

/** 這個物品在選擇的伺服器版本還沒開放;查不到版本時當作已開放 */
export function isUnreleased(patch: number | null, server: number): boolean {
  return patch !== null && patch > server;
}
