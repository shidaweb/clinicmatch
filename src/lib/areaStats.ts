/**
 * エリア相場（/admin/clinics/areas）の共通処理。
 * 代表メニューの一覧は src/data/std-items.json（タグ付けスクリプトと共有）。
 */
import STD_ITEMS_JSON from '~/data/std-items.json';

export type StdItem = { code: string; label: string; short: string; category: string | null };
export const STD_ITEMS = STD_ITEMS_JSON as StdItem[];
export const stdItem = (code: string) => STD_ITEMS.find((i) => i.code === code);

/** menu_area_stats() の1行 */
export type AreaRow = {
  area: string;
  clinics: number;
  n: number;
  median: number | null;
  p25: number | null;
  p75: number | null;
  national_n: number;
  national_median: number | null;
  national_p25: number | null;
  national_p75: number | null;
};

/** これより少ない件数の中央値は参考値として扱う */
export const MIN_N = 5;

export const PREFECTURES =
  '北海道,青森県,岩手県,宮城県,秋田県,山形県,福島県,茨城県,栃木県,群馬県,埼玉県,千葉県,東京都,神奈川県,新潟県,富山県,石川県,福井県,山梨県,長野県,岐阜県,静岡県,愛知県,三重県,滋賀県,京都府,大阪府,兵庫県,奈良県,和歌山県,鳥取県,島根県,岡山県,広島県,山口県,徳島県,香川県,愛媛県,高知県,福岡県,佐賀県,長崎県,熊本県,大分県,宮崎県,鹿児島県,沖縄県'.split(
    ','
  );

/** タイル地図の位置（行, 列。0始まり、13列） */
export const TILE_POS: Record<string, [number, number]> = {
  北海道: [0, 12],
  青森県: [2, 12],
  岩手県: [3, 12],
  宮城県: [4, 12],
  秋田県: [3, 11],
  山形県: [4, 11],
  福島県: [5, 11],
  茨城県: [7, 12],
  栃木県: [6, 12],
  群馬県: [6, 11],
  埼玉県: [7, 11],
  千葉県: [8, 12],
  東京都: [8, 11],
  神奈川県: [9, 11],
  新潟県: [5, 10],
  富山県: [5, 9],
  石川県: [5, 8],
  福井県: [6, 8],
  山梨県: [7, 10],
  長野県: [6, 10],
  岐阜県: [6, 9],
  静岡県: [8, 10],
  愛知県: [8, 9],
  三重県: [8, 8],
  滋賀県: [7, 8],
  京都府: [7, 7],
  大阪府: [8, 6],
  兵庫県: [7, 6],
  奈良県: [8, 7],
  和歌山県: [9, 7],
  鳥取県: [7, 5],
  島根県: [7, 4],
  岡山県: [8, 5],
  広島県: [8, 4],
  山口県: [8, 3],
  徳島県: [9, 6],
  香川県: [9, 5],
  愛媛県: [9, 4],
  高知県: [10, 5],
  福岡県: [8, 2],
  佐賀県: [9, 1],
  長崎県: [9, 0],
  熊本県: [10, 1],
  大分県: [9, 2],
  宮崎県: [10, 2],
  鹿児島県: [11, 1],
  沖縄県: [12, 0],
};

/** タイルに出す2文字の略称 */
export const tileLabel = (pref: string) => (pref === '北海道' ? '北海道' : pref.replace(/[都府県]$/, '').slice(0, 2));

/** 全国の中央値との比で色を決める（文字色も返す） */
export const SCALE = [
  { max: 0.8, bg: '#2B6CA3', fg: '#fff', label: '20%以上安い' },
  { max: 0.95, bg: '#9DC0DF', fg: '#0F2A30', label: '5〜20%安い' },
  { max: 1.05, bg: '#E3E8E6', fg: '#0F2A30', label: '全国並み（±5%）' },
  { max: 1.2, bg: '#F2BE92', fg: '#0F2A30', label: '5〜20%高い' },
  { max: Infinity, bg: '#A94F17', fg: '#fff', label: '20%以上高い' },
] as const;
export const NO_DATA = { bg: '#EEF1F0', fg: '#687C82' };

export function tileColor(median: number | null, national: number | null) {
  if (!median || !national) return NO_DATA;
  const r = median / national;
  return SCALE.find((s) => r < s.max) ?? SCALE[SCALE.length - 1];
}

export const yen = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v).toLocaleString('ja-JP')}円`);

/** 「全国より12%高い」 */
export function diffText(median: number | null, national: number | null) {
  if (!median || !national) return '';
  const pct = Math.round((median / national - 1) * 100);
  if (pct === 0) return '全国とほぼ同じ';
  return `全国より${Math.abs(pct)}%${pct > 0 ? '高い' : '安い'}`;
}
