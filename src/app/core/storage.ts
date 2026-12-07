/** localStorage 讀寫;無痕模式或空間滿時不丟錯 */
export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 存不了就算了 */
  }
}

export const KEY_SETTINGS = 'fl:settings';
export const KEY_LAST_FILE = 'fl:last-file';
/** 已購買勾選,依檔案內容分開記:fl:bought:<指紋> */
export const boughtKey = (fingerprint: string) => `fl:bought:${fingerprint}`;

/** 檔案內容的短指紋(FNV-1a),用來分辨不同的佈局檔 */
export function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36) + text.length.toString(36);
}
