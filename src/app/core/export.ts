import { isUnreleased, patchLabel } from './patch';
import { PricedRow } from './pricing';
import { SECTION_LABEL } from './shopping-list';

const SOURCE_TEXT: Record<string, string> = {
  median: '7 日成交中位數',
  ask: '最低掛單',
  'ask-fallback': '最低掛單(近 7 日無成交)',
  'median-fallback': '7 日中位數(目前無掛單)',
  npc: 'NPC 商店',
  loading: '查詢中',
  untradable: '無法交易',
  none: '查無價格',
};

function dyeText(r: PricedRow): string {
  if (r.section === 'dyes') return '';
  if (!r.dyes.length) return r.note;
  return r.dyes.map((d) => `${d.hex ? (d.dye?.name ?? `#${d.hex}`) + (d.approximate ? '(近似)' : '') : '不染色'}×${d.qty}`).join('、');
}

/** 匯出成 CSV(UTF-8 加 BOM,Excel 直接開不會亂碼) */
export function toCsv(rows: readonly PricedRow[], bought: ReadonlySet<string>, server: number): string {
  const head = ['分類', '物品 ID', '名稱', '數量', '染色或位置', '單價', '價格來源', '小計', '狀態', '版本', '開放'];
  const body = rows.map((r) => [
    SECTION_LABEL[r.section],
    r.itemId,
    r.name,
    r.qty,
    dyeText(r),
    r.price.value ?? '',
    SOURCE_TEXT[r.price.source] + (r.price.world ? `/${r.price.world}` : ''),
    r.total ?? '',
    bought.has(r.key) ? '已購買' : '',
    r.patch === null ? '' : patchLabel(r.patch),
    isUnreleased(r.patch, server) ? '尚未開放' : '',
  ]);
  return '﻿' + [head, ...body].map((line) => line.map(csvCell).join(',')).join('\r\n');
}

function csvCell(v: unknown): string {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 純文字清單(貼到 Discord 或備忘錄用) */
export function toText(rows: readonly PricedRow[], server: number): string {
  const lines: string[] = [];
  let section = '';
  for (const r of rows) {
    if (r.section !== section) {
      section = r.section;
      if (lines.length) lines.push('');
      lines.push(`【${SECTION_LABEL[r.section]}】`);
    }
    const extra = r.section === 'interior' || r.section === 'exterior' ? dyeText(r) : '';
    lines.push(`${r.name} ×${r.qty}${extra ? `(${extra})` : ''}${isUnreleased(r.patch, server) ? `[${patchLabel(r.patch!)} 尚未開放]` : ''}`);
  }
  return lines.join('\n');
}
