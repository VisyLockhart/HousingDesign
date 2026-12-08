import { isDevMode } from '@angular/core';

/**
 * 模型根目錄(底下有 m/、mat/、t/,見 docs/SCHEMA.md §2b)。結尾要有斜線。
 * - 正式站:Cloudflare R2 綁定的自有網域子網域(D-0008 第 6 節)。網址只放在這裡,不寫進文件。
 *   改這裡時,ngsw-config.json 的 `models` dataGroup 也要一起改。
 * - 開發(npm start):`npm run models:serve` 在本機提供 tools/.cache/models/dist/。
 */
export const MODEL_HOST_PROD = 'https://housingdesign-models.aequoreranos.com/';
export const MODEL_HOST_DEV = 'http://127.0.0.1:4300/';

export function modelHost(): string {
  return isDevMode() ? MODEL_HOST_DEV : MODEL_HOST_PROD;
}
