import type { DeviceGlyph } from './category-visuals';

/**
 * 画像なし時の代替パネルに描く機器シルエット（viewBox 0 0 160 160）。
 * 線は currentColor、ビーム（照射・焦点）だけ .g-beam で色を変える。
 * 実在機種の形は写さず、カテゴリの「型」だけを示す。
 */
export const DEVICE_GLYPHS: Record<DeviceGlyph, string> = {
  // 据え置き型（脱毛レーザー）：本体＋モニター＋ケーブル＋ハンドピース
  tower: `
    <rect x="44" y="42" width="50" height="94" rx="10"/>
    <rect x="51" y="51" width="36" height="22" rx="3"/>
    <path d="M56 86h26M56 94h18"/>
    <path d="M44 136h50"/>
    <circle cx="54" cy="143" r="4"/><circle cx="84" cy="143" r="4"/>
    <path d="M94 92c18 0 22-18 30-30"/>
    <rect x="118" y="44" width="12" height="26" rx="5" transform="rotate(28 124 57)"/>
    <path class="g-beam" d="M131 70l7 13"/>`,
  // 多関節アーム型（ピコ・YAG・CO2）：本体＋アーム＋先端から照射
  arm: `
    <rect x="34" y="72" width="48" height="64" rx="8"/>
    <rect x="41" y="80" width="34" height="19" rx="3"/>
    <path d="M34 136h48"/>
    <circle cx="44" cy="143" r="4"/><circle cx="72" cy="143" r="4"/>
    <path d="M58 72V40l44-14 22 30"/>
    <circle cx="58" cy="40" r="3.5"/><circle cx="102" cy="26" r="3.5"/><circle cx="124" cy="56" r="3.5"/>
    <path d="M124 60v18"/>
    <rect x="119" y="66" width="10" height="14" rx="3"/>
    <path class="g-beam" d="M124 82v24"/>
    <circle class="g-beam" cx="124" cy="110" r="3"/>`,
  // IPL：本体＋大きな照射窓のハンドピース
  flash: `
    <rect x="34" y="60" width="54" height="76" rx="10"/>
    <rect x="41" y="68" width="40" height="24" rx="3"/>
    <path d="M34 136h54"/>
    <circle cx="46" cy="143" r="4"/><circle cx="76" cy="143" r="4"/>
    <path d="M88 104c14 0 18-14 20-30"/>
    <path d="M100 40h26l4 34h-34z"/>
    <rect class="g-beam g-fill" x="99" y="74" width="28" height="8" rx="2"/>
    <path class="g-beam" d="M104 88l-3 10M113 88v10M122 88l3 10"/>`,
  // HIFU：本体＋カートリッジ型ハンドピース、焦点に集束する円弧
  transducer: `
    <rect x="30" y="52" width="58" height="84" rx="10"/>
    <rect x="37" y="60" width="44" height="28" rx="3"/>
    <path d="M30 136h58"/>
    <circle cx="42" cy="143" r="4"/><circle cx="76" cy="143" r="4"/>
    <path d="M88 100c14 0 20-10 24-26"/>
    <rect x="104" y="30" width="22" height="44" rx="6"/>
    <path class="g-beam" d="M100 96q15 10 30 0M104 106q11 7 22 0"/>
    <circle class="g-beam g-fill" cx="115" cy="116" r="3.5"/>`,
  // RF：ハンドピース＋電極、波形
  probe: `
    <rect x="32" y="64" width="50" height="72" rx="10"/>
    <rect x="39" y="72" width="36" height="22" rx="3"/>
    <path d="M32 136h50"/>
    <circle cx="44" cy="143" r="4"/><circle cx="70" cy="143" r="4"/>
    <path d="M82 104c16 0 22-20 26-40"/>
    <path d="M102 26h14l2 38h-18z"/>
    <circle cx="109" cy="70" r="7"/>
    <path class="g-beam" d="M92 92c4-6 8 6 12 0s8 6 12 0 8 6 12 0"/>`,
  // 痩身：大型アプリケーター
  body: `
    <rect x="28" y="56" width="56" height="80" rx="10"/>
    <rect x="35" y="64" width="42" height="24" rx="3"/>
    <path d="M28 136h56"/>
    <circle cx="40" cy="143" r="4"/><circle cx="72" cy="143" r="4"/>
    <path d="M84 100c14 0 18-10 22-22"/>
    <path d="M96 40h34a6 6 0 0 1 6 6v18a14 14 0 0 1-14 14h-18a14 14 0 0 1-14-14V46a6 6 0 0 1 6-6z"/>
    <path class="g-beam" d="M100 90h28M104 98h20"/>`,
  // ピーリング・導入：卓上機＋ワンド
  care: `
    <rect x="30" y="92" width="70" height="40" rx="8"/>
    <rect x="38" y="100" width="30" height="16" rx="3"/>
    <circle cx="84" cy="108" r="6"/>
    <path d="M24 132h82"/>
    <path d="M100 108c16 0 20-24 22-44"/>
    <path d="M116 30h12l-1 34h-10z"/>
    <path class="g-beam" d="M122 70c-5 7-5 12 0 14 5-2 5-7 0-14z"/>`,
  // 診断・測定：撮影ユニット
  scope: `
    <rect x="44" y="100" width="72" height="32" rx="6"/>
    <path d="M80 100V66"/>
    <rect x="52" y="30" width="56" height="36" rx="8"/>
    <circle cx="80" cy="48" r="10"/>
    <circle class="g-beam" cx="80" cy="48" r="4"/>
    <path d="M36 132h88"/>`,
  // 消耗品：箱とチップ
  box: `
    <path d="M40 66l40-18 40 18v52l-40 18-40-18z"/>
    <path d="M40 66l40 18 40-18M80 84v52"/>
    <path d="M104 40h14v10h-14z"/>
    <path class="g-beam" d="M111 50v12"/>`,
  generic: `
    <rect x="40" y="48" width="80" height="84" rx="12"/>
    <rect x="50" y="58" width="60" height="30" rx="4"/>
    <path d="M50 102h36M50 112h24"/>
    <circle class="g-beam" cx="104" cy="110" r="5"/>
    <path d="M40 132h80"/>`,
};
