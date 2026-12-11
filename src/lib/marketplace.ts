/** Anonymous display helpers — never expose org name or contact info on public pages */

export function anonymousOrgLabel(city: string): string {
  return `${city}の医療機関`;
}

export function formatPriceYen(amount: number | null | undefined): string {
  if (amount == null) return '応相談';
  return `${amount.toLocaleString('ja-JP')}円`;
}

/** Returns an error message when the price range is invalid, otherwise null. */
export function priceRangeError(min: unknown, max: unknown): string | null {
  if (max == null || max === '') return null;
  if (min == null || min === '') return '価格の上限を入れる場合は下限も入力してください';
  return Number(max) < Number(min) ? '価格の上限は下限以上にしてください' : null;
}

/** Listing price, shown as a range when an upper bound is set (e.g. 800,000円〜1,000,000円). */
export function formatPriceRangeYen(min: number | null | undefined, max?: number | null): string {
  if (min == null) return '応相談';
  if (max == null || max === min) return formatPriceYen(min);
  return `${min.toLocaleString('ja-JP')}円〜${max.toLocaleString('ja-JP')}円`;
}

export function formatLocation(prefecture: string, city: string): string {
  return `${prefecture}${city}`;
}

export const MAINTENANCE_LABELS: Record<string, string> = {
  yes: 'メーカー保守あり',
  no: 'メーカー保守なし',
  unknown: 'メーカー保守：不明',
};

export const TRANSFER_LABELS: Record<string, string> = {
  yes: '保守引継ぎ可',
  no: '保守引継ぎ不可',
  unknown: '保守引継ぎ：不明',
};

export const POST_STATUS_LABELS: Record<string, string> = {
  draft: '下書き',
  pending_review: '審査中',
  published: '公開中',
  reserved: '保留',
  closed: '終了',
  rejected: '差し戻し',
};

export const LISTING_KIND_LABELS: Record<string, string> = {
  device: '機器本体',
  consumable_valid: '消耗品（期限内）',
  consumable_expired: '消耗品（期限切れ・研修用）',
};

export const CLINICAL_USE_LABELS: Record<string, string> = {
  patient_ok: '患者施術可',
  training_only: '患者施術不可',
};

export const PREFECTURES = [
  '北海道',
  '青森県',
  '岩手県',
  '宮城県',
  '秋田県',
  '山形県',
  '福島県',
  '茨城県',
  '栃木県',
  '群馬県',
  '埼玉県',
  '千葉県',
  '東京都',
  '神奈川県',
  '新潟県',
  '富山県',
  '石川県',
  '福井県',
  '山梨県',
  '長野県',
  '岐阜県',
  '静岡県',
  '愛知県',
  '三重県',
  '滋賀県',
  '京都府',
  '大阪府',
  '兵庫県',
  '奈良県',
  '和歌山県',
  '鳥取県',
  '島根県',
  '岡山県',
  '広島県',
  '山口県',
  '徳島県',
  '香川県',
  '愛媛県',
  '高知県',
  '福岡県',
  '佐賀県',
  '長崎県',
  '熊本県',
  '大分県',
  '宮崎県',
  '鹿児島県',
  '沖縄県',
] as const;

export type PublicListing = {
  id: string;
  category_slug: string;
  maker: string;
  model: string;
  manufacture_year: number | null;
  shot_count?: number | null;
  condition: string | null;
  asking_price: number | null;
  asking_price_max?: number | null;
  location_prefecture: string;
  location_city: string;
  has_accessories: boolean | null;
  accessories_detail: string | null;
  maker_maintenance: string | null;
  maintenance_transferable: string | null;
  maintenance_notes: string | null;
  description: string | null;
  listing_kind: 'device' | 'consumable_valid' | 'consumable_expired';
  consumable_master_id: string | null;
  quantity: number;
  open_state: 'sealed' | 'opened' | 'used' | null;
  expiry_date: string | null;
  remaining_shots: number | null;
  remaining_life: string | null;
  lot_number: string | null;
  clinical_use: 'patient_ok' | 'training_only';
  condition_note: string | null;
  negotiable: boolean;
  reuse_attestation: boolean | null;
  shipping_flags: string[] | null;
  compliance_note: string | null;
  comment_count: number;
  published_at: string | null;
  created_at: string;
  categories?: { name: string } | null;
  listing_images?: Array<{ storage_path: string; is_cover: boolean }>;
};

export type PublicWanted = {
  id: string;
  category_slug: string;
  maker: string | null;
  model: string | null;
  condition_pref: string | null;
  budget: number | null;
  desired_timing: string | null;
  area_prefecture: string | null;
  area_city: string | null;
  requirements: string | null;
  listing_kind_pref: 'device' | 'consumable_valid' | 'consumable_expired';
  consumable_master_id: string | null;
  only_unexpired: boolean;
  min_remaining_shots: number | null;
  open_state_pref: 'sealed_only' | 'opened_allowed' | 'used_allowed' | null;
  reference_image_path: string | null;
  comment_count: number;
  published_at: string | null;
  created_at: string;
  categories?: { name: string } | null;
};

/** Safe public select — excludes org private fields */
export const PUBLIC_LISTING_SELECT = `
  id, category_slug, maker, model, manufacture_year, condition, shot_count,
  asking_price, asking_price_max, location_prefecture, location_city,
  has_accessories, accessories_detail, maker_maintenance,
  maintenance_transferable, maintenance_notes, description,
  listing_kind, consumable_master_id, quantity, open_state,
  expiry_date, remaining_shots, remaining_life, lot_number,
  clinical_use, condition_note, negotiable, reuse_attestation,
  shipping_flags, compliance_note,
  comment_count,
  published_at, created_at,
  categories(name),
  listing_images(storage_path, is_cover, sort_order)
`;

export const PUBLIC_WANTED_SELECT = `
  id, category_slug, maker, model, condition_pref, budget,
  desired_timing, area_prefecture, area_city, requirements,
  listing_kind_pref, consumable_master_id, only_unexpired, min_remaining_shots, open_state_pref,
  reference_image_path,
  comment_count,
  published_at, created_at,
  categories(name)
`;
