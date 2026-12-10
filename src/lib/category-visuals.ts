/**
 * カテゴリごとの「エネルギー」の見せ方（波長スペクトラム・画像なし時の代替パネルで共用）。
 * 波長は代表的な機種の発振波長。表示用の目安であり、個体のスペックではない。
 */

export type EnergyFamily = 'laser' | 'light' | 'ultrasound' | 'rf' | 'body' | 'care' | 'diagnostic' | 'other';

/** 代替パネルに描く機器シルエット */
export type DeviceGlyph = 'tower' | 'arm' | 'flash' | 'transducer' | 'probe' | 'body' | 'care' | 'scope' | 'box' | 'generic';

export type CategoryVisual = {
  slug: string;
  family: EnergyFamily;
  glyph: DeviceGlyph;
  /** 光系：代表波長（nm）。帯域は [min, max] */
  wavelengths?: number[];
  band?: [number, number];
  /** 光以外：エネルギーの呼び名 */
  energyLabel?: string;
  /** 代替パネル右上の読み（例：755 / 1064 nm） */
  readout: string;
};

export const CATEGORY_VISUALS: Record<string, CategoryVisual> = {
  'pico-laser': {
    slug: 'pico-laser',
    family: 'laser',
    glyph: 'arm',
    wavelengths: [532, 755, 785, 1064],
    readout: '532–1064 nm',
  },
  'hair-removal': {
    slug: 'hair-removal',
    family: 'laser',
    glyph: 'tower',
    wavelengths: [755, 810, 1064],
    readout: '755 / 810 / 1064 nm',
  },
  yag: {
    slug: 'yag',
    family: 'laser',
    glyph: 'arm',
    wavelengths: [532, 1064],
    readout: '532 / 1064 nm',
  },
  co2: {
    slug: 'co2',
    family: 'laser',
    glyph: 'arm',
    wavelengths: [10600],
    readout: '10,600 nm',
  },
  ipl: {
    slug: 'ipl',
    family: 'light',
    glyph: 'flash',
    band: [500, 1200],
    readout: '500–1200 nm',
  },
  hifu: {
    slug: 'hifu',
    family: 'ultrasound',
    glyph: 'transducer',
    energyLabel: '集束超音波',
    readout: '集束超音波',
  },
  rf: {
    slug: 'rf',
    family: 'rf',
    glyph: 'probe',
    energyLabel: '高周波',
    readout: '高周波',
  },
  body: {
    slug: 'body',
    family: 'body',
    glyph: 'body',
    energyLabel: '冷却・電磁場ほか',
    readout: 'ボディ',
  },
  'facial-care': {
    slug: 'facial-care',
    family: 'care',
    glyph: 'care',
    energyLabel: 'スキンケア機器',
    readout: 'フェイシャル',
  },
  diagnostics: {
    slug: 'diagnostics',
    family: 'diagnostic',
    glyph: 'scope',
    energyLabel: '画像・測定',
    readout: '診断・測定',
  },
  others: {
    slug: 'others',
    family: 'other',
    glyph: 'generic',
    energyLabel: '分類外の機器',
    readout: 'その他',
  },
};

export const CONSUMABLE_VISUAL: CategoryVisual = {
  slug: 'consumables',
  family: 'other',
  glyph: 'box',
  readout: '消耗品',
};

export function categoryVisual(slug: string | null | undefined, kind = 'device'): CategoryVisual {
  if (kind && kind !== 'device') return CONSUMABLE_VISUAL;
  return CATEGORY_VISUALS[slug ?? ''] ?? CATEGORY_VISUALS.others;
}

/**
 * スペクトラム上の位置（0–100%）。400–1300 nm を 0–78% に線形で取り、
 * CO2（10,600 nm）は軸の切れ目の先（92%）に置く。
 */
export function spectrumPosition(nm: number): number {
  if (nm > 1300) return 92;
  return Math.max(0, Math.min(78, ((nm - 400) / 900) * 78));
}
